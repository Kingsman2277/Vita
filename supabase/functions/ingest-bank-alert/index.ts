// Receives bank alert emails sent by the user's own Google Apps Script or
// Zapier workflow and turns them into money_transactions rows. Callers
// authenticate with a per-user key (body "token", "X-Vita-Key" header or
// "Authorization: Bearer"); only its SHA-256 hash is stored (ingest_tokens).
// Never stores the raw email body or any account/card digits.
import { createClient } from "jsr:@supabase/supabase-js@2";

const ALLOWED_SENDER = /@([a-z0-9-]+\.)*(cibc\.com|cibc\.ca|interac\.ca)>?$/i;
const MAX_MESSAGES = 50;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, x-vita-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

async function sha256Hex(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Remove anything that looks like an account or card number fragment.
function scrub(s: string) {
  return s
    .replace(/(ending|ending in|ends in|last four|account|card)\s*(digits)?\s*[:#]?\s*[*xX•\d][*xX•\d\s-]{2,}/gi, "$1 •••• ")
    .replace(/\b\d[\d\s-]{6,}\d\b/g, "•••• ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}

// Drop CIBC's footer ("If you received this message in error…") so its
// boilerplate words don't decide the direction.
function mainText(body: string) {
  const cut = body.search(/\n\s*(Sincerely|You can sign on|CIBC is committed|Do not respond)/i);
  return cut > 0 ? body.slice(0, cut) : body;
}

// Interac money requests and "funds expire soon" reminders move no money.
const NOT_MONEY = /(has requested \$|sent you a request|requested money|expire soon|funds expire|claim your \$[\d,.]+ from|\b(cancelled|declined)\b)/i;
// "X sent you $Y. Claim your deposit!" is money waiting, not yet received.
const PENDING = /(claim your deposit|waiting to be deposited)/i;
// "The $30 you sent to X has been deposited" is money that left.
const SENT_OUT = /(you sent to|your money transfer to|money you sent)/i;

function parse(subject: string, rawBody: string) {
  const body = mainText(rawBody);
  const text = `${subject}\n${body}`.replace(/\u00a0/g, " ");
  if (NOT_MONEY.test(subject) || (!subject && NOT_MONEY.test(text))) return null;
  const amt = text.match(/\$\s?([\d,]+\.\d{2})/);
  const amount = amt ? Number(amt[1].replace(/,/g, "")) : null;

  const lower = text.toLowerCase();
  let direction: "in" | "out" | null = null;
  if (/(deposit(ed)?|received|credited|refund|sent you|autodeposit|payroll)/.test(lower)) direction = "in";
  if (/(purchase|withdrawal|debit|was charged|payment of|you sent|transfer sent|pre-authorized)/.test(lower)) {
    direction = direction === "in" && /sent you|deposited/.test(lower) ? "in" : "out";
  }
  if (SENT_OUT.test(text)) direction = "out";

  let merchant: string | null = null;
  const m =
    text.match(/([A-Z][A-Za-z.'\- ]{1,40}?) sent you/) ||
    text.match(/\bat\s+([A-Z0-9][A-Za-z0-9&'.*#\- ]{1,40}?)(?:\s+on\s|\s+for\s|\.|,|\n)/) ||
    text.match(/\bfrom\s+([A-Z][A-Za-z0-9&'.\- ]{1,40}?)(?:\s+has\s|\s+sent\s|\.|,|\n)/) ||
    text.match(/\bto\s+([A-Z][A-Za-z0-9&'.\- ]{1,40}?)(?:\s+was\s|\s+on\s|\.|,|\n)/);
  if (m) merchant = scrub(m[1]);
  // ATM receipts name no merchant.
  if (!merchant && /\batm\b/i.test(text)) merchant = direction === "in" ? "ATM deposit" : "ATM withdrawal";

  // Balance and threshold alerts state a balance, not money moving.
  if (/\b(balance (is|was|has|fell|dropped)|below|above|threshold|available credit)\b/.test(lower) &&
      !/(purchase|deposit|withdrawal|sent you|you sent)/.test(lower)) direction = null;

  // Nothing about money moving (e.g. a Wi-Fi or marketing email from the bank).
  if (amount === null && direction === null) return null;

  const kind = /credit card|visa|mastercard/i.test(text) ? "credit_card" : "chequing";
  return { amount, direction, merchant, kind, pending: PENDING.test(text) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });

  let payload: { token?: string; messages?: Array<Record<string, string>>; [k: string]: unknown };
  try {
    payload = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "bad json" }), { status: 400, headers: cors });
  }
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const token = String(req.headers.get("x-vita-key") || payload.token || (bearer.length >= 32 ? bearer : ""));
  // A single message may be posted flat ({id, from, subject, date, body}).
  const messages = Array.isArray(payload.messages)
    ? payload.messages
    : payload.id ? [payload as Record<string, string>] : [];
  if (token.length < 32) return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: cors });

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  const { data: tok } = await admin
    .from("ingest_tokens")
    .select("user_id")
    .eq("token_hash", await sha256Hex(token))
    .maybeSingle();
  if (!tok) return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: cors });
  const userId = tok.user_id as string;

  const { data: accounts } = await admin.from("money_accounts").select("id, kind").eq("user_id", userId);
  const accountFor = (kind: string) => accounts?.find((a) => a.kind === kind)?.id ?? null;

  const rows = [];
  let skipped = 0;
  for (const msg of messages.slice(0, MAX_MESSAGES)) {
    const from = String(msg.from || "");
    const id = String(msg.id || "");
    if (!id || !ALLOWED_SENDER.test(from.trim())) { skipped++; continue; }
    const subject = String(msg.subject || "").slice(0, 300);
    const body = String(msg.body || "").slice(0, 8000);
    const p = parse(subject, body);
    if (!p) { skipped++; continue; }
    const when = Date.parse(String(msg.date || ""));
    rows.push({
      user_id: userId,
      account_id: accountFor(p.kind),
      amount: p.amount ?? 0,
      direction: p.direction ?? "out",
      merchant: p.merchant,
      occurred_at: Number.isFinite(when) ? new Date(when).toISOString() : new Date().toISOString(),
      source: "cibc_email",
      source_ref: `gmail:${id}`,
      subject: scrub(subject),
      needs_review: p.amount === null || p.direction === null || p.pending,
    });
  }

  let inserted = 0;
  if (rows.length) {
    const { data, error } = await admin
      .from("money_transactions")
      .upsert(rows, { onConflict: "user_id,source_ref", ignoreDuplicates: true })
      .select("id");
    if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: cors });
    inserted = data?.length ?? 0;
  }
  await admin.from("ingest_tokens").update({ last_used_at: new Date().toISOString() }).eq("user_id", userId);

  return new Response(JSON.stringify({ received: rows.length, inserted, skipped }), {
    headers: { ...cors, "Content-Type": "application/json" },
  });
});
