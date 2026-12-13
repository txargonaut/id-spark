import {
  formatName,
  computeAgeYears,
  latestByCode,
  extractWeightKg,
  codeText,
  dateValue,
  obsTime,
  hasCategory,
  hasLoinc,
  formatObsValue,
  formatDateTime,
  formatShortDate,
  encodeBase64Utf8,
  formatLocalIsoDateTime
} from "./utils.js";
import {
  isConditionActive,
  sortMedications,
  extractBoundsPeriods
} from "./render.js";

export var HARDCODED_PFSH = "Past/family/social history reviewed in EHR";

export var HARDCODED_ROS = [
  "- Constitutional: Denies fever, chills, night sweats, unintentional weight loss or gain, or fatigue.",
  "- HEENT: Denies headache, vision changes, diplopia, eye pain or discharge, hearing loss, tinnitus, ear pain, nasal congestion or discharge, epistaxis, sore throat, or dysphagia.",
  "- Cardiovascular: Denies chest pain, pressure, or tightness, palpitations, orthopnea, paroxysmal nocturnal dyspnea, or lower extremity edema.",
  "- Respiratory: Denies shortness of breath, dyspnea on exertion, cough, sputum production, hemoptysis, or wheezing.",
  "- Gastrointestinal: Denies nausea, vomiting, diarrhea, constipation, abdominal pain, hematemesis, melena, or hematochezia.",
  "- Genitourinary: Denies dysuria, frequency, urgency, hematuria, or incontinence.",
  "- Musculoskeletal: Denies arthralgias, myalgias, joint swelling, stiffness, or back pain.",
  "- Skin: Denies rashes, pruritus, bruising, or non-healing lesions.",
  "- Neurologic: Denies dizziness, lightheadedness, syncope, focal weakness, numbness, paresthesias, or tremors.",
  "- Psychiatric: Denies depressed mood, anhedonia, excessive anxiety, or suicidal ideation.",
  "- Endocrine: Denies heat or cold intolerance, polydipsia, or polyphagia.",
  "- Hematologic/Lymphatic: Denies easy bruising, abnormal bleeding, or tender lymphadenopathy."
].join("\n");

export var HARDCODED_PHYSICAL_EXAM = [
  "- Gen: NAD, A&Ox3",
  "- HEENT: PERRL, EOMI, OP clear",
  "- Neck: supple, no thyromegaly or lymphadenopathy",
  "- CV: RRR, no murmurs",
  "- Chest: CTAB, no wheezing or ronchi",
  "- Abd: soft, non-tender, non-distended, normal BS",
  "- Ext: no edema, normal ROM",
  "- Skin: no rash or jaundice",
  "- Neuro: CN II-XII grossly intact, strength 5/5 throughout",
  "- Psych: normal affect, normal judgment and insight"
].join("\n");

/**
 * Extract the patient's MRN from FHIR Patient.identifier.
 */
export function extractMrn(patient) {
  var identifiers = Array.isArray(patient && patient.identifier) ? patient.identifier : [];
  if (!identifiers.length) return "Not recorded";

  var mrnMatches = identifiers.filter(function (ident) {
    if (!ident || !ident.value) return false;
    var codings = (ident.type && Array.isArray(ident.type.coding)) ? ident.type.coding : [];
    var hasMrCode = codings.some(function (c) {
      return c && String(c.code || "").toUpperCase() === "MR";
    });
    if (hasMrCode) return true;
    var typeText = (ident.type && ident.type.text) || "";
    if (/mrn|medical record/i.test(typeText)) return true;
    return /mrn/i.test(ident.system || "");
  });

  if (mrnMatches.length && mrnMatches[0].value) {
    return String(mrnMatches[0].value);
  }
  for (var i = 0; i < identifiers.length; i++) {
    if (identifiers[i] && identifiers[i].value) {
      return String(identifiers[i].value);
    }
  }
  return "Not recorded";
}

function formatDateOnlyOrDateTime(str) {
  if (!str) return "";
  var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str).trim());
  if (match) {
    var local = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (!isNaN(local.getTime())) {
      return local.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    }
  }
  return formatDateTime(str);
}

function buildLabRow(label, obs) {
  if (!obs) {
    return { test: label, result: "Not recorded", collected: "" };
  }
  return {
    test: label,
    result: formatObsValue(obs),
    collected: formatShortDate(obsTime(obs))
  };
}

