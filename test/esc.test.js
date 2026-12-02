// 1.1.8 item 14: one Esc path for every overlay (closeTopLayer) —
// one press closes exactly one layer, in the draft's order, and a
// confirm closed by Esc counts as a refusal, never a hang. Item 8:
// Enter closes the daily summary from its focused start button,
// but never from a focused task row.
// No Firebase, no DOM: the modules load in a stub-DOM vm world in
// the real browser load order, with a listener-capturing document
// so real key events can be dispatched.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const { fireKey } = require('./key-helpers');

const ROOT = path.join(__dirname, '..');
const MODULES = ['projection', 'today-tasks', 'sync', 'orders', 'products', 'money', 'sales', 'debts', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'shortcuts', 'updates', 'core'];

function makeWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const els = {};
  const modals = [];
  const docListeners = {};
  const makeEl = (tag) => {
    const listeners = {};
    const classes = new Set();
    return {
      id: '', tagName: (tag || 'div').toUpperCase(),
      classList: {
        add(c) { classes.add(c); }, remove(c) { classes.delete(c); },
        toggle(c, f) { if (f === undefined) { classes.has(c) ? classes.delete(c) : classes.add(c); } else if (f) classes.add(c); else classes.delete(c); },
        contains(c) { return classes.has(c); },
      },
      style: {}, textContent: '', innerHTML: '', value: '', checked: false,
      dataset: {}, _attrs: {},
      setAttribute(k, v) { this._attrs[k] = v; },
      getAttribute(k) { return (k in this._attrs) ? this._attrs[k] : null; },
      appendChild(child) { this._children.push(child); }, querySelector() { return null; }, querySelectorAll() { return []; },
      addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); },
      removeEventListener() {},
      getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
      offsetWidth: 0, clientWidth: 0, clientHeight: 0,
      remove() {}, click() {}, focus() { this._focused = true; document.activeElement = this; }, blur() { this._focused = false; if (document.activeElement === this) document.activeElement = null; },
      select() {}, closest() { return null; }, scrollIntoView() {},
      _listeners: listeners, _classes: classes, _children: [],
    };
  };
  const document = {
    activeElement: null,
    getElementById: (id) => {
      const el = els[id] || (els[id] = makeEl('div'));
      el.id = id;
      return el;
    },
    querySelector: (sel) => {
      if (typeof sel === 'string' && sel.indexOf('.mo') !== -1) {
        return modals.find((m) => !m.classList.contains('hidden')) || null;
      }
      return null;
    },
    querySelectorAll: (sel) => {
      if (typeof sel === 'string' && sel.indexOf('.mo') !== -1) {
        return modals.filter((m) => !m.classList.contains('hidden'));
      }
      return [];
    },
    addEventListener(type, fn) { (docListeners[type] || (docListeners[type] = [])).push(fn); },
    removeEventListener() {},
    createElement: (tag) => makeEl(tag),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl('body'),
  };
  const ctx = {
    // Timers are stubbed: core.js calls startSplash() at load, which
    // schedules a 2s timer — the boot must not run inside the test.
    console, setTimeout: () => 0, clearTimeout: () => {}, localStorage, document,
    requestAnimationFrame: () => 0,
    window: null, navigator: {}, location: { href: '' },
    SFX: { error() {}, notify() {}, success() {}, login() {}, lowStock() {}, purchase() {} },
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  vm.createContext(ctx);
  for (const m of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  return {
    ctx, els, modals,
    fireDoc(type, ev) { (docListeners[type] || []).forEach((fn) => fn(ev)); },
    // Register an open modal (a .mo element, not hidden) by id.
    openModal(id) {
      const el = els[id] || (els[id] = makeEl('div'));
      el.id = id;
      el.classList.add('mo');
      el.classList.remove('hidden');
      if (!modals.includes(el)) modals.push(el);
      return el;
    },
    closeTopLayer() { return vm.runInContext('App.core.closeTopLayer()', ctx); },
    pressEscape() {
      this.fireDoc('keydown', { key: 'Escape', preventDefault() {} });
    },
  };
}

test('closeTopLayer order: Spotlight first, then the modal underneath', () => {
  const w = makeWorld();
  const core = vm.runInContext('App.core', w.ctx);
  const modal = w.openModal('mSomeModal');
  core.openSpotlight();
  assert.equal(w.closeTopLayer(), true, 'something was closed');
  assert.equal(w.els.spotlight.classList.contains('hidden'), true, 'Spotlight closed first');
  assert.equal(modal.classList.contains('hidden'), false, 'the modal underneath stays open');
  assert.equal(w.closeTopLayer(), true);
  assert.equal(modal.classList.contains('hidden'), true, 'second press closes the modal');
  assert.equal(w.closeTopLayer(), false, 'nothing left to close');
});

test('Esc on mConfirm rejects the promise (no hang) and leaves the modal underneath open', async () => {
  const w = makeWorld();
  const diag = vm.runInContext('App.diagnostics', w.ctx);
  const modal = w.openModal('mSomeModal');
  const mConfirm = w.openModal('mConfirm');
  assert.ok(mConfirm === w.els.mConfirm, 'the confirm element is the registered modal');
  let resolved = 'pending';
  const p = diag.confirmAction('توافق على الاسترجاع رغم كده؟', { ok: 'أوافق' });
  p.then((v) => { resolved = v; });
  assert.equal(mConfirm.classList.contains('hidden'), false, 'the confirm opens');
  w.pressEscape();
  assert.equal(await p, false, 'Esc is a safe refusal, like the Cancel button');
  assert.equal(resolved, false);
  assert.equal(mConfirm.classList.contains('hidden'), true, 'the confirm hides');
  assert.equal(modal.classList.contains('hidden'), false, 'the modal underneath stays open');
});

test('Esc closes the delete confirm before the generic confirm (1.1.12 group 7, §4.3)', () => {
  const w = makeWorld();
  const mc = w.openModal('mConfirm');
  const md = w.openModal('mDeleteConfirm');
  assert.equal(w.closeTopLayer(), true, 'something was closed');
  assert.equal(md.classList.contains('hidden'), true, 'the delete confirm closes first (it paints above the generic confirm)');
  assert.equal(mc.classList.contains('hidden'), false, 'the generic confirm underneath stays open');
  assert.equal(w.closeTopLayer(), true);
  assert.equal(mc.classList.contains('hidden'), true, 'the second Esc closes the generic confirm');
});

test('confirmAction dismisses an open menu before unhiding (1.1.12 group 7, §4.4)', () => {
  const w = makeWorld();
  const diag = vm.runInContext('App.diagnostics', w.ctx);
  // Register the confirm in the stub-DOM modal list first (as the
  // existing Esc tests do) — querySelectorAll only sees openModal()s.
  const mc = w.openModal('mConfirm');
  w.ctx._layerOrder = [];
  vm.runInContext('window.Menus = { closeTopPopup: function(){ _layerOrder.push("dismiss"); _menuDismissed++; return false; } }', w.ctx);
  w.ctx._menuDismissed = 0;
  // Spy on the unhide so the test proves ORDER, not just that both happen.
  const origRemove = mc.classList.remove.bind(mc.classList);
  mc.classList.remove = (c) => { w.ctx._layerOrder.push('unhide:' + c); origRemove(c); };
  const p = diag.confirmAction('متأكد؟', { ok: 'نعم' });
  assert.equal(w.ctx._menuDismissed, 1, 'the menu dismiss runs once on open');
  assert.deepEqual(w.ctx._layerOrder, ['dismiss', 'unhide:hidden'], 'the dismiss runs before the modal is unhidden');
  assert.equal(w.els.mConfirm.classList.contains('hidden'), false, 'the confirm still opens');
  // The promise must still settle (Esc rejects it) — no hang.
  w.pressEscape();
  return p.then((v) => { assert.equal(v, false, 'Esc rejects the confirm'); });
});

test('one Esc never closes all modals: only the topmost goes', () => {
  const w = makeWorld();
  const first = w.openModal('mFirst');
  const second = w.openModal('mSecond');
  w.closeTopLayer();
  assert.equal(second.classList.contains('hidden'), true, 'the topmost modal closes');
  assert.equal(first.classList.contains('hidden'), false, 'the one underneath stays');
});

test('tour ends before the modal under it: the draft order is tour ← last open modal (J10)', () => {
  const w = makeWorld();
  const auth = vm.runInContext('App.auth', w.ctx);
  const modal = w.openModal('mSomeModal');
  vm.runInContext('tourActive = true', w.ctx);
  assert.equal(auth.isTourActive(), true);
  w.closeTopLayer();
  assert.equal(auth.isTourActive(), false, 'the first Esc ends the tour (tour is above the modal in the order)');
  assert.equal(modal.classList.contains('hidden'), false, 'the modal underneath stays open');
  w.closeTopLayer();
  assert.equal(modal.classList.contains('hidden'), true, 'the next Esc closes the modal');
});

test('one Esc does not end the tour while closing a layer', () => {
  const w = makeWorld();
  const core = vm.runInContext('App.core', w.ctx);
  const auth = vm.runInContext('App.auth', w.ctx);
  vm.runInContext('tourActive = true', w.ctx);
  core.openSpotlight();
  w.closeTopLayer();
  assert.equal(w.els.spotlight.classList.contains('hidden'), true, 'Spotlight closed');
  assert.equal(auth.isTourActive(), true, 'the tour is still active after that one press');
});

test('kbOverlay is the last layer: a modal above it goes first', () => {
  const w = makeWorld();
  const sc = vm.runInContext('App.shortcuts', w.ctx);
  const modal = w.openModal('mSomeModal');
  sc.openKbOverlay();
  assert.equal(sc.isKbOverlayOpen(), true);
  w.closeTopLayer();
  assert.equal(modal.classList.contains('hidden'), true, 'the modal goes first');
  assert.equal(sc.isKbOverlayOpen(), true, 'the overlay survives');
  w.closeTopLayer();
  assert.equal(sc.isKbOverlayOpen(), false, 'the next Esc closes the overlay');
});

test('quick-edit Esc cancels the edit only — it never reaches closeTopLayer', () => {
  const w = makeWorld();
  const core = vm.runInContext('App.core', w.ctx);
  const modal = w.openModal('mSomeModal');
  const saved = [];
  core.enableQuickEdit('pList', ['name', 'price', 'stock'], (id, field, val) => saved.push({ id, field, val }));
  const tbody = w.els.pList;
  const tr = { dataset: { id: 'p1' } };
  const td = w.ctx.document.createElement('td');
  td.textContent = '50';
  td.offsetWidth = 100;
  td.closest = (sel) => (sel === '[data-field]' || sel.indexOf('td') === 0 ? td : (sel === 'tr' ? tr : null));
  td.dataset = { field: 'price' };
  (tbody._listeners.dblclick || []).forEach((fn) => fn({ target: td }));
  assert.equal(td._children.length, 1, 'double-click turns the cell into an input');
  const inp = td._children[0];
  assert.equal(inp.value, '50', 'the input starts with the cell value');
  inp.value = '999';
  const ev = { key: 'Escape', _stopped: false, stopPropagation() { this._stopped = true; }, preventDefault() {} };
  (inp._listeners.keydown || []).forEach((fn) => fn(ev));
  assert.equal(ev._stopped, true, 'the edit swallows the Escape');
  assert.equal(inp.value, '50', 'the value is restored to the original');
  assert.equal(saved.length, 0, 'a cancelled edit saves nothing');
  // Real bubbling: the document handler only sees the event if the
  // edit did not stop it. It did — so the modal must survive.
  if (!ev._stopped) w.fireDoc('keydown', ev);
  assert.equal(modal.classList.contains('hidden'), false, 'the modal underneath stays open');
});

test('Enter closes the daily summary from its focused start button (item 8)', () => {
  const w = makeWorld();
  const summary = w.openModal('mDailySummary');
  const btn = w.ctx.document.getElementById('dailyStartBtn');
  fireKey(w, { key: 'Enter', target: btn, preventDefault() {} });
  assert.equal(summary.classList.contains('hidden'), true, 'Enter on the start button closes the summary');
});

test('Enter on a focused task row does NOT close the summary', () => {
  const w = makeWorld();
  const summary = w.openModal('mDailySummary');
  const row = w.ctx.document.createElement('button');
  row.closest = (sel) => (sel === '[data-task]' ? row : null);
  fireKey(w, { key: 'Enter', target: row, preventDefault() {} });
  assert.equal(summary.classList.contains('hidden'), false, 'the row keeps the focus: its own Enter fires the link');
});

// ---- 1.1.9 item 1 (D3): close-failure diagnostics, on failure
// only. logActivity returns null without a signed-in store
// identity, so these tests fake one and read the log back filtered
// by the 'shortcut-diagnostics' action.
function fakeIdentity(w) {
  w.ctx.window.StoreFB = { state: { connected: true, user: { email: 'owner@test' }, role: 'owner' } };
}
function shortcutLog(w) {
  const diag = vm.runInContext('App.diagnostics', w.ctx);
  return diag.getLog().filter((e) => e.action === 'shortcut-diagnostics');
}

test('Enter failure diagnostics: focus elsewhere logs the focus (D3)', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const summary = w.openModal('mDailySummary');
  const other = w.ctx.document.createElement('div');
  other.id = 'otherField';
  other.focus();
  assert.equal(w.ctx.document.activeElement, other, 'the harness tracks activeElement on focus()');
  fireKey(w, { key: 'Enter', target: other, preventDefault() {} });
  assert.equal(summary.classList.contains('hidden'), false, 'Enter with the focus elsewhere does not close the summary');
  const entries = shortcutLog(w);
  assert.equal(entries.length, 1, 'exactly one diagnostics line, got: ' + JSON.stringify(entries));
  assert.equal(entries[0].fields.shortcut, 'Enter');
  assert.equal(entries[0].fields.activeTag, 'DIV');
  assert.equal(entries[0].fields.activeId, 'otherField');
  assert.equal(entries[0].fields.result, 'not-closed');
});

