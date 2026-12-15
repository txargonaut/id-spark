import { GEMINI_PROXY_URL, GEMINI_MODEL } from "./config.js";
import {
  formatName,
  formatSex,
  computeAgeYears,
  codeText,
  dateValue,
  obsTime,
  formatObsValue,
  decodeBase64Utf8
} from "./utils.js";

export async function generateHospitalCourse(data) {
  return streamGeminiInteraction({
    data: data,
    bodyEl: document.getElementById("course-body"),
    refreshBtn: document.getElementById("course-refresh"),
    copyBtn: document.getElementById("course-copy"),
    unconfiguredMessage: "Set GEMINI_PROXY_URL in js/config.js to your deployed Cloud Run proxy URL to generate the hospital course summary.",
    loadingMessage: "Generating hospital course summary with Gemini…",
    errorPrefix: "Could not generate hospital course summary: ",
    systemInstruction: "You are an experienced Infectious Diseases physician writing a concise, clinically accurate hospital course summary in preparation for doing a consult. Synthesize the patient's presentation, key diagnostics (labs, microbiology, imaging), fever/vital trends, antimicrobial/medical therapy, and clinical trajectory. Use plain text to output 1-2 paragraphs in narrative form. Begin directly with the narrative text—do not include any heading, title, or label such as 'Hospital Course Summary:'. Only state facts present in the provided FHIR data.",
    inputPrefix: "Write a coherent hospital course summary (with no heading or title) using all of the following FHIR data:\n\n"
  });
}

export async function generateIdProblemList(data) {
  return streamGeminiInteraction({
    data: data,
    bodyEl: document.getElementById("id-problems-body"),
    refreshBtn: document.getElementById("id-problems-refresh"),
    copyBtn: document.getElementById("id-problems-copy"),
    unconfiguredMessage: "Set GEMINI_PROXY_URL in js/config.js to your deployed Cloud Run proxy URL to generate the ID problem list.",
    loadingMessage: "Generating ID problem list with Gemini…",
    errorPrefix: "Could not generate ID problem list: ",
    systemInstruction: "You are an experienced Infectious Diseases physician constructing an infectious disease problem list from all provided FHIR data. Output plain text only (no Markdown bold or italics, no code fences, and no introductory or concluding commentary). Precede each infectious disease problem with '# ' (for example, '# Community-acquired pneumonia'). Directly beneath each problem, provide a hyphenated list ('- ...') with NO MORE THAN 3 bullets per problem, including only the most critical points that would inform medical decision-making. Focus strictly on pertinent diagnostic test results and objective findings only (such as microbiology and susceptibility results, imaging findings, and key laboratory results); omit subjective symptoms, vital signs, and narrative history. Write in a short telegraphic style typical of a physician rather than complete sentences. Separate distinct problems with a single blank line. Only state facts present in the provided FHIR data. If no infectious disease problems are evident, output '# No active infectious disease problems identified' followed by up to 3 brief objective supporting bullets.",
    inputPrefix: "Construct an infectious disease problem list (no more than 3 objective bullets per problem) focusing on pertinent diagnostic test results and objective findings using all of the following FHIR data:\n\n",
    renderText: renderIdProblemListText
  });
}

function renderIdProblemListText(bodyEl, text) {
  var frag = document.createDocumentFragment();
  var lines = text.split(/\r?\n/);
  for (var i = 0; i < lines.length; i++) {
    if (i > 0) frag.appendChild(document.createTextNode("\n"));
    if (/^\s*#\s/.test(lines[i])) {
      var strong = document.createElement("strong");
      strong.textContent = lines[i];
      frag.appendChild(strong);
    } else {
      frag.appendChild(document.createTextNode(lines[i]));
    }
  }
  bodyEl.textContent = "";
  bodyEl.appendChild(frag);
}

