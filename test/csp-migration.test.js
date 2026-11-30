// CSP migration tests (1.1.9 §7.0, §10 test 16 — automated part).
// Phase 1: every inline on* handler in index.html and the renderer JS
// was migrated — index.html to direct addEventListener bindings in
// js/csp-handlers.js (data-eh-<event>="<index>"), generated HTML to the
// delegated dispatcher in js/csp-delegated.js
// (data-eh-<event>="<global fn name>").
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('node:assert/strict');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const JS_FILES = fs.readdirSync(path.join(ROOT, 'js'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => path.join('js', f))
  .concat(['firebase-store.js', 'tour.js', 'waybill.js']);
// Infrastructure files: they mention data-eh-* in code/comments, but
// carry no generated HTML.
const SCAN_FILES = JS_FILES.filter((f) => !f.endsWith('csp-delegated.js') && !f.endsWith('csp-handlers.js'))
  .concat(['index.html']);

const INLINE_ATTR = /on(click|change|input|keydown|mouseover|mouseout|mouseenter|mouseleave|load)\s*=\s*["']/g;

test('CSP: zero inline event-handler attributes in index.html and renderer JS', () => {
  const hits = [];
  for (const f of SCAN_FILES) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(INLINE_ATTR)) {
      // Lines that are full-line // comments (e.g. the core.js note
      // about the old print script) are documentation, not handlers.
      const lineStart = src.lastIndexOf('\n', m.index) + 1;
      const line = src.slice(lineStart, src.indexOf('\n', m.index));
      if (/^\s*\/\//.test(line)) continue;
      hits.push(f + ': ' + line.trim().slice(0, 120));
    }
  }
  assert.deepEqual(hits, [], 'inline on* attributes must be gone:\n' + hits.join('\n'));
});

test('CSP: no setAttribute(on*) and no inline print script in any print doc', () => {
  for (const f of SCAN_FILES) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.ok(!/setAttribute\(['"]on\w+['"]/.test(src), f + ' must not set an inline handler via setAttribute');
  }
  const printSrc = ['js/daily-close.js', 'js/orders.js', 'js/sales.js', 'waybill.js']
    .map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  assert.ok(!printSrc.includes('<script>window.onload'), 'no print doc may carry an inline script any more');
  const calls = (printSrc.match(/printWindowAfterLoad\(pw\);/g) || []).length;
  assert.equal(calls, 6, 'all 6 print windows must print via the opener helper, got ' + calls);
});

test('CSP: every delegated data-eh-* name resolves to a real global function', () => {
  const BUILTINS = new Set(['__tipOn', '__tipOff', '__stopPropagation']);
  const declared = new Set();
  const used = new Map(); // name -> first file using it
  for (const f of SCAN_FILES) {
    const raw = fs.readFileSync(path.join(ROOT, f), 'utf8');
    // Strip full-line // comments (manual-fix notes quote the name).
    const src = raw.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    for (const m of src.matchAll(/function ([A-Za-z_$][\w$]*)\(/g)) declared.add(m[1]);
    for (const m of src.matchAll(/window\.([A-Za-z_$][\w$]*)\s*=/g)) declared.add(m[1]);
    for (const m of src.matchAll(/data-eh-\w+="([^"]+)"/g)) {
      if (/^\d+$/.test(m[1])) continue; // static csp-handlers.js index
      if (!used.has(m[1])) used.set(m[1], f);
    }
    for (const m of src.matchAll(/data-also="([^"]+)"/g)) {
      if (!used.has(m[1])) used.set(m[1], f);
    }
  }
  const missing = [...used.entries()].filter(([name]) => !BUILTINS.has(name) && !declared.has(name));
  assert.deepEqual(missing, [], 'delegated handlers with no global function:\n' +
    missing.map(([n, f]) => '  ' + n + ' (used in ' + f + ')').join('\n'));
});

test('CSP: the meta tag carries the exact §7.0 policy and is first in <head>', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const m = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  assert.ok(m, 'the CSP meta tag must exist in index.html');
  const POLICY = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https:; connect-src 'self' https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://api.cloudinary.com https://store-3384c.web.app; frame-src 'self' https://store-3384c.web.app; font-src 'self' https://fonts.gstatic.com; object-src 'none'; base-uri 'self'";
  assert.equal(m[1], POLICY, 'the policy must match §7.0 exactly, got: ' + (m ? m[1] : ''));
  assert.ok(!m[1].includes('generativelanguage'), 'the Gemini host must NOT be in renderer connect-src (main-only call)');
  const head = html.slice(html.indexOf('<head>') + '<head>'.length, html.indexOf('</head>'));
  assert.ok(head.trimStart().startsWith('<meta http-equiv="Content-Security-Policy"'),
    'the CSP meta must be the first tag in <head>');
});

test('CSP: csp-handlers.js header counts match the actual bind() calls', () => {
  // The header was hand-updated in 1.1.10 (bind 8: click -> change)
  // and drifted from the real counts — pin it so it cannot drift
  // silently again.
  const src = fs.readFileSync(path.join(ROOT, 'js', 'csp-handlers.js'), 'utf8');
  const counted = {};
  for (const m of src.matchAll(/bind\(\d+, '(\w+)'/g)) {
    counted[m[1]] = (counted[m[1]] || 0) + 1;
  }
  const header = src.match(/^\/\/ Counts: (.+)\.$/m);
  assert.ok(header, 'the Counts header line must exist in js/csp-handlers.js');
  const claimed = {};
  for (const part of header[1].split(', ')) {
    const m = part.match(/^(\d+) (\w+)$/);
    assert.ok(m, 'header part must be "<n> <event>": ' + part);
    claimed[m[2]] = Number(m[1]);
  }
  assert.deepEqual(claimed, counted,
    'header counts must match the bind() calls in js/csp-handlers.js');
});

test('CSP: smoke test is wired (npm script + CI step after node --test)', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['smoke:csp'], 'electron scripts/ai-csp-smoke.js');
  const smoke = fs.readFileSync(path.join(ROOT, 'scripts', 'ai-csp-smoke.js'), 'utf8');
  assert.ok(smoke.includes('__cspProbe'), 'the smoke script probes injected scripts');
  assert.ok(smoke.includes('loginScreen'), 'the smoke script asserts boot to the login screen');
  assert.ok(smoke.includes("document.fonts.load('16px Cairo')"), 'the smoke script waits for Cairo');
  const ci = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'build-windows.yml'), 'utf8');
  const testIdx = ci.indexOf('node --test');
  const smokeIdx = ci.indexOf('npm run smoke:csp');
  assert.ok(testIdx !== -1 && smokeIdx !== -1 && smokeIdx > testIdx,
    'CI must run the CSP smoke step after node --test');
});

