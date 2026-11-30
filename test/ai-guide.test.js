// Item 6 — appGuide consistency (§10 test 8, D7).
// Every guide pageId must resolve to a real nav key (sidebar data-p)
// and a real page div (pg-*); no orphan guide file; the registry
// version tracks package.json. The v1 guide covers the 5 main
// screens only (orders/products/customers/debts/settings) — that is
// the decided scope; the check fails on any entry inside that scope
// that does not resolve, so the guide can never go stale inside it.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const GUIDE_DIR = path.join(ROOT, 'js', 'ai', 'guide');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function navKeys() {
  const keys = new Set();
  for (const m of html.matchAll(/data-p="([^"]+)"/g)) keys.add(m[1]);
  return keys;
}

function pageIds() {
  const ids = new Set();
  for (const m of html.matchAll(/id="(pg-[^"]+)"/g)) ids.add(m[1]);
  return ids;
}

test('guide (§10.8): index.json version tracks the app version', () => {
  const index = JSON.parse(fs.readFileSync(path.join(GUIDE_DIR, 'index.json'), 'utf8'));
  assert.equal(index.version, pkg.version, 'guide version must equal package.json version');
  assert.deepEqual(Object.keys(index.pages).sort(),
    ['customers', 'debts', 'orders', 'products', 'settings'],
    'v1 covers exactly the 5 main screens');
});

test('guide (§10.8): every pageId resolves to a real nav key + page div', () => {
  const index = JSON.parse(fs.readFileSync(path.join(GUIDE_DIR, 'index.json'), 'utf8'));
  const keys = navKeys();
  const ids = pageIds();
  for (const [pageId, entry] of Object.entries(index.pages)) {
    const doc = JSON.parse(fs.readFileSync(path.join(GUIDE_DIR, entry.file), 'utf8'));
    assert.equal(doc.pageId, pageId, entry.file + ' pageId must match the registry key');
    assert.equal(doc.navKey, entry.navKey, entry.file + ' navKey must match the registry');
    assert.equal(doc.pgId, entry.pgId, entry.file + ' pgId must match the registry');
    assert.ok(keys.has(doc.navKey), doc.navKey + ' must be a real sidebar nav key (data-p)');
    assert.ok(ids.has(doc.pgId), doc.pgId + ' must be a real page div in index.html');
    for (const field of ['nameAr', 'description', 'actions', 'quickQuestions', 'links']) {
      assert.ok(doc[field] != null && doc[field].length > 0, entry.file + ' must have a non-empty ' + field);
    }
    assert.ok(!JSON.stringify(doc).includes('<script'), entry.file + ' must not contain executable content');
    // Every link target must be a guide page or a real nav key.
    for (const link of doc.links) {
      assert.ok(index.pages[link] || keys.has(link), entry.file + ' links to unknown page: ' + link);
    }
  }
  // No orphan guide file: every *.json in guide/ except index.json
  // must be registered.
  const files = fs.readdirSync(GUIDE_DIR).filter((f) => f.endsWith('.json') && f !== 'index.json');
  const registered = new Set(Object.values(index.pages).map((e) => e.file));
  assert.deepEqual(files.sort(), [...registered].sort(), 'every guide file must be registered in index.json');
});

test('guide (§10.8): the mapping table from §7.3c (products is inventory)', () => {
  const index = JSON.parse(fs.readFileSync(path.join(GUIDE_DIR, 'index.json'), 'utf8'));
  assert.equal(index.pages.products.navKey, 'inventory', 'guide products ↔ nav inventory (different name — the test guards it)');
  assert.equal(index.pages.products.pgId, 'pg-inventory');
  assert.equal(index.pages.orders.navKey, 'orders');
  assert.equal(index.pages.orders.pgId, 'pg-orders');
});

test('whatsapp templates: the 4 catalog entries with the exact §7.3t texts', () => {
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'js', 'ai', 'whatsapp-templates.json'), 'utf8'));
  assert.deepEqual(Object.keys(catalog.templates).sort(),
    ['order_delayed', 'order_delivered', 'order_shipped', 'payment_reminder']);
  assert.equal(catalog.templates.order_shipped.text, 'أهلًا {{name}}، طلبك رقم {{orderId}} اتشحن وهيوصلك قريب.');
  assert.equal(catalog.templates.order_delivered.text, 'طلبك رقم {{orderId}} وصل. شكرًا لتعاملك معنا.');
  assert.equal(catalog.templates.order_delayed.text, 'طلبك رقم {{orderId}} اتأخر شوية وهنبلغك بمعاد الوصول.');
  assert.equal(catalog.templates.payment_reminder.text, 'بتفكرك إن عليك {{amount}} جنيه لطلب رقم {{orderId}}.');
  // No {{days}} — removed in the draft (no local source for it).
  assert.ok(!JSON.stringify(catalog).includes('{{days}}'), '{{days}} must not exist in any template');
  for (const [id, t] of Object.entries(catalog.templates)) {
    assert.deepEqual([...new Set([...t.text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))].sort(),
      [...t.fields].sort(), id + ': declared fields must match the placeholders in the text');
  }
});

test('guide settings (1.1.10 item 7): the description states the assistant CAN change orders/stock (with confirmation)', () => {
  const doc = JSON.parse(fs.readFileSync(path.join(GUIDE_DIR, 'settings.json'), 'utf8'));
  assert.ok(doc.description.includes('المساعد عمومًا يقدر يغيّر حالة طلب أو مخزون بتأكيدك'),
    'the guide must not claim the assistant only explains, got: ' + doc.description);
  assert.ok(doc.description.includes('مبيغيّرش أي قيمة إعدادات'), 'the settings boundary stays');
  assert.deepEqual(doc.forbidden, [
    'تغيير أي قيمة إعدادات',
    'إدخال أو مسح مفتاح Gemini (ده من قسم المساعد الذكي في الإعدادات — المالك بس)',
    'تغيير صلاحيات أو أدوار',
  ], 'forbidden is unchanged');
});
