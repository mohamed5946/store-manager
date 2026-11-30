// Parity between the three state-machine mirrors (PC 1.1.9, items 2+3+4).
//
// The design (draft §7.5) adds TWO transitions in all three mirrors:
//   delivered -> returned   (the approval stamps it)
//   returned  -> cancelled  (the admin cancels a returned order)
//
// The PC side is implemented in this repo. The Dart (Flutter) table and
// the Firestore rules live in the store repo (the store-work fixtures,
// resolved like test/templates.test.js)
// and are the cross-repo worker's job — as of the fixture commit c6daa2f
// they are still BEHIND: the Dart table has `delivered: []` and no
// 'returned' key at all, and the rules' orderTransitionOk() has neither
// transition and the rules status list has no 'returned'.
//
// So this test is written to stay GREEN both now and after the cross-repo
// worker lands: it asserts the PC table exactly, and asserts the Dart and
// rules tables are a subset of the PC table that covers everything
// EXCEPT the two new transitions (the pending cross-repo gap, carved out
// explicitly). A strict equality would be red until the cross-repo work
// lands; asserting the gap exists would go red the moment it lands.
// Either would be a wrong test. The carve-out is the contract.

'use strict';

const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
// Same convention as test/templates.test.js: the store-work tree sits
// next to this repo under ~/workspace locally, and the CI workflow
// clones it to D:/store-work on the Windows runner — resolving up
// five levels from test/ lands on both. (Was a hardcoded
// '/home/store-work', which resolves to D:\home\store-work on the
// runner and made the parity tests ENOENT in CI run #23.)
const FIXTURES = path.resolve(__dirname, '..', '..', '..', '..', '..', 'store-work');

// The expected PC table for 1.1.9 (draft §7.5): the 1.1.8 table plus
// the two new transitions.
const EXPECTED_PC = {
  new: ['accepted', 'cancelled', 'expired'],
  accepted: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['in_transit', 'cancelled'],
  in_transit: ['delivered'],
  delivered: ['returned'],
  returned: ['cancelled'],
  cancelled: ['new'],
  expired: [],
};

// The two transitions the cross-repo worker has not landed yet.
const PENDING_TRANSITIONS = new Set(['delivered->returned', 'returned->cancelled']);

function pairsOf(table) {
  const out = new Set();
  for (const [from, tos] of Object.entries(table)) {
    for (const to of tos) out.add(from + '->' + to);
  }
  return out;
}

function parseJsTable(src, startMarker) {
  const start = src.indexOf(startMarker);
  assert.ok(start !== -1, 'marker not found: ' + startMarker);
  const end = src.indexOf('};', start);
  assert.ok(end !== -1, 'table end not found after: ' + startMarker);
  const body = src.slice(start, end);
  const table = {};
  for (const m of body.matchAll(/'?(\w+)'?\s*:\s*\[([^\]]*)\]/g)) {
    const tos = m[2].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
    table[m[1]] = tos;
  }
  return table;
}

function parseRulesTransitions(src) {
  const start = src.indexOf('function orderTransitionOk()');
  assert.ok(start !== -1, 'orderTransitionOk() not found in firestore.rules');
  const end = src.indexOf('}', src.indexOf('return from == to', start));
  const body = src.slice(start, end);
  const pairs = new Set();
  for (const m of body.matchAll(/from == '(\w+)' && to in \[([^\]]*)\]/g)) {
    for (const to of m[2].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)) {
      pairs.add(m[1] + '->' + to);
    }
  }
  for (const m of body.matchAll(/from == '(\w+)' && to == '(\w+)'/g)) {
    pairs.add(m[1] + '->' + m[2]);
  }
  return pairs;
}

function parseRulesStatusList(src) {
  const m = src.match(/request\.resource\.data\.status in \[([^\]]*)\]/);
  assert.ok(m, 'the rules orders allow-update status list was not found');
  return m[1].split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}

