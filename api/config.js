import { MODEL } from "./_lib.js";
export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.json({
    model: MODEL,
    supabase: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY),
    tavily: Boolean(process.env.TAVILY_API_KEY),
    stripe: { family: process.env.STRIPE_LINK_FAMILY || "", care: process.env.STRIPE_LINK_CARE || "" },
  });
}
