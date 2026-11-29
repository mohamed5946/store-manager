// 1.1.7 Phase 2: the menus.js component — themed <select> replacement
// + generic context-menu builder + Escape integration with core.js.
// No Firebase, no real DOM: the modules load in a stub-DOM vm world
// in the real browser load order. The stub here extends the repo
// convention (test/auth.test.js): document/window listeners are
// captured so tests can dispatch them, and createElement returns a
// small fake DOM that supports children, querySelector(All),
// closest, classList, dataset, attributes and dispatchEvent.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth', 'updates', 'core', 'menus'];

// ---- fake DOM ----
function matchSimple(el, sel) {
  sel = sel.trim();
  if (!sel) return false;
  if (sel.indexOf(',') !== -1) return sel.split(',').some((s) => matchSimple(el, s));
  if (sel[0] === '#') return el.id === sel.slice(1);
  if (sel[0] === '.') return el.classList.contains(sel.slice(1));
  const dot = sel.indexOf('.');
  if (dot > 0) return el.tagName === sel.slice(0, dot).toUpperCase() && el.classList.contains(sel.slice(dot + 1));
  return el.tagName === sel.toUpperCase();
}

function makeEl(tag, doc) {
  const el = {
    tagName: (tag || 'div').toUpperCase(),
    id: '',
    children: [],
    parentNode: null,
    classList: {
      _s: new Set(),
      add(...c) { c.forEach((x) => this._s.add(x)); },
      remove(...c) { c.forEach((x) => this._s.delete(x)); },
      toggle(c, force) {
        if (force === undefined) force = !this._s.has(c);
        if (force) this._s.add(c); else this._s.delete(c);
        return force;
      },
      contains(c) { return this._s.has(c); },
    },
    style: {},
    dataset: {},
    attributes: {},
    textContent: '',
    innerHTML: '',
    value: '',
    disabled: false,
    _listeners: {},
    _doc: doc || null,
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); },
    removeEventListener(type, fn) {
      const l = this._listeners[type] || [];
      const i = l.indexOf(fn);
      if (i !== -1) l.splice(i, 1);
    },
    dispatchEvent(ev) {
      ev.target = ev.target || this;
      ev.currentTarget = this;
      (this._listeners[ev.type] || []).slice().forEach((fn) => fn.call(this, ev));
      const prop = this['on' + ev.type];
      if (typeof prop === 'function') prop.call(this, ev);
      return true;
    },
    appendChild(child) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.children.push(child);
      return child;
    },
    insertBefore(child, ref) {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      const i = ref ? this.children.indexOf(ref) : -1;
      if (i === -1) this.children.push(child);
      else this.children.splice(i, 0, child);
      return child;
    },
    removeChild(child) {
      const i = this.children.indexOf(child);
      if (i !== -1) this.children.splice(i, 1);
      child.parentNode = null;
      return child;
    },
    remove() { if (this.parentNode) this.parentNode.removeChild(this); },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => {
        for (const c of node.children) {
          if (matchSimple(c, sel)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    },
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; },
    removeAttribute(k) { delete this.attributes[k]; },
    getBoundingClientRect() { return { top: 100, left: 50, width: 200, height: 36, bottom: 136, right: 250 }; },
    focus() { if (this._doc) this._doc.activeElement = this; this._focused = true; },
    click() { this.dispatchEvent(new this._doc.Event('click')); },
    closest(sel) {
      let n = this;
      while (n) {
        if (n.tagName && matchSimple(n, sel)) return n;
        n = n.parentNode;
      }
      return null;
    },
    scrollIntoView() {},
    get firstChild() { return this.children[0] || null; },
    get offsetWidth() { return 200; },
    get offsetHeight() { return 200; },
  };
  // textContent aggregates descendants (real DOM behaviour): the
  // menu items wrap their label in a <span>, so reading the parent
  // must return the label.
  let _text = '';
  Object.defineProperty(el, 'textContent', {
    configurable: true, enumerable: true,
    get() {
      if (el.children.length) return el.children.map((c) => c.textContent).join('');
      return _text;
    },
    set(v) { _text = String(v == null ? '' : v); },
  });
  // className stays in sync with classList (menus.js sets className).
  Object.defineProperty(el, 'className', {
    configurable: true, enumerable: true,
    get() { return [...el.classList._s].join(' '); },
    set(v) { el.classList._s = new Set(String(v || '').split(/\s+/).filter(Boolean)); },
  });
  return el;
}

