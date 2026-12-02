// Store texts section (1.1.12): field table, save rules, owner guard,
// CSP numbers, and the Home & Design card placement. Static checks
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
  ['identity', 'الهوية'], ['header', 'الهيدر والتنقل'],
  ['products', 'المنتجات'], ['cart', 'السلة والطلب'], ['footer', 'الفوتر'],
  ['feedback', 'بانر الملاحظات'], ['system', 'رسائل النظام'],
];
const DEL = { __delete: true }; // stands in for FieldValue.delete()

// ---- Static: card placement and wiring ----

test('store texts: card sits inside #pg-website-homepage after the announcement card, before the homepage Save', () => {
  const homeStart = html.indexOf('<div id="pg-website-homepage"');
  const announce = html.indexOf('شريط الإعلان والأقسام', homeStart);
  const card = html.indexOf('id="storeTextsCard"', homeStart);
  const save56 = html.indexOf('data-eh-click="56"', homeStart);
  const settingsStart = html.indexOf('<div id="pg-settings"');
  assert.ok(homeStart !== -1 && announce !== -1 && card !== -1 && save56 !== -1, 'homepage page, announcement card, store-texts card and homepage Save must all exist');
  assert.ok(announce < card && card < save56, 'store-texts card must come after the announcement card and before the homepage Save');
  assert.ok(card < settingsStart, 'store-texts card must not sit inside the Settings page');
});

test('store texts: no template residue in the built sources', () => {
  // The bare word 'templateCopy' is allowed in the reset log text
  // (group 4, prescribed by the design: '…من غير templateCopy'), but
  // no templateCopy DOC may ever be named or addressed here.
  for (const bad of ['storeTextActiveTemplateId', 'STORE_TEXT_TEMPLATE_IDS', 'storeTextTemplatePanelHtml', 'templateCopy_', 'resetTemplateField', 'data-reset-field']) {
    assert.ok(!storeTextsSrc.includes(bad), 'js/store-texts.js must not contain ' + bad);
  }
  assert.ok(!storeTextsSrc.includes("'settings_store_texts_reset'"), 'the per-field reset operation must be gone');
  assert.ok(!html.includes('stTab-template'), 'index.html must not contain a template panel');
});

