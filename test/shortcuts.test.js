// 1.1.8 item 14: the shortcuts registry is the single source of
// truth for the sidebar page (pg-shortcuts) and the "؟" overlay —
// both render from SHORTCUTS, so they can never drift apart.
// No Firebase, no DOM: the module loads in a tiny vm world with a
// stub $.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

function load() {
  const els = {};
  const makeEl = () => ({
    classList: {
      _s: new Set(['hidden']),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, f) { if (f === undefined) { this._s.has(c) ? this._s.delete(c) : this._s.add(c); } else if (f) this._s.add(c); else this._s.delete(c); },
      contains(c) { return this._s.has(c); },
    },
    style: {}, textContent: '', innerHTML: '', value: '', checked: false,
    setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
    offsetWidth: 0, clientWidth: 0, clientHeight: 0,
    remove() {}, click() {}, focus() {}, closest() { return null; },
  });
  const ctx = {
    console,
    $: (id) => (els[id] || (els[id] = makeEl())),
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'shortcuts.js'), 'utf8'), ctx, { filename: 'js/shortcuts.js' });
  return { sc: vm.runInContext('App.shortcuts', ctx), els, ctx };
}

function keyCombo(s) { return s.keys.join('+'); }

test('shortcuts.js passes node --check', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'shortcuts.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/shortcuts.js fails node --check:\n' + (result.stderr || result.stdout || ''));
});

test('registry shape: every shortcut has a known group, keys, and a description', () => {
  const { sc } = load();
  const groups = sc.SHORTCUT_GROUPS.map((g) => g.id);
  assert.ok(groups.length >= 4, 'nav/search/actions/windows groups exist');
  for (const s of sc.SHORTCUTS) {
    assert.ok(groups.includes(s.group), 'unknown group on ' + JSON.stringify(s));
    assert.ok(Array.isArray(s.keys) && s.keys.length > 0, 'keys missing on ' + JSON.stringify(s));
    assert.ok(typeof s.desc === 'string' && s.desc.trim().length > 0, 'desc missing on ' + JSON.stringify(s));
  }
});

test('no duplicate key combos in the registry', () => {
  const { sc } = load();
  const combos = sc.SHORTCUTS.map(keyCombo);
  const dupes = combos.filter((c, i) => combos.indexOf(c) !== i);
  assert.equal(dupes.join(','), '', 'duplicate combos: ' + dupes.join(','));
});

test('registry contains every shortcut the app implements', () => {
  const { sc } = load();
  const has = (combo) => sc.SHORTCUTS.some((s) => keyCombo(s) === combo);
  // Search + windows.
  assert.ok(has('Ctrl+K'), 'Ctrl+K quick search');
  assert.ok(has('Esc'), 'Esc closes the top layer');
  assert.ok(has('Enter'), 'Enter confirms / skips the welcome page');
  assert.ok(has('؟'), '؟ opens the shortcuts overlay');
  // Actions.
  assert.ok(has('N'), 'N new sale');
  assert.ok(has('Shift+P'), 'Shift+P new product');
  assert.ok(has('Shift+C'), 'Shift+C new customer');
  assert.ok(has('Ctrl+P'), 'Ctrl+P print (sales page)');
  // G + letter navigation, all nine pages.
  for (const l of ['D', 'S', 'I', 'C', 'O', 'P', 'E', 'R', 'U']) {
    assert.ok(has('G+' + l), 'G then ' + l + ' must be listed');
  }
});

test('page and overlay render from the same registry — every shortcut appears in both', () => {
  const { sc, els } = load();
  sc.renderShortcutsPage();
  sc.renderKbOverlay();
  const pageHtml = els['pg-shortcuts'].innerHTML;
  const overlayHtml = els.kbOverlayBody.innerHTML;
  assert.ok(pageHtml.includes('الاختصارات'), 'page has its title');
  for (const s of sc.SHORTCUTS) {
    if (s.display === false) {
      // 1.1.9 item 1: the G arm row is matching machinery, not a
      // shortcut a user presses — it must appear in NEITHER place.
      assert.ok(!pageHtml.includes(s.desc), 'page must hide the arm row: ' + s.desc);
      assert.ok(!overlayHtml.includes(s.desc), 'overlay must hide the arm row: ' + s.desc);
      continue;
    }
    assert.ok(pageHtml.includes(s.desc), 'page is missing: ' + s.desc);
    assert.ok(overlayHtml.includes(s.desc), 'overlay is missing: ' + s.desc);
  }
  // One table per group on the page, so the shared stagger plays.
  const tables = (pageHtml.match(/<table/g) || []).length;
  assert.equal(tables, sc.SHORTCUT_GROUPS.length, 'one table per group');
});

