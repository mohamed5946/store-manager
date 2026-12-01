// Store texts section (1.1.11): field table, save/reset rules, owner
// guard, CSP numbers, and the Settings card placement. Static checks
// read the files; behaviour checks load js/store-texts.js in a stub
// DOM vm world (same convention as test/settings.test.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const storeTextsSrc = fs.readFileSync(path.join(ROOT, 'js', 'store-texts.js'), 'utf8');
const settingsSrc = fs.readFileSync(path.join(ROOT, 'js', 'settings.js'), 'utf8');
const cspSrc = fs.readFileSync(path.join(ROOT, 'js', 'csp-handlers.js'), 'utf8');

const EXPECTED_TABS = [
  ['identity', 'الهوية'], ['hero', 'الواجهة Hero'], ['header', 'الهيدر والتنقل'],
  ['products', 'المنتجات'], ['cart', 'السلة والطلب'], ['footer', 'الفوتر'],
  ['feedback', 'بانر الملاحظات'], ['system', 'رسائل النظام'], ['template', 'نصوص القالب النشط'],
];
const TEMPLATE_IDS = ['classic', 'bazaar', 'gallery', 'scroll', 'speclab', 'boutique'];
const DEL = { __delete: true }; // stands in for FieldValue.delete()

// ---- Static: card placement and wiring ----

test('store texts: card sits inside #pg-settings after governorates, before deletion', () => {
  const settingsStart = html.indexOf('<div id="pg-settings"');
  const gov = html.indexOf('محافظات التوصيل', settingsStart);
  const card = html.indexOf('id="storeTextsCard"', settingsStart);
  const del = html.indexOf('حذف الطلبات الناقصة تلقائياً', settingsStart);
  assert.ok(gov !== -1 && card !== -1 && del !== -1, 'governorates card, store-texts card and deletion card must all exist');
  assert.ok(gov < card && card < del, 'store-texts card must come after governorates and before deletion');
});

test('store texts: 9 tab panels in order; template panel carries the shared reset number', () => {
  for (const [id] of EXPECTED_TABS) {
    assert.ok(html.includes('id="stTab-' + id + '"'), 'panel stTab-' + id + ' must exist');
  }
  const order = EXPECTED_TABS.map(([id]) => html.indexOf('id="stTab-' + id + '"'));
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1], 'panels must be in tab order');
  const tplTag = html.match(/<div id="stTab-template"[^>]*>/);
  assert.ok(tplTag && tplTag[0].includes('data-eh-click="164"'), 'template panel must carry data-eh-click="164"');
  assert.ok(html.includes('id="storeTextsSave"'), 'save button must exist');
  const saveTag = html.match(/<button[^>]*id="storeTextsSave"[^>]*>/);
  assert.ok(saveTag && saveTag[0].includes('data-eh-click="163"'), 'save button must carry data-eh-click="163"');
  assert.ok(html.includes('id="storeTextsLocked"'), 'owner lock line must exist');
});

test('store texts: script loads right after settings.js; no diagnostics field', () => {
  const settingsIdx = html.indexOf('<script src="js/settings.js">');
  const textsIdx = html.indexOf('<script src="js/store-texts.js">');
  assert.ok(settingsIdx !== -1 && textsIdx > settingsIdx, 'js/store-texts.js must load after js/settings.js');
  const cardStart = html.indexOf('id="storeTextsCard"');
  const cardEnd = html.indexOf('حذف الطلبات الناقصة تلقائياً', cardStart);
  const cardHtml = html.slice(cardStart, cardEnd);
  assert.ok(!/diagnostic/i.test(cardHtml), 'the new card must not mention diagnostics');
  assert.ok(!/diagnostic/i.test(storeTextsSrc), 'js/store-texts.js must not mention diagnostics');
});

test('store texts: no formulaic filler in the new code', () => {
  for (const banned of ['AI-generated', 'as an AI', 'Muse', 'Claude', 'ChatGPT']) {
    assert.ok(!storeTextsSrc.includes(banned), 'js/store-texts.js must not contain ' + banned);
  }
});

