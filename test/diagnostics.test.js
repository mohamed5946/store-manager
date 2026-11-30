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
  let uidCounter = 0;
  const ctx = {
    console, setTimeout, clearTimeout, localStorage, document,
    window: null, navigator: {}, location: { href: '' },
    // core.js helpers (not loaded here) used by diagnostics.js.
    $: (id) => document.getElementById(id),
    _els: els,
    _makeEl: makeEl,
    uid: () => 'uid-' + (++uidCounter) + '-' + Date.now(),
    escHtml: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
    es: (icon, text) => icon + text,
    ic: (name) => '<i>' + name + '</i>',
    icOrDot: (name) => '<i>' + name + '</i>',
    td: () => new Date().toISOString().slice(0, 10),
    SFX: { error() {}, notify() {}, success() {}, login() {}, lowStock() {} },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    Blob,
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
  for (const fn of ['getLog', 'saveLog', 'storeIdentity', 'logActivity', 'wrapWithLog', 'patchLoggers', 'renderFullActivityLog', 'filterActivityLog', 'renderActivityLogPage', 'exportActivityLogCsv', 'clearActivityLog', 'toast', 'confirmAction', 'showInfoModal', 'buildNotifications', 'renderNotifications', 'toggleNotification', 'clearNotifications', 'quarantineBadgeHtml', 'renderQuarantineBadge', 'showQuarantine', 'compareStoreGate']) {
    assert.equal(typeof diagnostics[fn], 'function', 'App.diagnostics.' + fn + ' must be a function');
  }
});

// ---- Quarantine badge + page ----
test('quarantineBadgeHtml is empty with no failures, shows the count after one', () => {
  const ctx = loadModules();
  const d = vm.runInContext('App.diagnostics', ctx);
  assert.equal(d.quarantineBadgeHtml(), '', 'no failures, no badge');
  const p = vm.runInContext('App.projection', ctx);
  p.storeOrderToSale({ status: 'shipped', clientOrderId: 'ORD-weird' });
  const html = d.quarantineBadgeHtml();
  assert.ok(html.includes('quarantineBadge'), 'badge carries its id for the update path');
  assert.ok(html.includes('1'), 'badge shows the failure count');
  assert.ok(html.includes('data-eh-click="showQuarantine"'), 'badge opens the quarantine view');
});

// ---- Activity log fix (rotation, taxonomy, export-before-clear) ----
const StoreFB = require(path.join(__dirname, '..', 'firebase-store.js'));

function cairoDay(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
}
function isoDaysAgo(n) {
  return new Date(Date.now() - n * 86400000).toISOString();
}
function logEntry(id, action, time, extra) {
  return Object.assign({ id, user: 'o@x', username: 'o@x', role: 'owner', isAdmin: false, action, detail: '', time, category: 'general' }, extra || {});
}
function seedToastEls(ctx) {
  const dot = ctx._makeEl();
  const toastEl = ctx._makeEl();
  toastEl.querySelector = () => dot;
  ctx._els.toast = toastEl;
  ctx._els.toastTxt = ctx._makeEl();
  ctx._els.toastIco = ctx._makeEl();
}
function signInDiag(ctx) {
  ctx.window.StoreFB = { state: { connected: true, user: { uid: 'uid-owner', email: 'o@x' }, role: 'owner' } };
}
function dayKey(ctx, daysAgo) {
  return 'sb_actlog_' + cairoDay(new Date(Date.now() - daysAgo * 86400000));
}

test('activity log: per-day keys — entries land on their own day, getLog merges newest-first', () => {
  const ctx = loadModules();
  const d = vm.runInContext('App.diagnostics', ctx);
  const t0 = Date.now();
  d.saveLog([
    logEntry('e1', 'عملية 1', new Date(t0).toISOString()),
    logEntry('e2', 'عملية 2', new Date(t0 - 86400000).toISOString()),
    logEntry('e3', 'عملية 3', new Date(t0 - 86401000).toISOString()),
    logEntry('e4', 'عملية 4', new Date(t0 - 1000).toISOString()),
  ]);
  const log = d.getLog();
  assert.equal(log.length, 4);
  assert.equal(log.map((e) => e.id).join(','), 'e1,e4,e2,e3', 'newest first across days');
  assert.ok(vm.runInContext('localStorage.getItem("' + dayKey(ctx, 0) + '")', ctx), 'today has its own day key');
  assert.ok(vm.runInContext('localStorage.getItem("' + dayKey(ctx, 1) + '")', ctx), 'yesterday has its own day key');
  assert.equal(vm.runInContext('localStorage.getItem("sb_actlog_v1")', ctx), null, 'no legacy single key is written');
});