class FakeEvent {
  constructor(type, opts) {
    this.type = type;
    this.bubbles = !!(opts && opts.bubbles);
    this.key = (opts && opts.key) || '';
    this.clientX = (opts && opts.clientX) || 0;
    this.clientY = (opts && opts.clientY) || 0;
    this.target = (opts && opts.target) || null;
    this.defaultPrevented = false;
    this._stopped = false;
  }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this._stopped = true; }
}

function makeWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const docListeners = {};
  const els = {};
  const modals = [];
  const body = makeEl('body');
  const document = {
    activeElement: null,
    Event: FakeEvent,
    getElementById: (id) => {
      if (!els[id]) {
        els[id] = makeEl('div');
        if (id === 'toast') {
          // toast() does t.querySelector('.td') — the real #toast has one.
          const dot = makeEl('span');
          dot.classList.add('td');
          els[id].appendChild(dot);
        }
      }
      return els[id];
    },
    querySelector: () => null,
    querySelectorAll: (sel) => {
      if (typeof sel === 'string' && sel.indexOf('.mo') !== -1) {
        return modals.filter((m) => !m.classList.contains('hidden'));
      }
      return body.querySelectorAll(sel);
    },
    addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
    removeEventListener() {},
    createElement: (tag) => makeEl(tag, document),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body,
  };
  body._doc = document;
  const ctx = {
    // Timers are stubbed: core.js calls startSplash() at load, which
    // schedules a 2s timer — the boot must not run inside the test.
    console, setTimeout: () => 0, clearTimeout: () => {}, localStorage, document,
    window: null, navigator: {}, location: { href: '' },
    Event: FakeEvent,
    // SFX lives in index.html's inline script; toast() calls it for
    // err/warn toasts, so the world provides the same surface.
    SFX: { error() {}, notify() {}, success() {}, login() {}, lowStock() {}, purchase() {} },
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  vm.createContext(ctx);
  // Clipboard stub (navigator.clipboard in the browser).
  const clipboard = {
    written: [],
    readValue: '',
    readError: null,
    writeText(t) { this.written.push(t); return Promise.resolve(); },
    readText() {
      return this.readError
        ? Promise.reject(this.readError)
        : Promise.resolve(this.readValue);
    },
  };
  ctx.navigator.clipboard = clipboard;
  return {
    ctx, els, store, modals, body, clipboard,
    // Dispatch a captured document-level listener, in registration
    // order (core.js first, menus.js second — as in the browser).
    fireDoc(type, opts) {
      const ev = new FakeEvent(type, opts);
      (docListeners[type] || []).slice().forEach((fn) => fn.call(document, ev));
      return ev;
    },
  };
}

function loadModules(setup) {
  const w = makeWorld();
  if (setup) setup(w);
  for (const m of MODULES) {
    const code = fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8');
    vm.runInContext(code, w.ctx, { filename: 'js/' + m + '.js' });
  }
  return w;
}

// A fake <select>: options array, value/selectedIndex accessors with
// native semantics, and an innerHTML setter that refills options
// (the way initMonthlyYear does).
function makeSelect(w, id, opts) {
  const sel = makeEl('select', w.ctx.document);
  sel.id = id;
  sel.options = (opts || []).map((o) => ({
    value: o.value, text: o.text,
    disabled: !!o.disabled, dataset: o.dataset || {},
  }));
  let _value = sel.options.length ? sel.options[0].value : '';
  let _selIdx = sel.options.length ? 0 : -1;
  Object.defineProperty(sel, 'value', {
    configurable: true, enumerable: true,
    get() { return _value; },
    set(v) {
      _value = v;
      const i = sel.options.findIndex((o) => o.value === v);
      _selIdx = i >= 0 ? i : -1;
    },
  });
  Object.defineProperty(sel, 'selectedIndex', {
    configurable: true, enumerable: true,
    get() { return _selIdx; },
    set(i) { _selIdx = i; _value = sel.options[i] ? sel.options[i].value : ''; },
  });
  Object.defineProperty(sel, 'innerHTML', {
    configurable: true, enumerable: true,
    get() { return sel._html || ''; },
    set(html) {
      sel._html = html;
      const parsed = [];
      const re = /<option([^>]*)>([^<]*)<\/option>/g;
      let m;
      let selIdx = -1;
      while ((m = re.exec(html))) {
        const attrs = m[1];
        const val = /value="([^"]*)"/.exec(attrs);
        const text = m[2];
        const o = {
          value: val ? val[1] : text,
          text,
          disabled: /disabled/.test(attrs),
          dataset: {},
        };
        if (/selected/.test(attrs)) selIdx = parsed.length;
        parsed.push(o);
      }
      sel.options = parsed;
      _selIdx = selIdx !== -1 ? selIdx : (parsed.length ? 0 : -1);
      _value = parsed.length ? parsed[_selIdx].value : '';
    },
  });
  return sel;
}

