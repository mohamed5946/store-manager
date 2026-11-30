// Tests for the waybill (بوليصة شحن) — pure helpers in waybill.js
// plus structural checks that index.html wires the feature in.
// No Firebase, no network, no DOM.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const Waybill = require(path.join(__dirname, '..', 'waybill.js'));
// 1.1.6 Step 0: the renderer moved from one inline <script> to js/
// modules — this file asserts on the shipped renderer code (page +
// js/orders.js), not on the old single-file location. The assertions
// are unchanged; only the source they read moved with the code.
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
  + '\n' + fs.readFileSync(path.join(__dirname, '..', 'js', 'orders.js'), 'utf8');

// ---- Arabic number-to-words (tafqeet) ----
test('amountToArabicWords: ones, teens, tens', () => {
  assert.equal(Waybill.amountToArabicWords(0), 'صفر');
  assert.equal(Waybill.amountToArabicWords(1), 'واحد');
  assert.equal(Waybill.amountToArabicWords(2), 'اثنان');
  assert.equal(Waybill.amountToArabicWords(10), 'عشرة');
  assert.equal(Waybill.amountToArabicWords(11), 'أحد عشر');
  assert.equal(Waybill.amountToArabicWords(12), 'اثنا عشر');
  assert.equal(Waybill.amountToArabicWords(19), 'تسعة عشر');
  assert.equal(Waybill.amountToArabicWords(20), 'عشرون');
  assert.equal(Waybill.amountToArabicWords(21), 'واحد وعشرون');
  assert.equal(Waybill.amountToArabicWords(99), 'تسعة وتسعون');
});

test('amountToArabicWords: hundreds and the approved example 1810', () => {
  assert.equal(Waybill.amountToArabicWords(100), 'مائة');
  assert.equal(Waybill.amountToArabicWords(101), 'مائة وواحد');
  assert.equal(Waybill.amountToArabicWords(200), 'مائتان');
  assert.equal(Waybill.amountToArabicWords(810), 'ثمانمائة وعشرة');
  assert.equal(Waybill.amountToArabicWords(1810), 'ألف وثمانمائة وعشرة');
  assert.equal(Waybill.amountToArabicWords(1750), 'ألف وسبعمائة وخمسون');
});

test('amountToArabicWords: thousands and millions', () => {
  assert.equal(Waybill.amountToArabicWords(1000), 'ألف');
  assert.equal(Waybill.amountToArabicWords(2000), 'ألفان');
  assert.equal(Waybill.amountToArabicWords(3000), 'ثلاثة آلاف');
  assert.equal(Waybill.amountToArabicWords(10000), 'عشرة آلاف');
  assert.equal(Waybill.amountToArabicWords(11000), 'أحد عشر ألفاً');
  assert.equal(Waybill.amountToArabicWords(2500), 'ألفان وخمسمائة');
  assert.equal(Waybill.amountToArabicWords(100000), 'مائة ألف');
  assert.equal(Waybill.amountToArabicWords(200000), 'مائتا ألف');
  assert.equal(Waybill.amountToArabicWords(1000000), 'مليون');
  assert.equal(Waybill.amountToArabicWords(2000000), 'مليونان');
  // Rounding + negatives never produce words for a negative amount.
  assert.equal(Waybill.amountToArabicWords(-5), 'صفر');
  assert.equal(Waybill.amountToArabicWords(1810.4), 'ألف وثمانمائة وعشرة');
});

test('codWordsLine: currency wording, 1/2 special forms, 0 empty', () => {
  assert.equal(Waybill.codWordsLine(0), '');
  assert.equal(Waybill.codWordsLine(1), 'جنيه مصري واحد فقط لا غير');
  assert.equal(Waybill.codWordsLine(2), 'جنيهان مصريان فقط لا غير');
  assert.equal(Waybill.codWordsLine(1810), 'ألف وثمانمائة وعشرة جنيهات مصرية فقط لا غير');
});

