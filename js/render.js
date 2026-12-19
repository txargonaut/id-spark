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
  formatNumericDateTime,
  formatAxisDate,
  decodeBase64Utf8,
  calendarDayKey,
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
    empty.textContent = "Allergies unavailable or not recorded";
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

export function isConditionActive(condition) {
  if (!condition) return false;
  var ver = condition.verificationStatus;
  if (ver) {
    var verCodings = Array.isArray(ver.coding) ? ver.coding : [];
    if (verCodings.some(function (cd) { return (cd.code || "").toLowerCase() === "entered-in-error"; })) {
      return false;
    }
  }
  var cs = condition.clinicalStatus;
  if (!cs) return false;
  var codings = Array.isArray(cs.coding) ? cs.coding : [];
  if (codings.some(function (cd) { return (cd.code || "").toLowerCase() === "active"; })) {
    return true;
  }
  return codeText(cs).toLowerCase() === "active";
}

function formatConditionDate(str) {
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

export function renderProblemList(problems) {
  var container = document.getElementById("problem-list");
  if (!container) return;
  container.textContent = "";

  var active = (problems || []).filter(isConditionActive).sort(function (a, b) {
    return dateValue(b.onsetDateTime || b.recordedDate) - dateValue(a.onsetDateTime || a.recordedDate);
  });

  if (!active.length) {
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No active conditions recorded.";
    container.appendChild(empty);
    return;
  }

  active.forEach(function (c) {
    var name = codeText(c.code) || "Unnamed condition";
    var cats = Array.isArray(c.category) ? c.category.map(codeText).filter(Boolean).join(", ") : "";
    var onset = formatConditionDate(c.onsetDateTime || c.recordedDate);
    var detail = [cats, onset ? "Onset: " + onset : ""].filter(Boolean).join(" · ") || "Active";

    var item = document.createElement("div");
    item.className = "report-item";

    var head = document.createElement("div");
    head.className = "report-head";
    var nameEl = document.createElement("span");
    nameEl.className = "report-name";
    nameEl.textContent = name;
    head.appendChild(nameEl);

    var body = document.createElement("p");
    body.className = "report-conclusion";
    body.textContent = detail;

    item.appendChild(head);
    item.appendChild(body);
    container.appendChild(item);
  });
}

var cleanupNotesTabsOverflow = null;

export function renderClinicalNotes(documents, encounters) {
  var tabsWrapEl = document.getElementById("notes-tabs-wrap");
  var tabsEl = document.getElementById("notes-tabs");
  var tabsPrevBtn = document.getElementById("notes-tabs-prev");
  var tabsNextBtn = document.getElementById("notes-tabs-next");
  var panelEl = document.getElementById("notes-panel");
  tabsEl.textContent = "";
  panelEl.textContent = "";

  if (cleanupNotesTabsOverflow) {
    cleanupNotesTabsOverflow();
    cleanupNotesTabsOverflow = null;
  }

  var inpatientEncounter = findMostRecentInpatientEncounter(encounters);
  var encounterNoteEl = document.getElementById("notes-encounter-note");
  if (encounterNoteEl) {
    var encStartKey = inpatientEncounter && inpatientEncounter.period && inpatientEncounter.period.start
      ? calendarDayKey(inpatientEncounter.period.start)
      : "";
    if (encStartKey) {
      encounterNoteEl.textContent = "For inpatient encounter starting on " + formatTabDate(encStartKey);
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
    return note && (note.docStatus || "").toLowerCase() === "final" && noteBelongsToEncounter(note, inpatientEncounter);
  }) : []).slice().sort(function (a, b) {
    return dateValue(a.date) - dateValue(b.date);
  });

  if (!notes.length) {
    if (tabsWrapEl) {
      tabsWrapEl.hidden = true;
    } else {
      tabsEl.hidden = true;
    }
    if (tabsPrevBtn) tabsPrevBtn.hidden = true;
    if (tabsNextBtn) tabsNextBtn.hidden = true;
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
  if (startKey && datedKeys.length && datedKeys[0] < startKey) {
    startKey = datedKeys[0];
  }

  var days = [];
  if (startKey && datedKeys.length) {
    datedKeys.forEach(function (key) {
      var dayNum = diffCalendarDays(startKey, key) + 1;
      days.push({
        key: key,
        label: "Day " + dayNum,
        dateLabel: formatTabDate(key),
        notes: notesByDay[key]
      });
    });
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
  var selectedNoteByDay = {};

  if (tabsWrapEl) {
    tabsWrapEl.hidden = false;
  } else {
    tabsEl.hidden = false;
  }

  function syncTabsOverflow() {
    var overflows = tabsEl.scrollWidth > tabsEl.clientWidth + 1;
    if (tabsPrevBtn) {
      tabsPrevBtn.hidden = !overflows;
      tabsPrevBtn.disabled = !overflows || tabsEl.scrollLeft <= 1;
    }
    if (tabsNextBtn) {
      tabsNextBtn.hidden = !overflows;
      tabsNextBtn.disabled = !overflows || (tabsEl.scrollLeft + tabsEl.clientWidth >= tabsEl.scrollWidth - 1);
    }
  }

  function scrollTabsBy(dir) {
    var step = Math.max(140, Math.round(tabsEl.clientWidth * 0.75));
    if (tabsEl.scrollBy) {
      tabsEl.scrollBy({ left: dir * step, behavior: "smooth" });
    } else {
      tabsEl.scrollLeft += dir * step;
    }
  }

  function onPrevClick() { scrollTabsBy(-1); }
  function onNextClick() { scrollTabsBy(1); }

  if (tabsPrevBtn) tabsPrevBtn.addEventListener("click", onPrevClick);
  if (tabsNextBtn) tabsNextBtn.addEventListener("click", onNextClick);
  tabsEl.addEventListener("scroll", syncTabsOverflow);
  window.addEventListener("resize", syncTabsOverflow);

  cleanupNotesTabsOverflow = function () {
    if (tabsPrevBtn) tabsPrevBtn.removeEventListener("click", onPrevClick);
    if (tabsNextBtn) tabsNextBtn.removeEventListener("click", onNextClick);
    tabsEl.removeEventListener("scroll", syncTabsOverflow);
    window.removeEventListener("resize", syncTabsOverflow);
  };

  function selectDay(idx, shouldScrollTab) {
    activeIndex = idx;
    var buttons = tabsEl.querySelectorAll(".notes-tab");
    for (var b = 0; b < buttons.length; b++) {
      buttons[b].setAttribute("aria-selected", b === idx ? "true" : "false");
    }
    if (shouldScrollTab && buttons[idx] && buttons[idx].scrollIntoView) {
      buttons[idx].scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    }
    renderDayNotes(panelEl, days[idx], selectedNoteByDay);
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

    btn.addEventListener("click", function () { selectDay(idx, true); });
    tabsEl.appendChild(btn);
  });

  selectDay(activeIndex, false);
  syncTabsOverflow();
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(syncTabsOverflow);
  }
}