function keyEvent(w, key) { return new FakeEvent('keydown', { key }); }

// A fake text input with selection + setRangeText semantics.
function makeInput(w, id, value, opts) {
  const el = makeEl('input', w.ctx.document);
  el.id = id;
  el.type = (opts && opts.type) || 'text';
  el.value = value || '';
  el.selectionStart = 0;
  el.selectionEnd = 0;
  el.readOnly = !!(opts && opts.readOnly);
  el.disabled = !!(opts && opts.disabled);
  el.setRangeText = function (rep, s, e, mode) {
    const v = el.value;
    el.value = v.slice(0, s) + rep + v.slice(e);
    const pos = mode === 'end' ? s + rep.length : s;
    el.selectionStart = pos;
    el.selectionEnd = pos;
  };
  el.setSelectionRange = function (s, e) { el.selectionStart = s; el.selectionEnd = e; };
  el.select = function () { el.selectionStart = 0; el.selectionEnd = el.value.length; };
  return el;
}

// A fake table row whose .ra buttons record clicks.
function makeRow(w, buttons) {
  const tr = makeEl('tr', w.ctx.document);
  const td = makeEl('td', w.ctx.document);
  tr.appendChild(td);
  const acts = makeEl('div', w.ctx.document);
  td.appendChild(acts);
  const spies = {};
  for (const b of buttons) {
    const btn = makeEl('button', w.ctx.document);
    btn.className = 'ra ' + (b.cls || 'view');
    if (b.title) btn.setAttribute('title', b.title);
    if (b.text) btn.textContent = b.text;
    if (b.disabled) btn.disabled = true;
    spies[b.key] = 0;
    btn.addEventListener('click', () => { spies[b.key]++; });
    acts.appendChild(btn);
  }
  return { tr, spies };
}

const tick = () => new Promise((r) => setImmediate(r));

test('menus.js + core.js pass node --check', () => {
  for (const f of ['js/menus.js', 'js/core.js']) {
    const result = spawnSync(process.execPath, ['--check', path.join(ROOT, f)], { encoding: 'utf8' });
    assert.strictEqual(result.status, 0, f + ' fails node --check:\n' + (result.stderr || result.stdout || ''));
  }
});

test('window.Menus exposes the full API', () => {
  const w = loadModules();
  const Menus = vm.runInContext('window.Menus', w.ctx);
  for (const fn of ['initMenus', 'enhanceSelect', 'refreshSelect', 'unenhanceSelect', 'showContextMenu', 'closeMenus', 'hasOpenPopup', 'closeTopPopup']) {
    assert.equal(typeof Menus[fn], 'function', 'Menus.' + fn + ' must be a function');
  }
});

test('initMenus auto-scan enhances static selects; button shows the selected label + ARIA', () => {
  const w = loadModules((w2) => {
    w2.body.appendChild(makeSelect(w2, 'ordFilter', [
      { value: '', text: 'الكل' },
      { value: 'pending', text: 'قيد الانتظار' },
      { value: 'delivered', text: 'تم التسليم' },
    ]));
  });
  const Menus = vm.runInContext('window.Menus', w.ctx);
  const sel = w.body.querySelectorAll('select')[0];
  assert.equal(sel.dataset.ms, '1', 'auto-scan marks the select');
  const wrap = sel.parentNode;
  assert.ok(wrap.classList.contains('ms-wrap'), 'select is wrapped');
  const btn = wrap.querySelector('.ms-btn');
  assert.ok(btn, 'themed button exists');
  assert.equal(btn.querySelector('.ms-lab').textContent, 'الكل');
  assert.equal(btn.getAttribute('role'), 'combobox');
  assert.equal(btn.getAttribute('aria-haspopup'), 'listbox');
  assert.equal(btn.getAttribute('aria-expanded'), 'false');
  assert.ok(btn.getAttribute('aria-controls'), 'aria-controls points at the list');
  assert.equal(sel.classList.contains('ms-native'), true, 'native select is hidden but in the DOM');
  assert.equal(Menus.enhanceSelect(sel), wrap, 'enhanceSelect is idempotent');
});

