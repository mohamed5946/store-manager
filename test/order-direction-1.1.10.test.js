// 1.1.10 item 4: shipping direction on the store orders page.
// directionFor() is the single source of truth (status +
// cancelledFromReturned, derived at render time); the badge sits
// in the status cell of the store orders table only, and the full
// sentence rides the detail modal. No new fields, no rules changes.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const DOM_MODULES_RET = ['projection', 'sync', 'order-direction', 'orders', 'products', 'money', 'sales', 'customers', 'returns', 'return-request', 'team', 'settings', 'diagnostics', 'auth', 'core'];

test('order-direction.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'order-direction.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/order-direction.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

function loadDirectionOnly() {
  const ctx = { console, globalThis: null };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'order-direction.js'), 'utf8'), ctx, { filename: 'js/order-direction.js' });
  return ctx;
}

test('directionFor: the full mapping table (9 statuses + flag variants + unknown/missing)', () => {
  const ctx = loadDirectionOnly();
  const dir = (o) => vm.runInContext('directionFor(' + JSON.stringify(o) + ')', ctx);
  assert.equal(dir({ status: 'returned' }), 'in', 'returned comes back to me');
  assert.equal(dir({ status: 'cancelled', cancelledFromReturned: true }), 'in', 'cancelled-after-return came back');
  assert.equal(dir({ status: 'cancelled', cancelledFromReturned: 1 }), 'in', 'the flag is truthiness, not === true');
  assert.equal(dir({ status: 'cancelled', cancelledFromReturned: 'yes' }), 'in', 'a truthy flag counts');
  assert.equal(dir({ status: 'cancelled' }), 'none', 'plain cancelled never moves');
  assert.equal(dir({ status: 'cancelled', cancelledFromReturned: false }), 'none');
  assert.equal(dir({ status: 'cancelled', cancelledFromReturned: null }), 'none', 'a null flag is no flag');
  assert.equal(dir({ status: 'expired' }), 'none', 'expired never ships');
  for (const st of ['new', 'accepted', 'preparing', 'ready', 'in_transit', 'delivered']) {
    assert.equal(dir({ status: st }), 'out', st + ' heads to the customer (intended destination)');
  }
  assert.equal(dir({ status: 'delivered', returnRequested: { at: '2026-11-30' } }), 'out', 'delivered with a pending return is still out — the goods are with the customer');
  assert.equal(dir({ status: 'mystery' }), 'out', 'an unknown status defaults to out, never a wrong inbound badge');
  assert.equal(dir({}), 'out', 'a missing status defaults to out');
  assert.equal(dir(null), 'out', 'a null order defaults to out');
});

test('directionBadgeHtml: classes, text, and the leading <br> only when there is a direction', () => {
  const ctx = loadDirectionOnly();
  const html = (o) => vm.runInContext('directionBadgeHtml(' + JSON.stringify(o) + ')', ctx);
  assert.equal(html({ status: 'returned' }), '<br><span class="dir-in">من العميل ← لعندي</span>');
  assert.equal(html({ status: 'delivered' }), '<br><span class="dir-out">من عندي ← للعميل</span>');
  assert.equal(html({ status: 'cancelled' }), '', 'no badge and no stray <br> for a plain cancelled order');
  assert.equal(html({ status: 'expired' }), '');
  assert.ok(html({ status: 'cancelled', cancelledFromReturned: true }).includes('dir-in'));
});

test('directionText: the full modal sentence, empty when there is no direction', () => {
  const ctx = loadDirectionOnly();
  const txt = (o) => vm.runInContext('directionText(' + JSON.stringify(o) + ')', ctx);
  assert.equal(txt({ status: 'returned' }), '· الاتجاه: من العميل ← لعندي');
  assert.equal(txt({ status: 'new' }), '· الاتجاه: من عندي ← للعميل');
  assert.equal(txt({ status: 'cancelled' }), '');
  assert.equal(txt({ status: 'expired' }), '');
});

// ---- Rendering: the badge in the table cell (:440) only, and the
// sentence in the detail modal — a stub-DOM world loading the
// modules in browser order, like test/orders.test.js. ----
function loadDomWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const makeEl = () => ({
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, textContent: '', innerHTML: '', value: '', checked: false,
    dataset: {}, _attrs: {},
    setAttribute(k, v) { this._attrs[k] = v; },
    getAttribute(k) { return (k in this._attrs) ? this._attrs[k] : null; },
    appendChild() {}, querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
    offsetWidth: 0, clientWidth: 0, clientHeight: 0,
    remove() {}, click() {}, focus() {}, closest() { return null; },
  });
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
    console, setTimeout: () => 0, clearTimeout: () => {}, localStorage, document,
    window: null, navigator: {}, location: { href: '' },
    uid: () => 'test-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  vm.createContext(ctx);
  for (const m of DOM_MODULES_RET) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  ctx._els = els;
  return ctx;
}

