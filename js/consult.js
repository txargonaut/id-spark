import { formatName, fallbackCopyText } from "./utils.js";
import { isAntibiotic, findMostRecentInpatientEncounter } from "./render.js";
import {
  buildConsultSections,
  formatAntibioticsSection,
  serializeConsultNote,
  serializeConsultNoteHtml,
  buildDocumentReference
} from "./consult-builder.js";

var CONSULT_STORAGE_KEY = "ID_SPARK_DRAFT_CONSULT";

function loadConsultPayload() {
  try {
    if (window.opener && window.opener.__idSpark && typeof window.opener.__idSpark.getConsultPayload === "function") {
      var livePayload = window.opener.__idSpark.getConsultPayload();
      if (livePayload && livePayload.patient) {
        return livePayload;
      }
    }
  } catch (e) { }

  try {
    var raw = sessionStorage.getItem(CONSULT_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { }

  return null;
}

function autoResizeTextarea(ta) {
  ta.style.height = "auto";
  ta.style.height = Math.max(76, ta.scrollHeight + 2) + "px";
}

function renderIdProblemListEditor(el, text) {
  var value = String(text || "");
  el.textContent = "";
  if (!value) return;

  var frag = document.createDocumentFragment();
  var lines = value.split(/\r?\n/);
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
  el.appendChild(frag);
}

function extractRichEditorText(el) {
  return String(el.innerText != null ? el.innerText : el.textContent || "")
    .replace(/\r\n/g, "\n")
    .replace(/\n$/, "");
}

function showStatus(message, kind) {
  var banner = document.getElementById("consult-status");
  banner.textContent = message;
  banner.className = "consult-status" + (kind ? " consult-status-" + kind : "");
  banner.hidden = false;
}

function clearStatus() {
  var banner = document.getElementById("consult-status");
  banner.textContent = "";
  banner.className = "consult-status";
  banner.hidden = true;
}

function renderConsultSections(container, sections, onEdited) {
  container.textContent = "";
  var sectionRecords = [];

  sections.forEach(function (sec) {
    var card = document.createElement("section");
    card.className = "card consult-section";

    var headingEl = document.createElement("h2");
    headingEl.className = "consult-readonly-heading";
    headingEl.textContent = sec.title;
    card.appendChild(headingEl);

    var record = {
      id: sec.id,
      kind: sec.kind,
      title: sec.title,
      userEdited: false
    };

    if (sec.kind === "readonly") {
      var roBody = document.createElement("div");
      roBody.className = "consult-readonly";
      roBody.textContent = sec.text || "";
      card.appendChild(roBody);

      record.readonlyText = sec.text || "";
      container.appendChild(card);
      sectionRecords.push(record);
      return;
    }

    if (sec.kind === "consult-request") {
      var grid = document.createElement("div");
      grid.className = "consult-field-grid";

      var physWrap = document.createElement("div");
      physWrap.className = "consult-field";
      var physLabel = document.createElement("label");
      physLabel.className = "consult-field-label";
      physLabel.htmlFor = "field-requesting-physician";
      physLabel.textContent = "Requesting Physician";
      var physInput = document.createElement("input");
      physInput.type = "text";
      physInput.id = "field-requesting-physician";
      physInput.className = "consult-input";
      physInput.placeholder = "Enter requesting physician name...";
      physInput.value = sec.requestingPhysician || "";
      physInput.addEventListener("input", onEdited);
      physWrap.appendChild(physLabel);
      physWrap.appendChild(physInput);

      var reasonWrap = document.createElement("div");
      reasonWrap.className = "consult-field";
      var reasonLabel = document.createElement("label");
      reasonLabel.className = "consult-field-label";
      reasonLabel.htmlFor = "field-reason-for-consult";
      reasonLabel.textContent = "Reason for Consult";
      var reasonInput = document.createElement("input");
      reasonInput.type = "text";
      reasonInput.id = "field-reason-for-consult";
      reasonInput.className = "consult-input";
      reasonInput.placeholder = "Enter reason for infectious disease consult...";
      reasonInput.value = sec.reasonForConsult || "";
      reasonInput.addEventListener("input", onEdited);
      reasonWrap.appendChild(reasonLabel);
      reasonWrap.appendChild(reasonInput);

      grid.appendChild(physWrap);
      grid.appendChild(reasonWrap);
      card.appendChild(grid);

      record.requestingPhysicianInput = physInput;
      record.reasonForConsultInput = reasonInput;
    } else if (sec.kind === "table") {
      var tableWrap = document.createElement("div");
      tableWrap.className = "consult-table-wrap";
      var table = document.createElement("table");
      table.className = "labs-table consult-labs-table";
      var cols = Array.isArray(sec.columns) && sec.columns.length === 3
        ? sec.columns
        : ["Test", "Result", "Collected"];
      record.columns = cols;
      var thead = document.createElement("thead");
      var headRow = document.createElement("tr");
      cols.forEach(function (colLabel) {
        var th = document.createElement("th");
        th.textContent = colLabel;
        headRow.appendChild(th);
      });
      thead.appendChild(headRow);
      table.appendChild(thead);

      var tbody = document.createElement("tbody");
      var rowInputs = [];
      (sec.rows || []).forEach(function (r) {
        var tr = document.createElement("tr");

        var tdTest = document.createElement("td");
        var testInput = document.createElement("input");
        testInput.type = "text";
        testInput.className = "consult-table-input consult-table-test";
        testInput.value = r.test || "";
        testInput.setAttribute("aria-label", "Lab test name");
        testInput.addEventListener("input", onEdited);
        tdTest.appendChild(testInput);

        var tdRes = document.createElement("td");
        var resInput = document.createElement("input");
        resInput.type = "text";
        resInput.className = "consult-table-input consult-table-result";
        resInput.value = r.result || "";
        resInput.setAttribute("aria-label", (r.test || "Lab") + " result");
        resInput.addEventListener("input", onEdited);
        tdRes.appendChild(resInput);

        var tdCol = document.createElement("td");
        var colInput = document.createElement("input");
        colInput.type = "text";
        colInput.className = "consult-table-input consult-table-collected";
        colInput.value = r.collected || "";
        colInput.setAttribute("aria-label", (r.test || "Lab") + " collected date");
        colInput.addEventListener("input", onEdited);
        tdCol.appendChild(colInput);

        tr.appendChild(tdTest);
        tr.appendChild(tdRes);
        tr.appendChild(tdCol);
        tbody.appendChild(tr);
        rowInputs.push({ testInput: testInput, resInput: resInput, colInput: colInput });
      });

      table.appendChild(tbody);
      tableWrap.appendChild(table);
      card.appendChild(tableWrap);
      record.rowInputs = rowInputs;
    } else if (sec.id === "id-problem-list") {
      var richEl = document.createElement("div");
      richEl.className = "consult-textarea consult-richtext";
      richEl.contentEditable = "true";
      richEl.setAttribute("role", "textbox");
      richEl.setAttribute("aria-multiline", "true");
      richEl.setAttribute("aria-label", sec.title);
      if (sec.placeholder) richEl.setAttribute("data-placeholder", sec.placeholder);
      renderIdProblemListEditor(richEl, sec.text || "");
      richEl.addEventListener("input", function () {
        record.userEdited = true;
        if (!extractRichEditorText(richEl)) {
          richEl.textContent = "";
        }
        onEdited();
      });
      richEl.addEventListener("blur", function () {
        renderIdProblemListEditor(richEl, extractRichEditorText(richEl));
      });
      card.appendChild(richEl);
      record.richEditor = richEl;
    } else {
      var ta = document.createElement("textarea");
      ta.className = "consult-textarea";
      ta.value = sec.text || "";
      if (sec.placeholder) ta.placeholder = sec.placeholder;
      ta.setAttribute("aria-label", sec.title);
      ta.addEventListener("input", function () {
        record.userEdited = true;
        autoResizeTextarea(ta);
        onEdited();
      });
      card.appendChild(ta);
      record.textarea = ta;
    }

    container.appendChild(card);
    sectionRecords.push(record);
  });

  sectionRecords.forEach(function (rec) {
    if (rec.textarea) autoResizeTextarea(rec.textarea);
  });

  return sectionRecords;
}

function collectCurrentSections(sectionRecords) {
  return sectionRecords.map(function (rec) {
    if (rec.kind === "readonly") {
      return {
        id: rec.id,
        kind: rec.kind,
        title: rec.title,
        text: rec.readonlyText
      };
    }
    if (rec.kind === "consult-request") {
      return {
        id: rec.id,
        kind: rec.kind,
        title: rec.title,
        requestingPhysician: rec.requestingPhysicianInput.value,
        reasonForConsult: rec.reasonForConsultInput.value
      };
    }
    if (rec.kind === "table") {
      return {
        id: rec.id,
        kind: rec.kind,
        title: rec.title,
        columns: rec.columns,
        rows: rec.rowInputs.map(function (ri) {
          return {
            test: ri.testInput.value,
            result: ri.resInput.value,
            collected: ri.colInput.value
          };
        })
      };
    }
    if (rec.richEditor) {
      return {
        id: rec.id,
        kind: rec.kind,
        title: rec.title,
        text: extractRichEditorText(rec.richEditor)
      };
    }
    return {
      id: rec.id,
      kind: rec.kind,
      title: rec.title,
      text: rec.textarea.value
    };
  });
}

(function init() {
  var payload = loadConsultPayload();
  if (!payload || !payload.patient) {
    document.getElementById("consult-empty").hidden = false;
    return;
  }

  var authorEl = document.getElementById("consult-author");
  if (payload.provider) {
    authorEl.textContent = "Author: " + formatName(payload.provider) + ", MD";
    authorEl.hidden = false;
  }

  var saveBtn = document.getElementById("consult-save");
  var copyBtn = document.getElementById("consult-copy");
  var cancelBtn = document.getElementById("consult-cancel");
  var dialog = document.getElementById("consult-result-dialog");
  var dialogTitle = document.getElementById("consult-dialog-title");
  var dialogMessage = document.getElementById("consult-dialog-message");
  var dialogId = document.getElementById("consult-dialog-id");
  var dialogCloseBtn = document.getElementById("consult-dialog-close");
  var isSaving = false;
  var lastSaveSucceeded = false;

  function openResultDialog(opts) {
    lastSaveSucceeded = Boolean(opts.success);
    dialog.className = "consult-dialog " + (opts.success ? "consult-dialog-success" : "consult-dialog-error");
    dialogTitle.textContent = opts.title;
    dialogMessage.textContent = opts.message;
    if (opts.resourceId) {
      dialogId.textContent = "Created FHIR Resource ID: " + opts.resourceId;
      dialogId.hidden = false;
    } else {
      dialogId.textContent = "";
      dialogId.hidden = true;
    }
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      showStatus(opts.title + ": " + opts.message + (opts.resourceId ? " (" + opts.resourceId + ")" : ""), opts.success ? "success" : "error");
    }
  }

  function handleDialogClose() {
    if (dialog.open) dialog.close();
    if (lastSaveSucceeded) {
      window.close();
      if (!window.closed) {
        location.href = "./";
      }
    } else {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save Draft Note to EHR";
    }
  }

  dialogCloseBtn.addEventListener("click", handleDialogClose);
  dialog.addEventListener("cancel", function (event) {
    event.preventDefault();
    handleDialogClose();
  });

  function onEdited() {
    if (!isSaving && !lastSaveSucceeded && saveBtn.disabled) {
      saveBtn.disabled = false;
      saveBtn.textContent = "Save Draft Note to EHR";
    }
  }

  var initialSections = buildConsultSections(payload);
  var sectionsEl = document.getElementById("consult-sections");
  var sectionRecords = renderConsultSections(sectionsEl, initialSections, onEdited);

  document.getElementById("consult-editor").hidden = false;
  document.getElementById("consult-actions").hidden = false;

  // Resize textareas again once visible in layout.
  requestAnimationFrame(function () {
    sectionRecords.forEach(function (rec) {
      if (rec.textarea) autoResizeTextarea(rec.textarea);
    });
  });

  // Resolve antibiotics asynchronously if they were still loading on the dashboard.
  var abxSection = initialSections.filter(function (s) { return s.id === "antibiotics"; })[0];
  var abxRecord = sectionRecords.filter(function (r) { return r.id === "antibiotics"; })[0];
  if (abxSection && abxSection.pendingAntibiotics && abxRecord && abxRecord.textarea) {
    var meds = payload.medications || [];
    Promise.all(meds.map(isAntibiotic))
      .then(function (flags) {
        if (abxRecord.userEdited) return;
        var abx = meds.filter(function (_, idx) { return flags[idx]; });
        abxRecord.textarea.value = formatAntibioticsSection(abx);
        autoResizeTextarea(abxRecord.textarea);
      })
      .catch(function () {
        if (!abxRecord.userEdited) {
          abxRecord.textarea.value = "Unable to classify antibiotics automatically.";
          autoResizeTextarea(abxRecord.textarea);
        }
      });
  }

  var clientPromise = (typeof FHIR !== "undefined" && FHIR.oauth2 && FHIR.oauth2.ready)
    ? FHIR.oauth2.ready().catch(function () { return null; })
    : Promise.resolve(null);

  async function resolveFhirClient() {
    var client = await clientPromise;
    if (client) return client;
    try {
      if (window.opener && window.opener.__idSpark && typeof window.opener.__idSpark.getClient === "function") {
        return window.opener.__idSpark.getClient();
      }
    } catch (e) { }
    return null;
  }

  copyBtn.addEventListener("click", function () {
    var sections = collectCurrentSections(sectionRecords);
    var text = serializeConsultNote(sections);
    var html = serializeConsultNoteHtml(sections);

    function markCopied() {
      copyBtn.textContent = "Copied!";
      clearTimeout(copyBtn._copyTimer);
      copyBtn._copyTimer = setTimeout(function () {
        copyBtn.textContent = "Copy Final Output";
      }, 1500);
    }

    function copyPlainFallback() {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(markCopied).catch(function () {
          fallbackCopyText(text, markCopied);
        });
      } else {
        fallbackCopyText(text, markCopied);
      }
    }

    if (navigator.clipboard && typeof navigator.clipboard.write === "function" && typeof ClipboardItem !== "undefined") {
      try {
        var item = new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([text], { type: "text/plain" })
        });
        navigator.clipboard.write([item]).then(markCopied).catch(copyPlainFallback);
        return;
      } catch (e) { }
    }

    copyPlainFallback();
  });

  cancelBtn.addEventListener("click", function () {
    window.close();
    if (!window.closed) {
      location.href = "./";
    }
  });

  saveBtn.addEventListener("click", async function () {
    if (isSaving) return;
    isSaving = true;
    saveBtn.disabled = true;
    saveBtn.textContent = "Saving…";
    clearStatus();

    try {
      var client = await resolveFhirClient();
      if (!client) {
        throw new Error("SMART FHIR session is unavailable. Please return to the dashboard and sign in again.");
      }

      var provider = payload.provider || null;
      if (!provider && client.user && client.user.fhirUser) {
        provider = await client.user.read().catch(function () { return null; });
        if (provider) {
          payload.provider = provider;
          authorEl.textContent = "Author: " + formatName(provider) + ", MD";
          authorEl.hidden = false;
        }
      }

      var noteText = serializeConsultNote(collectCurrentSections(sectionRecords));
      var docRef = buildDocumentReference({
        noteText: noteText,
        patient: payload.patient,
        provider: provider,
        fhirUser: client.user && client.user.fhirUser,
        serverUrl: client.state && client.state.serverUrl,
        encounter: findMostRecentInpatientEncounter(payload.encounters)
      });

      var created = await client.create(docRef);
      var resourceId = created && created.id ? "DocumentReference/" + created.id : "(ID not returned by server)";
      saveBtn.textContent = "Saved to EHR";
      saveBtn.disabled = true;
      openResultDialog({
        success: true,
        title: "Draft Consult Saved",
        message: "Your draft infectious disease consult note was saved to the EHR.",
        resourceId: resourceId
      });
    } catch (error) {
      var msg = (error && error.message) || String(error);
      var status = error && (error.status || error.statusCode);
      if (status === 401 || status === 403 || /scope|unauthorized|forbidden/i.test(msg)) {
        msg += " Please sign out and sign back in to grant permission to save draft notes.";
      }
      saveBtn.textContent = "Save Draft Note to EHR";
      openResultDialog({
        success: false,
        title: "Failed to Save Draft Consult",
        message: msg
      });
    } finally {
      isSaving = false;
    }
  });
})();
