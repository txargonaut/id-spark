import {
  formatName,
  formatSex,
  computeAgeYears,
  latestByCode,
  extractWeightKg,
  extractHeightMeters,
  computeBmi,
  codeText,
  dateValue,
  obsTime,
  hasCategory,
  hasLoinc,
  primaryLoinc,
  formatObsValue,
  shortLabName,
  formatDateTime,
  formatShortDate,
  decodeBase64Utf8,
  calendarDayKey,
  addCalendarDays,
  diffCalendarDays,
  formatTabDate
} from "./utils.js";

export function renderDemographics(patient, observations) {
  var ageYears = computeAgeYears(patient.birthDate);
  document.getElementById("demo-name").textContent = formatName(patient);
  document.getElementById("demo-dob").textContent = patient.birthDate || "Not recorded";
  document.getElementById("demo-age").textContent = ageYears != null ? ageYears + " yrs" : "Not recorded";
  document.getElementById("demo-sex").textContent = formatSex(patient.gender);

  var weightObs = latestByCode(observations, ["29463-7"]);
  var heightObs = latestByCode(observations, ["8302-2"]);
  var bmiObs = latestByCode(observations, ["39156-5"]);
  var crclObs = latestByCode(observations, ["2164-2"]);
  var scrObs = latestByCode(observations, ["2160-0"]);

  var weightKg = extractWeightKg(weightObs);
  document.getElementById("demo-weight").textContent = weightKg != null ? weightKg.toFixed(1) + " kg" : "Not recorded";

  var bmi = bmiObs && bmiObs.valueQuantity && bmiObs.valueQuantity.value != null
    ? Number(bmiObs.valueQuantity.value)
    : computeBmi(weightKg, extractHeightMeters(heightObs));
  document.getElementById("demo-bmi").textContent = bmi != null ? bmi.toFixed(1) + " kg/m²" : "Not recorded";

  var crclText = "Not recorded";
  if (crclObs && crclObs.valueQuantity && crclObs.valueQuantity.value != null) {
    crclText = Number(crclObs.valueQuantity.value).toFixed(0) + " " + (crclObs.valueQuantity.unit || "mL/min");
  } else if (ageYears != null && weightKg != null && scrObs && scrObs.valueQuantity && scrObs.valueQuantity.value > 0 && (patient.gender === "male" || patient.gender === "female")) {
    var scr = Number(scrObs.valueQuantity.value);
    var crcl = ((140 - ageYears) * weightKg) / (72 * scr) * (patient.gender === "female" ? 0.85 : 1);
    crclText = Math.round(crcl) + " mL/min (CG)";
  }
  document.getElementById("demo-crcl").textContent = crclText;
}

export function renderAllergies(allergies) {
  var list = document.getElementById("allergies");
  list.textContent = "";
  if (!allergies.length) {
    var empty = document.createElement("li");
    empty.className = "allergy-empty";
    empty.textContent = "No known allergies recorded";
    list.appendChild(empty);
    return;
  }
  allergies.forEach(function (item) {
    var li = document.createElement("li");
    li.className = "allergy-pill";
    var label = codeText(item.code) || "Unnamed allergy";
    var reactions = Array.isArray(item.reaction)
      ? item.reaction.map(function (r) {
        return (r.manifestation || []).map(codeText).filter(Boolean).join(", ");
      }).filter(Boolean)
      : [];
    if (reactions.length) {
      label += " — " + reactions.join("; ");
    } else if (item.criticality) {
      label += " (" + item.criticality + ")";
    }
    li.textContent = label;
    list.appendChild(li);
  });
}