function buildNoteEntry(note) {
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
  return entry;
}

function renderDayNotes(panelEl, day, selectedNoteByDay) {
  panelEl.textContent = "";
  if (!day || !day.notes.length) {
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No notes recorded for this day.";
    panelEl.appendChild(empty);
    return;
  }

  if (day.notes.length === 1) {
    panelEl.appendChild(buildNoteEntry(day.notes[0]));
    return;
  }

  var splitEl = document.createElement("div");
  splitEl.className = "notes-split";

  var listEl = document.createElement("div");
  listEl.className = "notes-list";
  listEl.setAttribute("aria-label", "Notes for this day");

  var detailEl = document.createElement("div");
  detailEl.className = "notes-detail";

  var buttons = [];

  function selectNote(idx) {
    if (selectedNoteByDay) {
      selectedNoteByDay[day.key] = idx;
    }
    for (var i = 0; i < buttons.length; i++) {
      if (i === idx) {
        buttons[i].setAttribute("aria-current", "true");
      } else {
        buttons[i].removeAttribute("aria-current");
      }
    }
    detailEl.textContent = "";
    detailEl.appendChild(buildNoteEntry(day.notes[idx]));
  }

  day.notes.forEach(function (note, idx) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "notes-list-item";

    var titleText = codeText(note.type) || note.description || "Clinical Note";
    btn.title = titleText;

    var headEl = document.createElement("div");
    headEl.className = "notes-list-item-head";

    var badgeInfo = classifyNote(note);
    if (badgeInfo) {
      var badge = document.createElement("span");
      badge.className = "note-badge" + (badgeInfo.cls ? " " + badgeInfo.cls : "");
      badge.textContent = badgeInfo.label;
      headEl.appendChild(badge);
    }

    var timeText = formatNumericDateTime(note.date);
    if (timeText) {
      var timeEl = document.createElement("span");
      timeEl.className = "notes-list-time";
      timeEl.textContent = timeText;
      headEl.appendChild(timeEl);
    }

    if (headEl.childNodes.length) {
      btn.appendChild(headEl);
    }

    var titleEl = document.createElement("span");
    titleEl.className = "notes-list-title";
    titleEl.textContent = titleText;
    btn.appendChild(titleEl);

    btn.addEventListener("click", function () {
      selectNote(idx);
    });
    btn.addEventListener("keydown", function (event) {
      var nextIdx = null;
      if (event.key === "ArrowDown") {
        nextIdx = (idx + 1) % day.notes.length;
      } else if (event.key === "ArrowUp") {
        nextIdx = (idx - 1 + day.notes.length) % day.notes.length;
      } else if (event.key === "Home") {
        nextIdx = 0;
      } else if (event.key === "End") {
        nextIdx = day.notes.length - 1;
      }
      if (nextIdx !== null) {
        event.preventDefault();
        selectNote(nextIdx);
        buttons[nextIdx].focus();
      }
    });

    buttons.push(btn);
    listEl.appendChild(btn);
  });

  var initialIdx = selectedNoteByDay && typeof selectedNoteByDay[day.key] === "number"
    ? selectedNoteByDay[day.key]
    : 0;
  if (initialIdx < 0 || initialIdx >= day.notes.length) {
    initialIdx = 0;
  }

  splitEl.appendChild(listEl);
  splitEl.appendChild(detailEl);
  panelEl.appendChild(splitEl);
  selectNote(initialIdx);
}

export function findMostRecentInpatientEncounter(encounters) {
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
    return { label: "Discharge", cls: "note-badge-discharge" };
  }
  if (code === "28570-0" || text.indexOf("procedure") !== -1) {
    return { label: "Procedure Note", cls: "note-badge-procedure" };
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

  var W = 560, H = 125;
  var pad = { top: 12, right: 20, bottom: 25, left: 46 };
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
  polyline.setAttribute("stroke-width", "2");
  polyline.setAttribute("stroke-linejoin", "round");
  polyline.setAttribute("stroke-linecap", "round");
  polyline.setAttribute("points", pointsAttr);
  svg.appendChild(polyline);

  // Data points + tooltips
  temps.forEach(function (p) {
    var circle = document.createElementNS(svgNS, "circle");
    circle.setAttribute("cx", xOf(p.t).toFixed(1));
    circle.setAttribute("cy", yOf(p.c).toFixed(1));
    circle.setAttribute("r", "3.5");
    circle.setAttribute("fill", p.c >= 38.0 ? "#b42318" : "#0f62fe");
    circle.setAttribute("stroke", "#ffffff");
    circle.setAttribute("stroke-width", "1.5");
    var tip = document.createElementNS(svgNS, "title");
    tip.textContent = p.c.toFixed(1) + " °C (" + ((p.c * 9 / 5) + 32).toFixed(1) + " °F) · " + formatDateTime(p.rawDate);
    circle.appendChild(tip);
    svg.appendChild(circle);
  });

  // X-axis start, middle, end labels
  appendTimeAxisLabels(svg, svgNS, temps, xOf, H - 6);

  holder.appendChild(svg);

  var legend = document.createElement("div");
  legend.className = "chart-legend";
  legend.innerHTML =
    '<span><span class="legend-dot legend-dot-febrile"></span>Febrile (&ge; 38.0 °C)</span>' +
    '<span><span class="legend-dot legend-dot-afebrile"></span>Afebrile (&lt; 38.0 °C)</span>' +
    '<span>--- 38.0 °C threshold</span>';
  holder.appendChild(legend);
}

function appendTimeAxisLabels(svg, svgNS, points, xOf, yPos) {
  var tickIndices = points.length > 2 ? [0, Math.floor(points.length / 2), points.length - 1] : [0, points.length - 1];
  var seenTick = {};
  tickIndices.forEach(function (idx) {
    if (seenTick[idx]) return;
    seenTick[idx] = true;
    var p = points[idx];
    var xl = document.createElementNS(svgNS, "text");
    xl.setAttribute("x", xOf(p.t).toFixed(1));
    xl.setAttribute("y", yPos);
    xl.setAttribute("text-anchor", idx === 0 ? "start" : (idx === points.length - 1 ? "end" : "middle"));
    xl.setAttribute("font-size", "10");
    xl.setAttribute("fill", "#5a6778");
    xl.textContent = formatShortDate(p.rawDate);
    svg.appendChild(xl);
  });
}

var WBC_LOINC_CODES = ["6690-2", "26464-8", "804-5", "33256-9"];

function isWbcObservation(obs) {
  return WBC_LOINC_CODES.some(function (code) { return hasLoinc(obs, code); });
}