test('store texts: CSP binds 163 (save) and 164 (reset) exist once each; header counts updated', () => {
  assert.equal((cspSrc.match(/bind\(163, 'click'/g) || []).length, 1, 'bind 163 must exist once');
  assert.equal((cspSrc.match(/bind\(164, 'click'/g) || []).length, 1, 'bind 164 must exist once');
  assert.ok(cspSrc.includes('saveStoreTexts()'), 'bind 163 must call saveStoreTexts');
  assert.ok(cspSrc.includes("closest('[data-reset-field]')"), 'bind 164 must read data-reset-field');
  assert.ok(cspSrc.includes('resetTemplateField('), 'bind 164 must call resetTemplateField');
  const header = cspSrc.match(/^\/\/ Counts: (.+)\.$/m);
  assert.ok(header, 'the Counts header line must exist');
  assert.ok(!cspSrc.includes('data-eh-click="163"'), 'csp-handlers.js must not carry the static number as an attribute');
  // Every header number must equal the bind() calls counted from the
  // code for that event — never copied from the header itself.
  const counted = {};
  for (const m of cspSrc.matchAll(/bind\(\d+, '([a-z]+)'/g)) {
    counted[m[1]] = (counted[m[1]] || 0) + 1;
  }
  const claimed = {};
  for (const m of header[1].matchAll(/(\d+) (\w+)/g)) claimed[m[2]] = Number(m[1]);
  assert.deepEqual(claimed, counted, 'header counts must match the counted bind() calls, got: ' + header[1]);
  assert.equal(Object.keys(counted).length, 6, 'six event kinds must be bound');
});

// ---- vm world for the module ----

function fakeEl(attrs) {
  const el = {
    _attrs: Object.assign({}, attrs || {}),
    style: {}, disabled: false, value: '', checked: false, innerHTML: '', textContent: '',
    _cls: new Set(),
    classList: null,
    getAttribute(k) { return (k in this._attrs) ? this._attrs[k] : null; },
    setAttribute(k, v) { this._attrs[k] = v; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    closest() { return null; },
  };
  el.classList = {
    add(c) { el._cls.add(c); },
    remove(c) { el._cls.delete(c); },
    toggle(c, f) { if (f) el._cls.add(c); else el._cls.delete(c); },
    contains(c) { return el._cls.has(c); },
  };
  return el;
}

function makeWorld(opts) {
  const o = opts || {};
  const els = {};
  const toasts = [];
  const card = fakeEl({ id: 'storeTextsCard' });
  const tabsEl = fakeEl({ id: 'stTabs' });
  const panels = {};
  for (const [id] of EXPECTED_TABS) panels['stTab-' + id] = fakeEl({ id: 'stTab-' + id });
  const saveBtn = fakeEl({ id: 'storeTextsSave' });
  const lockLine = fakeEl({ id: 'storeTextsLocked' });
  const lockBadge = fakeEl({ id: 'storeTextsLock' });
  els.storeTextsCard = card;
  els.stTabs = tabsEl;
  els.storeTextsSave = saveBtn;
  els.storeTextsLocked = lockLine;
  els.storeTextsLock = lockBadge;
  Object.assign(els, panels);
  // Fake inputs the card reports for [data-st-field] queries.
  let inputs = o.inputs || [];
  let buttons = o.buttons || [];
  card.querySelectorAll = (sel) => {
    if (sel === '[data-st-field]') return inputs;
    if (sel === 'button') return buttons;
    if (sel === '[data-st-row]') return o.rows || [];
    if (sel === '[data-st-carthead]') return o.cartHeads || [];
    if (sel === 'button[data-reset-field]') return o.resetButtons || [];
    if (sel === '[data-st-note]') return o.notes || [];
    if (sel.indexOf('[data-st-field="') === 0) {
      const field = sel.match(/"([^"]+)"/)[1];
      return inputs.filter((e) => e.getAttribute('data-st-field') === field);
    }
    return [];
  };
  tabsEl.querySelectorAll = () => o.tabButtons || [];
  const fb = {
    state: { connected: o.connected !== false },
    fetchCalls: [],
    writeCalls: [],
    fetchSettingsDoc(docId) {
      fb.fetchCalls.push(docId);
      return Promise.resolve((o.docs && o.docs[docId]) || {});
    },
    auditedWrite(args) { fb.writeCalls.push(args); return Promise.resolve(); },
  };
  const ctx = {
    console, setTimeout, clearTimeout,
    App: {},
    isArabic: true,
    storePointer: o.pointer || { templateId: 'classic' },
    _storeLiveTemplateId: '',
    __owner: o.owner !== false,
    isOwner() { return ctx.__owner; },
    toast(msg, type) { toasts.push({ msg, type: type || 'suc' }); },
    $: (id) => els[id] || null,
    escHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); },
    document: { getElementById: (id) => els[id] || null, querySelector: () => null, querySelectorAll: () => [], createElement: () => fakeEl() },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    _els: els, _toasts: toasts, _fb: fb, _card: card,
    _setInputs(list) { inputs = list; },
    _setButtons(list) { buttons = list; },
    _setDocs(list) { o.docs = list; },
  };
  ctx.window = ctx;
  ctx.firebase = { firestore: { FieldValue: { delete: () => DEL } } };
  ctx.StoreFB = fb;
  vm.createContext(ctx);
  vm.runInContext(storeTextsSrc, ctx, { filename: 'js/store-texts.js' });
  return ctx;
}

function table(ctx) { return vm.runInContext('App.storeTexts.STORE_TEXT_FIELDS', ctx); }
function tabs(ctx) { return vm.runInContext('App.storeTexts.STORE_TEXT_TABS', ctx); }

// ---- Field table ----

test('store texts: 9 tabs in the required order with the required names', () => {
  const ctx = makeWorld();
  const got = tabs(ctx).map((t) => [t.id, t.name]);
  // JSON round-trip: the table lives in the vm realm, whose Array
  // prototype differs from this realm's, so deepEqual would fail on
  // reference inequality despite identical structure.
  assert.equal(JSON.stringify(got), JSON.stringify(EXPECTED_TABS));
});

test('store texts: every field has a tab, doc, field, kind, label and default', () => {
  const ctx = makeWorld();
  const fields = table(ctx);
  const tabIds = new Set(EXPECTED_TABS.map(([id]) => id));
  const kinds = new Set(['text', 'area', 'url', 'tpl', 'announce']);
  for (const f of fields) {
    assert.ok(tabIds.has(f.t), 'unknown tab for ' + f.f);
    assert.ok(typeof f.d === 'string' && f.d.length > 0, 'missing doc for ' + f.f);
    assert.ok(!f.d.includes('/'), 'doc must be a direct doc, not a subcollection path: ' + f.d);
    assert.ok(typeof f.f === 'string' && /^[A-Za-z][A-Za-z0-9]*$/.test(f.f), 'bad field name: ' + f.f);
    assert.ok(kinds.has(f.k), 'bad kind for ' + f.f + ': ' + f.k);
    assert.ok(typeof f.l === 'string' && f.l.length > 0, 'missing Arabic label for ' + f.f);
    assert.ok(typeof f.le === 'string' && f.le.length > 0, 'missing English label for ' + f.f);
    assert.ok(typeof f.v === 'string', 'default must be a string for ' + f.f);
  }
});

test('store texts: defaults are non-empty except image URLs and the announcement bar', () => {
  const ctx = makeWorld();
  for (const f of table(ctx)) {
    if (f.k === 'url' || f.f === 'announcementBar') continue;
    assert.ok(f.v.length > 0, 'empty default for ' + f.d + '/' + f.f);
  }
});

test('store texts: field counts per tab match the design', () => {
  const ctx = makeWorld();
  const counts = {};
  for (const f of table(ctx)) counts[f.t] = (counts[f.t] || 0) + 1;
  assert.deepEqual(counts, {
    identity: 3, hero: 7, header: 16, products: 17, cart: 50,
    footer: 11, feedback: 7, system: 26, template: 99,
  });
});

test('store texts: classic has 19 fields — navShop/navStore are gone', () => {
  const ctx = makeWorld();
  const classic = table(ctx).filter((f) => f.t === 'template' && f.p === 'classic');
  assert.equal(classic.length, 19, 'classic must have 19 fields, got ' + classic.length);
  assert.ok(!classic.some((f) => f.f === 'navShop'), 'navShop must be gone: «تسوق» is the brand tagline, not a nav link');
  assert.ok(!classic.some((f) => f.f === 'navStore'), 'navStore must be gone: «المتجر» is the brand name, not a nav link');
  assert.ok(classic.some((f) => f.f === 'navSections'), 'navSections stays: a real nav link');
  assert.ok(classic.some((f) => f.f === 'navOffers'), 'navOffers stays: a real nav link');
});

test('store texts: no duplicate Firestore paths except the documented shared field', () => {
  const ctx = makeWorld();
  const seen = {};
  for (const f of table(ctx)) {
    const key = f.d + '/' + f.f;
    seen[key] = (seen[key] || 0) + 1;
  }
  const dups = Object.entries(seen).filter(([, n]) => n > 1);
  assert.deepEqual(dups, [['copy/continueShopping', 2]], 'only continueShopping may appear twice (cart + success cards)');
  assert.equal(seen['copy/checkoutBtn'], 1, 'checkoutBtn is one field shared by two places on the site');
  assert.equal(seen['copy/outOfStockBadge'], 1, 'outOfStockBadge is one field shared by badge and button');
});

test('store texts: template docs are the six templateCopy_<id> docs, never a subcollection', () => {
  const ctx = makeWorld();
  const docs = new Set(table(ctx).filter((f) => f.t === 'template').map((f) => f.d));
  assert.deepEqual([...docs].sort(), TEMPLATE_IDS.map((id) => 'templateCopy_' + id).sort());
  assert.ok(!storeTextsSrc.includes('templateCopy/'), 'no templateCopy/ subcollection path anywhere');
  assert.ok(!table(ctx).some((f) => f.d === 'templateCopy_souqna'), 'no field may target a templateCopy_souqna doc');
});

test('store texts: every tpl field carries exactly one valid placeholder; others carry none', () => {
  const ctx = makeWorld();
  const allowed = new Set(['pct', 'amount', 'qty', 'id', 'name', 'gov']);
  for (const f of table(ctx)) {
    const holders = [...f.v.matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]);
    if (f.k === 'tpl') {
      assert.equal(holders.length, 1, f.f + ' must carry exactly one placeholder, got ' + holders.length);
      assert.ok(allowed.has(holders[0]), f.f + ' has an unknown placeholder {' + holders[0] + '}');
    } else {
      assert.equal(holders.length, 0, f.f + ' is not a tpl field but its default has a placeholder');
    }
  }
});

