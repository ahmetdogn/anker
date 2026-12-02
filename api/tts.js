import { HAS_VOICE, textToSpeech } from "./_lib.js";
// POST { text, voice_id, style, speed, language } -> audio/mpeg spoken by ElevenLabs. Nothing stored.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (!HAS_VOICE) return res.status(503).json({ error: "ElevenLabs is not configured." });
  const { text = "", voice_id, style, speed, language } = req.body || {};
  if (!String(text).trim()) return res.status(400).json({ error: "text is required" });
  if (String(text).length > 800) return res.status(413).json({ error: "Text too long." });
  if (voice_id && !/^[A-Za-z0-9]{8,40}$/.test(voice_id)) return res.status(400).json({ error: "Invalid voice." });
  const lang = /^[a-z]{2,3}$/.test(language || "") ? language : undefined;
  try {
    const { audio, model } = await textToSpeech({ text: String(text), voiceId: voice_id, style, speed, language: lang });
    res.setHeader("content-type", "audio/mpeg");
    res.setHeader("x-tts-model", model);
    return res.end(audio);
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
}