// ---- Delegated dispatcher unit tests ----

function makeDispatcherWorld() {
  const listeners = {};
  const ctx = {
    console,
    document: {
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
      getElementById: () => null,
    },
    logActivity: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'csp-delegated.js'), 'utf8'), ctx);
  return { ctx, listeners };
}

function makeEl(attrs, parent) {
  const el = {
    _attrs: Object.assign({}, attrs || {}),
    parentElement: parent || null,
    parentNode: parent || null,
    style: {},
    value: '',
    checked: false,
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; },
    setAttribute(k, v) { this._attrs[k] = String(v); },
    contains(other) { return other === this; },
    remove() { this.removed = true; },
  };
  return el;
}

function fire(listeners, type, target, extra) {
  const ev = Object.assign({
    target,
    cancelBubble: false,
    stopPropagation() { this.cancelBubble = true; },
    relatedTarget: null,
  }, extra || {});
  for (const fn of listeners[type] || []) fn(ev);
  return ev;
}

test('CSP dispatcher: click calls the named global with string + num args', () => {
  const { ctx, listeners } = makeDispatcherWorld();
  const calls = [];
  ctx.myFn = (a, b, c) => { calls.push([a, b, c]); };
  const el = makeEl({ 'data-eh-click': 'myFn', 'data-a0': 'hello', 'data-a1': '3', 'data-t1': 'num', 'data-a2': 'x' });
  fire(listeners, 'click', el);
  assert.deepEqual(calls, [['hello', 3, 'x']]);
});

test('CSP dispatcher: __THIS_VALUE__ / __THIS_CHECKED__ / __THIS__ / __CALL__ args', () => {
  const { ctx, listeners } = makeDispatcherWorld();
  const calls = [];
  ctx.valFn = (v, c, el, computed) => { calls.push([v, c, el === targetEl, computed]); };
  ctx.computeIt = () => 42;
  const targetEl = makeEl({ 'data-eh-click': 'valFn', 'data-a0': '__THIS_VALUE__', 'data-a1': '__THIS_CHECKED__', 'data-a2': '__THIS__', 'data-a3': '__CALL__:computeIt' });
  targetEl.value = 'abc';
  targetEl.checked = true;
  fire(listeners, 'click', targetEl);
  assert.deepEqual(calls, [['abc', true, true, 42]]);
});