// ---- Data builder: a realistic store order ----
function sampleOrder() {
  return {
    id: 'ord_abc123456789',
    createdAt: '2026-11-26T10:00:00.000Z',
    customer: { name: 'أحمد محمود حسن', phone: '01012345678', email: '', address: '24 شارع جامعة الدول العربية' },
    customerPhone2: '01123456789',
    governorate: 'giza',
    detailedAddress: '24 شارع جامعة الدول العربية، المهندسين',
    items: [
      { name: 'سماعات بلوتوث لاسلكية — أسود', qty: 1, price: 850, subtotal: 850 },
      { name: 'حقيبة ظهر مقاومة للماء — كحلي', qty: 2, price: 450, subtotal: 900 }
    ],
    deliveryFee: 60,
    total: 1810,
    amountDue: 1810,
    status: 'new',
    paymentStatus: 'cod_pending',
    shippingCompanyId: 'aramex',
    notes: 'الاتصال قبل الوصول بربع ساعة'
  };
}

test('buildWaybillData: real order data, totals, phones, address', () => {
  const d = Waybill.buildWaybillData(sampleOrder(), 'أرامكس', { dateStr: '11/26/2026', govName: 'الجيزة' });
  assert.equal(d.orderNo, '456789'); // last 6 of the id, like the table
  assert.equal(d.customer.name, 'أحمد محمود حسن');
  assert.equal(d.customer.governorate, 'الجيزة');
  assert.equal(d.customer.address, '24 شارع جامعة الدول العربية، المهندسين');
  assert.equal(d.customer.phone, '01012345678');
  assert.equal(d.customer.phone2, '01123456789');
  assert.equal(d.shipCompany, 'أرامكس');
  assert.equal(d.items.length, 2);
  assert.equal(d.items[1].lineTotal, 900);
  assert.equal(d.subtotal, 1750);
  assert.equal(d.deliveryFee, 60);
  assert.equal(d.due, 1810);
  assert.equal(d.cod, 1810);
  assert.equal(d.codWords, 'ألف وثمانمائة وعشرة جنيهات مصرية فقط لا غير');
  assert.equal(d.notes, 'الاتصال قبل الوصول بربع ساعة');
  assert.equal(d.contactPhone, '01557887719');
});

test('buildWaybillData: missing shipping company falls back to أرامكس', () => {
  assert.equal(Waybill.buildWaybillData(sampleOrder(), '-', {}).shipCompany, 'أرامكس');
  assert.equal(Waybill.buildWaybillData(sampleOrder(), '', {}).shipCompany, 'أرامكس');
  assert.equal(Waybill.buildWaybillData(sampleOrder(), null, {}).shipCompany, 'أرامكس');
  assert.equal(Waybill.buildWaybillData(sampleOrder(), 'شركة النيل', {}).shipCompany, 'شركة النيل');
});

test('buildWaybillData: flat customer fields + paid order collects 0', () => {
  const flat = { id: 'x1', customerName: 'سارة', customerPhone: '01200000000', customerAddress: 'القاهرة',
    items: [{ productId: 'p1', qty: 3, price: 100 }], total: 300, paymentStatus: 'cod_paid' };
  const d = Waybill.buildWaybillData(flat, 'أرامكس', {});
  assert.equal(d.customer.name, 'سارة');
  assert.equal(d.customer.phone, '01200000000');
  assert.equal(d.subtotal, 300);
  assert.equal(d.due, 300);
  assert.equal(d.cod, 0); // already paid: nothing to collect
  assert.equal(d.codWords, '');
  assert.equal(d.deliveryFee, null);
});

test('buildWaybillData: preview edits win; clearing notes really clears them', () => {
  const d = Waybill.buildWaybillData(sampleOrder(), 'أرامكس', {
    address: 'عنوان معدل قبل الطباعة', phone: '01099999999', notes: ''
  });
  assert.equal(d.customer.address, 'عنوان معدل قبل الطباعة');
  assert.equal(d.customer.phone, '01099999999');
  assert.equal(d.notes, '');
  // Without overrides the order's own notes survive.
  assert.equal(Waybill.buildWaybillData(sampleOrder(), 'أرامكس', {}).notes, 'الاتصال قبل الوصول بربع ساعة');
});

