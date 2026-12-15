#!/usr/bin/env bash
set -euo pipefail

FHIR_BASE="${1:-https://launch.smarthealthit.org/v/r4/fhir}"
FHIR_BASE="${FHIR_BASE%/}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUNDLE_PATHS=(
  "${SCRIPT_DIR}/cap-patient-bundle.json"
  "${SCRIPT_DIR}/osteo-patient-bundle.json"
  "${SCRIPT_DIR}/hiv-patient-bundle.json"
)

for bundle_path in "${BUNDLE_PATHS[@]}"; do
  if [[ ! -f "$bundle_path" ]]; then
    echo "Bundle not found: $bundle_path" >&2
    exit 1
  fi
done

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

upload_bundle() {
  local bundle_path="$1"
  local bundle_name
  bundle_name="$(basename "$bundle_path")"

  echo "=== Processing ${bundle_name} ==="

  local patient_ident_json
  patient_ident_json="$("$PYTHON_BIN" - "$bundle_path" <<'PYEOF'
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
    echo "Could not find a Patient identifier in $bundle_path" >&2
    return 1
  }

  local patient_ident_query patient_ident_system patient_ident_value
  patient_ident_query="$("$PYTHON_BIN" -c 'import json,sys; print(json.loads(sys.argv[1])["query"])' "$patient_ident_json")"
  patient_ident_system="$("$PYTHON_BIN" -c 'import json,sys; print(json.loads(sys.argv[1])["system"])' "$patient_ident_json")"
  patient_ident_value="$("$PYTHON_BIN" -c 'import json,sys; print(json.loads(sys.argv[1])["value"])' "$patient_ident_json")"

  echo "Checking if patient (${patient_ident_value}) already exists on ${FHIR_BASE} ..."
  local search_http_code
  search_http_code="$(curl -sS -o "$SEARCH_FILE" -w "%{http_code}" \
    -H "Accept: application/fhir+json" \
    "${FHIR_BASE}/Patient?identifier=${patient_ident_query}")"

  if [[ "$search_http_code" -lt 200 || "$search_http_code" -ge 300 ]]; then
    echo "Patient lookup failed with HTTP ${search_http_code}:" >&2
    cat "$SEARCH_FILE" >&2
    return 1
  fi

  local existing_patient_id
  existing_patient_id="$("$PYTHON_BIN" - "$SEARCH_FILE" "$patient_ident_system" "$patient_ident_value" <<'PYEOF'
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

  if [[ -n "$existing_patient_id" ]]; then
    echo "Patient already exists on ${FHIR_BASE} (ID: ${existing_patient_id}). Skipping upload."
    if [[ "$existing_patient_id" != "unknown" ]]; then
      echo "Patient URL: ${FHIR_BASE}/Patient/${existing_patient_id}"
    fi
    return 0
  fi

  echo "Posting transaction Bundle ${bundle_name} to ${FHIR_BASE} ..."
  local http_code
  http_code="$(curl -sS -o "$RESPONSE_FILE" -w "%{http_code}" \
    -X POST "${FHIR_BASE}" \
    -H "Content-Type: application/fhir+json" \
    -H "Accept: application/fhir+json" \
    --data-binary "@${bundle_path}")"

  if [[ "$http_code" -lt 200 || "$http_code" -ge 300 ]]; then
    echo "Upload failed with HTTP ${http_code}:" >&2
    cat "$RESPONSE_FILE" >&2
    return 1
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
}

for bundle_path in "${BUNDLE_PATHS[@]}"; do
  upload_bundle "$bundle_path"
done
