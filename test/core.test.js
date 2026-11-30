// 1.1.6 Step 0b: the inline bootstrap lives in js/core.js — the
// App.core namespace must exist with the shared state accessors,
// utils, and nav/showPage after load. The bootstrap is moved
// verbatim from index.html (reconstruction check: the moved lines
// in original order equal the original bootstrap byte for byte).
// No Firebase, no DOM: the modules load in a stub-DOM vm world in
// the real browser load order (core.js last, after auth.js, so its
// startup call to startSplash() resolves).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const { fireKey } = require('./key-helpers');

const ROOT = path.join(__dirname, '..');
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'updates', 'shortcuts', 'core'];

function makeWorld() {
  const store = {};
  const docListeners = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const makeEl = () => ({
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, textContent: '', innerHTML: '', value: '', checked: false,
    setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
    offsetWidth: 0, clientWidth: 0, clientHeight: 0,
    remove() {}, click() {}, focus() {}, closest() { return null; },
  });
  const document = {
    // core.js wires real elements at load ($('spotlight'),
    // $('kbOverlay')) and startSplash() touches $('splash'), so
    // getElementById returns a stub element here, not null.
    getElementById: () => makeEl(),
    querySelector: () => null,
    querySelectorAll: () => [],
    // 1.1.9 item 1: document listeners are recorded (not a no-op)
    // and fireDoc dispatches to them — the same shape as the
    // esc/spotlight worlds — so keydown tests are possible here.
    addEventListener(type, fn) { (docListeners[type] || (docListeners[type] = [])).push(fn); },
    removeEventListener() {},
    createElement: () => makeEl(),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl(),
  };
  const ctx = {
    // Timers are stubbed: core.js calls startSplash() at load, which
    // schedules a 2s timer — the boot must not run inside the test.
    console, setTimeout: () => 0, clearTimeout: () => {}, localStorage, document,
    window: null, navigator: {}, location: { href: '' },
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  ctx._docListeners = docListeners;
  ctx.fireDoc = (type, ev) => { (docListeners[type] || []).forEach((fn) => fn(ev)); };
  vm.createContext(ctx);
  return ctx;
}

function loadModules() {
  const ctx = makeWorld();
  for (const m of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  return ctx;
}

test('core.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'core.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/core.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.core exists with state accessors, utils, nav/showPage after load', () => {
  const ctx = loadModules();
  const core = vm.runInContext('App.core', ctx);
  assert.equal(typeof core, 'object', 'App.core must exist');
  for (const fn of [
    'getCfg', 'setCfg', 'getProducts', 'setProducts', 'getSales', 'setSales',
    'getPurchases', 'setPurchases', 'getCustomers', 'setCustomers',
    'getSuppliers', 'setSuppliers', 'getReturns', 'setReturns',
    'getExpenses', 'setExpenses', 'getOrders', 'setOrders',
    'saveAll', 'loadLocal', 'fmt', 'curr', 'td', 'fdt', 'uid',
    'nextInvNum', 'getInvDisplay', 'escHtml', 'ic', 'icOrDot',
    'nav', 'showPage', 'staggerRows', 'toggleFab', 'closeFab', 'closeM',
    'openSpotlight', 'closeSpotlight', 'spSearch', 'spKey', 'spGo',
    'initDragDrop', 'addSparklines', 'enableQuickEdit', 'initQuickEdits',
  ]) {
    assert.equal(typeof core[fn], 'function', 'App.core.' + fn + ' must be a function');
  }
});

test('core.js bootstrap defaults: cfg + empty local arrays', () => {
  const ctx = loadModules();
  const core = vm.runInContext('App.core', ctx);
  assert.equal(core.getCfg().companyName, 'Store Manager');
  // Length checks, not deepEqual: the vm realm's [] has a different
  // Array prototype than this realm's, so deepStrictEqual would fail.
  assert.equal(core.getProducts().length, 0);
  assert.equal(core.getSales().length, 0);
  assert.equal(core.getCustomers().length, 0);
  assert.equal(core.fmt(1234.5), '1,234.50');
  assert.equal(core.escHtml('<a>&"'), '&lt;a&gt;&amp;&quot;');
  assert.equal(core.getInvDisplay('abcdef123456', null), '#123456');
});

test('index.html loads js/core.js and holds no inline bootstrap', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('<script src="js/core.js"></script>'), 'index.html must load js/core.js');
  assert.ok(!html.includes("let cfg={companyName:'Store Manager'"), 'the bootstrap state must not remain inline in index.html');
  assert.ok(!html.includes('function showPage(p){'), 'showPage must not remain inline in index.html');
});

// ---- 1.1.6 fix round, M7: the staggered entrance replays on scroll,
// both directions (standing rule, AGENTS.md 2026-11-21). Page open
// alone is not enough: a row scrolling into view — down or up —
// plays its entrance again. An IntersectionObserver drives it; with
// no observer (old engine / the Node test world without one) the
// rows play once at open, exactly as before.
function staggerRowsWorld(rows) {
  return { querySelectorAll: () => rows.slice() };
}
function staggerRowStub() {
  return { style: {}, offsetWidth: 0 };
}