// ---- Sheet HTML: the approved shape ----
test('waybillSheetHtml: approved layout, order, and compact print', () => {
  const d = Waybill.buildWaybillData(sampleOrder(), 'أرامكس', { dateStr: '11/26/2026', govName: 'الجيزة' });
  const sheet = Waybill.waybillSheetHtml(d, true);
  // Brand alone on top, no sender section anywhere.
  assert.ok(sheet.includes('<h1>المتجر</h1>'));
  assert.ok(!sheet.includes('المرسل'));
  assert.ok(!sheet.includes('بيانات المرسل'));
  // Demo-only artefacts from the mockup must NOT ship.
  assert.ok(!sheet.includes('نموذج تجريبي'));
  assert.ok(!sheet.includes('watermark'));
  // Customer box, then shipping company, then items — in that order.
  const iCust = sheet.indexOf('بيانات العميل (المستلم)');
  const iShip = sheet.indexOf('شركة الشحن:');
  const iItems = sheet.indexOf('تفاصيل الطلب');
  const iCod = sheet.indexOf('المبلغ المطلوب تحصيله عند الاستلام');
  const iFoot = sheet.indexOf('للتواصل معنا:');
  assert.ok(iCust > 0 && iShip > iCust && iItems > iShip && iCod > iItems && iFoot > iCod);
  // Real data throughout: phones (primary + backup), address, items, totals.
  assert.ok(sheet.includes('01012345678'));
  assert.ok(sheet.includes('01123456789'));
  assert.ok(sheet.includes('المهندسين'));
  assert.ok(sheet.includes('سماعات بلوتوث'));
  assert.ok(sheet.includes('1,750'));
  assert.ok(sheet.includes('1,810'));
  // COD in figures + words.
  assert.ok(sheet.includes('1,810'));
  assert.ok(sheet.includes('ألف وثمانمائة وعشرة جنيهات مصرية فقط لا غير'));
  // Footer contact, compact 150mm sheet, A4 page.
  assert.ok(sheet.includes('01557887719'));
  assert.ok(sheet.includes('واتساب ومكالمات'));
  assert.ok(sheet.includes('150mm'));
  assert.ok(sheet.includes('@page{size:A4'));
  // Editable preview: contenteditable fields + edit note.
  assert.ok(sheet.includes('contenteditable="true"'));
  assert.ok(sheet.includes('data-wb="address"'));
  assert.ok(sheet.includes('data-wb="phone"'));
  assert.ok(sheet.includes('data-wb="phone2"'));
  assert.ok(sheet.includes('data-wb="shipco"'));
  assert.ok(sheet.includes('قابلة للتعديل هنا قبل الطباعة'));
  // Print version: no editable fields, no edit note.
  const print = Waybill.waybillSheetHtml(d, false);
  assert.ok(!print.includes('contenteditable'));
  assert.ok(!print.includes('قابلة للتعديل هنا قبل الطباعة'));
  // Explicit ink on table cells: the app's global td{color:var(--t1)}
  // (cream in the dark theme) would otherwise beat the sheet's
  // inherited colour and print the rows near-invisible on white.
  const css = Waybill.waybillSheetHtml(d, false).split('</style>')[0];
  assert.ok(css.includes('.wb-items tbody td{') && css.includes('color:#23232B'));
  assert.ok(css.includes('.wb-items tfoot td{') && css.includes('color:#23232B'));
  // User data is escaped, never raw HTML.
  const evil = Waybill.buildWaybillData({ id: 'e1', customerName: '<script>alert(1)</script>', items: [] }, 'أرامكس', {});
  assert.ok(!Waybill.waybillSheetHtml(evil, false).includes('<script>alert(1)'));
});