test('Enter success logs nothing (diagnostics on failure only)', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const summary = w.openModal('mDailySummary');
  const btn = w.ctx.document.getElementById('dailyStartBtn');
  btn.focus();
  fireKey(w, { key: 'Enter', target: btn, preventDefault() {} });
  assert.equal(summary.classList.contains('hidden'), true, 'Enter on the start button closes the summary');
  assert.equal(shortcutLog(w).length, 0, 'a successful close writes no diagnostics line');
});

test('Enter on a task row logs one on-task line (1.1.10 item 8, G8)', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const summary = w.openModal('mDailySummary');
  const row = w.ctx.document.createElement('button');
  row.closest = (sel) => (sel === '[data-task]' ? row : null);
  row.focus();
  fireKey(w, { key: 'Enter', target: row, preventDefault() {} });
  assert.equal(summary.classList.contains('hidden'), false, 'the row keeps the summary open');
  const entries = shortcutLog(w);
  assert.equal(entries.length, 1, 'exactly one diagnostics line, got: ' + JSON.stringify(entries));
  assert.equal(entries[0].fields.shortcut, 'Enter');
  assert.equal(entries[0].fields.result, 'on-task');
  assert.ok(entries[0].detail.includes('صف مهمة'), 'the detail must not call it a failure, got: ' + entries[0].detail);
});

