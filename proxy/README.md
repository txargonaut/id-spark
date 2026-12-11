# ID Spark — Gemini Interactions API Proxy (Cloud Run)

Lightweight Cloud Run proxy for the Gemini Interactions API (`POST /v1beta/interactions`), defaulting to `gemini-3.8-flash`.

- **GCP Project:** `idspark-dev`
- **Region:** `us-south1`
- **Allowed CORS Origins:** `https://txargonaut.github.io` (plus optional `ALLOWED_ORIGINS`; `localhost` / `127.0.0.1` is disabled unless `ALLOW_LOCALHOST=true`)

## Security Guardrails

- **Origin enforcement:** Requests to `POST /v1beta/interactions` (and preflight `OPTIONS` with an `Origin` header) are rejected with `403` unless the `Origin` matches the allowlist.
- **Narrow surface area:** Only `GET /health` (or `/`) and `POST /v1beta/interactions` are exposed; other methods or subpaths return `405` / `404`.
- **Server-enforced model & system instruction:** Callers cannot override `model`, `store`, `generation_config`, or `system_instruction`.
- **Payload & rate limits:** Request bodies are capped (`256 KB` default, `413` if exceeded) and per-IP requests are rate-limited (`10` requests/minute default, `429` with `Retry-After`).

## Environment Variables

| Variable | Default | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | *(required)* | Gemini API key (stored in Secret Manager on Cloud Run). |
| `GEMINI_MODEL` | `gemini-3.8-flash` | Upstream Gemini model enforced by the proxy. |
| `ALLOW_LOCALHOST` | `false` | Set to `true` for local development to allow `http://localhost:*` and `http://127.0.0.1:*` origins. |
| `ALLOWED_ORIGINS` | `""` | Comma-separated extra allowed origins. |
| `MAX_BODY_BYTES` | `262144` | Maximum request body size in bytes (`256 KB`). |
| `RATE_LIMIT_MAX_REQUESTS` | `10` | Maximum `POST /v1beta/interactions` requests per IP per window. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate limit window duration in milliseconds (`1 minute`). |
| `SYSTEM_INSTRUCTION` | *(ID consult prompt)* | Override the server-enforced system instruction. |

## Local Development

Run the proxy locally with `ALLOW_LOCALHOST=true` while serving the static site on `http://localhost:8000`:

```bash
cd proxy
ALLOW_LOCALHOST=true GEMINI_API_KEY="YOUR_GEMINI_API_KEY" npm start
```

On Windows PowerShell:

```powershell
cd proxy
$env:ALLOW_LOCALHOST = "true"
$env:GEMINI_API_KEY = "YOUR_GEMINI_API_KEY"
npm start
```

Point `GEMINI_PROXY_URL` in `../js/config.js` to `http://localhost:8080` while testing locally (and switch it back before pushing).

## Deploy to Cloud Run

Run these commands from the `proxy/` directory:

```bash
# 1. Select the project
gcloud config set project idspark-dev

# 2. Enable required APIs (first time only)
gcloud services enable run.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com

# 3. Store your Gemini API key in Secret Manager
printf "%s" "YOUR_GEMINI_API_KEY" | gcloud secrets create gemini-api-key --data-file=-

# 4. Deploy to Cloud Run (us-south1)
gcloud run deploy id-spark-gemini-proxy \
  --source . \
  --region us-south1 \
  --allow-unauthenticated \
  --max-instances 2 \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest
```

Once deployed, copy the **Service URL** printed by `gcloud run deploy` (for example, `https://id-spark-gemini-proxy-xxxxx-vp.a.run.app`) and set `GEMINI_PROXY_URL` in `../js/config.js`.

> **Billing protection:** Because `Origin` headers can be spoofed outside a browser, also configure per-minute/per-day **Gemini API quotas** and a **GCP billing budget alert** in Google Cloud Console to strictly cap worst-case usage.