test('picking an option updates value and fires the original onchange exactly once', () => {
  const w = loadModules((w2) => {
    w2.body.appendChild(makeSelect(w2, 's1', [
      { value: 'a', text: 'أ' },
      { value: 'b', text: 'ب' },
      { value: 'c', text: 'ج' },
    ]));
  });
  const sel = w.body.querySelectorAll('select')[0];
  let inlineCalls = 0;
  let listenerCalls = 0;
  sel.onchange = () => { inlineCalls++; };
  sel.addEventListener('change', () => { listenerCalls++; });
  const btn = sel.parentNode.querySelector('.ms-btn');
  btn.click();
  assert.equal(btn.getAttribute('aria-expanded'), 'true', 'list opens on click');
  const list = w.body.querySelectorAll('.ms-list')[0];
  assert.ok(list, 'list element exists');
  const opts = list.querySelectorAll('.ms-opt');
  assert.equal(opts.length, 3, 'list built from the native options');
  opts[1].click();
  assert.equal(sel.value, 'b', 'native value updated');
  assert.equal(inlineCalls, 1, 'inline onchange fired once');
  assert.equal(listenerCalls, 1, 'change listener fired once');
  assert.equal(btn.getAttribute('aria-expanded'), 'false', 'list closes after pick');
  assert.equal(btn.querySelector('.ms-lab').textContent, 'ب', 'button label follows the pick');
  assert.equal(w.ctx.document.activeElement, btn, 'focus returns to the button');
});

test('programmatic .value writes sync the button (no change event needed)', () => {
  const w = loadModules((w2) => {
    w2.body.appendChild(makeSelect(w2, 's1', [
      { value: 'a', text: 'أ' },
      { value: 'b', text: 'ب' },
    ]));
  });
  const Menus = vm.runInContext('window.Menus', w.ctx);
  const sel = w.body.querySelectorAll('select')[0];
  const btn = sel.parentNode.querySelector('.ms-btn');
  sel.value = 'b';
  assert.equal(btn.querySelector('.ms-lab').textContent, 'ب', 'bare .value= syncs the label');
  // ... and so does a dispatched change after a write.
  sel.value = 'a';
  sel.dispatchEvent(new FakeEvent('change', { bubbles: true }));
  assert.equal(btn.querySelector('.ms-lab').textContent, 'أ');
  assert.equal(Menus.hasOpenPopup(), false);
});

test('innerHTML refill + refreshSelect re-syncs options and label', () => {
  const w = loadModules((w2) => {
    w2.body.appendChild(makeSelect(w2, 'monthlyYear', [
      { value: '2025', text: '2025' },
    ]));
  });
  const Menus = vm.runInContext('window.Menus', w.ctx);
  const sel = w.body.querySelectorAll('select')[0];
  const btn = sel.parentNode.querySelector('.ms-btn');
  sel.innerHTML = '<option value="2026" selected>2026</option><option value="2025">2025</option>';
  Menus.refreshSelect(sel);
  assert.equal(btn.querySelector('.ms-lab').textContent, '2026');
  btn.click();
  const list = w.body.querySelectorAll('.ms-list')[0];
  assert.equal(list.querySelectorAll('.ms-opt').length, 2, 'list rebuilt from refilled options');
});

test('outside click and Escape close without changing the value', () => {
  const w = loadModules((w2) => {
    w2.body.appendChild(makeSelect(w2, 's1', [
      { value: 'a', text: 'أ' },
      { value: 'b', text: 'ب' },
    ]));
  });
  const sel = w.body.querySelectorAll('select')[0];
  const btn = sel.parentNode.querySelector('.ms-btn');
  btn.click();
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
  const outside = makeEl('div', w.ctx.document);
  w.body.appendChild(outside);
  w.fireDoc('click', { target: outside });
  assert.equal(btn.getAttribute('aria-expanded'), 'false', 'outside click closes');
  assert.equal(sel.value, 'a', 'no change on outside click');
  btn.click();
  btn.dispatchEvent(keyEvent(w, 'Escape'));
  assert.equal(btn.getAttribute('aria-expanded'), 'false', 'Escape closes');
  assert.equal(sel.value, 'a', 'no change on Escape');
});

