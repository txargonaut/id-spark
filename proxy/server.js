const http = require("http");
const { Readable } = require("stream");

const PORT = Number(process.env.PORT) || 8080;
const API_KEY = process.env.GEMINI_API_KEY;
const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const GEMINI_BASE = "https://generativelanguage.googleapis.com";
const MAX_BODY_BYTES = Number(process.env.MAX_BODY_BYTES) || 256 * 1024;
const RATE_LIMIT_WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS) || 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 10;
const MAX_RATE_LIMIT_ENTRIES = 10000;

const FALLBACK_SYSTEM_INSTRUCTION = process.env.SYSTEM_INSTRUCTION || "";

const EXTRA_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const rateLimitMap = new Map();

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin)) return false;
  if (origin === "https://txargonaut.github.io") return true;
  if (EXTRA_ORIGINS.includes(origin)) return true;
  return false;
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  res.setHeader("Vary", "Origin");
  if (isAllowedOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept");
  }
}

function sendJson(res, status, payload, extraHeaders) {
  res.writeHead(status, { "Content-Type": "application/json", ...extraHeaders });
  res.end(JSON.stringify(payload));
}

function getClientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) {
      // Cloud Run appends the real client IP on the right side of X-Forwarded-For.
      return parts[parts.length - 1];
    }
  }
  return req.socket.remoteAddress || "unknown";
}

function checkRateLimit(ip) {
  const now = Date.now();
  if (rateLimitMap.size >= MAX_RATE_LIMIT_ENTRIES) {
    for (const [key, entry] of rateLimitMap) {
      if (now >= entry.resetAt) {
        rateLimitMap.delete(key);
      }
    }
    if (rateLimitMap.size >= MAX_RATE_LIMIT_ENTRIES) {
      const oldestKey = rateLimitMap.keys().next().value;
      if (oldestKey !== undefined) rateLimitMap.delete(oldestKey);
    }
  }

  let entry = rateLimitMap.get(ip);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
  }
  entry.count += 1;
  rateLimitMap.set(ip, entry);

  if (entry.count > RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec };
  }
  return { allowed: true };
}

async function readBody(req, maxBytes) {
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > maxBytes) {
      const err = new Error("Request body too large.");
      err.code = "PAYLOAD_TOO_LARGE";
      throw err;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    if (req.headers.origin && !isAllowedOrigin(req.headers.origin)) {
      return sendJson(res, 403, { error: "Origin not allowed." });
    }
    res.writeHead(204);
    return res.end();
  }

  const reqUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const path = reqUrl.pathname;

  if (req.method === "GET" && (path === "/" || path === "/health")) {
    return sendJson(res, 200, { ok: true, model: DEFAULT_MODEL });
  }

  if (path !== "/v1beta/interactions") {
    return sendJson(res, 404, { error: "Not found" });
  }

  if (req.method !== "POST") {
    return sendJson(res, 405, { error: "Method not allowed." }, { Allow: "POST, OPTIONS" });
  }

  if (!isAllowedOrigin(req.headers.origin)) {
    return sendJson(res, 403, { error: "Origin not allowed." });
  }

  const rateLimit = checkRateLimit(getClientIp(req));
  if (!rateLimit.allowed) {
    return sendJson(
      res,
      429,
      { error: "Too many requests. Please try again shortly." },
      { "Retry-After": String(rateLimit.retryAfterSec) }
    );
  }

  const contentLength = Number(req.headers["content-length"]);
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return sendJson(res, 413, { error: "Request body too large." }, { Connection: "close" });
  }

  let bodyText;
  try {
    bodyText = await readBody(req, MAX_BODY_BYTES);
  } catch (err) {
    if (err.code === "PAYLOAD_TOO_LARGE") {
      return sendJson(res, 413, { error: "Request body too large." }, { Connection: "close" });
    }
    return sendJson(res, 400, { error: "Failed to read request body." });
  }

  let parsed;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return sendJson(res, 400, { error: "Invalid JSON request body." });
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return sendJson(res, 400, { error: "Invalid JSON request body." });
  }

  if (typeof parsed.input !== "string" || !parsed.input.trim()) {
    return sendJson(res, 400, { error: "Request body must include a non-empty string 'input'." });
  }

  if (parsed.system_instruction !== undefined && typeof parsed.system_instruction !== "string") {
    return sendJson(res, 400, { error: "Request body field 'system_instruction' must be a string." });
  }

  const ALLOWED_THINKING_LEVELS = new Set(["minimal", "low", "medium", "high"]);
  let thinkingLevel = "low";
  if (parsed.generation_config !== undefined) {
    if (typeof parsed.generation_config !== "object" || parsed.generation_config === null || Array.isArray(parsed.generation_config)) {
      return sendJson(res, 400, { error: "Request body field 'generation_config' must be an object." });
    }
    if (parsed.generation_config.thinking_level !== undefined) {
      if (typeof parsed.generation_config.thinking_level !== "string" || !ALLOWED_THINKING_LEVELS.has(parsed.generation_config.thinking_level)) {
        return sendJson(res, 400, { error: "Request body field 'generation_config.thinking_level' must be one of: minimal, low, medium, high." });
      }
      thinkingLevel = parsed.generation_config.thinking_level;
    }
  }

  if (!API_KEY) {
    return sendJson(res, 500, { error: "GEMINI_API_KEY is not configured on the server." });
  }

  const systemInstruction =
    typeof parsed.system_instruction === "string" && parsed.system_instruction.trim()
      ? parsed.system_instruction
      : FALLBACK_SYSTEM_INSTRUCTION;

  // Enforce model and store policy server-side; forward client system_instruction and validated thinking_level.
  const upstreamPayload = {
    model: DEFAULT_MODEL,
    store: false,
    stream: parsed.stream !== false,
    generation_config: { thinking_level: thinkingLevel },
    input: parsed.input
  };
  if (systemInstruction) {
    upstreamPayload.system_instruction = systemInstruction;
  }

  const upstreamUrl = `${GEMINI_BASE}/v1beta/interactions`;
  const upstreamHeaders = {
    "x-goog-api-key": API_KEY,
    "Content-Type": "application/json"
  };
  if (req.headers.accept) {
    upstreamHeaders["Accept"] = req.headers.accept;
  }

  const controller = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const upstream = await fetch(upstreamUrl, {
      method: "POST",
      headers: upstreamHeaders,
      body: JSON.stringify(upstreamPayload),
      signal: controller.signal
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
    if (err.name === "AbortError" && res.writableEnded) {
      return;
    }
    if (!res.headersSent) {
      sendJson(res, 502, { error: err.message || "Upstream Gemini request failed." });
    } else {
      res.end();
    }
  }
});

server.listen(PORT, () => {
  console.log(
    `ID Spark Gemini Interactions proxy listening on port ${PORT} (model: ${DEFAULT_MODEL})`
  );
});
