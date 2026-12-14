# Prompt: Generate Osteomyelitis Inpatient FHIR R4 Transaction Bundle (US Core 6.1.0 Compliant)

Generate a valid **FHIR R4 `Bundle`** JSON document (`"type": "transaction"`) representing a 3-day inpatient hospitalization for a patient with acute osteomyelitis of the right foot.

## Technical Requirements
- Structure the output as a FHIR R4 transaction `Bundle` where each `entry` has a `urn:uuid:` `fullUrl`, a `resource`, and a `POST` `request`.
- Link all internal references (`subject`, `patient`, `encounter`, `requester`, `author`, `result`, etc.) using the corresponding `urn:uuid:` `fullUrl`s.
- Use appropriate standard terminologies throughout (SNOMED CT for conditions/reactions, RxNorm for medications/allergies, CVX for immunizations, and LOINC for observations, diagnostic reports, and document types).

## Clinical Scenario

### Patient & Care Team
- **Patient**: 54-year-old male (Alexander Graham Bell) from Phoenix, AZ, with an active MRN.
- **Care Team**:
  - Attending Physician: Dr. Elena Rostova (ifNoneExist on FHIR server)
  - Infectious Disease Consultant: Dr. Marcus Vance (ifNoneExist on FHIR server)
  - Podiatrist: Dr. Timothy Shaw

### Medical History, Allergies & Medications
- **Chronic Conditions**: Type 1 diabetes mellitus, mixed hyperlipidemia, peripheral neuropathy, degenerative disc disease (all long-standing, active).
- **Allergy**: Mild medication allergy to penicillin, listed as GI upset
- **Outpatient Medications**: Toujeo 25 units SC daily, Novolog sliding scale, rosuvastatin 20 mg daily, gabapentin 300 mg bid, meloxicam 15 mg daily

### Hospital Course (3-Day Inpatient Stay)
- **Admission (Day 1)**:
  - Admitted with two weeks of worsening right foot pain, erythema, and purulent discharge with an open wound underlying the right 1st MTP joint
  - The patient's PCP prescribed Keflex 500 mg four times daily two months ago and referred him to wound care clinic
  - Was attending wound care clinic, however the wound care nurse noticed increased size and depth of the wound over the last 2 weeks
  - Patient reported low-grade fever of 99.5 F at home intermittently
  - The ED gave one doze of vancomycin and zosyn
  - Admission labs show leukocytosis (WBC ~ 14.3) with elevated inflammatory markers (elevated CRP, ESR, and pro-calcitonin)
  - Blood cultures were drawn
  - XR of the right foot is normal, MRI shows bone marrow edema consistent with acute osteomyelitis of the right first and second metatarsals
  - Vancomycin and zosyn continued by the hospitalist
- **Hospital Day 2**:
  - Podiatry was consulted and recommended surgical debridement and bone biopsy
  - Taken to the OR with typical operative note - specimens sent for microbiology and pathology
  - WBC improved
- **Hospital Day 3**:
  - WBC normal
  - Blood cultures with no growth at 72 hours
  - Bone cultures with MRSA (sensitive to vancomycin, doxycycline, daptomycin, clindamycin, and linezolid)
  - Bone pathology c/w acute osteomyelitis extending to the surgical margin

## Resources to Include
1. **Patient** and **Practitioners** (attending, podiatry, infectious disease physician).  For the attending and infectious disease physicians, use the same resources as @cap-patient-bundle.json but only create new resources on the FHIR server if none exist.
2. **Encounter** (inpatient admission, `in-progress`).
3. **Conditions** (encounter diagnosis of acute osteomyelitis + 4 chronic problem-list items).
4. **AllergyIntolerance** (penicillin allergy).
5. **MedicationRequests** (5 outpatient home medications + 2 inpatient antibiotics).
6. **Vital Signs Observations**: Admission height, weight, and BMI, plus serial vital signs (temperature, SpO2, heart rate, respiratory rate, blood pressure) every ~8 hours across the 3-day stay reflecting the clinical recovery trajectory.
7. **Laboratory Observations & DiagnosticReports**: Daily CBC and Comprehensive Metabolic Panels across all 3 hospital days showing normalizing WBC plus admission inflammatory markers (ESR, CRP, procalcitonin).
8. **Microbiology**: Observations and DiagnosticReports for Blood Culture (no growth at 72 hours) and Bone culture (MRSA)
9. **Radiology**: DiagnosticReports with narrative findings/impressions (base64-encoded `presentedForm` + `conclusion`) for the X-ray and MRI of the right foot
10. **Clinical Notes (`DocumentReference`)**: Base64-encoded plain-text notes (`status`: `current`, `docStatus`: `final`) for the Admission H&P, Hospital Day 2–3 Progress Notes (by the attending), and the Day 2 Podiatry Consultation Note (by Dr. Timothy Shaw).  The H&P and Consult notes should be approximately 1 page in length, while the progress notes should be half a page in length.
