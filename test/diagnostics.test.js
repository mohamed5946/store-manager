// 1.1.6 Step 0: diagnostics live in js/diagnostics.js — the
// App.diagnostics namespace must exist with its named functions after load.
// No Firebase, no DOM: the modules load in a stub-DOM vm world in
// the real browser load order.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const MODULES = ['projection', 'sync', 'orders', 'products', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth'];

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
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: () => makeEl(),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl(),
  };
  const ctx = {
    console, setTimeout, clearTimeout, localStorage, document,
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

test('diagnostics.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'diagnostics.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/diagnostics.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.diagnostics exists with its named functions after load', () => {
  const ctx = loadModules();
  const diagnostics = vm.runInContext('App.diagnostics', ctx);
  assert.equal(typeof diagnostics, 'object', 'App.diagnostics must exist');
  for (const fn of ['getLog', 'saveLog', 'storeIdentity', 'logActivity', 'wrapWithLog', 'patchLoggers', 'renderFullActivityLog', 'filterActivityLog', 'renderActivityLogPage', 'exportActivityLogCsv', 'clearActivityLog', 'toast', 'confirmAction', 'showInfoModal', 'buildNotifications', 'renderNotifications', 'toggleNotification', 'clearNotifications', 'quarantineBadgeHtml', 'renderQuarantineBadge', 'showQuarantine']) {
    assert.equal(typeof diagnostics[fn], 'function', 'App.diagnostics.' + fn + ' must be a function');
  }
});

// ---- Task 2: quarantine badge + page ----
test('quarantineBadgeHtml is empty with no failures, shows the count after one', () => {
  const ctx = loadModules();
  const d = vm.runInContext('App.diagnostics', ctx);
  assert.equal(d.quarantineBadgeHtml(), '', 'no failures, no badge');
  const p = vm.runInContext('App.projection', ctx);
  p.storeOrderToSale({ status: 'shipped', clientOrderId: 'ORD-weird' });
  const html = d.quarantineBadgeHtml();
  assert.ok(html.includes('quarantineBadge'), 'badge carries its id for the update path');
  assert.ok(html.includes('1'), 'badge shows the failure count');
  assert.ok(html.includes('showQuarantine()'), 'badge opens the quarantine view');
});