test('keyboard: arrows move the active option, Enter picks, aria-expanded + aria-activedescendant track state', () => {
  const w = loadModules((w2) => {
    w2.body.appendChild(makeSelect(w2, 's1', [
      { value: 'a', text: 'أ' },
      { value: 'b', text: 'ب' },
      { value: 'c', text: 'ج' },
    ]));
  });
  const sel = w.body.querySelectorAll('select')[0];
  const btn = sel.parentNode.querySelector('.ms-btn');
  btn.focus();
  btn.dispatchEvent(keyEvent(w, 'ArrowDown'));
  assert.equal(btn.getAttribute('aria-expanded'), 'true', 'ArrowDown opens');
  const firstActive = btn.getAttribute('aria-activedescendant');
  assert.ok(firstActive, 'aria-activedescendant set on open');
  btn.dispatchEvent(keyEvent(w, 'ArrowDown'));
  assert.notEqual(btn.getAttribute('aria-activedescendant'), firstActive, 'ArrowDown moves the active option');
  btn.dispatchEvent(keyEvent(w, 'Enter'));
  assert.equal(sel.value, 'b', 'Enter picks the active option');
  assert.equal(btn.getAttribute('aria-expanded'), 'false', 'list closes after Enter pick');
  assert.equal(btn.getAttribute('aria-activedescendant'), null, 'aria-activedescendant cleared on close');
});

test('disabled select cannot be opened', () => {
  const w = loadModules((w2) => {
    const s = makeSelect(w2, 's1', [{ value: 'a', text: 'أ' }]);
    s.disabled = true;
    w2.body.appendChild(s);
  });
  const sel = w.body.querySelectorAll('select')[0];
  const btn = sel.parentNode.querySelector('.ms-btn');
  assert.equal(btn.disabled, true, 'button mirrors disabled');
  btn.click();
  assert.equal(btn.getAttribute('aria-expanded'), 'false', 'disabled select does not open');
  const Menus = vm.runInContext('window.Menus', w.ctx);
  sel.disabled = false;
  Menus.refreshSelect(sel);
  assert.equal(btn.disabled, false, 'refreshSelect re-enables the button');
  btn.click();
  assert.equal(btn.getAttribute('aria-expanded'), 'true');
});

test('Escape closes the menu first and the modal underneath stays (core.js integration)', () => {
  const w = loadModules((w2) => {
    w2.body.appendChild(makeSelect(w2, 's1', [
      { value: 'a', text: 'أ' },
      { value: 'b', text: 'ب' },
    ]));
  });
  const sel = w.body.querySelectorAll('select')[0];
  const btn = sel.parentNode.querySelector('.ms-btn');
  const modal = makeEl('div', w.ctx.document);
  modal.classList.add('mo');
  w.modals.push(modal);
  w.body.appendChild(modal);
  btn.click();
  assert.equal(btn.getAttribute('aria-expanded'), 'true', 'menu open before Escape');
  w.fireDoc('keydown', { key: 'Escape' });
  assert.equal(btn.getAttribute('aria-expanded'), 'false', 'first Escape closes the menu');
  assert.equal(modal.classList.contains('hidden'), false, 'the modal underneath stays open');
  w.fireDoc('keydown', { key: 'Escape' });
  assert.equal(modal.classList.contains('hidden'), true, 'second Escape closes the modal');
});

test('unenhanceSelect restores the native select', () => {
  const w = loadModules((w2) => {
    w2.body.appendChild(makeSelect(w2, 's1', [
      { value: 'a', text: 'أ' },
      { value: 'b', text: 'ب' },
    ]));
  });
  const Menus = vm.runInContext('window.Menus', w.ctx);
  const sel = w.body.querySelectorAll('select')[0];
  const parentBefore = sel.parentNode.parentNode;
  Menus.unenhanceSelect(sel);
  assert.equal(sel.dataset.ms, undefined, 'data-ms removed');
  assert.equal(sel.classList.contains('ms-native'), false, 'hidden class removed');
  assert.equal(w.body.querySelectorAll('.ms-wrap').length, 0, 'wrapper removed');
  assert.equal(w.body.querySelectorAll('.ms-list').length, 0, 'list removed');
  assert.equal(sel.parentNode, w.body, 'select is back as a direct child of its container');
  assert.equal(parentBefore, w.body);
  sel.value = 'b';
  assert.equal(sel.value, 'b', 'native value still works after unenhance');
});

