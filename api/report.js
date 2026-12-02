import { dailyReport, localSupport, saveRow } from "./_lib.js";
// POST { profile, transcript, baseline, language, consent } -> caregiver report + change alert + local support
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const { profile, transcript = [], baseline = [], language = "English" } = req.body || {};
  if (!profile || !transcript.length) return res.status(400).json({ error: "No conversation yet today." });
  try {
    const [report, support] = await Promise.all([dailyReport(profile, transcript.slice(-80), baseline, language), localSupport(profile)]);
    if (req.body?.consent === true) await saveRow("reports", { profile_id: profile.id, report });
    return res.json({ ...report, support });
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
}
