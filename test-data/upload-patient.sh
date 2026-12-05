#!/usr/bin/env bash
set -euo pipefail

FHIR_BASE="${1:-https://launch.smarthealthit.org/v/r4/fhir}"
FHIR_BASE="${FHIR_BASE%/}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUNDLE_PATH="${SCRIPT_DIR}/cap-patient-bundle.json"

if [[ ! -f "$BUNDLE_PATH" ]]; then
  echo "Bundle not found: $BUNDLE_PATH" >&2
  exit 1
fi

PYTHON_BIN=""
for candidate in python3 python; do
  if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c "import sys" >/dev/null 2>&1; then
    PYTHON_BIN="$candidate"
    break
  fi
done

if [[ -z "$PYTHON_BIN" ]]; then
  echo "Python is required (neither python3 nor python is available)." >&2
  exit 1
fi

SEARCH_FILE="$(mktemp)"
RESPONSE_FILE="$(mktemp)"
trap 'rm -f "$SEARCH_FILE" "$RESPONSE_FILE"' EXIT

PATIENT_IDENT_JSON="$("$PYTHON_BIN" - "$BUNDLE_PATH" <<'PYEOF'
import json
import sys
import urllib.parse

with open(sys.argv[1], "r", encoding="utf-8") as f:
    bundle = json.load(f)

for entry in bundle.get("entry", []):
    res = entry.get("resource", {})
    if res.get("resourceType") == "Patient":
        for ident in res.get("identifier", []):
            value = ident.get("value")
            if value:
                print(json.dumps({
                    "system": ident.get("system", ""),
                    "value": value,
                    "query": urllib.parse.quote(value, safe=""),
                }))
                sys.exit(0)

sys.exit(1)
PYEOF
)" || {
  echo "Could not find a Patient identifier in $BUNDLE_PATH" >&2
  exit 1
}

PATIENT_IDENT_QUERY="$("$PYTHON_BIN" -c 'import json,sys; print(json.loads(sys.argv[1])["query"])' "$PATIENT_IDENT_JSON")"
PATIENT_IDENT_SYSTEM="$("$PYTHON_BIN" -c 'import json,sys; print(json.loads(sys.argv[1])["system"])' "$PATIENT_IDENT_JSON")"
PATIENT_IDENT_VALUE="$("$PYTHON_BIN" -c 'import json,sys; print(json.loads(sys.argv[1])["value"])' "$PATIENT_IDENT_JSON")"

echo "Checking if patient already exists on ${FHIR_BASE} ..."
SEARCH_HTTP_CODE="$(curl -sS -o "$SEARCH_FILE" -w "%{http_code}" \
  -H "Accept: application/fhir+json" \
  "${FHIR_BASE}/Patient?identifier=${PATIENT_IDENT_QUERY}")"

if [[ "$SEARCH_HTTP_CODE" -lt 200 || "$SEARCH_HTTP_CODE" -ge 300 ]]; then
  echo "Patient lookup failed with HTTP ${SEARCH_HTTP_CODE}:" >&2
  cat "$SEARCH_FILE" >&2
  exit 1
fi

EXISTING_PATIENT_ID="$("$PYTHON_BIN" - "$SEARCH_FILE" "$PATIENT_IDENT_SYSTEM" "$PATIENT_IDENT_VALUE" <<'PYEOF'
import json
import sys

search_path, expected_system, expected_value = sys.argv[1], sys.argv[2], sys.argv[3]
with open(search_path, "r", encoding="utf-8") as f:
    data = json.load(f)

for entry in data.get("entry", []):
    res = entry.get("resource", {})
    if res.get("resourceType") != "Patient":
        continue
    for ident in res.get("identifier", []):
        if ident.get("value") == expected_value and (
            not expected_system or ident.get("system", "") == expected_system
        ):
            print(res.get("id") or "unknown")
            sys.exit(0)
PYEOF
)"

if [[ -n "$EXISTING_PATIENT_ID" ]]; then
  echo "Patient already exists on ${FHIR_BASE} (ID: ${EXISTING_PATIENT_ID}). Skipping upload."
  if [[ "$EXISTING_PATIENT_ID" != "unknown" ]]; then
    echo "Patient URL: ${FHIR_BASE}/Patient/${EXISTING_PATIENT_ID}"
  fi
  exit 0
fi

echo "Posting transaction Bundle to ${FHIR_BASE} ..."
HTTP_CODE="$(curl -sS -o "$RESPONSE_FILE" -w "%{http_code}" \
  -X POST "${FHIR_BASE}" \
  -H "Content-Type: application/fhir+json" \
  -H "Accept: application/fhir+json" \
  --data-binary "@${BUNDLE_PATH}")"

if [[ "$HTTP_CODE" -lt 200 || "$HTTP_CODE" -ge 300 ]]; then
  echo "Upload failed with HTTP ${HTTP_CODE}:" >&2
  cat "$RESPONSE_FILE" >&2
  exit 1
fi

"$PYTHON_BIN" - "$RESPONSE_FILE" "$FHIR_BASE" <<'PYEOF'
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
        print(f"Patient URL: {fhir_base}/Patient/{patient_id}")
        break
PYEOF