test('waybillPrintDoc: complete print document with NO inline script (CSP: the opener prints)', () => {
  const d = Waybill.buildWaybillData(sampleOrder(), 'أرامكس', {});
  const doc = Waybill.waybillPrintDoc(d);
  assert.ok(doc.startsWith('<!DOCTYPE html>'));
  assert.ok(doc.includes('dir="rtl"'));
  assert.ok(doc.includes('بوليصة شحن #456789'));
  assert.ok(!doc.includes('<script>'), 'no inline script in the print doc — it would be blocked by CSP');
  assert.ok(!doc.includes('window.print()'), 'the doc no longer prints itself');
  assert.ok(doc.includes('المتجر'));
  // The opener prints after load instead (CSP §7.0: a print window
  // opened with window.open() inherits the opener's CSP).
  assert.ok(html.includes('printWindowAfterLoad(pw)'), 'the waybill opener prints via printWindowAfterLoad');
});

// ---- Wiring in index.html ----
test('index.html wires the waybill in: scripts, buttons, functions', () => {
  assert.ok(html.includes('<script src="waybill.js"></script>'));
  assert.ok(html.includes('function printWaybill(id)'));
  assert.ok(html.includes('function doPrintWaybill(id)'));
  // Button in the store-orders table + button in the order detail modal.
  const calls = html.match(/data-eh-click="printWaybill"/g) || [];
  assert.ok(calls.length >= 2, 'expected >=2 printWaybill buttons, got ' + calls.length);
  assert.ok(html.includes('data-eh-click="doPrintWaybill"'));
  // Print goes through the existing print-window pattern.
  assert.ok(html.includes('Waybill.waybillPrintDoc(d)'));
  assert.ok(html.includes('Waybill.waybillSheetHtml(d, true)'));
});

// ---- Waybill data page + migration flow ----
// The js/ modules load in a stub-DOM vm world in the real browser
// load order (waybill-data.js last, after auth.js — it wires applyCfg).
const vm = require('node:vm');
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'waybill-data'];

function makeWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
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
    $: (id) => document.getElementById(id),
    _els: els,
    _makeEl: makeEl,
    uid: () => 'uid-' + (++uidCounter) + '-' + Date.now(),
    escHtml: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
    ic: (name) => '<i>' + name + '</i>',
    icOrDot: (name) => '<i>' + name + '</i>',
    SFX: { error() {}, notify() {}, success() {}, login() {}, lowStock() {}, print() {} },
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
    const code = fs.readFileSync(path.join(__dirname, '..', 'js', m + '.js'), 'utf8');
    vm.runInContext(code, ctx, { filename: 'js/' + m + '.js' });
  }
  return ctx;
}

function seedToastEls(ctx) {
  const dot = ctx._makeEl();
  const toastEl = ctx._makeEl();
  toastEl.querySelector = () => dot;
  ctx._els.toast = toastEl;
  ctx._els.toastTxt = ctx._makeEl();
  ctx._els.toastIco = ctx._makeEl();
}
function signInOwner(ctx) {
  ctx.window.StoreFB = ctx.window.StoreFB || {};
  ctx.window.StoreFB.state = { connected: true, user: { uid: 'uid-owner', email: 'o@x' }, role: 'owner' };
  vm.runInContext('App.team.setMyPermissions({ role: "owner", email: "o@x" })', ctx);
}

// ---- Print path: page data wins, per-order field is the fallback ----
test('waybill print: page data wins over the per-order shipping company', () => {
  const d = Waybill.buildWaybillData(sampleOrder(), 'بوسطة', {
    waybill: { brandName: 'متجري', deliveryCompanyName: 'شركة النيل', contactPhone: '01000000000' },
  });
  assert.equal(d.brandName, 'متجري', 'the page brand prints at the top');
  assert.equal(d.shipCompany, 'شركة النيل', 'the page delivery company wins over the per-order one');
  assert.equal(d.contactPhone, '01000000000', 'the page contact phone prints in the footer');
});

test('waybill print: per-order fallback when the page has no data', () => {
  const d = Waybill.buildWaybillData(sampleOrder(), 'بوسطة', { waybill: {} });
  assert.equal(d.shipCompany, 'بوسطة', 'no page company — the per-order field prints');
  assert.equal(d.brandName, 'المتجر', 'no page brand — the old header stays');
  assert.equal(d.contactPhone, '01557887719', 'no page phone — the default contact stays');
  const empty = Waybill.buildWaybillData(sampleOrder(), '-', {});
  assert.equal(empty.shipCompany, 'أرامكس', 'no page, no per-order company — أرامكس');
});