function seedOrders() {
  const base = {
    paymentStatus: 'cod_pending', createdAt: '2026-11-28T10:00:00',
    deliveredAt: '2026-11-29T10:00:00',
    customer: { name: 'عميل', phone: '01500000001' },
    items: [{ productId: 'p1', name: 'لمبة', price: 100, qty: 1 }],
    total: 100, amountDue: 100,
  };
  return [
    Object.assign({}, base, { id: 'o-del', status: 'delivered' }),
    Object.assign({}, base, { id: 'o-ret', status: 'returned' }),
    Object.assign({}, base, { id: 'o-cx', status: 'cancelled' }),
    Object.assign({}, base, { id: 'o-cxr', status: 'cancelled', cancelledFromReturned: true }),
    Object.assign({}, base, { id: 'o-exp', status: 'expired' }),
    Object.assign({}, base, { id: 'o-new', status: 'new' }),
  ];
}

test('rStoreOrders: a badge on every store row — in for returned/cancelled-after-return, out for the rest, none for plain cancelled/expired', () => {
  const ctx = loadDomWorld();
  vm.runInContext('storeOrders = ' + JSON.stringify(seedOrders()) + ';', ctx);
  vm.runInContext('App.orders.renderStoreOrders()', ctx);
  const html = ctx._els.storeOrdList.innerHTML;
  assert.equal((html.match(/dir-in/g) || []).length, 2, 'exactly the returned row and the cancelled-after-return row are inbound, got: ' + html);
  assert.equal((html.match(/dir-out/g) || []).length, 2, 'exactly the delivered row and the new row are outbound, got: ' + html);
  assert.equal((html.match(/من العميل ← لعندي/g) || []).length, 2);
  assert.equal((html.match(/من عندي ← للعميل/g) || []).length, 2);
});

test('rStoreOrders: the undelivered list (:467) carries no direction badge at all', () => {
  const ctx = loadDomWorld();
  vm.runInContext('storeOrders = ' + JSON.stringify(seedOrders()) + ';', ctx);
  vm.runInContext('App.orders.renderStoreOrders()', ctx);
  const html = ctx._els.storeUndelList.innerHTML;
  assert.ok(!html.includes('dir-'), 'no direction badge in the undelivered list, got: ' + html);
});

test('showStoreOrderDetail: the modal carries the full direction sentence — and none for a plain cancelled order', () => {
  const ctx = loadDomWorld();
  let modalHtml = '';
  ctx.showInfoModal = (t, h) => { modalHtml = h; };
  vm.runInContext(`App.team.setMyPermissions({ role: "owner", email: "o@store.test" })`, ctx);
  vm.runInContext('storeOrders = ' + JSON.stringify(seedOrders()) + ';', ctx);
  vm.runInContext(`App.orders.showStoreOrderDetail('o-ret')`, ctx);
  assert.ok(modalHtml.includes('· الاتجاه: من العميل ← لعندي'), 'returned order modal, got: ' + modalHtml);
  vm.runInContext(`App.orders.showStoreOrderDetail('o-del')`, ctx);
  assert.ok(modalHtml.includes('· الاتجاه: من عندي ← للعميل'), 'delivered order modal, got: ' + modalHtml);
  vm.runInContext(`App.orders.showStoreOrderDetail('o-cx')`, ctx);
  assert.ok(!modalHtml.includes('الاتجاه:'), 'plain cancelled order modal has no direction sentence, got: ' + modalHtml);
});

test('wiring: order-direction loads before orders in the browser and in both DOM module lists', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.indexOf('js/order-direction.js') !== -1, 'the script tag exists');
  assert.ok(html.indexOf('js/order-direction.js') < html.indexOf('js/orders.js'), 'order-direction loads before its first consumer');
  assert.ok(html.includes('.dir-out') && html.includes('.dir-in'), 'both badge classes are defined in the stylesheet');
  for (const f of ['test/orders.test.js', 'test/order-ops.test.js']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const m = src.match(/DOM_MODULES_\w+ = \[([^\]]*)\]/);
    assert.ok(m, 'module list found in ' + f);
    const list = m[1];
    assert.ok(list.indexOf("'order-direction'") !== -1, 'order-direction is in ' + f);
    assert.ok(list.indexOf("'order-direction'") < list.indexOf("'orders'"), 'order-direction loads before orders in ' + f);
  }
});
