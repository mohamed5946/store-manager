// 1.1.7 Phase 4: settings full-width + .btn-3d + menus wiring —
// static checks on index.html (same convention as test/core.test.js:
// read the file, assert on its contents).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
// CSP migration (1.1.9 §7.0): index.html handlers moved to
// js/csp-handlers.js as data-eh-* + addEventListener bindings.
const csp = require('./csp-helper');
const cspBindings = csp.loadCspBindings(ROOT);

function settingsSection() {
  const start = html.indexOf('<div id="pg-settings"');
  const end = html.indexOf('<div id="pg-updates"');
  assert.ok(start !== -1, '#pg-settings must exist');
  assert.ok(end > start, '#pg-updates must follow #pg-settings');
  return html.slice(start, end);
}

function updatesSection() {
  const start = html.indexOf('<div id="pg-updates"');
  const end = html.indexOf('<div id="pg-activitylog"');
  assert.ok(start !== -1, '#pg-updates must exist');
  assert.ok(end > start, '#pg-activitylog must follow #pg-updates');
  return html.slice(start, end);
}

function buttonTag(section, onclick) {
  // CSP migration (1.1.9 §7.0): the button carries data-eh-click="N"
  // and js/csp-handlers.js binds N to the original expression.
  const tag = csp.buttonWithHandler(section, cspBindings, onclick, 'click');
  assert.ok(tag, 'button with click handler "' + onclick + '" must exist');
  return tag;
}

const EXPECTED_SELECTS = [
  'sCustFilter', 'sPayFilter', 'ordFilter', 'storeOrdFilter',
  'storeOrdCancelFilter', 'tplActivateSelect', 'draftFilter',
  'hpFeatured', 'tplPreviewSelect', 'monthlyYear', 'cfgCur',
  'quotaCutoff', 'actUserFilter', 'pUn', 'qCust', 'qValidity',
  'qDiscType', 'sCust', 'sPaySt', 'sDiscType', 'puSup', 'ordCust',
  'ordSaleLink', 'ordShipCo', 'ordStat', 'wpCat', 'retTp', 'retPty',
  'expCat', 'phFieldFilter', 'debtFilter',
];

test('settings cards are full-width: no max-width:500px left in #pg-settings', () => {
  const section = settingsSection();
  assert.ok(!section.includes('max-width:500px'),
    'a max-width:500px cap is still in #pg-settings');
  assert.equal((section.match(/<div class="cd"/g) || []).length, 10,
    'the 10 settings cards are still there, uncapped (9 + the AI assistant card, 1.1.9 Item 6)');
});

test('out-of-scope caps are untouched: the .md modal keeps max-width:500px', () => {
  assert.ok(html.includes('<div class="md" style="max-width:500px">'),
    'the daily-summary modal cap must stay (not a settings card)');
  assert.ok(html.includes('max-width:640px'),
    'the 3 other 640px cards elsewhere must stay');
});

test('.btn-3d exists with the exact draft values', () => {
  assert.ok(html.includes('.btn-3d{background:linear-gradient(135deg,var(--acc),var(--ornD));border-bottom:3px solid var(--ornD);box-shadow:0 4px 14px var(--accg)}'),
    '.btn-3d base rule (135deg --acc → --ornD, 3px --ornD edge, 0 4px 14px shadow)');
  assert.ok(html.includes('.btn-3d:active{transform:translateY(2px);box-shadow:0 1px 4px var(--accg);border-bottom-width:1px}'),
    '.btn-3d press state replaces scale(.97) with translateY(2px) + shadow collapse');
  const btn3d = html.indexOf('.btn-3d{');
  const btnActive = html.indexOf('.btn:active{');
  assert.ok(btn3d > btnActive, '.btn-3d rules come after .btn so :active wins at equal specificity');
});

test('the 13 settings buttons carry .btn-3d (10 + 3 in the AI assistant card)', () => {
  const section = settingsSection();
  const targets = [
    ['saveCfg()', 'btn-p'],
    ['saveWhatsAppSettings()', 'btn-p'],
    ['saveDeliveryFeeSettings()', 'btn-p'],
    ['saveGovernoratesSettings()', 'btn-p'],
    ['renderGovernoratesSettings()', 'btn-g'],
    ['saveDeletionSettings()', 'btn-p'],
    ['renderDeletionSettings()', 'btn-g'],
    ['saveQuotaSettings()', 'btn-p'],
    ["nav('updates')", 'btn-p'],
    ['startTour(true)', 'btn-p'],
  ];
  for (const [onclick, base] of targets) {
    const tag = buttonTag(section, onclick);
    assert.ok(tag.includes('btn-3d'), onclick + ' must carry btn-3d, got: ' + tag);
    assert.ok(tag.includes(base), onclick + ' must keep its ' + base + ' class, got: ' + tag);
  }
  assert.equal((section.match(/btn-3d/g) || []).length, 13,
    'exactly 13 btn-3d buttons in #pg-settings (10 + 3 in the AI assistant card)');
});

