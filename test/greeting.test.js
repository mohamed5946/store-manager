// 1.1.7 Phase 1: the daily-summary greeting shows the member's display
// name (never the email) via the shared getDisplayName() accessor,
// consumed by all three call sites (sidebar chip, account modal,
// greeting). storeIdentity() is untouched, so the activity log still
// records the email.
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
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'today-tasks', 'auth', 'shortcuts', 'updates', 'core'];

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
    remove() {}, click() {}, focus() { this._focused = true; }, blur() { this._focused = false; }, closest() { return null; },
  });
  // getElementById returns the SAME stub per id, so tests can read
  // back what the code wrote (dailySummaryContent.innerHTML, accName).
  const els = {};
  const document = {
    getElementById: (id) => (els[id] || (els[id] = makeEl())),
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
  return { ctx, els, store };
}

function loadModules() {
  const w = makeWorld();
  for (const m of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, w.ctx, { filename: 'js/' + m + '.js' });
  }
  return w;
}

const EMAIL = 'ma4670156@gmail.com';

function signIn(w, email) {
  w.ctx.window.StoreFB = { state: { connected: true, user: { email } } };
}

function seedProfile(w, email, name, phone) {
  vm.runInContext(
    `localStorage.setItem('sb_profile_${email}', JSON.stringify({name:${JSON.stringify(name)},phone:${JSON.stringify(phone || '')}}));`,
    w.ctx);
}