// ---- Pure validation / writes ----

function baseValues(overrides) {
  const v = { 'settings/brandName': 'متجري', 'settings/tagline': 'سطر' };
  return Object.assign(v, overrides || {});
}

test('store texts: empty brandName is refused; over 80 chars is refused', () => {
  const ctx = makeWorld();
  const validate = vm.runInContext('App.storeTexts.validateStoreTextValues', ctx);
  assert.ok(validate(baseValues({ 'settings/brandName': '' })).length > 0, 'blank brandName must fail');
  assert.ok(validate(baseValues({ 'settings/brandName': '   ' })).length > 0, 'spaces-only brandName must fail');
  assert.ok(validate(baseValues({ 'settings/brandName': 'x'.repeat(81) })).length > 0, '81 chars must fail');
  assert.equal(validate(baseValues({ 'settings/brandName': 'x'.repeat(80) })), '', '80 chars must pass');
  assert.equal(validate(baseValues()), '', 'a plain valid set must pass');
});

test('store texts: non-http(s) URLs are refused, http(s) and empty pass', () => {
  const ctx = makeWorld();
  const validate = vm.runInContext('App.storeTexts.validateStoreTextValues', ctx);
  assert.ok(validate(baseValues({ 'settings/logoImageUrl': 'ftp://x/y.png' })).length > 0, 'ftp URL must fail');
  assert.ok(validate(baseValues({ 'homepage/heroImageUrl': 'example.com/x.png' })).length > 0, 'bare host must fail');
  assert.equal(validate(baseValues({ 'settings/logoImageUrl': 'https://x/y.png' })), '', 'https URL must pass');
  assert.equal(validate(baseValues({ 'settings/logoImageUrl': '' })), '', 'empty URL must pass');
});

test('store texts: buildWrites maps every field to its doc; empty becomes delete', () => {
  const ctx = makeWorld();
  const build = vm.runInContext('App.storeTexts.buildStoreTextWrites', ctx);
  const writes = build(baseValues({
    'settings/tagline': '', 'copy/cartLabel': 'العربة', 'homepage/heroTitle': 'عنوان',
  }), 'classic', DEL);
  assert.deepEqual(Object.keys(writes).sort(), [
    'storeSettings/copy', 'storeSettings/design', 'storeSettings/homepage',
    'storeSettings/settings', 'storeSettings/templateCopy_classic',
  ]);
  assert.equal(writes['storeSettings/settings'].brandName, 'متجري');
  assert.equal(writes['storeSettings/settings'].tagline, DEL, 'empty tagline must delete');
  assert.equal(writes['storeSettings/copy'].cartLabel, 'العربة');
  assert.equal(writes['storeSettings/homepage'].heroTitle, 'عنوان');
  assert.equal(writes['storeSettings/design'].announcementBar, DEL, 'empty disabled bar must delete');
  assert.equal(writes['storeSettings/templateCopy_classic'].eyebrow, DEL, 'unfilled template field must delete');
  assert.equal(writes['storeSettings/templateCopy_classic'].navSections, DEL);
  assert.ok(!('storeSettings/templateCopy_bazaar' in writes), 'only the active template doc is written');
});