test('showContextMenu: items run their action and close; disabled items are greyed, not hidden', () => {
  const w = loadModules();
  const Menus = vm.runInContext('window.Menus', w.ctx);
  let ran = 0;
  const menu = Menus.showContextMenu(120, 80, [
    { label: 'قص', onClick: () => { ran++; } },
    { label: 'نسخ', disabled: true, onClick: () => { ran += 10; } },
    { sep: true },
    { label: 'لصق', onClick: () => { ran += 100; } },
  ]);
  assert.ok(menu, 'menu built');
  assert.equal(Menus.hasOpenPopup(), true);
  assert.equal(menu.style.left, '120px');
  assert.equal(menu.style.top, '80px');
  const items = menu.querySelectorAll('.ms-item');
  assert.equal(items.length, 3, 'separator is not an item');
  assert.equal(items[1].classList.contains('ms-dis'), true, 'disabled item greyed');
  assert.equal(items[1].getAttribute('aria-disabled'), 'true');
  items[1].click();
  assert.equal(ran, 0, 'disabled item does nothing');
  assert.equal(Menus.hasOpenPopup(), true, 'menu stays open after a disabled click');
  items[0].click();
  assert.equal(ran, 1, 'enabled item runs its action');
  assert.equal(Menus.hasOpenPopup(), false, 'menu closes after an action');
  assert.equal(Menus.closeTopPopup(), false, 'closeTopPopup reports nothing to close');
  Menus.showContextMenu(10, 10, [{ label: 'x', onClick() {} }]);
  assert.equal(Menus.closeTopPopup(), true, 'closeTopPopup reports a closed popup');
  assert.equal(Menus.hasOpenPopup(), false);
  Menus.showContextMenu(10, 10, [{ label: 'x', onClick() {} }]);
  Menus.closeMenus();
  assert.equal(Menus.hasOpenPopup(), false, 'closeMenus closes everything');
});

// ── Phase 3: context menu contents ──

function ctxMenuItems(w) {
  const menus = w.body.querySelectorAll('.ms-ctx');
  assert.equal(menus.length, 1, 'exactly one context menu open');
  return menus[0].querySelectorAll('.ms-item');
}

test('context menu on a text field: cut/copy/paste/select-all, with the right disabled states', async () => {
  const w = loadModules();
  const Menus = vm.runInContext('window.Menus', w.ctx);
  const input = makeInput(w, 'cfgCo', 'شركة النور');
  input.selectionStart = 2;
  input.selectionEnd = 5;
  w.body.appendChild(input);
  const ev = w.fireDoc('contextmenu', { target: input, clientX: 120, clientY: 80 });
  assert.equal(ev.defaultPrevented, true, 'native menu suppressed where a custom menu exists');
  assert.equal(Menus.hasOpenPopup(), true);
  const items = ctxMenuItems(w);
  assert.deepEqual(items.map((i) => i.textContent), ['قص', 'نسخ', 'لصق', 'تحديد الكل']);
  assert.equal(items.every((i) => !i.classList.contains('ms-dis')), true, 'all enabled with a selection');
  // Copy writes the selection and toasts.
  items[1].click();
  await tick();
  assert.deepEqual(w.clipboard.written, ['كة ']);
  assert.equal(w.els.toastTxt.textContent, 'تم النسخ');
});

test('context menu cut removes the selection and fires input; paste inserts at the cursor', async () => {
  const w = loadModules();
  const input = makeInput(w, 'cfgCo', 'شركة النور');
  input.selectionStart = 2;
  input.selectionEnd = 5;
  let inputEvents = 0;
  input.addEventListener('input', () => { inputEvents++; });
  w.body.appendChild(input);
  w.fireDoc('contextmenu', { target: input, clientX: 120, clientY: 80 });
  ctxMenuItems(w)[0].click(); // قص
  await tick();
  assert.equal(input.value, 'شرالنور', 'cut removes the selected slice');
  assert.equal(inputEvents, 1, 'cut fires one input event');
  assert.equal(w.els.toastTxt.textContent, 'تم القص');
  // Paste at the cursor.
  w.clipboard.readValue = 'XYZ';
  input.selectionStart = 2;
  input.selectionEnd = 2;
  w.fireDoc('contextmenu', { target: input, clientX: 120, clientY: 80 });
  ctxMenuItems(w)[2].click(); // لصق
  await tick();
  assert.equal(input.value, 'شرXYZالنور', 'paste inserts at the cursor');
  assert.equal(inputEvents, 2, 'paste fires one input event');
  assert.equal(w.els.toastTxt.textContent, 'تم اللصق');
});