test('waybill print: the preview edit still wins over the page data', () => {
  const d = Waybill.buildWaybillData(sampleOrder(), 'بوسطة', {
    shipco: 'شركة معدّلة',
    waybill: { brandName: 'متجري', deliveryCompanyName: 'شركة النيل', contactPhone: '01000000000' },
  });
  assert.equal(d.shipCompany, 'شركة معدّلة', 'the owner’s live preview edit is the last word');
});

test('waybillSheetHtml: the brand name and page phone render on the sheet', () => {
  const d = Waybill.buildWaybillData(sampleOrder(), 'بوسطة', {
    waybill: { brandName: 'متجري', deliveryCompanyName: 'شركة النيل', contactPhone: '01000000000' },
  });
  const sheetHtml = Waybill.waybillSheetHtml(d, false);
  assert.ok(sheetHtml.includes('<h1>متجري</h1>'), 'the sheet header carries the page brand');
  assert.ok(!sheetHtml.includes('<h1>المتجر</h1>'), 'the hardcoded header is gone when a brand is set');
  assert.ok(sheetHtml.includes('01000000000'), 'the footer carries the page phone');
  assert.ok(sheetHtml.includes('شركة النيل'), 'the sheet carries the page delivery company');
});

// ---- Waybill data module: read + save ----
test('App.waybillData exists and index.html loads it after auth.js', () => {
  const ctx = loadModules();
  const wd = vm.runInContext('App.waybillData', ctx);
  assert.equal(typeof wd, 'object', 'App.waybillData must exist');
  for (const fn of ['getWaybillData', 'normalizeWaybillData', 'renderWaybillDataSettings', 'saveWaybillDataSettings', 'canEditWaybill']) {
    assert.equal(typeof wd[fn], 'function', 'App.waybillData.' + fn + ' must be a function');
  }
  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  const authAt = indexHtml.indexOf('<script src="js/auth.js">');
  const coreAt = indexHtml.indexOf('<script src="js/core.js">');
  const wdAt = indexHtml.indexOf('<script src="js/waybill-data.js">');
  assert.ok(wdAt > authAt && authAt !== -1, 'waybill-data.js loads after auth.js (it wires applyCfg)');
  assert.ok(wdAt > coreAt && coreAt !== -1, 'waybill-data.js loads after core.js (it uses escHtml/$ at load)');
});

test('getWaybillData: cached doc wins, missing doc falls back to the defaults', () => {
  const ctx = loadModules();
  const wd = vm.runInContext('App.waybillData', ctx);
  vm.runInContext('storeCache = { schemaVersion: 1, lastSyncAt: null, collections: { orders: [], products: [], inventory: [], productCosts: [], admins: [], settings: { waybill: { brandName: "متجري", deliveryCompanyName: "شركة النيل", contactPhone: "01000000000" } } }, outbox: [] };', ctx);
  const got = wd.getWaybillData();
  assert.equal(got.brandName, 'متجري');
  assert.equal(got.deliveryCompanyName, 'شركة النيل');
  assert.equal(got.contactPhone, '01000000000');
  vm.runInContext('storeCache.collections.settings = {};', ctx);
  const def = wd.getWaybillData();
  assert.equal(def.brandName, '');
  assert.equal(def.deliveryCompanyName, '');
  assert.equal(def.contactPhone, '01557887719', 'the default contact phone is 01557887719');
});

