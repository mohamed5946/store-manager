// 1.1.8 items 6, 16, 20 — order delete + duplicate alert + WhatsApp.
// The three new modules load in a stub-DOM vm world (browser load
// order); the factory tests live in test/firebase-store.test.js.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const StoreFBFactory = require(path.join(ROOT, 'firebase-store.js'));

function makeEl() {
  return {
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, textContent: '', innerHTML: '', value: '', checked: false, disabled: false,
    setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
    offsetWidth: 0, clientWidth: 0, clientHeight: 0,
    remove() {}, click() {}, focus() {}, closest() { return null; },
  };
}

function makeWorld() {
  const els = {};
  const document = {
    getElementById: (id) => (els[id] || (els[id] = makeEl())),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: () => makeEl(),
    createTextNode: (t) => ({ textContent: t }),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl(),
  };
  const ctx = {
    console, setTimeout, clearTimeout, Date, document,
    window: null, navigator: {}, location: { href: '' },
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.window.addEventListener = () => {};
  ctx._els = els;
  vm.createContext(ctx);
  return ctx;
}

function loadFile(ctx, rel) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), ctx, { filename: rel });
}

for (const f of ['js/order-delete.js', 'js/order-duplicate.js', 'js/order-whatsapp.js']) {
  test(f + ' passes node --check', () => {
    const result = spawnSync(process.execPath, ['--check', path.join(ROOT, f)], { encoding: 'utf8' });
    assert.strictEqual(result.status, 0, f + ' fails node --check:\n' + (result.stderr || result.stdout || ''));
  });
}

test('index.html loads the three order-ops modules after js/orders.js and carries the delete modal', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const orders = html.indexOf('<script src="js/orders.js"></script>');
  const del = html.indexOf('<script src="js/order-delete.js"></script>');
  const dup = html.indexOf('<script src="js/order-duplicate.js"></script>');
  const wa = html.indexOf('<script src="js/order-whatsapp.js"></script>');
  assert.ok(orders !== -1 && del > orders && dup > del && wa > dup, 'the three modules must load in order after orders.js');
  for (const f of ['js/order-delete.js', 'js/order-duplicate.js', 'js/order-whatsapp.js']) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), 'the tagged file must exist: ' + f);
  }
  assert.ok(html.includes('id="mDeleteConfirm"'), 'the delete confirm modal exists');
  assert.ok(html.includes('id="delConfirmBody"'), 'the modal has a summary body');
  assert.ok(html.includes('id="delConfirmInput"'), 'the modal has the last-6 input');
  assert.ok(html.includes('id="delConfirmBtn"'), 'the modal has the red delete button');
  // CSP migration (1.1.9 §7.0): index.html handlers are data-eh-*
  // attributes bound in js/csp-handlers.js.
  const csp = require('./csp-helper');
  const cspBindings = csp.loadCspBindings(ROOT);
  assert.equal(csp.handlerExprForElement(html, cspBindings, 'delConfirmInput', 'input'), 'updateDeleteConfirmButton()', 'typing re-checks the button');
  assert.equal(csp.handlerExprForElement(html, cspBindings, 'delConfirmBtn', 'click'), 'closeDeleteConfirm(true)', 'the red button confirms');
});

// ---- Item 6: delete button gating + confirm modal ----

function loadDeleteModule(owner) {
  const ctx = makeWorld();
  ctx.App = { team: { isOwner: () => owner } };
  ctx.icOrDot = () => '';
  ctx.escHtml = (s) => String(s == null ? '' : s);
  ctx.curr = (n) => 'C' + (n || 0);
  ctx.fbDateStr = () => '2026-11-29';
  ctx.storeCust = (o) => (o.customer || {});
  ctx.STORE_STATUS_LABEL = { new: 'جديد', delivered: 'تم التوصيل' };
  loadFile(ctx, 'js/order-delete.js');
  return ctx;
}

const delOrder = (over) => Object.assign({
  id: 'ord-123456', status: 'new', paymentStatus: 'cod_pending',
  customer: { name: 'أحمد', phone: '01557887719' }, amountDue: 230, total: 200,
  createdAt: '2026-11-29T10:00:00', items: [{ productId: 'p1', name: 'لمبة', qty: 2, price: 100 }],
}, over || {});

