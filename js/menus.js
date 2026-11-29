// Store Manager 1.1.7 — themed dropdowns + context menus.
// One shared component: a themed replacement for native <select>
// popups and for the Chromium right-click menu, reading the same
// theme tokens the app already uses ([data-theme] in index.html).
//
// The native <select> stays in the DOM as the hidden focusable
// source of truth; the themed UI syncs value both ways with it, so
// onchange handlers, options[selectedIndex].dataset reads and
// programmatic reads/writes keep working unchanged. If enhancing a
// select fails, it is left native and the failure is logged with
// the 'menu-migration:' prefix (category 'general' — there is no
// UI/component category in LOG_CATEGORIES).
//
// Depends on (loaded before this file): js/diagnostics.js (toast,
// logActivity) and js/core.js (escHtml is NOT needed here — labels
// are set via textContent, never innerHTML).
globalThis.App = globalThis.App || {};

var _msSeq = 0;          // unique ids for lists/options (aria-controls)
var _msStack = [];       // open popups, top = last (select list or ctx menu)
var _msInitDone = false;
var _msBodyObserver = null;

// ── logging ──
function msLogException(sel, reason){
  try{
    if(typeof logActivity==='function'){
      logActivity('menu-migration: '+(sel?(sel.id||'(select)'):'init')+' — '+reason, '', {category:'general'});
    }
  }catch(e){}
}

// ── popup stack ──
function hasOpenPopup(){ return _msStack.length>0; }
function closeTopPopup(){
  var top=_msStack[_msStack.length-1];
  if(!top) return false;
  top.close();
  return true;
}
function closeMenus(){
  while(_msStack.length){ _msStack[_msStack.length-1].close(); }
}

// Position a fixed popup: below the anchor button (flipped above
// when there is no room), or at x/y for context menus; clamped
// inside the viewport.
function msPlace(el, btn, x, y){
  var vw=(typeof window!=='undefined'&&window.innerWidth)||800;
  var vh=(typeof window!=='undefined'&&window.innerHeight)||600;
  var w=el.offsetWidth||200, h=el.offsetHeight||200;
  var left, top;
  if(btn&&btn.getBoundingClientRect){
    var r=btn.getBoundingClientRect();
    left=r.left; top=r.bottom+4;
    if(top+h>vh-8) top=Math.max(8, r.top-h-4);
  }else{
    left=(x==null?0:x); top=(y==null?0:y);
    if(top+h>vh-8) top=Math.max(8, vh-h-8);
  }
  if(left+w>vw-8) left=Math.max(8, vw-w-8);
  if(left<8) left=8;
  if(top<8) top=8;
  el.style.left=left+'px';
  el.style.top=top+'px';
}

// Fire one real change event on the native select, so inline
// onchange handlers and addEventListener('change') handlers run
// exactly once — the same as a native pick.
function msFireChange(sel){
  if(typeof Event==='function'){
    try{ sel.dispatchEvent(new Event('change',{bubbles:true})); return; }catch(e){}
  }
  if(typeof sel.onchange==='function'){
    try{ sel.onchange.call(sel,{target:sel,type:'change'}); }catch(e){}
  }
}

// ── themed <select> ──
var _msLayoutProps=['width','minWidth','maxWidth','flex','flexGrow','flexShrink','flexBasis','alignSelf','margin','marginTop','marginBottom','marginLeft','marginRight'];

function msOptLabel(opt){
  if(!opt) return '';
  if(opt.text!=null) return String(opt.text);
  return String(opt.textContent||'');
}

