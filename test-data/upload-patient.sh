#!/usr/bin/env bash
set -euo pipefail

FHIR_BASE="${1:-https://launch.smarthealthit.org/v/r4/fhir}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUNDLE_PATH="${SCRIPT_DIR}/cap-patient-bundle.json"

if [[ ! -f "$BUNDLE_PATH" ]]; then
  echo "Bundle not found: $BUNDLE_PATH" >&2
  exit 1
fi

echo "Posting transaction Bundle to ${FHIR_BASE} ..."
RESPONSE_FILE="$(mktemp)"
HTTP_CODE="$(curl -sS -o "$RESPONSE_FILE" -w "%{http_code}" \
  -X POST "${FHIR_BASE}" \
  -H "Content-Type: application/fhir+json" \
  -H "Accept: application/fhir+json" \
  --data-binary "@${BUNDLE_PATH}")"

if [[ "$HTTP_CODE" -lt 200 || "$HTTP_CODE" -ge 300 ]]; then
  echo "Upload failed with HTTP ${HTTP_CODE}:" >&2
  cat "$RESPONSE_FILE" >&2
  rm -f "$RESPONSE_FILE"
  exit 1
fi

python3 - "$RESPONSE_FILE" "$FHIR_BASE" <<'PYEOF'
import json
import sys

resp_path, fhir_base = sys.argv[1], sys.argv[2]
with open(resp_path, "r", encoding="utf-8") as f:
    data = json.load(f)

entries = data.get("entry", [])
print(f"Transaction succeeded: {len(entries)} resources created.")
for entry in entries:
    loc = entry.get("response", {}).get("location", "")
    if loc.startswith("Patient/") or "/Patient/" in loc:
        patient_id = loc.split("Patient/")[-1].split("/")[0]
        print(f"Created Patient ID: {patient_id}")
        print(f"Patient URL: {fhir_base.rstrip('/')}/Patient/{patient_id}")
        break
PYEOF

rm -f "$RESPONSE_FILE"
