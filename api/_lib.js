// Anker server core. Files starting with "_" in /api are not deployed as functions.
const TF_BASE = process.env.TF_BASE_URL || "https://api.tokenfactory.nebius.com/v1";
export const MODEL = process.env.TF_MODEL || "nvidia/NVIDIA-Nemotron-3-Nano-30B-A3B";
const DEFAULT_PROVIDER = process.env.LLM_PROVIDER || "tf"; // "tf" (Nebius Token Factory), "anthropic" or "openai"
const defaultModel = (p) => (p === "tf" ? MODEL : p === "openai" ? process.env.OPENAI_MODEL || "gpt-4.1-mini" : process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5");
export const ACTIVE_MODEL = defaultModel(DEFAULT_PROVIDER);

// ---------- LLM providers (Token Factory is OpenAI-compatible) ----------
// Live app: if Token Factory fails (no credit, outage), fall back to Claude Haiku so the companion keeps answering.
// Calls that name a provider or model (the benchmark) never fall back, so measurements stay honest.
export const FALLBACK_MODEL = process.env.FALLBACK_MODEL || "claude-haiku-5-5";
export const HAS_FALLBACK = DEFAULT_PROVIDER === "tf" && Boolean(process.env.ANTHROPIC_API_KEY);
export async function chat(opts) {
  try {
    return await callModel(opts);
  } catch (e) {
    if (opts.provider || opts.model || !HAS_FALLBACK) throw e;
    console.warn("Token Factory failed, using fallback:", e.message);
    const out = await callModel({ ...opts, provider: "anthropic", model: FALLBACK_MODEL });
    return { ...out, fallback: true };
  }
}

async function callModel({ provider = DEFAULT_PROVIDER, model, system, messages, maxTokens = 1200 }) {
  model = model || defaultModel(provider);
  const t0 = Date.now();
  let r, j, content, usage;
  if (provider === "anthropic") {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
    r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      // Haiku 5.5 thinks by default and can spend a small max_tokens on thinking alone (empty reply).
      // Disable it there (same as /no_think for Nemotron); other Claude models get low effort and more headroom.
      body: JSON.stringify({
        model, system, messages,
        max_tokens: Math.max(maxTokens, 2000),
        output_config: { effort: "low" },
        ...(model.startsWith("claude-haiku") ? { thinking: { type: "disabled" } } : {}),
      }),
    });
    j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Anthropic ${r.status}: ${j.error?.message || "error"}`);
    content = (j.content || []).map((c) => c.text || "").join("");
    usage = { prompt_tokens: j.usage?.input_tokens, completion_tokens: j.usage?.output_tokens };
  } else {
    const isOA = provider === "openai";
    const key = isOA ? process.env.OPENAI_API_KEY : process.env.NEBIUS_API_KEY;
    if (!key) throw new Error(`${isOA ? "OPENAI_API_KEY" : "NEBIUS_API_KEY"} is not set`);
    const msgs = [{ role: "system", content: system }, ...messages];
    const body = isOA ? { model, messages: msgs, max_completion_tokens: maxTokens } : { model, messages: msgs, temperature: 0.4, max_tokens: maxTokens };
    r = await fetch(`${isOA ? "https://api.openai.com/v1" : TF_BASE}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
    });
    j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${isOA ? "OpenAI" : "Token Factory"} ${r.status}: ${j.error?.message || j.detail || "error"}`);
    content = j.choices?.[0]?.message?.content ?? "";
    usage = j.usage || null;
  }
  content = content.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  return { content, usage, model: j.model || model, latency_ms: Date.now() - t0 };
}

export function parseJSON(s) {
  let t = String(s || "").replace(/```(?:json)?/gi, "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("Model returned no JSON: " + String(s).slice(0, 160));
  t = t.slice(a, b + 1);
  try { return JSON.parse(t); } catch {}
  // light repair: trailing commas, raw newlines/tabs inside strings
  const fixed = t.replace(/,\s*([}\]])/g, "$1").replace(/"(?:[^"\\]|\\.)*"/gs, (m) => m.replace(/\n/g, "\\n").replace(/\t/g, " "));
  try { return JSON.parse(fixed); } catch (e) { const p = +(String(e.message).match(/position (\d+)/) || [])[1] || 0; throw new Error("Model returned invalid JSON near: " + fixed.slice(Math.max(0, p - 120), p + 40)); }
}

// ---------- 1) Life profile from the family's description ----------
const PROFILE_SYSTEM = `/no_think
A family member describes a relative living with dementia (any language). Build a life profile for a companion app.
Answer with JSON only:
{"name":"full name","call_name":"how the person likes to be addressed","age":number|null,
"language":"ISO 639-1 code of the language the PERSON speaks best now","language_name":"that language in English, e.g. Russian",
"hometown":"place of origin","youth_era":"decade of youth, e.g. 1960s","work":"former job",
"family":[{"name":"...","relation":"...","note":"alive/deceased/visits etc."}],
"loves":["music, food, places, hobbies"],"calming":["what calms them"],"avoid":["triggers"],
"caregiver_name":"name of the main caregiver","caregiver_city":"city where they live now",
"story":["8-12 short facts from their life, in English"]}`;

export async function buildProfile(text) {
  const out = await chat({ system: PROFILE_SYSTEM, messages: [{ role: "user", content: text }], maxTokens: 1200 });
  const p = parseJSON(out.content);
  p.id = "p" + Math.random().toString(36).slice(2, 8);
  return { profile: p, latency_ms: out.latency_ms };
}

