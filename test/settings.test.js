// 1.1.6 Step 0: settings live in js/settings.js — the App.settings
// namespace must exist with its named functions after load.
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
  // Element registry: tests place stub elements here by id.
  const els = {};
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
    getElementById: (id) => els[id] || null,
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
    // core.js helper (not loaded here) used by settings.js.
    $: (id) => document.getElementById(id),
    _els: els,
    _makeEl: makeEl,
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

test('settings.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'settings.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/settings.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.settings exists with its named functions after load', () => {
  const ctx = loadModules();
  const settings = vm.runInContext('App.settings', ctx);
  assert.equal(typeof settings, 'object', 'App.settings must exist');
  for (const fn of ['toggleTheme', 'translate', 'applyLanguage', 'toggleLanguage', 'brandInitials', 'applyBrand', 'loadLogo', 'removeLogo', 'renderGovernoratesSettings', 'saveGovernoratesSettings', 'renderDeletionSettings', 'saveDeletionSettings', 'renderQuotaSettings', 'saveQuotaSettings', 'runDraftDeletion', 'renderDraftFunnel', 'saveWhatsAppSettings', 'saveDeliveryFeeSettings', 'saveConfig', 'renderOwnerQuotaView', 'quotaBarHtml', 'formatBytes']) {
    assert.equal(typeof settings[fn], 'function', 'App.settings.' + fn + ' must be a function');
  }
});

// ---- Owner quota view ----
function seedQuotaEls(ctx) {
  ctx._els.quotaInfo = ctx._makeEl();
  ctx._els.quotaStatus = ctx._makeEl();
  ctx._els.quotaCutoff = ctx._makeEl();
  ctx._els.quotaCutoff.value = 'none';
  return ctx._els.quotaInfo;
}

test('quotaBarHtml: fill percentage, capped at 100%', () => {
  const ctx = loadModules();
  const settings = vm.runInContext('App.settings', ctx);
  const half = settings.quotaBarHtml(5000, 50000);
  assert.ok(half.includes('width:10%'), '5000/50000 fills 10%, got: ' + half);
  assert.ok(settings.quotaBarHtml(60000, 50000).includes('width:100%'), 'over the limit caps at 100%');
  assert.ok(settings.quotaBarHtml(0, 20000).includes('width:0%'));
  assert.equal(settings.formatBytes(500), '500 B');
  assert.equal(settings.formatBytes(123456), '120.6 KB');
  assert.equal(settings.formatBytes(1073741824), '1.0 GB');
});

