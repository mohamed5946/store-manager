// 1.1.9 item 1: shared key-event helper for the shortcut tests.
// fireKey(w, event, opts?) dispatches a keydown through the
// world's fireDoc after classifying the event against the
// registry — a letter event without e.code fails loudly here
// instead of letting the handler no-op silently (the exact bug
// this item fixes). Rows without a code in their match
// (Esc/Enter/؟) are exempt from the code requirement.
// The single exception is the D8 fallback tests, which pass
// {fallback:true} explicitly and send code-less Latin keys.
// The helper loads the registry itself (a direct require of
// js/shortcuts.js — that module has no DOM access at the top
// level, so require works; it exposes the registry on
// globalThis.App.shortcuts, there is no module.exports).
'use strict';
const path = require('node:path');

require(path.join(__dirname, '..', 'js', 'shortcuts.js'));
const SHORTCUTS = globalThis.App && globalThis.App.shortcuts && globalThis.App.shortcuts.SHORTCUTS;
if (!Array.isArray(SHORTCUTS) || !SHORTCUTS.length) {
  throw new Error('key-helpers: the SHORTCUTS registry did not load from js/shortcuts.js');
}

// Classify an event against the registry. 'letter' = a row with a
// code/codes match (by event.code, or by the Latin fallback key);
// 'exempt' = Esc/Enter/؟ (no code in their match); 'unknown' = no
// row matches at all — also an error, never a silent pass-through.
function classify(event) {
  if (!event) return 'unknown';
  const keyLower = (typeof event.key === 'string') ? event.key.toLowerCase() : '';
  for (const s of SHORTCUTS) {
    const m = s.match || {};
    if (!m.code && !m.codes) {
      if (m.matchKeys && m.matchKeys.indexOf(event.key) !== -1) return 'exempt';
      if (m.key && event.key === m.key) return 'exempt';
    }
  }
  for (const s of SHORTCUTS) {
    const m = s.match || {};
    if (m.code && event.code && event.code === m.code) return 'letter';
    if (m.codes && event.code && m.codes[1] === event.code) return 'letter';
    if (m.code && keyLower && m.key && keyLower === m.key) return 'letter';
    if (m.codes && keyLower && m.key && keyLower === m.key) return 'letter';
  }
  return 'unknown';
}

function fireKey(w, event, opts) {
  if (!w || typeof w.fireDoc !== 'function') {
    throw new Error('fireKey(w, event): w must be a world with fireDoc (the value makeWorld() returns)');
  }
  const o = opts || {};
  if (o.fallback === true) {
    w.fireDoc('keydown', event);
    return;
  }
  const kind = classify(event);
  if (kind === 'unknown') {
    throw new Error('fireKey: event matches no SHORTCUTS row: ' + JSON.stringify(event));
  }
  if (kind === 'letter' && !event.code) {
    throw new Error('fireKey: letter event without e.code: ' + JSON.stringify(event) + ' — send code, or pass {fallback:true} for a D8 fallback test');
  }
  w.fireDoc('keydown', event);
}

module.exports = { fireKey, SHORTCUTS, classify };
