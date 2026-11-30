// Item 6 — assistant panel tests (§10 tests 6, 7-part, 9, 11, 18-part).
// The panel loads in a stub-DOM vm world; window.api is a mock
// (no real key, no network).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const catalog = require(path.join(ROOT, 'js', 'ai', 'whatsapp-templates.json'));

function makeEl(tag) {
  const el = {
    tagName: tag || 'div',
    children: [],
    textContent: '',
    innerHTML: '',
    value: '',
    checked: false,
    disabled: false,
    type: '',
    className: '',
    style: {},
    _attrs: {},
    _listeners: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      contains(c) { return this._set.has(c); },
      toggle(c, f) { if (f) this._set.add(c); else this._set.delete(c); },
    },
    setAttribute(k, v) { this._attrs[k] = String(v); },
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
    appendChild(c) { this.children.push(c); c.parentElement = this; return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); },
    remove() { this.removed = true; },
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); },
    click() { for (const fn of this._listeners.click || []) fn({ preventDefault() {} }); },
    focus() { this.focused = true; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  Object.defineProperty(el, 'firstChild', { get() { return this.children[0] || null; } });
  return el;
}

function makeWorld() {
  const registry = {};
  const ids = ['aiDrawer', 'aiChatLog', 'aiBriefHost', 'aiContextChip', 'aiChips',
    'aiStatusLine', 'aiStatusDot', 'aiQuestionInput', 'aiSendBtn', 'aiClearHistoryBtn',
    'aiGoSettingsBtn', 'aiNavEntry', 'aiConfirmHost', 'aiCloseBtn'];
  for (const id of ids) registry[id] = makeEl('div');
  registry.aiDrawer.classList.add('hidden');
  const document = {
    readyState: 'complete',
    getElementById: (id) => registry[id] || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {},
    createElement: (t) => makeEl(t),
    body: makeEl('body'),
  };
  const apiCalls = { ask: [], execute: [], probe: [], history: [] };
  const api = {
    aiAsk: async (payload) => { apiCalls.ask.push(payload); return { ok: true, text: 'تمام، دي خلاصة الطلب.' }; },
    aiExecute: async (payload) => { apiCalls.execute.push(payload); return { ok: true }; },
    aiProbe: async () => { apiCalls.probe.push(1); return { state: 'ok' }; },
    aiHistory: async (op) => { apiCalls.history.push(op); return { ok: true, messages: [] }; },
    openExternal: async () => true,
  };
  const ctx = {
    console, setTimeout, clearTimeout,
    document,
    window: null,
    localStorage: {
      _s: {},
      getItem(k) { return k in this._s ? this._s[k] : null; },
      setItem(k, v) { this._s[k] = String(v); },
      removeItem(k) { delete this._s[k]; },
    },
    navigator: { onLine: true, clipboard: { writeText: async () => {} } },
    api,
    AiRedact: require(path.join(ROOT, 'js', 'ai', 'redact.js')),
    AiActions: require(path.join(ROOT, 'js', 'ai', 'actions.js')),
    AiDailyBrief: require(path.join(ROOT, 'js', 'ai', 'dailyBrief.js')),
    AiWhatsappTemplates: catalog,
    logActivity: () => {},
    toast: () => {},
    nav: () => {},
    currentPageId: () => 'orders',
    getMyPermissions: () => ({ role: 'owner', pages: ['orders', 'products', 'customers', 'debts', 'settings'], actions: ['orders.changeStatus', 'products.edit'] }),
    can: () => true,
    canSee: () => true,
    computeTodayTasks: () => ({ tasks: { lowStock: { count: 0 }, debts: { count: 0 }, incomplete: { count: 0, offline: false }, lateCount: 0, allClear: true } }),
    td: () => '2026-11-30',
    orders: [],
    storeOrders: [],
    storeProducts: [],
    products: [],
    storeInventoryMap: {},
    loadCodDebts: () => [],
    setStoreOrderStatus: () => {},
    updateStockOnly: () => {},
    StoreFB: {},
    firebase: { auth: () => ({ currentUser: { getIdToken: async () => 'fake-token' } }) },
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  vm.createContext(ctx);
  for (const f of ['redact.js', 'actions.js', 'dailyBrief.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'ai', f), 'utf8'), ctx, { filename: 'js/ai/' + f });
  }
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'ai', 'assistantPanel.js'), 'utf8'), ctx, { filename: 'js/ai/assistantPanel.js' });
  const AiPanel = vm.runInContext('AiPanel', ctx);
  return { ctx, registry, apiCalls, AiPanel };
}