async function streamGeminiInteraction(opts) {
  var bodyEl = opts.bodyEl;
  var btn = opts.refreshBtn;
  var copyBtn = opts.copyBtn;

  if (!GEMINI_PROXY_URL || GEMINI_PROXY_URL === "YOUR_CLOUD_RUN_URL") {
    copyBtn.disabled = true;
    bodyEl.className = "course-body muted";
    bodyEl.textContent = opts.unconfiguredMessage;
    return;
  }

  btn.disabled = true;
  copyBtn.disabled = true;
  bodyEl.className = "course-body muted";
  bodyEl.textContent = opts.loadingMessage;

  try {
    var context = buildClinicalContext(opts.data);
    var response = await fetch(GEMINI_PROXY_URL.replace(/\/+$/, "") + "/v1beta/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "text/event-stream"
      },
      body: JSON.stringify({
        model: GEMINI_MODEL,
        store: false,
        stream: true,
        generation_config: { thinking_level: opts.thinkingLevel || "low" },
        system_instruction: opts.systemInstruction,
        input: opts.inputPrefix + context
      })
    });

    var contentType = response.headers.get("content-type") || "";
    if (!response.ok) {
      var errPayload = contentType.indexOf("application/json") !== -1
        ? await response.json().catch(function () { return {}; })
        : {};
      var errMsg = (errPayload.error && (errPayload.error.message || errPayload.error)) || ("HTTP " + response.status);
      throw new Error(errMsg);
    }

    var text = "";
    if (contentType.indexOf("text/event-stream") !== -1 && response.body) {
      var reader = response.body.getReader();
      var decoder = new TextDecoder("utf-8");
      var buffer = "";

      while (true) {
        var chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });

        var lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";

        for (var i = 0; i < lines.length; i++) {
          var line = lines[i];
          if (line.indexOf("data:") !== 0) continue;
          var rawData = line.slice(5).trim();
          if (!rawData || rawData === "[DONE]") continue;

          var evt;
          try {
            evt = JSON.parse(rawData);
          } catch (e) {
            continue;
          }

          if (evt.event_type === "error" || evt.error) {
            throw new Error((evt.error && (evt.error.message || evt.error)) || evt.message || "Streaming error");
          }

          if (evt.event_type === "step.delta" && evt.delta && evt.delta.type === "text" && evt.delta.text) {
            text += evt.delta.text;
            bodyEl.className = "course-body";
            if (opts.renderText) opts.renderText(bodyEl, text);
            else bodyEl.textContent = text;
          } else if (evt.event_type === "interaction.completed" && !text && evt.interaction) {
            text = extractInteractionText(evt.interaction);
          }
        }
      }
    } else {
      var payload = await response.json().catch(function () { return {}; });
      text = extractInteractionText(payload);
    }

    if (!text.trim()) {
      throw new Error("Gemini returned an empty response.");
    }

    bodyEl.className = "course-body";
    if (opts.renderText) opts.renderText(bodyEl, text.trim());
    else bodyEl.textContent = text.trim();
    copyBtn.disabled = false;
  } catch (error) {
    copyBtn.disabled = true;
    bodyEl.className = "course-body error";
    bodyEl.textContent = opts.errorPrefix + (error.message || String(error));
  } finally {
    btn.disabled = false;
  }
}

