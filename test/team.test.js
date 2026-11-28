// 1.1.6 Step 0: team lives in js/team.js — the App.team namespace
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
  // Element registry: tests place stub elements here by id, and
  // getElementById / $ resolve them (the real DOM lookup in the app).
  const els = {};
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
    // core.js helpers (not loaded here) used by team.js.
    $: (id) => document.getElementById(id),
    uid: () => 'test-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    escHtml: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    icOrDot: () => '',
    es: (ico, text) => text,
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

test('team.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'team.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/team.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('App.team exists with its named functions after load', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  assert.equal(typeof team, 'object', 'App.team must exist');
  for (const fn of ['render', 'resolvePermissions', 'canSee', 'can', 'isOwner', 'setMyPermissions', 'getMyPermissions', 'applyPageVisibility', 'refreshMyPermissions', 'installPermissionRefresh', 'renderTeamForm', 'submitTeamForm', 'loadTeamMemberIntoForm', 'roleLabel', 'allPages', 'allActions']) {
    assert.equal(typeof team[fn], 'function', 'App.team.' + fn + ' must be a function');
  }
});

// ---- 1.1.6 Task 4: permission matrix (every role x every page/action) ----
const ALL_PAGES = ['dashboard', 'sales', 'customers', 'orders', 'incomplete', 'templates', 'feedback', 'website-products', 'website-categories', 'website-homepage', 'website-preview', 'purchases', 'suppliers', 'inventory', 'returns', 'profits', 'expenses', 'settings', 'team', 'activitylog'];
const ALL_ACTIONS = ['orders.view', 'orders.changeStatus', 'orders.notes', 'products.edit', 'inventory.editPrice', 'cost.view', 'cost.edit'];

test('permission matrix: owner and admin see every page and action; only the owner sees the quota view', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  for (const role of ['owner', 'admin']) {
    const p = team.resolvePermissions({ role, email: role + '@store.test' });
    assert.equal(p.pages.slice().sort().join(','), ALL_PAGES.slice().sort().join(','), role + ' pages');
    assert.equal(p.actions.slice().sort().join(','), ALL_ACTIONS.slice().sort().join(','), role + ' actions');
  }
  assert.equal(team.resolvePermissions({ role: 'owner' }).quotaView, true);
  assert.equal(team.resolvePermissions({ role: 'admin' }).quotaView, false);
});

test('permission matrix: sales-manager pages/actions (cost column visible, cost edit denied, no team/settings/activity log)', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  const p = team.resolvePermissions({ role: 'sales-manager', email: 'sm-new@store.test' });
  assert.equal(p.pages.slice().sort().join(','), ['dashboard', 'orders', 'inventory', 'sales', 'customers', 'suppliers', 'returns', 'expenses', 'incomplete', 'feedback', 'profits'].sort().join(','));
  assert.equal(p.actions.slice().sort().join(','), ['orders.view', 'orders.changeStatus', 'orders.notes', 'products.edit', 'inventory.editPrice', 'cost.view'].sort().join(','));
  assert.equal(p.quotaView, false);
  // can() is fail-open until a member is resolved (tested below).
});

test('permission matrix: customer-replies sees orders/customers/incomplete/feedback only, no cost column', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  const p = team.resolvePermissions({ role: 'customer-replies', email: 'cr@store.test' });
  assert.equal(p.pages.slice().sort().join(','), ['orders', 'customers', 'incomplete', 'feedback'].sort().join(','));
  assert.equal(p.actions.slice().sort().join(','), ['orders.view', 'orders.notes'].sort().join(','));
  assert.equal(p.quotaView, false);
});

test('resolvePermissions: picks override role defaults; unknown role is the most restrictive; legacy manager reads as sales-manager', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  const picked = team.resolvePermissions({ role: 'sales-manager', email: 'sm@store.test', permissions: { pages: ['orders'], actions: ['orders.view'] } });
  assert.equal(picked.pages.join(','), 'orders');
  assert.equal(picked.actions.join(','), 'orders.view');
  const unknown = team.resolvePermissions({ role: 'driver', email: 'd@store.test' });
  assert.equal(unknown.pages.slice().sort().join(','), ['orders', 'customers', 'incomplete', 'feedback'].sort().join(','));
  const legacy = team.resolvePermissions({ role: 'manager', email: 'm@store.test' });
  assert.equal(legacy.role, 'sales-manager');
  // A new sales-manager with no picks gets the role defaults, not everything.
  const fresh = team.resolvePermissions({ role: 'sales-manager', email: 'new@store.test' });
  assert.ok(!fresh.pages.includes('settings') && !fresh.pages.includes('team'));
});