test('staggerRows: without IntersectionObserver the rows keep the open-only stagger', () => {
  const ctx = loadModules();
  const core = vm.runInContext('App.core', ctx);
  assert.equal(typeof ctx.IntersectionObserver, 'undefined', 'this world has no observer');
  const rows = [staggerRowStub(), staggerRowStub(), staggerRowStub()];
  core.staggerRows(staggerRowsWorld(rows));
  assert.equal(rows[0].style.animationDelay, '0ms');
  assert.equal(rows[1].style.animationDelay, '28ms');
  assert.equal(rows[2].style.animationDelay, '56ms');
  assert.equal(rows[0].style.animationPlayState, undefined, 'no observer: nothing pauses the rows');
});

test('staggerRows: with IntersectionObserver rows pause until seen and replay on re-entry', () => {
  const ctx = loadModules();
  const core = vm.runInContext('App.core', ctx);
  let observerCb = null;
  const observed = [];
  ctx.IntersectionObserver = class {
    constructor(cb) { observerCb = cb; }
    observe(el) { observed.push(el); }
    disconnect() { observed.length = 0; }
  };
  const rows = [staggerRowStub(), staggerRowStub()];
  core.staggerRows(staggerRowsWorld(rows));
  assert.equal(rows[0].style.animationPlayState, 'paused', 'rows start paused until they enter the viewport');
  assert.equal(rows[1].style.animationPlayState, 'paused');
  assert.deepEqual(observed, rows, 'every row is observed');
  assert.ok(observerCb, 'an observer callback is registered');
  // First entry: the row plays (no restart — it has not played yet).
  observerCb([{ target: rows[0], isIntersecting: true }]);
  assert.equal(rows[0].style.animationPlayState, 'running', 'the row plays on entering the viewport');
  assert.equal(rows[0].style.animation, undefined, 'first entry plays, it does not restart');
  // Leaving changes nothing (the row stays visible); re-entering
  // replays the entrance — the scroll-up direction too.
  observerCb([{ target: rows[0], isIntersecting: false }]);
  assert.equal(rows[0].style.animationPlayState, 'running', 'leaving does not hide the row');
  observerCb([{ target: rows[0], isIntersecting: true }]);
  assert.equal(rows[0].style.animation, '', 're-entry restarts the entrance animation');
  assert.equal(rows[0].style.animationPlayState, 'running');
  assert.equal(rows[1].style.animationPlayState, 'paused', 'a row that never entered stays paused');
});

// ---- 1.1.8 item 7: Esc / backdrop click on the confirm modal rejects it ----
// Before this fix the modal hid while confirmAction's promise hung
// forever (no toast, no refusal, no state change). These tests use a
// world with a tracked mConfirm element and captured listeners, since
// the plain world swallows document listeners and querySelectorAll.
function loadConfirmWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const makeEl = (id) => {
    const classes = new Set(id === 'mConfirm' ? ['mo', 'hidden'] : []);
    const listeners = {};
    return {
      id: id || '',
      classList: {
        add(c) { classes.add(c); },
        remove(c) { classes.delete(c); },
        toggle(c, f) { if (f === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); } else if (f) classes.add(c); else classes.delete(c); },
        contains(c) { return classes.has(c); },
      },
      style: {}, textContent: '', innerHTML: '', value: '', checked: false,
      setAttribute() {}, getAttribute() { return null; },
      appendChild() {}, querySelector() { return null; },
      querySelectorAll() { return []; },
      addEventListener(type, fn) { (listeners[type] || (listeners[type] = [])).push(fn); },
      removeEventListener() {},
      getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
      offsetWidth: 0, clientWidth: 0, clientHeight: 0,
      remove() {}, click() {}, focus() {}, closest() { return null; },
      _listeners: listeners,
      _classes: classes,
    };
  };
  const els = {};
  els.mConfirm = makeEl('mConfirm');
  const docListeners = {};
  const document = {
    getElementById: (id) => (els[id] || (els[id] = makeEl(id))),
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (sel === '.mo') return [els.mConfirm];
      if (sel === '.mo:not(.hidden)') return [els.mConfirm].filter((el) => !el.classList.contains('hidden'));
      return [];
    },
    addEventListener(type, fn) { (docListeners[type] || (docListeners[type] = [])).push(fn); },
    removeEventListener() {},
    createElement: () => makeEl(''),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl('body'),
  };
  const ctx = {
    console, setTimeout: () => 0, clearTimeout: () => {}, localStorage, document,
    window: null, navigator: {}, location: { href: '' },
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
  ctx._els = els;
  ctx._docListeners = docListeners;
  return ctx;
}