test('renderQuotaSettings: the owner sees reads/writes/storage with fill bars; a non-owner sees only the writes estimate', async () => {
  const ctx = loadModules();
  const settings = vm.runInContext('App.settings', ctx);
  const el = seedQuotaEls(ctx);
  ctx.window.StoreFB = {
    dailyWriteEstimate: async () => ({ estimatedWrites: 400, byCollection: { checkoutDrafts: 150, journeySummaries: 50 } }),
    getUsageCounters: () => ({ day: '2026-11-28', reads: { total: 5000, byCollection: { orders: 4000, products: 1000 } }, writes: { total: 400, byCollection: {} } }),
  };
  vm.runInContext(`storeCache = { schemaVersion: 1, lastSyncAt: null, collections: { orders: [{ id: 'o1' }], products: [], inventory: [], productCosts: [], admins: [], settings: {} }, outbox: [] };`, ctx);
  const expectedBytes = vm.runInContext('JSON.stringify(storeCache).length', ctx);
  const expectedStorage = vm.runInContext('App.settings.formatBytes(JSON.stringify(storeCache).length)', ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  settings.renderQuotaSettings();
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(el.innerHTML.includes('5000'), 'reads counted, got: ' + el.innerHTML);
  assert.ok(el.innerHTML.includes('50,000'), 'reads limit shown');
  assert.ok(el.innerHTML.includes('width:10%'), 'reads bar at 10%');
  assert.ok(el.innerHTML.includes('400'), 'writes counted');
  assert.ok(el.innerHTML.includes('20,000'), 'writes limit shown');
  assert.ok(el.innerHTML.includes(expectedStorage), 'storage estimate from the snapshot bytes (' + expectedBytes + ' B), got: ' + el.innerHTML);
  assert.ok(el.innerHTML.includes('1 GiB'), 'storage limit shown');
  assert.ok(el.innerHTML.includes('هذا الجهاز'), 'labelled as this device’s counted usage');

  // The same card for a non-owner: writes estimate only, no owner block.
  vm.runInContext('App.team.setMyPermissions({ role: "sales-manager", email: "sm@store.test" })', ctx);
  settings.renderQuotaSettings();
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(el.innerHTML.includes('400'), 'the writes estimate stays');
  assert.ok(!el.innerHTML.includes('قراءات النهارده'), 'no reads row for a non-owner, got: ' + el.innerHTML);
  assert.ok(!el.innerHTML.includes('التخزين'), 'no storage row for a non-owner');
});

test('renderQuotaSettings: an owner on a build without counters still gets writes + storage, never a crash', async () => {
  const ctx = loadModules();
  const settings = vm.runInContext('App.settings', ctx);
  const el = seedQuotaEls(ctx);
  ctx.window.StoreFB = {
    dailyWriteEstimate: async () => ({ estimatedWrites: 12, byCollection: {} }),
  };
  vm.runInContext(`storeCache = { schemaVersion: 1, lastSyncAt: null, collections: { orders: [], products: [], inventory: [], productCosts: [], admins: [], settings: {} }, outbox: [] };`, ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  settings.renderQuotaSettings();
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(el.innerHTML.includes('12'), 'writes estimate renders, got: ' + el.innerHTML);
  assert.ok(el.innerHTML.includes('1 GiB'), 'storage estimate renders without counters');
});

// ---- Governorates (verify-only + toggle log entry) ----
const StoreFB = require(path.join(__dirname, '..', 'firebase-store.js'));
function seedGovWorld(ctx, saved) {
  vm.runInContext(`escHtml = function(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');};
  uid = function(){ return 'uid-' + Math.random().toString(36).slice(2) + '-' + Date.now(); };
  ic = function(name){ return '<i>' + name + '</i>'; };
  icOrDot = function(name){ return '<i>' + name + '</i>'; };
  SFX = { error(){}, notify(){}, success(){}, login(){}, lowStock(){} };`, ctx);
  ctx.window.StoreFBFactory = StoreFB;
  ctx.window.StoreFB = {
    saveGovernorates: async (entries) => { saved.push(entries); },
    state: { connected: true, user: { uid: 'uid-owner', email: 'o@x' }, role: 'owner' },
  };
  const dot = ctx._makeEl();
  const toastEl = ctx._makeEl();
  toastEl.querySelector = () => dot;
  ctx._els.toast = toastEl;
  ctx._els.toastTxt = ctx._makeEl();
  ctx._els.toastIco = ctx._makeEl();
}

test('governorates render: 27 checkboxes with the active count; no saved doc falls back to all active', () => {
  const ctx = loadModules();
  const settings = vm.runInContext('App.settings', ctx);
  seedGovWorld(ctx, []);
  vm.runInContext('storeGovernorates = null;', ctx);
  ctx._els.govList = ctx._makeEl();
  ctx._els.govStatus = ctx._makeEl();
  settings.renderGovernoratesSettings();
  assert.equal(ctx._els.govStatus.textContent, '27 مفعّلة من 27');
  assert.equal((ctx._els.govList.innerHTML.match(/type="checkbox"/g) || []).length, 27, 'one checkbox per governorate');
  assert.equal((ctx._els.govList.innerHTML.match(/ checked/g) || []).length, 27, 'all active by default');
  // 1.1.7 (a): every checkbox renders through the .cbx component —
  // the label carries class="cbx" and the input is directly followed
  // by the .cbx-box span the CSS keys on (:checked + .cbx-box).
  assert.equal((ctx._els.govList.innerHTML.match(/class="cbx"/g) || []).length, 27, 'one .cbx label per governorate');
  assert.equal((ctx._els.govList.innerHTML.match(/<span class="cbx-box">✓<\/span>/g) || []).length, 27, 'one .cbx-box per checkbox');
});

test('governorates render: a saved doc drives the checkboxes and the count', () => {
  const ctx = loadModules();
  const settings = vm.runInContext('App.settings', ctx);
  seedGovWorld(ctx, []);
  vm.runInContext('storeGovernorates = { entries: [{id:"cairo",name:"القاهرة",active:true},{id:"giza",name:"الجيزة",active:true},{id:"alexandria",name:"الإسكندرية",active:false}] };', ctx);
  ctx._els.govList = ctx._makeEl();
  ctx._els.govStatus = ctx._makeEl();
  settings.renderGovernoratesSettings();
  assert.equal(ctx._els.govStatus.textContent, '2 مفعّلة من 3');
  assert.equal((ctx._els.govList.innerHTML.match(/type="checkbox"/g) || []).length, 3);
  assert.equal((ctx._els.govList.innerHTML.match(/ checked/g) || []).length, 2);
  assert.ok(ctx._els.govList.innerHTML.includes('data-gov="cairo"'), 'checkboxes carry the governorate id');
  // 1.1.7 (a): .cbx markup on a saved doc too.
  assert.equal((ctx._els.govList.innerHTML.match(/class="cbx"/g) || []).length, 3, 'one .cbx label per row');
  assert.equal((ctx._els.govList.innerHTML.match(/<span class="cbx-box">✓<\/span>/g) || []).length, 3, 'one .cbx-box per checkbox');
});

test('governorates save: persists the checkbox state and logs only the changed governorate (write-through)', async () => {
  const ctx = loadModules();
  const settings = vm.runInContext('App.settings', ctx);
  const saved = [];
  seedGovWorld(ctx, saved);
  vm.runInContext('storeGovernorates = { entries: [{id:"cairo",name:"القاهرة",active:true},{id:"giza",name:"الجيزة",active:true},{id:"alexandria",name:"الإسكندرية",active:false}] };', ctx);
  const cbs = { cairo: { checked: false }, giza: { checked: true }, alexandria: { checked: false } };
  ctx.document.querySelector = (sel) => {
    const m = /data-gov="([^"]+)"/.exec(sel || '');
    return m ? (cbs[m[1]] || null) : null;
  };
  await settings.saveGovernoratesSettings();
  assert.equal(saved.length, 1, 'one save call');
  assert.equal(saved[0].find((g) => g.id === 'cairo').active, false, 'cairo was toggled off');
  assert.equal(saved[0].find((g) => g.id === 'giza').active, true);
  assert.equal(saved[0].find((g) => g.id === 'alexandria').active, false);
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  const govLogs = log.filter((e) => e.category === 'write-through' && e.entityId === 'cairo');
  assert.equal(govLogs.length, 1, 'exactly one log entry for the changed governorate');
  assert.equal(govLogs[0].fields.before, true);
  assert.equal(govLogs[0].fields.after, false);
  assert.equal(log.filter((e) => e.category === 'write-through').length, 1, 'unchanged governorates log nothing');
});