test('resolvePermissions: the two named existing accounts keep full access until the owner sets picks', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  // mhamed, the backup manager, has no picks yet: default-allow.
  const mhamed = team.resolvePermissions({ role: 'sales-manager', email: 'ma46701564@gmail.com' });
  assert.equal(mhamed.pages.slice().sort().join(','), ALL_PAGES.slice().sort().join(','));
  assert.equal(mhamed.actions.slice().sort().join(','), ALL_ACTIONS.slice().sort().join(','));
  // Once the owner sets picks, the picks win — even for mhamed.
  const picked = team.resolvePermissions({ role: 'sales-manager', email: 'ma46701564@gmail.com', permissions: { pages: ['orders'], actions: ['orders.view'] } });
  assert.equal(picked.pages.join(','), 'orders');
  // Owner/admin ignore picks: always everything.
  const adminPicked = team.resolvePermissions({ role: 'admin', email: 'a@store.test', permissions: { pages: ['orders'], actions: [] } });
  assert.equal(adminPicked.pages.slice().sort().join(','), ALL_PAGES.slice().sort().join(','));
});

test('can/canSee: unresolved member is fail-open (pre-sign-in); resolved member is enforced', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  assert.equal(team.canSee('settings'), true, 'no member resolved yet — the login screen is the gate');
  assert.equal(team.can('cost.edit'), true);
  team.setMyPermissions({ role: 'customer-replies', email: 'cr@store.test' });
  assert.equal(team.canSee('orders'), true);
  assert.equal(team.canSee('settings'), false);
  assert.equal(team.canSee('team'), false);
  assert.equal(team.can('cost.view'), false, 'the cost column is hidden for customer-replies');
  assert.equal(team.can('orders.view'), true);
  assert.equal(team.isOwner(), false);
  team.setMyPermissions({ role: 'owner', email: 'o@store.test' });
  assert.equal(team.isOwner(), true);
  assert.equal(team.canSee('activitylog'), true);
});

test('applyPageVisibility: denied nav items are hidden, allowed ones stay', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  const items = ALL_PAGES.map((p) => ({ dataset: { p }, style: {} }));
  ctx.document.querySelectorAll = (sel) => (sel === '.ni' ? items : []);
  team.setMyPermissions({ role: 'customer-replies', email: 'cr@store.test' });
  team.applyPageVisibility();
  const hidden = items.filter((i) => i.style.display === 'none').map((i) => i.dataset.p).sort();
  const shown = items.filter((i) => i.style.display !== 'none').map((i) => i.dataset.p).sort();
  assert.deepEqual(shown, ['customers', 'feedback', 'incomplete', 'orders']);
  assert.ok(hidden.includes('settings') && hidden.includes('team') && hidden.includes('profits'));
});

test('rTeam: the four roles render their Arabic labels', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  ctx._els.teamList = ctx._makeEl();
  vm.runInContext(`teamMembers = [
    { name: 'المالك', email: 'o@x', phone: '', role: 'owner' },
    { name: 'أدمن', email: 'a@x', phone: '', role: 'admin' },
    { name: 'مدير', email: 's@x', phone: '', role: 'sales-manager' },
    { name: 'ردود', email: 'c@x', phone: '', role: 'customer-replies' },
    { name: 'قديم', email: 'm@x', phone: '', role: 'manager' },
  ]; teamDenied = false;`, ctx);
  team.render();
  const html = ctx._els.teamList.innerHTML;
  assert.ok(html.includes('مالك'), 'owner label, got: ' + html);
  assert.ok(html.includes('أدمن'));
  assert.ok(html.includes('مدير مبيعات'), 'sales-manager label');
  assert.ok(html.includes('الرد على العملاء'), 'customer-replies label');
  assert.ok(html.includes('مدير مبيعات'), 'legacy manager renders as sales-manager');
});

// ---- 1.1.6 Task 4: team form ----
function seedTeamForm(ctx, overrides) {
  const els = ctx._els;
  const set = (id, value) => { els[id] = ctx._makeEl(); els[id].value = value; };
  set('tfName', 'أحمد');
  set('tfEmail', 'ahmed@store.test');
  set('tfUid', 'uid-ahmed');
  set('tfRole', 'sales-manager');
  for (const p of ALL_PAGES) { els['tfPage_' + p] = ctx._makeEl(); els['tfPage_' + p].checked = ['orders', 'customers'].includes(p); }
  for (const a of ALL_ACTIONS) { els['tfAction_' + a] = ctx._makeEl(); els['tfAction_' + a].checked = ['orders.view'].includes(a); }
  Object.assign(els, overrides || {});
}

