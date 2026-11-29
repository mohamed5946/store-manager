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
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth'];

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
  for (const fn of ['init', 'applyConfig', 'startSplash', 'bootAfterSplash', 'showLogin', 'enterProgram', 'renderStoreUserCard', 'accProfileKey', 'getAccProfile', 'saveAccProfile', 'openAccountModal', 'saveAccount', 'logout', 'showDailySummary', 'signInToStore', 'signInFromLogin', 'tourStoreConnected', 'startTour', 'tourStepTarget', 'showTourStep', 'positionTourStep', 'tourGoTo', 'tourNext', 'tourPrev', 'tourSkip', 'endTour', 'maybeShowTour', 'compareVersions', 'checkMinAppVersion', 'checkMyAdminDoc']) {
    assert.equal(typeof auth[fn], 'function', 'App.auth.' + fn + ' must be a function');
  }
  assert.equal(auth.minVersionBlockMessage, 'يوجد إصدار جديد من البرنامج — حدّث للمتابعة');
});

// ---- MinAppVersion ----
test('compareVersions: semver ordering, missing parts count as 0', () => {
  const ctx = loadModules();
  const auth = vm.runInContext('App.auth', ctx);
  assert.equal(auth.compareVersions('1.1.5', '1.1.6'), -1);
  assert.equal(auth.compareVersions('1.1.6', '1.1.6'), 0);
  assert.equal(auth.compareVersions('1.1.7', '1.1.6'), 1);
  assert.equal(auth.compareVersions('1.2', '1.1.6'), 1);
  assert.equal(auth.compareVersions('1.1', '1.1.6'), -1);
  assert.equal(auth.compareVersions('2.0.0', '1.9.9'), 1);
  assert.equal(auth.compareVersions('1.1.6', '1.1.6.0'), 0);
});

test('checkMinAppVersion: below the minimum is blocked with the Arabic message; equal/above passes', async () => {
  const ctx = loadModules();
  const auth = vm.runInContext('App.auth', ctx);
  vm.runInContext(`storeWebsiteSettings = { settings: { minAdminAppVersion: '1.1.6' }, homepage: {}, design: {} };`, ctx);
  const blocked = await auth.checkMinAppVersion('1.1.5');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.min, '1.1.6');
  assert.equal(blocked.message, 'يوجد إصدار جديد من البرنامج — حدّث للمتابعة');
  assert.equal((await auth.checkMinAppVersion('1.1.6')).ok, true);
  assert.equal((await auth.checkMinAppVersion('1.1.7')).ok, true);
});

test('checkMinAppVersion: unreadable settings allow sign-in from cache with a stale warning; live fetch is the fallback', async () => {
  const ctx = loadModules();
  const auth = vm.runInContext('App.auth', ctx);
  vm.runInContext(`storeWebsiteSettings = { settings: {}, homepage: {}, design: {} };`, ctx);
  ctx.window.StoreFB = { fetchSettingsDoc: async () => { throw new Error('offline'); } };
  const unreadable = await auth.checkMinAppVersion('1.1.5');
  assert.equal(unreadable.ok, true, 'offline/unreadable never blocks');
  assert.equal(unreadable.stale, true);
  ctx.window.StoreFB = { fetchSettingsDoc: async () => ({ minAdminAppVersion: '1.1.7' }) };
  const viaLive = await auth.checkMinAppVersion('1.1.6');
  assert.equal(viaLive.ok, false, 'the live fallback can still block');
  assert.equal(viaLive.min, '1.1.7');
  ctx.window.StoreFB = { fetchSettingsDoc: async () => ({}) };
  assert.equal((await auth.checkMinAppVersion('1.1.5')).ok, true, 'no minimum set anywhere means no block');
});

