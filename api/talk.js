import { companionReply } from "./_lib.js";
// POST { profile, history, message } -> companion reply. Stateless: nothing stored here.
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const { profile, history = [], message = "" } = req.body || {};
  if (!profile || !String(message).trim()) return res.status(400).json({ error: "profile and message are required" });
  if (String(message).length > 2000) return res.status(413).json({ error: "Message too long." });
  try {
    return res.json(await companionReply(profile, history, String(message)));
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
}
