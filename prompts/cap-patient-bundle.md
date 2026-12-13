# Prompt: Generate CAP Inpatient FHIR R4 Transaction Bundle (US Core 6.1.0 Compliant)

Generate a valid **FHIR R4 `Bundle`** JSON document (`"type": "transaction"`) representing a 4-day inpatient hospitalization for a patient with community-acquired pneumonia (CAP).

## Technical Requirements
- Structure the output as a FHIR R4 transaction `Bundle` where each `entry` has a `urn:uuid:` `fullUrl`, a `resource`, and a `POST` `request`.
- Link all internal references (`subject`, `patient`, `encounter`, `requester`, `author`, `result`, etc.) using the corresponding `urn:uuid:` `fullUrl`s.
- Use appropriate standard terminologies throughout (SNOMED CT for conditions/reactions, RxNorm for medications/allergies, CVX for immunizations, and LOINC for observations, diagnostic reports, and document types).

## Clinical Scenario

### Patient & Care Team
- **Patient**: 68-year-old male (Robert James Miller) from Boston, MA, with an active MRN.
- **Care Team**:
  - Attending Physician: Dr. Elena Rostova
  - Infectious Disease Consultant: `logged in user`
  - Pulmonologist: Dr. Barry Nicolas

### Medical History, Allergies & Medications
- **Chronic Conditions**: Type 2 diabetes mellitus, essential hypertension, and hypothyroidism (all long-standing, active).
- **Allergy**: High-criticality medication allergy to sulfonamide (sulfa) antibiotics, causing a moderate generalized maculopapular rash and urticaria.
- **Outpatient Medications**: Metformin 500 mg twice daily, Lisinopril 10 mg daily, and Levothyroxine 75 mcg daily.
- **Immunizations**: Seasonal influenza vaccine (recent) and pneumococcal conjugate vaccine (PCV20, ~2 years prior).

### Hospital Course (4-Day Inpatient Stay)
- **Admission (Day 1)**:
  - Admitted with 3 days of worsening fever, rigors, productive cough with rust-colored sputum, and dyspnea.
  - Initially febrile (~38.7–39.2 °C), tachycardic, tachypneic, mildly hypertensive, and hypoxemic (SpO2 ~87% on room air, improving on 3 L/min nasal cannula). Physical exam notable for right lower lobe rales/crackles.
  - Started on empiric IV Ceftriaxone (1 g q24h) and Azithromycin (500 mg daily). Home Lisinopril and Levothyroxine continued; Metformin held acutely.
  - Admission labs show leukocytosis (WBC ~16.8), mild pre-renal azotemia/elevated glucose, and markedly elevated inflammatory markers (ESR, CRP, procalcitonin).
  - Chest X-ray shows dense right lower lobe airspace opacity with air bronchograms and a small right parapneumonic pleural effusion. Blood cultures (2 sets) and sputum culture are collected. Pulmonary consultation is requested.
- **Hospital Day 2**:
  - Pulmonary consult reviews a non-contrast CT chest confirming dense RLL lobar consolidation and a small (~1.4 cm), free-flowing right parapneumonic effusion without loculation, empyema, or cavitation; recommends against thoracentesis and advises continuing antibiotics and weaning oxygen as tolerated.
  - Fever begins trending down, oxygen requirement improves (weaned to 2 L/min NC), WBC improves, and Azithromycin is transitioned from IV to oral.
- **Hospital Day 3**:
  - Continued clinical and laboratory improvement; weaned to 1 L/min NC.
  - Sputum culture returns positive for *Haemophilus influenzae* (beta-lactamase negative, susceptible to ceftriaxone and azithromycin). Blood cultures remain negative.
- **Hospital Day 4**:
  - Afebrile, breathing comfortably on room air (SpO2 ~97%), ambulating in the hallway.
  - WBC and renal function normalized; blood cultures finalized as no growth at 72 hours. Preparing for discharge home on oral therapy.

## Resources to Include
1. **Patient** and **Practitioners** (attending + pulmonologists).
2. **Encounter** (inpatient admission, `in-progress`).
3. **Conditions** (encounter diagnosis of CAP + 3 chronic problem-list items).
4. **AllergyIntolerance** (sulfa allergy).
5. **MedicationRequests** (3 outpatient home medications + 2 inpatient antibiotics).
6. **Immunizations** (influenza and PCV20).
7. **Vital Signs Observations**: Admission height, weight, and BMI, plus serial vital signs (temperature, SpO2, heart rate, respiratory rate, blood pressure) every ~8 hours across the 4-day stay reflecting the clinical recovery trajectory.
8. **Laboratory Observations & DiagnosticReports**: Daily CBC and Comprehensive Metabolic Panels across all 4 hospital days showing normalizing WBC, glucose, and renal function, plus admission inflammatory markers (ESR, CRP, procalcitonin).
9. **Microbiology**: Observations and DiagnosticReports for Blood Culture (no growth at 72 hours) and Sputum Culture (*Haemophilus influenzae*).
10. **Radiology**: DiagnosticReports with narrative findings/impressions (base64-encoded `presentedForm` + `conclusion`) for the Day 1 Chest X-ray and Day 2 CT Chest.
11. **Clinical Notes (`DocumentReference`)**: Base64-encoded plain-text notes (`status`: `current`, `docStatus`: `final`) for the Admission H&P, Hospital Day 1–4 Progress Notes (by the attending), and the Day 2 Pulmonary Medicine Consultation Note (by Dr. Barry Nicolas).
