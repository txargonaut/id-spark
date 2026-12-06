const http = require("http");
const { Readable } = require("stream");

const PORT = Number(process.env.PORT) || 8080;
const API_KEY = process.env.GEMINI_API_KEY;
const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const GEMINI_BASE = "https://generativelanguage.googleapis.com";

const EXTRA_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (origin === "https://txargonaut.github.io") return true;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return true;
  return EXTRA_ORIGINS.includes(origin);
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  res.setHeader("Vary", "Origin");
  if (isAllowedOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
  }
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const reqUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const path = reqUrl.pathname;

  if (req.method === "GET" && (path === "/" || path === "/health")) {
    return sendJson(res, 200, { ok: true, model: DEFAULT_MODEL });
  }

  // Proxy all Gemini Interactions API routes:
  //   POST   /v1beta/interactions
  //   GET    /v1beta/interactions/:id
  //   POST   /v1beta/interactions/:id/cancel
  //   DELETE /v1beta/interactions/:id
  if (!path.startsWith("/v1beta/interactions")) {
    return sendJson(res, 404, { error: "Not found" });
  }

  if (!API_KEY) {
    return sendJson(res, 500, { error: "GEMINI_API_KEY is not configured on the server." });
  }

  let bodyText = "";
  if (req.method === "POST") {
    bodyText = await readBody(req);
    if (path === "/v1beta/interactions" && bodyText) {
      try {
        const parsed = JSON.parse(bodyText);
        if (!parsed.model) {
          parsed.model = DEFAULT_MODEL;
        }
        bodyText = JSON.stringify(parsed);
      } catch {
        return sendJson(res, 400, { error: "Invalid JSON request body." });
      }
    }
  }

  const upstreamUrl = `${GEMINI_BASE}${path}${reqUrl.search}`;
  const upstreamHeaders = {
    "x-goog-api-key": API_KEY
  };
  if (req.method === "POST") {
    upstreamHeaders["Content-Type"] = "application/json";
  }
  if (req.headers.accept) {
    upstreamHeaders["Accept"] = req.headers.accept;
  }

  try {
    const upstream = await fetch(upstreamUrl, {
      method: req.method,
      headers: upstreamHeaders,
      body: req.method === "POST" && bodyText ? bodyText : undefined
    });

    const contentType = upstream.headers.get("content-type") || "application/json";
    const resHeaders = { "Content-Type": contentType };
    if (contentType.includes("text/event-stream")) {
      resHeaders["Cache-Control"] = "no-cache";
      resHeaders["X-Accel-Buffering"] = "no";
    }
    res.writeHead(upstream.status, resHeaders);

    if (!upstream.body) {
      return res.end();
    }

    // Stream SSE or standard responses directly to the client.
    Readable.fromWeb(upstream.body).pipe(res);
  } catch (err) {
    if (!res.headersSent) {
      sendJson(res, 502, { error: err.message || "Upstream Gemini request failed." });
    } else {
      res.end();
    }
  }
});

server.listen(PORT, () => {
  console.log(`ID Spark Gemini Interactions proxy listening on port ${PORT} (default model: ${DEFAULT_MODEL})`);
});
