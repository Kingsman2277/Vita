// TEMPORARY — food-photo model comparison. Lives only on the
// claude/food-model-eval preview branch; never merged.
//
// GET /api/model-eval?t=<EVAL_TOKEN>&model=openai/gpt-4o&dishes=dish_1,dish_2
// Fetches each Nutrition5k test photo, asks the model with the app's own
// photo prompt and schema via Vercel AI Gateway (project OIDC), and returns
// the totals so they can be scored against the weighed ground truth.
import { NUTRITION_SCHEMA, REASONING_PREAMBLE, DISHES } from './_food-eval-prompt.js'

const MODELS = new Set([
  'openai/gpt-4o', 'openai/gpt-6.2-sol', 'openai/gpt-6-luna', 'openai/gpt-6.3-astra', 'openai/gpt-6.1-terra',
  'anthropic/claude-sonnet-5.5', 'anthropic/claude-haiku-5.5',
  'google/gemini-3.6-flash', 'google/gemini-3.1-pro-preview',
])

const PROMPT = `${REASONING_PREAMBLE}

Analyze this food photo and fill out the schema. Rules:
- food_name: 2-4 words MAX (e.g. "Breakfast Plate", "Chicken Salad", "Burger & Fries")
- description: human-readable breakdown with portions
- items: per-component breakdown used for sanity checks
- If multiple plates/containers are visible, sum them into one total
- If the image is unclear, lower your confidence value`

async function ask(model, dataUrl, token, structured) {
  const body = {
    model,
    temperature: 0.2,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: structured ? PROMPT : `${PROMPT}\n\nReturn ONLY a JSON object matching this JSON schema, no prose:\n${JSON.stringify(NUTRITION_SCHEMA)}` },
        { type: 'image_url', image_url: { url: dataUrl, detail: 'high' } },
      ],
    }],
  }
  if (structured) body.response_format = { type: 'json_schema', json_schema: { name: 'nutrition_analysis', strict: true, schema: NUTRITION_SCHEMA } }
  // OpenAI models go straight to OpenAI with the app's own server-side key;
  // the rest go through AI Gateway (needs a card on the gateway).
  const direct = model.startsWith('openai/') && process.env.OPENAI_API_KEY
  if (direct) body.model = model.slice('openai/'.length)
  if (direct && !/^gpt-4/.test(body.model)) delete body.temperature // newer reasoning models only take the default
  const r = await fetch(direct ? 'https://api.openai.com/v1/chat/completions' : 'https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${direct ? process.env.OPENAI_API_KEY : token}` },
    body: JSON.stringify(body),
  })
  const raw = await r.text()
  if (!r.ok) throw Object.assign(new Error(`${r.status} ${raw.slice(0, 300)}`), { status: r.status })
  const j = JSON.parse(raw)
  const text = j.choices?.[0]?.message?.content || ''
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) throw new Error(`no JSON: ${text.slice(0, 200)}`)
  return { out: JSON.parse(m[0]), usage: j.usage }
}

async function one(model, dish, token) {
  const t0 = Date.now()
  try {
    const img = await fetch(`https://storage.googleapis.com/nutrition5k_dataset/nutrition5k_dataset/imagery/realsense_overhead/${dish}/rgb.png`)
    if (!img.ok) throw new Error(`image ${img.status}`)
    const dataUrl = `data:image/png;base64,${Buffer.from(await img.arrayBuffer()).toString('base64')}`
    let res, mode = 'schema'
    try { res = await ask(model, dataUrl, token, true) }
    catch (e) { if (e.status && e.status < 500) { mode = 'prompt'; res = await ask(model, dataUrl, token, false) } else throw e }
    const o = res.out
    return { dish, ms: Date.now() - t0, mode, kcal: o.calories, p: o.protein_g, c: o.carbs_g, f: o.fat_g, conf: o.confidence, name: o.food_name, usage: res.usage }
  } catch (e) {
    return { dish, ms: Date.now() - t0, err: String(e.message || e).slice(0, 400) }
  }
}

export default async function handler(req, res) {
  const { t, model, dishes } = req.query
  if (!process.env.EVAL_TOKEN || t !== process.env.EVAL_TOKEN) return res.status(403).json({ error: 'forbidden' })
  if (!MODELS.has(model)) return res.status(400).json({ error: 'unknown model' })
  const token = req.headers['x-vercel-oidc-token'] || process.env.VERCEL_OIDC_TOKEN
  if (!token) return res.status(500).json({ error: 'no OIDC token on this deployment' })
  const list = (dishes ? String(dishes).split(',') : DISHES).filter(d => DISHES.includes(d))
  const results = await Promise.all(list.map(d => one(model, d, token)))
  res.status(200).json({ model, results })
}

export const config = { maxDuration: 300 }