function buildLaboratoryRows(patient, observations) {
  var rows = [];
  var bunObs = latestByCode(observations, ["3094-0", "6299-2"]);
  var scrObs = latestByCode(observations, ["2160-0", "38483-4"]);
  var crclObs = latestByCode(observations, ["2164-2"]);
  var weightObs = latestByCode(observations, ["29463-7"]);

  rows.push(buildLabRow("BUN", bunObs));
  rows.push(buildLabRow("Creatinine", scrObs));

  if (crclObs && crclObs.valueQuantity && crclObs.valueQuantity.value != null) {
    var crclUnit = crclObs.valueQuantity.unit || "mL/min";
    rows.push({
      test: "CrCl",
      result: Number(crclObs.valueQuantity.value).toFixed(0) + " " + crclUnit,
      collected: formatShortDate(obsTime(crclObs))
    });
  } else {
    var ageYears = computeAgeYears(patient && patient.birthDate);
    var weightKg = extractWeightKg(weightObs);
    var gender = patient && patient.gender;
    if (ageYears != null && weightKg != null && scrObs && scrObs.valueQuantity && scrObs.valueQuantity.value > 0 &&
      (gender === "male" || gender === "female")) {
      var scr = Number(scrObs.valueQuantity.value);
      var crcl = ((140 - ageYears) * weightKg) / (72 * scr) * (gender === "female" ? 0.85 : 1);
      rows.push({
        test: "CrCl",
        result: Math.round(crcl) + " mL/min (CG)",
        collected: formatShortDate(obsTime(scrObs))
      });
    } else {
      rows.push({ test: "CrCl", result: "Not recorded", collected: "" });
    }
  }

  rows.push(buildLabRow("WBC", latestByCode(observations, ["6690-2", "26464-8", "804-5", "33256-9"])));
  rows.push(buildLabRow("Hgb", latestByCode(observations, ["718-7", "20509-6"])));
  rows.push(buildLabRow("Hct", latestByCode(observations, ["4544-3", "20570-8", "71833-8"])));
  rows.push(buildLabRow("Plt", latestByCode(observations, ["777-3", "26515-7", "778-1"])));

  var esrObs = latestByCode(observations, ["4537-7", "30341-2", "18184-2"]);
  var crpObs = latestByCode(observations, ["1988-5", "30522-7"]);
  var pctObs = latestByCode(observations, ["33959-8", "75241-0"]);
  if (esrObs) rows.push(buildLabRow("ESR", esrObs));
  if (crpObs) rows.push(buildLabRow("CRP", crpObs));
  if (pctObs) rows.push(buildLabRow("Procalcitonin", pctObs));

  return rows;
}

function buildVitalRow(label, obs) {
  if (!obs) return null;
  var val = formatObsValue(obs);
  if (!val || val === "—") return null;
  return {
    test: label,
    result: val,
    collected: formatShortDate(obsTime(obs))
  };
}

function buildBloodPressureRow(observations) {
  var bpObs = latestByCode(observations, ["85354-9", "55284-4"]);
  if (bpObs) {
    return buildVitalRow("Blood Pressure", bpObs);
  }
  var sysObs = latestByCode(observations, ["8480-6"]);
  var diaObs = latestByCode(observations, ["8462-4"]);
  if (sysObs && diaObs &&
    sysObs.valueQuantity && sysObs.valueQuantity.value != null &&
    diaObs.valueQuantity && diaObs.valueQuantity.value != null) {
    var unit = sysObs.valueQuantity.unit || diaObs.valueQuantity.unit || "mmHg";
    var rawTime = obsTime(sysObs) || obsTime(diaObs);
    return {
      test: "Blood Pressure",
      result: sysObs.valueQuantity.value + "/" + diaObs.valueQuantity.value + (unit ? " " + unit : ""),
      collected: formatShortDate(rawTime)
    };
  }
  return null;
}

