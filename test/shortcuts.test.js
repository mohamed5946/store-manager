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
    assert.ok(pageHtml.includes(s.desc), 'page is missing: ' + s.desc);
    assert.ok(overlayHtml.includes(s.desc), 'overlay is missing: ' + s.desc);
  }
  // One table per group on the page, so the shared stagger plays.
  const tables = (pageHtml.match(/<table/g) || []).length;
  assert.equal(tables, sc.SHORTCUT_GROUPS.length, 'one table per group');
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