test('saveWaybillDataSettings: persists to storeSettings/waybill, updates the cache, logs the write', async () => {
  const ctx = loadModules();
  const wd = vm.runInContext('App.waybillData', ctx);
  seedToastEls(ctx);
  const saved = [];
  ctx.window.StoreFB = {
    saveWaybillData: async (data) => { saved.push(data); return { saved: true }; },
    state: { connected: true, user: { uid: 'uid-owner', email: 'o@x' }, role: 'owner' },
  };
  signInOwner(ctx);
  vm.runInContext('storeCache = { schemaVersion: 1, lastSyncAt: null, collections: { orders: [], products: [], inventory: [], productCosts: [], admins: [], settings: {} }, outbox: [] };', ctx);
  ctx._els.wbBrand = ctx._makeEl(); ctx._els.wbBrand.value = 'متجري';
  ctx._els.wbShipCo = ctx._makeEl(); ctx._els.wbShipCo.value = 'شركة النيل';
  ctx._els.wbPhone = ctx._makeEl(); ctx._els.wbPhone.value = '01000000000';
  const res = await wd.saveWaybillDataSettings();
  assert.equal(res.ok, true);
  assert.equal(saved.length, 1, 'one Firestore write');
  assert.equal(saved[0].brandName, 'متجري');
  assert.equal(saved[0].deliveryCompanyName, 'شركة النيل');
  assert.equal(saved[0].contactPhone, '01000000000');
  const cached = vm.runInContext('storeCache.collections.settings.waybill', ctx);
  assert.equal(cached.brandName, 'متجري', 'the cache carries the new data for the print path');
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  const entry = log.find((e) => e.category === 'write-through' && e.entityId === 'waybill');
  assert.ok(entry, 'the save is a write-through log entry');
});

test('saveWaybillDataSettings: a sales-manager cannot save (owner/admin only)', async () => {
  const ctx = loadModules();
  const wd = vm.runInContext('App.waybillData', ctx);
  seedToastEls(ctx);
  const saved = [];
  ctx.window.StoreFB = {
    saveWaybillData: async (data) => { saved.push(data); },
    state: { connected: true, user: { uid: 'uid-sm', email: 'sm@x' }, role: 'sales-manager' },
  };
  vm.runInContext('App.team.setMyPermissions({ role: "sales-manager", email: "sm@x" })', ctx);
  vm.runInContext('storeCache = { schemaVersion: 1, lastSyncAt: null, collections: { orders: [], products: [], inventory: [], productCosts: [], admins: [], settings: {} }, outbox: [] };', ctx);
  ctx._els.wbBrand = ctx._makeEl(); ctx._els.wbBrand.value = 'متجري';
  ctx._els.wbShipCo = ctx._makeEl(); ctx._els.wbShipCo.value = 'شركة النيل';
  ctx._els.wbPhone = ctx._makeEl(); ctx._els.wbPhone.value = '01000000000';
  const res = await wd.saveWaybillDataSettings();
  assert.equal(res.ok, false, 'a non-owner/admin save is refused');
  assert.equal(saved.length, 0, 'nothing is written');
});

test('saveWaybillDataSettings: a failed save writes nothing to the cache or the log', async () => {
  const ctx = loadModules();
  const wd = vm.runInContext('App.waybillData', ctx);
  seedToastEls(ctx);
  ctx.window.StoreFB = {
    saveWaybillData: async () => { throw new Error('offline'); },
    state: { connected: true, user: { uid: 'uid-owner', email: 'o@x' }, role: 'owner' },
  };
  signInOwner(ctx);
  vm.runInContext('storeCache = { schemaVersion: 1, lastSyncAt: null, collections: { orders: [], products: [], inventory: [], productCosts: [], admins: [], settings: {} }, outbox: [] };', ctx);
  ctx._els.wbBrand = ctx._makeEl(); ctx._els.wbBrand.value = 'متجري';
  ctx._els.wbShipCo = ctx._makeEl(); ctx._els.wbShipCo.value = 'شركة النيل';
  ctx._els.wbPhone = ctx._makeEl(); ctx._els.wbPhone.value = '01000000000';
  const res = await wd.saveWaybillDataSettings();
  assert.equal(res.ok, false);
  assert.equal(vm.runInContext('storeCache.collections.settings.waybill', ctx), undefined, 'the cache keeps the old data');
  assert.equal(vm.runInContext('App.diagnostics.getLog().length', ctx), 0, 'a failed write leaves no log entry');
});