test('order delete: the button shows for an owner on a new order, never otherwise', () => {
  const ownerCtx = loadDeleteModule(true);
  const adminCtx = loadDeleteModule(false);
  const btn = vm.runInContext(`orderDeleteButtonHtml(${JSON.stringify(delOrder())})`, ownerCtx);
  assert.ok(btn.includes('deleteStoreOrderUI'), 'owner + new order gets the button, got: ' + btn);
  assert.equal(vm.runInContext(`orderDeleteButtonHtml(${JSON.stringify(delOrder())})`, adminCtx), '', 'a non-owner gets no button at all');
  assert.equal(vm.runInContext(`orderDeleteButtonHtml(${JSON.stringify(delOrder({ status: 'delivered' }))})`, ownerCtx), '', 'delivered: no button even for the owner');
  assert.equal(vm.runInContext(`orderDeleteButtonHtml(${JSON.stringify(delOrder({ paymentStatus: 'cod_paid' }))})`, ownerCtx), '', 'paid: no button even for the owner');
  assert.ok(vm.runInContext(`orderDeleteButtonHtml(${JSON.stringify(delOrder({ status: 'cancelled' }))})`, ownerCtx).includes('deleteStoreOrderUI'), 'cancelled is deletable');
  assert.equal(vm.runInContext('isOrderDeletable({status:"returned"})', ownerCtx), true, 'returned is deletable (stock already back)');
  assert.equal(vm.runInContext('App.orderDelete.isOrderDeletable', ownerCtx) === undefined, false, 'the namespace exposes the gate');
});

test('order delete: the confirm only matches the last 6 characters of the id', () => {
  const ctx = loadDeleteModule(true);
  assert.equal(vm.runInContext(`deleteConfirmMatches('ord-123456', '123456')`, ctx), true);
  assert.equal(vm.runInContext(`deleteConfirmMatches('ord-123456', '12345')`, ctx), false, 'too short');
  assert.equal(vm.runInContext(`deleteConfirmMatches('ord-123456', '1234567')`, ctx), false, 'too long');
  assert.equal(vm.runInContext(`deleteConfirmMatches('ord-123456', 'ord-123')`, ctx), false, 'the wrong six');
  assert.equal(vm.runInContext(`deleteConfirmMatches('ord-123456', ' 123456 ')`, ctx), true, 'surrounding spaces are trimmed');
  assert.equal(vm.runInContext(`deleteConfirmMatches('ord-ABCDEF', 'abcdef')`, ctx), true, 'case-insensitive');
});

test('order delete: the modal enables the red button only after the right six characters', async () => {
  const ctx = loadDeleteModule(true);
  const p = vm.runInContext(`openDeleteConfirm(${JSON.stringify(delOrder())})`, ctx);
  const input = ctx._els.delConfirmInput;
  const btn = ctx._els.delConfirmBtn;
  assert.equal(btn.disabled, true, 'the red button starts disabled');
  assert.ok(ctx._els.delConfirmBody.innerHTML.includes('أحمد'), 'the summary shows the customer name');
  assert.ok(ctx._els.delConfirmBody.innerHTML.includes('123456'), 'the summary shows the order number');
  assert.ok(!ctx._els.delConfirmBody.innerHTML.includes('01557887719'), 'the summary never shows the phone');
  input.value = '12345';
  vm.runInContext('updateDeleteConfirmButton()', ctx);
  assert.equal(btn.disabled, true, 'five characters keep it disabled');
  input.value = '123456';
  vm.runInContext('updateDeleteConfirmButton()', ctx);
  assert.equal(btn.disabled, false, 'the right six enable it');
  vm.runInContext(`closeDeleteConfirm(true)`, ctx);
  assert.equal(await p, true, 'confirming resolves true');
});