test('Esc failure diagnostics: a layer that stays open is logged (§10.3)', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const modal = w.openModal('mSomeModal');
  // The listener resolves closeTopLayer from the global at call
  // time, so stubbing it here simulates a close that does nothing.
  w.ctx.closeTopLayer = () => false;
  w.pressEscape();
  assert.equal(modal.classList.contains('hidden'), false, 'the stubbed close leaves the modal open');
  const entries = shortcutLog(w);
  assert.equal(entries.length, 1, 'exactly one diagnostics line, got: ' + JSON.stringify(entries));
  assert.equal(entries[0].fields.shortcut, 'Esc');
  assert.equal(entries[0].fields.result, 'not-closed');
});

test('Esc success logs nothing, and one Esc closes one layer only (J5)', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const core = vm.runInContext('App.core', w.ctx);
  const modal = w.openModal('mSomeModal');
  core.openSpotlight();
  w.pressEscape();
  assert.equal(w.els.spotlight.classList.contains('hidden'), true, 'the Spotlight goes first');
  assert.equal(modal.classList.contains('hidden'), false, 'the modal underneath stays open');
  assert.equal(shortcutLog(w).length, 0, 'closing one of two layers is a success (2→1), not a failure');
  w.pressEscape();
  assert.equal(modal.classList.contains('hidden'), true, 'the second Esc closes the modal');
  assert.equal(shortcutLog(w).length, 0, 'no diagnostics on the happy path');
});

