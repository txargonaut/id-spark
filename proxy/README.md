# ID Spark — Gemini Interactions API Proxy (Cloud Run)

Lightweight Cloud Run proxy for the Gemini Interactions API (`/v1beta/interactions`), defaulting to `gemini-3.8-flash`.

- **GCP Project:** `idspark-dev`
- **Region:** `us-south1`
- **Allowed CORS Origins:** `https://txargonaut.github.io` and `http://localhost:*` / `http://127.0.0.1:*`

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

Once deployed, copy the **Service URL** printed by `gcloud run deploy` (for example, `https://id-spark-gemini-proxy-xxxxx-vp.a.run.app`) and set `GEMINI_PROXY_URL` in `../index.html`.
