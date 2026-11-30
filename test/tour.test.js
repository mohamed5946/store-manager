// Tests for the first-run onboarding tour — step inventory in
// tour.js plus structural checks that index.html wires the engine
// in. No Firebase, no network, no DOM (page/selector coverage is
// verified against the real index.html text).
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');

const Tour = require(path.join(__dirname, '..', 'tour.js'));
// 1.1.6 Step 0: the renderer moved from one inline <script> to js/
// modules — this file asserts on the shipped renderer code (page +
// js/auth.js), not on the old single-file location. The assertions
// are unchanged; only the source they read moved with the code.
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')
  + '\n' + fs.readFileSync(path.join(__dirname, '..', 'js', 'auth.js'), 'utf8');
// CSP migration (1.1.9 §7.0): index.html handlers moved to
// js/csp-handlers.js as data-eh-* + addEventListener bindings.
const csp = require('./csp-helper');
const cspBindings = csp.loadCspBindings(path.join(__dirname, '..'));

// All real pages in the app, from the page containers.
const pageIds = [...new Set([...html.matchAll(/id="pg-([a-z-]+)"/g)].map((m) => m[1]))];

test('tour inventory: the app really has 22 pages', () => {
  assert.equal(pageIds.length, 22);
  for (const p of ['dashboard', 'sales', 'customers', 'orders', 'incomplete', 'templates',
    'feedback', 'website-categories', 'website-homepage',
    'website-preview', 'purchases', 'suppliers', 'inventory',
    'returns', 'profits', 'debts', 'expenses', 'settings', 'updates', 'activitylog', 'team', 'shortcuts']) {
    assert.ok(pageIds.includes(p), 'missing page ' + p);
  }
});

test('tour steps cover EVERY page exactly once, plus chrome steps', () => {
  const covered = Tour.TOUR_STEPS.map((s) => s.page);
  for (const p of pageIds) {
    if (p === 'dashboard') continue; // chrome steps reuse it — checked below
    // 1.1.8 item 14: the shortcuts page has no tour step in v1 (a
    // reference page, not part of the daily flow) — deliberate, not
    // an oversight, so the coverage check skips it.
    if (p === 'shortcuts') continue;
    // 1.1.8 item 22: the updates page has no tour step in v1 (one
    // card + one button — self-explanatory) — deliberate, same as
    // shortcuts above.
    if (p === 'updates') continue;
    const n = covered.filter((x) => x === p).length;
    assert.equal(n, 1, 'page ' + p + ' covered ' + n + ' times, expected 1');
  }
  // Chrome steps (welcome / sidebar / top bar / stats / FAB / done) reuse dashboard.
  assert.equal(covered.filter((x) => x === 'dashboard').length, 6);
  assert.equal(Tour.TOUR_STEPS.length, 25);
});

test('every step has a real target: page exists, selector id exists in index.html', () => {
  for (const s of Tour.TOUR_STEPS) {
    assert.ok(pageIds.includes(s.page), 'step "' + s.title + '" page ' + s.page + ' is not a real page');
    assert.equal(typeof s.title, 'string');
    assert.ok(s.title.trim().length > 0);
    assert.equal(typeof s.text, 'string');
    assert.ok(s.text.trim().length > 20, 'step "' + s.title + '" copy is too short');
    assert.ok(s.sel.startsWith('#'), 'step "' + s.title + '" selector must be an id selector');
    const firstId = s.sel.split(' ')[0].slice(1);
    assert.ok(html.includes('id="' + firstId + '"'), 'step "' + s.title + '" target #' + firstId + ' not in index.html');
    // Page steps highlight the page header, which every page has.
    if (s.sel.includes('.pg-hd')) {
      const chunk = html.split('id="pg-' + s.page + '"')[1].split('id="pg-')[0];
      assert.ok(chunk.includes('pg-hd'), 'page ' + s.page + ' has no .pg-hd for the step to highlight');
    }
  }
});

test('gated steps are exactly the store-login pages', () => {
  assert.deepEqual([...Tour.TOUR_GATED_PAGES].sort(), ['feedback', 'incomplete', 'templates']);
  for (const s of Tour.TOUR_STEPS) {
    if (Tour.TOUR_GATED_PAGES.includes(s.page)) assert.equal(s.gated, true, s.page + ' must be gated');
    else assert.equal(s.gated, undefined, s.page + ' must not be gated');
  }
  assert.ok(Tour.TOUR_GATED_NOTE.includes('تسجيل دخول المتجر'));
});