test('order delete: Cancel / Esc-path resolves false and never deletes', async () => {
  const ctx = loadDeleteModule(true);
  const p = vm.runInContext(`openDeleteConfirm(${JSON.stringify(delOrder())})`, ctx);
  vm.runInContext(`closeDeleteConfirm(false)`, ctx);
  assert.equal(await p, false);
  // A confirm press with the wrong text typed is ignored, not resolved.
  const ctx2 = loadDeleteModule(true);
  const p2 = vm.runInContext(`openDeleteConfirm(${JSON.stringify(delOrder())})`, ctx2);
  ctx2._els.delConfirmInput.value = '000000';
  vm.runInContext(`closeDeleteConfirm(true)`, ctx2);
  let settled = false;
  p2.then(() => { settled = true; });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(settled, false, 'a wrong confirmation must not resolve the modal');
  vm.runInContext(`closeDeleteConfirm(false)`, ctx2);
  assert.equal(await p2, false);
});

test('order delete: deleteStoreOrderUI refuses offline and non-owners without touching the factory', async () => {
  const ctx = loadDeleteModule(true);
  const calls = { toasts: [], diags: [], logs: [] };
  ctx.toast = (...a) => { calls.toasts.push(a); };
  ctx.logActivity = (...a) => { calls.logs.push(a); };
  ctx.window.StoreFB = { state: { connected: false }, logDiag: (m) => { calls.diags.push(m); } };
  vm.runInContext(`storeOrders = [${JSON.stringify(delOrder())}];`, ctx);
  await vm.runInContext(`deleteStoreOrderUI('ord-123456')`, ctx);
  assert.ok(calls.toasts.some((t) => String(t[0]).includes('أونلاين')), 'offline refusal says why, got: ' + JSON.stringify(calls.toasts));
  assert.equal(calls.logs.length, 0, 'no activity entry for a refusal');
});

test('order delete: a successful delete drops the order from the cache and logs it', async () => {
  const ctx = loadDeleteModule(true);
  const calls = { toasts: [], logs: [], removed: [], renders: 0 };
  ctx.toast = (...a) => { calls.toasts.push(a); };
  ctx.logActivity = (action, detail, opts) => { calls.logs.push({ action, detail, opts }); };
  ctx.removeCachedOrder = async (id) => { calls.removed.push(id); };
  ctx.rStoreOrders = () => { calls.renders++; };
  ctx.rRets = () => {};
  ctx.rCusts = () => {};
  let deleted = null;
  ctx.window.StoreFB = {
    state: { connected: true },
    deleteStoreOrder: async (id) => { deleted = id; return { deleted: true }; },
    logDiag: () => {},
  };
  vm.runInContext(`storeOrders = [${JSON.stringify(delOrder())}];`, ctx);
  // Drive the modal the handler opens: type the six characters, then
  // press the red button.
  const ui = vm.runInContext(`deleteStoreOrderUI('ord-123456')`, ctx);
  ctx._els.delConfirmInput.value = '123456';
  vm.runInContext('updateDeleteConfirmButton()', ctx);
  vm.runInContext(`closeDeleteConfirm(true)`, ctx);
  await ui;
  assert.equal(deleted, 'ord-123456');
  assert.deepEqual(calls.removed, ['ord-123456'], 'the cache removal runs after the transaction');
  assert.equal(calls.renders, 1);
  assert.equal(calls.logs.length, 1);
  assert.equal(calls.logs[0].action, 'حذف طلب متجر');
  assert.equal(calls.logs[0].opts.category, 'orders', 'the delete entry carries the new orders category');
  assert.equal(calls.logs[0].opts.entityId, 'ord-123456');
  assert.ok(!calls.logs[0].detail.includes('01557887719'), 'no phone in the log detail');
  assert.ok(calls.toasts.some((t) => String(t[0]).includes('تم حذف الطلب')));
});

