// Store Manager 1.1.9 — Item 6 (Gemini assistant): redaction (D4).
// Two levels, structural first:
//   1. Structural: context is built from an allowlist of field NAMES
//      only (see the *Context builders below). customerName /
//      customerPhone / address / notes are never included at all —
//      they are excluded, not redacted. There is NO name/address
//      redaction algorithm (accepted residual risk R8 in the draft):
//      a name/address the user types himself into a free question
//      can reach the model.
//   2. Text: unanchored phone patterns (verified 11/11 in Node —
//      draft §7.3e) applied to free questions and to the whole prompt
//      a second time in main before the fetch (defence in depth).
//      Mobile first, then landline: the landline pattern alone would
//      also match a bare mobile number and cut it.
// UMD: required by main.js (Node) and loaded as a classic script in
// the renderer (window.AiRedact).
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.AiRedact = api;
  if (typeof root !== 'undefined' && root !== null && typeof window === 'undefined') root.AiRedact = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PHONE_PLACEHOLDER = '[تليفون]';

  // Egyptian mobile, any position, any separators. The bare form must
  // start with literal `01`; `+20`/`0020` only with an explicit code
  // (a bare `20` is rejected — e.g. `201001234567` is NOT redacted).
  var MOBILE_RE = /(?<![\d+])(?:(?:\+20|0020)[\s\-]*0?1[0125]|01[0125])(?:[\s\-]*\d){8}(?!\d)/g;
  // Landline, best-effort: 0 + area code (1-2 digits) + 7-8 digits
  // = 9-11 digits total, optional separators.
  var LANDLINE_RE = /(?<![\d+])0\d{1,2}[\s\-]*(?:\d[\s\-]*){7,8}(?!\d)/g;

  // Eastern Arabic numerals (٠١٢٣٤٥٦٧٨٩) -> Latin, before matching.
  function normalizeArabicNumerals(s) {
    return String(s == null ? '' : s).replace(/[٠-٩]/g, function (ch) {
      return String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch));
    });
  }

  // Redact phone numbers in free text. Returns the redacted string.
  function redactText(s) {
    var out = normalizeArabicNumerals(s);
    out = out.replace(MOBILE_RE, PHONE_PLACEHOLDER);
    out = out.replace(LANDLINE_RE, PHONE_PLACEHOLDER);
    return out;
  }

  // Same as redactText, but also reports how many replacements were
  // made (for the ai.redaction.applied diagnostics event — counts
  // only, never the values).
  function redactTextDetailed(s) {
    var out = normalizeArabicNumerals(s);
    var count = 0;
    out = out.replace(MOBILE_RE, function () { count++; return PHONE_PLACEHOLDER; });
    out = out.replace(LANDLINE_RE, function () { count++; return PHONE_PLACEHOLDER; });
    return { text: out, count: count };
  }

  // ---- Structural context (allowlisted fields only) ----
  // Order: status, item count, total, date. NEVER name/phone/address/
  // notes — those fields are not even read here.
  function orderContext(order) {
    var o = order || {};
    var items = Array.isArray(o.items) ? o.items : (Array.isArray(o.cart) ? o.cart : []);
    return {
      status: o.status || 'new',
      itemCount: items.length,
      total: (o.amountDue != null ? o.amountDue : (o.total || 0)),
      date: o.createdAt || o.date || o.shipDate || '',
    };
  }

  // Product: name, stock, price.
  function productContext(product) {
    var p = product || {};
    return {
      name: p.name || '',
      stock: (p.stock != null ? p.stock : 0),
      price: (p.price != null ? p.price : 0),
    };
  }

  // Customer: aggregate stats only — no name, no phone, no address.
  function customerContext(stats) {
    var s = stats || {};
    return {
      orderCount: (s.orderCount != null ? s.orderCount : 0),
      totalDebts: (s.totalDebts != null ? s.totalDebts : 0),
    };
  }

  // Debt: amount + state only.
  function debtContext(debt) {
    var d = debt || {};
    return {
      amount: (d.remaining != null ? d.remaining : (d.amount || 0)),
      state: d.state || d.status || '',
    };
  }

  // Build the (already structural) context payload for one selected
  // row. `kind` is 'order' | 'product' | 'customer' | 'debt'.
  // Unknown kinds yield an empty context — never the raw row.
  function buildContext(kind, row, stats) {
    if (kind === 'order') return { kind: 'order', data: orderContext(row) };
    if (kind === 'product') return { kind: 'product', data: productContext(row) };
    if (kind === 'customer') return { kind: 'customer', data: customerContext(stats || row) };
    if (kind === 'debt') return { kind: 'debt', data: debtContext(row) };
    return { kind: 'none', data: {} };
  }

  // Second pass in main: re-redact a fully built prompt before the
  // fetch, so a bug in the renderer redaction is not a direct leak.
  function redactPrompt(prompt) {
    return redactText(prompt);
  }

  return {
    PHONE_PLACEHOLDER: PHONE_PLACEHOLDER,
    normalizeArabicNumerals: normalizeArabicNumerals,
    redactText: redactText,
    redactTextDetailed: redactTextDetailed,
    redactPrompt: redactPrompt,
    orderContext: orderContext,
    productContext: productContext,
    customerContext: customerContext,
    debtContext: debtContext,
    buildContext: buildContext,
  };
});