test('excluded buttons do NOT carry .btn-3d', () => {
  const section = settingsSection();
  for (const onclick of ["$('cfgLogoFile').click()", 'removeLogo()']) {
    const tag = buttonTag(section, onclick);
    assert.ok(!tag.includes('btn-3d'), 'logo button ' + onclick + ' must stay btn-sm, got: ' + tag);
  }
  // The update controls moved to the updates page (item 22): the
  // settings card is a shortcut only, and updDlBtn is the full-width
  // primary button on the updates page.
  assert.ok(!section.includes('id="updDlBtn"'), 'updDlBtn must not stay in #pg-settings');
  assert.ok(!section.includes('id="updCheckBtn"'), 'updCheckBtn must not stay in #pg-settings');
  const upd = updatesSection();
  const dl = upd.match(/<button[^>]*id="updDlBtn"[^>]*>/);
  assert.ok(dl, 'updDlBtn must exist on the updates page');
  assert.ok(dl[0].includes('btn-3d'), 'updDlBtn is the full-width primary update button, got: ' + dl[0]);
  assert.ok(dl[0].includes('width:100%'), 'updDlBtn spans the card, got: ' + dl[0]);
  assert.ok(upd.includes('id="updCheckBtn"'), 'updCheckBtn (re-check) lives on the updates page');
  assert.ok(upd.includes('id="updBrowserBtn"'), 'updBrowserBtn (browser download) lives on the updates page');
  assert.ok(upd.includes('id="updBarWrap"'), 'the progress bar lives on the updates page');
  const csvTag = csp.buttonWithHandler(html, cspBindings, 'exportActLogCSV()', 'click');
  assert.ok(csvTag, 'activity-log export button must exist');
  assert.ok(!csvTag.includes('btn-3d'), 'exportActLogCSV is in #pg-activitylog, out of scope, got: ' + csvTag);
});

test('menus.js loads after core.js and before waybill-data.js', () => {
  const core = html.indexOf('js/core.js');
  const menus = html.indexOf('js/menus.js');
  const waybill = html.indexOf('js/waybill-data.js');
  assert.ok(core !== -1 && menus !== -1 && waybill !== -1, 'all three script tags must exist');
  assert.ok(core < menus && menus < waybill, 'order must be core.js → menus.js → waybill-data.js');
});

test('all 31 static selects exist (the auto-scan inventory)', () => {
  const found = [...html.matchAll(/<select[^>]*\bid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(found.slice().sort(), EXPECTED_SELECTS.slice().sort(),
    'static select ids must match the draft checklist, got: ' + found.join(','));
  assert.equal(found.length, 31, '31 static selects (line 1210 holds two)');
});

test('menus CSS contract: classes, tokens, z-index 9500, long-list scrolling', () => {
  for (const cls of ['.ms-wrap', '.ms-native', '.ms-btn', '.ms-list', '.ms-opt', '.ms-ctx', '.ms-item', '.ms-dis', '.ms-sep']) {
    assert.ok(html.includes(cls + '{') || html.includes(cls + ':') || html.includes(cls + '[') || html.includes(cls + ' '),
      'CSS class ' + cls + ' must exist');
  }
  assert.ok(html.includes('.ms-list{position:fixed;z-index:9500'), 'dropdown list is fixed at z-index 9500');
  assert.ok(html.includes('max-height:min(320px,60vh)'), 'long lists scroll at min(320px,60vh)');
  assert.ok(html.includes('.ms-ctx{position:fixed;z-index:9500'), 'context menu is fixed at z-index 9500');
  for (const tok of ['var(--card)', 'var(--bdr2)', 'var(--t1)', 'var(--hov)', 'var(--act)', 'var(--acc)', 'var(--shd)']) {
    assert.ok(html.includes(tok), 'menus CSS uses token ' + tok);
  }
});