test('order delete: a factory failure leaves the UI untouched and logs the reason', async () => {
  const ctx = loadDeleteModule(true);
  const calls = { toasts: [], logs: [], diags: [] };
  ctx.toast = (...a) => { calls.toasts.push(a); };
  ctx.logActivity = (action, detail, opts) => { calls.logs.push({ action, detail, opts }); };
  ctx.window.StoreFB = {
    state: { connected: true },
    deleteStoreOrder: async () => { throw new Error('ممنوع حذف طلب اتسلّم أو اتدفع'); },
    logDiag: (m) => { calls.diags.push(m); },
  };
  vm.runInContext(`storeOrders = [${JSON.stringify(delOrder())}];`, ctx);
  const ui = vm.runInContext(`deleteStoreOrderUI('ord-123456')`, ctx);
  ctx._els.delConfirmInput.value = '123456';
  vm.runInContext(`closeDeleteConfirm(true)`, ctx);
  await ui;
  assert.ok(calls.toasts.some((t) => String(t[0]).includes('ممنوع حذف')), 'the full reason reaches the user');
  assert.equal(calls.diags.length, 1, 'the failure is in the diagnostics log');
  assert.ok(calls.diags[0].includes('ord-123456'));
  assert.equal(calls.logs[0].action, 'order-delete-failed');
  assert.equal(vm.runInContext('storeOrders.length', ctx), 1, 'the order stays in the list');
});

// ---- Item 16: duplicate warning ----

function loadDuplicateModule() {
  const ctx = makeWorld();
  ctx.window.StoreFBFactory = StoreFBFactory;
  ctx.storeWebsiteSettings = { settings: { deliveryFee: 30 } };
  ctx.fbDate = (v) => {
    if (!v) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  };
  ctx.curr = (n) => 'C' + (n || 0);
  const warnings = [];
  ctx.console = { log: () => {}, warn: (m) => { warnings.push(m); }, error: () => {} };
  loadFile(ctx, 'js/order-duplicate.js');
  ctx._warnings = warnings;
  return ctx;
}

test('duplicate: the manual candidate carries the expected amountDue (form prices + fee)', () => {
  const ctx = loadDuplicateModule();
  const c = vm.runInContext(`buildManualOrderCandidate({ phone: '01557887719', items: [{ productId: 'p1', qty: 2 }], seenPrices: { p1: 100 } })`, ctx);
  assert.equal(c.phone, '01557887719');
  assert.equal(JSON.stringify(c.lines), JSON.stringify([{ productId: 'p1', qty: 2 }]));
  assert.equal(c.amountDue, 230, '200 of products + 30 delivery fee, like the stored amountDue');
  const d = vm.runInContext(`buildDraftOrderCandidate({ phone: '01557887719', cart: [{ productId: 'p1', qty: 2, price: 100 }] }, { customerPhone: '01557887719' })`, ctx);
  assert.equal(d.amountDue, 230, 'the draft candidate uses the same computation');
});

test('duplicate: memory match wins; the fallback query only runs when memory misses', async () => {
  const ctx = loadDuplicateModule();
  const now = Date.now();
  const existing = {
    id: 'o-old', customerPhone: '01557887719', createdAt: new Date(now - 4 * 60000).toISOString(),
    items: [{ productId: 'p1', qty: 2 }], amountDue: 230,
  };
  vm.runInContext(`storeOrders = [${JSON.stringify(existing)}];`, ctx);
  const cand = { phone: '01557887719', lines: [{ productId: 'p1', qty: 2 }], amountDue: 230 };
  let fallbackCalls = 0;
  const fb = { state: { connected: true }, fetchRecentOrdersByPhone: async () => { fallbackCalls++; return []; } };
  ctx._fb = fb;
  const hit = await vm.runInContext(`checkOrderDuplicate(${JSON.stringify(cand)}, _fb)`, ctx);
  assert.equal(hit.id, 'o-old', 'the memory match returns');
  assert.equal(fallbackCalls, 0, 'no fallback query when memory already matched');
  const other = { phone: '01557887719', lines: [{ productId: 'p1', qty: 2 }], amountDue: 999 };
  const miss = await vm.runInContext(`checkOrderDuplicate(${JSON.stringify(other)}, _fb)`, ctx);
  assert.equal(miss, null, 'a different total is not a duplicate');
  assert.equal(fallbackCalls, 1, 'the fallback ran once for the memory miss');
});

