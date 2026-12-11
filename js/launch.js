(function () {
  // Provider standalone against the SMART Health IT R4 sandbox.
  // The sandbox reads the "/sim/..." segment and shows a provider login
  // because the launch type is provider-standalone (the 2 below).
  // A different iss on the query string wins, so the SMART Launcher can
  // still start this same page.
  var launchOptions = [
    2, "", "5089878", "AUTO",
    0, 0, 0,
    "", "", "", "", "", "", "",
    0, 1, ""
  ];

  var sandboxIss = "https://launch.smarthealthit.org/v/r4/sim/"
    + btoa(JSON.stringify(launchOptions)).replace(/=+$/g, "").replace(/\+/g, "-").replace(/\//g, "_")
    + "/fhir";

  // authorize() redirects the browser. Code after it does not run
  // unless the sandbox cannot be reached.
  FHIR.oauth2.authorize({
    // Public client. The sandbox does not require a registered secret.
    clientId: "my_web_app",
    // launch/patient asks the sandbox to pick a patient during provider sign-in.
    scope: "launch/patient openid fhirUser user/Practitioner.read patient/Patient.read patient/AllergyIntolerance.read patient/Condition.read patient/MedicationRequest.read patient/Immunization.read patient/Observation.read patient/DocumentReference.read patient/DiagnosticReport.read patient/Encounter.read",
    // Must be this app's index.html. fhir-client turns the relative URL
    // into the full GitHub Pages URL before sending it.
    redirectUri: "index.html",
    iss: sandboxIss
  }).catch(function (error) {
    document.querySelector("h1").textContent = "Could not start sign-in";
    document.getElementById("error").textContent = error.message || String(error);
  });
})();
