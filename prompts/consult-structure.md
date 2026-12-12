# Draft Consult Note
The draft consult note generated should be structured in the order below.  All text in the window should be editable.  For specific sections listed as "hardcoded," use the exact block of text provided.  Otherwise pull from the FHIR data and narrative output from Gemini.

## Patient Information
- Name
- DOB
- MRN

## Consult Request
- Requesting Physician: `form field for the user to fill in`
- Reason for Consult: `form field for the user to fill in`

## HPI
- Include the AI-generated hospital course summary from @index.html

## Past/Family/Social History (hardcoded as below)
Past/family/social history reviewed in EMR

## Active Problems
- Include the Problem List

## Current Medications
- Include the Inpatient Medication List

## Allergies
- Include the Allergy List

## ROS (hardcoded as below)
- Constitutional: Denies fever, chills, night sweats, unintentional weight loss or gain, or fatigue.
- HEENT: Denies headache, vision changes, diplopia, eye pain or discharge, hearing loss, tinnitus, ear pain, nasal congestion or discharge, epistaxis, sore throat, or dysphagia.
- Cardiovascular: Denies chest pain, pressure, or tightness, palpitations, orthopnea, paroxysmal nocturnal dyspnea, or lower extremity edema.
- Respiratory: Denies shortness of breath, dyspnea on exertion, cough, sputum production, hemoptysis, or wheezing.
- Gastrointestinal: Denies nausea, vomiting, diarrhea, constipation, abdominal pain, hematemesis, melena, or hematochezia.
- Genitourinary: Denies dysuria, frequency, urgency, hematuria, or incontinence.
- Musculoskeletal: Denies arthralgias, myalgias, joint swelling, stiffness, or back pain.
- Skin: Denies rashes, pruritus, bruising, or non-healing lesions.
- Neurologic: Denies dizziness, lightheadedness, syncope, focal weakness, numbness, paresthesias, or tremors.
- Psychiatric: Denies depressed mood, anhedonia, excessive anxiety, or suicidal ideation.
- Endocrine: Denies heat or cold intolerance, polydipsia, or polyphagia.
- Hematologic/Lymphatic: Denies easy bruising, abnormal bleeding, or tender lymphadenopathy.

## Vital Signs
- Include the most recent set of vital signs, including height and weight

## Physical Exam (hardcoded as below)
- Gen: NAD, A&Ox3
- HEENT: PERRL, EOMI, OP clear
- Neck: supple, no thyromegaly or lymphadenopathy
- CV: RRR, no murmurs
- Chest: CTAB, no wheezing or ronchi
- Abd: soft, non-tender, non-distended, normal BS
- Ext: no edema, normal ROM
- Skin: no rash or jaundice
- Neuro: CN II-XII grossly intact, strength 5/5 throughout
- Psych: normal affect, normal judgment and insight

## Laboratory
- Include the latest BUN, Creatinine, and CrCl
- Include the latest WBC count, Hgb, Hct, and Plt
- Include the latest ESR, CRP, and procalcitonin if present

## Imaging
- Include all imaging studies

## Microbiology
- Include microbiology results

## Pathology
- Only include this section if pathology results are present

## Antibiotics
- Include all antibiotics, with start dates and stop dates (if present)
- Stopped antibiotics should be listed first, with active antibiotics second

## ID Problem List
- Include the AI-generated problem list from @index.html

## Recommendations
- This section is intentionally blank for the ID physician to complete