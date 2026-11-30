// 1.1.9 item 1: the shared fireKey helper loads the registry
// itself and refuses letter events without e.code, so a new test
// that forgets `code` fails loudly instead of no-op-ing silently.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { fireKey, SHORTCUTS, classify } = require('./key-helpers');

function fakeWorld() {
  const seen = [];
  return { seen, fireDoc(type, ev) { seen.push({ type, ev }); } };
}

test('key-helpers loads the SHORTCUTS registry from js/shortcuts.js', () => {
  assert.ok(Array.isArray(SHORTCUTS) && SHORTCUTS.length >= 17, 'registry loaded, got ' + SHORTCUTS.length);
  assert.ok(SHORTCUTS.some((s) => s.match && s.match.code === 'KeyK' && s.match.ctrl), 'Ctrl+K row present');
  assert.ok(SHORTCUTS.some((s) => s.action === 'arm'), 'G arm row present');
});

test('fireKey dispatches a letter event that carries e.code', () => {
  const w = fakeWorld();
  fireKey(w, { code: 'KeyK', key: 'ن', ctrlKey: true });
  assert.equal(w.seen.length, 1, 'dispatched');
  assert.equal(w.seen[0].type, 'keydown');
});

test('fireKey throws on a letter event without e.code', () => {
  const w = fakeWorld();
  assert.throws(() => fireKey(w, { key: 'k', ctrlKey: true }), /without e\.code/);
  assert.throws(() => fireKey(w, { key: 'g' }), /without e\.code/);
  assert.equal(w.seen.length, 0, 'nothing was dispatched');
});

test('fireKey throws on an event that matches no row at all', () => {
  const w = fakeWorld();
  assert.throws(() => fireKey(w, { code: 'KeyX', key: 'x' }), /matches no SHORTCUTS row/);
  assert.equal(w.seen.length, 0);
});

test('fireKey lets Esc/Enter/؟ through without e.code (exempt rows)', () => {
  const w = fakeWorld();
  fireKey(w, { key: 'Escape' });
  fireKey(w, { key: 'Enter' });
  fireKey(w, { key: '؟' });
  fireKey(w, { key: '?' });
  assert.equal(w.seen.length, 4, 'exempt rows dispatch without a code');
});

test('fireKey with {fallback:true} dispatches code-less events (D8 tests)', () => {
  const w = fakeWorld();
  fireKey(w, { key: 'k', ctrlKey: true }, { fallback: true });
  fireKey(w, { key: 'ن', ctrlKey: true }, { fallback: true });
  assert.equal(w.seen.length, 2, 'fallback events are delivered as-is');
});

test('fireKey needs a world with fireDoc', () => {
  assert.throws(() => fireKey(null, { key: 'Escape' }), /fireDoc/);
  assert.throws(() => fireKey({}, { key: 'Escape' }), /fireDoc/);
});

test('classify: Arabic Ctrl+K matches by code, not by key', () => {
  assert.equal(classify({ code: 'KeyK', key: 'ن', ctrlKey: true }), 'letter');
  assert.equal(classify({ code: 'KeyK', key: 'K', ctrlKey: true }), 'letter');
  assert.equal(classify({ key: 'Escape' }), 'exempt');
  assert.equal(classify({ code: 'KeyX', key: 'x' }), 'unknown');
});
