# <img src="images/logo.png" alt="ID Spark — A SMART on FHIR App" width="280" />

**Draft an infectious disease consult with a stand-alone provider-facing SMART on FHIR app deployed for demo on GitHub Pages. A provider signs in against the SMART Health IT R4 sandbox and chooses a synthetic patient.**

## Overview

The purpose of this app is to assist the busy infectious disease physician in prepping for a new inpatient consult and drafting the routine components of a consult note.  The app obtains clinical data from a FHIR server and leverages the Gemini large language model `gemini-3.8-flash` to summarize the patient's hospital course and create a focused list of infectious disease problems.  The initial draft of the consult note can be edited by the physician and either copied to clipboard, or saved directly back to the EHR using the `DocumentReference.write` scope.

The following FHIR resources are retrieved for **read** access, compliant with the US Core 6.1.0 IG profiles, based on FHIR version R4:
- Patient
- Practitioner
- AllergyIntolerance
- Condition
- MedicationRequest
- Observation
- DocumentReference (clinical notes)
- DiagnosticReport
- Encounter

The following FHIR resource is written back to the FHIR server on demand:
- DocumentReference (infectious disease consult note)

## Author
Jason Gillman, MD, FIDSA 

I am an ABIM board-certified infectious disease physician licensed in the state of Texas.  This app is for demo and is neither endorsed nor recommended for production use.

## Launch Instructions

1. Open the URL: https://txargonaut.github.io/id-spark/
2. Click **Sign In** to begin the SMART app launch sequence.
3. The signing in user defaults to a test provider (Marcus Vance, MD).
4. Choose one of three synthetic patients to explore the app functionality.
    - Note: the synthetic patients are loaded daily at 7:00 AM Central Time via Google Cloud Scheduler
5. Click **Approve**
6. A clinical dashboard should display with patient demographics and allergies at the top.

## Authorization Workflow
- OAuth2 authorization is handled by the JavaScript `fhirclient` library as described here: https://docs.smarthealthit.org/client-js/
- Launch options are configured in `js/launch.js` with option **2** designating a Provider Standalone launch mode.
    
    | Parameter | Value |
    | --- | --- |
    | iss | launch.smarthealthit.org/v/r4/sim/[launchOptions]/fhir |
    | launch | Provider Standalone [2] |
    | scope | `launch/patient openid fhirUser user/Practitioner.read patient/Patient.read patient/AllergyIntolerance.read patient/Condition.read patient/MedicationRequest.read patient/Observation.read patient/DocumentReference.read patient/DocumentReference.write patient/DiagnosticReport.read patient/Encounter.read` |
    | redirect | `index.html`
- The signing in user is pre-configured as Marcus Vance, MD (not a real person)
- Three available synthetic test patients are also preconfigured: Alexander Graham Bell, Alice Markham, Robert James Miller (no relation to any real or imagined individuals)
- `FHIR.oauth2.authorize()` obtains the authorization endpoint and the token endpoint URLs using `.well-known/smart-configuration`, obtains an authorization code with requested scopes, and redirects to `index.html`
- The app is identified by a generic `clientId`, which the sandbox does not validate.  A registered client secret is not required by this public sandbox.
- `FHIR.oauth2.ready()` exchanges the authorization code for an access token using the token endpoint, saves it in `sessionStorage`, and returns a client.

## FHIR Data Retrieval and Use

- The FHIR resources listed above (Overview) are retrieved using the JavaScript `fhirclient` returned by `FHIR.oauth2.ready()`.
- Every clinical resource (AllergyIntolerance, Encounter, Condition, MedicationRequest, Observation, DiagnosticReport, DocumentReference) references the Patient resource via `subject.reference`.  
- Some MedicationRequest and Condition resources reference an Encounter via `encounter.reference` (i.e. inpatient medication orders and encounter diagnoses) while outpatient medications and chronic conditions do not reference an Encounter. 
- In the synthetic test patients, all Observation and DiagnosticReport resources are connected to both Patient and Encounter to reflect the typical use case for this app.

## Application Layout

### Data Visualization
Missing data is handled by `js/render.js` and reports **Not recorded** to the user as needed.
| Feature Card | Description | 
| --- | --- |
| Demographics | Lists `Patient` resource attributes and `Observation` resources (weight, BMI, CrCl) |
| Allergies | Lists `AllergyIntolerance` in a red box if present; returns "Allergies unavailable or not recorded" if no data is returned |
| Problem List | Lists only conditions with a `clinicalStatus` of `active` and distinguishes encounter diagnoses from problem list items |
| Medication List | Lists only medications with a `status` of `active` |
| Clinical Notes | `DocumentReference` resources from the current `Encounter`, organized by date and `type` |
| Fever Curve | Presents a time series of the temperature `Observation` resource (LOINC = `8310-5`) |
| WBC Count | Presents a time series of the WBC count `Observation` resource (LOINC in `[6690-2, 26464-8, 804-5, 33256-9]`) |
| Most Recent Labs | Returns a table of `Observation` resources with `category` of `laboratory` not linked to a microbiology `DiagnosticReport` (i.e. `category != MB`) |
| Imaging | Displays the `conclusion` from `DiagnosticReport` resources with `category = RAD` |
| Microbiology | Displays the `valueCodeableConcept.text` results from `Observation` resources linked via `result` on `DiagnosticReport` resources with `category = MB` |
| Pathology | Displays the `conclusion` from `DiagnosticReport` resources with `category in [CP, SP]` |
| Antibiotics | Filters medications (active and inactive) to antibiotics only.  The `MedicationRequest` FHIR resource does not contain a therapeutic class attribute, so the RxNorm code is passed to the RxNav API endpoint at https://rxnav.nlm.nih.gov/REST/rxclass/class/byRxcui.json to obtain the ATC therapeutic class code for filtering. |