test('auth.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'auth.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/auth.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('getDisplayName: profile name when set, محمد default when not — never the email', () => {
  const w = loadModules();
  const auth = vm.runInContext('App.auth', w.ctx);
  assert.equal(typeof auth.getDisplayName, 'function', 'App.auth.getDisplayName must exist');
  seedProfile(w, EMAIL, 'أحمد', '0155');
  assert.equal(auth.getDisplayName(EMAIL), 'أحمد');
  const w2 = loadModules();
  const auth2 = vm.runInContext('App.auth', w2.ctx);
  assert.equal(auth2.getDisplayName(EMAIL), 'محمد', 'no profile → محمد default');
  assert.equal(auth2.getDisplayName(''), 'محمد', 'signed out (empty email) → محمد default');
  assert.notEqual(auth2.getDisplayName(EMAIL), EMAIL, 'the fallback is never the email');
});

test('renderStoreUserCard + openAccountM use the same name', () => {
  const w = loadModules();
  const auth = vm.runInContext('App.auth', w.ctx);
  signIn(w, EMAIL);
  seedProfile(w, EMAIL, 'أحمد', '01557887719');
  auth.renderStoreUserCard();
  assert.equal(w.els.sbUserName.textContent, 'أحمد');
  assert.equal(w.els.sbUserAv.textContent, 'أ');
  assert.equal(w.els.sbUserPhone.textContent, '01557887719');
  auth.openAccountModal();
  assert.equal(w.els.accName.value, 'أحمد');
  assert.equal(w.els.accEmail.value, EMAIL, 'the account modal still shows the email in its own field');

  const w2 = loadModules();
  const auth2 = vm.runInContext('App.auth', w2.ctx);
  signIn(w2, EMAIL);
  auth2.renderStoreUserCard();
  assert.equal(w2.els.sbUserName.textContent, 'محمد', 'no profile → محمد in the sidebar');
  assert.equal(w2.els.sbUserAv.textContent, 'م');
  auth2.openAccountModal();
  assert.equal(w2.els.accName.value, 'محمد', 'no profile → محمد in the account modal');
});

test('showDailySummary greets by profile name, never by email', () => {
  const w = loadModules();
  const auth = vm.runInContext('App.auth', w.ctx);
  signIn(w, EMAIL);
  seedProfile(w, EMAIL, 'أحمد', '');
  auth.showDailySummary();
  const html = w.els.dailySummaryContent.innerHTML;
  assert.ok(html.includes('مرحباً'), 'greeting line present, got: ' + html.slice(0, 200));
  assert.ok(html.includes('أحمد'), 'profile name in the greeting, got: ' + html.slice(0, 200));
  assert.ok(!html.includes(EMAIL), 'the email must not appear in the greeting');

  const w2 = loadModules();
  const auth2 = vm.runInContext('App.auth', w2.ctx);
  signIn(w2, EMAIL);
  auth2.showDailySummary();
  const html2 = w2.els.dailySummaryContent.innerHTML;
  assert.ok(html2.includes('محمد'), 'no profile → محمد default in the greeting');
  assert.ok(!html2.includes(EMAIL), 'the email must not appear in the greeting');

  // Signed out: no StoreFB user at all → still محمد, never blank.
  const w3 = loadModules();
  const auth3 = vm.runInContext('App.auth', w3.ctx);
  auth3.showDailySummary();
  assert.ok(w3.els.dailySummaryContent.innerHTML.includes('محمد'), 'signed out → محمد default');
});

test('showDailySummary escapes a user-typed name', () => {
  const w = loadModules();
  const auth = vm.runInContext('App.auth', w.ctx);
  signIn(w, EMAIL);
  seedProfile(w, EMAIL, '<b>أحمد</b>', '');
  auth.showDailySummary();
  const html = w.els.dailySummaryContent.innerHTML;
  assert.ok(!html.includes('<b>أحمد</b>'), 'raw HTML from the name must not reach the modal');
  assert.ok(html.includes('&lt;b&gt;'), 'the name is escaped, got: ' + html.slice(0, 200));
});

test('storeIdentity() still returns the email (activity log unchanged)', () => {
  const w = loadModules();
  signIn(w, EMAIL);
  seedProfile(w, EMAIL, 'أحمد', '');
  const idn = vm.runInContext('storeIdentity()', w.ctx);
  assert.equal(idn && idn.user, EMAIL, 'storeIdentity keeps the email for the log');
});

// 1.1.8 item 8: the start button is the modal's default action —
// focused on open, so Enter closes the summary without a mouse.
test('showDailySummary focuses the "ابدأ العمل" button on open (item 8)', () => {
  const w = loadModules();
  const auth = vm.runInContext('App.auth', w.ctx);
  signIn(w, EMAIL);
  seedProfile(w, EMAIL, 'أحمد', '');
  auth.showDailySummary();
  assert.equal(w.els.dailyStartBtn._focused, true, 'dailyStartBtn.focus() runs after render');
});

test('closeDailySummary returns focus to the page (item 8, N2)', () => {
  const w = loadModules();
  const auth = vm.runInContext('App.auth', w.ctx);
  signIn(w, EMAIL);
  seedProfile(w, EMAIL, 'أحمد', '');
  auth.showDailySummary();
  const btn = w.els.dailyStartBtn;
  assert.equal(btn._focused, true);
  w.ctx.document.activeElement = btn;
  auth.closeDailySummary();
  assert.equal(btn._focused, false, 'the button is blurred on close');
});

// 1.1.8 item 15: the three summary rows are task rows with counts
// and links — no duplicated numbers.
test('showDailySummary renders three actionable task rows with counts (item 15)', () => {
  const w = loadModules();
  const auth = vm.runInContext('App.auth', w.ctx);
  const core = vm.runInContext('App.core', w.ctx);
  signIn(w, EMAIL);
  seedProfile(w, EMAIL, 'أحمد', '');
  core.setProducts([{ id: 'p1', name: 'لمبة', stock: 1, price: 50 }]);
  core.setSales([{ id: 's1', customerName: 'أحمد', total: 100, payStatus: 'unpaid', date: new Date().toISOString() }]);
  vm.runInContext('storeDrafts = ' + JSON.stringify([{ name: 'منى', phone: '01012345678', cart: [{ productId: 'p1', qty: 1 }] }]), w.ctx);
  vm.runInContext('draftsKnown = true', w.ctx);
  auth.showDailySummary();
  const html = w.els.dailySummaryContent.innerHTML;
  assert.ok(html.includes('<button type="button" data-task="lowStock"'), 'low stock is a real button row');
  assert.ok(html.includes('1 منتج'), 'low-stock count in the row');
  assert.ok(html.includes('<button type="button" data-task="debts"'), 'debts is a real button row');
  assert.ok(html.includes('1 فاتورة'), 'debts count in the row');
  assert.ok(html.includes('<button type="button" data-task="incomplete"'), 'incomplete is a real button row');
  assert.ok(html.includes('1 طلب'), 'incomplete count in the row');
  assert.ok(html.includes('data-eh-click="goTodayTask" data-a0="lowStock"'), 'low-stock row links on');
  assert.ok(html.includes('data-eh-click="goTodayTask" data-a0="debts"'), 'debts row links on');
  assert.ok(html.includes('data-eh-click="goTodayTask" data-a0="incomplete"'), 'incomplete row links on');
});

test('offline: the incomplete row shows "—" and stays disabled, never 0 (item 15, M8)', () => {
  const w = loadModules();
  const auth = vm.runInContext('App.auth', w.ctx);
  const core = vm.runInContext('App.core', w.ctx);
  signIn(w, EMAIL);
  seedProfile(w, EMAIL, 'أحمد', '');
  core.setProducts([{ id: 'p1', name: 'لمبة', stock: 1, price: 50 }]);
  // draftsKnown stays false: the drafts never arrived (offline boot).
  auth.showDailySummary();
  const html = w.els.dailySummaryContent.innerHTML;
  assert.ok(html.includes('data-task="incomplete"'), 'the incomplete row still renders');
  assert.ok(html.includes('—'), 'unknown count shows as "—", never 0');
  assert.ok(html.includes('غير متصل — العدد مش معروف'), 'the offline note explains it');
  assert.ok(html.includes('disabled'), 'the row is disabled: nav(incomplete) refuses offline');
  assert.ok(!html.includes('كل شيء على ما يرام'), 'an unknown count must not read as "all clear"');
});

test('all-clear row when all four inputs are known-zero (item 15, N8)', () => {
  const w = loadModules();
  const auth = vm.runInContext('App.auth', w.ctx);
  signIn(w, EMAIL);
  seedProfile(w, EMAIL, 'أحمد', '');
  vm.runInContext('draftsKnown = true', w.ctx);
  auth.showDailySummary();
  assert.ok(w.els.dailySummaryContent.innerHTML.includes('كل شيء على ما يرام'), 'empty + known-zero incomplete → all-clear');
});