test('activity log: entries older than 30 days are pruned on read, 30-day-old entries are kept', () => {
  const ctx = loadModules();
  const d = vm.runInContext('App.diagnostics', ctx);
  d.saveLog([
    logEntry('old', 'قديمة', isoDaysAgo(31)),
    logEntry('edge', 'على الحد', isoDaysAgo(30)),
    logEntry('new', 'جديدة', new Date().toISOString()),
  ]);
  const log = d.getLog();
  assert.equal(log.length, 2, 'the 31-day entry is gone, the 30-day one stays');
  assert.ok(log.some((e) => e.id === 'edge') && log.some((e) => e.id === 'new'));
  assert.equal(vm.runInContext('localStorage.getItem("' + dayKey(ctx, 31) + '")', ctx), null, 'the stale day key is removed');
});

test('activity log: the 200-row cap is per day, not per lifetime', () => {
  const ctx = loadModules();
  const d = vm.runInContext('App.diagnostics', ctx);
  const today = [];
  for (let i = 0; i < 250; i++) today.push(logEntry('t' + i, 'عملية ' + i, new Date(Date.now() - i * 1000).toISOString()));
  const y = [logEntry('y1', 'أمس 1', isoDaysAgo(1)), logEntry('y2', 'أمس 2', new Date(Date.now() - 86401000).toISOString())];
  d.saveLog(today.concat(y));
  const log = d.getLog();
  assert.equal(log.length, 202, '200 today + 2 yesterday survive');
  assert.ok(log.some((e) => e.id === 'y1') && log.some((e) => e.id === 'y2'), 'a busy day does not eat another day');
  assert.equal(log.filter((e) => e.id.startsWith('t')).length, 200);
});

test('activity log: the legacy sb_actlog_v1 key migrates into day keys and is removed', () => {
  const ctx = loadModules();
  const d = vm.runInContext('App.diagnostics', ctx);
  const legacy = [logEntry('L1', 'قديم 1', new Date().toISOString()), logEntry('L2', 'قديم 2', isoDaysAgo(1))];
  vm.runInContext('localStorage.setItem("sb_actlog_v1", ' + JSON.stringify(JSON.stringify(legacy)) + ')', ctx);
  const log = d.getLog();
  assert.equal(log.length, 2);
  assert.equal(vm.runInContext('localStorage.getItem("sb_actlog_v1")', ctx), null, 'the legacy key is gone after migration');
  assert.equal(d.getLog().length, 2, 'a second read does not duplicate or lose anything');
});

test('activity log: logActivity carries category, entity id and key fields; uncategorized defaults to general', () => {
  const ctx = loadModules();
  signInDiag(ctx);
  const d = vm.runInContext('App.diagnostics', ctx);
  const e = d.logActivity('مزامنة', 'o1: new ← ready', { category: 'sync', entityId: 'o1', fields: { from: 'new', to: 'ready' } });
  assert.equal(e.category, 'sync');
  assert.equal(e.entityId, 'o1');
  assert.equal(e.fields.from, 'new');
  assert.equal(e.fields.to, 'ready');
  d.logActivity('تسجيل دخول', '');
  assert.equal(d.getLog()[0].category, 'general', 'a plain two-arg call is general');
  const bad = d.logActivity('اختبار', '', { category: 'bogus' });
  assert.equal(bad.category, 'general', 'an unknown category falls back to general');
});

test('activity log viewer: 55 entries paginate 50 + 5, rows show the category, search matches entity id', () => {
  const ctx = loadModules();
  const d = vm.runInContext('App.diagnostics', ctx);
  const entries = [];
  for (let i = 0; i < 55; i++) entries.push(logEntry('v' + i, 'عملية ' + i, new Date(Date.now() - i * 1000).toISOString(), i < 3 ? { category: 'sync', entityId: 'o1' } : {}));
  d.saveLog(entries);
  ctx._els.actLogTable = ctx._makeEl();
  ctx._els.actLogPager = ctx._makeEl();
  ctx._els.actUserFilter = ctx._makeEl();
  ctx._els.actSearch = ctx._makeEl();
  d.renderFullActivityLog();
  assert.equal((ctx._els.actLogTable.innerHTML.match(/<tr>/g) || []).length, 50, 'page 0 shows 50 rows');
  assert.ok(ctx._els.actLogTable.innerHTML.includes('sync'), 'rows carry the category badge');
  const pager = ctx._els.actLogPager.innerHTML;
  assert.ok(pager.includes('>1<') && pager.includes('>2<'), 'the pager has 2 pages, got: ' + pager);
  vm.runInContext('actLogPage=1; App.diagnostics.renderActivityLogPage()', ctx);
  assert.equal((ctx._els.actLogTable.innerHTML.match(/<tr>/g) || []).length, 5, 'page 1 shows the remaining 5');
  ctx._els.actSearch.value = 'o1';
  d.filterActivityLog();
  assert.equal((ctx._els.actLogTable.innerHTML.match(/<tr>/g) || []).length, 3, 'search matches the entity id');
});

