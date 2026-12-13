export function fallbackCopyText(text, onSuccess) {
  var ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try {
    if (document.execCommand("copy") && onSuccess) onSuccess();
  } finally {
    document.body.removeChild(ta);
  }
}

export function calendarDayKey(str) {
  if (!str) return "";
  var trimmed = String(str).trim();
  var dateOnly = /^(\d{4}-\d{2}-\d{2})$/.exec(trimmed);
  if (dateOnly) return dateOnly[1];
  var d = new Date(trimmed);
  if (!isNaN(d.getTime())) {
    var y = d.getFullYear();
    var mo = String(d.getMonth() + 1).padStart(2, "0");
    var da = String(d.getDate()).padStart(2, "0");
    return y + "-" + mo + "-" + da;
  }
  var fallback = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  return fallback ? fallback[1] : "";
}

export function formatLocalIsoDateTime(date) {
  var d = date instanceof Date ? date : new Date();
  var pad = function (n) { return String(n).padStart(2, "0"); };
  var offsetMin = -d.getTimezoneOffset();
  var sign = offsetMin >= 0 ? "+" : "-";
  var absMin = Math.abs(offsetMin);
  var offH = pad(Math.floor(absMin / 60));
  var offM = pad(absMin % 60);
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) +
    "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()) +
    sign + offH + ":" + offM;
}

export function addCalendarDays(dayKey, offset) {
  var parts = dayKey.split("-");
  var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]) + offset));
  return d.toISOString().slice(0, 10);
}

export function diffCalendarDays(startKey, endKey) {
  var a = startKey.split("-");
  var b = endKey.split("-");
  var t1 = Date.UTC(Number(a[0]), Number(a[1]) - 1, Number(a[2]));
  var t2 = Date.UTC(Number(b[0]), Number(b[1]) - 1, Number(b[2]));
  return Math.max(0, Math.round((t2 - t1) / 86400000));
}

export function formatTabDate(dayKey) {
  var parts = dayKey.split("-");
  if (parts.length !== 3) return dayKey;
  return Number(parts[1]) + "/" + Number(parts[2]) + "/" + parts[0];
}

export function hasCategory(resource, code) {
  return (resource.category || []).some(function (cat) {
    return (cat.coding || []).some(function (c) { return c.code === code; });
  });
}

export function primaryLoinc(obs) {
  var coding = (obs.code && obs.code.coding) || [];
  for (var i = 0; i < coding.length; i++) {
    if (coding[i].code) return coding[i].code;
  }
  return "";
}

export function hasLoinc(obs, code) {
  return ((obs.code && obs.code.coding) || []).some(function (c) { return c.code === code; });
}

export function latestByCode(observations, codes) {
  var matches = observations.filter(function (o) {
    return codes.some(function (c) { return hasLoinc(o, c); });
  }).sort(function (a, b) {
    return dateValue(obsTime(b)) - dateValue(obsTime(a));
  });
  return matches[0] || null;
}

export function obsTime(obs) {
  return obs.effectiveDateTime || obs.issued || "";
}

export function dateValue(str) {
  var t = str ? Date.parse(str) : NaN;
  return isNaN(t) ? 0 : t;
}

export function extractWeightKg(obs) {
  if (!obs || !obs.valueQuantity || obs.valueQuantity.value == null) return null;
  var val = Number(obs.valueQuantity.value);
  var unit = (obs.valueQuantity.unit || obs.valueQuantity.code || "").toLowerCase();
  if (unit.indexOf("lb") !== -1) return val * 0.45359237;
  if (unit === "g") return val / 1000;
  return val;
}

export function extractHeightMeters(obs) {
  if (!obs || !obs.valueQuantity || obs.valueQuantity.value == null) return null;
  var val = Number(obs.valueQuantity.value);
  var unit = (obs.valueQuantity.unit || obs.valueQuantity.code || "").toLowerCase();
  if (unit.indexOf("cm") !== -1) return val / 100;
  if (unit.indexOf("in") !== -1) return val * 0.0254;
  return val > 3 ? val / 100 : val;
}

export function computeBmi(weightKg, heightM) {
  if (weightKg == null || heightM == null || heightM <= 0) return null;
  return weightKg / (heightM * heightM);
}