test('store texts: souqna or unknown template writes no templateCopy doc at all', () => {
  const ctx = makeWorld();
  const build = vm.runInContext('App.storeTexts.buildStoreTextWrites', ctx);
  for (const active of ['souqna', '', 'gateway']) {
    const writes = build(baseValues(), active, DEL);
    assert.ok(!Object.keys(writes).some((k) => k.includes('templateCopy')), 'active=' + active + ' must not write any templateCopy doc');
  }
});

test('store texts: announcement bar saves as an object only when it has text or is enabled', () => {
  const ctx = makeWorld();
  const build = vm.runInContext('App.storeTexts.buildStoreTextWrites', ctx);
  const on = build(baseValues({ 'design/announcementBarText': 'عرض', 'design/announcementBarEnabled': '1' }), 'souqna', DEL);
  assert.equal(JSON.stringify(on['storeSettings/design'].announcementBar), JSON.stringify({ text: 'عرض', enabled: true }));
  const textOnly = build(baseValues({ 'design/announcementBarText': 'عرض' }), 'souqna', DEL);
  assert.equal(JSON.stringify(textOnly['storeSettings/design'].announcementBar), JSON.stringify({ text: 'عرض', enabled: false }));
  const enabledOnly = build(baseValues({ 'design/announcementBarEnabled': '1' }), 'souqna', DEL);
  assert.equal(JSON.stringify(enabledOnly['storeSettings/design'].announcementBar), JSON.stringify({ text: '', enabled: true }));
});

// ---- Behaviour in the fake DOM ----

function inputEl(doc, field, kind, value, checked) {
  const el = fakeEl({ 'data-st-doc': doc, 'data-st-field': field, 'data-st-kind': kind });
  el.value = value || '';
  el.checked = !!checked;
  const row = fakeEl({ 'data-st-row': doc + '/' + field });
  const badge = fakeEl({});
  row.querySelector = (sel) => {
    if (sel === '.st-def-badge') return badge;
    if (sel === '[data-st-kind="announce-text"]') return el;
    if (sel === '[data-st-kind="announce-enabled"]') return el;
    return null;
  };
  el.closest = () => row;
  el._row = row;
  el._badge = badge;
  return el;
}

function textNode(v) { return { nodeType: 3, nodeValue: v }; }

// A built field row: the label's first text node is the field label,
// the badge carries the «default» caption, and an announce row also
// has the checkbox caption label (text node after the box).
function rowEl(doc, field, labelText, opts) {
  const o2 = opts || {};
  const label = fakeEl({});
  const labelTextNode = textNode(labelText);
  label.childNodes = [labelTextNode];
  const badge = fakeEl({});
  badge.textContent = 'افتراضي';
  const row = fakeEl({ 'data-st-row': doc + '/' + field });
  row.querySelector = (sel) => {
    if (sel === 'label') return label;
    if (sel === '.st-def-badge') return badge;
    if (sel === 'label.cbx') return o2.cbx || null;
    return null;
  };
  row._label = label;
  row._labelText = labelTextNode;
  row._badge = badge;
  return row;
}

// Minimal HTML -> fake-DOM parser, just enough for the row markup
// storeTextFieldHtml emits: div[data-st-row] > label (+ badge span,
// optional reset button) + input/textarea/label.cbx. Element nodes
// carry childNodes (text nodes are {nodeType:3, nodeValue}) so the
// retranslate walk operates on the real generated structure, not on
// hand-built rows.
const VOID_TAGS = new Set(['input', 'br', 'hr', 'img', 'meta', 'link']);
function matchesSel(el, sel) {
  const m = sel.match(/^([a-zA-Z0-9]*)?(?:\.([a-zA-Z0-9_-]+))?(?:\[([^\]=]+)="([^"]*)"\])?$/);
  if (!m) return false;
  if (m[1] && el.tagName.toLowerCase() !== m[1].toLowerCase()) return false;
  if (m[2] && !(el._attrs.class || '').split(/\s+/).includes(m[2])) return false;
  if (m[3] && el.getAttribute(m[3]) !== m[4]) return false;
  return true;
}
function fakeNode(tag, attrs) {
  const node = {
    nodeType: 1, tagName: tag.toUpperCase(), _attrs: attrs || {},
    childNodes: [], style: {}, disabled: false, value: '', checked: false,
    getAttribute(k) { return (k in this._attrs) ? this._attrs[k] : null; },
    setAttribute(k, v) { this._attrs[k] = v; },
    querySelector(sel) { const all = this.querySelectorAll(sel); return all[0] || null; },
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        for (const c of (n.childNodes || [])) {
          if (c.nodeType === 1) { if (matchesSel(c, sel)) out.push(c); walk(c); }
        }
      };
      walk(this);
      return out;
    },
    closest() { return null; },
    addEventListener() {},
  };
  Object.defineProperty(node, 'textContent', {
    get() {
      let s = '';
      for (const c of node.childNodes) s += c.nodeType === 3 ? c.nodeValue : c.textContent;
      return s;
    },
    set(v) { node.childNodes = [{ nodeType: 3, nodeValue: String(v) }]; },
    configurable: true,
  });
  Object.defineProperty(node, 'children', {
    get() { return node.childNodes.filter((c) => c.nodeType === 1); },
    configurable: true,
  });
  return node;
}
function parseRowHtml(html) {
  const root = fakeNode('div', {});
  const stack = [root];
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z-]+(?:="[^"]*")?)*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[5] !== undefined) {
      if (m[5]) stack[stack.length - 1].childNodes.push({ nodeType: 3, nodeValue: m[5] });
      continue;
    }
    if (m[1] === '/') { if (stack.length > 1) stack.pop(); continue; }
    const tag = m[2].toLowerCase();
    const attrs = {};
    for (const am of (m[3] || '').matchAll(/([a-zA-Z-]+)="([^"]*)"/g)) attrs[am[1]] = am[2];
    const node = fakeNode(tag, attrs);
    stack[stack.length - 1].childNodes.push(node);
    if (!VOID_TAGS.has(tag) && m[4] !== '/') stack.push(node);
  }
  return root.childNodes.find((c) => c.nodeType === 1);
}