test('governorates save: a failed save logs nothing', async () => {
  const ctx = loadModules();
  const settings = vm.runInContext('App.settings', ctx);
  const saved = [];
  seedGovWorld(ctx, saved);
  ctx.window.StoreFB.saveGovernorates = async () => { throw new Error('offline'); };
  vm.runInContext('storeGovernorates = { entries: [{id:"cairo",name:"القاهرة",active:true}] };', ctx);
  ctx.document.querySelector = () => ({ checked: false });
  await settings.saveGovernoratesSettings();
  assert.equal(saved.length, 0);
  assert.equal(vm.runInContext('App.diagnostics.getLog().length', ctx), 0, 'a failed write leaves no log entry');
});

test('App.settings no longer owns the updater (moved to App.updates, item 22)', () => {
  const ctx = loadModules();
  const settings = vm.runInContext('App.settings', ctx);
  assert.equal(settings.checkForUpdate, undefined, 'checkForUpdate lives in App.updates now');
  assert.equal(settings.downloadAndInstallUpdate, undefined, 'downloadAndInstallUpdate lives in App.updates now');
});

// ---- 1.1.10 item 2: setThemeChecked syncs localStorage + data-theme + checkbox ----
test('setThemeChecked syncs localStorage, data-theme, and the checkbox; toggleTheme still flips', () => {
  const ctx = loadModules();
  ctx._els.themeToggle = ctx._makeEl();
  const seen = {};
  ctx.document.documentElement.setAttribute = (k, v) => { seen[k] = v; };
  vm.runInContext('setThemeChecked(true)', ctx);
  assert.equal(vm.runInContext(`localStorage.getItem('theme')`, ctx), 'dark');
  assert.equal(seen['data-theme'], 'dark');
  assert.equal(ctx._els.themeToggle.checked, true);
  vm.runInContext('setThemeChecked(false)', ctx);
  assert.equal(vm.runInContext(`localStorage.getItem('theme')`, ctx), 'light');
  assert.equal(seen['data-theme'], 'light');
  assert.equal(ctx._els.themeToggle.checked, false);
  vm.runInContext('toggleTheme()', ctx);
  assert.equal(vm.runInContext(`localStorage.getItem('theme')`, ctx), 'dark', 'toggleTheme delegates to setThemeChecked');
});

test('applyTheme at load syncs the checkbox from the saved theme (boot sync, no $)', () => {
  const ctx = makeWorld();
  ctx._els.themeToggle = ctx._makeEl();
  ctx.localStorage.setItem('theme', 'dark');
  for (const m of MODULES) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8'), ctx, { filename: 'js/' + m + '.js' });
  }
  assert.equal(ctx._els.themeToggle.checked, true, 'a saved dark theme checks the box at boot');
});