test('first-run storage: shows until marked done, then never again', () => {
  const store = {};
  const fake = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); }
  };
  assert.equal(Tour.shouldShowTour(fake), true);
  assert.equal(Tour.isTourDone(fake), false);
  Tour.markTourDone(fake);
  assert.equal(store[Tour.TOUR_KEY], '1');
  assert.equal(Tour.shouldShowTour(fake), false);
  assert.equal(Tour.isTourDone(fake), true);
  // A throwing storage (private mode) never crashes the check.
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.equal(Tour.shouldShowTour(broken), true);
  Tour.markTourDone(broken); // no throw
});

test('index.html wires the tour engine in', () => {
  assert.ok(html.includes('<script src="tour.js"></script>'));
  assert.ok(html.includes('id="tourOverlay"'));
  assert.ok(html.includes('id="tourRing"'));
  assert.ok(html.includes('id="tourCard"'));
  // Skip on every step: one Skip button, rendered on each step card.
  assert.ok(csp.hasBinding(cspBindings, 'tourSkip()', 'click'));
  assert.ok(html.includes('تخطي'));
  // "Don't show again" checkbox on the card.
  assert.ok(html.includes('id="tourNever"'));
  assert.ok(html.includes('متعرضش الجولة دي تاني'));
  // Next / Previous / dots navigation.
  assert.ok(csp.hasBinding(cspBindings, 'tourNext()', 'click'));
  assert.ok(csp.hasBinding(cspBindings, 'tourPrev()', 'click'));
  assert.ok(html.includes('id="tourDots"'));
  // First-run auto-show hook at boot + restart from Settings.
  assert.ok(html.includes('setTimeout(maybeShowTour,1500)'));
  assert.ok(html.includes('function maybeShowTour()'));
  assert.ok(csp.hasBinding(cspBindings, 'startTour(true)', 'click'));
  assert.ok(html.includes('الجولة التعريفية'));
  // Auto-show waits for the daily-summary modal to close first.
  assert.ok(html.includes("if(sum&&!sum.classList.contains('hidden'))"));
  // Engine never navigates a gated page while logged out (no stray toast).
  assert.ok(html.includes('const gatedBlocked=st.gated && !tourStoreConnected();'));
});

test('existing-install seeding recognises per-day activity-log keys (sb_actlog_*)', () => {
  function enumStore(initial) {
    const store = Object.assign({}, initial);
    return {
      store,
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      get length() { return Object.keys(store).length; },
      key: (i) => Object.keys(store)[i],
    };
  }
  // A day key alone (no legacy sb_actlog_v1) means the install has
  // activity-log history — the tour must not pop on it.
  const day = enumStore({ 'sb_actlog_2026-11-28': '[{"id":1}]' });
  assert.equal(Tour.seedTourDoneForExistingInstall(day), true, 'a day key seeds the tour-done flag');
  assert.equal(day.store[Tour.TOUR_KEY], '1');
  // The index key alone also counts.
  const idx = enumStore({ 'sb_actlog_index': '["2026-11-28"]' });
  assert.equal(Tour.seedTourDoneForExistingInstall(idx), true);
  // Legacy single key still seeds (unchanged behaviour).
  const legacy = enumStore({ 'sb_actlog_v1': '[{"id":1}]' });
  assert.equal(Tour.seedTourDoneForExistingInstall(legacy), true);
  // A truly fresh install (no local state at all) still gets the tour.
  const fresh = enumStore({});
  assert.equal(Tour.seedTourDoneForExistingInstall(fresh), false);
  assert.equal(fresh.store[Tour.TOUR_KEY], undefined);
  // A storage without key enumeration (old stub shape) never throws.
  const plain = {
    getItem: (k) => (k === 'sb_actlog_2026-11-28' ? '[{"id":1}]' : null),
    setItem: () => {},
  };
  assert.equal(Tour.seedTourDoneForExistingInstall(plain), false, 'without enumeration the day key cannot be seen — exact keys only');
});
