import { base64url, formatName } from "./utils.js";

// SMART Health Link: encrypt the IPS, host it on the public SHL demo API,
// then put that short manifest URL in the link. Spec:
// https://hl7.org/fhir/uv/smart-health-cards-and-links/links-specification.html
export async function createHealthLink(data) {
  var status = document.getElementById("share-status");
  status.textContent = "Encrypting the summary…";
  var jose = await import("https://cdn.jsdelivr.net/npm/jose@4.15.5/+esm");
  var bundle = ipsBundle(data);
  var keyBytes = crypto.getRandomValues(new Uint8Array(32));
  var key = base64url(keyBytes);
  var token = await new jose.CompactEncrypt(new TextEncoder().encode(JSON.stringify(bundle)))
    .setProtectedHeader({ alg: "dir", enc: "A256GCM", cty: "application/fhir+json" })
    .encrypt(keyBytes);

  status.textContent = "Hosting the encrypted file…";
  var created = await fetch("https://api.vaxx.link/api/shl", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  });
  if (!created.ok) throw new Error("Could not create a health link (" + created.status + ").");
  var shl = await created.json();
  var uploaded = await fetch("https://api.vaxx.link/api/shl/" + encodeURIComponent(shl.id) + "/file", {
    method: "POST",
    headers: {
      "content-type": "application/fhir+json",
      authorization: "Bearer " + shl.managementToken
    },
    body: token
  });
  if (!uploaded.ok) throw new Error("Could not host the encrypted summary (" + uploaded.status + ").");

  var payload = {
    url: "https://api.vaxx.link/api/shl/" + shl.id,
    key: key,
    label: "International Patient Summary"
  };
  var shlink = "shlink:/" + base64url(JSON.stringify(payload));
  var viewer = "https://viewer.tcpdev.org/shlink.html#" + shlink;

  var box = document.getElementById("share-link");
  box.hidden = false;
  box.value = viewer;
  await drawQr(viewer);
  status.textContent = "Scan this code, or copy the link.";
}

function drawQr(text) {
  var holder = document.getElementById("qr");
  holder.style.display = "block";
  holder.textContent = "";
  new QRCode(holder, {
    text: text,
    width: 240,
    height: 240,
    correctLevel: QRCode.CorrectLevel.L
  });
}

export function ipsBundle(data) {
  var patient = data.patient;
  var entries = [entry(patient)];
  var problems = data.problems.map(entry);
  var allergies = data.allergies.map(entry);
  var medications = data.medications.map(entry);
  var immunizations = data.immunizations.map(entry);
  var results = data.results.map(entry);
  entries = entries.concat(problems, allergies, medications, immunizations, results);

  var composition = {
    resourceType: "Composition",
    status: "final",
    type: loinc("60591-5", "Patient summary Document"),
    subject: { reference: "urn:uuid:" + patient.id },
    date: new Date().toISOString(),
    title: "International Patient Summary",
    author: [{ display: data.provider ? formatName(data.provider) : "SMART Provider App" }],
    section: [
      section("Problems", "11450-4", problems),
      section("Allergies and intolerances", "48765-2", allergies),
      section("Medications", "10160-0", medications),
      section("Immunizations", "11369-6", immunizations),
      section("Results", "30954-2", results)
    ]
  };
  entries.unshift(entry(composition));

  return {
    resourceType: "Bundle",
    type: "document",
    timestamp: new Date().toISOString(),
    entry: entries
  };
}

function entry(resource) {
  if (!resource.id) resource.id = crypto.randomUUID();
  return { fullUrl: "urn:uuid:" + resource.id, resource: resource };
}

function section(title, code, entries) {
  var sec = { title: title, code: loinc(code, title) };
  if (entries.length) {
    sec.entry = entries.map(function (item) { return { reference: item.fullUrl }; });
  } else {
    sec.emptyReason = { text: "No information available" };
  }
  return sec;
}

function loinc(code, display) {
  return { coding: [{ system: "http://loinc.org", code: code, display: display }] };
}