function normalizeWbcValue(val, unitRaw) {
  var unit = (unitRaw || "").toLowerCase();
  var hasRawPerVolume = unit.indexOf("/ul") !== -1 ||
    unit.indexOf("/µl") !== -1 ||
    unit.indexOf("/mcl") !== -1 ||
    unit.indexOf("/mm3") !== -1;
  var hasThousandsPrefix = unit.indexOf("10*3") !== -1 ||
    unit.indexOf("10^3") !== -1 ||
    unit.indexOf("10e3") !== -1 ||
    unit.indexOf("k") !== -1 ||
    unit.indexOf("thou") !== -1;
  if (hasRawPerVolume && !hasThousandsPrefix) {
    return val / 1000;
  }
  return val;
}

export function renderWbcCurve(observations) {
  var holder = document.getElementById("wbc-chart");
  holder.textContent = "";

  var wbcs = (observations || [])
    .filter(function (o) {
      return isWbcObservation(o) && o.valueQuantity && o.valueQuantity.value != null && obsTime(o);
    })
    .map(function (o) {
      var val = normalizeWbcValue(Number(o.valueQuantity.value), o.valueQuantity.unit || o.valueQuantity.code || "");
      return { t: dateValue(obsTime(o)), rawDate: obsTime(o), wbc: val };
    })
    .filter(function (p) { return !isNaN(p.wbc); })
    .sort(function (a, b) { return a.t - b.t; });

  if (!wbcs.length) {
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No WBC count observations recorded.";
    holder.appendChild(empty);
    return;
  }

  var W = 560, H = 125;
  var pad = { top: 12, right: 20, bottom: 25, left: 46 };
  var plotW = W - pad.left - pad.right;
  var plotH = H - pad.top - pad.bottom;

  var LOW_WBC = 4.0;
  var HIGH_WBC = 11.0;

  var vals = wbcs.map(function (p) { return p.wbc; });
  var rawMin = Math.max(0, Math.min.apply(null, vals.concat([LOW_WBC])) - 1);
  var rawMax = Math.max.apply(null, vals.concat([HIGH_WBC + 1])) + 1;
  var rawStep = (rawMax - rawMin) / 4;
  var niceSteps = [1, 2, 4, 5, 10, 20, 25, 50, 100];
  var step = niceSteps[niceSteps.length - 1];
  for (var s = 0; s < niceSteps.length; s++) {
    if (niceSteps[s] >= rawStep) {
      step = niceSteps[s];
      break;
    }
  }
  var minW = Math.floor(rawMin / step) * step;
  var maxW = Math.ceil(rawMax / step) * step;
  if (maxW <= minW) maxW = minW + step;

  var minT = wbcs[0].t;
  var maxT = wbcs[wbcs.length - 1].t;
  if (maxT === minT) maxT = minT + 3600000;

  function xOf(t) { return pad.left + ((t - minT) / (maxT - minT)) * plotW; }
  function yOf(w) { return pad.top + (1 - (w - minW) / (maxW - minW)) * plotH; }

  var svgNS = "http://www.w3.org/2000/svg";
  var svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 " + W + " " + H);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "White blood cell count over time in thousands per microliter");

  // Subtle normal-range band (4.0–11.0 ×10³/µL)
  var bandUpper = Math.min(HIGH_WBC, maxW);
  var bandLower = Math.max(LOW_WBC, minW);
  if (bandUpper > bandLower) {
    var yTop = yOf(bandUpper);
    var yBot = yOf(bandLower);
    var band = document.createElementNS(svgNS, "rect");
    band.setAttribute("x", pad.left);
    band.setAttribute("y", yTop.toFixed(1));
    band.setAttribute("width", plotW);
    band.setAttribute("height", Math.max(0, yBot - yTop).toFixed(1));
    band.setAttribute("fill", "rgba(14, 116, 144, 0.08)");
    svg.appendChild(band);
  }

  // Horizontal grid lines and Y-axis tick labels
  for (var w = minW; w <= maxW + 0.001; w += step) {
    var y = yOf(w);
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
    lbl.textContent = String(Math.round(w));
    svg.appendChild(lbl);
  }

  // Normal range threshold lines (4.0 and 11.0)
  [LOW_WBC, HIGH_WBC].forEach(function (threshold) {
    if (threshold >= minW && threshold <= maxW) {
      var ty = yOf(threshold);
      var tline = document.createElementNS(svgNS, "line");
      tline.setAttribute("x1", pad.left);
      tline.setAttribute("x2", W - pad.right);
      tline.setAttribute("y1", ty.toFixed(1));
      tline.setAttribute("y2", ty.toFixed(1));
      tline.setAttribute("stroke", "#d97706");
      tline.setAttribute("stroke-width", "1.1");
      tline.setAttribute("stroke-dasharray", "4 3");
      svg.appendChild(tline);
    }
  });

  // Line path
  var pointsAttr = wbcs.map(function (p) {
    return xOf(p.t).toFixed(1) + "," + yOf(p.wbc).toFixed(1);
  }).join(" ");
  var polyline = document.createElementNS(svgNS, "polyline");
  polyline.setAttribute("fill", "none");
  polyline.setAttribute("stroke", "#0e7490");
  polyline.setAttribute("stroke-width", "2");
  polyline.setAttribute("stroke-linejoin", "round");
  polyline.setAttribute("stroke-linecap", "round");
  polyline.setAttribute("points", pointsAttr);
  svg.appendChild(polyline);

  // Data points + tooltips
  wbcs.forEach(function (p) {
    var abnormal = p.wbc > HIGH_WBC || p.wbc < LOW_WBC;
    var circle = document.createElementNS(svgNS, "circle");
    circle.setAttribute("cx", xOf(p.t).toFixed(1));
    circle.setAttribute("cy", yOf(p.wbc).toFixed(1));
    circle.setAttribute("r", "3.5");
    circle.setAttribute("fill", abnormal ? "#b42318" : "#0e7490");
    circle.setAttribute("stroke", "#ffffff");
    circle.setAttribute("stroke-width", "1.5");
    var tip = document.createElementNS(svgNS, "title");
    tip.textContent = p.wbc.toFixed(1) + " ×10³/µL · " + formatDateTime(p.rawDate);
    circle.appendChild(tip);
    svg.appendChild(circle);
  });

  // X-axis start, middle, end labels
  appendTimeAxisLabels(svg, svgNS, wbcs, xOf, H - 6);

  holder.appendChild(svg);

  var legend = document.createElement("div");
  legend.className = "chart-legend";
  legend.innerHTML =
    '<span><span class="legend-dot legend-dot-febrile"></span>Abnormal (&lt; 4.0 or &gt; 11.0)</span>' +
    '<span><span class="legend-dot legend-dot-wbc-normal"></span>Normal (4.0–11.0)</span>' +
    '<span>--- Normal range (4.0–11.0 &times;10&sup3;/&mu;L)</span>';
  holder.appendChild(legend);
}