// ---- Admins-doc check after sign-in ----
test('checkMyAdminDoc: a doc passes; a missing doc blocks with the attach-role message; a failed read allows with stale warning', async () => {
  const ctx = loadModules();
  const auth = vm.runInContext('App.auth', ctx);
  ctx.window.StoreFB = {
    state: { connected: true, user: { uid: 'uid-x', email: 'x@store.test' } },
    getAdminDoc: async () => ({ id: 'uid-x', role: 'sales-manager', email: 'x@store.test' }),
  };
  const hasDoc = await auth.checkMyAdminDoc();
  assert.equal(hasDoc.ok, true);
  assert.equal(hasDoc.doc.role, 'sales-manager');
  ctx.window.StoreFB.getAdminDoc = async () => null;
  const missing = await auth.checkMyAdminDoc();
  assert.equal(missing.ok, false);
  assert.equal(missing.reason, 'no-role');
  assert.ok(missing.message.includes('لم تُرفق'), 'the message names the missing role, got: ' + missing.message);
  ctx.window.StoreFB.getAdminDoc = async () => { throw new Error('offline'); };
  const offline = await auth.checkMyAdminDoc();
  assert.equal(offline.ok, true, 'an unreadable doc never blocks');
  assert.equal(offline.stale, true);
});

// ---- APP_VERSION comes from the bridge, never hardcoded ----
test('checkMinAppVersion: no explicit version reads the build version from the bridge', async () => {
  const ctx = loadModules();
  const auth = vm.runInContext('App.auth', ctx);
  vm.runInContext(`storeWebsiteSettings = { settings: { minAdminAppVersion: '1.1.6' }, homepage: {}, design: {} };`, ctx);
  ctx.window.api = { getAppVersion: async () => '1.1.5' };
  const blocked = await auth.checkMinAppVersion();
  assert.equal(blocked.ok, false, 'bridge 1.1.5 < minimum 1.1.6 blocks');
  assert.equal(blocked.message, 'يوجد إصدار جديد من البرنامج — حدّث للمتابعة');
  const ctx2 = loadModules();
  const auth2 = vm.runInContext('App.auth', ctx2);
  vm.runInContext(`storeWebsiteSettings = { settings: { minAdminAppVersion: '1.1.6' }, homepage: {}, design: {} };`, ctx2);
  ctx2.window.api = { getAppVersion: async () => '1.1.6' };
  assert.equal((await auth2.checkMinAppVersion()).ok, true, 'bridge 1.1.6 meets the minimum');
  assert.equal(auth2.appVersion, '1.1.6', 'the resolved version is exposed on the namespace');
});

test('checkMinAppVersion: an unreadable bridge version allows sign-in with a stale warning', async () => {
  const ctx = loadModules();
  const auth = vm.runInContext('App.auth', ctx);
  vm.runInContext(`storeWebsiteSettings = { settings: { minAdminAppVersion: '1.1.6' }, homepage: {}, design: {} };`, ctx);
  ctx.window.api = { getAppVersion: async () => { throw new Error('no bridge'); } };
  const res = await auth.checkMinAppVersion();
  assert.equal(res.ok, true, 'an unreadable version never blocks');
  assert.equal(res.stale, true);
  const ctx2 = loadModules();
  const auth2 = vm.runInContext('App.auth', ctx2);
  vm.runInContext(`storeWebsiteSettings = { settings: { minAdminAppVersion: '1.1.6' }, homepage: {}, design: {} };`, ctx2);
  ctx2.window.api = undefined;
  const res2 = await auth2.checkMinAppVersion();
  assert.equal(res2.ok, true);
  assert.equal(res2.stale, true);
});

// N4: showLogin resets the drafts knowledge next to the auto-sync
// flag — a re-sign-in in the same boot must not trust the previous
// account's drafts list.
test('showLogin (N4): zeroes draftsKnown (the previous account\'s drafts do not survive a sign-out)', () => {
  const ctx = loadModules();
  ctx.$ = () => ({ classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }, style: {}, textContent: '', value: '', checked: false });
  const sync = vm.runInContext('App.sync', ctx);
  vm.runInContext('draftsKnown = true; storeDrafts = [{ id: "d1" }];', ctx);
  assert.equal(sync.isDraftsKnown(), true);
  vm.runInContext('App.auth.showLogin()', ctx);
  assert.equal(sync.isDraftsKnown(), false, 'showLogin reset the flag');
  assert.equal(vm.runInContext('storeDrafts.length', ctx), 0, 'showLogin emptied the stale list');
});