test('CSP dispatcher: change + input events, and bubbling from a child to a parent handler', () => {
  const { ctx, listeners } = makeDispatcherWorld();
  const calls = [];
  ctx.onChg = (v) => { calls.push(['change', v]); };
  ctx.onInp = (v) => { calls.push(['input', v]); };
  ctx.onParent = () => { calls.push(['parent']); };
  const parent = makeEl({ 'data-eh-click': 'onParent' });
  const sel = makeEl({ 'data-eh-change': 'onChg', 'data-a0': '__THIS_VALUE__' }, parent);
  sel.value = 'new';
  fire(listeners, 'change', sel);
  assert.deepEqual(calls, [['change', 'new']]);
  const inp = makeEl({ 'data-eh-input': 'onInp', 'data-a0': 'q' }, parent);
  fire(listeners, 'input', inp);
  fire(listeners, 'click', inp);
  assert.deepEqual(calls, [['change', 'new'], ['input', 'q'], ['parent']]);
});

test('CSP dispatcher: numeric data-eh values (static bindings) are ignored', () => {
  const { ctx, listeners } = makeDispatcherWorld();
  const calls = [];
  ctx.shouldNotRun = () => { calls.push(1); };
  const el = makeEl({ 'data-eh-click': '12' });
  fire(listeners, 'click', el);
  assert.deepEqual(calls, []);
});

test('CSP dispatcher: __stopPropagation stops the walk; data-rm-parent removes first', () => {
  const { ctx, listeners } = makeDispatcherWorld();
  const calls = [];
  ctx.onParent = () => { calls.push('parent'); };
  ctx.onChild = () => { calls.push('child'); };
  const parent = makeEl({ 'data-eh-click': 'onParent' });
  const child = makeEl({ 'data-eh-click': '__stopPropagation' }, parent);
  fire(listeners, 'click', child);
  assert.deepEqual(calls, [], 'stopPropagation must block the parent handler');
  const victim = makeEl({});
  const remover = makeEl({ 'data-eh-click': 'onChild', 'data-rm-parent': '1' }, victim);
  fire(listeners, 'click', remover);
  assert.equal(victim.removed, true, 'the parent is removed before the call');
  assert.deepEqual(calls, ['child']);
});

test('CSP dispatcher: data-also runs a second call with its own args', () => {
  const { ctx, listeners } = makeDispatcherWorld();
  const calls = [];
  ctx.first = (a) => { calls.push(['first', a]); };
  ctx.second = (b) => { calls.push(['second', b]); };
  const el = makeEl({ 'data-eh-click': 'first', 'data-a0': '1', 'data-also': 'second', 'data-also-a0': '2' });
  fire(listeners, 'click', el);
  assert.deepEqual(calls, [['first', '1'], ['second', '2']]);
});

test('CSP dispatcher: tooltip hover on/off via mouseover/mouseout + relatedTarget', () => {
  const { ctx, listeners } = makeDispatcherWorld();
  const tip = { style: { opacity: 0 } };
  ctx.document.getElementById = (id) => (id === 'tip1' ? tip : null);
  const el = makeEl({ 'data-eh-mouseenter': '__tipOn', 'data-eh-mouseleave': '__tipOff', 'data-tip': 'tip1', 'data-r': '5', 'data-scale': '1.2' });
  fire(listeners, 'mouseover', el, { relatedTarget: makeEl({}) });
  assert.equal(tip.style.opacity, 1, 'entering shows the tooltip');
  assert.equal(el.style.transform, 'scale(1.2)');
  fire(listeners, 'mouseout', el, { relatedTarget: makeEl({}) });
  assert.equal(tip.style.opacity, 0, 'leaving hides the tooltip');
  // Moving inside the element (relatedTarget is the element itself)
  // must not re-fire the enter handler.
  fire(listeners, 'mouseover', el, { relatedTarget: el });
  assert.equal(tip.style.opacity, 0, 'an internal move is not an enter');
});

test('CSP dispatcher: a missing global function never throws', () => {
  const { ctx, listeners } = makeDispatcherWorld();
  const el = makeEl({ 'data-eh-click': 'doesNotExistAtAll' });
  assert.doesNotThrow(() => fire(listeners, 'click', el));
});