// 1.1.9 item 1: every row carries its match/action/scope, so the
// handlers never hard-code a key again.
test('registry shape (1.1.9): every row has match + action + scope', () => {
  const { sc } = load();
  for (const s of sc.SHORTCUTS) {
    assert.ok(s.match && typeof s.match === 'object', 'match missing on ' + JSON.stringify(s));
    assert.ok(s.scope === 'h1' || s.scope === 'h2', 'scope must be h1/h2 on ' + JSON.stringify(s));
    assert.ok('action' in s, 'action missing on ' + JSON.stringify(s));
    const a = s.action;
    assert.ok(
      a === null || a === 'arm' ||
      (a && typeof a.call === 'string') || (a && typeof a.nav === 'string'),
      'action shape unknown on ' + JSON.stringify(s),
    );
    if (s.match.codes) {
      assert.equal(s.match.codes.length, 2, 'a sequence row has exactly two codes: ' + JSON.stringify(s));
      assert.equal(s.match.codes[0], 'KeyG', 'sequences start with G: ' + JSON.stringify(s));
      assert.equal(typeof s.match.key, 'string', 'a sequence row needs its Latin fallback key: ' + JSON.stringify(s));
      assert.equal(typeof a.nav, 'string', 'a sequence row navigates: ' + JSON.stringify(s));
    }
    if (s.match.code) {
      assert.equal(typeof s.match.key, 'string', 'a letter row needs its Latin fallback key: ' + JSON.stringify(s));
    }
  }
  // strict:true exists on the N row and the G arm row only.
  const strictRows = sc.SHORTCUTS.filter((s) => s.match.strict === true);
  // (Joined comparison, not deepEqual: the vm realm's arrays have a
  // different prototype, so deepStrictEqual would fail.)
  assert.equal(
    strictRows.map((s) => s.keys.join('+')).sort().join(','),
    'G,N',
    'only N and the G arm row are strict',
  );
  // The arm row is the 10th row of the nav group and hidden.
  const navRows = sc.SHORTCUTS.filter((s) => s.group === 'nav');
  assert.equal(navRows.length, 10, 'nav has the 9 destinations + the arm row');
  assert.equal(navRows[9].action, 'arm', 'the 10th nav row is the arm row');
  assert.equal(navRows[9].display, false, 'the arm row is hidden from the renderers');
  // Esc/Enter are classified by the lookup but dispatched by their
  // dedicated branches, not the dispatcher.
  const esc = sc.SHORTCUTS.find((s) => s.keys.join('+') === 'Esc');
  const enter = sc.SHORTCUTS.find((s) => s.keys.join('+') === 'Enter');
  assert.equal(esc.action, null, 'Esc has no dispatchable action');
  assert.equal(enter.action, null, 'Enter has no dispatchable action');
  assert.equal(esc.scope, 'h1');
  assert.equal(enter.scope, 'h1');
});

test('matchShortcut: Arabic layout, English layout, CapsLock (1.1.9)', () => {
  const { sc } = load();
  const m = sc.matchShortcut;
  assert.equal(typeof m, 'function', 'matchShortcut must be exported on App.shortcuts');
  const noArm = { _gPressed: false };
  // Ctrl+K on the Arabic layout: the physical K key types 'ن'.
  assert.equal(m({ code: 'KeyK', key: 'ن', ctrlKey: true }, noArm).action.call, 'openSpotlight');
  assert.equal(m({ code: 'KeyK', key: 'k', ctrlKey: true }, noArm).action.call, 'openSpotlight');
  // CapsLock: the key is 'K', the code is still KeyK.
  assert.equal(m({ code: 'KeyK', key: 'K', ctrlKey: true }, noArm).action.call, 'openSpotlight');
  // Without Ctrl it is not the shortcut.
  assert.equal(m({ code: 'KeyK', key: 'k' }, noArm), null);
  // Ctrl+Shift+K still opens the Spotlight (1.1.8 don't-care).
  assert.equal(m({ code: 'KeyK', key: 'K', ctrlKey: true, shiftKey: true }, noArm).action.call, 'openSpotlight');
  // N on the Arabic layout ('ى'), strict: Ctrl+Shift+N is nothing.
  assert.equal(m({ code: 'KeyN', key: 'ى' }, noArm).action.call, 'openSaleM');
  assert.equal(m({ code: 'KeyN', key: 'n', ctrlKey: true, shiftKey: true }, noArm), null);
  // Shift+G does NOT arm (deliberate, documented change in D7).
  assert.equal(m({ code: 'KeyG', key: 'G', shiftKey: true }, noArm), null);
  assert.equal(m({ code: 'KeyG', key: 'ل' }, noArm).action, 'arm');
});