function msBuildOpts(rec){
  var list=rec.list;
  while(list.firstChild) list.removeChild(list.firstChild);
  rec.opts=[];
  var sel=rec.sel;
  for(var i=0;i<(sel.options?sel.options.length:0);i++){
    (function(opt, idx){
      var el=document.createElement('div');
      el.className='ms-opt'+(opt.disabled?' ms-dis':'');
      el.id='ms-opt-'+rec.seq+'-'+idx;
      el.setAttribute('role','option');
      el.setAttribute('aria-selected', idx===sel.selectedIndex?'true':'false');
      el.textContent=msOptLabel(opt);
      el.addEventListener('mousedown', function(e){ e.preventDefault(); });
      el.addEventListener('mouseenter', function(){ msSetActive(rec, idx); });
      el.addEventListener('click', function(){ msPick(rec, idx); });
      list.appendChild(el);
      rec.opts.push(el);
    })(sel.options[i], i);
  }
}

function msSync(rec){
  var sel=rec.sel;
  var opt=(sel.selectedIndex>=0&&sel.options)?sel.options[sel.selectedIndex]:null;
  rec.lab.textContent=opt?msOptLabel(opt):'—';
  var dis=!!sel.disabled;
  rec.btn.disabled=dis;
  if(dis) rec.btn.setAttribute('aria-disabled','true');
  else rec.btn.removeAttribute('aria-disabled');
}

function msSetActive(rec, i){
  var n=rec.opts.length;
  if(!n) return;
  if(i<0) i=n-1;
  if(i>=n) i=0;
  rec.active=i;
  for(var j=0;j<n;j++){
    rec.opts[j].classList.toggle('ms-act', j===i);
  }
  var actEl=rec.opts[i];
  if(actEl){
    rec.btn.setAttribute('aria-activedescendant', actEl.id);
    try{ if(actEl.scrollIntoView) actEl.scrollIntoView({block:'nearest'}); }catch(e){}
  }
}

function msOpenList(rec){
  if(rec.sel.disabled) return;
  closeMenus();
  msBuildOpts(rec);
  rec.list.style.display='block';
  rec.btn.setAttribute('aria-expanded','true');
  rec.active=rec.sel.selectedIndex>=0?rec.sel.selectedIndex:0;
  msSetActive(rec, rec.active);
  msPlace(rec.list, rec.btn, null, null);
  var pop={kind:'select', close:function(){ msCloseList(rec); }};
  rec.popup=pop;
  _msStack.push(pop);
}

function msCloseList(rec){
  if(!rec.popup) return;
  rec.list.style.display='none';
  rec.btn.setAttribute('aria-expanded','false');
  rec.btn.removeAttribute('aria-activedescendant');
  var i=_msStack.indexOf(rec.popup);
  if(i!==-1) _msStack.splice(i,1);
  rec.popup=null;
}

function msPick(rec, i){
  var sel=rec.sel;
  var opt=sel.options?sel.options[i]:null;
  if(!opt||opt.disabled) return;
  sel.value=opt.value; // via the wrapped setter below → msSync()
  msCloseList(rec);
  msFireChange(sel);
  try{ rec.btn.focus(); }catch(e){}
}

// Intercept programmatic writes to .value so the themed button
// syncs even when no change event is dispatched (a bare `.value =`
// assignment never fires 'change' in browsers). Reads/writes keep
// the native semantics — the setter delegates to the real one.
function msWrapValue(sel, sync){
  try{
    var proto=(typeof HTMLSelectElement!=='undefined')?HTMLSelectElement.prototype:null;
    var desc=proto?Object.getOwnPropertyDescriptor(proto,'value'):null;
    if(desc&&desc.set){
      Object.defineProperty(sel,'value',{configurable:true,enumerable:true,
        get:function(){ return desc.get.call(sel); },
        set:function(v){ desc.set.call(sel,v); sync(); }});
      return {restore:function(){ try{ delete sel.value; }catch(e){} }};
    }
    var own=Object.getOwnPropertyDescriptor(sel,'value');
    if(own&&(own.set||own.writable)){
      var og=own.get, os=own.set, cur=own.value;
      Object.defineProperty(sel,'value',{configurable:true,enumerable:true,
        get:function(){ return og?og.call(sel):cur; },
        set:function(v){ if(os) os.call(sel,v); else cur=v; sync(); }});
      return {restore:function(){ try{ Object.defineProperty(sel,'value',own); }catch(e){} }};
    }
  }catch(e){}
  return null;
}