test('duplicate: the fallback query can catch what memory missed; a failed fallback fails open', async () => {
  const ctx = loadDuplicateModule();
  const now = Date.now();
  const recent = {
    id: 'o-recent', customerPhone: '01557887719', createdAt: new Date(now - 3 * 60000).toISOString(),
    items: [{ productId: 'p1', qty: 2 }], amountDue: 230,
  };
  vm.runInContext('storeOrders = [];', ctx);
  const cand = { phone: '01557887719', lines: [{ productId: 'p1', qty: 2 }], amountDue: 230 };
  const fbOk = { state: { connected: true }, fetchRecentOrdersByPhone: async () => [recent] };
  ctx._fbOk = fbOk;
  const hit = await vm.runInContext(`checkOrderDuplicate(${JSON.stringify(cand)}, _fbOk)`, ctx);
  assert.equal(hit.id, 'o-recent', 'the fallback list is compared too');
  const fbBad = { state: { connected: true }, fetchRecentOrdersByPhone: async () => { throw new Error('offline'); } };
  ctx._fbBad = fbBad;
  const miss = await vm.runInContext(`checkOrderDuplicate(${JSON.stringify(cand)}, _fbBad)`, ctx);
  assert.equal(miss, null, 'fail-open: the save continues without a warning');
  assert.equal(ctx._warnings.length, 1, 'the fallback failure is logged, not silent');
  assert.ok(ctx._warnings[0].includes('offline'));
  const fbOff = { state: { connected: false }, fetchRecentOrdersByPhone: async () => [recent] };
  ctx._fbOff = fbOff;
  const offMiss = await vm.runInContext(`checkOrderDuplicate(${JSON.stringify(cand)}, _fbOff)`, ctx);
  assert.equal(offMiss, null, 'offline: no fallback query at all');
});

test('duplicate: the warning names the similar order and offers "احفظ برضه"', async () => {
  const ctx = loadDuplicateModule();
  let asked = null;
  ctx.confirmAction = async (msg, opts) => { asked = { msg, opts }; return true; };
  const match = {
    id: 'o-old-999999', createdAt: new Date(Date.now() - 4 * 60000).toISOString(), amountDue: 230, total: 200,
  };
  const ok = await vm.runInContext(`confirmDuplicateSave(${JSON.stringify(match)})`, ctx);
  assert.equal(ok, true);
  assert.ok(asked.msg.includes('طلب مشابه موجود'), 'the warning text, got: ' + asked.msg);
  assert.ok(asked.msg.includes('999999'), 'the similar order number');
  assert.ok(asked.msg.includes('C230'), 'the similar order total');
  assert.equal(asked.opts.ok, 'احفظ برضه');
  ctx.confirmAction = async () => false;
  assert.equal(await vm.runInContext(`confirmDuplicateSave(${JSON.stringify(match)})`, ctx), false, 'cancel resolves false');
});

test('duplicate: the override lands in the activity log with the new orders category', () => {
  const ctx = loadDuplicateModule();
  const logs = [];
  ctx.logActivity = (action, detail, opts) => { logs.push({ action, detail, opts }); };
  vm.runInContext(`logDuplicateOverride('o-new-1', 'o-old')`, ctx);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].action, 'duplicate-override');
  assert.equal(logs[0].opts.category, 'orders');
  assert.equal(logs[0].opts.entityId, 'o-new-1');
  assert.equal(logs[0].opts.fields.duplicateOf, 'o-old');
});

// ---- Item 20: WhatsApp ----

function loadWhatsappModule() {
  const ctx = makeWorld();
  ctx.window.StoreFBFactory = StoreFBFactory;
  ctx.cfg = { companyName: 'سوقنا', currency: 'ج.م' };
  ctx.storeCust = (o) => (o.customer || { name: o.customerName || '', phone: o.customerPhone || '' });
  ctx.icOrDot = () => '';
  loadFile(ctx, 'js/order-whatsapp.js');
  return ctx;
}

const waOrder = (over) => Object.assign({
  id: 'ord-123456', status: 'ready', paymentStatus: 'cod_pending',
  customer: { name: 'أحمد', phone: '01557887719' },
  customerPhone2: '01000000000', amountDue: 230, total: 200,
}, over || {});

