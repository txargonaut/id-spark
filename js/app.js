import { GEMINI_PROXY_URL } from "./config.js";
import { formatName, fallbackCopyText } from "./utils.js";
import {
  renderDemographics,
  renderAllergies,
  renderProblemList,
  renderClinicalNotes,
  renderFeverCurve,
  renderWbcCurve,
  renderLatestLabs,
  renderMicrobiology,
  renderImaging,
  renderPathology,
  renderMedications,
  renderAntibiotics
} from "./render.js";
import { generateHospitalCourse, generateIdProblemList } from "./gemini.js";

var params = new URLSearchParams(location.search);
var cameBackFromAuth = params.has("code") || params.has("error") || params.has("state");
var summary = null;
var fhirClient = null;
var CONSULT_STORAGE_KEY = "ID_SPARK_DRAFT_CONSULT";

window.__idSpark = {
  getClient: function () { return fhirClient; },
  getConsultPayload: function () { return summary ? buildConsultSnapshot() : null; }
};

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

function wireCopyButton(buttonId, bodyId) {
  document.getElementById(buttonId).addEventListener("click", function () {
    var btn = this;
    var bodyEl = document.getElementById(bodyId);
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
}

document.getElementById("course-refresh").addEventListener("click", function () {
  if (summary) generateHospitalCourse(summary);
});

document.getElementById("id-problems-refresh").addEventListener("click", function () {
  if (summary) generateIdProblemList(summary);
});

wireCopyButton("course-copy", "course-body");
wireCopyButton("id-problems-copy", "id-problems-body");

function getGeneratedText(bodyId) {
  var el = document.getElementById(bodyId);
  if (!el || el.classList.contains("muted") || el.classList.contains("error")) return "";
  return (el.textContent || "").trim();
}

function buildConsultSnapshot() {
  return {
    patient: summary.patient,
    provider: summary.provider,
    problems: summary.problems,
    allergies: summary.allergies,
    medications: summary.medications,
    results: summary.results,
    documents: summary.documents,
    reports: summary.reports,
    encounters: summary.encounters,
    antibiotics: Array.isArray(summary.antibiotics) ? summary.antibiotics : null,
    hospitalCourse: getGeneratedText("course-body"),
    idProblemList: getGeneratedText("id-problems-body")
  };
}

document.getElementById("generate-consult").addEventListener("click", function () {
  if (!summary) return;
  try {
    sessionStorage.setItem(CONSULT_STORAGE_KEY, JSON.stringify(buildConsultSnapshot()));
  } catch (e) { }

  var popup = window.open("./consult.html", "id-spark-draft-consult", "width=980,height=900,scrollbars=yes,resizable=yes");
  if (!popup) {
    showError("Popup blocked by the browser. Please allow pop-ups for this site and try again.");
    return;
  }
  popup.focus();
});

// Load patient, provider, clinical observations, reports, notes, and conditions.
function loadSummary(client) {
  fhirClient = client;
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
      results: rows[5],
      documents: rows[6],
      reports: rows[7],
      encounters: rows[8]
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
    providerNode.textContent = "Signed in as " + formatName(data.provider) + ", MD";
    providerNode.hidden = false;
  }

  renderDemographics(data.patient, data.results);
  renderAllergies(data.allergies);
  renderProblemList(data.problems);
  renderClinicalNotes(data.documents, data.encounters);
  renderFeverCurve(data.results);
  renderWbcCurve(data.results);
  renderLatestLabs(data.results);
  renderImaging(data.reports);
  renderMicrobiology(data.reports, data.results);
  renderPathology(data.reports);
  renderMedications(data.medications);
  renderAntibiotics(data.medications, {
    encounters: data.encounters,
    observations: data.results,
    documents: data.documents,
    reports: data.reports
  }).then(function (abx) {
    if (summary === data) {
      summary.antibiotics = abx;
    }
  });
  generateHospitalCourse(data);
  generateIdProblemList(data);
}

function showError(error) {
  var node = document.getElementById("error");
  node.hidden = false;
  node.textContent = (error && error.message) || String(error);
}
