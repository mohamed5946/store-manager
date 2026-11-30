// Shared helper for tests that assert on migrated inline handlers
// (1.1.9 §7.0 CSP prerequisite). index.html no longer carries
// on* attributes: each static element carries data-eh-<event>="N"
// and js/csp-handlers.js binds N to the ORIGINAL inline expression
// verbatim with addEventListener. These helpers resolve the chain
// element -> data-eh id -> bound expression, so tests keep asserting
// the real wiring instead of a string that no longer exists.
// NOT a test file (no .test.js suffix — node --test skips it).
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const HANDLER_EVENTS = ['click', 'change', 'input', 'keydown', 'mouseover', 'mouseout', 'mouseenter', 'mouseleave'];

function loadCspBindings(root) {
  // CRLF-tolerant: actions/checkout on the Windows runner converts LF
  // to CRLF, and the bind() regex below anchors on $ — a trailing \r
  // would make every line miss and the map come back empty.
  // (\r\n? covers the lone-\r edge too.)
  const src = fs.readFileSync(path.join(root, 'js', 'csp-handlers.js'), 'utf8').replace(/\r\n?/g, '\n');
  const map = new Map(); // `${event}:${n}` -> expr
  for (const line of src.split('\n')) {
    const m = line.match(/^  bind\((\d+), '(\w+)', function\(event\)\{ (.*) \}\);$/);
    if (m) map.set(m[2] + ':' + m[1], m[3]);
  }
  return map;
}

// The bound expression for the element with the given id (or null).
function handlerExprForElement(html, bindings, id, event) {
  const tagRe = new RegExp('<[^>]*\\bid="' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*>', 's');
  const tag = html.match(tagRe);
  if (!tag) return null;
  const attr = tag[0].match(new RegExp('data-eh-' + event + '="(\\d+)"'));
  if (!attr) return null;
  return bindings.get(event + ':' + attr[1]) || null;
}

// True when some binding carries exactly this expression.
function hasBinding(bindings, expr, event) {
  for (const [key, value] of bindings) {
    if (value === expr && (!event || key.startsWith(event + ':'))) return true;
  }
  return false;
}

// The <button ...> tag (within sectionHtml) whose data-eh-click
// binding is exactly expr, or null.
function buttonWithHandler(sectionHtml, bindings, expr, event) {
  const ev = event || 'click';
  const re = new RegExp('<button[^>]*data-eh-' + ev + '="(\\d+)"[^>]*>', 'g');
  let m;
  while ((m = re.exec(sectionHtml)) !== null) {
    if (bindings.get(ev + ':' + m[1]) === expr) return m[0];
  }
  return null;
}

// True when html has no inline event-handler attributes at all.
function hasNoInlineHandlers(html) {
  return !/\son(click|change|input|keydown|keyup|mouseover|mouseout|mouseenter|mouseleave|load|submit|focus|blur)\s*=/.test(html);
}

module.exports = {
  HANDLER_EVENTS,
  loadCspBindings,
  handlerExprForElement,
  hasBinding,
  buttonWithHandler,
  hasNoInlineHandlers,
};