function extractObservationId(ref) {
  if (!ref) return "";
  var trimmed = String(ref).trim();
  if (!trimmed) return "";
  var match = trimmed.match(/(?:^|\/)Observation\/([^/?#]+)$/);
  if (match) return match[1];
  if (trimmed.indexOf("urn:uuid:") === 0) return trimmed.slice(9);
  if (trimmed.indexOf("/") === -1) return trimmed;
  return "";
}

function collectMicrobiologyObservationRefs(reports) {
  var refs = {};
  var ids = {};
  (reports || []).forEach(function (r) {
    if (!hasCategory(r, "MB")) return;
    (r.result || []).forEach(function (item) {
      if (!item || !item.reference) return;
      var ref = String(item.reference).trim();
      if (!ref) return;
      refs[ref] = true;
      var id = extractObservationId(ref);
      if (id) ids[id] = true;
    });
  });
  return { refs: refs, ids: ids };
}

function buildObservationById(observations) {
  var map = {};
  (observations || []).forEach(function (o) {
    if (!o || !o.id) return;
    var id = String(o.id).trim();
    if (id) map[id] = o;
  });
  return map;
}

function getMicrobiologyReportResults(report, obsById) {
  var results = [];
  (report.result || []).forEach(function (item) {
    if (!item || !item.reference) return;
    var id = extractObservationId(item.reference);
    var obs = id ? obsById[id] : null;
    if (!obs) return;
    var text = (obs.valueCodeableConcept && obs.valueCodeableConcept.text) || formatObsValue(obs);
    if (text && text !== "—") results.push(text);
  });
  return results;
}

function isReferencedObservation(obs, refLookup) {
  if (!obs || !obs.id) return false;
  var id = String(obs.id).trim();
  if (!id) return false;
  return Boolean(
    refLookup.ids[id] ||
    refLookup.refs[id] ||
    refLookup.refs["Observation/" + id] ||
    refLookup.refs["urn:uuid:" + id]
  );
}

export function renderLatestLabs(observations, reports) {
  var tbody = document.getElementById("labs-body");
  tbody.textContent = "";

  var mbObsRefs = collectMicrobiologyObservationRefs(reports);

  // Filter to laboratory observations excluding microbiology observations (referenced by
  // DiagnosticReport(MB) or known culture LOINCs 600-7, 6460-0).
  var labs = (observations || []).filter(function (o) {
    return hasCategory(o, "laboratory") &&
      !isReferencedObservation(o, mbObsRefs) &&
      !hasLoinc(o, "600-7") &&
      !hasLoinc(o, "6460-0");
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
    container.textContent = "";
    var obsById = buildObservationById(observations);
    mbReports.forEach(function (r) {
      var title = codeText(r.code) || "Diagnostic Report";
      var dateStr = r.effectiveDateTime || r.issued;
      var results = getMicrobiologyReportResults(r, obsById);
      var bodyText = results.length
        ? results
        : (r.conclusion || (r.status ? "Status: " + r.status : "No conclusion recorded."));
      appendReportRow(container, title, dateStr, bodyText);
    });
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

function renderDiagnosticCategory(containerId, reports, categories, emptyText) {
  var container = document.getElementById(containerId);
  var filtered = (reports || []).filter(function (r) {
    return categories.some(function (cat) { return hasCategory(r, cat); });
  }).sort(function (a, b) {
    return dateValue(b.effectiveDateTime || b.issued) - dateValue(a.effectiveDateTime || a.issued);
  });
  renderReportList(container, filtered, emptyText, { enablePresentedFormDialog: true });
}

export function renderImaging(reports) {
  renderDiagnosticCategory("imaging", reports, ["RAD"], "No imaging results recorded.");
}

export function renderPathology(reports) {
  renderDiagnosticCategory("pathology", reports, ["CP", "SP"], "No pathology results recorded.");
}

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

export async function isAntibiotic(med) {
  if (!med) return false;
  var status = (med.status || "").toLowerCase();
  if (status === "cancelled" || status === "entered-in-error") return false;

  var rxcui = extractRxNormCode(med);
  if (!rxcui) return false;
  return (await checkRxClassAntibiotic(rxcui)) === true;
}

export function sortMedications(list) {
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
  if (!container) return;
  var active = (medications || []).filter(function (m) {
    return ((m && m.status) || "").toLowerCase() === "active";
  });
  renderMedicationList(container, active, "No active medications recorded.", "Medication");
}

export async function renderAntibiotics(medications, context) {
  var container = document.getElementById("antibiotics");
  container.textContent = "";

  var list = medications || [];
  if (!list.length) {
    renderAntibioticTimeline(container, [], context || {});
    return [];
  }

  var loading = document.createElement("p");
  loading.className = "muted";
  loading.textContent = "Checking antibiotic classes…";
  container.appendChild(loading);

  var flags = await Promise.all(list.map(isAntibiotic));
  var abx = list.filter(function (_, idx) { return flags[idx]; });
  renderAntibioticTimeline(container, abx, context || {});
  return abx;
}

export function extractBoundsPeriods(med) {
  var instructions = Array.isArray(med && med.dosageInstruction) ? med.dosageInstruction : [];
  var periods = [];
  instructions.forEach(function (di) {
    if (!di) return;
    var bp = (di.timing && di.timing.repeat && di.timing.repeat.boundsPeriod) ||
      (di.timing && di.timing.boundsPeriod) ||
      di.boundsPeriod;
    if (bp && bp.start && dateValue(bp.start) > 0) {
      periods.push({
        startRaw: bp.start,
        endRaw: bp.end && dateValue(bp.end) > 0 ? bp.end : "",
        dose: di.text || ""
      });
    }
  });
  if (!periods.length && med && med.authoredOn && dateValue(med.authoredOn) > 0) {
    var firstDose = instructions[0] && instructions[0].text ? instructions[0].text : "";
    periods.push({
      startRaw: med.authoredOn,
      endRaw: "",
      dose: firstDose
    });
  }
  return periods;
}

function shortAntibioticName(fullName) {
  var cleaned = String(fullName || "Antibiotic")
    .replace(/\s+\d+(?:\.\d+)?\s*(?:mg|g|mcg|ug|ml|units?|iu|%|tab(?:let)?s?|cap(?:sule)?s?)\b.*/i, "")
    .replace(/\s+\d+(?:\.\d+)?\s*\/\s*\d+.*/i, "")
    .replace(/\s*\([^)]*(?:\)|$)/g, "")
    .trim();
  return cleaned || String(fullName || "Antibiotic").trim();
}

function wrapAntibioticLabel(label) {
  var text = String(label || "").trim();
  if (text.length <= 15) return [text];

  var best = null;
  for (var i = 1; i < text.length - 1; i++) {
    var ch = text.charAt(i);
    if (ch !== " " && ch !== "-" && ch !== "/") continue;
    var left = (ch === " " ? text.slice(0, i) : text.slice(0, i + 1)).trim();
    var right = text.slice(i + 1).trim();
    if (!left || !right) continue;
    var score = Math.max(left.length, right.length) * 100 + Math.abs(left.length - right.length);
    if (!best || score < best.score) {
      best = { lines: [left, right], score: score };
    }
  }

  if (best && Math.max(best.lines[0].length, best.lines[1].length) < text.length) {
    return best.lines;
  }
  return [text];
}

function fitAntibioticLabel(yLabel, maxWidth) {
  if (typeof yLabel.getComputedTextLength !== "function") return;
  function measureMaxWidth() {
    if (!yLabel.children || !yLabel.children.length) {
      return yLabel.getComputedTextLength();
    }
    var maxW = 0;
    for (var i = 0; i < yLabel.children.length; i++) {
      var child = yLabel.children[i];
      if (typeof child.getComputedTextLength === "function") {
        maxW = Math.max(maxW, child.getComputedTextLength());
      }
    }
    return maxW;
  }

  var sizes = [11, 10, 9.2, 8.5];
  for (var s = 0; s < sizes.length; s++) {
    yLabel.setAttribute("font-size", String(sizes[s]));
    if (measureMaxWidth() <= maxWidth) return;
  }

  var targets = (yLabel.children && yLabel.children.length) ? Array.prototype.slice.call(yLabel.children) : [yLabel];
  targets.forEach(function (el) {
    if (typeof el.getComputedTextLength !== "function") return;
    var txt = el.textContent || "";
    while (txt.length > 1 && el.getComputedTextLength() > maxWidth) {
      txt = txt.slice(0, -1).trimEnd();
      el.textContent = txt + "…";
    }
  });
}

function resolveOngoingEndTime(medications, context, minStartT) {
  var enc = findMostRecentInpatientEncounter(context && context.encounters);
  if (enc && enc.period && enc.period.end) {
    var encEndT = dateValue(enc.period.end);
    if (encEndT >= minStartT) return encEndT;
  }

  var latestClinicalT = 0;
  function consider(raw) {
    var t = dateValue(raw);
    if (t > latestClinicalT) latestClinicalT = t;
  }

  ((context && context.observations) || []).forEach(function (o) { consider(obsTime(o)); });
  ((context && context.documents) || []).forEach(function (d) { consider(d && d.date); });
  ((context && context.reports) || []).forEach(function (r) { consider(r && (r.effectiveDateTime || r.issued)); });
  (medications || []).forEach(function (m) {
    if (!m) return;
    consider(m.authoredOn);
    (Array.isArray(m.dosageInstruction) ? m.dosageInstruction : []).forEach(function (di) {
      var bp = di && ((di.timing && di.timing.repeat && di.timing.repeat.boundsPeriod) ||
        (di.timing && di.timing.boundsPeriod) ||
        di.boundsPeriod);
      if (bp) {
        consider(bp.start);
        consider(bp.end);
      }
    });
  });

  return Math.max(Date.now(), latestClinicalT, minStartT + 86400000);
}

var activeHovercard = null;
var activeHoverAnchor = null;

function getAntibioticsHovercard() {
  if (!activeHovercard) {
    activeHovercard = document.createElement("div");
    activeHovercard.className = "antibiotics-hovercard";
    activeHovercard.setAttribute("role", "tooltip");
    activeHovercard.hidden = true;
    document.body.appendChild(activeHovercard);
    window.addEventListener("scroll", hideAntibioticsHovercard, true);
  }
  return activeHovercard;
}

function hideAntibioticsHovercard() {
  if (!activeHovercard) return;
  activeHovercard.hidden = true;
  activeHoverAnchor = null;
}

function positionAntibioticsHovercard(card, anchorEl) {
  var anchorRect = anchorEl.getBoundingClientRect();
  var cardRect = card.getBoundingClientRect();
  var gap = 8;
  var margin = 8;

  var top = anchorRect.top - cardRect.height - gap;
  if (top < margin) {
    top = anchorRect.bottom + gap;
  }
  if (top + cardRect.height > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - cardRect.height - margin);
  }

  var left = anchorRect.left + anchorRect.width / 2 - cardRect.width / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - cardRect.width - margin));

  card.style.top = Math.round(top) + "px";
  card.style.left = Math.round(left) + "px";
}

function showAntibioticsHovercard(anchorEl, buildContent) {
  var card = getAntibioticsHovercard();
  card.textContent = "";
  buildContent(card);
  card.hidden = false;
  activeHoverAnchor = anchorEl;
  positionAntibioticsHovercard(card, anchorEl);
}

function attachHovercard(el, buildContent) {
  el.setAttribute("tabindex", "0");
  el.addEventListener("mouseenter", function () {
    showAntibioticsHovercard(el, buildContent);
  });
  el.addEventListener("mouseleave", function () {
    if (activeHoverAnchor === el) hideAntibioticsHovercard();
  });
  el.addEventListener("focus", function () {
    showAntibioticsHovercard(el, buildContent);
  });
  el.addEventListener("blur", function () {
    if (activeHoverAnchor === el) hideAntibioticsHovercard();
  });
  el.addEventListener("keydown", function (e) {
    if (e.key === "Escape") hideAntibioticsHovercard();
  });
}

function createHovercardHeader(titleText, badgeText, badgeVariant) {
  var header = document.createElement("div");
  header.className = "antibiotics-hovercard-header";

  var title = document.createElement("div");
  title.className = "antibiotics-hovercard-title";
  title.textContent = titleText;
  header.appendChild(title);

  if (badgeText) {
    var badge = document.createElement("span");
    badge.className = "antibiotics-hovercard-badge antibiotics-hovercard-badge--" + badgeVariant;
    badge.textContent = badgeText;
    header.appendChild(badge);
  }
  return header;
}

function buildDrugHovercard(card, row) {
  var count = row.intervals.length;
  var hasOngoing = row.intervals.some(function (iv) { return iv.ongoing; });
  var badgeText = count > 1 ? count + " courses" : (hasOngoing ? "Ongoing" : "Completed");
  var badgeVariant = count > 1 ? "neutral" : (hasOngoing ? "ongoing" : "completed");
  card.appendChild(createHovercardHeader(row.label, badgeText, badgeVariant));

  if (row.fullNames.length && (row.fullNames.length > 1 || row.fullNames[0] !== row.label)) {
    var sub = document.createElement("div");
    sub.className = "antibiotics-hovercard-sub";
    sub.textContent = row.fullNames.join("; ");
    card.appendChild(sub);
  }

  var list = document.createElement("ul");
  list.className = "antibiotics-hovercard-courses";
  row.intervals.forEach(function (iv) {
    var days = Math.max(1, Math.ceil((iv.endT - iv.startT) / 86400000));
    var li = document.createElement("li");
    li.className = "antibiotics-hovercard-course";

    var top = document.createElement("div");
    top.className = "antibiotics-hovercard-course-top";
    var range = document.createElement("span");
    range.textContent = formatAxisDate(iv.startT) + " → " + (iv.ongoing ? "Ongoing" : formatAxisDate(iv.endT));
    var dur = document.createElement("span");
    dur.textContent = days + "d";
    top.appendChild(range);
    top.appendChild(dur);
    li.appendChild(top);

    if (iv.dose) {
      var dose = document.createElement("div");
      dose.className = "antibiotics-hovercard-course-dose";
      dose.textContent = iv.dose;
      li.appendChild(dose);
    }
    list.appendChild(li);
  });
  card.appendChild(list);
}

function buildBarHovercard(card, iv, days) {
  card.appendChild(
    createHovercardHeader(
      iv.fullName,
      iv.ongoing ? "Ongoing" : "Completed",
      iv.ongoing ? "ongoing" : "completed"
    )
  );

  var grid = document.createElement("dl");
  grid.className = "antibiotics-hovercard-grid";
  var rows = [
    ["Start", formatDateTime(iv.startRaw)],
    ["Stop", iv.ongoing ? "Ongoing" : formatDateTime(iv.endRaw)],
    ["Duration", days + " day" + (days === 1 ? "" : "s")]
  ];
  if (iv.dose) rows.push(["Dose", iv.dose]);
  if (iv.status) rows.push(["Status", iv.status]);

  rows.forEach(function (pair) {
    var dt = document.createElement("dt");
    dt.textContent = pair[0];
    var dd = document.createElement("dd");
    dd.textContent = pair[1];
    grid.appendChild(dt);
    grid.appendChild(dd);
  });
  card.appendChild(grid);
}

function isHomeOrPreAdmissionMedication(med, encounter) {
  if (!med) return false;
  var cats = Array.isArray(med.category) ? med.category : [];
  var isCommunity = cats.some(function (cat) {
    var txt = (codeText(cat) || "").toLowerCase();
    var codes = Array.isArray(cat && cat.coding) ? cat.coding : [];
    return txt === "community" || txt === "outpatient" ||
      codes.some(function (c) {
        var code = ((c && c.code) || "").toLowerCase();
        return code === "community" || code === "outpatient";
      });
  });

  var encStartT = encounter && encounter.period && encounter.period.start
    ? dateValue(encounter.period.start)
    : 0;
  var periods = extractBoundsPeriods(med);
  var earliestStartT = periods.reduce(function (minT, p) {
    var t = dateValue(p.startRaw);
    return t > 0 && t < minT ? t : minT;
  }, Infinity);

  if (isCommunity) {
    if (encStartT > 0 && earliestStartT >= encStartT && earliestStartT < Infinity) {
      return false;
    }
    return true;
  }

  return encStartT > 0 && earliestStartT < encStartT;
}

function renderHomeAntimicrobials(container, homeMeds, ongoingEndT) {
  if (!homeMeds || !homeMeds.length) return;

  var section = document.createElement("div");
  section.className = "antibiotics-home-section";

  var title = document.createElement("div");
  title.className = "antibiotics-home-title";
  title.textContent = "Home / Pre-admission";
  section.appendChild(title);

  var list = document.createElement("div");
  list.className = "antibiotics-home-list";

  homeMeds.forEach(function (m) {
    var fullName = codeText(m.medicationCodeableConcept) || (m.medicationReference && m.medicationReference.display) || "Antibiotic";
    var shortName = shortAntibioticName(fullName);
    var periods = extractBoundsPeriods(m);
    var intervals = periods.map(function (p) {
      var startT = dateValue(p.startRaw);
      var ongoing = !p.endRaw;
      var endT = ongoing ? Math.max(startT, ongoingEndT) : Math.max(startT, dateValue(p.endRaw));
      return {
        fullName: fullName,
        status: m.status || "",
        startRaw: p.startRaw,
        endRaw: p.endRaw,
        startT: startT,
        endT: endT,
        ongoing: ongoing,
        dose: p.dose
      };
    });

    var chip = document.createElement("button");
    chip.type = "button";
    chip.className = "antibiotics-home-chip";

    var labelText = shortName;
    if (intervals.length) {
      var first = intervals[0];
      var since = formatAxisDate(first.startT);
      if (since) labelText += " (since " + since + ")";
    }
    chip.textContent = labelText;

    var row = {
      label: shortName,
      fullNames: [fullName],
      intervals: intervals
    };
    attachHovercard(chip, function (card) {
      buildDrugHovercard(card, row);
    });
    list.appendChild(chip);
  });

  section.appendChild(list);
  container.appendChild(section);
}

function renderAntibioticTimeline(container, antibiotics, context) {
  hideAntibioticsHovercard();
  container.textContent = "";
  if (!antibiotics.length) {
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No antibiotics recorded.";
    container.appendChild(empty);
    return;
  }

  var enc = findMostRecentInpatientEncounter(context && context.encounters);
  var timelineMeds = [];
  var homeMeds = [];
  antibiotics.forEach(function (m) {
    if (isHomeOrPreAdmissionMedication(m, enc)) {
      homeMeds.push(m);
    } else {
      timelineMeds.push(m);
    }
  });

  if (!timelineMeds.length) {
    var noInpatient = document.createElement("p");
    noInpatient.className = "muted";
    noInpatient.textContent = "No inpatient antibiotics recorded.";
    container.appendChild(noInpatient);
    renderHomeAntimicrobials(container, homeMeds, resolveOngoingEndTime(homeMeds, context, 0));
    return;
  }

  var rawItems = [];
  var undatedNames = [];
  var minStartT = Infinity;

  timelineMeds.forEach(function (m) {
    var fullName = codeText(m.medicationCodeableConcept) || (m.medicationReference && m.medicationReference.display) || "Antibiotic";
    var periods = extractBoundsPeriods(m);
    if (!periods.length) {
      undatedNames.push(fullName);
      return;
    }
    periods.forEach(function (p) {
      var startT = dateValue(p.startRaw);
      if (startT < minStartT) minStartT = startT;
      rawItems.push({
        fullName: fullName,
        shortName: shortAntibioticName(fullName),
        status: m.status || "",
        startRaw: p.startRaw,
        endRaw: p.endRaw,
        startT: startT,
        dose: p.dose
      });
    });
  });

  if (!rawItems.length) {
    var noDates = document.createElement("p");
    noDates.className = "muted";
    noDates.textContent = "No antibiotic start dates recorded.";
    container.appendChild(noDates);
    if (undatedNames.length) {
      var undatedOnly = document.createElement("p");
      undatedOnly.className = "muted antibiotics-undated";
      undatedOnly.textContent = "Undated: " + undatedNames.join(", ");
      container.appendChild(undatedOnly);
    }
    renderHomeAntimicrobials(container, homeMeds, resolveOngoingEndTime(homeMeds, context, 0));
    return;
  }

  var ongoingEndT = resolveOngoingEndTime(timelineMeds, context, minStartT);
  var maxEndT = minStartT;
  var rowMap = {};

  rawItems.forEach(function (item) {
    var ongoing = !item.endRaw;
    var endT = ongoing ? Math.max(item.startT, ongoingEndT) : Math.max(item.startT, dateValue(item.endRaw));
    if (endT > maxEndT) maxEndT = endT;

    var key = item.shortName.toLowerCase();
    if (!rowMap[key]) {
      rowMap[key] = {
        label: item.shortName,
        fullNames: [],
        minStartT: item.startT,
        intervals: []
      };
    }
    var row = rowMap[key];
    if (row.fullNames.indexOf(item.fullName) === -1) {
      row.fullNames.push(item.fullName);
    }
    if (item.startT < row.minStartT) row.minStartT = item.startT;
    row.intervals.push({
      fullName: item.fullName,
      status: item.status,
      startRaw: item.startRaw,
      endRaw: item.endRaw,
      startT: item.startT,
      endT: endT,
      ongoing: ongoing,
      dose: item.dose
    });
  });

  var rows = Object.keys(rowMap).map(function (k) { return rowMap[k]; }).sort(function (a, b) {
    if (a.minStartT !== b.minStartT) return a.minStartT - b.minStartT;
    return a.label.localeCompare(b.label);
  });

  var startDate = new Date(minStartT);
  var axisMinT = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate()).getTime();
  var axisMaxT = Math.max(maxEndT, axisMinT + 86400000);

  var W = 420;
  var pad = { top: 14, right: 16, bottom: 30, left: 108 };
  var rowH = 38;
  var barH = 16;
  var plotW = W - pad.left - pad.right;
  var plotH = Math.max(rows.length, 2) * rowH;
  var H = pad.top + plotH + pad.bottom;

  function xOf(t) {
    return pad.left + ((t - axisMinT) / (axisMaxT - axisMinT)) * plotW;
  }

  var svgNS = "http://www.w3.org/2000/svg";
  var svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 " + W + " " + H);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Antibiotic treatment duration timeline");

  // X-axis ticks and vertical grid lines
  var candidateTicks = [];
  var tickCount = 4;
  for (var ti = 0; ti < tickCount; ti++) {
    var tVal = axisMinT + (ti / (tickCount - 1)) * (axisMaxT - axisMinT);
    candidateTicks.push({ t: tVal, label: formatAxisDate(tVal) });
  }
  var ticks = [];
  candidateTicks.forEach(function (tk, idx) {
    if (!tk.label) return;
    if (!ticks.length) {
      ticks.push(tk);
      return;
    }
    var last = ticks[ticks.length - 1];
    if (tk.label !== last.label) {
      ticks.push(tk);
    } else if (idx === candidateTicks.length - 1 && ticks.length > 1) {
      ticks[ticks.length - 1] = tk;
    }
  });

  ticks.forEach(function (tk, idx) {
    var tx = xOf(tk.t);
    var vline = document.createElementNS(svgNS, "line");
    vline.setAttribute("x1", tx.toFixed(1));
    vline.setAttribute("x2", tx.toFixed(1));
    vline.setAttribute("y1", pad.top);
    vline.setAttribute("y2", pad.top + plotH);
    vline.setAttribute("stroke", "#e5eaf0");
    vline.setAttribute("stroke-width", "1");
    svg.appendChild(vline);

    var xl = document.createElementNS(svgNS, "text");
    xl.setAttribute("x", tx.toFixed(1));
    xl.setAttribute("y", H - 8);
    xl.setAttribute("text-anchor", ticks.length > 1 ? (idx === 0 ? "start" : (idx === ticks.length - 1 ? "end" : "middle")) : "start");
    xl.setAttribute("font-size", "10");
    xl.setAttribute("fill", "#5a6778");
    xl.textContent = tk.label;
    svg.appendChild(xl);
  });

  // Subtle horizontal row separators
  for (var rSep = 1; rSep < rows.length; rSep++) {
    var sepY = pad.top + rSep * rowH;
    var sep = document.createElementNS(svgNS, "line");
    sep.setAttribute("x1", pad.left);
    sep.setAttribute("x2", W - pad.right);
    sep.setAttribute("y1", sepY.toFixed(1));
    sep.setAttribute("y2", sepY.toFixed(1));
    sep.setAttribute("stroke", "#edf1f5");
    sep.setAttribute("stroke-width", "1");
    svg.appendChild(sep);
  }

  // X-axis baseline
  var baseLine = document.createElementNS(svgNS, "line");
  baseLine.setAttribute("x1", pad.left);
  baseLine.setAttribute("x2", W - pad.right);
  baseLine.setAttribute("y1", (pad.top + plotH).toFixed(1));
  baseLine.setAttribute("y2", (pad.top + plotH).toFixed(1));
  baseLine.setAttribute("stroke", "#cbd5e1");
  baseLine.setAttribute("stroke-width", "1");
  svg.appendChild(baseLine);

  // Y-axis antibiotic labels and treatment duration bars
  var labelEls = [];
  var labelX = pad.left - 8;
  rows.forEach(function (row, rowIdx) {
    var cy = pad.top + rowIdx * rowH + rowH / 2;
    var lines = wrapAntibioticLabel(row.label);

    var yLabel = document.createElementNS(svgNS, "text");
    yLabel.setAttribute("class", "antibiotics-label");
    yLabel.setAttribute("x", labelX);
    yLabel.setAttribute("text-anchor", "end");
    yLabel.setAttribute("font-size", "11");
    yLabel.setAttribute("font-weight", "600");
    yLabel.setAttribute("fill", "#1b2430");
    yLabel.setAttribute("aria-label", row.fullNames.join("; "));
    if (lines.length === 1) {
      yLabel.setAttribute("y", (cy + 3.5).toFixed(1));
      yLabel.textContent = lines[0];
    } else {
      yLabel.setAttribute("y", (cy - 2.5).toFixed(1));
      lines.forEach(function (line, lineIdx) {
        var tspan = document.createElementNS(svgNS, "tspan");
        tspan.setAttribute("x", labelX);
        if (lineIdx > 0) tspan.setAttribute("dy", "11.5");
        tspan.textContent = line;
        yLabel.appendChild(tspan);
      });
    }
    attachHovercard(yLabel, function (card) {
      buildDrugHovercard(card, row);
    });
    svg.appendChild(yLabel);
    labelEls.push(yLabel);

    row.intervals.forEach(function (iv) {
      var x1 = xOf(iv.startT);
      var x2 = xOf(iv.endT);
      var barW = Math.max(8, x2 - x1);
      if (x1 + barW > W - pad.right) {
        x1 = W - pad.right - barW;
      }

      var grp = document.createElementNS(svgNS, "g");
      grp.setAttribute("class", "antibiotics-bar");

      var rect = document.createElementNS(svgNS, "rect");
      rect.setAttribute("x", x1.toFixed(1));
      rect.setAttribute("y", (cy - barH / 2).toFixed(1));
      rect.setAttribute("width", barW.toFixed(1));
      rect.setAttribute("height", barH);
      rect.setAttribute("rx", "4");
      rect.setAttribute("ry", "4");
      rect.setAttribute("fill", iv.ongoing ? "#0f62fe" : "#ea580c");
      grp.appendChild(rect);

      if (iv.ongoing && barW >= 18) {
        var cx = x1 + barW - 7;
        var chevron = document.createElementNS(svgNS, "path");
        chevron.setAttribute("d", "M " + (cx - 2.5).toFixed(1) + " " + (cy - 3).toFixed(1) +
          " L " + (cx + 1.5).toFixed(1) + " " + cy.toFixed(1) +
          " L " + (cx - 2.5).toFixed(1) + " " + (cy + 3).toFixed(1));
        chevron.setAttribute("fill", "none");
        chevron.setAttribute("stroke", "#ffffff");
        chevron.setAttribute("stroke-width", "1.5");
        chevron.setAttribute("stroke-linecap", "round");
        chevron.setAttribute("stroke-linejoin", "round");
        grp.appendChild(chevron);
      }

      var days = Math.max(1, Math.ceil((iv.endT - iv.startT) / 86400000));
      if (barW >= 44) {
        var dLbl = document.createElementNS(svgNS, "text");
        dLbl.setAttribute("x", (x1 + barW / 2 - (iv.ongoing ? 4 : 0)).toFixed(1));
        dLbl.setAttribute("y", (cy + 3.2).toFixed(1));
        dLbl.setAttribute("text-anchor", "middle");
        dLbl.setAttribute("font-size", "9.5");
        dLbl.setAttribute("font-weight", "600");
        dLbl.setAttribute("fill", "#ffffff");
        dLbl.textContent = days + "d";
        grp.appendChild(dLbl);
      }

      var tipParts = [
        iv.fullName,
        "Start: " + formatDateTime(iv.startRaw),
        "Stop: " + (iv.ongoing ? "Ongoing" : formatDateTime(iv.endRaw)),
        "Duration: " + days + " day" + (days === 1 ? "" : "s")
      ];
      if (iv.dose) tipParts.push(iv.dose);
      if (iv.status) tipParts.push("Status: " + iv.status);
      grp.setAttribute("aria-label", tipParts.join(", "));
      attachHovercard(grp, function (card) {
        buildBarHovercard(card, iv, days);
      });

      svg.appendChild(grp);
    });
  });

  container.appendChild(svg);
  var maxLabelWidth = pad.left - 12;
  labelEls.forEach(function (yLabel) {
    fitAntibioticLabel(yLabel, maxLabelWidth);
  });

  var legend = document.createElement("div");
  legend.className = "chart-legend";
  legend.innerHTML =
    '<span><span class="legend-swatch legend-swatch-ongoing"></span>Ongoing (no stop date)</span>' +
    '<span><span class="legend-swatch legend-swatch-completed"></span>Completed (stop date set)</span>';
  container.appendChild(legend);

  if (undatedNames.length) {
    var undatedNote = document.createElement("p");
    undatedNote.className = "muted antibiotics-undated";
    undatedNote.textContent = "No start date recorded: " + undatedNames.join(", ");
    container.appendChild(undatedNote);
  }

  renderHomeAntimicrobials(container, homeMeds, ongoingEndT);
}

