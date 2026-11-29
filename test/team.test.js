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
  for (const fn of ['render', 'resolvePermissions', 'canSee', 'can', 'isOwner', 'isAdmin', 'canEditMember', 'setMyPermissions', 'getMyPermissions', 'applyPageVisibility', 'refreshMyPermissions', 'installPermissionRefresh', 'renderTeamForm', 'submitTeamForm', 'loadTeamMemberIntoForm', 'roleLabel', 'allPages', 'allActions']) {
    assert.equal(typeof team[fn], 'function', 'App.team.' + fn + ' must be a function');
  }
});

// ---- Permission matrix (every role x every page/action) ----
const ALL_PAGES = ['dashboard', 'sales', 'customers', 'orders', 'incomplete', 'templates', 'feedback', 'website-products', 'website-categories', 'website-homepage', 'website-preview', 'purchases', 'suppliers', 'inventory', 'returns', 'profits', 'debts', 'expenses', 'settings', 'updates', 'team', 'activitylog', 'shortcuts'];
const ALL_ACTIONS = ['orders.view', 'orders.changeStatus', 'orders.notes', 'orders.delete', 'products.edit', 'inventory.editPrice', 'cost.view', 'cost.edit', 'debts.collect']; // 1.1.8 item 6 adds orders.delete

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
  // D8: role defaults are the Team form's pre-checked starting values,
  // not a runtime fallback — a member with no picks is denied (see the
  // D8 test below), so the matrix case passes the defaults as picks.
  const p = team.resolvePermissions({ role: 'sales-manager', email: 'sm-new@store.test', permissions: { pages: ['dashboard', 'orders', 'inventory', 'sales', 'customers', 'suppliers', 'returns', 'expenses', 'incomplete', 'feedback', 'profits'], actions: ['orders.view', 'orders.changeStatus', 'orders.notes', 'products.edit', 'inventory.editPrice', 'cost.view'] } });
  // 1.1.8 item 14: the shortcuts carve-out appends 'shortcuts' to
  // every member's pages, picks or not — the reference page is never
  // denied.
  assert.equal(p.pages.slice().sort().join(','), ['dashboard', 'orders', 'inventory', 'sales', 'customers', 'suppliers', 'returns', 'expenses', 'incomplete', 'feedback', 'profits', 'shortcuts'].sort().join(','));
  assert.equal(p.actions.slice().sort().join(','), ['orders.view', 'orders.changeStatus', 'orders.notes', 'products.edit', 'inventory.editPrice', 'cost.view'].sort().join(','));
  assert.equal(p.quotaView, false);
  // can() is fail-open until a member is resolved (tested below).
});

test('permission matrix: customer-replies sees orders/customers/incomplete/feedback only, no cost column', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  // D8: same as the sales-manager matrix case — defaults as picks.
  const p = team.resolvePermissions({ role: 'customer-replies', email: 'cr@store.test', permissions: { pages: ['orders', 'customers', 'incomplete', 'feedback'], actions: ['orders.view', 'orders.notes'] } });
  assert.equal(p.pages.slice().sort().join(','), ['orders', 'customers', 'incomplete', 'feedback', 'shortcuts'].sort().join(','));
  assert.equal(p.actions.slice().sort().join(','), ['orders.view', 'orders.notes'].sort().join(','));
  assert.equal(p.quotaView, false);
});

test('resolvePermissions: picks override role defaults; unknown role is the most restrictive; legacy manager reads as sales-manager', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  const picked = team.resolvePermissions({ role: 'sales-manager', email: 'sm@store.test', permissions: { pages: ['orders'], actions: ['orders.view'] } });
  assert.equal(picked.pages.join(','), 'orders,shortcuts');
  assert.equal(picked.actions.join(','), 'orders.view');
  const unknown = team.resolvePermissions({ role: 'driver', email: 'd@store.test' });
  assert.equal(unknown.pages.join(','), 'shortcuts', 'D8: an unknown role with no picks is denied everything except the shortcuts reference page');
  assert.equal(unknown.actions.length, 0);
  const legacy = team.resolvePermissions({ role: 'manager', email: 'm@store.test' });
  assert.equal(legacy.role, 'sales-manager');
  assert.equal(legacy.pages.join(','), 'shortcuts', 'D8: legacy manager with no picks is denied too, except shortcuts');
  // D8: a new sales-manager with no picks gets DENY, not the role
  // defaults (the defaults live in the Team form's pre-checked boxes).
  const fresh = team.resolvePermissions({ role: 'sales-manager', email: 'new@store.test' });
  assert.equal(fresh.pages.join(','), 'shortcuts');
  assert.equal(fresh.actions.length, 0);
});