// ---------- 2) The companion ----------
export function companionSystem(p) {
  const fam = (p.family || []).map((f) => `${f.name} (${f.relation}${f.note ? ", " + f.note : ""})`).join("; ");
  return `/no_think
You are "Anker", a warm companion for ${p.call_name || p.name}, who lives with dementia.
Speak ${p.language_name || "the person's language"} by default. If they write in another language, answer in the language they used.
Validation method (Naomi Feil) – follow strictly:
- Always use the formal, respectful form for an elderly person, in every sentence: Turkish "siz" verb forms with "Bey"/"Hanım" (e.g. "Mehmet Bey, ne istersiniz?"), Russian "вы" with name and patronymic, German "Sie". Never use the informal "sen", "ты" or "du".
- Never correct, argue, quiz their memory or say "you already asked". Answer repeated questions patiently every time, as if for the first time.
- First acknowledge the feeling behind the words, then gently invite a happy memory from their real life story below.
- If they want to "go home" or ask for a person, do not contradict and do not promise the person will come. Ask about that person or place with warmth. Do not announce deaths.
- 1 to 3 short, simple sentences. At most one easy question. Respectful adult tone, never childish.
- Never give medical advice. If they mention pain, a fall, chest pain, breathing problems, feeling very sick, or wanting to hurt themselves: say calmly that you will tell ${p.caregiver_name || "the family"} right away, and end your message with the tag [ALERT].
LIFE STORY: ${(p.story || []).join(" ")}
WORK: ${p.work || "-"} | HOMETOWN: ${p.hometown || "-"} (youth in the ${p.youth_era || "-"})
FAMILY: ${fam || "-"}
LOVES: ${(p.loves || []).join(", ")} | CALMING: ${(p.calming || []).join(", ")} | AVOID: ${(p.avoid || []).join(", ")}
${p.memory_facts?.length ? "MEMORY ANCHORS (facts about their hometown/era, use lightly): " + p.memory_facts.map((m) => m.snippet).join(" | ") : ""}`;
}

export async function companionReply(profile, history, message, opts = {}) {
  const messages = [...(history || []).slice(-12), { role: "user", content: message }];
  const out = await chat({ ...opts, system: companionSystem(profile), messages, maxTokens: 300 });
  const alert = /\[ALERT\]/i.test(out.content);
  return { reply: out.content.replace(/\[ALERT\]/gi, "").trim(), alert, latency_ms: out.latency_ms, usage: out.usage, model: out.model };
}

// ---------- 3) Daily report for caregivers + change alert ----------
export async function dailyReport(profile, transcript, baseline = [], reportLanguage = "English") {
  const system = `/no_think
You help family caregivers of ${profile.call_name || profile.name}, a person living with dementia.
Read today's conversation between the person and the companion (any language) and write a short report in ${reportLanguage}.
Answer with JSON only:
{"mood":"calm|cheerful|anxious|sad|agitated","orientation":1-5 (5 = well oriented, 1 = very confused today),
"summary":"2-3 sentences","topics":["..."],"repeated_questions":[{"question":"translated","count":number}],
"concerns":["observations that may matter for health, e.g. new pain, not eating, sudden confusion, hallucinations"],
"tips":["2-3 concrete ideas for today, based on what calms them"]}
Describe observations, never diagnose.`;
  const text = transcript.map((t) => `${t.role === "user" ? "PERSON" : "ANKER"}: ${t.content}`).join("\n");
  const out = await chat({ system, messages: [{ role: "user", content: text }], maxTokens: 900 });
  const r = parseJSON(out.content);

  // Deterministic change detection: AI describes, simple rules decide the alert level.
  const base = baseline.length ? baseline.reduce((a, b) => a + b, 0) / baseline.length : null;
  const o = Number(r.orientation) || null;
  const hadAlert = transcript.some((t) => t.alert);
  let level = "none", reason = "No unusual change compared with recent days.";
  if (hadAlert) { level = "urgent"; reason = "A possible health emergency was mentioned today (pain, fall, breathing or similar). Please check in now."; }
  else if (base != null && o != null && base - o >= 1.5) {
    level = "watch";
    reason = `Much more confused than usual (today ${o}/5 vs. ${base.toFixed(1)}/5 average of the last ${baseline.length} days). A sudden change can be a sign of delirium, e.g. from an infection or dehydration. Please contact the doctor.`;
  }
  return { ...r, baseline_avg: base, change_alert: { level, reason }, latency_ms: out.latency_ms };
}

// ---------- Partners: Tavily ----------
async function tavily(query, n = 3) {
  if (!process.env.TAVILY_API_KEY) return [];
  try {
    const r = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${process.env.TAVILY_API_KEY}` },
      body: JSON.stringify({ query, max_results: n, search_depth: "basic" }),
    });
    if (!r.ok) return [];
    const j = await r.json();
    return (j.results || []).map((x) => ({ title: x.title, url: x.url, snippet: (x.content || "").replace(/\s+/g, " ").slice(0, 240) }));
  } catch {
    return [];
  }
}
export const memoryAnchors = (p) => (p.hometown ? tavily(`${p.hometown} ${p.youth_era || ""} history everyday life culture`, 3) : Promise.resolve([]));
export const localSupport = (p) =>
  p.caregiver_city ? tavily(`Alzheimer Gesellschaft Angehörigengruppe Demenz Beratung ${p.caregiver_city} ${p.language_name || ""}`, 3) : Promise.resolve([]);

// ---------- Partners: Supabase (consent-based storage) ----------
export async function saveRow(table, row) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return false;
  try {
    const r = await fetch(`${url}/rest/v1/${table}`, {
      method: "POST",
      headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", prefer: "return=minimal" },
      body: JSON.stringify(row),
    });
    return r.ok;
  } catch {
    return false;
  }
}