test('store texts: non-owner save and reset are refused before any write', async () => {
  const ctx = makeWorld({ owner: false, inputs: [inputEl('settings', 'brandName', 'text', 'متجري')] });
  const saved = await vm.runInContext('App.storeTexts.saveStoreTexts()', ctx);
  assert.equal(saved, false, 'non-owner save must return false');
  assert.equal(ctx._fb.writeCalls.length, 0, 'non-owner save must not write');
  assert.ok(ctx._toasts.some((t) => t.type === 'err'), 'non-owner save must toast an error');
  const reset = await vm.runInContext("App.storeTexts.resetTemplateField('eyebrow')", ctx);
  assert.equal(reset, false, 'non-owner reset must return false');
  assert.equal(ctx._fb.writeCalls.length, 0, 'non-owner reset must not write');
});

test('store texts: owner save with a blank brandName writes nothing', async () => {
  const ctx = makeWorld({ inputs: [inputEl('settings', 'brandName', 'text', '   ')] });
  const saved = await vm.runInContext('App.storeTexts.saveStoreTexts()', ctx);
  assert.equal(saved, false);
  assert.equal(ctx._fb.writeCalls.length, 0, 'a failed validation must write nothing');
});

test('store texts: owner save writes once with the right operation, then re-reads', async () => {
  const ctx = makeWorld({
    inputs: [
      inputEl('settings', 'brandName', 'text', 'متجري'),
      inputEl('settings', 'tagline', 'text', ''),
      inputEl('copy', 'cartLabel', 'text', 'العربة'),
      inputEl('templateCopy_classic', 'eyebrow', 'text', 'جديد'),
      inputEl('design', 'announcementBar', 'announce-text', 'عرض'),
      inputEl('design', 'announcementBar', 'announce-enabled', '', true),
    ],
  });
  const saved = await vm.runInContext('App.storeTexts.saveStoreTexts()', ctx);
  assert.equal(saved, true);
  assert.equal(ctx._fb.writeCalls.length, 1, 'one auditedWrite for the whole section');
  const call = ctx._fb.writeCalls[0];
  assert.equal(call.operation, 'settings_store_texts');
  assert.equal(JSON.stringify(call.sensitive), '{}');
  assert.equal(call.writes['storeSettings/settings'].brandName, 'متجري');
  assert.equal(call.writes['storeSettings/settings'].tagline, DEL);
  assert.equal(call.writes['storeSettings/copy'].cartLabel, 'العربة');
  assert.equal(call.writes['storeSettings/templateCopy_classic'].eyebrow, 'جديد');
  assert.equal(JSON.stringify(call.writes['storeSettings/design'].announcementBar), JSON.stringify({ text: 'عرض', enabled: true }));
  assert.ok(ctx._toasts.some((t) => t.msg === 'تم حفظ نصوص المتجر'), 'success toast must fire');
  assert.ok(ctx._fb.fetchCalls.length >= 5, 'save must re-read the section after success');
});

test('store texts: reset deletes one template field with its own operation', async () => {
  const ctx = makeWorld();
  const ok = await vm.runInContext("App.storeTexts.resetTemplateField('eyebrow')", ctx);
  assert.equal(ok, true);
  assert.equal(ctx._fb.writeCalls.length, 1);
  const call = ctx._fb.writeCalls[0];
  assert.equal(call.operation, 'settings_store_texts_reset');
  assert.deepEqual(Object.keys(call.writes), ['storeSettings/templateCopy_classic']);
  assert.equal(call.writes['storeSettings/templateCopy_classic'].eyebrow, DEL);
  const wrong = await vm.runInContext("App.storeTexts.resetTemplateField('heroTitle')", ctx);
  assert.equal(wrong, false, 'a bazaar/classic mismatch or a non-template field must not reset');
  assert.equal(ctx._fb.writeCalls.length, 1, 'a refused reset must not write');
});

test('store texts: render reads the five docs in parallel when the template is known', async () => {
  const ctx = makeWorld({
    docs: { settings: { brandName: 'متجري' }, homepage: {}, design: {}, copy: {}, templateCopy_classic: { eyebrow: 'x' } },
  });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.deepEqual([...ctx._fb.fetchCalls].sort(), ['copy', 'design', 'homepage', 'settings', 'templateCopy_classic']);
});

test('store texts: render without a pointer reads four docs and shows loading in the template tab', async () => {
  const ctx = makeWorld({ pointer: {} });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.deepEqual([...ctx._fb.fetchCalls].sort(), ['copy', 'design', 'homepage', 'settings']);
  const panelHtml = vm.runInContext("document.getElementById('stTab-template').innerHTML", ctx);
  assert.ok(panelHtml.includes('جارٍ التحميل'), 'template tab must show loading while the pointer is unknown');
});

