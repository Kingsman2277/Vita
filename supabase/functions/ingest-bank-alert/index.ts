// Receives bank alert emails forwarded by the user's own Google Apps Script
// and turns them into money_transactions rows. The script authenticates with
// a per-user token; only its SHA-256 hash is stored (ingest_tokens).
// Never stores the raw email body or any account/card digits.
//
// Each bank is a provider (see PROVIDERS below, and the catalogue in
// src/lib/connectors.js). A message is kept only if its sender belongs to a
// provider the user has connected (rows of the `connections` table).
import { createClient } from "jsr:@supabase/supabase-js@2";

const MAX_MESSAGES = 50;

type Parsed = {
  amount: number | null;
  direction: "in" | "out" | null;
  merchant: string | null;
  kind: "credit_card" | "chequing";
};
type Provider = { senders: string[]; source: string; parse: (subject: string, body: string) => Parsed };

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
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

// CIBC (and Interac e-Transfer) alert emails.
function parseCibc(subject: string, body: string): Parsed {
  const text = `${subject}\n${body}`.replace(/ /g, " ");
  const amt = text.match(/\$\s?([\d,]+\.\d{2})/);
  const amount = amt ? Number(amt[1].replace(/,/g, "")) : null;

  const lower = text.toLowerCase();
  let direction: "in" | "out" | null = null;
  if (/(deposit(ed)?|received|credited|refund|sent you|autodeposit|payroll)/.test(lower)) direction = "in";
  if (/(purchase|withdrawal|debit|was charged|payment of|you sent|transfer sent|pre-authorized)/.test(lower)) {
    direction = direction === "in" && /sent you|deposited/.test(lower) ? "in" : "out";
  }

  let merchant: string | null = null;
  const m =
    text.match(/([A-Z][A-Za-z.'\- ]{1,40}?) sent you/) ||
    text.match(/\bat\s+([A-Z0-9][A-Za-z0-9&'.*#\- ]{1,40}?)(?:\s+on\s|\s+for\s|\.|,|\n)/) ||
    text.match(/\bfrom\s+([A-Z][A-Za-z0-9&'.\- ]{1,40}?)(?:\s+has\s|\s+sent\s|\.|,|\n)/) ||
    text.match(/\bto\s+([A-Z][A-Za-z0-9&'.\- ]{1,40}?)(?:\s+was\s|\s+on\s|\.|,|\n)/);
  if (m) merchant = scrub(m[1]);

  const kind = /credit card|visa|mastercard/i.test(text) ? "credit_card" : "chequing";
  return { amount, direction, merchant, kind };
}

// Banks that send alert emails. Keep ids, senders and sources in step with
// src/lib/connectors.js. To add a bank: add its sender domains, a source id
// (lowercase, a-z0-9_) and a parser that returns Parsed.
const PROVIDERS: Record<string, Provider> = {
  cibc: { senders: ["cibc.com", "cibc.ca", "interac.ca"], source: "cibc_email", parse: parseCibc },
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// One sender pattern per provider: the address must end in @domain or
// @sub.domain (with an optional closing ">").
const SENDER_RES = Object.entries(PROVIDERS).map(([id, p]) => ({
  id,
  re: new RegExp(`@([a-z0-9-]+\\.)*(${p.senders.map(escapeRe).join("|")})>?$`, "i"),
}));

function providerForSender(from: string): string | null {
  const f = from.trim();
  return SENDER_RES.find((s) => s.re.test(f))?.id ?? null;
}

// Local copy of isPayDeposit in src/lib/connectors.js (Deno can't import it).
function isPayDeposit(
  tx: { direction: string; merchant: string | null; subject: string },
  settings: { keywords?: unknown } | null,
) {
  if (tx.direction !== "in") return false;
  const kw = settings?.keywords;
  const raw: unknown[] = Array.isArray(kw) ? kw : [];
  const words = raw.map((w) => String(w).trim().toLowerCase()).filter(Boolean);
  if (!words.length) return false;
  const text = `${tx.merchant || ""} ${tx.subject || ""}`.toLowerCase();
  return words.some((w) => text.includes(w));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("method not allowed", { status: 405, headers: cors });

  let payload: { token?: string; messages?: Array<Record<string, string>> };
  try {
    payload = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "bad json" }), { status: 400, headers: cors });
  }
  const token = String(payload.token || "");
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

  // Which providers this user has turned on. People who set up the email
  // script before connections existed have no bank rows yet: treat them as
  // CIBC users so nothing stops arriving.
  const { data: conns } = await admin
    .from("connections")
    .select("provider, category, settings")
    .eq("user_id", userId);
  const connected = new Set((conns || []).map((c) => c.provider as string));
  if (!(conns || []).some((c) => c.category === "bank")) connected.add("cibc");
  const payRule = (conns || []).find((c) => c.provider === "deposit_pay");
  const paySettings = payRule ? ((payRule.settings || {}) as { keywords?: unknown }) : null;

  const rows: Record<string, unknown>[] = [];
  const delivered = new Set<string>();
  let skipped = 0;
  for (const msg of (payload.messages || []).slice(0, MAX_MESSAGES)) {
    const from = String(msg.from || "");
    const id = String(msg.id || "");
    const providerId = providerForSender(from);
    if (!id || !providerId || !connected.has(providerId)) { skipped++; continue; }
    const provider = PROVIDERS[providerId];
    const subject = String(msg.subject || "").slice(0, 300);
    const body = String(msg.body || "").slice(0, 8000);
    const p = provider.parse(subject, body);
    const when = Date.parse(String(msg.date || ""));
    const row: Record<string, unknown> = {
      user_id: userId,
      account_id: accountFor(p.kind),
      amount: p.amount ?? 0,
      direction: p.direction ?? "out",
      merchant: p.merchant,
      occurred_at: Number.isFinite(when) ? new Date(when).toISOString() : new Date().toISOString(),
      source: provider.source,
      source_ref: `gmail:${id}`,
      subject: scrub(subject),
      needs_review: p.amount === null || p.direction === null,
    };
    if (paySettings && isPayDeposit({ direction: row.direction as string, merchant: p.merchant, subject: row.subject as string }, paySettings)) {
      row.category = "pay";
    }
    rows.push(row);
    delivered.add(providerId);
  }

  let inserted = 0;
  if (rows.length) {
    // defaultToNull: false so rows without a category keep the column default.
    const { data, error } = await admin
      .from("money_transactions")
      .upsert(rows, { onConflict: "user_id,source_ref", ignoreDuplicates: true, defaultToNull: false })
      .select("id");
    if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: cors });
    inserted = data?.length ?? 0;
  }
  const now = new Date().toISOString();
  if (delivered.size) {
    await admin.from("connections").update({ last_sync_at: now }).eq("user_id", userId).in("provider", [...delivered]);
  }
  await admin.from("ingest_tokens").update({ last_used_at: now }).eq("user_id", userId);

  return new Response(JSON.stringify({ received: rows.length, inserted, skipped }), {
    headers: { ...cors, "Content-Type": "application/json" },
  });
});