export function renderClinicalNotes(documents, encounters) {
  var tabsEl = document.getElementById("notes-tabs");
  var panelEl = document.getElementById("notes-panel");
  tabsEl.textContent = "";
  panelEl.textContent = "";

  var inpatientEncounter = findMostRecentInpatientEncounter(encounters);
  var encounterNoteEl = document.getElementById("notes-encounter-note");
  if (encounterNoteEl) {
    var encStartKey = inpatientEncounter && inpatientEncounter.period && inpatientEncounter.period.start
      ? calendarDayKey(inpatientEncounter.period.start)
      : "";
    if (encStartKey) {
      var encParts = encStartKey.split("-");
      encounterNoteEl.textContent = "For inpatient encounter starting on " + encParts[1] + "/" + encParts[2] + "/" + encParts[0];
      encounterNoteEl.hidden = false;
    } else if (inpatientEncounter) {
      encounterNoteEl.textContent = "For most recent inpatient encounter";
      encounterNoteEl.hidden = false;
    } else {
      encounterNoteEl.textContent = "";
      encounterNoteEl.hidden = true;
    }
  }
  var notes = (inpatientEncounter ? (documents || []).filter(function (note) {
    return noteBelongsToEncounter(note, inpatientEncounter);
  }) : []).slice().sort(function (a, b) {
    return dateValue(a.date) - dateValue(b.date);
  });

  if (!notes.length) {
    tabsEl.hidden = true;
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = inpatientEncounter
      ? "No clinical notes recorded for the most recent inpatient encounter."
      : "No inpatient encounter recorded.";
    panelEl.appendChild(empty);
    return;
  }

  var notesByDay = {};
  var dayKeys = [];
  notes.forEach(function (note) {
    var key = calendarDayKey(note.date) || "undated";
    if (!notesByDay[key]) {
      notesByDay[key] = [];
      dayKeys.push(key);
    }
    notesByDay[key].push(note);
  });

  var datedKeys = dayKeys.filter(function (k) { return k !== "undated"; }).sort();
  var startKey = (inpatientEncounter && inpatientEncounter.period && inpatientEncounter.period.start
    ? calendarDayKey(inpatientEncounter.period.start)
    : "") || datedKeys[0];
  var endKey = datedKeys.length ? datedKeys[datedKeys.length - 1] : startKey;
  if (startKey && datedKeys.length && datedKeys[0] < startKey) {
    startKey = datedKeys[0];
  }

  var days = [];
  if (startKey && endKey) {
    var totalDays = diffCalendarDays(startKey, endKey) + 1;
    for (var i = 0; i < totalDays; i++) {
      var key = addCalendarDays(startKey, i);
      days.push({
        key: key,
        label: "Day " + (i + 1),
        dateLabel: formatTabDate(key),
        notes: notesByDay[key] || []
      });
    }
  }
  if (notesByDay.undated) {
    days.push({
      key: "undated",
      label: "Undated",
      dateLabel: "",
      notes: notesByDay.undated
    });
  }

  // Default to Hospital Day 1.
  var activeIndex = 0;

  tabsEl.hidden = false;

  function selectDay(idx) {
    activeIndex = idx;
    var buttons = tabsEl.querySelectorAll(".notes-tab");
    for (var b = 0; b < buttons.length; b++) {
      buttons[b].setAttribute("aria-selected", b === idx ? "true" : "false");
    }
    renderDayNotes(panelEl, days[idx]);
  }

  days.forEach(function (day, idx) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "notes-tab";
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", idx === activeIndex ? "true" : "false");

    var daySpan = document.createElement("span");
    daySpan.textContent = day.label;
    btn.appendChild(daySpan);

    if (day.dateLabel) {
      var dateSpan = document.createElement("span");
      dateSpan.className = "notes-tab-date";
      dateSpan.textContent = day.dateLabel;
      btn.appendChild(dateSpan);
    }

    btn.addEventListener("click", function () { selectDay(idx); });
    tabsEl.appendChild(btn);
  });

  selectDay(activeIndex);
}

