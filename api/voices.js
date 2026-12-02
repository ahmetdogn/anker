import { DEFAULT_VOICE, HAS_VOICE, listVoices } from "./_lib.js";
// GET -> ElevenLabs voices the family can choose from (all of them speak every supported language).
export default async function handler(req, res) {
  if (!HAS_VOICE) return res.json({ voices: [], default: null });
  try {
    res.setHeader("Cache-Control", "public, s-maxage=3600");
    return res.json({ voices: await listVoices(), default: DEFAULT_VOICE });
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: e.message });
  }
}