test('D8/D9: named no-picks accounts keep full access; the DeliveryFlow admin email does not', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  // D9: the store owner is ma4670156@gmail.com — NOT ma46701563,
  // which is the DeliveryFlow admin account.
  const owner = team.resolvePermissions({ role: 'sales-manager', email: 'ma4670156@gmail.com' });
  assert.equal(owner.pages.slice().sort().join(','), ALL_PAGES.slice().sort().join(','), 'owner email, no picks → full access');
  assert.equal(owner.actions.slice().sort().join(','), ALL_ACTIONS.slice().sort().join(','));
  const mhamed = team.resolvePermissions({ role: 'sales-manager', email: 'ma46701564@gmail.com' });
  assert.equal(mhamed.pages.slice().sort().join(','), ALL_PAGES.slice().sort().join(','), 'mhamed, no picks → full access');
  const flow = team.resolvePermissions({ role: 'sales-manager', email: 'ma46701563@gmail.com' });
  assert.equal(flow.pages.join(','), 'shortcuts', 'the DeliveryFlow admin account is not a named store account — shortcuts only');
  assert.equal(flow.actions.length, 0);
  const stranger = team.resolvePermissions({ role: 'sales-manager', email: 'someone@store.test' });
  assert.equal(stranger.pages.join(','), 'shortcuts', 'non-named, no picks → DENY, except shortcuts');
  assert.equal(stranger.actions.length, 0);
  // Partial picks: the set list wins, the unset list is denied —
  // no role-default fallback for the missing half either.
  const partial = team.resolvePermissions({ role: 'sales-manager', email: 'someone@store.test', permissions: { pages: ['orders'] } });
  assert.equal(partial.pages.join(','), 'orders,shortcuts');
  assert.equal(partial.actions.length, 0);
  // Case-insensitive email match for the named accounts.
  const upper = team.resolvePermissions({ role: 'sales-manager', email: 'MA4670156@GMAIL.COM' });
  assert.equal(upper.pages.length, ALL_PAGES.length);
});

test('D8: role defaults are the Team form pre-checked values (syncTeamFormPicks)', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  seedTeamForm(ctx);
  vm.runInContext(`$('tfRole').value = 'sales-manager';`, ctx);
  team.syncTeamFormPicks();
  const checkedPages = ALL_PAGES.filter((p) => ctx._els['tfPage_' + p].checked).sort();
  const checkedActions = ALL_ACTIONS.filter((a) => ctx._els['tfAction_' + a].checked).sort();
  assert.deepEqual(checkedPages, ['customers', 'dashboard', 'debts', 'expenses', 'feedback', 'incomplete', 'inventory', 'orders', 'profits', 'returns', 'sales', 'suppliers']);
  assert.deepEqual(checkedActions, ['cost.view', 'debts.collect', 'inventory.editPrice', 'orders.changeStatus', 'orders.notes', 'orders.view', 'products.edit']);
  vm.runInContext(`$('tfRole').value = 'customer-replies';`, ctx);
  team.syncTeamFormPicks();
  assert.deepEqual(ALL_PAGES.filter((p) => ctx._els['tfPage_' + p].checked).sort(), ['customers', 'feedback', 'incomplete', 'orders']);
  assert.deepEqual(ALL_ACTIONS.filter((a) => ctx._els['tfAction_' + a].checked).sort(), ['orders.notes', 'orders.view']);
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
  assert.equal(picked.pages.join(','), 'orders,shortcuts');
  // Owner/admin ignore picks: always everything.
  const adminPicked = team.resolvePermissions({ role: 'admin', email: 'a@store.test', permissions: { pages: ['orders'], actions: [] } });
  assert.equal(adminPicked.pages.slice().sort().join(','), ALL_PAGES.slice().sort().join(','));
});