export function buildClinicalContext(data) {
  var safeData = data || {};
  var sections = [];
  var p = safeData.patient || {};
  var age = computeAgeYears(p.birthDate);
  sections.push("PATIENT: " + formatName(p) + ", " + formatSex(p.gender) + ", DOB " + (p.birthDate || "unknown") + " (age " + (age != null ? age : "unknown") + ")");

  var encounters = (safeData.encounters || []).slice().sort(function (a, b) {
    return dateValue(a && a.period && a.period.start) - dateValue(b && b.period && b.period.start);
  });
  sections.push("ENCOUNTERS:\n" + (encounters.length
    ? encounters.map(function (e) {
      var start = e && e.period && e.period.start ? e.period.start : "unknown start";
      var end = e && e.period && e.period.end ? e.period.end : "ongoing";
      var encClass = e && e.class ? (e.class.display || e.class.code || "") : "";
      var types = Array.isArray(e && e.type) ? e.type.map(codeText).filter(Boolean).join(", ") : "";
      var reasons = Array.isArray(e && e.reasonCode) ? e.reasonCode.map(codeText).filter(Boolean).join(", ") : "";
      var parts = ["[" + start + " to " + end + "]"];
      if (encClass) parts.push(encClass);
      if (types) parts.push(types);
      if (e && e.status) parts.push("(" + e.status + ")");
      if (reasons) parts.push("— Reason: " + reasons);
      return "- " + parts.join(" ");
    }).join("\n")
    : "- None recorded"));

  var allergies = safeData.allergies || [];
  sections.push("ALLERGIES:\n" + (allergies.length
    ? allergies.map(function (a) {
      var line = "- " + (codeText(a.code) || "Unnamed") + (a.criticality ? " (criticality: " + a.criticality + ")" : "");
      var reactions = Array.isArray(a.reaction)
        ? a.reaction.map(function (r) {
          var manifestations = (r.manifestation || []).map(codeText).filter(Boolean).join(", ");
          if (!manifestations) return "";
          return manifestations + (r.severity ? " [" + r.severity + "]" : "");
        }).filter(Boolean)
        : [];
      if (reactions.length) line += " — Reaction: " + reactions.join("; ");
      return line;
    }).join("\n")
    : "- None recorded"));

  var problems = safeData.problems || [];
  sections.push("PROBLEMS / CONDITIONS:\n" + (problems.length
    ? problems.map(function (c) {
      var cats = Array.isArray(c.category) ? c.category.map(codeText).filter(Boolean).join(", ") : "";
      var statusParts = [];
      if (c.clinicalStatus) statusParts.push(codeText(c.clinicalStatus));
      if (c.verificationStatus) statusParts.push(codeText(c.verificationStatus));
      if (cats) statusParts.push(cats);
      var dates = [];
      if (c.onsetDateTime) dates.push("onset " + c.onsetDateTime);
      if (c.abatementDateTime) dates.push("abated " + c.abatementDateTime);
      return "- " + (codeText(c.code) || "Unnamed") +
        (statusParts.length ? " [" + statusParts.join(", ") + "]" : "") +
        (dates.length ? " (" + dates.join(", ") + ")" : "");
    }).join("\n")
    : "- None recorded"));

  var medications = safeData.medications || [];
  sections.push("MEDICATIONS:\n" + (medications.length
    ? medications.map(function (m) {
      var name = codeText(m.medicationCodeableConcept) || (m.medicationReference && m.medicationReference.display) || "Medication";
      var cats = Array.isArray(m.category) ? m.category.map(codeText).filter(Boolean).join(", ") : "";
      var meta = [];
      if (cats) meta.push(cats);
      if (m.status) meta.push(m.status);
      if (m.authoredOn) meta.push("ordered " + m.authoredOn);
      var instructions = Array.isArray(m.dosageInstruction) ? m.dosageInstruction : [];
      var periods = [];
      instructions.forEach(function (di) {
        if (!di) return;
        var bp = (di.timing && di.timing.repeat && di.timing.repeat.boundsPeriod) ||
          (di.timing && di.timing.boundsPeriod) ||
          di.boundsPeriod;
        if (bp && (bp.start || bp.end)) {
          periods.push((bp.start || "?") + " to " + (bp.end || "ongoing"));
        }
      });
      if (periods.length) meta.push("course " + periods.join("; "));
      var dose = instructions[0] && instructions[0].text ? " — " + instructions[0].text : "";
      return "- " + name + (meta.length ? " (" + meta.join(", ") + ")" : "") + dose;
    }).join("\n")
    : "- None recorded"));

  var sortedObs = (safeData.results || []).slice().sort(function (a, b) { return dateValue(obsTime(a)) - dateValue(obsTime(b)); });
  sections.push("OBSERVATIONS (VITALS & LABS):\n" + (sortedObs.length
    ? sortedObs.map(function (o) { return "- [" + obsTime(o) + "] " + (codeText(o.code) || "Observation") + ": " + formatObsValue(o); }).join("\n")
    : "- None recorded"));

  var sortedReports = (safeData.reports || []).slice().sort(function (a, b) {
    return dateValue(a.effectiveDateTime || a.issued) - dateValue(b.effectiveDateTime || b.issued);
  });
  sections.push("DIAGNOSTIC REPORTS (MICROBIOLOGY, IMAGING & LABS):\n" + (sortedReports.length
    ? sortedReports.map(function (r) {
      var cats = Array.isArray(r.category) ? r.category.map(codeText).filter(Boolean).join(", ") : "";
      var header = "- [" + (r.effectiveDateTime || r.issued || "") + "]" +
        (cats ? " [" + cats + "]" : "") + " " +
        (codeText(r.code) || "Report") + ": " +
        (r.conclusion || r.status || "No conclusion");
      var presented = Array.isArray(r.presentedForm)
        ? r.presentedForm.map(function (pf) {
          if (!pf || !pf.data) return "";
          if (pf.contentType && pf.contentType.toLowerCase().indexOf("text/") !== 0) return "";
          return decodeBase64Utf8(pf.data).trim();
        }).filter(Boolean)
        : [];
      if (presented.length) {
        header += "\n" + presented.join("\n");
      }
      return header;
    }).join("\n")
    : "- None recorded"));

  var sortedDocs = (safeData.documents || []).slice().sort(function (a, b) { return dateValue(a.date) - dateValue(b.date); });
  sections.push("CLINICAL NOTES:\n" + (sortedDocs.length
    ? sortedDocs.map(function (d) {
      var att = d.content && d.content[0] && d.content[0].attachment;
      var txt = att && att.data ? decodeBase64Utf8(att.data) : (d.description || "");
      return "--- " + (codeText(d.type) || d.description || "Note") + " (" + (d.date || "") + ") ---\n" + txt;
    }).join("\n\n")
    : "- None recorded"));

  return sections.join("\n\n");
}

export function extractInteractionText(payload) {
  if (!payload) return "";
  if (typeof payload.output_text === "string" && payload.output_text) return payload.output_text;

  var parts = [];
  if (Array.isArray(payload.steps)) {
    payload.steps.forEach(function (step) {
      if (step && step.type === "model_output" && Array.isArray(step.content)) {
        step.content.forEach(function (c) {
          if (c && c.type === "text" && c.text) parts.push(c.text);
        });
      }
    });
    if (!parts.length) {
      payload.steps.forEach(function (step) {
        if (step && Array.isArray(step.content)) {
          step.content.forEach(function (c) {
            if (c && c.type === "text" && c.text) parts.push(c.text);
          });
        }
      });
    }
  }
  if (!parts.length && Array.isArray(payload.outputs)) {
    payload.outputs.forEach(function (o) {
      if (o && o.type === "text" && o.text) parts.push(o.text);
    });
  }
  return parts.join("\n");
}