function renderDayNotes(panelEl, day) {
  panelEl.textContent = "";
  if (!day || !day.notes.length) {
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No notes recorded for this day.";
    panelEl.appendChild(empty);
    return;
  }

  day.notes.forEach(function (note) {
    var entry = document.createElement("article");
    entry.className = "note-entry";

    var meta = document.createElement("div");
    meta.className = "note-meta";

    var titleWrap = document.createElement("span");
    titleWrap.className = "note-title-wrap";

    var badgeInfo = classifyNote(note);
    if (badgeInfo) {
      var badge = document.createElement("span");
      badge.className = "note-badge" + (badgeInfo.cls ? " " + badgeInfo.cls : "");
      badge.textContent = badgeInfo.label;
      titleWrap.appendChild(badge);
    }

    var titleEl = document.createElement("span");
    titleEl.className = "note-title";
    titleEl.textContent = codeText(note.type) || note.description || "Clinical Note";
    titleWrap.appendChild(titleEl);

    var dateEl = document.createElement("span");
    dateEl.textContent = formatDateTime(note.date);

    meta.appendChild(titleWrap);
    meta.appendChild(dateEl);

    var bodyEl = document.createElement("pre");
    bodyEl.className = "note-body";
    var attachment = note.content && note.content[0] && note.content[0].attachment;
    var text = attachment && attachment.data ? decodeBase64Utf8(attachment.data) : "";
    bodyEl.textContent = text || note.description || "Note content unavailable.";

    entry.appendChild(meta);
    entry.appendChild(bodyEl);
    panelEl.appendChild(entry);
  });
}

function findMostRecentInpatientEncounter(encounters) {
  var inpatient = (encounters || []).filter(function (e) {
    return e && e.class && e.class.code === "IMP";
  });
  if (!inpatient.length) return null;
  inpatient.sort(function (a, b) {
    var aStart = a.period && a.period.start ? dateValue(a.period.start) : 0;
    var bStart = b.period && b.period.start ? dateValue(b.period.start) : 0;
    return bStart - aStart;
  });
  return inpatient[0];
}

function noteBelongsToEncounter(note, encounter) {
  if (!note || !encounter || !encounter.id) return false;
  var encRefs = note.context && note.context.encounter;
  if (!encRefs) return false;
  var list = Array.isArray(encRefs) ? encRefs : [encRefs];
  var targetId = String(encounter.id).trim();
  var relativeRef = "Encounter/" + targetId;
  return list.some(function (ref) {
    if (!ref || !ref.reference) return false;
    var r = String(ref.reference).trim();
    return r === relativeRef ||
      r.slice(-("/" + relativeRef).length) === "/" + relativeRef ||
      r === targetId ||
      r === "urn:uuid:" + targetId;
  });
}

function classifyNote(note) {
  var coding = (note.type && note.type.coding) || [];
  var code = coding[0] && coding[0].code;
  var text = (codeText(note.type) + " " + (note.description || "")).toLowerCase();
  if (code === "34117-2" || text.indexOf("history and physical") !== -1 || text.indexOf("h&p") !== -1) {
    return { label: "H&P", cls: "note-badge-hp" };
  }
  if (code === "11488-4" || text.indexOf("consult") !== -1) {
    return { label: "Consult", cls: "note-badge-consult" };
  }
  if (code === "11506-3" || text.indexOf("progress") !== -1) {
    return { label: "Progress Note", cls: "" };
  }
  if (code === "18842-5" || text.indexOf("discharge") !== -1) {
    return { label: "Discharge", cls: "" };
  }
  return null;
}