function extractPresentedFormText(report) {
  if (!report || !Array.isArray(report.presentedForm)) return "";
  return report.presentedForm.map(function (pf) {
    if (!pf || !pf.data) return "";
    if (pf.contentType && pf.contentType.toLowerCase().indexOf("text/") !== 0) return "";
    return decodeBase64Utf8(pf.data).trim();
  }).filter(Boolean).join("\n\n");
}

var reportDialogInitialized = false;

function openReportDialog(title, dateStr, reportText) {
  var dialog = document.getElementById("report-dialog");
  var titleEl = document.getElementById("report-dialog-title");
  var dateEl = document.getElementById("report-dialog-date");
  var bodyEl = document.getElementById("report-dialog-body");
  var closeBtn = document.getElementById("report-dialog-close");
  var closeXBtn = document.getElementById("report-dialog-close-x");
  if (!dialog || !titleEl || !dateEl || !bodyEl) return;

  if (!reportDialogInitialized) {
    reportDialogInitialized = true;
    var closeDialog = function () {
      if (dialog.open) dialog.close();
    };
    if (closeBtn) closeBtn.addEventListener("click", closeDialog);
    if (closeXBtn) closeXBtn.addEventListener("click", closeDialog);
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog && dialog.open) {
        dialog.close();
      }
    });
  }

  titleEl.textContent = title || "Diagnostic Report";
  var formattedDate = formatDateTime(dateStr);
  dateEl.textContent = formattedDate;
  dateEl.hidden = !formattedDate;
  bodyEl.textContent = reportText;
  bodyEl.scrollTop = 0;

  if (typeof dialog.showModal === "function") {
    if (!dialog.open) dialog.showModal();
  }
}