function enhanceSelect(sel){
  if(!sel||sel.tagName!=='SELECT') return null;
  if(sel.dataset&&sel.dataset.ms) return sel._ms?sel._ms.wrap:null;
  var parent=sel.parentNode, next=sel.nextSibling;
  var rec={sel:sel, seq:++_msSeq, opts:[], active:-1, popup:null};
  try{
    var wrap=document.createElement('div');
    wrap.className='ms-wrap';
    // The themed button takes the select's place: layout-affecting
    // inline styles move to the wrapper (the global rule already
    // makes selects width:100%, so the default is 100%).
    _msLayoutProps.forEach(function(p){
      if(sel.style&&sel.style[p]){ wrap.style[p]=sel.style[p]; sel.style[p]=''; }
    });
    if(!wrap.style.width&&!wrap.style.flex) wrap.style.width='100%';
    var origStyleAttr=(sel.getAttribute?sel.getAttribute('style'):null);
    rec.origStyleAttr=origStyleAttr;

    var btn=document.createElement('button');
    btn.type='button';
    btn.className='ms-btn';
    btn.setAttribute('role','combobox');
    btn.setAttribute('aria-haspopup','listbox');
    btn.setAttribute('aria-expanded','false');
    // Visual inline props (e.g. the 11px table selects) move to the
    // button so it keeps the select's size.
    if(sel.style&&sel.style.fontSize) btn.style.fontSize=sel.style.fontSize;
    if(sel.style&&sel.style.padding) btn.style.padding=sel.style.padding;
    var lab=document.createElement('span');
    lab.className='ms-lab';
    var chv=document.createElement('span');
    chv.className='ms-chv';
    chv.setAttribute('aria-hidden','true');
    btn.appendChild(lab);
    btn.appendChild(chv);

    var list=document.createElement('div');
    list.className='ms-list';
    list.id='ms-list-'+rec.seq;
    list.setAttribute('role','listbox');
    list.style.display='none';
    document.body.appendChild(list);
    btn.setAttribute('aria-controls', list.id);

    rec.wrap=wrap; rec.btn=btn; rec.list=list; rec.lab=lab;
    sel._ms=rec;

    if(parent) parent.insertBefore(wrap, sel);
    wrap.appendChild(sel);
    sel.classList.add('ms-native');
    if(sel.dataset) sel.dataset.ms='1';
    wrap.appendChild(btn);

    btn.addEventListener('click', function(){
      if(rec.popup) msCloseList(rec);
      else msOpenList(rec);
    });
    btn.addEventListener('keydown', function(e){
      var k=e.key;
      if(k==='ArrowDown'||k==='ArrowUp'){
        e.preventDefault();
        if(!rec.popup) msOpenList(rec);
        else msSetActive(rec, rec.active+(k==='ArrowDown'?1:-1));
      }else if(k==='Enter'||k===' '||k==='Spacebar'){
        e.preventDefault();
        if(rec.popup){ if(rec.active>=0) msPick(rec, rec.active); }
        else msOpenList(rec);
      }else if(k==='Escape'){
        if(rec.popup){ e.preventDefault(); e.stopPropagation(); msCloseList(rec); }
      }
    });
    // The native select stays in the tab order; when it receives
    // focus the visible button takes it, so there is one tab stop
    // and the button (with the combobox ARIA) handles the keys.
    sel.addEventListener('focus', function(){ try{ btn.focus(); }catch(e){} });
    sel.addEventListener('change', function(){ msSync(rec); if(rec.popup) msBuildOpts(rec); });
    rec.valueGuard=msWrapValue(sel, function(){ msSync(rec); });
    msSync(rec);

    // Safety net: option refills (innerHTML) and disabled flips
    // re-sync the themed UI even when the call site forgets
    // refreshSelect().
    if(typeof MutationObserver!=='undefined'){
      try{
        rec.observer=new MutationObserver(function(){ refreshSelect(sel); });
        rec.observer.observe(sel,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
      }catch(e){}
    }
    return wrap;
  }catch(e){
    // Never break the app: roll back to the native select.
    try{
      if(rec.list&&rec.list.parentNode) rec.list.parentNode.removeChild(rec.list);
      if(parent) parent.insertBefore(sel, next);
      if(wrap&&wrap.parentNode) wrap.parentNode.removeChild(wrap);
      if(sel.classList) sel.classList.remove('ms-native');
      if(sel.dataset) delete sel.dataset.ms;
      delete sel._ms;
    }catch(e2){}
    msLogException(sel, 'enhance failed: '+(e&&e.message));
    return null;
  }
}

function refreshSelect(sel){
  if(!sel||!sel._ms) return;
  var rec=sel._ms;
  msSync(rec);
  if(rec.popup) msBuildOpts(rec);
}

function unenhanceSelect(sel){
  if(!sel||!sel._ms) return;
  var rec=sel._ms;
  try{
    if(rec.popup) msCloseList(rec);
    if(rec.observer) rec.observer.disconnect();
    if(rec.valueGuard) rec.valueGuard.restore();
    var wrap=rec.wrap;
    var parent=wrap?wrap.parentNode:null;
    if(parent) parent.insertBefore(sel, wrap);
    if(wrap&&wrap.parentNode) wrap.parentNode.removeChild(wrap);
    if(rec.list&&rec.list.parentNode) rec.list.parentNode.removeChild(rec.list);
    if(sel.classList) sel.classList.remove('ms-native');
    if(sel.dataset) delete sel.dataset.ms;
    if(rec.origStyleAttr!=null&&sel.setAttribute) sel.setAttribute('style', rec.origStyleAttr);
    delete sel._ms;
  }catch(e){
    msLogException(sel, 'unenhance failed: '+(e&&e.message));
  }
}

// ── generic context menu (content builders land in Phase 3) ──
function showContextMenu(x, y, items){
  closeMenus();
  if(!items||!items.length) return null;
  var menu=document.createElement('div');
  menu.className='ms-ctx';
  menu.setAttribute('role','menu');
  items.forEach(function(it){
    if(it.sep){
      var s=document.createElement('div');
      s.className='ms-sep';
      menu.appendChild(s);
      return;
    }
    var el=document.createElement('div');
    el.className='ms-item'+(it.disabled?' ms-dis':'');
    el.setAttribute('role','menuitem');
    if(it.disabled) el.setAttribute('aria-disabled','true');
    if(it.icon){
      var ic=document.createElement('span');
      ic.className='ms-ic';
      ic.textContent=it.icon;
      el.appendChild(ic);
    }
    var tx=document.createElement('span');
    tx.textContent=it.label;
    el.appendChild(tx);
    if(!it.disabled){
      el.addEventListener('click', function(){
        closeMenus();
        if(it.onClick) it.onClick();
      });
    }
    menu.appendChild(el);
  });
  document.body.appendChild(menu);
  msPlace(menu, null, x, y);
  var pop={kind:'ctx', close:function(){
    if(menu.parentNode) menu.parentNode.removeChild(menu);
    var i=_msStack.indexOf(pop);
    if(i!==-1) _msStack.splice(i,1);
  }};
  _msStack.push(pop);
  return menu;
}

// ── context menu (Phase 3) ──
// One global contextmenu handler. Custom menu only where one is
// defined; elsewhere the event is left alone and the native
// Chromium menu stays.
var _msTextInputTypes={checkbox:1,radio:1,button:1,submit:1,file:1,date:1,color:1,range:1,hidden:1};

function msIsTextField(el){
  if(!el||!el.tagName) return false;
  if(el.tagName==='TEXTAREA') return true;
  if(el.tagName!=='INPUT') return false;
  var t=(el.type||'text').toLowerCase();
  return !_msTextInputTypes[t];
}

function msFieldSelection(el){
  var s=0, e=0;
  try{ s=el.selectionStart||0; e=el.selectionEnd||0; }catch(err){ s=0; e=0; }
  return {start:s, end:e, text:(el.value||'').slice(s,e), len:(el.value||'').length};
}

function msFieldInputEvent(el){
  if(typeof Event==='function'){
    try{ el.dispatchEvent(new Event('input',{bubbles:true})); return; }catch(e){}
  }
  if(typeof el.oninput==='function'){
    try{ el.oninput.call(el,{target:el,type:'input'}); }catch(e){}
  }
}

function msFieldCopy(el){
  var sel=msFieldSelection(el);
  if(sel.end<=sel.start) return;
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(sel.text).then(
      function(){ toast('تم النسخ'); },
      function(){ toast('تعذر النسخ','err'); });
  }else{ toast('النسخ غير متاح','err'); }
}