test('context menu on an empty field: copy/cut/select-all greyed, paste enabled; readonly: copy only', async () => {
  const w = loadModules();
  const empty = makeInput(w, 'e1', '');
  w.body.appendChild(empty);
  w.fireDoc('contextmenu', { target: empty, clientX: 10, clientY: 10 });
  let items = ctxMenuItems(w);
  assert.equal(items[0].classList.contains('ms-dis'), true, 'cut greyed with no selection');
  assert.equal(items[1].classList.contains('ms-dis'), true, 'copy greyed with no selection');
  assert.equal(items[2].classList.contains('ms-dis'), false, 'paste always available');
  assert.equal(items[3].classList.contains('ms-dis'), true, 'select-all greyed when empty');
  items[1].click();
  assert.deepEqual(w.clipboard.written, [], 'greyed copy writes nothing');
  const Menus = vm.runInContext('window.Menus', w.ctx);
  Menus.closeMenus();

  const ro = makeInput(w, 'e2', 'ثابت', { readOnly: true });
  ro.selectionStart = 0;
  ro.selectionEnd = 2;
  w.body.appendChild(ro);
  w.fireDoc('contextmenu', { target: ro, clientX: 10, clientY: 10 });
  items = ctxMenuItems(w);
  assert.equal(items[0].classList.contains('ms-dis'), true, 'cut greyed on readonly');
  assert.equal(items[1].classList.contains('ms-dis'), false, 'copy available on readonly');
  assert.equal(items[2].classList.contains('ms-dis'), true, 'paste greyed on readonly');
  assert.equal(items[3].classList.contains('ms-dis'), false, 'select-all available on readonly');
});

test('context menu paste failure toasts the error instead of failing silently', async () => {
  const w = loadModules();
  const input = makeInput(w, 'e1', 'abc');
  w.body.appendChild(input);
  w.clipboard.readError = new Error('denied');
  w.fireDoc('contextmenu', { target: input, clientX: 10, clientY: 10 });
  ctxMenuItems(w)[2].click(); // لصق
  await tick();
  await tick();
  assert.equal(input.value, 'abc', 'failed paste changes nothing');
  assert.ok(w.els.toastTxt.textContent.includes('تعذر اللصق'), 'paste failure toasts, got: ' + w.els.toastTxt.textContent);
});

test('context menu on a table row mirrors the row .ra buttons (label from title, class fallback)', () => {
  const w = loadModules();
  const Menus = vm.runInContext('window.Menus', w.ctx);
  const { tr, spies } = makeRow(w, [
    { key: 'detail', cls: 'view', title: 'التفاصيل' },
    { key: 'print', cls: 'view', title: 'طباعة الفاتورة' },
    { key: 'edit', cls: 'edit' },
    { key: 'del', cls: 'del', title: 'حذف' },
  ]);
  w.body.appendChild(tr);
  const ev = w.fireDoc('contextmenu', { target: tr.children[0], clientX: 200, clientY: 100 });
  assert.equal(ev.defaultPrevented, true, 'native menu suppressed on a row with actions');
  const items = ctxMenuItems(w);
  assert.deepEqual(items.map((i) => i.textContent), ['التفاصيل', 'طباعة الفاتورة', 'تعديل', 'حذف']);
  items[2].click();
  assert.equal(spies.edit, 1, 'choosing a row action clicks the row button');
  assert.equal(Menus.hasOpenPopup(), false, 'menu closes after the action');
});

test('context menu: a row without .ra buttons and an empty area get no custom menu (native stays)', () => {
  const w = loadModules();
  const Menus = vm.runInContext('window.Menus', w.ctx);
  const bare = makeEl('tr', w.ctx.document);
  const td = makeEl('td', w.ctx.document);
  td.textContent = 'صف بلا أزرار';
  bare.appendChild(td);
  w.body.appendChild(bare);
  let ev = w.fireDoc('contextmenu', { target: td, clientX: 50, clientY: 50 });
  assert.equal(ev.defaultPrevented, false, 'no suppression on a row without actions');
  assert.equal(Menus.hasOpenPopup(), false, 'no custom menu on a row without actions');
  const empty = makeEl('div', w.ctx.document);
  w.body.appendChild(empty);
  ev = w.fireDoc('contextmenu', { target: empty, clientX: 50, clientY: 50 });
  assert.equal(ev.defaultPrevented, false, 'no suppression on an empty area');
  assert.equal(Menus.hasOpenPopup(), false, 'no custom menu on an empty area');
});