function signedInWorld(ctx) {
  ctx.window.StoreFB = {
    state: { connected: true, user: { uid: 'uid-owner', email: 'owner@store.test' }, role: 'owner' },
    setAdminProfile: async () => ({ saved: true }),
    getAdminDoc: async () => null,
  };
  vm.runInContext(`teamMembers = [{ id: 'uid-owner', name: 'المالك', email: 'owner@store.test', role: 'owner' }];`, ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "owner@store.test" })', ctx);
}

test('submitTeamForm: a valid submit enqueues the role-edit, saves the profile, and updates the list optimistically', async () => {
  const ctx = loadModules();
  signedInWorld(ctx);
  seedTeamForm(ctx);
  const team = vm.runInContext('App.team', ctx);
  const res = await team.submitTeamForm();
  assert.equal(res.ok, true, 'submit succeeds, got: ' + JSON.stringify(res));
  const outbox = vm.runInContext('storeCache.outbox', ctx);
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].kind, 'role-edit');
  assert.equal(outbox[0].uid, 'uid-ahmed');
  assert.equal(outbox[0].role, 'sales-manager');
  assert.equal(outbox[0].pages.slice().sort().join(','), 'customers,orders');
  assert.equal(outbox[0].actions.join(','), 'orders.view');
  assert.equal(outbox[0].name, 'أحمد');
  const members = vm.runInContext('teamMembers', ctx);
  const added = members.find((m) => m.id === 'uid-ahmed');
  assert.ok(added, 'the member shows in the list immediately');
  assert.equal(added.role, 'sales-manager');
});

test('submitTeamForm: missing UID, missing email, and signed-out mid-flow all refuse without enqueueing', async () => {
  const ctx = loadModules();
  signedInWorld(ctx);
  const team = vm.runInContext('App.team', ctx);
  seedTeamForm(ctx, { tfUid: Object.assign(ctx._makeEl(), { value: '' }) });
  const noUid = await team.submitTeamForm();
  assert.equal(noUid.ok, false);
  assert.ok(noUid.error.includes('UID'), 'the error names the missing UID');
  seedTeamForm(ctx, { tfEmail: Object.assign(ctx._makeEl(), { value: '' }) });
  const noEmail = await team.submitTeamForm();
  assert.equal(noEmail.ok, false);
  assert.equal(vm.runInContext('storeCache ? storeCache.outbox.length : 0', ctx), 0, 'nothing enqueued on a refused submit');
  seedTeamForm(ctx);
  ctx.window.StoreFB = { state: { connected: false, user: null } };
  const signedOut = await team.submitTeamForm();
  assert.equal(signedOut.ok, false);
  assert.ok(signedOut.error.includes('سجّل دخول'), 'signed out mid-flow refuses');
  assert.equal(vm.runInContext('storeCache ? storeCache.outbox.length : 0', ctx), 0);
});

test('loadTeamMemberIntoForm: an existing member fills the form (edit mode); a missing UID reports create mode', async () => {
  const ctx = loadModules();
  signedInWorld(ctx);
  ctx.window.StoreFB.getAdminDoc = async (uid) => (uid === 'uid-ahmed'
    ? { id: 'uid-ahmed', name: 'أحمد', email: 'ahmed@store.test', role: 'sales-manager', permissions: { pages: ['orders'], actions: ['orders.view'] } }
    : null);
  seedTeamForm(ctx, { tfUid: Object.assign(ctx._makeEl(), { value: 'uid-ahmed' }) });
  const team = vm.runInContext('App.team', ctx);
  const found = await team.loadTeamMemberIntoForm();
  assert.equal(found.ok, true);
  assert.equal(found.mode, 'edit');
  assert.equal(ctx._els.tfName.value, 'أحمد');
  assert.equal(ctx._els.tfRole.value, 'sales-manager');
  assert.equal(ctx._els.tfPage_orders.checked, true);
  assert.equal(ctx._els.tfPage_settings.checked, false);
  seedTeamForm(ctx, { tfUid: Object.assign(ctx._makeEl(), { value: 'uid-ghost' }) });
  const missing = await team.loadTeamMemberIntoForm();
  assert.equal(missing.ok, true);
  assert.equal(missing.mode, 'create');
});