function msFieldCut(el){
  var sel=msFieldSelection(el);
  if(sel.end<=sel.start) return;
  var apply=function(){
    try{ el.setRangeText('', sel.start, sel.end, 'end'); }
    catch(e){
      var v=el.value||'';
      el.value=v.slice(0,sel.start)+v.slice(sel.end);
      try{ el.setSelectionRange(sel.start, sel.start); }catch(e2){}
    }
    msFieldInputEvent(el);
    toast('تم القص');
  };
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(sel.text).then(apply,
      function(){ toast('تعذر القص','err'); });
  }else{ toast('القص غير متاح','err'); }
}

function msFieldPaste(el){
  if(navigator.clipboard&&navigator.clipboard.readText){
    navigator.clipboard.readText().then(function(text){
      try{
        var s=el.selectionStart||0, e=el.selectionEnd||0;
        el.setRangeText(text, s, e, 'end');
      }catch(err){
        var v=el.value||'', s2=el.selectionStart||0, e2=el.selectionEnd||0;
        el.value=v.slice(0,s2)+text+v.slice(e2);
        try{ el.setSelectionRange(s2+text.length, s2+text.length); }catch(e2){}
      }
      msFieldInputEvent(el);
      toast('تم اللصق');
    },function(){ toast('تعذر اللصق — تحقق من الإذن','err'); });
  }else{ toast('اللصق غير متاح','err'); }
}