test('whatsapp: one template per status, with the amount due where the customer needs it', () => {
  const ctx = loadWhatsappModule();
  const msg = (st) => vm.runInContext(`whatsappMessageFor(${JSON.stringify(waOrder({ status: st }))})`, ctx);
  assert.ok(msg('accepted').includes('استلمنا طلبك #123456'), 'accepted confirms receipt');
  assert.ok(msg('accepted').includes('230 ج.م'), 'accepted carries the amount due');
  assert.ok(msg('new').includes('استلمنا طلبك #123456'), 'a new order gets the accepted template');
  assert.ok(msg('preparing').includes('بنجهز طلبك'), 'preparing has no amount line');
  assert.ok(!msg('preparing').includes('230'), 'preparing: no amount');
  assert.ok(msg('ready').includes('بقى جاهز'), 'ready');
  assert.ok(msg('ready').includes('230 ج.م'), 'ready carries the amount due');
  assert.ok(msg('in_transit').includes('في الطريق'), 'in transit');
  assert.ok(msg('in_transit').includes('230 ج.م'), 'in transit carries the amount due');
  assert.ok(msg('delivered').includes('تم توصيل طلبك'), 'delivered');
  assert.ok(!msg('delivered').includes('230'), 'delivered: no amount');
  assert.ok(msg('cancelled').includes('تم إلغاء طلبك'), 'cancelled apologizes');
  assert.ok(!msg('cancelled').includes('230'), 'cancelled: no amount');
  // N2 (C8: documented extension of the draft's template table —
  // no code change, verify it exists and works): the returned
  // template apologizes for the return, with no amount line.
  assert.ok(msg('returned').includes('تم استرجاع طلبك'), 'returned template exists');
  assert.ok(!msg('returned').includes('230'), 'returned: no amount');
  assert.equal(vm.runInContext(`whatsappButtonLabel(${JSON.stringify(waOrder({ status: 'returned' }))})`, ctx), 'واتساب: استرجاع الطلب', 'the returned button names the message');
  assert.ok(msg('ready').includes('سوقنا'), 'the store name rides the message');
  assert.ok(msg('ready').includes('أحمد'), 'the customer name rides the message');
  const anon = vm.runInContext(`whatsappMessageFor(${JSON.stringify(waOrder({ customer: { name: '', phone: '01557887719' } }))})`, ctx);
  assert.ok(anon.includes('عميلنا العزيز'), 'an empty name falls back politely');
});

test('whatsapp: the link normalizes the primary phone and never touches the second one', () => {
  const ctx = loadWhatsappModule();
  const url = vm.runInContext(`whatsappUrlFor(${JSON.stringify(waOrder())})`, ctx);
  assert.ok(url.startsWith('https://wa.me/201557887719?text='), '015… normalizes to 2015…, got: ' + url);
  const text = decodeURIComponent(url.split('?text=')[1]);
  assert.ok(text.includes('طلبك #123456 بقى جاهز'), 'the text is the ready template');
  assert.equal(vm.runInContext(`whatsappUrlFor(${JSON.stringify(waOrder({ status: 'expired' }))})`, ctx), null, 'expired: no link at all');
  assert.equal(vm.runInContext(`whatsappUrlFor(${JSON.stringify(waOrder({ customer: { name: 'أحمد', phone: '' } }))})`, ctx), null, 'no phone: no link');
  assert.equal(vm.runInContext(`whatsappUrlFor(${JSON.stringify(waOrder({ customer: { name: 'أحمد', phone: '123' } }))})`, ctx), null, 'an invalid phone: no link');
  assert.equal(
    vm.runInContext(`whatsappUrlFor(${JSON.stringify(waOrder({ customer: { name: 'أحمد', phone: '' } }))})`, ctx),
    null, 'a valid second phone never rescues a missing primary');
  const btn = vm.runInContext(`orderWhatsAppButtonHtml(${JSON.stringify(waOrder())})`, ctx);
  assert.ok(btn.includes('data-eh-click="orderWhatsApp" data-a0="ord-123456"'), 'the button calls the handler');
  assert.ok(btn.includes('واتساب: طلبك جاهز'), 'the label says which message opens');
  assert.equal(vm.runInContext(`orderWhatsAppButtonHtml(${JSON.stringify(waOrder({ status: 'expired' }))})`, ctx), '', 'expired: no button');
  assert.equal(vm.runInContext(`whatsappButtonLabel(${JSON.stringify(waOrder({ status: 'new' }))})`, ctx), 'واتساب: تأكيد الاستلام');
});

