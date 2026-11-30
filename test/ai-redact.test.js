// Item 6 — redaction tests (§10 tests 1, 2; test 3's main second
// pass is covered in test/ai-main.test.js against the real handler).
// No real key, no network.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const redact = require(path.join(__dirname, '..', 'js', 'ai', 'redact.js'));

const PH = '[تليفون]';

test('redaction (§10.1): all verified mobile forms are replaced', () => {
  const cases = [
    ['01001234567', PH],
    ['كلم 01001234567 بكرة', 'كلم ' + PH + ' بكرة'],
    ['0100 123 4567', PH],
    ['+20 100 123 4567', PH],
    ['00201001234567', PH],
    ['0100-123-4567', PH],
    ['اتصل على 01001234567 بكرة', 'اتصل على ' + PH + ' بكرة'],
    ['رقم الطلب 01001234567', 'رقم الطلب ' + PH],
    ['01012345678 و 01123456789', PH + ' و ' + PH],
  ];
  for (const [input, expected] of cases) {
    assert.equal(redact.redactText(input), expected, 'input: ' + input);
  }
});

test('redaction (§10.1): negatives — order numbers and bare 20 are NOT redacted', () => {
  const negatives = [
    'طلب رقم 1234567890',
    '1201234567',
    '1012345678',
    '201001234567',
    'الطلب 12345 جاهز',
  ];
  for (const input of negatives) {
    assert.equal(redact.redactText(input), input, 'must NOT redact: ' + input);
  }
});

test('redaction (§10.1): Eastern Arabic numerals are normalized first, landlines redacted', () => {
  assert.equal(redact.redactText('٠١٠٠١٢٣٤٥٦٧'), PH, '٠١٠٠١٢٣٤٥٦٧ normalizes to a mobile');
  assert.equal(redact.redactText('كلمني على ٠١١٢٣٤٥٦٧٨٩'), 'كلمني على ' + PH);
  assert.equal(redact.redactText('الأرضي 02 12345678'), 'الأرضي ' + PH);
  assert.equal(redact.redactText('055 1234567'), PH);
  const d = redact.redactTextDetailed('01001234567 و 02 12345678');
  assert.equal(d.text, PH + ' و ' + PH);
  assert.equal(d.count, 2, 'two replacements counted (diagnostics only)');
});

test('redaction (§10.2): structural context excludes name/phone/address/notes', () => {
  const row = {
    id: 'o1', status: 'delivered', total: 500, amountDue: 500,
    createdAt: '2026-11-30T10:00:00Z', items: [{}, {}],
    customerName: 'أحمد', customerPhone: '01001234567',
    address: 'القاهرة، شارع التحرير 5', notes: 'كلم العميل على 01001234567',
  };
  const ctx = redact.orderContext(row);
  assert.deepEqual(Object.keys(ctx).sort(), ['date', 'itemCount', 'status', 'total']);
  assert.equal(ctx.status, 'delivered');
  assert.equal(ctx.itemCount, 2);
  assert.equal(ctx.total, 500);
  assert.ok(!JSON.stringify(ctx).includes('أحمد'), 'no customer name in the payload');
  assert.ok(!JSON.stringify(ctx).includes('01001234567'), 'no phone in the payload');
  assert.ok(!JSON.stringify(ctx).includes('التحرير'), 'no address in the payload');

  const p = redact.productContext({ name: 'لمبة', stock: 3, price: 50, costPrice: 20, supplierPhone: '01001234567' });
  assert.deepEqual(p, { name: 'لمبة', stock: 3, price: 50 });

  const c = redact.customerContext({ orderCount: 4, totalDebts: 300, name: 'أحمد', phone: '01001234567' });
  assert.deepEqual(c, { orderCount: 4, totalDebts: 300 });

  const dd = redact.debtContext({ remaining: 150, state: 'open', customerName: 'أحمد', phone: '01001234567' });
  assert.deepEqual(dd, { amount: 150, state: 'open' });

  assert.deepEqual(redact.buildContext('unknown-kind', row), { kind: 'none', data: {} });
});

test('redaction: the main second pass re-redacts a leaked prompt', () => {
  const prompt = 'سؤال عن الطلب: كلم العميل على 01001234567';
  const out = redact.redactPrompt(prompt);
  assert.ok(!out.includes('01001234567'), 'the phone must not survive the second pass');
  assert.ok(out.includes(PH));
});

test('redaction: UMD loads as a classic script (window.AiRedact)', () => {
  const vm = require('vm');
  const fs = require('fs');
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'ai', 'redact.js'), 'utf8'), ctx);
  assert.equal(typeof ctx.window.AiRedact.redactText, 'function');
  assert.equal(ctx.window.AiRedact.redactText('01001234567'), PH);
});
