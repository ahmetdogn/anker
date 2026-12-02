import { ACTIVE_MODEL, FALLBACK_MODEL, HAS_FALLBACK, HAS_VOICE, TTS_MODELS } from "./_lib.js";
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.json({
    model: ACTIVE_MODEL,
    fallback_model: HAS_FALLBACK ? FALLBACK_MODEL : null,
    provider: process.env.LLM_PROVIDER || "tf",
    keys: { nebius: Boolean(process.env.NEBIUS_API_KEY), anthropic: Boolean(process.env.ANTHROPIC_API_KEY) },
    supabase: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY),
    tavily: Boolean(process.env.TAVILY_API_KEY),
    elevenlabs: HAS_VOICE ? { tts: TTS_MODELS, stt: process.env.ELEVENLABS_STT_MODEL || "scribe_v2" } : null,
    stripe: { family: process.env.STRIPE_LINK_FAMILY || "", care: process.env.STRIPE_LINK_CARE || "" },
  });
}