test('store texts: 7 tab panels in order; no template panel', () => {
  for (const [id] of EXPECTED_TABS) {
    assert.ok(html.includes('id="stTab-' + id + '"'), 'panel stTab-' + id + ' must exist');
  }
  const order = EXPECTED_TABS.map(([id]) => html.indexOf('id="stTab-' + id + '"'));
  for (let i = 1; i < order.length; i++) assert.ok(order[i] > order[i - 1], 'panels must be in tab order');
  assert.ok(!html.includes('id="stTab-template"'), 'the template panel must be gone');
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

test('store texts: CSP bind 163 (save) exists once; 164 is retired; header counts updated', () => {
  assert.equal((cspSrc.match(/bind\(163, 'click'/g) || []).length, 1, 'bind 163 must exist once');
  assert.ok(!cspSrc.includes('bind(164,'), 'bind 164 must be retired, not rebound');
  assert.ok(!html.includes('data-eh-click="164"'), 'no element may carry data-eh-click="164"');
  assert.ok(cspSrc.includes('saveStoreTexts()'), 'bind 163 must call saveStoreTexts');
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
  const activities = [];
  const confirmCalls = { n: 0 };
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
    confirmAction: async () => { confirmCalls.n++; return true; },
    logActivity(action, detail, opts) { activities.push({ action, detail, opts }); },
    $: (id) => els[id] || null,
    escHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); },
    document: { getElementById: (id) => els[id] || null, querySelector: () => null, querySelectorAll: () => [], createElement: () => fakeEl() },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    _els: els, _toasts: toasts, _activities: activities, _confirmCalls: confirmCalls, _fb: fb, _card: card,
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

test('store texts: 7 tabs in the required order with the required names', () => {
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
  const kinds = new Set(['text', 'area', 'url', 'tpl']);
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

test('store texts: defaults are non-empty except image URLs', () => {
  const ctx = makeWorld();
  for (const f of table(ctx)) {
    if (f.k === 'url') continue;
    assert.ok(f.v.length > 0, 'empty default for ' + f.d + '/' + f.f);
  }
});

test('store texts: field counts per tab match the design', () => {
  const ctx = makeWorld();
  const counts = {};
  for (const f of table(ctx)) counts[f.t] = (counts[f.t] || 0) + 1;
  assert.deepEqual(counts, {
    identity: 3, header: 16, products: 17, cart: 50,
    footer: 11, feedback: 7, system: 26,
  });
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

test('store texts: no field may target a templateCopy doc; no subcollection path anywhere', () => {
  const ctx = makeWorld();
  assert.ok(!table(ctx).some((f) => f.d.startsWith('templateCopy')), 'no field may target a templateCopy doc');
  assert.ok(!storeTextsSrc.includes('templateCopy/'), 'no templateCopy/ subcollection path anywhere');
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
  assert.ok(validate(baseValues({ 'settings/logoImageUrl': 'example.com/x.png' })).length > 0, 'bare host must fail');
  assert.equal(validate(baseValues({ 'settings/logoImageUrl': 'https://x/y.png' })), '', 'https URL must pass');
  assert.equal(validate(baseValues({ 'settings/logoImageUrl': '' })), '', 'empty URL must pass');
});

test('store texts: buildWrites maps every field to its doc; empty becomes delete', () => {
  const ctx = makeWorld();
  const build = vm.runInContext('App.storeTexts.buildStoreTextWrites', ctx);
  const writes = build(baseValues({
    'settings/tagline': '', 'copy/cartLabel': 'العربة',
  }), DEL);
  assert.deepEqual(Object.keys(writes).sort(), [
    'storeSettings/copy', 'storeSettings/settings',
  ]);
  assert.equal(writes['storeSettings/settings'].brandName, 'متجري');
  assert.equal(writes['storeSettings/settings'].tagline, DEL, 'empty tagline must delete');
  assert.equal(writes['storeSettings/copy'].cartLabel, 'العربة');
});

test('store texts: buildWrites never touches homepage or design for any input (group 2 contract)', () => {
  const ctx = makeWorld();
  const build = vm.runInContext('App.storeTexts.buildStoreTextWrites', ctx);
  const writes = build(baseValues({
    'homepage/heroTitle': 'عنوان', 'design/announcementBarText': 'عرض',
    'design/announcementBarEnabled': '1',
  }), DEL);
  assert.deepEqual(Object.keys(writes).sort(), ['storeSettings/copy', 'storeSettings/settings']);
});

test('store texts: no announce kind anywhere; no field targets homepage or design', () => {
  const ctx = makeWorld();
  assert.ok(!storeTextsSrc.includes('announce'), 'js/store-texts.js must not mention announce');
  for (const f of table(ctx)) {
    assert.notEqual(f.k, 'announce', 'no announce kind for ' + f.f);
    assert.ok(f.d !== 'homepage' && f.d !== 'design', 'no field may target homepage/design: ' + f.d + '/' + f.f);
  }
  // The generated section carries no homepage/design input either.
  for (const t of tabs(ctx)) {
    const h = vm.runInContext("storeTextTabHtml('" + t.id + "')", ctx);
    assert.ok(!h.includes('data-st-doc="homepage"'), 'tab ' + t.id + ' must not render a homepage input');
    assert.ok(!h.includes('data-st-doc="design"'), 'tab ' + t.id + ' must not render a design input');
  }
});


// ---- Behaviour in the fake DOM ----

function inputEl(doc, field, kind, value, checked) {
  const el = fakeEl({ 'data-st-doc': doc, 'data-st-field': field, 'data-st-kind': kind });
  el.value = value || '';
  el.checked = !!checked;
  const row = fakeEl({ 'data-st-row': doc + '/' + field });
  const badge = fakeEl({});
  const preview = fakeEl({});
  row.querySelector = (sel) => {
    if (sel === '.st-def-badge') return badge;
    if (sel === '[data-st-preview="' + doc + '/' + field + '"]') return preview;
    if (sel === '[data-st-doc="' + doc + '"][data-st-field="' + field + '"]') return el;
    return null;
  };
  el.closest = () => row;
  el._row = row;
  el._badge = badge;
  el._preview = preview;
  return el;
}

function textNode(v) { return { nodeType: 3, nodeValue: v }; }

// A built field row: the label's first text node is the field label,
// the badge carries the «default» caption.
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

test('store texts: non-owner save is refused before any write', async () => {
  const ctx = makeWorld({ owner: false, inputs: [inputEl('settings', 'brandName', 'text', 'متجري')] });
  const saved = await vm.runInContext('App.storeTexts.saveStoreTexts()', ctx);
  assert.equal(saved, false, 'non-owner save must return false');
  assert.equal(ctx._fb.writeCalls.length, 0, 'non-owner save must not write');
  assert.ok(ctx._toasts.some((t) => t.type === 'err'), 'non-owner save must toast an error');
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
  assert.ok(ctx._toasts.some((t) => t.msg === 'تم حفظ نصوص المتجر'), 'success toast must fire');
  assert.ok(ctx._fb.fetchCalls.length >= 4, 'save must re-read the section after success');
});

test('store texts: 7-tab save writes exactly the two docs, never a templateCopy doc', async () => {
  for (const pointer of [{ templateId: 'classic' }, { templateId: 'bazaar' }, { templateId: 'souqna' }, {}]) {
    const ctx = makeWorld({
      pointer,
      inputs: [
        inputEl('settings', 'brandName', 'text', 'متجري'),
        inputEl('copy', 'cartLabel', 'text', 'العربة'),
      ],
    });
    const saved = await vm.runInContext('App.storeTexts.saveStoreTexts()', ctx);
    assert.equal(saved, true, 'save must succeed for pointer ' + JSON.stringify(pointer));
    assert.equal(ctx._fb.writeCalls.length, 1);
    assert.deepEqual(Object.keys(ctx._fb.writeCalls[0].writes).sort(), [
      'storeSettings/copy', 'storeSettings/settings',
    ]);
  }
});


test('store texts: render reads the four docs in parallel', async () => {
  const ctx = makeWorld({
    docs: { settings: { brandName: 'متجري' }, homepage: {}, design: {}, copy: {} },
  });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.deepEqual([...ctx._fb.fetchCalls].sort(), ['copy', 'design', 'homepage', 'settings']);
});



test('store texts: fill shows stored values, defaults with badges, and locks non-owners', async () => {
  const brand = inputEl('settings', 'brandName', 'text', '');
  const tag = inputEl('settings', 'tagline', 'text', '');
  const ctx = makeWorld({
    owner: false,
    docs: { settings: { brandName: 'متجري' }, homepage: {}, design: {}, copy: {} },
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
  const headerBtn = fakeEl({ 'data-tab': 'header' });
  const idBtn = fakeEl({ 'data-tab': 'identity' });
  const ctx = makeWorld({ inputs: [brand], tabButtons: [idBtn, headerBtn], docs: { settings: {}, homepage: {}, design: {}, copy: {} } });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  brand.value = 'عدّلته';
  const fetchBefore = ctx._fb.fetchCalls.length;
  vm.runInContext("App.storeTexts.switchStoreTextsTab('header')", ctx);
  assert.equal(ctx._els['stTab-header']._cls.has('hidden'), false, 'header panel must show');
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

  // A section built in Arabic: tab buttons, one field row, a cart
  // heading, and one typed input.
  const idBtn = fakeEl({ 'data-tab': 'identity' });
  idBtn.textContent = 'الهوية';
  const brandRow = rowEl('settings', 'brandName', 'اسم المتجر');
  const cartHead = fakeEl({ 'data-st-carthead': 'cartCard' });
  cartHead.textContent = 'السلة';
  const brand = inputEl('settings', 'brandName', 'text', 'عدّلته');
  // One more row, built from the real generated HTML (not a hand-built
  // fake): the walk must update a label that came out of
  // storeTextFieldHtml.
  const realBrandRow = parseRowHtml(vm.runInContext("storeTextFieldHtml({t:'identity',d:'settings',f:'brandName',k:'text',l:'اسم المتجر',le:'Store name',v:'سوقنا'})", ctx));
  assert.equal(realBrandRow.querySelector('label').childNodes[0].nodeValue, 'اسم المتجر ', 'the parsed row must carry the generated Arabic label');
  const ctx2 = makeWorld({
    inputs: [brand],
    tabButtons: [idBtn],
    rows: [brandRow, realBrandRow],
    cartHeads: [cartHead],
  });
  vm.runInContext('storeTextsBuilt = true', ctx2);
  ctx2.isArabic = false; // the toggleLang path flips the flag, then applyLang runs
  assert.equal(vm.runInContext('App.storeTexts.retranslateStoreTextsSection()', ctx2), true);
  assert.equal(idBtn.textContent, 'Identity', 'tab button must follow the language');
  assert.equal(brandRow._labelText.nodeValue, 'Store name', 'field label must follow the language');
  assert.equal(brandRow._badge.textContent, 'default', 'default badge must follow the language');
  assert.equal(cartHead.textContent, 'Cart', 'cart sub-heading must follow the language');
  assert.equal(brand.value, 'عدّلته', 'a typed value must survive the retranslate');
  // The row parsed from real generated HTML follows the language too.
  assert.equal(realBrandRow.querySelector('label').childNodes[0].nodeValue, 'Store name', 'a label from real generated HTML must follow the language');
  assert.equal(realBrandRow.querySelector('.st-def-badge').textContent, 'default', 'a badge from real generated HTML must follow the language');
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

test('store texts: a live-sync refill keeps a shared continueShopping edit in both rows', async () => {
  const brand = inputEl('settings', 'brandName', 'text', '');
  const cartRow = inputEl('copy', 'continueShopping', 'text', '');
  const successRow = inputEl('copy', 'continueShopping', 'text', '');
  const docs = (copyValue) => ({ settings: { brandName: 'متجري' }, homepage: {}, design: {}, copy: { continueShopping: copyValue } });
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
    docs: { settings: { brandName: 'متجري' }, homepage: {}, design: {}, copy: {} },
    inputs: [brand, tag],
  });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(brand.value, 'متجري', 'first fill must show the stored value');
  assert.equal(tag.value, 'كل اللي تحتاجه، في مكان واحد', 'first fill must show the default for a missing field');
  brand.value = 'عدّلته';
  // A remote write arrives (the website-settings listener path):
  // the stored value changes while the owner is typing.
  ctx._setDocs({ settings: { brandName: 'من جهاز تاني' }, homepage: {}, design: {}, copy: {} });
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
  const areaHtml = vm.runInContext("storeTextFieldHtml({t:'cart',d:'copy',f:'codNote',k:'area',l:'شرح الدفع',le:'COD note',v:'x'})", ctx);
  assert.ok(areaHtml.includes('<textarea rows="2"'), 'long text must use a textarea');
  assert.ok(areaHtml.includes('fgr full'), 'long text must span the grid');
  const sharedHtml = vm.runInContext("storeTextFieldHtml({t:'identity',d:'settings',f:'brandName',k:'text',l:'اسم',le:'Name',v:'سوقنا'})", ctx);
  assert.ok(!sharedHtml.includes('data-reset-field'), 'shared fields must not carry a reset button');
});

test('store texts: a page-open re-render keeps a typed edit (Home & Design trigger path)', async () => {
  const brand = inputEl('settings', 'brandName', 'text', '');
  const ctx = makeWorld({
    docs: { settings: { brandName: 'متجري' }, homepage: {}, design: {}, copy: {} },
    inputs: [brand],
  });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(brand.value, 'متجري', 'first fill must show the stored value');
  brand.value = 'عدّلته';
  // The page-open hook re-renders the section; a typed edit must survive it.
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(brand.value, 'عدّلته', 'a page-open re-render must not wipe a typed edit');
});

// ---- 1.1.12 group 3: image upload (logo field) ----

test('store texts: url rows carry upload controls; other kinds carry none', () => {
  const ctx = makeWorld();
  const urlHtml = vm.runInContext("storeTextFieldHtml({t:'identity',d:'settings',f:'logoImageUrl',k:'url',l:'صورة اللوجو (رابط)',le:'Logo image (URL)',v:''})", ctx);
  assert.ok(urlHtml.includes('data-st-upload="settings/logoImageUrl"'), 'url row must have the upload button');
  assert.ok(urlHtml.includes('data-st-upload-file="settings/logoImageUrl"'), 'url row must have the hidden file input');
  assert.ok(urlHtml.includes('data-st-preview="settings/logoImageUrl"'), 'url row must have the preview div');
  assert.ok(urlHtml.includes('placeholder="https://… أو ارفع صورة"'), 'url row must invite paste-or-upload');
  // Finding-1 regression: the hidden file input carries ONLY
  // data-st-upload-file — never data-st-field / data-st-doc.
  const fileTag = urlHtml.match(/<input[^>]*type="file"[^>]*>/);
  assert.ok(fileTag, 'a file input must exist in the url row');
  assert.ok(!fileTag[0].includes('data-st-field'), 'file input must not carry data-st-field');
  assert.ok(!fileTag[0].includes('data-st-doc'), 'file input must not carry data-st-doc');
  for (const [kind, obj] of [
    ['text', "{t:'identity',d:'settings',f:'brandName',k:'text',l:'اسم',le:'Name',v:'سوقنا'}"],
    ['area', "{t:'cart',d:'copy',f:'codNote',k:'area',l:'شرح',le:'Note',v:'x'}"],
    ['tpl', "{t:'system',d:'copy',f:'orderStatus',k:'tpl',l:'حالة',le:'Status',v:'طلب {id}'}"],
  ]) {
    const h = vm.runInContext('storeTextFieldHtml(' + obj + ')', ctx);
    assert.ok(!h.includes('data-st-upload'), kind + ' rows must not carry upload controls');
    assert.ok(!h.includes('data-st-preview'), kind + ' rows must not carry a preview div');
  }
});

test('store texts: typing in a url input never touches the hidden file input', async () => {
  const ctx = makeWorld();
  const logo = inputEl('settings', 'logoImageUrl', 'url', '');
  const fileInput = fakeEl({ 'data-st-upload-file': 'settings/logoImageUrl' });
  fileInput.value = '';
  fileInput.files = [];
  const handlers = {};
  ctx._card.addEventListener = (type, fn) => { handlers[type] = fn; };
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(typeof handlers.input, 'function', 'the delegated input listener must be attached');
  logo.value = 'https://x/logo.png';
  handlers.input({ target: logo });
  assert.equal(fileInput.value, '', 'the mirror must never write into the file input');
  assert.equal(fileInput.getAttribute('data-st-field'), null, 'file input must carry no data-st-field');
  assert.equal(fileInput.getAttribute('data-st-doc'), null, 'file input must carry no data-st-doc');
});

test('store texts: validate accepts a Cloudinary https URL for logoImageUrl', () => {
  const ctx = makeWorld();
  const validate = vm.runInContext('App.storeTexts.validateStoreTextValues', ctx);
  assert.equal(validate(baseValues({ 'settings/logoImageUrl': 'https://res.cloudinary.com/v1lolxom/image/upload/logo.png' })), '', 'a Cloudinary https URL must pass');
});

function uploadWorld(overrides) {
  const o = overrides || {};
  const ctx = makeWorld(o);
  const activities = [];
  ctx.logActivity = (action, detail) => { activities.push({ action, detail }); };
  ctx._activities = activities;
  ctx.App.products = {
    uploadToCloudinary: o.upload || (async () => 'https://res.cloudinary.com/v1lolxom/image/upload/logo.png'),
  };
  return ctx;
}

test('store texts: uploadStoreTextImage fills the sibling input, previews, refreshes the badge, resets the file input', async () => {
  const logo = inputEl('settings', 'logoImageUrl', 'url', '');
  const ctx = uploadWorld({ inputs: [logo] });
  const fileInput = fakeEl({ 'data-st-upload-file': 'settings/logoImageUrl' });
  fileInput.files = [{ name: 'logo.png', type: 'image/png', size: 100 }];
  fileInput.value = 'C:\\fakepath\\logo.png';
  fileInput.closest = () => logo._row;
  ctx._upInput = fileInput;
  await vm.runInContext('App.storeTexts.uploadStoreTextImage(_upInput)', ctx);
  assert.equal(logo.value, 'https://res.cloudinary.com/v1lolxom/image/upload/logo.png', 'the URL input must take the uploaded URL');
  assert.ok(logo._preview.innerHTML.includes('https://res.cloudinary.com/v1lolxom/image/upload/logo.png'), 'the preview must show the uploaded image');
  assert.ok(logo._preview.innerHTML.includes('width:120px;height:70px'), 'the preview must be 120x70');
  assert.equal(logo._badge.style.display, 'none', 'the default badge must hide for an uploaded URL');
  assert.equal(fileInput.value, '', 'the file input must reset so the same file works twice');
  assert.ok(ctx._toasts.some((t) => t.msg === 'تم رفع الصورة'), 'success toast must fire');
});

test('store texts: uploadStoreTextImage failure toasts, logs, and leaves the field untouched', async () => {
  const logo = inputEl('settings', 'logoImageUrl', 'url', 'https://old/logo.png');
  const ctx = uploadWorld({
    inputs: [logo],
    upload: async () => { throw new Error('تعذر الاتصال بخدمة رفع الصور — اتأكد من النت'); },
  });
  const fileInput = fakeEl({ 'data-st-upload-file': 'settings/logoImageUrl' });
  fileInput.files = [{ name: 'logo.png', type: 'image/png', size: 100 }];
  fileInput.value = 'C:\\fakepath\\logo.png';
  fileInput.closest = () => logo._row;
  ctx._upInput = fileInput;
  await vm.runInContext('App.storeTexts.uploadStoreTextImage(_upInput)', ctx);
  assert.equal(logo.value, 'https://old/logo.png', 'a failed upload must not change the field');
  assert.equal(logo._preview.innerHTML, '', 'a failed upload must not fill the preview');
  assert.ok(ctx._toasts.some((t) => t.type === 'err'), 'a failed upload must toast an error');
  assert.ok(ctx._activities.some((a) => a.action === 'cloudinary-upload-failed'), 'a failed upload must log cloudinary-upload-failed');
  assert.equal(fileInput.value, '', 'the file input must reset even on failure');
});

test('store texts: uploadStoreTextImage with no file is silent', async () => {
  const logo = inputEl('settings', 'logoImageUrl', 'url', '');
  const ctx = uploadWorld({ inputs: [logo] });
  const fileInput = fakeEl({ 'data-st-upload-file': 'settings/logoImageUrl' });
  fileInput.files = [];
  fileInput.closest = () => logo._row;
  ctx._upInput = fileInput;
  await vm.runInContext('App.storeTexts.uploadStoreTextImage(_upInput)', ctx);
  assert.equal(logo.value, '', 'no file picked must change nothing');
  assert.equal(ctx._toasts.length, 0, 'no file picked must toast nothing');
});

test('store texts: fillStoreTexts refreshes the preview for url rows', async () => {
  const logo = inputEl('settings', 'logoImageUrl', 'url', '');
  const ctx = makeWorld({
    docs: { settings: { logoImageUrl: 'https://res.cloudinary.com/v1lolxom/image/upload/logo.png' }, homepage: {}, design: {}, copy: {} },
    inputs: [logo],
  });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.ok(logo._preview.innerHTML.includes('https://res.cloudinary.com/v1lolxom/image/upload/logo.png'), 'a stored URL must render its preview on fill');
  assert.ok(logo._preview.innerHTML.includes('width:120px;height:70px'), 'the fill preview must be 120x70');
  // Empty or half-typed value -> empty preview, never a broken image.
  const empty = inputEl('settings', 'logoImageUrl', 'url', '');
  const ctx2 = makeWorld({
    docs: { settings: {}, homepage: {}, design: {}, copy: {} },
    inputs: [empty],
  });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx2);
  assert.equal(empty._preview.innerHTML, '', 'an empty URL must leave the preview empty');
});

test('store texts: non-owner sees the upload button disabled (existing loop, no new toggle code)', async () => {
  const uploadBtn = fakeEl({});
  const ctx = makeWorld({ owner: false, buttons: [uploadBtn], inputs: [inputEl('settings', 'brandName', 'text', 'متجري')] });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(uploadBtn.disabled, true, 'a non-owner upload button must be disabled');
  const uploadBtn2 = fakeEl({});
  const ctx2 = makeWorld({ owner: true, buttons: [uploadBtn2], inputs: [inputEl('settings', 'brandName', 'text', 'متجري')] });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx2);
  assert.equal(uploadBtn2.disabled, false, 'an owner upload button must stay enabled');
});

test('store texts: CSP binds 165-168 exist and index.html carries the matching attributes', () => {
  for (const [n, ev] of [[165, 'click'], [166, 'change'], [167, 'click'], [168, 'change']]) {
    assert.ok(cspSrc.includes("bind(" + n + ", '" + ev + "'"), 'bind ' + n + ' (' + ev + ') must exist');
  }
  assert.ok(html.includes('data-eh-click="165"') && html.includes('data-eh-change="166"'), 'the store-texts card must carry 165/166');
  assert.ok(html.includes('data-eh-click="167"'), 'the delivery button must carry 167');
  assert.ok(html.includes('data-eh-change="168"'), 'the delivery file input must carry 168');
});

test('store texts: uploadStoreTextImage with the upload service unavailable toasts, logs, and still resets the file input', async () => {
  const logo = inputEl('settings', 'logoImageUrl', 'url', '');
  const ctx = uploadWorld({ inputs: [logo] });
  ctx.App.products = {}; // no uploadToCloudinary — the defensive path
  const fileInput = fakeEl({ 'data-st-upload-file': 'settings/logoImageUrl' });
  fileInput.files = [{ name: 'logo.png', type: 'image/png', size: 100 }];
  fileInput.value = 'C:\\fakepath\\logo.png';
  fileInput.closest = () => logo._row;
  ctx._upInput = fileInput;
  await vm.runInContext('App.storeTexts.uploadStoreTextImage(_upInput)', ctx);
  assert.equal(logo.value, '', 'an unavailable service must not change the field');
  assert.ok(ctx._toasts.some((t) => t.msg === 'خدمة رفع الصور مش متاحة' && t.type === 'err'), 'an unavailable service must toast');
  assert.ok(ctx._activities.some((a) => a.action === 'cloudinary-upload-failed'), 'an unavailable service must log');
  assert.equal(fileInput.value, '', 'the file input must reset even when the service is unavailable');
});

// ---- 1.1.12 group 4: reset-all ----

test('store texts: buildResetWrites deletes all 128 in-scope fields in two docs only', () => {
  const ctx = makeWorld();
  const build = vm.runInContext('App.storeTexts.buildResetWrites', ctx);
  const writes = build(DEL);
  assert.deepEqual(Object.keys(writes).sort(), ['storeSettings/copy', 'storeSettings/settings']);
  const settingsKeys = Object.keys(writes['storeSettings/settings']).sort();
  assert.deepEqual(settingsKeys, ['logoImageUrl', 'tagline'], 'settings keeps tagline + logoImageUrl only');
  const copyKeys = Object.keys(writes['storeSettings/copy']);
  assert.equal(copyKeys.length, 126, 'copy must hold 126 unique fields, got ' + copyKeys.length);
  let total = 0;
  for (const doc of Object.values(writes)) {
    for (const v of Object.values(doc)) {
      assert.equal(v, DEL, 'every reset value must be the delete sentinel');
      total++;
    }
  }
  assert.equal(total, 128, 'the reset scope must be exactly 128 fields');
});

test('store texts: buildResetWrites never includes brandName, templateCopy, homepage or design', () => {
  const ctx = makeWorld();
  const build = vm.runInContext('App.storeTexts.buildResetWrites', ctx);
  const writes = build(DEL);
  assert.ok(!('brandName' in (writes['storeSettings/settings'] || {})), 'brandName must never be reset');
  assert.ok(!Object.keys(writes).some((k) => k.startsWith('storeSettings/templateCopy')), 'no templateCopy doc may be reset');
  assert.ok(!('storeSettings/homepage' in writes), 'no homepage doc may be reset');
  assert.ok(!('storeSettings/design' in writes), 'no design doc may be reset');
  assert.ok(!Object.values(writes).some((doc) => 'announcementBar' in doc), 'announcementBar must not be reset');
  assert.ok(!Object.values(writes).some((doc) => 'continueShopping' in doc && Object.keys(doc).filter((k) => k === 'continueShopping').length > 1), 'continueShopping must appear once');
  assert.equal(Object.keys(writes['storeSettings/copy']).filter((k) => k === 'continueShopping').length, 1, 'continueShopping must appear exactly once despite its two rows');
});

test('store texts: buildResetWrites reads no UI — same map whatever the card holds', () => {
  const ctx = makeWorld({ inputs: [inputEl('settings', 'tagline', 'text', 'مكتوب')] });
  const build = vm.runInContext('App.storeTexts.buildResetWrites', ctx);
  const a = build(DEL);
  const other = { __delete: 'other' };
  const b = build(other);
  assert.equal(JSON.stringify(Object.keys(a).sort()), JSON.stringify(Object.keys(b).sort()), 'the key set must not depend on the card');
  assert.equal(a['storeSettings/settings'].tagline, DEL, 'the first call must use its own sentinel');
  assert.equal(b['storeSettings/settings'].tagline, other, 'the second call must use its own sentinel');
  assert.equal(build.length, 1, 'buildResetWrites takes exactly one argument (del) — no values, no template id');
});

test('store texts: resetStoreTexts refuses non-owners before any confirm or write', async () => {
  const ctx = makeWorld({ owner: false, inputs: [inputEl('settings', 'brandName', 'text', 'متجري')] });
  const reset = await vm.runInContext('App.storeTexts.resetStoreTexts()', ctx);
  assert.equal(reset, false, 'non-owner reset must return false');
  assert.equal(ctx._confirmCalls.n, 0, 'non-owner reset must not even ask');
  assert.equal(ctx._fb.writeCalls.length, 0, 'non-owner reset must not write');
  assert.equal(ctx._activities.length, 0, 'non-owner reset must not log');
});

test('store texts: resetStoreTexts refuses when offline before any confirm', async () => {
  const ctx = makeWorld({ connected: false });
  const reset = await vm.runInContext('App.storeTexts.resetStoreTexts()', ctx);
  assert.equal(reset, false, 'offline reset must return false');
  assert.equal(ctx._confirmCalls.n, 0, 'offline reset must not ask a question it cannot carry out');
  assert.equal(ctx._fb.writeCalls.length, 0, 'offline reset must not write');
});

test('store texts: cancelling the confirm writes nothing, logs nothing, and keeps typed edits', async () => {
  const brand = inputEl('settings', 'brandName', 'text', 'متجري');
  const tag = inputEl('settings', 'tagline', 'text', 'سطر');
  const ctx = makeWorld({
    docs: { settings: { brandName: 'متجري' }, homepage: {}, design: {}, copy: {} },
    inputs: [brand, tag],
  });
  ctx.confirmAction = async () => { ctx._confirmCalls.n++; return false; };
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  tag.value = 'عدّلته';
  const fetchBefore = ctx._fb.fetchCalls.length;
  const reset = await vm.runInContext('App.storeTexts.resetStoreTexts()', ctx);
  assert.equal(reset, false, 'a cancelled reset must return false');
  assert.equal(ctx._confirmCalls.n, 1, 'the confirm must have been asked once');
  assert.equal(ctx._fb.writeCalls.length, 0, 'a cancelled reset must not write');
  assert.equal(ctx._activities.length, 0, 'a cancelled reset must not log');
  assert.equal(ctx._toasts.length, 0, 'a cancelled reset must toast nothing');
  assert.equal(ctx._fb.fetchCalls.length, fetchBefore, 'a cancelled reset must not re-read');
  assert.equal(tag.value, 'عدّلته', 'a cancelled reset must keep the typed edit');
});

test('store texts: a confirmed reset writes once with the reset operation, logs, refills, and toasts', async () => {
  const brand = inputEl('settings', 'brandName', 'text', 'متجري');
  const tag = inputEl('settings', 'tagline', 'text', 'بايظ');
  const ctx = makeWorld({
    docs: { settings: { brandName: 'متجري', tagline: 'بايظ' }, homepage: {}, design: {}, copy: {} },
    inputs: [brand, tag],
  });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(tag.value, 'بايظ', 'the stored bad value must show before the reset');
  tag.value = 'عدّلته';
  const fetchBefore = ctx._fb.fetchCalls.length;
  const reset = await vm.runInContext('App.storeTexts.resetStoreTexts()', ctx);
  assert.equal(reset, true);
  assert.equal(ctx._confirmCalls.n, 1, 'the confirm must have been asked once');
  assert.equal(ctx._fb.writeCalls.length, 1, 'one auditedWrite for the whole reset');
  const call = ctx._fb.writeCalls[0];
  assert.equal(call.operation, 'settings_store_texts_reset_all', 'the reset operation must be distinct from the save');
  assert.equal(JSON.stringify(call.sensitive), '{}');
  let total = 0;
  for (const doc of Object.values(call.writes)) total += Object.keys(doc).length;
  assert.equal(total, 128, 'the reset write must delete exactly 128 fields');
  assert.ok(!('brandName' in (call.writes['storeSettings/settings'] || {})), 'the reset write must not touch brandName');
  assert.equal(ctx._activities.length, 1, 'one Activity Log entry');
  assert.equal(ctx._activities[0].action, 'settings_store_texts_reset_all');
  // JSON round-trip: the opts object lives in the vm realm, whose Object
  // prototype differs from this realm's, so deepEqual would fail on
  // reference inequality despite identical structure.
  assert.equal(JSON.stringify(ctx._activities[0].opts), JSON.stringify({ fields: { docs: 2, fields: 128, brandName: 'excluded', templateCopy: 'excluded' } }));
  assert.ok(ctx._toasts.some((t) => t.msg === 'تمت استعادة نصوص المتجر للافتراضي'), 'success toast must fire');
  assert.ok(ctx._fb.fetchCalls.length > fetchBefore, 'the reset must re-read the section after success');
  assert.equal(brand.value, 'متجري', 'brandName must survive the reset refill');
});

test('store texts: the reset button sits next to Save, is secondary, and disables for non-owners', async () => {
  const saveIdx = html.indexOf('id="storeTextsSave"');
  const resetIdx = html.indexOf('id="storeTextsReset"');
  assert.ok(saveIdx !== -1 && resetIdx !== -1, 'both buttons must exist');
  assert.ok(resetIdx > saveIdx, 'the reset button must come after Save in the same footer');
  const resetTag = html.match(/<button[^>]*id="storeTextsReset"[^>]*>/);
  assert.ok(resetTag, 'the reset button tag must exist');
  assert.ok(resetTag[0].includes('class="btn btn-g btn-3d"'), 'the reset button must be secondary btn-g, got: ' + resetTag[0]);
  assert.ok(resetTag[0].includes('data-eh-click="169"'), 'the reset button must carry data-eh-click="169"');
  assert.ok(resetTag[0].includes('data-i18n="st_reset_all"'), 'the reset button must carry data-i18n="st_reset_all"');
  assert.ok(resetTag[0].includes('>استعادة النصوص الافتراضية<') || html.includes('>استعادة النصوص الافتراضية</button>'), 'the reset label must be «استعادة النصوص الافتراضية»');
  assert.ok(settingsSrc.includes("st_reset_all:'استعادة النصوص الافتراضية'"), 'the Arabic i18n string must exist');
  assert.ok(settingsSrc.includes("st_reset_all:'Restore Default Texts'"), 'the English i18n string must exist');
  const resetBtn = fakeEl({ id: 'storeTextsReset' });
  const ctx = makeWorld({ owner: false, buttons: [resetBtn], inputs: [inputEl('settings', 'brandName', 'text', 'متجري')] });
  await vm.runInContext('App.storeTexts.renderStoreTexts()', ctx);
  assert.equal(resetBtn.disabled, true, 'a non-owner reset button must be disabled by the existing loop');
});

test('store texts: CSP bind 169 exists and calls resetStoreTexts; 165-168 stay the image block', () => {
  assert.equal((cspSrc.match(/bind\(169, 'click'/g) || []).length, 1, 'bind 169 must exist once');
  assert.ok(cspSrc.includes('resetStoreTexts()'), 'bind 169 must call resetStoreTexts');
  assert.ok(html.includes('data-eh-click="169"'), 'an element must carry data-eh-click="169"');
  for (const n of [165, 166, 167, 168]) {
    assert.ok(cspSrc.includes('bind(' + n + ','), 'the image block bind ' + n + ' must still exist');
  }
});