test('confirmAction: Esc closes mConfirm AND rejects the promise (no hang)', async () => {
  const ctx = loadConfirmWorld();
  const d = vm.runInContext('App.diagnostics', ctx);
  let resolved = 'pending';
  const p = d.confirmAction('توافق على الاسترجاع رغم كده؟', { ok: 'أوافق على الاسترجاع' });
  p.then((v) => { resolved = v; });
  assert.equal(ctx._els.mConfirm.classList.contains('hidden'), false, 'the modal opens');
  ctx._docListeners.keydown.forEach((fn) => fn({ key: 'Escape' }));
  assert.equal(await p, false, 'Esc is a safe refusal, like the Cancel button');
  assert.equal(resolved, false);
  assert.equal(ctx._els.mConfirm.classList.contains('hidden'), true, 'the modal hides');
});

test('confirmAction: a backdrop click on mConfirm rejects the promise (no hang)', async () => {
  const ctx = loadConfirmWorld();
  const d = vm.runInContext('App.diagnostics', ctx);
  const p = d.confirmAction('توافق على الاسترجاع رغم كده؟', { ok: 'أوافق على الاسترجاع' });
  let resolved = 'pending';
  p.then((v) => { resolved = v; });
  assert.equal(ctx._els.mConfirm.classList.contains('hidden'), false, 'the modal opens');
  const el = ctx._els.mConfirm;
  el._listeners.click.forEach((fn) => fn({ target: el }));
  assert.equal(await p, false, 'a backdrop click is a safe refusal');
  assert.equal(resolved, false);
  assert.equal(ctx._els.mConfirm.classList.contains('hidden'), true, 'the modal hides');
});

test('confirmAction: Esc with no pending confirm is a harmless no-op', async () => {
  const ctx = loadConfirmWorld();
  assert.doesNotThrow(() => {
    ctx._docListeners.keydown.forEach((fn) => fn({ key: 'Escape' }));
  });
});

// N7: Esc on the daily summary must go through closeDailySummary()
// (which blurs the focused button), not the generic modal hide —
// parity with the Enter path that already does this.
test('closeTopLayer (N7): Esc on mDailySummary blurs the focused button', () => {
  const ctx = loadConfirmWorld();
  const daily = ctx.document.getElementById('mDailySummary');
  daily.classList.remove('hidden');
  const confirm = ctx._els.mConfirm;
  ctx.document.querySelectorAll = (sel) => {
    if (sel === '.mo:not(.hidden)') return [confirm, daily].filter((el) => !el.classList.contains('hidden'));
    if (sel === '.mo') return [confirm, daily];
    return [];
  };
  let blurred = 0;
  ctx.document.activeElement = { blur() { blurred++; } };
  ctx._docListeners.keydown.forEach((fn) => fn({ key: 'Escape' }));
  assert.equal(daily.classList.contains('hidden'), true, 'Esc hides the daily summary');
  assert.equal(blurred, 1, 'the focused button is blurred (Enter-path parity)');
});

// ---- 1.1.9 item 1: the keydown harness records listeners and
// dispatches, and Ctrl+K works by physical key (e.code).
test('makeWorld records document listeners and fireDoc dispatches them', () => {
  const ctx = loadModules();
  assert.ok(Array.isArray(ctx._docListeners.keydown), 'keydown listeners are recorded');
  assert.ok(ctx._docListeners.keydown.length >= 2, 'both core keydown handlers are recorded, got ' + ctx._docListeners.keydown.length);
  assert.doesNotThrow(() => ctx.fireDoc('keydown', { key: 'Escape' }), 'dispatching Esc must not throw');
});

test('keydown (1.1.9): Ctrl+K opens the Spotlight on the Arabic layout, via fireKey', () => {
  const ctx = loadConfirmWorld();
  const core = vm.runInContext('App.core', ctx);
  const w = { fireDoc: (t, ev) => ctx._docListeners[t].forEach((fn) => fn(ev)) };
  core.closeSpotlight();
  assert.equal(ctx._els.spotlight.classList.contains('hidden'), true, 'the Spotlight starts closed');
  fireKey(w, { code: 'KeyK', key: 'ن', ctrlKey: true, preventDefault() {} });
  assert.equal(ctx._els.spotlight.classList.contains('hidden'), false, 'Ctrl+K (Arabic ن) opens the Spotlight');
  // fireKey refuses a letter event without e.code — the handler
  // would no-op silently, so the helper fails loudly instead.
  assert.throws(() => fireKey(w, { key: 'k', ctrlKey: true }), /without e\.code/);
  // …and the D8 fallback delivers the same key by its Latin key.
  core.closeSpotlight();
  fireKey(w, { key: 'k', ctrlKey: true, preventDefault() {} }, { fallback: true });
  assert.equal(ctx._els.spotlight.classList.contains('hidden'), false, 'code-less Ctrl+k opens the Spotlight via the fallback');
});