test('store texts: template tab shows the souqna note when souqna is active', () => {
  const ctx = makeWorld({ pointer: { templateId: 'souqna' } });
  const panelHtml = vm.runInContext("storeTextTemplatePanelHtml('souqna')", ctx);
  assert.ok(panelHtml.includes('سوقنا نصوصه في التبويبات اللي فوق'), 'souqna must get the note, not fields');
  assert.ok(!panelHtml.includes('data-st-field'), 'souqna panel must render no template fields');
  const classicHtml = vm.runInContext("storeTextTemplatePanelHtml('classic')", ctx);
  assert.ok(classicHtml.includes('data-st-field="eyebrow"'), 'classic panel must render its fields');
  assert.ok(classicHtml.includes('data-reset-field="eyebrow"'), 'classic fields must carry reset buttons');
});

test('store texts: fill shows stored values, defaults with badges, and locks non-owners', async () => {
  const brand = inputEl('settings', 'brandName', 'text', '');
  const tag = inputEl('settings', 'tagline', 'text', '');
  const ctx = makeWorld({
    owner: false,
    docs: { settings: { brandName: 'متجري' }, homepage: {}, design: {}, copy: {}, templateCopy_classic: {} },
    inputs: [brand, tag],
  });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(brand.value, 'متجري', 'stored value must show');
  assert.equal(tag.value, 'كل اللي تحتاجه، في مكان واحد', 'missing value must show the default');
  assert.equal(tag._badge.style.display, '', 'default badge must show for an unstored field');
  assert.equal(brand._badge.style.display, 'none', 'default badge must hide for a stored field');
  assert.equal(brand.disabled, true, 'non-owner fields must be disabled');
  assert.equal(ctx._els.storeTextsSave.disabled, true, 'non-owner save must be disabled');
  assert.equal(ctx._els.storeTextsLocked.style.display, '', 'lock line must show for a non-owner');
  assert.equal(ctx._els.storeTextsLock.style.display, '', 'lock badge must show for a non-owner');
});

test('store texts: switching tabs only toggles visibility and keeps typed edits', async () => {
  const brand = inputEl('settings', 'brandName', 'text', 'متجري');
  const heroBtn = fakeEl({ 'data-tab': 'hero' });
  const idBtn = fakeEl({ 'data-tab': 'identity' });
  const ctx = makeWorld({ inputs: [brand], tabButtons: [idBtn, heroBtn], docs: { settings: {}, homepage: {}, design: {}, copy: {} } });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  brand.value = 'عدّلته';
  const fetchBefore = ctx._fb.fetchCalls.length;
  vm.runInContext("App.storeTexts.switchStoreTextsTab('hero')", ctx);
  assert.equal(ctx._els['stTab-hero']._cls.has('hidden'), false, 'hero panel must show');
  assert.equal(ctx._els['stTab-identity']._cls.has('hidden'), true, 'identity panel must hide');
  assert.equal(brand.value, 'عدّلته', 'a tab switch must not wipe a typed edit');
  assert.equal(ctx._fb.fetchCalls.length, fetchBefore, 'a tab switch must not hit the network');
});

test('store texts: language toggle retranslates the built section in place and keeps typed edits', () => {
  const ctx = makeWorld();
  // The generated HTML must carry the hooks the retranslate pass walks.
  const cartHtml = vm.runInContext("storeTextTabHtml('cart')", ctx);
  assert.ok(cartHtml.includes('data-st-carthead="cartCard"'), 'cart card heading must be marked for retranslate');
  assert.ok(cartHtml.includes('data-st-carthead="formCard"'), 'form card heading must be marked for retranslate');
  assert.ok(cartHtml.includes('data-st-carthead="successCard"'), 'success card heading must be marked for retranslate');
  assert.ok(vm.runInContext("storeTextTemplatePanelHtml('souqna')", ctx).includes('data-st-note="souqna"'), 'template note must be marked for retranslate');
  assert.ok(vm.runInContext("storeTextTemplatePanelHtml('')", ctx).includes('data-st-note="loading"'), 'loading note must be marked for retranslate');

  // A section built in Arabic: tab buttons, two field rows (one with
  // the announce checkbox caption), a cart heading, a template reset
  // button, a template note, and one typed input.
  const idBtn = fakeEl({ 'data-tab': 'identity' });
  idBtn.textContent = 'الهوية';
  const heroBtn = fakeEl({ 'data-tab': 'hero' });
  heroBtn.textContent = 'الواجهة Hero';
  const brandRow = rowEl('settings', 'brandName', 'اسم المتجر');
  const cbxText = textNode(' مفعّل');
  const cbxLabel = fakeEl({});
  cbxLabel.childNodes = [fakeEl({}), fakeEl({}), cbxText];
  const announceRow = rowEl('design', 'announcementBar', 'شريط الإعلانات', { cbx: cbxLabel });
  const cartHead = fakeEl({ 'data-st-carthead': 'cartCard' });
  cartHead.textContent = 'السلة';
  const resetBtn = fakeEl({ 'data-reset-field': 'eyebrow' });
  resetBtn.textContent = 'رجوع لافتراضي القالب';
  const note = fakeEl({ 'data-st-note': 'souqna' });
  note.textContent = 'سوقنا نصوصه في التبويبات اللي فوق؛ التبويب ده للقوالب الستة';
  const brand = inputEl('settings', 'brandName', 'text', 'عدّلته');
  // Two more rows, built from the real generated HTML (not hand-built
  // fakes): the walk must update a label that came out of
  // storeTextFieldHtml.
  const realBrandRow = parseRowHtml(vm.runInContext("storeTextFieldHtml({t:'identity',d:'settings',f:'brandName',k:'text',l:'اسم المتجر',le:'Store name',v:'سوقنا'})", ctx));
  const realAnnounceRow = parseRowHtml(vm.runInContext("storeTextFieldHtml({t:'hero',d:'design',f:'announcementBar',k:'announce',l:'شريط الإعلانات',le:'Announcement bar',v:''})", ctx));
  assert.equal(realBrandRow.querySelector('label').childNodes[0].nodeValue, 'اسم المتجر ', 'the parsed row must carry the generated Arabic label');
  const ctx2 = makeWorld({
    inputs: [brand],
    tabButtons: [idBtn, heroBtn],
    rows: [brandRow, announceRow, realBrandRow, realAnnounceRow],
    cartHeads: [cartHead],
    resetButtons: [resetBtn],
    notes: [note],
  });
  vm.runInContext('storeTextsBuilt = true', ctx2);
  ctx2.isArabic = false; // the toggleLang path flips the flag, then applyLang runs
  assert.equal(vm.runInContext('App.storeTexts.retranslateStoreTextsSection()', ctx2), true);
  assert.equal(idBtn.textContent, 'Identity', 'tab button must follow the language');
  assert.equal(heroBtn.textContent, 'Hero');
  assert.equal(brandRow._labelText.nodeValue, 'Store name', 'field label must follow the language');
  assert.equal(brandRow._badge.textContent, 'default', 'default badge must follow the language');
  assert.equal(announceRow._labelText.nodeValue, 'Announcement bar', 'announce label must follow the language');
  assert.equal(cbxText.nodeValue, ' Enabled', 'announce checkbox caption must follow the language');
  assert.equal(cartHead.textContent, 'Cart', 'cart sub-heading must follow the language');
  assert.equal(resetBtn.textContent, 'Reset to template default', 'template reset button must follow the language');
  assert.equal(note.textContent, 'Souqna texts live in the tabs above; this tab is for the six templates', 'template note must follow the language');
  assert.equal(brand.value, 'عدّلته', 'a typed value must survive the retranslate');
  // The rows parsed from real generated HTML follow the language too.
  assert.equal(realBrandRow.querySelector('label').childNodes[0].nodeValue, 'Store name', 'a label from real generated HTML must follow the language');
  assert.equal(realBrandRow.querySelector('.st-def-badge').textContent, 'default', 'a badge from real generated HTML must follow the language');
  const realCbx = realAnnounceRow.querySelector('label.cbx');
  const realCbxKids = realCbx.childNodes;
  assert.equal(realAnnounceRow.querySelector('label').childNodes[0].nodeValue, 'Announcement bar', 'an announce label from real generated HTML must follow the language');
  assert.equal(realCbxKids[realCbxKids.length - 1].nodeValue, ' Enabled', 'a checkbox caption from real generated HTML must follow the language');
});