function logText(w) {
  return w.registry.aiChatLog.children.map((c) => c.textContent).join('\n');
}

test('panel: drawer opens and closes (J1)', () => {
  const w = makeWorld();
  assert.equal(w.AiPanel.isAiDrawerOpen(), false);
  assert.equal(w.AiPanel.openAssistant(), true);
  assert.equal(w.AiPanel.isAiDrawerOpen(), true);
  assert.equal(w.registry.aiDrawer.classList.contains('hidden'), false);
  w.AiPanel.closeAssistant();
  assert.equal(w.AiPanel.isAiDrawerOpen(), false);
  assert.equal(w.registry.aiDrawer.classList.contains('hidden'), true);
});

test('panel: context chip shows the page + selected row (last 6 chars only)', () => {
  const w = makeWorld();
  w.AiPanel.openAssistant();
  w.AiPanel.setAiSelectedRow('order', 'ord-abcdef123456');
  const chip = w.registry.aiContextChip.children[0];
  const text = chip.children.map((c) => c.textContent).join('');
  assert.ok(text.includes('الطلبات'), 'page label, got: ' + text);
  assert.ok(text.includes('#123456'), 'last 6 chars only, got: ' + text);
  assert.ok(!text.includes('abcdef'), 'the full id must never show in the chip');
  assert.ok(chip.children.some((c) => c.textContent === '✕'), 'X removes the row context');
});

test('panel: history is stored redacted and capped at 50', () => {
  const w = makeWorld();
  for (let i = 0; i < 55; i++) w.AiPanel.addMessage('user', 'سؤال ' + i);
  assert.equal(w.AiPanel.getHistory().length, 50, 'last 50 only');
  assert.equal(w.AiPanel.getHistory()[0].text, 'سؤال 5', 'oldest dropped');
  w.AiPanel.addMessage('user', 'كلم 01001234567');
  const last = w.AiPanel.getHistory().slice(-1)[0];
  assert.ok(!last.text.includes('01001234567'), 'phones never stored');
  assert.ok(last.text.includes('[تليفون]'));
  w.AiPanel.clearHistory();
  assert.equal(w.AiPanel.getHistory().length, 0);
});

test('panel (§10.9): offline → local answer, labelled, ai:ask never called', async () => {
  const w = makeWorld();
  w.ctx.api.aiProbe = async () => ({ state: 'offline' });
  w.AiPanel.openAssistant();
  const res = await w.AiPanel.sendQuestion('إيه الطلبات الجديدة النهاردة؟');
  assert.equal(res.kind, 'local');
  assert.equal(w.apiCalls.ask.length, 0, 'no model call offline');
  assert.ok(logText(w).includes('طلب جديد'), 'local answer rendered, got: ' + logText(w));
});

test('panel: no-key → refusal + settings hint, ai:ask never called', async () => {
  const w = makeWorld();
  w.ctx.api.aiProbe = async () => ({ state: 'no-key' });
  w.AiPanel.openAssistant();
  const res = await w.AiPanel.sendQuestion('لخّص الطلبات الجديدة');
  assert.equal(res.kind, 'refused');
  assert.equal(w.apiCalls.ask.length, 0);
  assert.ok(logText(w).includes('مش متفعل'), 'got: ' + logText(w));
});

test('panel (§10.11): model output with <script> renders as text, never executes', async () => {
  const w = makeWorld();
  w.ctx.api.aiAsk = async () => ({ ok: true, text: '<script>alert(1)</script> خلاصة' });
  w.AiPanel.openAssistant();
  await w.AiPanel.sendQuestion('لخّص الطلب ده');
  const msgs = w.registry.aiChatLog.children;
  const last = msgs[msgs.length - 1];
  assert.equal(last.textContent, '<script>alert(1)</script> خلاصة', 'raw text via textContent');
  assert.equal(last.children.length, 0, 'no element was created from the model output');
});

test('panel (§10.7): customer-replies asking about debts is refused (canSee on questions)', async () => {
  const w = makeWorld();
  w.ctx.currentPageId = () => 'debts';
  w.ctx.getMyPermissions = () => ({ role: 'customer-replies', pages: ['orders'], actions: [] });
  w.ctx.canSee = (p) => p !== 'debts';
  w.ctx.can = () => false;
  w.AiPanel.openAssistant();
  const res = await w.AiPanel.sendQuestion('مين عليه أكتر ديون؟');
  assert.equal(res.kind, 'refused');
  assert.equal(res.reason, 'no-page-access');
  assert.equal(w.apiCalls.ask.length, 0, 'the question never reaches the model');
  assert.ok(logText(w).includes('مش من الصفحات المتاحة لدورك'));
});

