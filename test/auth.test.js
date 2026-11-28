// 1.1.6 Step 0: auth lives in js/auth.js — the App.auth namespace
// must exist with its named functions after load.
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

test('auth.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'auth.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/auth.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.auth exists with its named functions after load', () => {
  const ctx = loadModules();
  const auth = vm.runInContext('App.auth', ctx);
  assert.equal(typeof auth, 'object', 'App.auth must exist');
  for (const fn of ['init', 'applyConfig', 'startSplash', 'bootAfterSplash', 'showLogin', 'enterProgram', 'renderStoreUserCard', 'accProfileKey', 'getAccProfile', 'saveAccProfile', 'openAccountModal', 'saveAccount', 'logout', 'showDailySummary', 'signInToStore', 'signInFromLogin', 'tourStoreConnected', 'startTour', 'tourStepTarget', 'showTourStep', 'positionTourStep', 'tourGoTo', 'tourNext', 'tourPrev', 'tourSkip', 'endTour', 'maybeShowTour']) {
    assert.equal(typeof auth[fn], 'function', 'App.auth.' + fn + ' must be a function');
  }
});