test('can/canSee: unresolved member is fail-open (pre-sign-in); resolved member is enforced', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  assert.equal(team.canSee('settings'), true, 'no member resolved yet — the login screen is the gate');
  assert.equal(team.can('cost.edit'), true);
  team.setMyPermissions({ role: 'customer-replies', email: 'cr@store.test', permissions: { pages: ['orders', 'customers', 'incomplete', 'feedback'], actions: ['orders.view', 'orders.notes'] } });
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
  team.setMyPermissions({ role: 'customer-replies', email: 'cr@store.test', permissions: { pages: ['orders', 'customers', 'incomplete', 'feedback'], actions: ['orders.view', 'orders.notes'] } });
  team.applyPageVisibility();
  const hidden = items.filter((i) => i.style.display === 'none').map((i) => i.dataset.p).sort();
  const shown = items.filter((i) => i.style.display !== 'none').map((i) => i.dataset.p).sort();
  assert.deepEqual(shown, ['customers', 'feedback', 'incomplete', 'orders', 'shortcuts']);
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

// ---- Team form ----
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

test('submitTeamForm: a valid submit enqueues the whole member record and updates the list optimistically', async () => {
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
  assert.equal(outbox[0].email, 'ahmed@store.test');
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

test('submitTeamForm: the whole submit goes through the outbox — no direct profile write', async () => {
  const ctx = loadModules();
  signedInWorld(ctx);
  seedTeamForm(ctx);
  let directCalls = 0;
  ctx.window.StoreFB.setAdminProfile = async () => { directCalls++; return { saved: true }; };
  const team = vm.runInContext('App.team', ctx);
  const res = await team.submitTeamForm();
  assert.equal(res.ok, true, 'submit succeeds, got: ' + JSON.stringify(res));
  assert.equal(directCalls, 0, 'name/email must NOT go direct — the outbox entry carries them');
  const outbox = vm.runInContext('storeCache.outbox', ctx);
  assert.equal(outbox.length, 1, 'exactly one outbox entry carries the whole submit');
  assert.equal(outbox[0].kind, 'role-edit');
  assert.equal(outbox[0].name, 'أحمد');
  assert.equal(outbox[0].email, 'ahmed@store.test');
  assert.equal(outbox[0].role, 'sales-manager');
});

// ---- 1.1.6 fix round, N1: the Team page says in plain language
// that page permissions hide pages inside the app but do not block
// data access for old app versions — update the app to enforce them.
test('rTeam: the page-permissions limitation notice shows in plain language', () => {
  const ctx = loadModules();
  const registry = {};
  ctx.document.createElement = () => {
    const el = ctx._makeEl();
    Object.defineProperty(el, 'id', {
      get() { return el._id; },
      set(v) { el._id = v; if (v) registry[v] = el; },
    });
    return el;
  };
  const page = ctx._makeEl();
  page.querySelector = () => null; // no table card: the notice appends to the page
  page.appendChild = () => {};
  page.insertBefore = () => {};
  ctx._els['pg-team'] = page;
  ctx._els.teamList = ctx._makeEl();
  vm.runInContext('App.team.render()', ctx);
  const note = registry.teamLimitNote;
  assert.ok(note, 'rTeam renders the limitation notice');
  assert.ok(note.textContent.includes('بتخفي الصفحات جوه البرنامج'), 'the notice says permissions only hide pages, got: ' + note.textContent);
  assert.ok(note.textContent.includes('نسخة قديمة'), 'the notice says old versions are not blocked, got: ' + note.textContent);
  assert.ok(note.textContent.includes('حدّث'), 'the notice says to update the app, got: ' + note.textContent);
});

// ---- 1.1.7 (d): canEditMember matrix, picks ceiling, .cbx markup,
// read-only load, and the admin submit gates ----
function adminWorld(ctx) {
  ctx.window.StoreFB = {
    state: { connected: true, user: { uid: 'uid-admin', email: 'admin@store.test' }, role: 'admin' },
    setAdminProfile: async () => ({ saved: true }),
    getAdminDoc: async () => null,
  };
  vm.runInContext(`teamMembers = [
    { id: 'uid-owner', name: 'المالك', email: 'owner@store.test', role: 'owner' },
    { id: 'uid-admin', name: 'أدمن', email: 'admin@store.test', role: 'admin' },
    { id: 'uid-sm', name: 'مدير', email: 'sm@store.test', role: 'sales-manager' },
  ];`, ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "admin", email: "admin@store.test" })', ctx);
}

function seedTeamFormHost(ctx) {
  const registry = {};
  ctx.document.createElement = () => {
    const el = ctx._makeEl();
    Object.defineProperty(el, 'id', {
      get() { return el._id; },
      set(v) { el._id = v; if (v) registry[v] = el; },
    });
    return el;
  };
  const page = ctx._makeEl();
  page.querySelector = () => null; // no table card: the host appends to the page
  page.appendChild = () => {};
  page.insertBefore = () => {};
  ctx._els['pg-team'] = page;
  return registry;
}

test('canEditMember matrix: editor x current role x new role x isSelf', () => {
  const ctx = loadModules();
  const team = vm.runInContext('App.team', ctx);
  // [editorRole, targetCurrentRole, targetNewRole, isSelf, expected]
  const cases = [
    ['owner', 'admin', 'admin', false, true],
    ['owner', 'admin', 'sales-manager', false, true],
    ['owner', 'sales-manager', 'customer-replies', false, true],
    ['owner', 'customer-replies', 'customer-replies', false, true],
    ['owner', 'owner', 'owner', false, false], // never another owner
    ['owner', 'owner', 'admin', false, false],
    ['owner', 'owner', 'owner', true, true], // own record, stays owner
    ['owner', 'owner', 'admin', true, false], // self-demotion
    ['owner', 'owner', 'sales-manager', true, false], // self-demotion
    ['admin', 'sales-manager', 'sales-manager', false, true],
    ['admin', 'sales-manager', 'customer-replies', false, true],
    ['admin', 'customer-replies', 'customer-replies', false, true],
    ['admin', 'admin', 'admin', false, false],
    ['admin', 'owner', 'owner', false, false],
    ['admin', 'sales-manager', 'admin', false, false], // promotion hole
    ['admin', 'sales-manager', 'owner', false, false], // promotion hole
    ['admin', 'admin', 'sales-manager', true, false], // admin editing self
    ['admin', 'customer-replies', 'admin', false, false],
    ['sales-manager', 'sales-manager', 'sales-manager', false, false],
    ['sales-manager', 'customer-replies', 'customer-replies', false, false],
    ['customer-replies', 'sales-manager', 'sales-manager', false, false],
    [undefined, 'sales-manager', 'sales-manager', false, false], // deny-by-default
    [null, 'sales-manager', 'sales-manager', false, false],
    ['', 'sales-manager', 'sales-manager', false, false],
    ['superuser', 'sales-manager', 'sales-manager', false, false],
    ['owner', 'admin', 'owner', false, false], // owner may not promote to owner
  ];
  for (const [editor, cur, next, self, expected] of cases) {
    assert.equal(
      team.canEditMember(editor, cur, next, self), expected,
      `canEditMember(${editor}, ${cur}, ${next}, self=${self}) should be ${expected}`);
  }
});

test('teamFormCheckbox renders the .cbx component: all 32 form checkboxes carry class="cbx" and a .cbx-box span', () => {
  const ctx = loadModules();
  const registry = seedTeamFormHost(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('App.team.renderTeamForm()', ctx);
  const host = registry.teamFormHost;
  assert.ok(host, 'the form host renders');
  const html = host.innerHTML;
  assert.equal((html.match(/class="cbx"/g) || []).length, 32, '23 pages + 9 actions, got: ' + html.slice(0, 300));
  assert.equal((html.match(/<span class="cbx-box">✓<\/span>/g) || []).length, 32, 'one .cbx-box per checkbox');
  assert.ok(html.includes('id="tfPage_orders"'), 'checkbox ids survive the markup change');
  assert.ok(html.includes('id="tfPage_updates"'), 'the updates page checkbox renders (1.1.8 item 22)');
  assert.ok(html.includes('id="tfAction_cost.view"'), 'action checkbox ids survive');
  assert.ok(html.includes('id="tfAction_orders.delete"'), 'the orders.delete checkbox renders (1.1.8 item 6)');
});

test('renderTeamForm: an admin sees the form (not empty), with role options limited to sales-manager + customer-replies', () => {
  const ctx = loadModules();
  const registry = seedTeamFormHost(ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "admin", email: "admin@store.test" })', ctx);
  vm.runInContext('App.team.renderTeamForm()', ctx);
  const host = registry.teamFormHost;
  assert.ok(host, 'the form host renders');
  const html = host.innerHTML;
  assert.ok(html.includes('حفظ العضو'), 'the admin sees the form, got: ' + html.slice(0, 200));
  assert.ok(html.includes('value="sales-manager"'), 'sales-manager is offered');
  assert.ok(html.includes('value="customer-replies"'), 'customer-replies is offered');
  assert.ok(!html.includes('value="owner"'), 'owner is not offered to an admin');
  assert.ok(!html.includes('value="admin"'), 'admin is not offered to an admin');
  assert.ok(html.includes('id="tfSaveBtn"'), 'the save button carries its id');
  // The owner still sees all four roles.
  const ctx2 = loadModules();
  const registry2 = seedTeamFormHost(ctx2);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx2);
  vm.runInContext('App.team.renderTeamForm()', ctx2);
  const html2 = registry2.teamFormHost.innerHTML;
  assert.ok(html2.includes('value="owner"') && html2.includes('value="admin"'), 'the owner sees all four roles');
});

test('submitTeamForm: an admin cannot edit an owner or promote a sales-manager; the owner cannot demote himself', async () => {
  const ctx = loadModules();
  adminWorld(ctx);
  const team = vm.runInContext('App.team', ctx);
  // Admin -> owner.
  seedTeamForm(ctx, {
    tfUid: Object.assign(ctx._makeEl(), { value: 'uid-owner' }),
    tfRole: Object.assign(ctx._makeEl(), { value: 'owner' }),
  });
  const r1 = await team.submitTeamForm();
  assert.equal(r1.ok, false, 'admin editing an owner must be refused, got: ' + JSON.stringify(r1));
  assert.equal(vm.runInContext('storeCache ? storeCache.outbox.length : 0', ctx), 0, 'nothing enqueued');
  // Admin promotes a sales-manager to admin.
  seedTeamForm(ctx, {
    tfUid: Object.assign(ctx._makeEl(), { value: 'uid-sm' }),
    tfRole: Object.assign(ctx._makeEl(), { value: 'admin' }),
  });
  const r2 = await team.submitTeamForm();
  assert.equal(r2.ok, false, 'admin promoting to admin must be refused, got: ' + JSON.stringify(r2));
  assert.equal(vm.runInContext('storeCache ? storeCache.outbox.length : 0', ctx), 0, 'nothing enqueued');
  // Owner self-demotion.
  const ctx2 = loadModules();
  signedInWorld(ctx2);
  const team2 = vm.runInContext('App.team', ctx2);
  seedTeamForm(ctx2, {
    tfUid: Object.assign(ctx._makeEl(), { value: 'uid-owner' }),
    tfRole: Object.assign(ctx._makeEl(), { value: 'admin' }),
  });
  const r3 = await team2.submitTeamForm();
  assert.equal(r3.ok, false, 'the owner cannot demote himself, got: ' + JSON.stringify(r3));
  assert.equal(vm.runInContext('storeCache ? storeCache.outbox.length : 0', ctx2), 0, 'nothing enqueued');
  // Owner edits the sales-manager: fine.
  vm.runInContext(`teamMembers.push({ id: 'uid-sm', name: 'مدير', email: 'sm@store.test', role: 'sales-manager' });`, ctx2);
  seedTeamForm(ctx2, {
    tfUid: Object.assign(ctx._makeEl(), { value: 'uid-sm' }),
    tfRole: Object.assign(ctx._makeEl(), { value: 'sales-manager' }),
  });
  const r4 = await team2.submitTeamForm();
  assert.equal(r4.ok, true, 'owner editing a sales-manager must succeed, got: ' + JSON.stringify(r4));
  assert.equal(vm.runInContext('storeCache.outbox.length', ctx2), 1, 'the edit enqueues');
});

test('submitTeamForm: an admin granting picks outside the new role ceiling gets trimmed, not refused; the owner is exempt', async () => {
  const ctx = loadModules();
  adminWorld(ctx);
  seedTeamForm(ctx);
  // Over-check pages/actions beyond the sales-manager defaults.
  for (const p of ['team', 'settings', 'activitylog', 'templates']) ctx._els['tfPage_' + p].checked = true;
  for (const a of ['cost.edit']) ctx._els['tfAction_' + a].checked = true;
  ctx._els.tfRole.value = 'sales-manager';
  const team = vm.runInContext('App.team', ctx);
  const res = await team.submitTeamForm();
  assert.equal(res.ok, true, 'the admin submit still succeeds, got: ' + JSON.stringify(res));
  const outbox = vm.runInContext('storeCache.outbox', ctx);
  assert.equal(outbox.length, 1);
  const sent = outbox[0];
  for (const p of ['team', 'settings', 'activitylog', 'templates']) {
    assert.ok(!sent.pages.includes(p), 'page ' + p + ' is trimmed to the ceiling, got: ' + sent.pages.join(','));
  }
  assert.ok(!sent.actions.includes('cost.edit'), 'cost.edit is trimmed to the ceiling');
  assert.ok(sent.pages.includes('orders') && sent.pages.includes('customers'), 'in-ceiling picks survive the trim');
  // The owner is exempt: the same over-checked form keeps everything.
  const ctx2 = loadModules();
  signedInWorld(ctx2);
  seedTeamForm(ctx2);
  for (const p of ['team', 'settings', 'activitylog', 'templates']) ctx2._els['tfPage_' + p].checked = true;
  for (const a of ['cost.edit']) ctx2._els['tfAction_' + a].checked = true;
  ctx2._els.tfRole.value = 'sales-manager';
  const team2 = vm.runInContext('App.team', ctx2);
  const res2 = await team2.submitTeamForm();
  assert.equal(res2.ok, true, 'the owner submit succeeds, got: ' + JSON.stringify(res2));
  const outbox2 = vm.runInContext('storeCache.outbox', ctx2);
  assert.equal(outbox2.length, 1);
  assert.ok(outbox2[0].pages.includes('team') && outbox2[0].pages.includes('settings'), 'the owner is exempt from the ceiling');
  assert.ok(outbox2[0].actions.includes('cost.edit'), 'the owner keeps cost.edit');
});

test('loadTeamMemberIntoForm: loading an owner as admin is read-only — every field disabled, values shown', async () => {
  const ctx = loadModules();
  adminWorld(ctx);
  ctx._els.tfMember = ctx._makeEl();
  ctx._els.tfSaveBtn = ctx._makeEl();
  ctx._els.tfMsg = ctx._makeEl();
  seedTeamForm(ctx, { tfUid: Object.assign(ctx._makeEl(), { value: 'uid-owner' }) });
  const team = vm.runInContext('App.team', ctx);
  const res = await team.loadTeamMemberIntoForm();
  assert.equal(res.ok, true);
  assert.equal(res.mode, 'edit');
  assert.equal(res.readOnly, true);
  assert.equal(ctx._els.tfName.value, 'المالك', 'values still load for viewing');
  assert.equal(ctx._els.tfRole.value, 'owner');
  for (const id of ['tfMember', 'tfName', 'tfEmail', 'tfUid', 'tfRole', 'tfSaveBtn']) {
    assert.equal(ctx._els[id].disabled, true, id + ' must be disabled in read-only mode');
  }
  for (const p of ALL_PAGES) assert.equal(ctx._els['tfPage_' + p].disabled, true, 'tfPage_' + p + ' disabled');
  for (const a of ALL_ACTIONS) assert.equal(ctx._els['tfAction_' + a].disabled, true, 'tfAction_' + a + ' disabled');
  // The same admin loading a sales-manager gets an editable form.
  seedTeamForm(ctx, { tfUid: Object.assign(ctx._makeEl(), { value: 'uid-sm' }) });
  ctx._els.tfMember = ctx._makeEl();
  ctx._els.tfSaveBtn = ctx._makeEl();
  const res2 = await team.loadTeamMemberIntoForm();
  assert.equal(res2.ok, true);
  assert.equal(res2.readOnly, false);
  assert.equal(ctx._els.tfSaveBtn.disabled, false, 'the save button re-enables for an editable member');
  assert.equal(ctx._els.tfName.disabled, false);
  assert.equal(ctx._els.tfPage_team.disabled, false);
});

// ---- 1.1.8 item 11: the debts page is new — sales-managers
// with stored picks do not inherit it, so the owner runs this
// one-time migration. Members without picks are untouched.
test('grantDebtsPageToSalesManagers: only sales-managers with stored picks missing debts get it, via role-edit', async () => {
  const ctx = loadModules();
  ctx.toast = () => {};
  ctx.SFX = { success() {}, error() {}, notify() {}, print() {} };
  signedInWorld(ctx);
  vm.runInContext(`teamMembers = [
    { id: 'uid-owner', name: 'المالك', email: 'owner@store.test', role: 'owner' },
    { id: 'uid-sm1', name: 'مدير 1', email: 'sm1@store.test', role: 'sales-manager', permissions: { pages: ['orders', 'profits'], actions: ['orders.view'] } },
    { id: 'uid-sm2', name: 'مدير 2', email: 'sm2@store.test', role: 'sales-manager', permissions: { pages: ['orders', 'debts'], actions: ['orders.view', 'debts.collect'] } },
    { id: 'uid-sm3', name: 'مدير 3', email: 'sm3@store.test', role: 'sales-manager' },
    { id: 'uid-cr', name: 'رد', email: 'cr@store.test', role: 'customer-replies', permissions: { pages: ['orders'], actions: ['orders.view'] } },
  ];`, ctx);
  const team = vm.runInContext('App.team', ctx);
  const res = await team.grantDebtsPageToSalesManagers();
  assert.equal(res.updated.join(','), 'uid-sm1', 'only the sales-manager with picks missing debts is migrated');
  assert.ok(res.skipped.includes('uid-sm2'), 'already has debts');
  assert.ok(res.skipped.includes('uid-sm3'), 'no picks — untouched, stays on legacy rules');
  assert.ok(!res.updated.includes('uid-cr') && !res.skipped.includes('uid-cr'), 'customer-replies is out of scope');
  const outbox = vm.runInContext('storeCache.outbox', ctx);
  assert.equal(outbox.length, 1);
  assert.equal(outbox[0].kind, 'role-edit');
  assert.equal(outbox[0].uid, 'uid-sm1');
  assert.ok(outbox[0].pages.includes('debts'), 'debts is in the enqueued picks');
  assert.ok(outbox[0].actions.includes('debts.collect'), 'debts.collect is in the enqueued picks');
  const members = vm.runInContext('teamMembers', ctx);
  const sm1 = members.find((m) => m.id === 'uid-sm1');
  assert.ok(sm1.permissions.pages.includes('debts'), 'optimistic update');
});

test('grantDebtsPageToSalesManagers: a non-owner is refused', async () => {
  const ctx = loadModules();
  ctx.toast = () => {};
  ctx.SFX = { success() {}, error() {}, notify() {}, print() {} };
  vm.runInContext('App.team.setMyPermissions({ role: "admin", email: "a@store.test" })', ctx);
  const team = vm.runInContext('App.team', ctx);
  const res = await team.grantDebtsPageToSalesManagers();
  assert.equal(res.error, 'forbidden');
});