test('panel (§10.7): question refused while permissions are unresolved (fail-closed, Goldfish M1)', async () => {
  const w = makeWorld();
  w.ctx.getMyPermissions = () => null;
  // team.js canSee() fails OPEN on a null myPermissions — the gate must
  // check `resolved` first and refuse, never rely on canSee() alone.
  w.ctx.canSee = () => true;
  w.AiPanel.openAssistant();
  const res = await w.AiPanel.sendQuestion('لخّص الطلب ده');
  assert.equal(res.kind, 'refused');
  assert.equal(res.reason, 'no-page-access');
  assert.equal(w.apiCalls.ask.length, 0, 'the question never reaches the model');
  assert.ok(logText(w).includes('مش من الصفحات المتاحة لدورك'));
});

test('panel (§10.6/4): forbidden action → polite refusal, no confirm card, no execute', async () => {
  const w = makeWorld();
  w.ctx.api.aiAsk = async () => ({ ok: true, text: '{"action":"order.delete","id":"ord-1"}' });
  w.AiPanel.openAssistant();
  const res = await w.AiPanel.sendQuestion('احذف الطلب ده');
  assert.equal(res.kind, 'forbidden');
  assert.equal(w.registry.aiConfirmHost.children.length, 0, 'no confirm card for a forbidden action');
  assert.equal(w.apiCalls.execute.length, 0);
  assert.ok(logText(w).includes('مقدرش أعمل ده من المساعد'), 'got: ' + logText(w));
});

test('panel (§10.6): valid action → confirm card; confirm executes once; double confirm does not re-execute', async () => {
  const w = makeWorld();
  const executed = [];
  w.ctx.storeOrders = [{ id: 'ord-1', status: 'in_transit' }];
  w.ctx.setStoreOrderStatus = async (id, from, to) => { executed.push([id, from, to]); };
  w.ctx.api.aiAsk = async () => ({ ok: true, text: '{"action":"order.setStatus","id":"ord-1","to":"delivered"}' });
  w.AiPanel.openAssistant();
  w.AiPanel.setAiSelectedRow('order', 'ord-1');
  const res = await w.AiPanel.sendQuestion('غيّر حالة الطلب ده لـ تم التوصيل');
  assert.equal(res.kind, 'action');
  assert.equal(executed.length, 0, 'no execution before confirm');
  assert.equal(w.registry.aiConfirmHost.children.length, 1, 'the confirm card shows');
  const card = w.registry.aiConfirmHost.children[0];
  const okBtn = card.children[2].children[0];
  okBtn.click();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(executed.length, 1, 'one execution after confirm');
  assert.deepEqual(executed[0], ['ord-1', 'in_transit', 'delivered']);
  assert.equal(w.apiCalls.execute.length, 1, 'ai:execute was consulted once');
  // Double confirm: the button is disabled and the card is claimed.
  okBtn.click();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(executed.length, 1, 'a double confirm must not execute twice');
});

test('panel (§10.18): returned goes via requestStoreReturn, never setStoreOrderStatus', async () => {
  const w = makeWorld();
  const statusCalls = [];
  const returnCalls = [];
  w.ctx.storeOrders = [{ id: 'ord-1', status: 'delivered' }];
  w.ctx.setStoreOrderStatus = async (...a) => { statusCalls.push(a); };
  w.ctx.StoreFB = { requestStoreReturn: async (order) => { returnCalls.push(order.id); } };
  w.ctx.api.aiAsk = async () => ({ ok: true, text: '{"action":"order.setStatus","id":"ord-1","to":"returned"}' });
  w.AiPanel.openAssistant();
  w.AiPanel.setAiSelectedRow('order', 'ord-1');
  await w.AiPanel.sendQuestion('رجّع الطلب ده');
  const card = w.registry.aiConfirmHost.children[0];
  card.children[2].children[0].click();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(returnCalls.length, 1, 'the return-request path ran');
  assert.equal(statusCalls.length, 0, 'setStoreOrderStatus must never run for a return');
});

