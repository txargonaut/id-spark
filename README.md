# SMART Provider App

A provider-facing SMART on FHIR app for GitHub Pages. It launches from an EHR (such as the SMART Health IT R4 sandbox) using a Provider EHR SMART launch, builds an International Patient Summary for the patient in context, and can create a SMART Health Link for it.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | App home and OAuth redirect target. Shows an International Patient Summary and can create a SMART Health Link. |
| `launch.html` | Provider EHR launch endpoint. Reads `iss` and `launch` from the query string and calls `FHIR.oauth2.authorize()`. |
| `health.html` | Static hosting smoke check. |
| `.nojekyll` | Serves the files as-is on GitHub Pages. |
| `README.md` | Publishing instructions and how to launch from an EHR. |

## Publish and verify

1. Put these files, including `.nojekyll`, at the root of a GitHub project repository and push them to `main`.
2. In **Settings → Pages → Build and deployment**, select **Deploy from a branch**, then **main** and **/(root)**. Save.
3. After deployment, open the [SMART Health IT Launcher](https://launch.smarthealthit.org/), choose **Provider EHR Launch**, pick a practitioner and patient, set **App Launch URL** to `https://<owner>.github.io/<repo>/launch.html`, and click **Launch**. The app opens `index.html` and shows the summary sections. **Create health link** encrypts the summary, hosts it on the public [SHL demo API](https://api.vaxx.link), and shows a QR code you can scan right away.

| Page | Default GitHub Pages URL |
| --- | --- |
| App, after launch | `https://<owner>.github.io/<repo>/` |
| Health check | `https://<owner>.github.io/<repo>/health.html` |
| EHR launch endpoint | `https://<owner>.github.io/<repo>/launch.html` |

These URLs assume a project site with the default domain. A repository named `<owner>.github.io` publishes at `https://<owner>.github.io/`, with the file paths directly under that root. [GitHub Pages setup](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Provider EHR launch

`launch.html` handles a Provider EHR launch (`?iss=...&launch=...`) from an EHR or the [SMART Health IT R4 sandbox](https://launch.smarthealthit.org/). The scope includes `launch openid fhirUser patient/Patient.read` plus the summary resources (AllergyIntolerance, Condition, MedicationRequest, Immunization, Observation). The sandbox does not implement `Patient/$summary`, so `index.html` assembles the [International Patient Summary](https://hl7.org/fhir/uv/ips/) in the browser. **Create health link** encrypts that document and hosts it on the public [SHL demo API](https://api.vaxx.link), then builds a [SMART Health Link](https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html) you can scan in the [viewer](https://viewer.tcpdev.org/). [HL7 SMART App Launch](https://hl7.org/fhir/smart-app-launch/app-launch.html)