export function renderFeverCurve(observations) {
  var holder = document.getElementById("fever-chart");
  holder.textContent = "";

  var temps = observations
    .filter(function (o) {
      return hasLoinc(o, "8310-5") && o.valueQuantity && o.valueQuantity.value != null && obsTime(o);
    })
    .map(function (o) {
      var val = Number(o.valueQuantity.value);
      var unit = (o.valueQuantity.unit || o.valueQuantity.code || "").toLowerCase();
      if (unit.indexOf("f") !== -1) {
        val = (val - 32) * 5 / 9;
      }
      return { t: dateValue(obsTime(o)), rawDate: obsTime(o), c: val };
    })
    .sort(function (a, b) { return a.t - b.t; });

  if (!temps.length) {
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No body temperature observations recorded.";
    holder.appendChild(empty);
    return;
  }

  var W = 560, H = 220;
  var pad = { top: 18, right: 20, bottom: 38, left: 46 };
  var plotW = W - pad.left - pad.right;
  var plotH = H - pad.top - pad.bottom;

  var minC = Math.min.apply(null, temps.map(function (p) { return p.c; }).concat([36.5]));
  var maxC = Math.max.apply(null, temps.map(function (p) { return p.c; }).concat([38.5]));
  minC = Math.floor((minC - 0.2) * 2) / 2;
  maxC = Math.ceil((maxC + 0.2) * 2) / 2;
  if (maxC <= minC) maxC = minC + 1;

  var minT = temps[0].t;
  var maxT = temps[temps.length - 1].t;
  if (maxT === minT) maxT = minT + 3600000;

  function xOf(t) { return pad.left + ((t - minT) / (maxT - minT)) * plotW; }
  function yOf(c) { return pad.top + (1 - (c - minC) / (maxC - minC)) * plotH; }

  var svgNS = "http://www.w3.org/2000/svg";
  var svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 " + W + " " + H);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Body temperature fever curve in Celsius");

  // Horizontal grid lines
  var step = (maxC - minC) <= 2.5 ? 0.5 : 1.0;
  for (var c = minC; c <= maxC + 0.001; c += step) {
    var y = yOf(c);
    var grid = document.createElementNS(svgNS, "line");
    grid.setAttribute("x1", pad.left);
    grid.setAttribute("x2", W - pad.right);
    grid.setAttribute("y1", y.toFixed(1));
    grid.setAttribute("y2", y.toFixed(1));
    grid.setAttribute("stroke", "#e5eaf0");
    grid.setAttribute("stroke-width", "1");
    svg.appendChild(grid);

    var lbl = document.createElementNS(svgNS, "text");
    lbl.setAttribute("x", pad.left - 6);
    lbl.setAttribute("y", (y + 3).toFixed(1));
    lbl.setAttribute("text-anchor", "end");
    lbl.setAttribute("font-size", "10");
    lbl.setAttribute("fill", "#5a6778");
    lbl.textContent = c.toFixed(1) + "°";
    svg.appendChild(lbl);
  }

  // 38.0°C fever threshold line
  if (38.0 >= minC && 38.0 <= maxC) {
    var fy = yOf(38.0);
    var fline = document.createElementNS(svgNS, "line");
    fline.setAttribute("x1", pad.left);
    fline.setAttribute("x2", W - pad.right);
    fline.setAttribute("y1", fy.toFixed(1));
    fline.setAttribute("y2", fy.toFixed(1));
    fline.setAttribute("stroke", "#d97706");
    fline.setAttribute("stroke-width", "1.25");
    fline.setAttribute("stroke-dasharray", "4 3");
    svg.appendChild(fline);
  }

  // Line path
  var pointsAttr = temps.map(function (p) {
    return xOf(p.t).toFixed(1) + "," + yOf(p.c).toFixed(1);
  }).join(" ");
  var polyline = document.createElementNS(svgNS, "polyline");
  polyline.setAttribute("fill", "none");
  polyline.setAttribute("stroke", "#0f62fe");
  polyline.setAttribute("stroke-width", "2.2");
  polyline.setAttribute("stroke-linejoin", "round");
  polyline.setAttribute("stroke-linecap", "round");
  polyline.setAttribute("points", pointsAttr);
  svg.appendChild(polyline);

  // Data points + tooltips
  temps.forEach(function (p) {
    var circle = document.createElementNS(svgNS, "circle");
    circle.setAttribute("cx", xOf(p.t).toFixed(1));
    circle.setAttribute("cy", yOf(p.c).toFixed(1));
    circle.setAttribute("r", "4");
    circle.setAttribute("fill", p.c >= 38.0 ? "#b42318" : "#0f62fe");
    circle.setAttribute("stroke", "#ffffff");
    circle.setAttribute("stroke-width", "1.5");
    var tip = document.createElementNS(svgNS, "title");
    tip.textContent = p.c.toFixed(1) + " °C (" + ((p.c * 9 / 5) + 32).toFixed(1) + " °F) · " + formatDateTime(p.rawDate);
    circle.appendChild(tip);
    svg.appendChild(circle);
  });

  // X-axis start, middle, end labels
  var tickIndices = temps.length > 2 ? [0, Math.floor(temps.length / 2), temps.length - 1] : [0, temps.length - 1];
  var seenTick = {};
  tickIndices.forEach(function (idx) {
    if (seenTick[idx]) return;
    seenTick[idx] = true;
    var p = temps[idx];
    var xl = document.createElementNS(svgNS, "text");
    xl.setAttribute("x", xOf(p.t).toFixed(1));
    xl.setAttribute("y", H - 10);
    xl.setAttribute("text-anchor", idx === 0 ? "start" : (idx === temps.length - 1 ? "end" : "middle"));
    xl.setAttribute("font-size", "10");
    xl.setAttribute("fill", "#5a6778");
    xl.textContent = formatShortDate(p.rawDate);
    svg.appendChild(xl);
  });

  holder.appendChild(svg);

  var legend = document.createElement("div");
  legend.className = "chart-legend";
  legend.innerHTML =
    '<span><span class="legend-dot legend-dot-febrile"></span>Febrile (&ge; 38.0 °C)</span>' +
    '<span><span class="legend-dot legend-dot-afebrile"></span>Afebrile (&lt; 38.0 °C)</span>' +
    '<span>--- 38.0 °C threshold</span>';
  holder.appendChild(legend);
}