test('panel (§10.18): duplicate return request reports already-pending, not success (Goldfish M4)', async () => {
  const w = makeWorld();
  w.ctx.storeOrders = [{ id: 'ord-1', status: 'delivered' }];
  w.ctx.StoreFB = { requestStoreReturn: async () => ({ ok: false, reason: 'already-pending' }) };
  w.ctx.api.aiAsk = async () => ({ ok: true, text: '{"action":"order.setStatus","id":"ord-1","to":"returned"}' });
  w.AiPanel.openAssistant();
  w.AiPanel.setAiSelectedRow('order', 'ord-1');
  await w.AiPanel.sendQuestion('رجّع الطلب ده');
  const card = w.registry.aiConfirmHost.children[0];
  card.children[2].children[0].click();
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(logText(w).includes('معلّق أصلًا'), 'duplicate reported, got: ' + logText(w));
  assert.ok(!logText(w).includes('تم إرسال طلب الاسترجاع'), 'no false success message');
});

test('panel (§10.18): returned with no Item-4 path fails closed', async () => {
  const w = makeWorld();
  w.ctx.storeOrders = [{ id: 'ord-1', status: 'delivered' }];
  w.ctx.StoreFB = {}; // no requestStoreReturn — Item 4 not shipped
  w.ctx.api.aiAsk = async () => ({ ok: true, text: '{"action":"order.setStatus","id":"ord-1","to":"returned"}' });
  w.AiPanel.openAssistant();
  w.AiPanel.setAiSelectedRow('order', 'ord-1');
  await w.AiPanel.sendQuestion('رجّع الطلب ده');
  const card = w.registry.aiConfirmHost.children[0];
  card.children[2].children[0].click();
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(logText(w).includes('مش متاح لسه'), 'fail-closed message, got: ' + logText(w));
});

test('panel: local answers — debts from the local ledger, guide, needs-connection', () => {
  const w = makeWorld();
  w.ctx.loadCodDebts = () => [
    { orderId: 'o1', customerName: 'منى', remaining: 400 },
    { orderId: 'o2', customerName: 'سمير', remaining: 150 },
  ];
  const debts = w.AiPanel.localAnswer('مين عليه أكتر ديون؟', 'debts');
  assert.equal(debts.tag, 'local');
  assert.ok(debts.text.includes('منى'), 'top debtor first, got: ' + debts.text);
  assert.ok(debts.text.includes('400'));
  const guide = w.AiPanel.localAnswer('اشرح لي إعدادات التوصيل', 'settings');
  assert.equal(guide.tag, 'local');
  assert.ok(guide.text.includes('الإعدادات'));
  const nope = w.AiPanel.localAnswer('اكتب لي قصيدة عن المتجر', 'orders');
  assert.equal(nope.tag, 'needs-connection');
  assert.ok(nope.text.includes('محتاج اتصال'));
});

test('panel (§10.13): diagnostics logs carry numbers only — no phone, no question text', async () => {
  const w = makeWorld();
  const logs = [];
  w.ctx.logActivity = (action, detail) => { logs.push(action + ' ' + (detail || '')); };
  w.ctx.api.aiProbe = async () => ({ state: 'offline' });
  w.AiPanel.openAssistant();
  await w.AiPanel.sendQuestion('كلم 01001234567 عن طلبه');
  assert.ok(logs.length > 0, 'something was logged');
  for (const line of logs) {
    assert.ok(!line.includes('01001234567'), 'a phone leaked into the log: ' + line);
    assert.ok(!line.includes('كلم'), 'question text leaked into the log: ' + line);
  }
  assert.ok(logs.some((l) => l.startsWith('ai.request intent=')), 'ai.request logs intent + length, got: ' + logs.join(' | '));
  assert.ok(logs.some((l) => l.startsWith('ai.redaction.applied')), 'the redaction itself is logged with a count');
});

test('panel: ask payload is redacted + structural, history is last 4 only', () => {
  const w = makeWorld();
  w.ctx.storeOrders = [{ id: 'ord-1', status: 'delivered', total: 500, items: [{}], customerName: 'أحمد', customerPhone: '01001234567', address: 'القاهرة' }];
  w.AiPanel.setAiSelectedRow('order', 'ord-1');
  for (let i = 0; i < 6; i++) w.AiPanel.addMessage(i % 2 ? 'assistant' : 'user', 'msg ' + i);
  const payload = w.AiPanel.buildAskPayload('كلم 01001234567 عن الطلب', 'orders');
  assert.ok(!payload.question.includes('01001234567'), 'the question is redacted before send');
  assert.ok(!JSON.stringify(payload.context).includes('أحمد'), 'no customer name in the structural context');
  assert.ok(!JSON.stringify(payload.context).includes('01001234567'), 'no phone in the context');
  assert.equal(payload.context.data.status, 'delivered');
  assert.equal(payload.history.length, 4, 'last 4 turns only');
  assert.equal(payload.pageId, 'orders');
});

