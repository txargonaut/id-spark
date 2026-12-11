# SMART Provider App

A provider-facing SMART on FHIR app for GitHub Pages. A provider signs in against the SMART Health IT R4 sandbox and chooses a patient. The app builds an International Patient Summary from that record and can create a SMART Health Link for it.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | App home and OAuth redirect target. Shows an International Patient Summary and can create a SMART Health Link. |
| `launch.html` | Provider standalone launch. Loads `js/launch.js` to call `FHIR.oauth2.authorize()`. |
| `health.html` | Static hosting smoke check. |
| `css/styles.css` | Application layout and component styles. |
| `js/auth-preload.js` | Synchronous preload check that applies `auth-loading` before first paint when returning from SMART auth. |
| `js/launch.js` | Provider standalone launch script for `launch.html`. |
| `js/config.js` | Configuration constants (`GEMINI_PROXY_URL`, `GEMINI_MODEL`). |
| `js/app.js` | Application entry point, FHIR data loading, and event handlers. |
| `js/render.js` | Dashboard section renderers (demographics, allergies, clinical notes, fever curve, labs, microbiology, imaging, medications, antibiotics). |
| `js/gemini.js` | Clinical context assembly and Gemini Interactions API streaming for the hospital course summary. |
| `js/shl.js` | International Patient Summary bundle construction, encryption, and SMART Health Link / QR generation. |
| `js/utils.js` | Shared date, FHIR coding, observation formatting, and encoding helpers. |
| `images/` | App logo (`logo.png`), favicons (`favicon.ico`, `favicon.png`), and touch icon (`apple-touch-icon.png`). |
| `.nojekyll` | Serves the files as-is on GitHub Pages. |
| `README.md` | Publishing instructions and how to sign in. |

## Publish and verify

1. Put these files, including `.nojekyll`, at the root of a GitHub project repository and push them to `main`.
2. In **Settings → Pages → Build and deployment**, select **Deploy from a branch**, then **main** and **/(root)**. Save.
3. After deployment, open `launch.html`, sign in as a provider, and select a patient. The app opens `index.html` and shows the summary sections. **Create health link** encrypts the summary, hosts it on the public [SHL demo API](https://api.vaxx.link), and shows a QR code you can scan right away.

| Page | Default GitHub Pages URL |
| --- | --- |
| App, after sign-in | `https://<owner>.github.io/<repo>/` |
| Health check | `https://<owner>.github.io/<repo>/health.html` |
| Provider sign-in | `https://<owner>.github.io/<repo>/launch.html` |

These URLs assume a project site with the default domain. A repository named `<owner>.github.io` publishes at `https://<owner>.github.io/`, with the file paths directly under that root. [GitHub Pages setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Provider sign-in

`launch.html` starts a provider standalone launch at the [SMART Health IT R4 sandbox](https://launch.smarthealthit.org/). The scope includes `launch/patient`, `openid`, `fhirUser`, `patient/Patient.read`, and the summary resources (AllergyIntolerance, Condition, MedicationRequest, Immunization, Observation). The sandbox does not implement `Patient/$summary`, so `index.html` assembles the [International Patient Summary](https://hl7.org/fhir/uv/ips/) in the browser. **Create health link** encrypts that document and hosts it on the public [SHL demo API](https://api.vaxx.link), then builds a [SMART Health Link](https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html) you can scan in the [viewer](https://viewer.tcpdev.org/). [HL7 SMART App Launch](https://hl7.org/fhir/smart-app-launch/app-launch.html)