### LLM Output
Proxy endpoint and model can be configured in `js/config.js`.  The model default is `gemini-3.8-flash`.
| Feature Card | Description |
| --- | --- |
| Hospital Course Summary | Sends all available FHIR resources to a Gemini endpoint hosted as a proxy service on Google Cloud Run to create a 1-2 paragraph narrative summary of the hospital course to date |
| ID Problem List | Sends all available FHIR resources to the same Gemini endpoint to construct an infectious disease-focused problem list, similar in style to what a consulting physician might write manually |

### Note Writer
- Clicking **Generate Draft Consult** opens a draft ID consult note for editing
- All fields are editable except patient demographics, vitals, and labs
- The recommendations field is intentionally left blank, as this represents medical decision making
    - **Copy Final Output**: copies to clipboard with HTML and table formatting preserved
    - **Save Draft Note to EHR**: saves the note as plain text with `docStatus = preliminary`. A clinical user would see the note as appearing in "draft" mode in the EHR application.

## Development Considerations and Limitations
- All providers and patients used in this demo are synthetic, and representative FHIR bundles were constructed using the prompt files in `/prompts`
- The FHIR resources used for testing are refreshed every morning at 7:00 AM CT by a Github action triggered by Google Cloud Scheduler
- The Gemini endpoint is hosted as a proxy service in Google Cloud Run with strict usage limitations and allowed request origins
- Gemini API keys are stored in the secret manager in Google Cloud Platform
- RxNav is a free public API endpoint used here to look up therapeutic class and should not be sent any PHI
- The `client.create()` action with `DocumentReference.write` scope saves clinical notes as plain text.  Copy to clipboard is required to preserve HTML formatting.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | App home and OAuth redirect target. Shows the patient dashboard and hospital course summary. |
| `launch.html` | Provider standalone launch. Loads `js/launch.js` to call `FHIR.oauth2.authorize()`. |
| `consult.html` | Draft infectious disease consult note editor page, opened from the patient dashboard. |
| `css/styles.css` | Application layout and component styles. |
| `js/auth-preload.js` | Synchronous preload check that applies `auth-loading` before first paint when returning from SMART auth. |
| `js/launch.js` | Provider standalone launch script for `launch.html`. |
| `js/config.js` | Configuration constants (`GEMINI_PROXY_URL`, `GEMINI_MODEL`). |
| `js/app.js` | Application entry point, FHIR data loading, and event handlers. |
| `js/render.js` | Dashboard section renderers (demographics, allergies, clinical notes, fever curve, labs, microbiology, imaging, medications, antibiotics). |
| `js/gemini.js` | Clinical context assembly and Gemini Interactions API streaming for the hospital course summary and ID problem list. |
| `js/consult-builder.js` | Builds, formats, and serializes draft consult note sections and FHIR `DocumentReference` payloads. |
| `js/consult.js` | Interactive consult note editor, copy/export, and FHIR `DocumentReference` write-back logic for `consult.html`. |
| `js/utils.js` | Shared date, FHIR coding, observation formatting, and clipboard helpers. |
| `images/` | App logo (`logo.png`), favicons (`favicon.ico`, `favicon.png`), and touch icon (`apple-touch-icon.png`). |
| `proxy/` | Cloud Run proxy for the Gemini Interactions API (`server.js`, `package.json`, `README.md`). |
| `test-data/` | Synthetic FHIR R4 patient bundles (`cap-patient-bundle.json`, `hiv-patient-bundle.json`, `osteo-patient-bundle.json`) and upload script (`upload-patient.sh`). |
| `prompts/` | Design and generation prompts for the consult note structure (`consult-structure.md`) and synthetic patient bundles. |
| `.github/workflows/upload-patient.yml` | GitHub Actions workflow (`workflow_dispatch`) to upload test patient bundles to a FHIR server. |
| `.nojekyll` | Serves the files as-is on GitHub Pages. |
| `README.md` | Publishing instructions and how to sign in. |

## Kill the Clipboard Initiative
- Not applicable for this provider-facing application

## Acknowledgements

Daniel Bach and William Laolagi for the **spark** of inspiration!
