import { buildProfile, memoryAnchors, saveRow } from "./_lib.js";
// POST { text, consent } -> life profile (+ memory anchors from Tavily)
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const text = String(req.body?.text ?? "").trim();
  if (text.length < 40) return res.status(400).json({ error: "Please describe your relative in a few sentences." });
  if (text.length > 6000) return res.status(413).json({ error: "Max 6000 characters." });
  try {
    const { profile, latency_ms } = await buildProfile(text);
    profile.memory_facts = await memoryAnchors(profile);
    const saved = req.body?.consent === true ? await saveRow("profiles", { id: profile.id, profile }) : false;
    return res.json({ profile, saved, latency_ms });
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
}
