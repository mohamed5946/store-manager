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

const ROOT = path.join(__dirname, '..');
const MODULES = ['projection', 'sync', 'orders', 'products', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'core'];

function makeWorld() {
  const store = {};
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
    addEventListener() {}, removeEventListener() {},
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