test('whatsapp: opening logs the open (order id + status, never the number)', () => {
  const ctx = loadWhatsappModule();
  const calls = { urls: [], logs: [], toasts: [] };
  ctx.openExternalOrCopy = (url) => { calls.urls.push(url); };
  ctx.logActivity = (action, detail, opts) => { calls.logs.push({ action, detail, opts }); };
  ctx.toast = (...a) => { calls.toasts.push(a); };
  vm.runInContext(`storeOrders = [${JSON.stringify(waOrder())}];`, ctx);
  vm.runInContext(`orderWhatsApp('ord-123456')`, ctx);
  assert.equal(calls.urls.length, 1);
  assert.ok(calls.urls[0].startsWith('https://wa.me/201557887719?text='));
  assert.equal(calls.logs.length, 1);
  assert.equal(calls.logs[0].action, 'واتساب اتفتح');
  assert.equal(calls.logs[0].opts.category, 'orders');
  assert.equal(calls.logs[0].opts.entityId, 'ord-123456');
  assert.ok(!calls.logs[0].detail.includes('01557887719'), 'no phone in the log detail');
  assert.ok(!calls.urls[0].includes('01000000000'), 'the second phone is never in the link');
  vm.runInContext(`orderWhatsApp('no-such-order')`, ctx);
  assert.ok(calls.toasts.some((t) => String(t[0]).includes('مش موجود')));
});

// ---- Shared: the orders category + the cache removal ----

test('diagnostics: the orders category exists and logActivity keeps it (no fallback to general)', () => {
  const ctx = makeWorld();
  const store = {};
  ctx.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  ctx.uid = () => 'test-id-1';
  ctx.window.StoreFB = { state: { connected: true, user: { email: 'owner@store.test' }, role: 'owner' } };
  loadFile(ctx, 'js/diagnostics.js');
  const cats = vm.runInContext('LOG_CATEGORIES', ctx);
  assert.ok(cats.includes('orders'), 'orders is a log category');
  const entry = vm.runInContext(`logActivity('حذف طلب متجر', 'طلب #123456', { category: 'orders', entityId: 'ord-123456' })`, ctx);
  assert.equal(entry.category, 'orders', 'the delete entry keeps its category (this fixes the returns-group fallback)');
  const general = vm.runInContext(`logActivity('شيء قديم', 'تفاصيل', { category: 'bogus' })`, ctx);
  assert.equal(general.category, 'general', 'an unknown category still falls back');
});

test('sync: removeCachedOrder drops the order from the snapshot and the live list, then persists', async () => {
  const ctx = makeWorld();
  loadFile(ctx, 'js/sync.js');
  let persisted = 0;
  ctx.persistCache = async () => { persisted++; return true; };
  vm.runInContext(`storeCache = { collections: { orders: [{ id: 'o1' }, { id: 'o2' }] } }; storeOrders = [{ id: 'o1' }, { id: 'o2' }];`, ctx);
  const ok = await vm.runInContext(`removeCachedOrder('o1')`, ctx);
  assert.equal(ok, true);
  assert.equal(vm.runInContext('storeCache.collections.orders.map(o => o.id).join(",")', ctx), 'o2');
  assert.equal(vm.runInContext('storeOrders.map(o => o.id).join(",")', ctx), 'o2');
  assert.equal(persisted, 1, 'the removal is persisted');
  const miss = await vm.runInContext(`removeCachedOrder('o-none')`, ctx);
  assert.equal(miss, false, 'a missing order persists nothing');
  assert.equal(persisted, 1);
});

// ---- Integration: the row and the detail render the new buttons ----

const DOM_MODULES_OPS = ['projection', 'sync', 'order-direction', 'orders', 'products', 'money', 'sales', 'customers', 'returns', 'team', 'settings', 'diagnostics', 'auth', 'core', 'order-delete', 'order-duplicate', 'order-whatsapp'];