function msFieldSelectAll(el){
  try{
    if(el.select) el.select();
    else if(el.setSelectionRange) el.setSelectionRange(0,(el.value||'').length);
  }catch(e){}
  try{ el.focus(); }catch(e2){}
}

function msTextMenuItems(el){
  var ro=!!(el.readOnly||el.disabled);
  var sel=msFieldSelection(el);
  var hasSel=sel.end>sel.start;
  return [
    {label:'قص', disabled:ro||!hasSel, onClick:function(){ msFieldCut(el); }},
    {label:'نسخ', disabled:!hasSel, onClick:function(){ msFieldCopy(el); }},
    {label:'لصق', disabled:ro, onClick:function(){ msFieldPaste(el); }},
    {label:'تحديد الكل', disabled:sel.len===0, onClick:function(){ msFieldSelectAll(el); }}
  ];
}

// A row action's label: visible text, else the title tooltip, else
// the button kind (edit → تعديل، del → حذف، view → عرض).
function msRowActionLabel(b){
  var t=(b.textContent||'').trim();
  if(t) return t;
  var title=b.getAttribute?b.getAttribute('title'):null;
  if(title) return title;
  var aria=b.getAttribute?b.getAttribute('aria-label'):null;
  if(aria) return aria;
  var cls=b.className||'';
  if(cls.indexOf('edit')!==-1) return 'تعديل';
  if(cls.indexOf('del')!==-1) return 'حذف';
  if(cls.indexOf('view')!==-1) return 'عرض';
  return 'إجراء';
}