function buildVitalsRows(observations) {
  var rows = [
    buildVitalRow("Temperature", latestByCode(observations, ["8310-5"])),
    buildVitalRow("Heart Rate", latestByCode(observations, ["8867-4"])),
    buildVitalRow("Respiratory Rate", latestByCode(observations, ["9279-1"])),
    buildBloodPressureRow(observations),
    buildVitalRow("SpO2", latestByCode(observations, ["59408-5", "2708-6"])),
    buildVitalRow("Height", latestByCode(observations, ["8302-2"])),
    buildVitalRow("Weight", latestByCode(observations, ["29463-7"]))
  ].filter(Boolean);

  return rows.length ? rows : [{ test: "Vital Signs", result: "No vital signs recorded.", collected: "" }];
}

function formatDiagnosticReportLines(reports, categories, emptyText) {
  var filtered = (reports || []).filter(function (r) {
    return categories.some(function (cat) { return hasCategory(r, cat); });
  }).sort(function (a, b) {
    return dateValue(b.effectiveDateTime || b.issued) - dateValue(a.effectiveDateTime || a.issued);
  });

  if (!filtered.length) return emptyText;
  return filtered.map(function (r) {
    var name = codeText(r.code) || "Diagnostic Report";
    var dt = formatDateTime(r.effectiveDateTime || r.issued);
    var conclusion = r.conclusion || (r.status ? "Status: " + r.status : "No conclusion recorded.");
    return "- " + name + (dt ? " (" + dt + ")" : "") + ": " + conclusion;
  }).join("\n");
}

function formatMicrobiologySection(reports, observations) {
  var mbReports = (reports || []).filter(function (r) { return hasCategory(r, "MB"); })
    .sort(function (a, b) { return dateValue(b.effectiveDateTime || b.issued) - dateValue(a.effectiveDateTime || a.issued); });

  if (mbReports.length) {
    return mbReports.map(function (r) {
      var name = codeText(r.code) || "Microbiology";
      var dt = formatDateTime(r.effectiveDateTime || r.issued);
      var conclusion = r.conclusion || (r.status ? "Status: " + r.status : "No conclusion recorded.");
      return "- " + name + (dt ? " (" + dt + ")" : "") + ": " + conclusion;
    }).join("\n");
  }

  var mbObs = (observations || []).filter(function (o) {
    return hasLoinc(o, "600-7") || hasLoinc(o, "6460-0");
  }).sort(function (a, b) { return dateValue(obsTime(b)) - dateValue(obsTime(a)); });

  if (!mbObs.length) return "No microbiology results recorded.";
  return mbObs.map(function (o) {
    var name = codeText(o.code) || "Microbiology";
    var dt = formatDateTime(obsTime(o));
    return "- " + name + (dt ? " (" + dt + ")" : "") + ": " + formatObsValue(o);
  }).join("\n");
}

/**
 * Format antibiotics grouped with stopped courses first and active courses second.
 */
export function formatAntibioticsSection(antibiotics) {
  if (!antibiotics || !antibiotics.length) {
    return "No antibiotics recorded.";
  }

  var stopped = [];
  var active = [];

  antibiotics.forEach(function (m) {
    var fullName = codeText(m.medicationCodeableConcept) ||
      (m.medicationReference && m.medicationReference.display) ||
      "Antibiotic";
    var status = (m.status || "").toLowerCase();
    var periods = extractBoundsPeriods(m);
    var intervals = periods.length ? periods : [{ startRaw: "", endRaw: "", dose: "" }];

    intervals.forEach(function (p) {
      var isStopped = Boolean(p.endRaw) || status === "stopped" || status === "completed";
      var startLabel = p.startRaw ? formatDateTime(p.startRaw) : "Unknown";
      var entry = {
        startT: dateValue(p.startRaw),
        line: ""
      };
      if (isStopped) {
        var stopLabel = p.endRaw ? formatDateTime(p.endRaw) : (m.status || "stopped");
        entry.line = "- " + fullName + " (Start: " + startLabel + "; Stop: " + stopLabel + ")";
        stopped.push(entry);
      } else {
        entry.line = "- " + fullName + " (Start: " + startLabel + "; Active)";
        active.push(entry);
      }
    });
  });

  stopped.sort(function (a, b) { return a.startT - b.startT; });
  active.sort(function (a, b) { return a.startT - b.startT; });

  var blocks = [];
  blocks.push("Stopped:\n" + (stopped.length ? stopped.map(function (e) { return e.line; }).join("\n") : "- None"));
  blocks.push("Active:\n" + (active.length ? active.map(function (e) { return e.line; }).join("\n") : "- None"));
  return blocks.join("\n\n");
}

