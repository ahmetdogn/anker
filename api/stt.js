import { HAS_VOICE, speechToText } from "./_lib.js";
// POST { audio: base64 WAV, keyterms: [companion name] } -> { text, language, metrics }. Audio is not stored.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (!HAS_VOICE) return res.status(503).json({ error: "ElevenLabs is not configured." });
  const { audio = "", mime = "audio/wav", keyterms = [] } = req.body || {};
  if (typeof audio !== "string" || audio.length < 1000) return res.status(400).json({ error: "audio is required" });
  if (audio.length > 4_000_000) return res.status(413).json({ error: "Recording too long." });
  if (!/^audio\/[a-z0-9.+-]+$/.test(mime)) return res.status(400).json({ error: "Invalid audio type." });
  try {
    return res.json(await speechToText(Buffer.from(audio, "base64"), mime, keyterms));
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
}
