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

function homepageSection() {
  const start = html.indexOf('<div id="pg-website-homepage"');
  const end = html.indexOf('<div id="pg-website-preview"');
  assert.ok(start !== -1, '#pg-website-homepage must exist');
  assert.ok(end > start, '#pg-website-preview must follow #pg-website-homepage');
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
    'the 10 settings cards are still there, uncapped (9 + the AI assistant card, 1.1.9 Item 6; the store texts card moved to Home & Design in 1.1.12)');
});

test('out-of-scope caps are untouched: the .md modal keeps max-width:500px', () => {
  assert.ok(html.includes('<div class="md" style="max-width:500px">'),
    'the daily-summary modal cap must stay (not a settings card)');
  assert.ok(html.includes('max-width:640px'),
    'the 3 other 640px cards elsewhere must stay');
});

test('.btn-3d exists with the exact draft values', () => {
  assert.ok(html.includes('.btn-3d{background:var(--accbtn);color:var(--onacc);box-shadow:0 4px 14px var(--accg)}'),
    'flat Apple-blue `--accbtn` + white (5.57:1), not orange `#9A3412`');
  assert.ok(html.includes('.btn-3d:active{transform:translateY(2px);box-shadow:0 1px 4px var(--accg)}'),
    '.btn-3d press state replaces scale(.97) with translateY(2px) + shadow collapse, no bottom border');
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

test('the store-texts Save button moved with its card: still btn-3d on Home & Design', () => {
  // 1.1.12 group 1: the card moved from Settings to Home & Design;
  // its Save button keeps the same classes on the new page.
  const section = homepageSection();
  const tag = buttonTag(section, 'saveStoreTexts()');
  assert.ok(tag.includes('btn-3d'), 'saveStoreTexts must carry btn-3d, got: ' + tag);
  assert.ok(tag.includes('btn-p'), 'saveStoreTexts must keep its btn-p class, got: ' + tag);
  assert.ok(section.includes('id="storeTextsCard"'), 'the store-texts card must be on the homepage page');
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

// ---- 1.1.10 items 2+3: theme checkbox + toned-down buttons ----

test('theme toggle is a styled checkbox wired to change, not a slider (1.1.10 item 2, G4)', () => {
  assert.ok(!html.includes('class="thm"'), 'the .thm slider div is gone');
  assert.ok(!html.includes('.thm{') && !html.includes('.thm::before'), 'the slider CSS is gone');
  assert.ok(!html.includes('data-eh-click="8"'), 'no click binding 8 left');
  assert.ok(html.includes('<label class="cbx theme-cbx"'), 'the toggle is a .cbx label');
  const labelAt = html.indexOf('<label class="cbx theme-cbx"');
  const label = html.slice(labelAt, html.indexOf('</label>', labelAt));
  assert.ok(label.includes('id="themeToggle"'), 'the checkbox id survives, got: ' + label.slice(0, 120));
  assert.ok(label.includes('data-eh-change="8"'), 'the checkbox carries data-eh-change="8"');
  assert.ok(label.includes('thm-i m') && label.includes('thm-i s'), 'both moon/sun icons survive, no text');
  // Parity: the markup resolves to a real input#themeToggle AND the
  // change binding is setThemeChecked — a bind-only test would pass
  // even with the attribute missing from the markup.
  assert.equal(csp.handlerExprForElement(html, cspBindings, 'themeToggle', 'change'),
    'setThemeChecked(event.target.checked)', 'change(8) reads the checkbox state');
  assert.ok(!csp.hasBinding(cspBindings, 'toggleTheme()', 'click'), 'toggleTheme() is no longer click-bound anywhere');
  assert.ok(html.includes('.theme-cbx input:not(:checked) ~ .thm-i.m{opacity:0}'), 'light theme shows the sun');
  assert.ok(html.includes('.theme-cbx input:checked ~ .thm-i.s{opacity:0}'), 'dark theme shows the moon');
});

test('AI settings + tour checkboxes use the .cbx component (1.1.10 item 2)', () => {
  for (const id of ['aiEnabled', 'aiPersistHistory', 'tourNever']) {
    assert.ok(html.includes('id="' + id + '"><span class="cbx-box">✓</span>'),
      id + ' is directly followed by a .cbx-box span');
  }
  assert.ok(html.includes('<label class="cbx" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="aiEnabled">'),
    'aiEnabled label carries .cbx');
  assert.ok(html.includes('<label class="cbx tour-never">'), 'the tour label carries .cbx');
  assert.ok(html.includes('.cbx:has(input:disabled){opacity:.55;cursor:not-allowed}'),
    'disabled checkboxes (non-owner AI settings) look disabled');
});

test('primary buttons toned down + .btn-r defined + print colors are palette-only (1.1.10 item 3, G5)', () => {
  assert.ok(html.includes('.btn-p{background:var(--accbtn);color:var(--onacc);box-shadow:0 2px 8px var(--accg)}'),
    '.btn-p is Apple blue, not `#9A3412` (6.56:1 was the old orange)');
  assert.ok(html.includes('.btn-p:hover{filter:brightness(1.12);box-shadow:0 4px 14px var(--accg)}'),
    '.btn-p hover brightens; no `#FF8A3D` anywhere in `index.html`');
  assert.ok(!html.includes('linear-gradient(135deg,var(--acc),var(--ornD))'),
    'no full-strength gradient left on .btn-3d');
  assert.ok(!html.includes('#FF8A3D'),
    'the old accent-light-end `#FF8A3D` is gone from the program');
  assert.ok(html.includes('.btn-r{background:var(--redg);color:var(--red)}'),
    '.btn-r is defined for the activity-log "مسح الكل" button');
  assert.ok(html.includes('.ai-msg.user{background:var(--accg);color:var(--acctx)'),
    'the user bubble is a blue tint, not a solid fill');
  assert.ok(html.includes('.ai-chip:hover{background:var(--accg);color:var(--acctx)}'),
    'chip hover is a blue tint, not a solid fill');
  // 1.1.12 group 5 (Apple palette): no leftover orange in the program UI.
  for (const dead of ['#FF7A1A', '#C45A00', '#FF8A3D', '#9A3412']) {
    assert.ok(!html.includes(dead), 'leftover orange ' + dead + ' in index.html');
  }
  assert.ok(html.includes('[data-theme="light"] .ni.active{background:rgba(0,122,255,0.15)!important;color:var(--acctx)!important}'),
    'the selected sidebar row is the blue tint with blue text in light theme');
  assert.ok(html.includes('[data-theme="dark"] .ni.active{background:rgba(10,132,255,0.15)!important;color:var(--acctx)!important}'),
    'the selected sidebar row is the blue tint with blue text in dark theme');
  assert.ok(html.includes('.btn-d{background:var(--redg);color:var(--red)}'),
    '.btn-d is still the red tint + text-safe red');
  assert.ok(html.includes('.btn-r{background:var(--redg);color:var(--red)}'),
    '.btn-r is still the red tint + text-safe red');
  assert.ok(html.includes('style="min-width:90px;background:var(--redbtn);color:#fff"'),
    '#delConfirmBtn is still solid --redbtn + white');
  assert.ok(html.includes('.wx{background:#ff5f57}.wm{background:#febc2e}.wz{background:#28c840}'),
    'the macOS traffic-light dots keep their exact colours');
  const sales = fs.readFileSync(path.join(ROOT, 'js', 'sales.js'), 'utf8');
  for (const c of ['#0a84ff', '#e84545', '#f0f6ff', '#c7dcff', '#fffbe6']) {
    assert.ok(!sales.includes(c), 'off-palette print color ' + c + ' is gone from js/sales.js');
  }
});

test('AI daily limit agrees across label, input, settings.js and main.js (1.1.10 item 7)', () => {
  const section = settingsSection();
  assert.ok(section.includes('الحد اليومي للطلبات (1–500)'), 'the label says 1–500');
  const input = section.match(/<input id="aiLimitInput"[^>]*>/);
  assert.ok(input, 'the limit input exists');
  assert.ok(input[0].includes('max="500"'), 'the input accepts up to 500, got: ' + input[0]);
  assert.ok(input[0].includes('min="1"'), 'the input floor is 1');
  assert.ok(input[0].includes('placeholder="50"'), '50 stays the default placeholder');
  const settings = fs.readFileSync(path.join(ROOT, 'js', 'settings.js'), 'utf8');
  assert.ok(/v>500/.test(settings), 'saveAiLimit refuses above 500');
  assert.ok(settings.includes('الحد لازم يكون بين 1 و 500'), 'the renderer error message says 1–500');
  const main = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  assert.ok(/v < 1 \|\| v > 500/.test(main), 'ai:set-limit refuses outside 1–500');
});