test('store texts: toggleLang -> applyLang -> retranslate is wired through the real settings.js', () => {
  const idBtn = fakeEl({ 'data-tab': 'identity' });
  idBtn.textContent = 'الهوية';
  const brandRow = rowEl('settings', 'brandName', 'اسم المتجر');
  const brand = inputEl('settings', 'brandName', 'text', 'عدّلته');
  const ctx = makeWorld({ inputs: [brand], tabButtons: [idBtn], rows: [brandRow] });
  // settings.js needs documentElement for applyLang/applyTheme.
  ctx.document.documentElement = { setAttribute() {}, getAttribute() { return null; } };
  vm.runInContext(settingsSrc, ctx, { filename: 'js/settings.js' });
  assert.equal(vm.runInContext('typeof App.settings.toggleLanguage', ctx), 'function', 'settings.js must expose toggleLanguage');
  vm.runInContext('App.storeTexts.buildStoreTextsSection()', ctx);
  assert.equal(vm.runInContext('isArabic', ctx), true, 'the world starts in Arabic');
  // The real toggle path: toggleLang flips the flag, applyLang runs,
  // and applyLang must call retranslateStoreTextsSection.
  vm.runInContext('App.settings.toggleLanguage()', ctx);
  assert.equal(vm.runInContext('isArabic', ctx), false, 'toggleLanguage must flip the language');
  assert.equal(idBtn.textContent, 'Identity', 'the real toggle path must retranslate tab buttons');
  assert.equal(brandRow._labelText.nodeValue, 'Store name', 'the real toggle path must retranslate field labels');
  assert.equal(brandRow._badge.textContent, 'default', 'the real toggle path must retranslate badges');
  assert.equal(brand.value, 'عدّلته', 'a typed value must survive the real toggle path');
});

test('store texts: a live-sync refill keeps a typed announce edit; the text+checkbox pair refills independently', async () => {
  const brand = inputEl('settings', 'brandName', 'text', '');
  const text = inputEl('design', 'announcementBar', 'announce-text', '');
  const box = inputEl('design', 'announcementBar', 'announce-enabled', '', false);
  const docs = (bar) => ({ settings: { brandName: 'متجري' }, homepage: {}, design: { announcementBar: bar }, copy: {}, templateCopy_classic: {} });
  const ctx = makeWorld({ docs: docs({ text: 'عرض', enabled: true }), inputs: [brand, text, box] });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(text.value, 'عرض', 'first fill must show the stored bar text');
  assert.equal(box.checked, true, 'first fill must show the stored bar state');
  // The owner edits the text while a remote write changes both parts.
  text.value = 'عدّلته';
  ctx._setDocs(docs({ text: 'جديد', enabled: false }));
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(text.value, 'عدّلته', 'a typed announce text must survive the refill');
  assert.equal(box.checked, false, 'an untouched announce checkbox takes the refill');
  // Now the checkbox is the dirty half: re-check it while the text changes remotely.
  box.checked = true;
  ctx._setDocs(docs({ text: 'تالت', enabled: false }));
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(box.checked, true, 'a toggled announce checkbox must survive the refill');
  assert.equal(text.value, 'عدّلته', 'the still-dirty text keeps its edit');
  // Saving clears the map: the next fill takes the stored values in full.
  const saved = await vm.runInContext('App.storeTexts.saveStoreTexts()', ctx);
  assert.equal(saved, true);
  assert.equal(JSON.stringify(ctx._fb.writeCalls[0].writes['storeSettings/design'].announcementBar), JSON.stringify({ text: 'عدّلته', enabled: true }));
  assert.equal(text.value, 'تالت', 'after the save the refill takes the stored text in full');
  assert.equal(box.checked, false, 'after the save the refill takes the stored checkbox in full');
});