test('export-before-clear: clear refuses without an export, allows after one, refuses again after a new entry', async () => {
  const ctx = loadModules();
  const d = vm.runInContext('App.diagnostics', ctx);
  seedToastEls(ctx);
  for (const id of ['confirmMsg', 'confirmTitle', 'confirmIco', 'confirmOkBtn', 'mConfirm']) ctx._els[id] = ctx._makeEl();
  d.saveLog([logEntry('a1', 'واحد', new Date().toISOString()), logEntry('a2', 'اثنان', new Date(Date.now() - 1000).toISOString()), logEntry('a3', 'ثلاثة', new Date(Date.now() - 2000).toISOString())]);
  assert.equal(await d.clearActivityLog(), false, 'no export yet — clear must refuse');
  assert.equal(d.getLog().length, 3, 'the log is intact after the refusal');
  d.exportActivityLogCsv();
  const receipt = JSON.parse(vm.runInContext('localStorage.getItem("sb_actlog_exported")', ctx));
  assert.equal(receipt.count, 3, 'the export receipt covers the 3 entries');
  const p = d.clearActivityLog();
  vm.runInContext('_confirmResolve()', ctx);
  assert.equal(await p, true, 'after an export the clear proceeds');
  assert.equal(d.getLog().length, 0, 'the log is empty after the clear');
  assert.equal(vm.runInContext('localStorage.getItem("sb_actlog_exported")', ctx), null, 'the receipt is consumed');
  // A fresh entry after an export re-arms the gate.
  d.saveLog([logEntry('b1', 'واحد', new Date().toISOString()), logEntry('b2', 'اثنان', new Date(Date.now() - 1000).toISOString())]);
  d.exportActivityLogCsv();
  d.saveLog(d.getLog().concat([logEntry('b3', 'ثلاثة', new Date().toISOString())]));
  assert.equal(await d.clearActivityLog(), false, 'an entry newer than the export blocks the clear');
  assert.equal(d.getLog().length, 3);
  d.saveLog([]);
  assert.equal(await d.clearActivityLog(), false, 'clearing an empty log is a no-op');
});

// ---- The store-account box gate ----
function gateOrder(id, status, paymentStatus, total, amountDue, phone, fee) {
  return {
    clientOrderId: id, id, status, paymentStatus, total, amountDue,
    deliveryFee: fee || 0, missingCostCount: 0, createdAt: '2026-11-20T10:00:00',
    customer: { phone, name: 'عميل ' + id },
    items: [{ productId: 'p1', qty: 1, price: total, subtotal: total, unitCost: 40 }],
  };
}
function setGateFixtures(ctx, orders) {
  vm.runInContext('storeOrders = ' + JSON.stringify(orders) + '; sales = []; customers = [];', ctx);
}