test('idle Esc (nothing open) logs nothing', () => {
  const w = makeWorld();
  fakeIdentity(w);
  w.pressEscape();
  assert.equal(shortcutLog(w).length, 0, 'an idle Esc must not spam the log');
});

// ---- 1.1.10 item 8: blocked armed sequences are logged once, with
// their own reason; single letters never log; h1 works from anywhere.
function armG(w) {
  fireKey(w, { key: 'g', code: 'KeyG' });
}

test('armed G+O over an open modal logs one blocked-modal line, no navigation (J4)', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const navCalls = [];
  w.ctx.nav = (...a) => { navCalls.push(a); };
  armG(w);
  const modal = w.openModal('mSomeModal');
  fireKey(w, { key: 'o', code: 'KeyO' });
  assert.equal(modal.classList.contains('hidden'), false, 'the modal stays open');
  assert.deepEqual(navCalls, [], 'no navigation under a modal');
  const entries = shortcutLog(w);
  assert.equal(entries.length, 1, 'exactly one diagnostics line, got: ' + JSON.stringify(entries));
  assert.equal(entries[0].fields.shortcut, 'G+O');
  assert.equal(entries[0].fields.result, 'blocked-modal');
});

test('armed G+O while typing in an input logs one blocked-input line', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const navCalls = [];
  w.ctx.nav = (...a) => { navCalls.push(a); };
  armG(w);
  const input = w.ctx.document.createElement('input');
  input.focus();
  fireKey(w, { key: 'o', code: 'KeyO' });
  assert.deepEqual(navCalls, [], 'no navigation while typing');
  const entries = shortcutLog(w);
  assert.equal(entries.length, 1, 'exactly one diagnostics line, got: ' + JSON.stringify(entries));
  assert.equal(entries[0].fields.shortcut, 'G+O');
  assert.equal(entries[0].fields.result, 'blocked-input');
});