test('matchShortcut: Alt+A needs Alt held and never fires on a bare KeyA (1.1.9 item 6)', () => {
  const { sc } = load();
  const m = sc.matchShortcut;
  const noArm = { _gPressed: false };
  // Alt+A on any layout: the physical A key ('ش' on the Arabic layout).
  assert.equal(m({ code: 'KeyA', key: 'a', altKey: true }, noArm).action.call, 'toggleAssistant');
  assert.equal(m({ code: 'KeyA', key: 'ش', altKey: true }, noArm).action.call, 'toggleAssistant');
  // A bare KeyA press (typing 'a') is not the shortcut.
  assert.equal(m({ code: 'KeyA', key: 'a' }, noArm), null);
  assert.equal(m({ code: 'KeyA', key: 'ش' }, noArm), null);
  // Ctrl+A is select-all, not the assistant.
  assert.equal(m({ code: 'KeyA', key: 'a', ctrlKey: true }, noArm), null);
  // Strict rows reject an extra Alt: N with Alt held is nothing.
  assert.equal(m({ code: 'KeyN', key: 'n', altKey: true }, noArm), null);
});

test('matchShortcut: G sequences need the armed state (1.1.9)', () => {
  const { sc } = load();
  const m = sc.matchShortcut;
  // A bare D never navigates — only G then D does.
  assert.equal(m({ code: 'KeyD', key: 'd' }, { _gPressed: false }), null);
  assert.equal(m({ code: 'KeyD', key: 'ي' }, { _gPressed: true }).action.nav, 'dashboard');
  // Singles win over sequences while armed (1.1.8 branch order):
  // G then Shift+P opens the new-product chooser, it does not navigate (item 5).
  assert.equal(m({ code: 'KeyP', key: 'ح', shiftKey: true }, { _gPressed: true }).action.call, 'openNewProductChooser');
  // The ؟ row matches by key, Latin and Arabic.
  assert.equal(m({ key: '?' }, { _gPressed: false }).action.call, 'openKbOverlay');
  assert.equal(m({ key: '؟' }, { _gPressed: false }).action.call, 'openKbOverlay');
});

test('matchShortcut: Latin fallback when e.code is empty (D8)', () => {
  const { sc } = load();
  const m = sc.matchShortcut;
  assert.equal(m({ key: 'k', ctrlKey: true }, { _gPressed: false }).action.call, 'openSpotlight');
  assert.equal(m({ key: 'K', ctrlKey: true }, { _gPressed: false }).action.call, 'openSpotlight');
  assert.equal(m({ key: 'P', shiftKey: true }, { _gPressed: false }).action.call, 'openNewProductChooser');
  assert.equal(m({ key: 'g' }, { _gPressed: false }).action, 'arm');
  assert.equal(m({ key: 'd' }, { _gPressed: true }).action.nav, 'dashboard');
  // The fallback is Latin-only: an Arabic key with no code matches nothing.
  assert.equal(m({ key: 'ن', ctrlKey: true }, { _gPressed: false }), null);
  assert.equal(m({ key: 'ل' }, { _gPressed: false }), null);
});

test('open/close overlay is flag-driven, not a class read', () => {
  const { sc, els } = load();
  assert.equal(sc.isKbOverlayOpen(), false, 'closed at boot');
  sc.openKbOverlay();
  assert.equal(sc.isKbOverlayOpen(), true);
  assert.equal(els.kbOverlay.classList.contains('hidden'), false, 'the overlay shows');
  assert.ok(els.kbOverlayBody.innerHTML.includes('بحث عام سريع'), 'opening renders the rows');
  sc.closeKbOverlay();
  assert.equal(sc.isKbOverlayOpen(), false);
  assert.equal(els.kbOverlay.classList.contains('hidden'), true, 'the overlay hides');
});

test('shortcuts page (1.1.10 item 8): footer documents the G-sequence limits; the title no longer overpromises', () => {
  const { sc, els } = load();
  sc.renderShortcutsPage();
  const pageHtml = els['pg-shortcuts'].innerHTML;
  assert.ok(!pageHtml.includes('في أي وقت'), 'the title must not promise ؟ works any time');
  assert.ok(pageHtml.includes('تسلسلات G لا تعمل أثناء الكتابة في حقل أو أثناء مودال مفتوح'),
    'the footer documents the G-sequence limits');
  assert.ok(pageHtml.includes('تعمل من أي مكان'), 'the footer notes modifier shortcuts work from anywhere');
});
