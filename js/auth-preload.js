(function () {
  var params = new URLSearchParams(location.search);
  var returningFromAuth = (params.has("code") || params.has("state")) && !params.has("error");
  var hasSmartSession = false;
  try {
    hasSmartSession = Boolean(sessionStorage.getItem("SMART_KEY"));
  } catch (e) { }
  if (returningFromAuth || hasSmartSession) {
    document.documentElement.classList.add("auth-loading");
  }
})();