test('armed G+O under an open Spotlight logs blocked-spotlight', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const navCalls = [];
  w.ctx.nav = (...a) => { navCalls.push(a); };
  const core = vm.runInContext('App.core', w.ctx);
  armG(w);
  core.openSpotlight();
  assert.equal(vm.runInContext('spotlightOpen', w.ctx), true, 'the Spotlight is open');
  fireKey(w, { key: 'o', code: 'KeyO' });
  assert.deepEqual(navCalls, [], 'no navigation under the Spotlight');
  const entries = shortcutLog(w);
  assert.equal(entries.length, 1, 'exactly one diagnostics line, got: ' + JSON.stringify(entries));
  assert.equal(entries[0].fields.result, 'blocked-spotlight');
});

test('armed G+O under an open shortcuts overlay logs blocked-kboverlay', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const navCalls = [];
  w.ctx.nav = (...a) => { navCalls.push(a); };
  const sc = vm.runInContext('App.shortcuts', w.ctx);
  armG(w);
  sc.openKbOverlay();
  assert.equal(sc.isKbOverlayOpen(), true, 'the overlay is open');
  fireKey(w, { key: 'o', code: 'KeyO' });
  assert.deepEqual(navCalls, [], 'no navigation under the overlay');
  const entries = shortcutLog(w);
  assert.equal(entries.length, 1, 'exactly one diagnostics line, got: ' + JSON.stringify(entries));
  assert.equal(entries[0].fields.result, 'blocked-kboverlay');
});

test('h1 works from inside an input: Ctrl+K opens the Spotlight, no diagnostics', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const input = w.ctx.document.createElement('input');
  input.focus();
  fireKey(w, { key: 'k', code: 'KeyK', ctrlKey: true });
  assert.equal(vm.runInContext('spotlightOpen', w.ctx), true, 'Ctrl+K works while typing');
  assert.equal(shortcutLog(w).length, 0, 'an h1 success writes no diagnostics line');
});

test('single letters while typing log nothing — even armed (J5)', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const navCalls = [];
  w.ctx.nav = (...a) => { navCalls.push(a); };
  armG(w);
  const input = w.ctx.document.createElement('input');
  input.focus();
  // Arabic 'ن' is KeyN on the keyboard — code is passed explicitly.
  fireKey(w, { key: 'ن', code: 'KeyN' });
  assert.deepEqual(navCalls, [], 'typing a letter never navigates');
  assert.equal(shortcutLog(w).length, 0, 'a single letter in an input must not spam the log');
});

test('؟ over an open modal stays blocked (G9): the overlay never opens, nothing logged', () => {
  const w = makeWorld();
  fakeIdentity(w);
  const sc = vm.runInContext('App.shortcuts', w.ctx);
  const modal = w.openModal('mSomeModal');
  fireKey(w, { key: '؟' });
  assert.equal(sc.isKbOverlayOpen(), false, '؟ must not open the overlay over a modal');
  assert.equal(modal.classList.contains('hidden'), false, 'the modal stays open');
  assert.equal(shortcutLog(w).length, 0, '؟ is not a sequence row, so it logs nothing');
});