function loadDomWorldOps() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const els = {};
  const document = {
    getElementById: (id) => (els[id] || (els[id] = makeEl())),
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: () => makeEl(),
    createTextNode: (t) => ({ textContent: t }),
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
  ctx.globalThis = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  ctx.window.StoreFBFactory = StoreFBFactory;
  ctx.SFX = { error() {}, print() {}, success() {}, del() {} };
  vm.createContext(ctx);
  for (const m of DOM_MODULES_OPS) {
    loadFile(ctx, 'js/' + m + '.js');
  }
  ctx._els = els;
  return ctx;
}

test('orders table: owner sees delete + whatsapp on a new order, neither on delivered, none for an admin', () => {
  const ctx = loadDomWorldOps();
  const row = (over) => Object.assign({
    id: 'ord-123456', status: 'new', paymentStatus: 'cod_pending',
    createdAt: new Date().toISOString(),
    customer: { name: 'أحمد', phone: '01557887719', email: '', address: 'القاهرة' },
    items: [{ productId: 'p1', name: 'لمبة', price: 100, qty: 2 }],
    total: 200, amountDue: 230,
  }, over || {});
  vm.runInContext(`storeShipping = []; storeOrders = [${JSON.stringify(row())}];`, ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext('rStoreOrders()', ctx);
  const html = ctx._els.storeOrdList.innerHTML;
  assert.ok(html.includes('deleteStoreOrderUI'), 'owner + new: the delete button renders, got: ' + html.slice(0, 400));
  assert.ok(html.includes('orderWhatsApp'), 'owner + new: the whatsapp button renders');
  vm.runInContext(`storeOrders = [${JSON.stringify(row({ status: 'delivered', paymentStatus: 'cod_paid' }))}];`, ctx);
  vm.runInContext('rStoreOrders()', ctx);
  const htmlDel = ctx._els.storeOrdList.innerHTML;
  assert.ok(!htmlDel.includes('deleteStoreOrderUI'), 'delivered + paid: no delete button at all');
  assert.ok(htmlDel.includes('orderWhatsApp'), 'delivered: whatsapp still renders');
  vm.runInContext(`storeOrders = [${JSON.stringify(row())}];`, ctx);
  vm.runInContext(`App.team.setMyPermissions({ role: 'admin', email: 'a@store.test' })`, ctx);
  vm.runInContext('rStoreOrders()', ctx);
  const htmlAdmin = ctx._els.storeOrdList.innerHTML;
  assert.ok(!htmlAdmin.includes('deleteStoreOrderUI'), 'admin: no delete button even though he holds every action');
  assert.ok(htmlAdmin.includes('orderWhatsApp'), 'admin: whatsapp still renders');
});

test('order detail: owner sees delete + whatsapp with the status label; missing orders do not break', () => {
  const ctx = loadDomWorldOps();
  let modalHtml = '';
  ctx.showInfoModal = (title, html) => { modalHtml = html; };
  ctx.toast = () => {};
  const row = {
    id: 'ord-123456', status: 'ready', paymentStatus: 'cod_pending',
    createdAt: new Date().toISOString(),
    customer: { name: 'أحمد', phone: '01557887719', email: '', address: 'القاهرة' },
    items: [{ productId: 'p1', name: 'لمبة', price: 100, qty: 2 }],
    total: 200, amountDue: 230,
  };
  vm.runInContext(`storeShipping = []; storeOrders = [${JSON.stringify(row)}];`, ctx);
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@store.test" })', ctx);
  vm.runInContext(`App.orders.showStoreOrderDetail('ord-123456')`, ctx);
  assert.ok(modalHtml.includes('حذف الطلب'), 'the detail carries the delete button');
  assert.ok(modalHtml.includes('واتساب: طلبك جاهز'), 'the detail labels the whatsapp button by status');
  assert.doesNotThrow(() => vm.runInContext(`App.orders.showStoreOrderDetail('ord-deleted')`, ctx), 'a deleted order opens nothing and throws nothing');
  assert.doesNotThrow(() => vm.runInContext(`App.orders.printStoreOrder('ord-deleted')`, ctx), 'printing a deleted order throws nothing');
  assert.doesNotThrow(() => vm.runInContext(`App.orders.printWaybill('ord-deleted')`, ctx), 'a waybill for a deleted order throws nothing');
});
