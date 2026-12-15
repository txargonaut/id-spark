# Prompt: Generate HIV Inpatient FHIR R4 Transaction Bundle (US Core 6.1.0 Compliant)

Generate a valid **FHIR R4 `Bundle`** JSON document (`"type": "transaction"`) representing a 6-day inpatient hospitalization for a patient with advanced AIDS and multiple opportunistic infections.

## Technical Requirements
- Structure the output as a FHIR R4 transaction `Bundle` where each `entry` has a `urn:uuid:` `fullUrl`, a `resource`, and a `POST` `request`.
- Link all internal references (`subject`, `patient`, `encounter`, `requester`, `author`, `result`, etc.) using the corresponding `urn:uuid:` `fullUrl`s.
- Use appropriate standard terminologies throughout (SNOMED CT for conditions/reactions, RxNorm for medications/allergies, CVX for immunizations, and LOINC for observations, diagnostic reports, and document types).

## Clinical Scenario

### Patient & Care Team
- **Patient**: 31-year-old female (Alice Markham) from Dallas, TX, with an active MRN.
- **Care Team**:
  - Attending Physician: Dr. Elena Rostova (ifNoneExist on FHIR server)
  - Infectious Disease Consultant: Dr. Marcus Vance (ifNoneExist on FHIR server)
  - Gastroenterologist: Dr. Jeff Perl

### Medical History, Allergies & Medications
- **Chronic Conditions**: HIV (diagnosed 2016), osteonecrosis of the left hip, carpal tunnel syndrome (right wrist), peripheral neuropathy, bipolar 1 disorder, methamphetamine dependence
- **Allergy**: Abacavir (hypersensitivity, HLA-B5701+)
- **Outpatient Medications**: Biktarvy 1 tab daily, ibuprofen 800 mg tid, pregabalin 75 mg bid, Bactrim DS one tab daily, lamotrigine 200 mg one tab daily

### Hospital Course (6-Day Inpatient Stay)
- **Admission (Day 1)**:
  - The patient has long-standing HIV, diagnosed in 2016 and has been non-adherent to HAART (Biktarvy).  Her last CD4 count in clinic was 23.  She presents to the hospital with fever, weight loss, a swollen lymph node in the left axilla, dysphagia, diarrhea, and lower abdominal pain.  She has lost 24 lbs in the last 3 months.  The attending physician starts vancomycin, zosyn, and fluconazole, and consults gastroenterology.
- **Hospital Day 2**:
  - The gastroenterologist leaves a progress note with plans for an EGD and colonoscopy.  Stool studies are sent.  Work up for opportunistic infections is ordered, including plasma CMV PCR, urine histoplasma antigen, fungal antibodies, AFB blood culture, and fungal blood culture.  The patient is not improved today.
- **Hospital Day 3**:
  - EGD and colonoscopy are done by the gastroenterologist.  Ulcerations are noted in both the esophagus and colon.  Biopsies are taken.  Still no improvement, and the patient has worsening renal function.  Vancomycin is changed to daptomycin and zosyn is changed to ceftriaxone.  Fluconazole is continued.  CT chest/abdomen/pelvis is done with findings of diffuse abdominal lymphadenopathy and bilateral axillary lymphadenopathy.  There are also findings of diffuse colitis in the abdomen.  CT chest is normal.
- **Hospital Day 4**:
  - CMV PCR results with 34,542 copies/mL and urine histo antigen is positive at 18 ng/mL.  The attending starts ganciclovir 5 mg/kg IV q12h and orders an infectious disease consult.  Fluconazole, daptomycin, and ceftriaxone are continued.
- **Hospital Day 5**:
  - The esophageal biopsy result stains positive for CMV with typical histopathologic findings.  The colon biopsy shows a dense lymphohistiocytic infiltrate expanding the lamina propria and submucosa, with macrophages packed with numerous small (2–4 µm), round-to-oval intracellular yeast forms.  The attending physician realizes she forgot to page the infectious disease physician.  Ceftriaxone and daptomycin are discontinued.  Fluconazole and ganciclovir are continued.  The attending also orders an FNA of the left axillary lymph node.
- **Hospital Day 6**:
  - The AFB blood culture is now positive, pending identification.  The attending physician is considering FNA of the left axillary lymph node.  The patient reports less dysphagia and PO intake is improved.  She is afebrile.  Creatinine has been stable the last two days with IV fluids.  She still has explosive diarrhea, so fluconazole is changed to liposomal amphotericin B 3 mg/kg IV q24h.

## Resources to Include
1. **Patient** and **Practitioners** (attending, gastroenterologist, infectious disease physician).  For the attending and infectious disease physicians, use the same resources as @cap-patient-bundle.json but only create new resources on the FHIR server if none exist.
2. **Encounter** (inpatient admission, `in-progress`).
3. **Conditions** (encounter diagnoses of AIDS, CMV esophagitis, histoplasmosis, and disseminated MAC, plus all chronic problem-list items).
4. **AllergyIntolerance** (abacavir).
5. **MedicationRequests** (all outpatient medications + the antimicrobials started and stopped in the hospital with appropriate start and end dates).
6. **Vital Signs Observations**: Admission height, weight, and BMI, plus serial vital signs (temperature, SpO2, heart rate, respiratory rate, blood pressure) every ~8 hours across the 6-day stay reflecting a fluctuating course as described above.
7. **Laboratory Observations & DiagnosticReports**: Daily CBC and Comprehensive Metabolic Panels across all 6 hospital days as well as the additional opportunistic infection work up as described above.
8. **Microbiology**: Observations and DiagnosticReports for the AFB and fungal blood cultures
9. **Radiology**: DiagnosticReports with narrative findings/impressions (base64-encoded `presentedForm` + `conclusion`) for the CT chest and CT abdomen/pelvis (both with and without IV contrast)
10. **Clinical Notes (`DocumentReference`)**: Base64-encoded plain-text notes (`status`: `current`, `docStatus`: `final`) for the Admission H&P, Hospital Day Progress Notes (by the attending), and the Day 2 Gastroenterology Consultation Note (by Dr. Jeff Perl). There should also be procedure notes for the EGD and colonoscopy. The H&P and Consult notes should be approximately 1 page in length, while the progress notes and procedure notes should be half a page in length.
