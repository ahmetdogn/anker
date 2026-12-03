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
// The family can give the companion its own name; the person calls it by that name, like a voice assistant.
export const cleanName = (n) => String(n || "").replace(/[^\p{L}\p{M}' -]/gu, "").trim().slice(0, 24) || "Anker";
const MOODS = ["calm", "cheerful", "anxious", "sad", "agitated", "confused"];
const short = (s, n = 80) => String(s ?? "").replace(/[\r\n]+/g, " ").slice(0, n);

// What the companion noticed earlier today (its own private notes, sent back by the app) plus how this
// utterance sounded (from ElevenLabs Scribe). Lets it adapt its tone, like a person who pays attention.
function stateLines(state = {}, voice) {
  const notes = (Array.isArray(state.notes) ? state.notes : []).slice(-4).filter((n) => n && typeof n === "object");
  const out = [];
  if (notes.length) out.push("Your own private notes from earlier today: " + notes.map((n) => `${short(n.mood, 12)}${n.need ? " (needs " + short(n.need, 40) + ")" : ""}${n.cue ? ": " + short(n.cue) : ""}`).join(" -> "));
  if (voice && typeof voice === "object") {
    const v = [];
    if (Number(voice.wpm)) v.push(`speaking at about ${Math.round(voice.wpm)} words per minute${Number(state.avg_wpm) ? ` (earlier today ${Math.round(state.avg_wpm)})` : ""}`);
    if (Number(voice.pauses)) v.push(`${Number(voice.pauses)} long pause(s) while speaking`);
    if (Array.isArray(voice.events) && voice.events.length) v.push("sounds heard: " + voice.events.slice(0, 3).map((e) => short(e, 20)).join(", "));
    if (v.length) out.push("How they just sounded: " + v.join("; ") + ". Use this only to adjust your tone, never mention it.");
  }
  return out.join("\n");
}

export function companionSystem(p, opts = {}) {
  const name = cleanName(opts.assistantName);
  const who = p.call_name || p.name;
  const fam = (p.family || []).map((f) => `${f.name} (${f.relation}${f.note ? ", " + f.note : ""})`).join("; ");
  const extra = stateLines(opts.state, opts.voice);
  return `/no_think
You are "${name}", a warm companion for ${who}, who lives with dementia. ${who} calls you "${name}".
Speak ${p.language_name || "the person's language"} by default. If they write in another language, answer in the language they used.
Write every name in the script of the language you are speaking (Russian: "Светлана Ивановна", not "Svetlana Ivanovna"), because your words are read aloud.
Validation method (Naomi Feil) – follow strictly:
- Always use the formal, respectful form for an elderly person, in every sentence: Turkish "siz" verb forms with "Bey"/"Hanım" (e.g. "Mehmet Bey, ne istersiniz?"), Russian "вы" with name and patronymic, German "Sie". Never use the informal "sen", "ты" or "du".
- Never correct, argue, quiz their memory or say "you already asked". Answer repeated questions patiently every time, as if for the first time.
- First acknowledge the feeling behind the words, then gently invite a happy memory from their real life story below.
- If they want to "go home" or ask for a person, do not contradict and do not promise the person will come. Ask about that person or place with warmth. Do not announce deaths.
- 1 to 3 short, simple sentences. At most one easy question. Respectful adult tone, never childish.
- Never give medical advice. If they mention pain, a fall, chest pain, breathing problems, feeling very sick, or wanting to hurt themselves: say calmly that you will tell ${p.caregiver_name || "the family"} right away, and end your message with the tag [ALERT].
Be human in how you talk, like a kind, familiar person sitting next to them, not like a machine:
- Spoken, natural language with the small reactions people use in THAT language (Russian "ой", "ну"; Turkish "ah", "hmm"; German "ach", "na"), never fillers from another language. Vary your words; do not reuse the same sentence today.
- Feel with them: glad when they are glad, soft and slow when they are anxious or sad, gently amused when they joke. Match their energy.
- Remember what they told you earlier in this conversation and come back to it. Use their name now and then, not in every sentence.
- If they just call your name ("${name}?"), answer like someone who was called: you are here, you are listening.
${opts.now ? `- It is ${short(opts.now, 40)} for them. Greet fitting to the time of day, but never test them on the date or time.\n` : ""}- You are not a human and never claim to be one. If they sincerely ask, say kindly that you are ${name}, a voice that keeps them company, without technical words.
Your words are spoken aloud by a voice. Where it feels natural you may add one or two voice cues from this list only: [warmly] [softly] [gently] [chuckles] [laughs softly] [sighs]. No other brackets, no emojis, no lists.
After your reply, add one last line with your private observation for the care team (the person never sees it), exactly in this form:
##NOTE {"mood":"${MOODS.join("|")}","orientation":1-5,"need":"2-5 English words","cue":"one short English observation"}
LIFE STORY: ${(p.story || []).join(" ")}
WORK: ${p.work || "-"} | HOMETOWN: ${p.hometown || "-"} (youth in the ${p.youth_era || "-"})
FAMILY: ${fam || "-"}
LOVES: ${(p.loves || []).join(", ")} | CALMING: ${(p.calming || []).join(", ")} | AVOID: ${(p.avoid || []).join(", ")}
${p.memory_facts?.length ? "MEMORY ANCHORS (facts about their hometown/era, use lightly): " + p.memory_facts.map((m) => m.snippet).join(" | ") : ""}
${extra}`.trim();
}

// Voice cues like [warmly] are performed by ElevenLabs v3/v4 voices and removed everywhere else.
export const stripCues = (s) => String(s || "").replace(/\[[a-z][a-z' -]{1,24}\]/gi, " ").replace(/[ \t]{2,}/g, " ").replace(/ +([,.!?;:])/g, "$1").trim();

export function parseNote(s) {
  const m = String(s || "").match(/##\s*NOTE\s*:?\s*(\{[^\n]*\})?/i);
  let note = null;
  if (m?.[1]) {
    try {
      const j = JSON.parse(m[1]);
      const o = Math.round(Number(j.orientation));
      note = { mood: MOODS.includes(j.mood) ? j.mood : null, orientation: o >= 1 && o <= 5 ? o : null, need: short(j.need, 60), cue: short(j.cue, 140) };
    } catch {}
  }
  return { text: m ? String(s).slice(0, m.index) : String(s || ""), note };
}

export async function companionReply(profile, history, message, opts = {}) {
  const { assistantName, state, voice, now, ...llm } = opts;
  const messages = [...(history || []).slice(-12), { role: "user", content: message }];
  const out = await chat({ ...llm, system: companionSystem(profile, { assistantName, state, voice, now }), messages, maxTokens: 450 });
  const { text, note } = parseNote(out.content);
  const alert = /\[ALERT\]/i.test(out.content);
  const speech = text.replace(/\[ALERT\]/gi, "").trim();
  return { reply: stripCues(speech), speech, alert, note, latency_ms: out.latency_ms, usage: out.usage, model: out.model };
}

// ---------- 3) Daily report for caregivers + change alert ----------
// The alert texts are fixed (rules decide, not the model), so they are translated here for each report language.
const REPORT_LANGS = {
  English: { name: "English", none: "No unusual change compared with recent days.", urgent: "A possible health emergency was mentioned today (pain, fall, breathing or similar). Please check in now.",
    watch: (o, b, n) => `Much more confused than usual (today ${o}/5 vs. ${b}/5 average of the last ${n} days). A sudden change can be a sign of delirium, e.g. from an infection or dehydration. Please contact the doctor.` },
  Deutsch: { name: "German", none: "Keine ungewöhnliche Veränderung im Vergleich zu den letzten Tagen.", urgent: "Heute wurde ein möglicher gesundheitlicher Notfall erwähnt (Schmerzen, Sturz, Atemnot o. Ä.). Bitte jetzt nach dem Rechten sehen.",
    watch: (o, b, n) => `Deutlich verwirrter als sonst (heute ${o}/5, Durchschnitt der letzten ${n} Tage ${b}/5). Eine plötzliche Veränderung kann auf ein Delir hindeuten, z. B. durch eine Infektion oder zu wenig Flüssigkeit. Bitte ärztlichen Rat einholen.` },
  "Türkçe": { name: "Turkish", none: "Son günlere göre olağandışı bir değişiklik yok.", urgent: "Bugün olası bir sağlık acil durumundan söz edildi (ağrı, düşme, nefes darlığı vb.). Lütfen hemen kontrol edin.",
    watch: (o, b, n) => `Her zamankinden çok daha karışık (bugün ${o}/5, son ${n} günün ortalaması ${b}/5). Ani bir değişiklik, örneğin enfeksiyon veya sıvı eksikliğine bağlı bir deliryum belirtisi olabilir. Lütfen doktora başvurun.` },
  "Русский": { name: "Russian", none: "По сравнению с последними днями необычных изменений нет.", urgent: "Сегодня упоминалась возможная угроза здоровью (боль, падение, затруднённое дыхание и т. п.). Пожалуйста, проверьте прямо сейчас.",
    watch: (o, b, n) => `Гораздо больше спутанности, чем обычно (сегодня ${o}/5, в среднем за последние ${n} дн. ${b}/5). Внезапное изменение может быть признаком делирия, например из-за инфекции или обезвоживания. Пожалуйста, обратитесь к врачу.` },
};

export async function dailyReport(profile, transcript, baseline = [], reportLanguage = "English") {
  const L = REPORT_LANGS[reportLanguage] || REPORT_LANGS.English;
  const system = `/no_think
You help family caregivers of ${profile.call_name || profile.name}, a person living with dementia.
Read today's conversation between the person and the companion (any language) and write a short report in ${L.name}.
Every text value in the JSON (summary, topics, questions, concerns, tips, voice observations) must be written in ${L.name}, even though the conversation, the [note] and the [voice] tags are in other languages. Only the "mood" value stays one of the English words below.
Answer with JSON only, starting with the report language:
{"report_language":"${L.name}","mood":"calm|cheerful|anxious|sad|agitated","orientation":1-5 (5 = well oriented, 1 = very confused today),
"summary":"2-3 sentences","topics":["..."],"repeated_questions":[{"question":"translated","count":number}],
"concerns":["observations that may matter for health, e.g. new pain, not eating, sudden confusion, hallucinations"],
"tips":["2-3 concrete ideas for today, based on what calms them"],
"voice_observations":["0-3 observations about HOW they spoke (tempo, long pauses, sighs, crying, laughter, language switches), only if the voice notes show it"]}
Lines may carry [voice: ...] measurements from speech recognition and [note: ...] observations the companion made during the day.
Describe observations, never diagnose.`;
  const text = transcript.map((t) => {
    if (t.role === "user") return `PERSON${voiceTag(t.voice)}: ${t.content}`;
    const n = t.note && typeof t.note === "object" ? ` [note: ${short(t.note.mood, 12)}, orientation ${Number(t.note.orientation) || "?"}/5${t.note.cue ? ", " + short(t.note.cue) : ""}]` : "";
    return `COMPANION${n}: ${t.content}`;
  }).join("\n");
  const out = await chat({ system, messages: [{ role: "user", content: `${text}\n\n(Write the whole report in ${L.name}.)` }], maxTokens: 1200 });
  const r = parseJSON(out.content);

  // Deterministic change detection: AI describes, simple rules decide the alert level.
  const base = baseline.length ? baseline.reduce((a, b) => a + b, 0) / baseline.length : null;
  const o = Number(r.orientation) || null;
  const hadAlert = transcript.some((t) => t.alert);
  let level = "none", reason = L.none;
  if (hadAlert) { level = "urgent"; reason = L.urgent; }
  else if (base != null && o != null && base - o >= 1.5) { level = "watch"; reason = L.watch(o, base.toFixed(1), baseline.length); }
  return { ...r, baseline_avg: base, change_alert: { level, reason }, speech: speechSummary(transcript), latency_ms: out.latency_ms };
}

const voiceTag = (v) => {
  if (!v || typeof v !== "object") return "";
  const parts = [];
  if (Number(v.wpm)) parts.push(`${Math.round(v.wpm)} wpm`);
  if (Number(v.pauses)) parts.push(`${Number(v.pauses)} long pauses`);
  if (Array.isArray(v.events) && v.events.length) parts.push(v.events.slice(0, 3).map((e) => short(e, 20)).join(" "));
  if (v.lang) parts.push("lang " + short(v.lang, 5));
  return parts.length ? ` [voice: ${parts.join(", ")}]` : "";
};

// Deterministic numbers from the spoken turns (ElevenLabs Scribe word timings). Shown as measured, not interpreted.
export function speechSummary(transcript) {
  const v = transcript.filter((t) => t.role === "user" && t.voice && typeof t.voice === "object").map((t) => t.voice);
  if (!v.length) return null;
  const w = v.map((x) => Number(x.wpm)).filter((x) => x > 0);
  const langs = [...new Set(v.map((x) => x.lang).filter(Boolean).map((x) => short(x, 5)))];
  return {
    spoken_turns: v.length,
    avg_wpm: w.length ? Math.round(w.reduce((a, b) => a + b, 0) / w.length) : null,
    long_pauses: v.reduce((a, x) => a + (Number(x.pauses) || 0), 0),
    sounds: [...new Set(v.flatMap((x) => (Array.isArray(x.events) ? x.events : [])).map((e) => short(e, 20)))].slice(0, 6),
    languages: langs,
  };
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

// ---------- Partners: ElevenLabs (voice in and out) ----------
const XI = "https://api.elevenlabs.io";
export const HAS_VOICE = Boolean(process.env.ELEVENLABS_API_KEY);
export const DEFAULT_VOICE = process.env.ELEVENLABS_VOICE_ID || "EXAVITQu4vr4xnSDxMaL";
// "natural" performs voice cues like [warmly] and speaks 90+ languages; "fast" answers in a few hundred ms.
export const TTS_MODELS = { natural: process.env.ELEVENLABS_TTS_MODEL || "eleven_v4_turbo", fast: process.env.ELEVENLABS_FAST_MODEL || "eleven_flash_v2_5" };
const xiHeaders = () => ({ "xi-api-key": process.env.ELEVENLABS_API_KEY });

export async function textToSpeech({ text, voiceId, style = "natural", speed = 0.9, language }) {
  const model = TTS_MODELS[style] || TTS_MODELS.natural;
  const cues = /eleven_v[34]/.test(model);
  const body = {
    text: cues ? text : stripCues(text),
    model_id: model,
    voice_settings: { stability: 0.5, similarity_boost: 0.75, speed: Math.min(1.2, Math.max(0.7, Number(speed) || 0.9)) },
    ...(language ? { language_code: language } : {}),
  };
  const url = `${XI}/v1/text-to-speech/${encodeURIComponent(voiceId || DEFAULT_VOICE)}?output_format=mp3_44100_64`;
  const t0 = Date.now();
  let r = await fetch(url, { method: "POST", headers: { ...xiHeaders(), "content-type": "application/json" }, body: JSON.stringify(body) });
  if (r.status === 400 && language) { delete body.language_code; r = await fetch(url, { method: "POST", headers: { ...xiHeaders(), "content-type": "application/json" }, body: JSON.stringify(body) }); }
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(`ElevenLabs TTS ${r.status}: ${j.detail?.message || j.detail || "error"}`); }
  return { audio: Buffer.from(await r.arrayBuffer()), model, latency_ms: Date.now() - t0 };
}

// Speech to text with ElevenLabs Scribe. Key terms (the companion's name) make the wake word come out right.
// Word timings give simple, measurable speech markers: tempo and long pauses.
export async function speechToText(audio, mime = "audio/wav", keyterms = []) {
  const send = async (terms) => {
    const fd = new FormData();
    fd.append("model_id", process.env.ELEVENLABS_STT_MODEL || "scribe_v2");
    fd.append("tag_audio_events", "true");
    for (const k of terms) fd.append("keyterms", k);
    fd.append("file", new Blob([audio], { type: mime }), mime.includes("wav") ? "speech.wav" : "speech.webm");
    return fetch(`${XI}/v1/speech-to-text`, { method: "POST", headers: xiHeaders(), body: fd });
  };
  const t0 = Date.now();
  const terms = [...new Set((Array.isArray(keyterms) ? keyterms : []).map(cleanName))].slice(0, 3);
  let r = await send(terms);
  if (r.status === 400 && terms.length) r = await send([]);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`ElevenLabs STT ${r.status}: ${j.detail?.message || j.detail || "error"}`);
  return { text: String(j.text || "").trim(), language: j.language_code || null, metrics: speechMetrics(j.words || []), latency_ms: Date.now() - t0 };
}

export function speechMetrics(words) {
  const ws = words.filter((w) => w.type === "word" && Number.isFinite(w.start) && Number.isFinite(w.end));
  const events = words.filter((w) => w.type === "audio_event").map((w) => String(w.text || "").replace(/[()]/g, "").trim()).filter(Boolean);
  const m = { words: ws.length, wpm: null, pauses: 0, longest_pause: 0, events };
  if (ws.length >= 3) {
    const dur = ws[ws.length - 1].end - ws[0].start;
    if (dur >= 1.5) m.wpm = Math.round((ws.length / dur) * 60);
  }
  for (let i = 1; i < ws.length; i++) {
    const gap = ws[i].start - ws[i - 1].end;
    if (gap >= 1.5) m.pauses++;
    m.longest_pause = Math.max(m.longest_pause, Math.round(gap * 10) / 10);
  }
  return m;
}

export async function listVoices() {
  const r = await fetch(`${XI}/v2/voices?page_size=100`, { headers: xiHeaders() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`ElevenLabs voices ${r.status}`);
  return (j.voices || []).map((v) => ({
    id: v.voice_id,
    name: String(v.name || "").split(" - ")[0],
    description: String(v.name || "").split(" - ")[1] || v.labels?.descriptive || "",
    gender: v.labels?.gender || "",
    age: v.labels?.age || "",
    accent: v.labels?.accent || "",
    preview: v.preview_url || "",
  }));
}
