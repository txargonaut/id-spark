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
  var bodyEl = document.getElementById("course-body");
  var btn = document.getElementById("course-refresh");
  var copyBtn = document.getElementById("course-copy");

  if (!GEMINI_PROXY_URL || GEMINI_PROXY_URL === "YOUR_CLOUD_RUN_URL") {
    copyBtn.disabled = true;
    bodyEl.className = "course-body muted";
    bodyEl.textContent = "Set GEMINI_PROXY_URL in js/config.js to your deployed Cloud Run proxy URL to generate the hospital course summary.";
    return;
  }

  btn.disabled = true;
  copyBtn.disabled = true;
  bodyEl.className = "course-body muted";
  bodyEl.textContent = "Generating hospital course summary with Gemini…";

  try {
    var context = buildClinicalContext(data);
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
        generation_config: { thinking_level: "low" },
        system_instruction: "You are an experienced Infectious Diseases physician writing a concise, clinically accurate hospital course summary in preparation for doing a consult. Synthesize the patient's presentation, key diagnostics (labs, microbiology, imaging), fever/vital trends, antimicrobial/medical therapy, and clinical trajectory. Use plain text to output 1-2 paragraphs in narrative form. Only state facts present in the provided FHIR data.",
        input: "Write a coherent hospital course summary using all of the following FHIR data:\n\n" + context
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
            bodyEl.textContent = text;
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
    bodyEl.textContent = text.trim();
    copyBtn.disabled = false;
  } catch (error) {
    copyBtn.disabled = true;
    bodyEl.className = "course-body error";
    bodyEl.textContent = "Could not generate hospital course summary: " + (error.message || String(error));
  } finally {
    btn.disabled = false;
  }
}

export function buildClinicalContext(data) {
  var sections = [];
  var p = data.patient || {};
  sections.push("PATIENT: " + formatName(p) + ", " + formatSex(p.gender) + ", DOB " + (p.birthDate || "unknown") + " (age " + (computeAgeYears(p.birthDate) != null ? computeAgeYears(p.birthDate) : "unknown") + ")");

  sections.push("ALLERGIES:\n" + (data.allergies.length
    ? data.allergies.map(function (a) { return "- " + (codeText(a.code) || "Unnamed") + (a.criticality ? " (" + a.criticality + ")" : ""); }).join("\n")
    : "- None recorded"));

  sections.push("PROBLEMS / CONDITIONS:\n" + (data.problems.length
    ? data.problems.map(function (c) { return "- " + (codeText(c.code) || "Unnamed") + (c.clinicalStatus ? " [" + codeText(c.clinicalStatus) + "]" : ""); }).join("\n")
    : "- None recorded"));

  sections.push("MEDICATIONS:\n" + (data.medications.length
    ? data.medications.map(function (m) {
      var name = codeText(m.medicationCodeableConcept) || (m.medicationReference && m.medicationReference.display) || "Medication";
      var dose = m.dosageInstruction && m.dosageInstruction[0] && m.dosageInstruction[0].text ? " — " + m.dosageInstruction[0].text : "";
      return "- " + name + (m.status ? " (" + m.status + ")" : "") + dose;
    }).join("\n")
    : "- None recorded"));

  var sortedObs = (data.results || []).slice().sort(function (a, b) { return dateValue(obsTime(a)) - dateValue(obsTime(b)); });
  sections.push("OBSERVATIONS (VITALS & LABS):\n" + (sortedObs.length
    ? sortedObs.map(function (o) { return "- [" + obsTime(o) + "] " + (codeText(o.code) || "Observation") + ": " + formatObsValue(o); }).join("\n")
    : "- None recorded"));

  var sortedReports = (data.reports || []).slice().sort(function (a, b) {
    return dateValue(a.effectiveDateTime || a.issued) - dateValue(b.effectiveDateTime || b.issued);
  });
  sections.push("DIAGNOSTIC REPORTS (MICROBIOLOGY & IMAGING):\n" + (sortedReports.length
    ? sortedReports.map(function (r) {
      return "- [" + (r.effectiveDateTime || r.issued || "") + "] " + (codeText(r.code) || "Report") + ": " + (r.conclusion || r.status || "No conclusion");
    }).join("\n")
    : "- None recorded"));

  var sortedDocs = (data.documents || []).slice().sort(function (a, b) { return dateValue(a.date) - dateValue(b.date); });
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