test('panel (1.1.10 item 5): all 15 drawer classes are defined in index.html CSS', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  assert.ok(style.length > 0, 'the <style> block must exist');
  const classes = ['ai-confirm-title', 'ai-confirm-body', 'ai-confirm-btns', 'ai-wa-card', 'ai-wa-text',
    'ai-ctx', 'ai-ctx-label', 'ai-ctx-row', 'ai-ctx-x', 'ai-ctx-inc',
    'ai-brief-row', 'ai-brief-label', 'ai-brief-count', 'ai-brief-clear', 'ai-chip-offline'];
  const missing = classes.filter((c) => !new RegExp('\\.' + c + '[\\s:{]').test(style));
  assert.deepEqual(missing, [], 'every drawer class must have a CSS rule');
  // The offline hover must keep the faded text: .ai-chip:hover sets
  // color:var(--acctx) at the same specificity, so .ai-chip-offline:hover
  // has to re-assert color:var(--t3) — and come after .ai-chip:hover.
  assert.ok(/\.ai-chip-offline:hover\{[^}]*color:var\(--t3\)/.test(style),
    'the offline hover must re-assert the faded text color');
  assert.ok(style.indexOf('.ai-chip-offline:hover') > style.indexOf('.ai-chip:hover'),
    'the offline hover rule must come after .ai-chip:hover to win the tie');
});

test('panel (1.1.10 item 5): context chip has ONE checkbox — the .cbx component', () => {
  const w = makeWorld();
  w.AiPanel.openAssistant();
  w.AiPanel.setAiSelectedRow('order', 'ord-abcdef123456');
  const chip = w.registry.aiContextChip.children[0];
  const labels = chip.children.filter((c) => c.tagName === 'label');
  assert.equal(labels.length, 1, 'one include label');
  const label = labels[0];
  assert.ok(label.className.split(' ').includes('cbx'), 'the label is a .cbx, got: ' + label.className);
  assert.ok(label.className.split(' ').includes('ai-ctx-inc'), 'got: ' + label.className);
  const inputs = label.children.filter((c) => c.tagName === 'input');
  assert.equal(inputs.length, 1, 'exactly one native checkbox inside the label');
  const boxes = label.children.filter((c) => c.className === 'cbx-box');
  assert.equal(boxes.length, 1, 'one .cbx-box check mark — no double checkbox');
});

test('panel (1.1.10 item 5): offline chips carry ai-chip-offline + the "needs connection" title', () => {
  const w = makeWorld();
  w.AiPanel._setProbeState('offline');
  w.AiPanel.renderChips();
  const chips = w.registry.aiChips.children;
  assert.ok(chips.length > 0, 'chips render');
  for (const chip of chips) {
    assert.ok(chip.classList.contains('ai-chip-offline'), 'offline chip is marked');
    assert.equal(chip.title, 'محتاج اتصال');
    assert.equal(chip.disabled, false, 'an offline chip is still clickable, never a dead button');
  }
});

test('panel (1.1.10 item 5): confirm card uses the styled title/body/buttons classes', async () => {
  const w = makeWorld();
  w.ctx.storeOrders = [{ id: 'ord-1', status: 'in_transit' }];
  w.ctx.setStoreOrderStatus = async () => {};
  w.ctx.api.aiAsk = async () => ({ ok: true, text: '{"action":"order.setStatus","id":"ord-1","to":"delivered"}' });
  w.AiPanel.openAssistant();
  w.AiPanel.setAiSelectedRow('order', 'ord-1');
  await w.AiPanel.sendQuestion('غيّر حالة الطلب ده لـ تم التوصيل');
  const card = w.registry.aiConfirmHost.children[0];
  assert.equal(card.className, 'ai-confirm');
  assert.equal(card.children[0].className, 'ai-confirm-title');
  assert.equal(card.children[1].className, 'ai-confirm-body');
  assert.equal(card.children[2].className, 'ai-confirm-btns');
});

test('panel (1.1.10 item 7): the settings guide summary states the assistant can change orders/stock', () => {
  const w = makeWorld();
  const guide = w.AiPanel.localAnswer('اشرح لي إعدادات التوصيل', 'settings');
  assert.equal(guide.tag, 'local');
  assert.ok(guide.text.includes('يقدر يغيّر حالة طلب أو مخزون'), 'got: ' + guide.text);
  assert.ok(guide.text.includes('مبيغيّرش أي قيمة إعدادات'), 'the settings boundary stays in the summary');
});