// ---- Migration flow (UI only — the run itself is NOT built here) ----
function migLocal() {
  return [
    { id: 'p1', name: 'منتج 1', price: 100, stock: 5 },
    { id: 'p2', name: 'منتج 2', price: 50, stock: 3 },
    { id: 'p3', name: 'منتج 3', price: 200, stock: 1 },
    { id: 'p5', name: 'منتج 5', price: 80, stock: 2 },
  ];
}
function migStore() {
  return [
    { id: 'p1', name: 'منتج 1', price: 100, stock: 5 },
    { id: 'p2', name: 'منتج 2', price: 60, stock: 3 },
    { id: 'p4', name: 'منتج 4', price: 90, stock: 2 },
    { id: 'p5', name: 'منتج 5', price: 80, stock: 7 },
  ];
}

test('migration dry-run: candidates, per-product conflicts, and the already-in-sync set', () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.settings', ctx);
  const plan = s.planMigration(migLocal(), migStore());
  assert.equal(plan.candidates.length, 5, 'a product in either store is a candidate');
  assert.equal(plan.conflicts.length, 2, 'p2 (price) and p5 (stock) conflict');
  const p2 = plan.conflicts.find((c) => c.productId === 'p2');
  assert.equal(p2.local.price, 50);
  assert.equal(p2.store.price, 60);
  const p5 = plan.conflicts.find((c) => c.productId === 'p5');
  assert.equal(p5.local.stock, 2);
  assert.equal(p5.store.stock, 7);
  assert.deepEqual(plan.alreadyInSync.map((p) => p.id).sort().join(','), 'p1');
  assert.deepEqual(plan.localOnly.map((p) => p.id).sort().join(','), 'p3');
  assert.deepEqual(plan.storeOnly.map((p) => p.id).sort().join(','), 'p4');
});

test('migration choices: the owner’s pick wins per product and is recorded', () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.settings', ctx);
  const plan = s.planMigration(migLocal(), migStore());
  const out = s.applyMigrationChoices(plan, { p2: 'local', p5: 'store' });
  assert.equal(out.unresolved.length, 0, 'every conflict got a pick');
  const merged = {};
  out.merged.forEach((p) => { merged[p.id] = p; });
  assert.equal(merged.p2.price, 50, 'p2 keeps the local price');
  assert.equal(merged.p5.stock, 7, 'p5 keeps the store stock');
  assert.equal(merged.p3.price, 200, 'a local-only product migrates as-is');
  assert.equal(merged.p4.price, 90, 'a store-only product stays');
  assert.equal(out.log.length, 2, 'one log row per conflict choice');
  assert.equal(out.log.find((l) => l.productId === 'p2').picked, 'local');
  const noChoice = s.applyMigrationChoices(plan, {});
  assert.deepEqual(noChoice.unresolved.sort().join(','), 'p2,p5', 'conflicts without a pick stay unresolved');
});

test('migration re-run is idempotent: the merged list plans clean', () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.settings', ctx);
  const plan = s.planMigration(migLocal(), migStore());
  const first = s.applyMigrationChoices(plan, { p2: 'local', p5: 'store' });
  const second = s.applyMigrationChoices(plan, { p2: 'local', p5: 'store' });
  assert.equal(JSON.stringify(second.merged), JSON.stringify(first.merged), 'the same choices give the same merged list');
  const rerun = s.planMigration(first.merged, first.merged);
  assert.equal(rerun.conflicts.length, 0, 'a re-run finds no conflicts');
  assert.equal(rerun.candidates.length, 5);
  assert.equal(rerun.alreadyInSync.length, 5, 'everything is already in sync');
});

test('migration backup: both local stores are packed under a dated path', () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.settings', ctx);
  const backup = s.prepareMigrationBackup(
    { smartbulse_v1: JSON.stringify({ products: migLocal() }), sb_data_v1: JSON.stringify({ products: migLocal() }) },
    '2026-11-28'
  );
  assert.equal(backup.path, 'backups/2026-11-28/local-stores.json');
  assert.equal(backup.productCount, 4, 'the backup covers the local products');
  assert.ok(backup.stores.smartbulse_v1 && backup.stores.sb_data_v1, 'both local stores are in the payload');
});