/**
 * Assemble the ordered list of editable draft consult sections from FHIR and AI data.
 */
export function buildConsultSections(payload) {
  var safe = payload || {};
  var patient = safe.patient || {};
  var problems = safe.problems || [];
  var medications = safe.medications || [];
  var allergies = safe.allergies || [];
  var observations = safe.results || [];
  var reports = safe.reports || [];

  var activeProblems = problems.filter(isConditionActive).sort(function (a, b) {
    return dateValue(b.onsetDateTime || b.recordedDate) - dateValue(a.onsetDateTime || a.recordedDate);
  });
  var problemsText = activeProblems.length
    ? activeProblems.map(function (c) {
      var name = codeText(c.code) || "Unnamed condition";
      var onset = formatDateOnlyOrDateTime(c.onsetDateTime || c.recordedDate);
      return "- " + name + (onset ? " (Onset: " + onset + ")" : "");
    }).join("\n")
    : "No active problems recorded.";

  var medsText = medications.length
    ? sortMedications(medications).map(function (m) {
      var name = codeText(m.medicationCodeableConcept) ||
        (m.medicationReference && m.medicationReference.display) ||
        "Medication";
      var dose = m.dosageInstruction && m.dosageInstruction[0] && m.dosageInstruction[0].text
        ? m.dosageInstruction[0].text
        : "";
      var line = "- " + name;
      if (dose) line += " — " + dose;
      if (m.status) line += " (" + m.status + ")";
      return line;
    }).join("\n")
    : "No inpatient medications recorded.";

  var allergiesText = allergies.length
    ? allergies.map(function (a) {
      var label = codeText(a.code) || "Unnamed allergy";
      var reactions = Array.isArray(a.reaction)
        ? a.reaction.map(function (r) {
          return (r.manifestation || []).map(codeText).filter(Boolean).join(", ");
        }).filter(Boolean)
        : [];
      if (reactions.length) {
        label += " — " + reactions.join("; ");
      } else if (a.criticality) {
        label += " (" + a.criticality + ")";
      }
      return "- " + label;
    }).join("\n")
    : "No known allergies recorded.";

  var pathologyReports = reports.filter(function (r) {
    return hasCategory(r, "CP") || hasCategory(r, "SP");
  });

  var sections = [
    {
      id: "patient-info",
      title: "Patient Information",
      kind: "readonly",
      text: [
        "Name: " + formatName(patient),
        "DOB: " + (patient.birthDate || "Not recorded"),
        "MRN: " + extractMrn(patient)
      ].join("\n")
    },
    {
      id: "consult-request",
      title: "Consult Request",
      kind: "consult-request",
      requestingPhysician: "",
      reasonForConsult: ""
    },
    {
      id: "hpi",
      title: "HPI",
      kind: "textarea",
      text: (safe.hospitalCourse || "").trim(),
      placeholder: "Hospital course summary (AI-generated on dashboard)..."
    },
    {
      id: "pfsh",
      title: "Past/Family/Social History",
      kind: "textarea",
      text: HARDCODED_PFSH
    },
    {
      id: "active-problems",
      title: "Active Problems",
      kind: "textarea",
      text: problemsText
    },
    {
      id: "current-medications",
      title: "Current Medications",
      kind: "textarea",
      text: medsText
    },
    {
      id: "allergies",
      title: "Allergies",
      kind: "textarea",
      text: allergiesText
    },
    {
      id: "ros",
      title: "ROS",
      kind: "textarea",
      text: HARDCODED_ROS
    },
    {
      id: "vital-signs",
      title: "Vital Signs",
      kind: "table",
      columns: ["Vital Sign", "Result", "Recorded"],
      rows: buildVitalsRows(observations)
    },
    {
      id: "physical-exam",
      title: "Physical Exam",
      kind: "textarea",
      text: HARDCODED_PHYSICAL_EXAM
    },
    {
      id: "laboratory",
      title: "Laboratory",
      kind: "table",
      columns: ["Test", "Result", "Collected"],
      rows: buildLaboratoryRows(patient, observations)
    },
    {
      id: "imaging",
      title: "Imaging",
      kind: "textarea",
      text: formatDiagnosticReportLines(reports, ["RAD"], "No imaging studies recorded.")
    },
    {
      id: "microbiology",
      title: "Microbiology",
      kind: "textarea",
      text: formatMicrobiologySection(reports, observations)
    }
  ];

  if (pathologyReports.length) {
    sections.push({
      id: "pathology",
      title: "Pathology",
      kind: "textarea",
      text: formatDiagnosticReportLines(reports, ["CP", "SP"], "")
    });
  }

  sections.push(
    {
      id: "antibiotics",
      title: "Antibiotics",
      kind: "textarea",
      text: Array.isArray(safe.antibiotics)
        ? formatAntibioticsSection(safe.antibiotics)
        : "Loading antibiotic classes…",
      pendingAntibiotics: !Array.isArray(safe.antibiotics)
    },
    {
      id: "id-problem-list",
      title: "ID Problem List",
      kind: "textarea",
      text: (safe.idProblemList || "").trim(),
      placeholder: "ID problem list (AI-generated on dashboard)..."
    },
    {
      id: "recommendations",
      title: "Recommendations",
      kind: "textarea",
      text: "",
      placeholder: "Enter infectious disease recommendations..."
    }
  );

  return sections;
}

