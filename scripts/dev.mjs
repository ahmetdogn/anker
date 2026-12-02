// Minimal local dev server: static files + /api/* handlers (Vercel-style req/res shim).
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("..", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  if (url.pathname.startsWith("/api/")) {
    let body = ""; for await (const c of req) body += c;
    req.body = body ? JSON.parse(body) : {};
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(o)); };
    try { const mod = await import(join(root, url.pathname + ".js") + "?t=" + Date.now()); await mod.default(req, res); }
    catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: e.message })); }
    return;
  }
  const p = normalize(join(root, url.pathname === "/" ? "index.html" : url.pathname));
  if (!p.startsWith(root) || p.includes("/api/") || p.includes("/scripts/")) { res.statusCode = 404; return res.end(); }
  try { res.setHeader("content-type", types[extname(p)] || "text/plain"); res.end(await readFile(p)); }
  catch { res.statusCode = 404; res.end("not found"); }
}).listen(3005, () => console.log("http://localhost:3005"));