test('migration downgrade: blocked until a restore runs from the pre-migration backup', () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.settings', ctx);
  assert.equal(s.checkDowngradeAllowed(null, null).allowed, true, 'never migrated — nothing blocks a downgrade');
  const marker = { migrated: true, backupPath: 'backups/2026-11-28/local-stores.json', migratedAt: '2026-11-28T10:00:00.000Z' };
  assert.equal(s.checkDowngradeAllowed(marker, null).allowed, false, 'migrated and never restored — refused');
  assert.equal(s.checkDowngradeAllowed(marker, { restoredFrom: 'backups/2026-11-27/other.json', at: '2026-11-28T11:00:00.000Z' }).allowed, false, 'a restore from another backup does not unblock');
  assert.equal(s.checkDowngradeAllowed(marker, { restoredFrom: 'backups/2026-11-28/local-stores.json', at: '2026-11-28T11:00:00.000Z' }).allowed, true, 'a restore from the pre-migration backup unblocks');
});

test('migration UI: the dry-run renders the plan with per-product pickers', async () => {
  const ctx = loadModules();
  const s = vm.runInContext('App.settings', ctx);
  seedToastEls(ctx);
  signInOwner(ctx);
  ctx._els['pg-settings'] = ctx._makeEl();
  const pgSettings = ctx._els['pg-settings'];
  pgSettings.appendChild = (el) => { ctx._els[el.id] = el; };
  s.renderMigrationSettings();
  const host = ctx._els.migrationHost;
  assert.ok(host, 'the migration card renders into the settings page');
  ctx._els.migrationPlan = ctx._makeEl();
  vm.runInContext('products = ' + JSON.stringify(migLocal()) + ';', ctx);
  vm.runInContext('storeProducts = ' + JSON.stringify(migStore()) + '; storeInventoryMap = {};', ctx);
  ctx.window.api = { getProducts: async () => migLocal() };
  const plan = await s.runMigrationDryRun();
  assert.equal(plan.conflicts.length, 2);
  const planHtml = ctx._els.migrationPlan.innerHTML;
  assert.ok(planHtml.includes('منتج 2'), 'the conflict list names the product');
  assert.ok(planHtml.includes('50'), 'both values show — local 50');
  assert.ok(planHtml.includes('60'), 'both values show — store 60');
  assert.ok(planHtml.includes('name="mig-p2"'), 'each conflict has a local/store picker');
});

test('renderWaybillDataSettings: the card renders into the settings page with the cached values', () => {
  const ctx = loadModules();
  const wd = vm.runInContext('App.waybillData', ctx);
  signInOwner(ctx);
  ctx._els['pg-settings'] = ctx._makeEl();
  // The host element is created by the render itself.
  ctx.document.getElementById = (id) => {
    if (id === 'waybillDataHost') return ctx._els.waybillDataHost || null;
    return ctx._els[id] || null;
  };
  ctx.document.createElement = () => {
    const el = ctx._makeEl();
    return el;
  };
  vm.runInContext('storeCache = { schemaVersion: 1, lastSyncAt: null, collections: { orders: [], products: [], inventory: [], productCosts: [], admins: [], settings: { waybill: { brandName: "متجري", deliveryCompanyName: "شركة النيل", contactPhone: "01000000000" } } }, outbox: [] };', ctx);
  // Capture the created host: the render appends it to #pg-settings.
  const pgSettings = ctx._els['pg-settings'];
  pgSettings.appendChild = (el) => { ctx._els.waybillDataHost = el; };
  wd.renderWaybillDataSettings();
  const host = ctx._els.waybillDataHost;
  assert.ok(host, 'the card host is injected into the settings page');
  assert.ok(host.innerHTML.includes('بيانات البوليصة'), 'the card is titled');
  assert.ok(host.innerHTML.includes('value="متجري"'), 'the brand field carries the cached value');
  assert.ok(host.innerHTML.includes('value="شركة النيل"'), 'the company field carries the cached value');
  assert.ok(host.innerHTML.includes('value="01000000000"'), 'the phone field carries the cached value');
  assert.ok(host.innerHTML.includes('data-eh-click="saveWaybillDataSettings"'), 'the save button wires to the save');
});