function padRight(str, width) {
  return str.length >= width ? str : str + " ".repeat(width - str.length);
}

function formatPlainTextTable(columns, rows) {
  var headers = Array.isArray(columns) && columns.length === 3
    ? columns.map(function (c) { return String(c || "").trim(); })
    : ["Test", "Result", "Collected"];

  var cleanRows = (Array.isArray(rows) ? rows : []).map(function (r) {
    return [
      String((r && r.test) || "").trim(),
      String((r && r.result) || "").trim(),
      String((r && r.collected) || "").trim()
    ];
  }).filter(function (cells) {
    return cells[0] || cells[1];
  });

  if (!cleanRows.length) return "";

  var widths = headers.map(function (h, idx) {
    return cleanRows.reduce(function (max, cells) {
      return Math.max(max, cells[idx].length);
    }, h.length);
  });

  function formatRow(cells) {
    return [
      padRight(cells[0], widths[0]),
      padRight(cells[1], widths[1]),
      cells[2]
    ].join("  ").replace(/\s+$/, "");
  }

  var separator = widths.map(function (w) { return "-".repeat(w); }).join("  ");
  return [formatRow(headers), separator].concat(cleanRows.map(formatRow)).join("\n");
}

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatHtmlTable(columns, rows) {
  var headers = Array.isArray(columns) && columns.length === 3
    ? columns.map(function (c) { return String(c || "").trim(); })
    : ["Test", "Result", "Collected"];

  var cleanRows = (Array.isArray(rows) ? rows : []).map(function (r) {
    return [
      String((r && r.test) || "").trim(),
      String((r && r.result) || "").trim(),
      String((r && r.collected) || "").trim()
    ];
  }).filter(function (cells) {
    return cells[0] || cells[1];
  });

  if (!cleanRows.length) return "";

  var thStyle = "border: 1px solid #cbd5e1; padding: 4px 8px; text-align: left; background-color: #f8fafc;";
  var tdStyle = "border: 1px solid #cbd5e1; padding: 4px 8px; text-align: left;";

  var headHtml = "<thead><tr>" + headers.map(function (h) {
    return "<th style=\"" + thStyle + "\">" + escapeHtml(h) + "</th>";
  }).join("") + "</tr></thead>";

  var bodyHtml = "<tbody>" + cleanRows.map(function (cells) {
    return "<tr>" + cells.map(function (cell) {
      return "<td style=\"" + tdStyle + "\">" + escapeHtml(cell) + "</td>";
    }).join("") + "</tr>";
  }).join("") + "</tbody>";

  return "<table style=\"border-collapse: collapse; width: 100%;\">" + headHtml + bodyHtml + "</table>";
}

/**
 * Serialize editable consult sections into rich HTML for clipboard pasting.
 */
