import { GEMINI_PROXY_URL } from "./config.js";
import { formatName, fallbackCopyText } from "./utils.js";
import {
  renderDemographics,
  renderAllergies,
  renderClinicalNotes,
  renderFeverCurve,
  renderLatestLabs,
  renderMicrobiology,
  renderImaging,
  renderMedications,
  renderAntibiotics
} from "./render.js";
import { generateHospitalCourse } from "./gemini.js";
import { createHealthLink } from "./shl.js";

var params = new URLSearchParams(location.search);
var cameBackFromAuth = params.has("code") || params.has("error") || params.has("state");
var summary = null;

FHIR.oauth2.ready()
  .then(loadSummary)
  .then(showSummary)
  .catch(function (error) {
    document.documentElement.classList.remove("auth-loading");
    if (cameBackFromAuth) showError(error);
  });

document.getElementById("sign-out").addEventListener("click", function (event) {
  event.preventDefault();
  sessionStorage.clear();
  location.href = "./";
});

document.getElementById("share").addEventListener("click", function () {
  createHealthLink(summary).catch(function (error) {
    document.getElementById("share-status").textContent = error.message || String(error);
  });
});

document.getElementById("course-refresh").addEventListener("click", function () {
  if (summary) generateHospitalCourse(summary);
});

document.getElementById("course-copy").addEventListener("click", function () {
  var btn = this;
  var bodyEl = document.getElementById("course-body");
  var text = (bodyEl.textContent || "").trim();
  if (!text || bodyEl.classList.contains("muted") || bodyEl.classList.contains("error")) return;

  function markCopied() {
    btn.textContent = "Copied!";
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(function () {
      btn.textContent = "Copy";
    }, 1500);
  }

  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(markCopied).catch(function () {
      fallbackCopyText(text, markCopied);
    });
  } else {
    fallbackCopyText(text, markCopied);
  }
});

// Load patient, provider, clinical observations, reports, notes, and IPS sections.
function loadSummary(client) {
  if (GEMINI_PROXY_URL && GEMINI_PROXY_URL !== "YOUR_CLOUD_RUN_URL") {
    fetch(GEMINI_PROXY_URL.replace(/\/+$/, "") + "/health").catch(function () { });
  }
  var id = client.patient && client.patient.id;
  if (!id) {
    return Promise.reject(new Error("No patient was selected during sign-in."));
  }
  var userRead = client.user && client.user.fhirUser
    ? client.user.read().catch(function () { return null; })
    : Promise.resolve(null);

  return Promise.all([
    client.patient.read(),
    userRead,
    search(client, "Condition", id, 100),
    search(client, "AllergyIntolerance", id, 100),
    search(client, "MedicationRequest", id, 100),
    search(client, "Immunization", id, 100),
    search(client, "Observation", id, 200),
    search(client, "DocumentReference", id, 50),
    search(client, "DiagnosticReport", id, 100),
    search(client, "Encounter", id, 50)
  ]).then(function (rows) {
    summary = {
      patient: rows[0],
      provider: rows[1],
      problems: rows[2],
      allergies: rows[3],
      medications: rows[4],
      immunizations: rows[5],
      results: rows[6],
      documents: rows[7],
      reports: rows[8],
      encounters: rows[9]
    };
    return summary;
  });
}

function search(client, type, patientId, count) {
  return client.request(type + "?patient=" + encodeURIComponent(patientId) + "&_count=" + (count || 100))
    .then(function (bundle) {
      return ((bundle && bundle.entry) || []).map(function (entry) { return entry.resource; }).filter(Boolean);
    })
    .catch(function () { return []; });
}

function showSummary(data) {
  document.documentElement.classList.remove("auth-loading");
  document.getElementById("signed-out").hidden = true;
  document.getElementById("record").hidden = false;

  if (data.provider) {
    var providerNode = document.getElementById("provider");
    providerNode.textContent = "Signed in as " + formatName(data.provider);
    providerNode.hidden = false;
  }

  renderDemographics(data.patient, data.results);
  renderAllergies(data.allergies);
  renderClinicalNotes(data.documents, data.encounters);
  renderFeverCurve(data.results);
  renderLatestLabs(data.results);
  renderMicrobiology(data.reports, data.results);
  renderImaging(data.reports);
  renderMedications(data.medications);
  renderAntibiotics(data.medications);
  generateHospitalCourse(data);
}

function showError(error) {
  var node = document.getElementById("error");
  node.hidden = false;
  node.textContent = (error && error.message) || String(error);
}