function msContextMenu(e){
  if(!e||!e.target) return;
  var t=e.target;
  // 1. Text field → cut / copy / paste / select-all.
  var field=(t.closest?t.closest('input,textarea'):null);
  if(field&&msIsTextField(field)){
    e.preventDefault();
    showContextMenu(e.clientX, e.clientY, msTextMenuItems(field));
    return;
  }
  // 2. Table row with .ra buttons → the row's own actions.
  var tr=(t.closest?t.closest('tr'):null);
  if(tr){
    var btns=tr.querySelectorAll?tr.querySelectorAll('.ra'):[];
    var items=[];
    for(var i=0;i<btns.length;i++){
      (function(b){
        items.push({label:msRowActionLabel(b), disabled:!!b.disabled,
          onClick:function(){ try{ b.click(); }catch(err){} }});
      })(btns[i]);
    }
    if(items.length){
      e.preventDefault();
      showContextMenu(e.clientX, e.clientY, items);
      return;
    }
  }
  // 3. Anywhere else: no custom menu, native menu stays.
}

// ── global handlers ──
function msDocClick(e){
  if(!_msStack.length) return;
  var t=e.target;
  if(t&&t.closest&&(t.closest('.ms-list')||t.closest('.ms-ctx')||t.closest('.ms-btn'))) return;
  closeMenus();
}

function msDocKeydown(e){
  if(e.key==='Escape'&&_msStack.length) closeTopPopup();
}

// Safety net: enhance any <select> added later (re-renders, rows
// injected by JS) that no call site enhanced explicitly.
function msWatchBody(){
  if(typeof MutationObserver==='undefined'||_msBodyObserver||!document.body) return;
  try{
    _msBodyObserver=new MutationObserver(function(muts){
      muts.forEach(function(m){
        for(var i=0;i<m.addedNodes.length;i++){
          var n=m.addedNodes[i];
          if(!n||n.nodeType!==1) continue;
          if(n.tagName==='SELECT') enhanceSelect(n);
          if(n.querySelectorAll){
            var sels=n.querySelectorAll('select');
            for(var j=0;j<sels.length;j++) enhanceSelect(sels[j]);
          }
        }
      });
    });
    _msBodyObserver.observe(document.body,{childList:true,subtree:true});
  }catch(e){
    _msBodyObserver=null;
  }
}

function initMenus(){
  if(_msInitDone) return;
  _msInitDone=true;
  try{
    if(document.querySelectorAll){
      var sels=document.querySelectorAll('select');
      for(var i=0;i<sels.length;i++){
        try{ enhanceSelect(sels[i]); }
        catch(e){ msLogException(sels[i], 'enhance failed: '+(e&&e.message)); }
      }
    }
    document.addEventListener('click', msDocClick);
    document.addEventListener('keydown', msDocKeydown);
    document.addEventListener('contextmenu', msContextMenu);
    // A fixed popup belongs to its anchor: any scroll detaches it,
    // so close instead of leaving it floating — except a scroll
    // that starts inside a popup itself (wheel-scrolling a long
    // .ms-list, or the scrollIntoView() in msSetActive during
    // keyboard navigation / on open): that scroll belongs to the
    // popup and must not close it.
    document.addEventListener('scroll', function(e){
      if(e&&e.target&&e.target.closest&&(e.target.closest('.ms-list')||e.target.closest('.ms-ctx'))) return;
      if(_msStack.length) closeMenus();
    }, true);
    msWatchBody();
  }catch(e){
    msLogException(null, 'initMenus failed: '+(e&&e.message));
  }
}

window.Menus={
  initMenus:initMenus,
  enhanceSelect:enhanceSelect,
  refreshSelect:refreshSelect,
  unenhanceSelect:unenhanceSelect,
  showContextMenu:showContextMenu,
  closeMenus:closeMenus,
  hasOpenPopup:hasOpenPopup,
  closeTopPopup:closeTopPopup
};

// menus.js loads at the end of <body>: the DOM is parsed already.
if(typeof document!=='undefined'&&document.readyState==='loading'){
  document.addEventListener('DOMContentLoaded', initMenus);
}else{
  initMenus();
}