export function serializeConsultNoteHtml(sections) {
  var htmlSections = (sections || []).map(function (sec) {
    var title = (sec && sec.title ? String(sec.title).trim() : "") || "Section";
    var heading = "<h3>" + escapeHtml(title) + "</h3>";

    if (sec && sec.kind === "consult-request") {
      return heading +
        "<p><strong>Requesting Physician:</strong> " + escapeHtml(String(sec.requestingPhysician || "").trim()) +
        "<br><strong>Reason for Consult:</strong> " + escapeHtml(String(sec.reasonForConsult || "").trim()) + "</p>";
    }

    if (sec && sec.kind === "table") {
      var tableHtml = formatHtmlTable(sec.columns, sec.rows);
      return tableHtml ? heading + tableHtml + "<p><br></p>" : heading;
    }

    var body = sec && sec.text != null ? String(sec.text).trim() : "";
    if (!body) return heading;

    var isIdProblemList = sec && sec.id === "id-problem-list";
    var htmlBody = body.split(/\r?\n/).map(function (line) {
      var escaped = escapeHtml(line);
      if (isIdProblemList && /^\s*#\s/.test(line)) {
        return "<strong>" + escaped + "</strong>";
      }
      return escaped;
    }).join("<br>");

    return heading + "<p>" + htmlBody + "</p>";
  });

  return "<div>" + htmlSections.join("") + "</div>";
}

/**
 * Serialize editable consult sections into final plain-text output.
 */
export function serializeConsultNote(sections) {
  return (sections || []).map(function (sec) {
    var title = (sec && sec.title ? String(sec.title).trim() : "") || "Section";
    if (sec && sec.kind === "consult-request") {
      return [
        title,
        "Requesting Physician: " + String(sec.requestingPhysician || "").trim(),
        "Reason for Consult: " + String(sec.reasonForConsult || "").trim()
      ].join("\n");
    }
    if (sec && sec.kind === "table") {
      var tableText = formatPlainTextTable(sec.columns, sec.rows);
      return tableText ? title + "\n" + tableText : title;
    }
    var body = sec && sec.text != null ? String(sec.text).trim() : "";
    return title + "\n" + body;
  }).join("\n\n");
}

/**
 * Construct a FHIR R4 DocumentReference payload for a preliminary draft consult note.
 */
export function buildDocumentReference(opts) {
  var safeOpts = opts || {};
  var patient = safeOpts.patient;
  if (!patient || !patient.id) {
    throw new Error("Cannot save draft note: missing patient ID.");
  }

  var nowIso = formatLocalIsoDateTime(new Date());
  var noteText = String(safeOpts.noteText || "");
  var provider = safeOpts.provider || null;
  var fhirUser = safeOpts.fhirUser ? String(safeOpts.fhirUser).trim() : "";
  var serverUrl = safeOpts.serverUrl ? String(safeOpts.serverUrl).replace(/\/+$/, "") : "";

  var authorRef = "";
  var authorDisplay = provider ? formatName(provider) : "";
  if (provider && provider.id) {
    authorRef = "Practitioner/" + provider.id;
  } else if (fhirUser) {
    authorRef = serverUrl && fhirUser.indexOf(serverUrl + "/") === 0
      ? fhirUser.slice(serverUrl.length + 1)
      : fhirUser;
  }

  var docRef = {
    resourceType: "DocumentReference",
    status: "current",
    docStatus: "preliminary",
    type: {
      coding: [
        {
          system: "http://loinc.org",
          code: "11488-4",
          display: "Consult note"
        }
      ],
      text: "Infectious Disease Consult Note"
    },
    category: [
      {
        coding: [
          {
            system: "http://hl7.org/fhir/us/core/CodeSystem/us-core-documentreference-category",
            code: "clinical-note",
            display: "Clinical Note"
          }
        ],
        text: "Clinical Note"
      }
    ],
    subject: {
      reference: "Patient/" + patient.id,
      display: formatName(patient)
    },
    date: nowIso,
    description: "Infectious Disease Consult Note",
    content: [
      {
        attachment: {
          contentType: "text/plain",
          language: "en-US",
          data: encodeBase64Utf8(noteText),
          title: "Infectious Disease Consult Note",
          creation: nowIso
        }
      }
    ]
  };

  if (authorRef) {
    var authorObj = { reference: authorRef };
    if (authorDisplay && authorDisplay !== "Name not recorded") {
      authorObj.display = authorDisplay;
    }
    docRef.author = [authorObj];
  }

  if (safeOpts.encounter && safeOpts.encounter.id) {
    docRef.context = {
      encounter: [
        { reference: "Encounter/" + safeOpts.encounter.id }
      ]
    };
  }

  return docRef;
}