test('store texts: a live-sync refill keeps a shared continueShopping edit in both rows', async () => {
  const brand = inputEl('settings', 'brandName', 'text', '');
  const cartRow = inputEl('copy', 'continueShopping', 'text', '');
  const successRow = inputEl('copy', 'continueShopping', 'text', '');
  const docs = (copyValue) => ({ settings: { brandName: 'متجري' }, homepage: {}, design: {}, copy: { continueShopping: copyValue }, templateCopy_classic: {} });
  const ctx = makeWorld({ docs: docs('كمّل تسوق'), inputs: [brand, cartRow, successRow] });
  // Capture the card's input listener so typing can be dispatched like a real keystroke.
  const handlers = {};
  ctx._card.addEventListener = (type, fn) => { handlers[type] = fn; };
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(cartRow.value, 'كمّل تسوق', 'first fill must show the stored value in both rows');
  assert.equal(successRow.value, 'كمّل تسوق');
  // Typing in the cart row mirrors into the success row (the shared field).
  cartRow.value = 'عدّلته';
  handlers.input({ target: cartRow });
  assert.equal(successRow.value, 'عدّلته', 'typing must mirror into the sibling row');
  // A remote write arrives: both dirty rows keep the edit.
  ctx._setDocs(docs('تسوّق تاني'));
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(cartRow.value, 'عدّلته', 'a typed shared edit must survive the refill in the edited row');
  assert.equal(successRow.value, 'عدّلته', 'and in the mirrored sibling row');
  // Saving clears the map: the next fill takes the stored value in full.
  const saved = await vm.runInContext('App.storeTexts.saveStoreTexts()', ctx);
  assert.equal(saved, true);
  assert.equal(cartRow.value, 'تسوّق تاني', 'after the save the refill takes the stored value in full');
  assert.equal(successRow.value, 'تسوّق تاني');
  // One row edited without the mirror: only that row is dirty.
  cartRow.value = 'واحد بس';
  ctx._setDocs(docs('تسوّق تالت'));
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(cartRow.value, 'واحد بس', 'the edited row keeps its edit');
  assert.equal(successRow.value, 'تسوّق تالت', 'the untouched sibling takes the refill');
});

test('store texts: a live-sync refill keeps typed edits; the next save refills fully', async () => {
  const brand = inputEl('settings', 'brandName', 'text', '');
  const tag = inputEl('settings', 'tagline', 'text', '');
  const ctx = makeWorld({
    docs: { settings: { brandName: 'متجري' }, homepage: {}, design: {}, copy: {}, templateCopy_classic: {} },
    inputs: [brand, tag],
  });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(brand.value, 'متجري', 'first fill must show the stored value');
  assert.equal(tag.value, 'كل اللي تحتاجه، في مكان واحد', 'first fill must show the default for a missing field');
  brand.value = 'عدّلته';
  // A remote write arrives (the website-settings listener path):
  // the stored value changes while the owner is typing.
  ctx._setDocs({ settings: { brandName: 'من جهاز تاني' }, homepage: {}, design: {}, copy: {}, templateCopy_classic: {} });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(brand.value, 'عدّلته', 'a live-sync refill must not wipe a typed edit');
  assert.equal(tag.value, 'كل اللي تحتاجه، في مكان واحد', 'an untouched field still takes the refill');
  // Saving takes the typed value in, then the next fill refills fully.
  const saved = await vm.runInContext('App.storeTexts.saveStoreTexts()', ctx);
  assert.equal(saved, true);
  assert.equal(ctx._fb.writeCalls[0].writes['storeSettings/settings'].brandName, 'عدّلته');
  assert.equal(brand.value, 'من جهاز تاني', 'after the save the refill takes the stored value in full');
});

test('store texts: the generated field HTML uses the settings grid and ltr URL inputs', () => {
  const ctx = makeWorld();
  const urlHtml = vm.runInContext("storeTextFieldHtml({t:'identity',d:'settings',f:'logoImageUrl',k:'url',l:'صورة اللوجو',le:'Logo',v:''})", ctx);
  assert.ok(urlHtml.includes('direction:ltr;text-align:left'), 'URL inputs must be ltr like waNumber');
  const areaHtml = vm.runInContext("storeTextFieldHtml({t:'hero',d:'homepage',f:'heroSubtitle',k:'area',l:'فقرة',le:'Para',v:'x'})", ctx);
  assert.ok(areaHtml.includes('<textarea rows="2"'), 'long text must use a textarea');
  assert.ok(areaHtml.includes('fgr full'), 'long text must span the grid');
  const tplHtml = vm.runInContext("storeTextFieldHtml({t:'template',d:'templateCopy_classic',p:'classic',f:'eyebrow',k:'text',l:'سطر',le:'Line',v:'x'})", ctx);
  assert.ok(tplHtml.includes('data-reset-field="eyebrow"'), 'template fields must carry a reset button');
  const sharedHtml = vm.runInContext("storeTextFieldHtml({t:'identity',d:'settings',f:'brandName',k:'text',l:'اسم',le:'Name',v:'سوقنا'})", ctx);
  assert.ok(!sharedHtml.includes('data-reset-field'), 'shared fields must not carry a reset button');
});