test('PC ORDER_TRANSITIONS is exactly the 1.1.9 table, with both new transitions', () => {
  const src = fs.readFileSync(path.join(ROOT, 'firebase-store.js'), 'utf8');
  const pc = parseJsTable(src, 'var ORDER_TRANSITIONS = {');
  assert.deepEqual(pc, EXPECTED_PC, 'the PC table drifted from the draft §7.5 table');
  assert.ok(pc.delivered.includes('returned'), 'delivered -> returned must be in the PC table');
  assert.ok(pc.returned.includes('cancelled'), 'returned -> cancelled must be in the PC table');
});

test('fixtures exist at the store-work tree (the cross-repo source of truth)', () => {
  assert.ok(fs.existsSync(path.join(FIXTURES, 'lib', 'services', 'backend.dart')), 'backend.dart missing — re-clone the store repo (branch fix-template-preview-rules) next to this repo as store-work');
  assert.ok(fs.existsSync(path.join(FIXTURES, 'firestore.rules')), 'firestore.rules missing — re-clone the store repo as store-work');
});

test('Dart orderTransitions: subset of the PC table, covering everything except the two pending transitions', () => {
  const src = fs.readFileSync(path.join(FIXTURES, 'lib', 'services', 'backend.dart'), 'utf8');
  const dart = parseJsTable(src, 'static const Map<String, List<String>> orderTransitions = {');
  const pcPairs = pairsOf(EXPECTED_PC);
  const dartPairs = pairsOf(dart);
  for (const p of dartPairs) {
    assert.ok(pcPairs.has(p), 'Dart allows a transition the PC table forbids: ' + p);
  }
  for (const p of pcPairs) {
    if (PENDING_TRANSITIONS.has(p)) continue;
    assert.ok(dartPairs.has(p), 'Dart is missing a transition the PC table allows: ' + p);
  }
  // The gap is documented, not asserted either way: when the cross-repo
  // worker lands, both pairs appear in the Dart table and this test
  // stays green.
  const gap = [...pcPairs].filter((p) => PENDING_TRANSITIONS.has(p) && !dartPairs.has(p));
  if (gap.length) {
    console.log('  [parity] pending cross-repo gap (Dart): ' + gap.join(', '));
  }
});

test('rules orderTransitionOk(): subset of the PC table, covering everything except the two pending transitions', () => {
  const src = fs.readFileSync(path.join(FIXTURES, 'firestore.rules'), 'utf8');
  const rulesPairs = parseRulesTransitions(src);
  const pcPairs = pairsOf(EXPECTED_PC);
  for (const p of rulesPairs) {
    assert.ok(pcPairs.has(p), 'the rules allow a transition the PC table forbids: ' + p);
  }
  for (const p of pcPairs) {
    if (PENDING_TRANSITIONS.has(p)) continue;
    assert.ok(rulesPairs.has(p), 'the rules are missing a transition the PC table allows: ' + p);
  }
  const gap = [...pcPairs].filter((p) => PENDING_TRANSITIONS.has(p) && !rulesPairs.has(p));
  if (gap.length) {
    console.log('  [parity] pending cross-repo gap (rules orderTransitionOk): ' + gap.join(', '));
  }
});

test('rules orders status list: subset of the PC statuses, covering everything except returned', () => {
  const src = fs.readFileSync(path.join(FIXTURES, 'firestore.rules'), 'utf8');
  const rulesStatuses = parseRulesStatusList(src);
  const pcStatuses = new Set(Object.keys(EXPECTED_PC));
  for (const s of rulesStatuses) {
    assert.ok(pcStatuses.has(s), 'the rules allow a status the PC table does not know: ' + s);
  }
  for (const s of pcStatuses) {
    if (s === 'returned') continue;
    assert.ok(rulesStatuses.includes(s), 'the rules status list is missing: ' + s);
  }
  if (!rulesStatuses.includes('returned')) {
    console.log('  [parity] pending cross-repo gap (rules status list): no \'returned\' yet');
  }
});