export function formatSex(gender) {
  if (!gender) return "Not recorded";
  return gender.charAt(0).toUpperCase() + gender.slice(1);
}

export function formatObsValue(obs) {
  if (!obs) return "—";
  if (obs.valueQuantity && obs.valueQuantity.value != null) {
    return obs.valueQuantity.value + (obs.valueQuantity.unit ? " " + obs.valueQuantity.unit : "");
  }
  if (obs.valueString) return obs.valueString;
  if (obs.valueCodeableConcept) return codeText(obs.valueCodeableConcept) || "Recorded";
  if (Array.isArray(obs.component) && obs.component.length) {
    var sysComp = obs.component.filter(function (c) { return hasLoinc(c, "8480-6"); })[0];
    var diaComp = obs.component.filter(function (c) { return hasLoinc(c, "8462-4"); })[0];
    if (sysComp && diaComp &&
        sysComp.valueQuantity && sysComp.valueQuantity.value != null &&
        diaComp.valueQuantity && diaComp.valueQuantity.value != null) {
      var bpUnit = sysComp.valueQuantity.unit || diaComp.valueQuantity.unit || "mmHg";
      return sysComp.valueQuantity.value + "/" + diaComp.valueQuantity.value + (bpUnit ? " " + bpUnit : "");
    }
    var parts = obs.component.map(function (c) {
      var label = codeText(c.code);
      var val = formatObsValue(c);
      return label ? (label + ": " + val) : val;
    }).filter(Boolean);
    if (parts.length) return parts.join(", ");
  }
  return "—";
}

export function shortLabName(name) {
  return name
    .replace(/\s*\[[^\]]+\]/g, "")
    .replace(/\s+in\s+(Serum or Plasma|Blood).*$/i, "")
    .replace(/\s+by\s+Automated count/i, "")
    .replace(/\s+by\s+Westergren method/i, "")
    .trim();
}

export function formatDateTime(str) {
  if (!str) return "";
  var d = new Date(str);
  if (isNaN(d.getTime())) return str;
  return d.toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatShortDate(str) {
  if (!str) return "";
  var d = new Date(str);
  if (isNaN(d.getTime())) return str;
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatTime(str) {
  if (!str) return "";
  var trimmed = String(str).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return "";
  var d = new Date(trimmed);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function formatNumericDateTime(str) {
  if (!str) return "";
  var trimmed = String(str).trim();
  var dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    return Number(dateOnly[2]) + "/" + Number(dateOnly[3]) + "/" + dateOnly[1];
  }
  var d = new Date(trimmed);
  if (isNaN(d.getTime())) return "";
  var mm = d.getMonth() + 1;
  var dd = d.getDate();
  var yyyy = d.getFullYear();
  var time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return mm + "/" + dd + "/" + yyyy + " " + time;
}

export function formatAxisDate(val) {
  if (val === null || val === undefined || val === "") return "";
  var d = val instanceof Date ? val : new Date(val);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function encodeBase64Utf8(str) {
  var bytes = new TextEncoder().encode(String(str || ""));
  var bin = "";
  var chunkSize = 0x8000;
  for (var i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

export function decodeBase64Utf8(b64) {
  try {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  } catch (e) {
    return "";
  }
}

export function codeText(codeable) {
  if (!codeable) return "";
  if (codeable.text) return codeable.text;
  var coding = (codeable.coding || [])[0];
  return (coding && (coding.display || coding.code)) || "";
}

export function formatName(person) {
  var names = Array.isArray(person.name) ? person.name : [];
  var name = names.filter(function (item) { return item.use === "official"; })[0] || names[0];
  if (!name) return "Name not recorded";
  if (name.text) return name.text;
  var given = Array.isArray(name.given) ? name.given.join(" ") : "";
  return (given + " " + (name.family || "")).trim() || "Name not recorded";
}

export function computeAgeYears(birthDate) {
  if (!birthDate) return null;
  var parts = birthDate.split("-");
  var year = Number(parts[0]);
  var month = Number(parts[1] || 1) - 1;
  var day = Number(parts[2] || 1);
  var today = new Date();
  var age = today.getFullYear() - year;
  if (today.getMonth() < month || (today.getMonth() === month && today.getDate() < day)) age -= 1;
  return age;
}