export function renderLatestLabs(observations) {
  var tbody = document.getElementById("labs-body");
  tbody.textContent = "";

  // Filter to laboratory observations excluding microbiology culture observations (600-7, 6460-0).
  var labs = observations.filter(function (o) {
    return hasCategory(o, "laboratory") && !hasLoinc(o, "600-7") && !hasLoinc(o, "6460-0");
  });

  var latestByTest = {};
  labs.forEach(function (o) {
    var key = primaryLoinc(o) || codeText(o.code);
    if (!key) return;
    var prev = latestByTest[key];
    if (!prev || dateValue(obsTime(o)) > dateValue(obsTime(prev))) {
      latestByTest[key] = o;
    }
  });

  var rows = Object.keys(latestByTest).map(function (k) { return latestByTest[k]; })
    .sort(function (a, b) {
      var dt = dateValue(obsTime(b)) - dateValue(obsTime(a));
      if (dt !== 0) return dt;
      return (codeText(a.code) || "").localeCompare(codeText(b.code) || "");
    });

  if (!rows.length) {
    var tr = document.createElement("tr");
    var td = document.createElement("td");
    td.colSpan = 3;
    td.className = "muted";
    td.textContent = "No laboratory results recorded.";
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  rows.forEach(function (o) {
    var tr = document.createElement("tr");
    var tdName = document.createElement("td");
    tdName.textContent = shortLabName(codeText(o.code) || "Lab");
    var tdVal = document.createElement("td");
    tdVal.className = "labs-val";
    tdVal.textContent = formatObsValue(o);
    var tdDate = document.createElement("td");
    tdDate.className = "labs-date";
    tdDate.textContent = formatShortDate(obsTime(o));
    tr.appendChild(tdName);
    tr.appendChild(tdVal);
    tr.appendChild(tdDate);
    tbody.appendChild(tr);
  });
}

export function renderMicrobiology(reports, observations) {
  var container = document.getElementById("microbiology");
  var mbReports = (reports || []).filter(function (r) { return hasCategory(r, "MB"); })
    .sort(function (a, b) { return dateValue(b.effectiveDateTime || b.issued) - dateValue(a.effectiveDateTime || a.issued); });

  if (mbReports.length) {
    renderReportList(container, mbReports, "No microbiology results recorded.");
    return;
  }

  // Fallback: microbiology culture observations if no DiagnosticReport(MB) exists.
  var mbObs = (observations || []).filter(function (o) {
    return hasLoinc(o, "600-7") || hasLoinc(o, "6460-0");
  }).sort(function (a, b) { return dateValue(obsTime(b)) - dateValue(obsTime(a)); });

  container.textContent = "";
  if (!mbObs.length) {
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No microbiology results recorded.";
    container.appendChild(empty);
    return;
  }
  mbObs.forEach(function (o) {
    appendReportRow(container, codeText(o.code) || "Microbiology", obsTime(o), formatObsValue(o));
  });
}

export function renderImaging(reports) {
  var container = document.getElementById("imaging");
  var radReports = (reports || []).filter(function (r) { return hasCategory(r, "RAD"); })
    .sort(function (a, b) { return dateValue(b.effectiveDateTime || b.issued) - dateValue(a.effectiveDateTime || a.issued); });
  renderReportList(container, radReports, "No imaging results recorded.");
}

var ANTIBIOTIC_PATTERN = /\b(amoxicillin|ampicillin|augmentin|unasyn|piperacillin|tazobactam|zosyn|nafcillin|oxacillin|dicloxacillin|penicillin|ticarcillin|timentin|cefazolin|ancef|cephalexin|keflex|cefadroxil|cefuroxime|cefoxitin|cefotetan|cefaclor|cefpodoxime|cefdinir|cefixime|cefotaxime|ceftriaxone|rocephin|ceftazidime|cefepime|maxipime|ceftaroline|teflaro|cefiderocol|ceftolozane|zerbaxa|avycaz|meropenem|imipenem|cilastatin|ertapenem|invanz|doripenem|aztreonam|vancomycin|vancocin|daptomycin|cubicin|telavancin|dalbavancin|oritavancin|teicoplanin|ciprofloxacin|cipro|levofloxacin|levaquin|moxifloxacin|avelox|ofloxacin|delafloxacin|gemifloxacin|azithromycin|zithromax|clarithromycin|erythromycin|fidaxomicin|dificid|doxycycline|minocycline|tetracycline|tigecycline|eravacycline|omadacycline|gentamicin|tobramycin|amikacin|streptomycin|neomycin|plazomicin|sulfamethoxazole|trimethoprim|bactrim|septra|tmp-smx|co-trimoxazole|sulfadiazine|clindamycin|cleocin|linezolid|zyvox|tedizolid|metronidazole|flagyl|tinidazole|nitrofurantoin|macrobid|macrodantin|fosfomycin|monurol|colistin|polymyxin|rifampin|rifaximin|xifaxan|rifabutin|chloramphenicol|quinupristin|dalfopristin|isoniazid|ethambutol|pyrazinamide|ethionamide|bedaquiline)\b/i;
var ANTIBIOTIC_ATC_PATTERN = /^(J01|J02|J04|J05|A07AA|D01BA|P0[123])/i;
var rxclassAtcCache = {};

function extractRxNormCode(med) {
  var coding = (med && med.medicationCodeableConcept && med.medicationCodeableConcept.coding) || [];
  for (var i = 0; i < coding.length; i++) {
    var c = coding[i];
    if (c && c.code && c.system && c.system.toLowerCase().indexOf("rxnorm") !== -1) {
      return String(c.code).trim();
    }
  }
  return "";
}

function isAntibioticByName(med) {
  var parts = [];
  if (med.medicationCodeableConcept) {
    if (med.medicationCodeableConcept.text) parts.push(med.medicationCodeableConcept.text);
    (med.medicationCodeableConcept.coding || []).forEach(function (c) {
      if (c && c.display) parts.push(c.display);
    });
  }
  if (med.medicationReference && med.medicationReference.display) {
    parts.push(med.medicationReference.display);
  }
  return ANTIBIOTIC_PATTERN.test(parts.join(" "));
}

function checkRxClassAntibiotic(rxcui) {
  if (!rxcui) return Promise.resolve(null);
  if (rxclassAtcCache[rxcui]) return rxclassAtcCache[rxcui];

  var url = "https://rxnav.nlm.nih.gov/REST/rxclass/class/byRxcui.json?rxcui=" + encodeURIComponent(rxcui) + "&relaSource=ATC";
  rxclassAtcCache[rxcui] = fetch(url)
    .then(function (resp) {
      if (!resp.ok) return null;
      return resp.json();
    })
    .then(function (payload) {
      var list = payload && payload.rxclassDrugInfoList && payload.rxclassDrugInfoList.rxclassDrugInfo;
      if (!Array.isArray(list) || !list.length) return null;
      return list.some(function (item) {
        var classId = item && item.rxclassMinConceptItem && item.rxclassMinConceptItem.classId;
        return classId && ANTIBIOTIC_ATC_PATTERN.test(classId);
      });
    })
    .catch(function () {
      return null;
    });

  return rxclassAtcCache[rxcui];
}

async function isAntibiotic(med) {
  if (!med) return false;
  var status = (med.status || "").toLowerCase();
  if (status === "cancelled" || status === "entered-in-error") return false;

  var rxcui = extractRxNormCode(med);
  if (rxcui) {
    var atcMatch = await checkRxClassAntibiotic(rxcui);
    if (atcMatch !== null) return atcMatch;
  }
  return isAntibioticByName(med);
}

function sortMedications(list) {
  return list.slice().sort(function (a, b) {
    var aActive = (a.status || "").toLowerCase() === "active" ? 0 : 1;
    var bActive = (b.status || "").toLowerCase() === "active" ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return dateValue(b.authoredOn) - dateValue(a.authoredOn);
  });
}

function renderMedicationList(container, list, emptyText, fallbackName) {
  container.textContent = "";
  if (!list.length) {
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = emptyText;
    container.appendChild(empty);
    return;
  }

  sortMedications(list).forEach(function (m) {
    var name = codeText(m.medicationCodeableConcept) || (m.medicationReference && m.medicationReference.display) || fallbackName;
    var dose = m.dosageInstruction && m.dosageInstruction[0] && m.dosageInstruction[0].text ? m.dosageInstruction[0].text : "";
    var detail = [dose, m.status ? "Status: " + m.status : ""].filter(Boolean).join(" · ") || "No dosing instructions recorded.";
    appendReportRow(container, name, m.authoredOn || "", detail);
  });
}

export function renderMedications(medications) {
  var container = document.getElementById("medications");
  renderMedicationList(container, medications || [], "No inpatient medications recorded.", "Medication");
}

export async function renderAntibiotics(medications) {
  var container = document.getElementById("antibiotics");
  container.textContent = "";

  var list = medications || [];
  if (!list.length) {
    renderMedicationList(container, [], "No antibiotics recorded.", "Antibiotic");
    return;
  }

  var loading = document.createElement("p");
  loading.className = "muted";
  loading.textContent = "Checking antibiotic classes…";
  container.appendChild(loading);

  var flags = await Promise.all(list.map(isAntibiotic));
  var abx = list.filter(function (_, idx) { return flags[idx]; });
  renderMedicationList(container, abx, "No antibiotics recorded.", "Antibiotic");
}

function renderReportList(container, reports, emptyText) {
  container.textContent = "";
  if (!reports.length) {
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = emptyText;
    container.appendChild(empty);
    return;
  }
  reports.forEach(function (r) {
    appendReportRow(
      container,
      codeText(r.code) || "Diagnostic Report",
      r.effectiveDateTime || r.issued,
      r.conclusion || (r.status ? "Status: " + r.status : "No conclusion recorded.")
    );
  });
}

function appendReportRow(container, title, dateStr, conclusion) {
  var item = document.createElement("div");
  item.className = "report-item";

  var head = document.createElement("div");
  head.className = "report-head";
  var nameEl = document.createElement("span");
  nameEl.className = "report-name";
  nameEl.textContent = title;
  var dateEl = document.createElement("span");
  dateEl.className = "report-date";
  dateEl.textContent = formatDateTime(dateStr);
  head.appendChild(nameEl);
  head.appendChild(dateEl);

  var body = document.createElement("p");
  body.className = "report-conclusion";
  body.textContent = conclusion;

  item.appendChild(head);
  item.appendChild(body);
  container.appendChild(item);
}