test('box gate: canonical fixtures PASS — box aligned to delivered AND cod_paid on amountDue', () => {
  const ctx = loadModules();
  const d = vm.runInContext('App.diagnostics', ctx);
  const orders = [
    gateOrder('o-new', 'new', 'cod_pending', 100, 100, '01500000001'),
    gateOrder('o-accepted', 'accepted', 'cod_pending', 150, 150, '01500000001'),
    gateOrder('o-preparing', 'preparing', 'cod_pending', 200, 200, '01500000002'),
    gateOrder('o-ready', 'ready', 'cod_pending', 120, 120, '01500000003'),
    gateOrder('o-transit', 'in_transit', 'cod_pending', 180, 180, '01500000004'),
    gateOrder('o-delivered-paid', 'delivered', 'cod_paid', 230, 230, '01500000005'),
    gateOrder('o-delivered-unpaid', 'delivered', 'cod_pending', 130, 130, '01500000006'),
    gateOrder('o-paid-undelivered', 'new', 'cod_paid', 90, 90, '01500000007'),
    gateOrder('o-fee', 'delivered', 'cod_paid', 230, 260, '01500000008', 30),
    gateOrder('o-cancelled', 'cancelled', 'cod_pending', 500, 500, '01500000009'),
    gateOrder('o-expired', 'expired', 'cod_pending', 400, 400, '01500000010'),
  ];
  setGateFixtures(ctx, orders);
  const gate = d.compareStoreGate(StoreFB.computeStoreProfit, []);
  assert.equal(gate.mirrorOk, true, 'the AND/amountDue mirror reproduces the box revenue exactly');
  assert.equal(gate.pass, true, 'the gate must PASS on canonical fixtures once the box is aligned: ' + JSON.stringify(gate.checks));
  const byMetric = {};
  gate.checks.forEach((c) => { byMetric[c.metric] = c; });
  assert.equal(byMetric['realised-count'].unified, 2, 'unified realised = delivered AND cod_paid');
  assert.equal(byMetric['realised-count'].box, 2, 'box realised = delivered AND cod_paid');
  assert.equal(byMetric['realised-count'].console, 2);
  assert.equal(byMetric['realised-count'].pass, true);
  assert.equal(byMetric['realised-revenue'].unified, 490, 'unified revenue = Σ amountDue');
  assert.equal(byMetric['realised-revenue'].box, 490, 'box revenue = Σ amountDue over the AND set');
  assert.equal(byMetric['realised-revenue'].console, 490);
  assert.equal(byMetric['realised-revenue'].pass, true);
  assert.equal(byMetric['booked-count'].unified, 9);
  assert.equal(byMetric['booked-count'].console, 9);
  assert.equal(byMetric['booked-count'].pass, true);
  assert.equal(byMetric['booked-revenue'].unified, 1460);
  assert.equal(byMetric['booked-revenue'].console, 1460);
  assert.equal(byMetric['booked-revenue'].pass, true);
  assert.equal(byMetric.customers.unified, 8);
  assert.equal(byMetric.customers.console, 8);
  assert.equal(byMetric.customers.pass, true);
});

test('box gate: fixtures where delivered ⟺ paid and no fee PASS', () => {
  const ctx = loadModules();
  const d = vm.runInContext('App.diagnostics', ctx);
  setGateFixtures(ctx, [
    gateOrder('o1', 'delivered', 'cod_paid', 100, 100, '01500000001'),
    gateOrder('o2', 'new', 'cod_pending', 50, 50, '01500000002'),
    gateOrder('o3', 'cancelled', 'cod_pending', 500, 500, '01500000003'),
  ]);
  const gate = d.compareStoreGate(StoreFB.computeStoreProfit, []);
  assert.equal(gate.pass, true, 'when the definitions agree the gate passes: ' + JSON.stringify(gate.checks.map((c) => c.metric + '=' + c.pass)));
  gate.checks.forEach((c) => assert.equal(c.pass, true, c.metric + ' must pass'));
});

// ---- 1.1.8 item 17: the activity log has a 'price' category ----
test('LOG_CATEGORIES includes the price category (item 17)', () => {
  const cats = vm.runInContext('LOG_CATEGORIES', loadModules());
  assert.ok(Array.isArray(cats), 'LOG_CATEGORIES is an array');
  assert.ok(cats.includes('price'), 'price must be a log category, got: ' + cats.join(', '));
  assert.ok(cats.includes('backup') || cats.includes('general'), 'the pre-existing categories are untouched');
});

// ---- 1.1.8 item 5: the mirror gate stays green with a returned order ----
test('box gate: a returned order is excluded on both sides of the mirror', () => {
  const ctx = loadModules();
  const d = vm.runInContext('App.diagnostics', ctx);
  setGateFixtures(ctx, [
    gateOrder('o1', 'delivered', 'cod_paid', 100, 100, '01500000001'),
    gateOrder('o2', 'new', 'cod_pending', 50, 50, '01500000002'),
    gateOrder('o3', 'cancelled', 'cod_pending', 500, 500, '01500000003'),
    gateOrder('o4', 'returned', 'cod_paid', 700, 700, '01500000004'),
  ]);
  const gate = d.compareStoreGate(StoreFB.computeStoreProfit, []);
  assert.equal(gate.pass, true, 'a returned order must not break the gate: ' + JSON.stringify(gate.checks.map((c) => c.metric + '=' + c.pass)));
  const byMetric = {};
  gate.checks.forEach((c) => { byMetric[c.metric] = c; });
  assert.equal(byMetric['booked-count'].unified, 2, 'booked counts only live orders');
  assert.equal(byMetric['booked-count'].console, 2);
  assert.equal(byMetric['booked-revenue'].unified, 150);
  assert.equal(byMetric['booked-revenue'].console, 150);
  assert.equal(byMetric.customers.unified, 3, 'the returned-order customer is still a customer (deriveCustomers keeps it)');
  assert.equal(byMetric.customers.console, 3, 'the console side counts the same population');
});