function renderReportList(container, reports, emptyText, options) {
  container.textContent = "";
  if (!reports.length) {
    var empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = emptyText;
    container.appendChild(empty);
    return;
  }
  var enableDialog = Boolean(options && options.enablePresentedFormDialog);
  reports.forEach(function (r) {
    var title = codeText(r.code) || "Diagnostic Report";
    var dateStr = r.effectiveDateTime || r.issued;
    var fullReportText = enableDialog ? extractPresentedFormText(r) : "";
    appendReportRow(
      container,
      title,
      dateStr,
      r.conclusion || (r.status ? "Status: " + r.status : "No conclusion recorded."),
      fullReportText
        ? function () { openReportDialog(title, dateStr, fullReportText); }
        : null
    );
  });
}

function appendReportRow(container, title, dateStr, conclusion, onTitleClick) {
  var item = document.createElement("div");
  item.className = "report-item";

  var head = document.createElement("div");
  head.className = "report-head";
  var nameEl;
  if (typeof onTitleClick === "function") {
    nameEl = document.createElement("button");
    nameEl.type = "button";
    nameEl.className = "report-link";
    nameEl.textContent = title;
    nameEl.addEventListener("click", onTitleClick);
  } else {
    nameEl = document.createElement("span");
    nameEl.className = "report-name";
    nameEl.textContent = title;
  }
  var dateEl = document.createElement("span");
  dateEl.className = "report-date";
  dateEl.textContent = formatDateTime(dateStr);
  head.appendChild(nameEl);
  head.appendChild(dateEl);

  item.appendChild(head);
  var lines = Array.isArray(conclusion) ? conclusion : [conclusion];
  lines.forEach(function (line) {
    var body = document.createElement("p");
    body.className = "report-conclusion";
    body.textContent = line;
    item.appendChild(body);
  });
  container.appendChild(item);
}