test('context menu: a disabled row button is greyed, not hidden, and does nothing', () => {
  const w = loadModules();
  const { tr, spies } = makeRow(w, [
    { key: 'detail', cls: 'view', title: 'التفاصيل', disabled: true },
    { key: 'print', cls: 'view', title: 'طباعة' },
  ]);
  w.body.appendChild(tr);
  w.fireDoc('contextmenu', { target: tr.children[0], clientX: 50, clientY: 50 });
  const items = ctxMenuItems(w);
  assert.equal(items.length, 2, 'disabled action still listed');
  assert.equal(items[0].classList.contains('ms-dis'), true, 'disabled row action greyed');
  items[0].click();
  assert.equal(spies.detail, 0, 'greyed action does nothing');
});

// ── P1 fix: scroll-close must ignore scrolls inside a popup ──
// The document scroll listener is capture:true, so it also sees
// scrolls from inside .ms-list / .ms-ctx — wheel-scrolling a long
// list, and the scrollIntoView() in msSetActive during keyboard
// navigation, both closed the list they belonged to.

test('scroll inside an open long list does not close it; scroll outside still does', () => {
  const w = loadModules((w2) => {
    const opts = [];
    for (let i = 0; i < 20; i++) opts.push({ value: 'o' + i, text: 'خيار ' + i });
    const s = makeSelect(w2, 'sLong', opts);
    s.selectedIndex = 19; // selected option below the fold
    w2.body.appendChild(s);
  });
  const Menus = vm.runInContext('window.Menus', w.ctx);
  const sel = w.body.querySelectorAll('select')[0];
  const btn = sel.parentNode.querySelector('.ms-btn');
  btn.click();
  assert.equal(btn.getAttribute('aria-expanded'), 'true', 'long list opens');
  const list = w.body.querySelectorAll('.ms-list')[0];
  assert.ok(list, 'list element exists');
  const opts = list.querySelectorAll('.ms-opt');
  assert.equal(opts.length, 20, 'long list built from all options');
  // (1) Opening with the selected option below the fold must not
  // self-close: msSetActive scrolls the list into view, firing scroll.
  w.fireDoc('scroll', { target: list });
  assert.equal(btn.getAttribute('aria-expanded'), 'true', 'open does not self-close when the list scrolls to the selected option');
  assert.equal(Menus.hasOpenPopup(), true);
  // (2) Wheel-scrolling the list itself must not close it.
  w.fireDoc('scroll', { target: opts[10] });
  assert.equal(btn.getAttribute('aria-expanded'), 'true', 'wheel-scrolling the option list keeps it open');
  // (3) Keyboard navigation past the visible window must not close it:
  // each ArrowDown calls scrollIntoView, which scrolls the list.
  btn.dispatchEvent(keyEvent(w, 'ArrowDown')); // wraps 19 -> 0
  w.fireDoc('scroll', { target: list });
  btn.dispatchEvent(keyEvent(w, 'ArrowDown')); // 0 -> 1
  w.fireDoc('scroll', { target: list });
  assert.equal(btn.getAttribute('aria-expanded'), 'true', 'arrow navigation keeps a long list open');
  assert.equal(btn.getAttribute('aria-activedescendant'), opts[1].id, 'navigation still moves the active option');
  // (4) The guard must not break the intended behaviour: a scroll
  // originating outside any popup still closes it.
  const outside = makeEl('div', w.ctx.document);
  w.body.appendChild(outside);
  w.fireDoc('scroll', { target: outside });
  assert.equal(btn.getAttribute('aria-expanded'), 'false', 'scroll outside the popup still closes it');
  assert.equal(Menus.hasOpenPopup(), false);
});

test('scroll inside an open context menu does not close it; scroll outside still does', () => {
  const w = loadModules();
  const Menus = vm.runInContext('window.Menus', w.ctx);
  const menu = Menus.showContextMenu(120, 80, [
    { label: 'قص', onClick() {} },
    { label: 'نسخ', onClick() {} },
  ]);
  assert.equal(Menus.hasOpenPopup(), true);
  w.fireDoc('scroll', { target: menu });
  assert.equal(Menus.hasOpenPopup(), true, 'scrolling inside the context menu keeps it open');
  const item = menu.querySelectorAll('.ms-item')[0];
  w.fireDoc('scroll', { target: item });
  assert.equal(Menus.hasOpenPopup(), true, 'scrolling from a menu item keeps it open');
  const outside = makeEl('div', w.ctx.document);
  w.body.appendChild(outside);
  w.fireDoc('scroll', { target: outside });
  assert.equal(Menus.hasOpenPopup(), false, 'scroll outside the context menu still closes it');
});
