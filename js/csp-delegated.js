// CSP migration for renderer JS (1.1.9 §7.0) — delegated dispatcher.
// One document-level listener per event type. Generated HTML carries
//   data-eh-<event>="<global fn name>"  +  data-a0..aN (string args)
// instead of inline on* attributes. No eval: the function is looked
// up on globalThis by name; args come from data attributes only.
//   data-tN="num"            -> Number(arg)
//   data-aN="__THIS__"       -> the element
//   data-aN="__THIS_VALUE__" -> el.value   __THIS_CHECKED__ -> el.checked
//   data-aN="__EVENT__"      -> the event
//   data-aN="__CALL__:name"  -> globalThis[name]() with no args
//   data-rm-parent="1"       -> el.parentElement.remove() before the call
//   data-also="fn" + data-also-a0.. -> a second call after the first
//   data-eh-click="__stopPropagation" -> event.stopPropagation()
//   data-eh-mouseenter="__tipOn" / mouseleave="__tipOff"
//     with data-tip="<id>" (+ data-r / data-scale) for SVG tooltips.
// Values that are purely numeric (data-eh-click="12") belong to the
// static index.html bindings in js/csp-handlers.js and are ignored
// here — those elements have their own direct listeners.
// mouseenter/mouseleave do not bubble, so they are emulated from
// mouseover/mouseout with a relatedTarget containment check.
// The walk from target upward emulates bubbling (innermost first)
// and honors stopPropagation via event.cancelBubble.
(function () {
  'use strict';

  function diag(msg) {
    try {
      if (typeof logActivity === 'function') logActivity('csp-dispatch:' + msg, '', { category: 'general' });
    } catch (e) { /* diagnostics never breaks dispatch */ }
    try { if (typeof console !== 'undefined' && console.warn) console.warn('[csp]', msg); } catch (e) {}
  }

  function resolveArg(el, raw, type, ev) {
    if (raw === '__THIS__') return el;
    if (raw === '__THIS_VALUE__') return el ? el.value : undefined;
    if (raw === '__THIS_CHECKED__') return !!(el && el.checked);
    if (raw === '__EVENT__') return ev;
    if (typeof raw === 'string' && raw.indexOf('__CALL__:') === 0) {
      var fn = globalThis[raw.slice(9)];
      if (typeof fn === 'function') { try { return fn(); } catch (e) { diag('call-arg failed: ' + raw.slice(9)); return undefined; } }
      return undefined;
    }
    if (type === 'num') { var n = Number(raw); return isNaN(n) ? raw : n; }
    return raw;
  }

  // Event is passed separately: resolveArg needs it for __EVENT__.
  // NOTE (1.1.9 N5): args are positional and DENSE — the loop stops
  // at the first missing data-aN, so sparse args (a0 + a2 with no a1)
  // are silently dropped. Every caller uses dense a0..aN; keep it so.
  function readArgsEv(el, prefix, ev) {
    var args = [];
    for (var i = 0; i < 8; i++) {
      var raw = el.getAttribute(prefix + '-a' + i);
      if (raw === null || raw === undefined) break;
      args.push(resolveArg(el, raw, el.getAttribute(prefix + '-t' + i), ev));
    }
    return args;
  }

  function callNamed(name, el, ev) {
    if (name === '__stopPropagation') { ev.stopPropagation(); return true; }
    if (name === '__tipOn' || name === '__tipOff') {
      var tipId = el.getAttribute('data-tip');
      var tip = tipId ? document.getElementById(tipId) : null;
      if (name === '__tipOn') {
        var r = el.getAttribute('data-r');
        if (r !== null && el.setAttribute) el.setAttribute('r', r);
        var sc = el.getAttribute('data-scale');
        if (sc !== null && el.style) el.style.transform = sc ? 'scale(' + sc + ')' : '';
        if (tip && tip.style) tip.style.opacity = 1;
      } else {
        var r2 = el.getAttribute('data-r');
        if (r2 !== null && el.setAttribute) el.setAttribute('r', r2);
        var sc2 = el.getAttribute('data-scale');
        if (sc2 !== null && el.style) el.style.transform = sc2 ? 'scale(' + sc2 + ')' : '';
        if (tip && tip.style) tip.style.opacity = 0;
      }
      return true;
    }
    var fn = globalThis[name];
    if (typeof fn !== 'function') { diag('no global function: ' + name); return false; }
    if (el.getAttribute('data-rm-parent') === '1') {
      try { if (el.parentElement) el.parentElement.remove(); } catch (e) {}
    }
    var args = readArgsEv(el, 'data', ev);
    try { fn.apply(null, args); } catch (e) { diag('handler threw: ' + name + ' — ' + (e && e.message)); }
    var also = el.getAttribute('data-also');
    if (also) {
      var fn2 = globalThis[also];
      if (typeof fn2 === 'function') {
        var args2 = readArgsEv(el, 'data-also', ev);
        try { fn2.apply(null, args2); } catch (e) { diag('also-handler threw: ' + also); }
      } else { diag('no global function: ' + also); }
    }
    return true;
  }

  // Walk from the target up, innermost handler first (bubbling
  // order). Numeric data-eh values are static csp-handlers.js
  // bindings — skip them, their direct listener already ran.
  function dispatch(evName, ev) {
    var el = ev.target;
    while (el && el !== document) {
      if (el.getAttribute) {
        var name = el.getAttribute('data-eh-' + evName);
        if (name && !/^\d+$/.test(name)) {
          callNamed(name, el, ev);
          if (ev.cancelBubble) return;
        }
      }
      el = el.parentElement || el.parentNode;
    }
  }

  // mouseenter/mouseleave via mouseover/mouseout: fire only when the
  // pointer actually enters/leaves the element (relatedTarget outside).
  function dispatchHover(evName, ev) {
    var el = ev.target;
    while (el && el !== document) {
      if (el.getAttribute) {
        var name = el.getAttribute('data-eh-' + evName);
        if (name && !/^\d+$/.test(name)) {
          var rel = ev.relatedTarget;
          if (!rel || !(el.contains ? el.contains(rel) : false)) {
            callNamed(name, el, ev);
            if (ev.cancelBubble) return;
          }
        }
      }
      el = el.parentElement || el.parentNode;
    }
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', function (ev) { dispatch('click', ev); });
    document.addEventListener('change', function (ev) { dispatch('change', ev); });
    document.addEventListener('input', function (ev) { dispatch('input', ev); });
    document.addEventListener('keydown', function (ev) { dispatch('keydown', ev); });
    document.addEventListener('mouseover', function (ev) { dispatchHover('mouseenter', ev); });
    document.addEventListener('mouseout', function (ev) { dispatchHover('mouseleave', ev); });
  }
})();
