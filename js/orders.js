// Store Manager 1.1.6 — orders (Step 0 split from index.html; no behavior change).
// Orders: local orders + store orders + incomplete drafts + feedback + order printing.
globalThis.App = globalThis.App || {};

// ════════════════════════════════════════
// DELIVERY STATUS HELPERS
// ════════════════════════════════════════
function getOrderStatus(o){
  if(o.status==='delivered') return 'delivered';
  if(o.status==='delayed') return 'delayed';
  if(o.dueDate && td()>o.dueDate && !o.receivedDate) return 'late';
  return o.status||'pending';
}
function statusPill(o){const s=getOrderStatus(o);return`<span class="ds ${statusClass[s]||'ds-pend'}"><span class="ds-dot"></span>${statusLabel()[s]||s}</span>`;}

function updatePendBadge(){
  const late=orders.filter(o=>getOrderStatus(o)==='late').length;
  const b=$('pendBadge');if(!b)return;
  if(late>0){b.style.display='inline-block';b.textContent=late;}else{b.style.display='none';}
}

// ════════════════════════════════════════
// ORDERS / DELIVERY TRACKING
// ════════════════════════════════════════
function rOrders(){
  const filt=$('ordFilter')?.value||'';
  const fr=$('oFr')?.value,to=$('oTo')?.value;
  let l=[...orders].sort((a,b)=>new Date(a.dueDate)-new Date(b.dueDate));
  if(filt) l=l.filter(o=>getOrderStatus(o)===filt);
  if(fr) l=l.filter(o=>!o.dueDate||o.dueDate>=fr);
  if(to) l=l.filter(o=>!o.dueDate||o.dueDate<=to);

  // report strip
  const total=orders.length,del=orders.filter(o=>o.status==='delivered').length,late=orders.filter(o=>getOrderStatus(o)==='late').length,pend=orders.filter(o=>o.status==='pending').length;
  const rate=total?Math.round((del/total)*100):0;
  $('ordReport').innerHTML=`<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:4px">
    <div class="sc cg" style="padding:14px 16px;cursor:default"><div class="sc-iw" style="width:36px;height:36px;font-size:18px;margin-bottom:8px">${icOrDot('check')}</div><div class="sc-v" style="font-size:18px">${del}</div><div class="sc-l">${t('orders_del')}</div><div class="sc-bar"></div></div>
    <div class="sc cr" style="padding:14px 16px;cursor:default"><div class="sc-iw" style="width:36px;height:36px;font-size:18px;margin-bottom:8px">${icOrDot('alert')}</div><div class="sc-v mr" style="font-size:18px">${late}</div><div class="sc-l">${t('orders_late')}</div><div class="sc-bar"></div></div>
    <div class="sc co" style="padding:14px 16px;cursor:default"><div class="sc-iw" style="width:36px;height:36px;font-size:18px;margin-bottom:8px">${icOrDot('clock')}</div><div class="sc-v" style="font-size:18px">${pend}</div><div class="sc-l">${t('orders_pend')}</div><div class="sc-bar"></div></div>
    <div class="sc cb" style="padding:14px 16px;cursor:default"><div class="sc-iw" style="width:36px;height:36px;font-size:18px;margin-bottom:8px">${icOrDot('chart')}</div><div class="sc-v mb" style="font-size:18px">${rate}%</div><div class="sc-l">${t('orders_rate')}</div><div class="sc-bar"></div></div>
  </div>`;

  $('ordList').innerHTML=l.length?l.map(o=>{
    const c=customers.find(x=>x.id===o.customerId);
    const st=getOrderStatus(o);
    const linkedSale=o.saleId?sales.find(s=>s.id===o.saleId):null;
    return`<tr>
      <td><span class="ci">#${o.id?.slice(-6)}</span>${linkedSale?`<br><span class="bx bx-g" style="font-size:9px;margin-top:3px">${icOrDot('receipt')} #${linkedSale.id.slice(-6)}</span>`:''}</td>
      <td style="font-weight:700">${c?.name||o.customerName||'-'}</td>
      <td>${o.shipDate?fdt(o.shipDate):'-'}</td>
      <td style="font-weight:600;color:${st==='late'?'var(--red)':st==='delivered'?'var(--grn)':'var(--t1)'}">${fdt(o.dueDate)}</td>
      <td class="${o.receivedDate?'mg':''}mn-t">${o.receivedDate?fdt(o.receivedDate):'—'}</td>
      <td>${statusPill(o)}</td>
      <td class="mn-t mo2">${curr(o.value)}</td>
      <td style="color:var(--t2);font-size:12px">${o.notes||'-'}</td>
      <td><div class="row-acts">
        <button class="ra edit" data-eh-click="editOrder" data-a0="${o.id}" title="تعديل">${icOrDot('edit')}</button>
        <button class="ra del" data-eh-click="delOrder" data-a0="${o.id}" title="حذف">${icOrDot('trash')}</button>
        ${st!=='delivered'?`<button class="ra view" data-eh-click="markDelivered" data-a0="${o.id}" title="تأكيد الاستلام" style="font-size:12px">${icOrDot('check')}</button>`:''}
      </div></td>
    </tr>`;
  }).join(''):'<tr><td colspan="9">'+es(icOrDot('truck'),t('no_orders'))+'</td></tr>';

  // undelivered report
  const undel=orders.filter(o=>getOrderStatus(o)!=='delivered');
  $('undelList').innerHTML=undel.length?undel.map(o=>{
    const c=customers.find(x=>x.id===o.customerId);
    return`<tr>
      <td><span class="ci">#${o.id?.slice(-6)}</span></td>
      <td style="font-weight:700">${c?.name||o.customerName||'-'}</td>
      <td style="color:${getOrderStatus(o)==='late'?'var(--red)':'var(--t1)'}">${fdt(o.dueDate)}</td>
      <td style="color:var(--t2)">${o.reason||'-'}</td>
      <td>${o.delayedTo?fdt(o.delayedTo):'—'}</td>
      <td>${statusPill(o)}</td>
      <td class="mn-t mo2">${curr(o.value)}</td>
    </tr>`;
  }).join(''):`<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--t3)">${t('no_orders_pending')}</td></tr>`;
}

let orderMode='store'; // 'store' = new store order via createManualOrder; 'local' = edit a local order
function openOrderM(){
  if(!window.StoreFB||!window.StoreFB.state.connected){
    toast('سجّل دخول المتجر الأول من شاشة الدخول عشان تعمل طلب','err');
    return;
  }
  orderMode='store';
  $('ordId').value='';$('ordSaleId').value='';
  $('ordShip').value='';$('ordDue').value='';$('ordRecv').value='';
  $('ordNt').value='';$('ordReason').value='';$('ordDelayTo').value='';
  $('ordVal').value='';$('ordStat').value='pending';toggleDelayFields();
  $('ordCust').innerHTML='<option value="">-- اختر عميل --</option>'+customers.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');
  $('ordSaleLink').innerHTML='<option value="">-- بدون ربط --</option>';
  // store mode: items + shipping + address; the local-only
  // fields (manual value, local status, delay reason) stay hidden.
  $('ordAddrRow').style.display='';
  $('ordItemsRow').style.display='';
  $('ordShipCoRow').style.display='';
  $('ordValRow').style.display='none';
  $('ordStatRow').style.display='none';
  $('reasonRow').style.display='none';
  $('delayRow').style.display='none';
  $('ordAddr').value='';
  $('ordItems').innerHTML='';
  fillShipCoSelect();
  addOrderItemRow();
  $('ordCur').textContent=cfg.currency||'ج.م';
  $('mOrderT').textContent='طلب متجر جديد';$('mOrder').classList.remove('hidden');
}
function fillOrderAddress(){
  const cid=$('ordCust').value;
  const c=customers.find(function(x){return x.id===cid;});
  if(c&&c.address) $('ordAddr').value=c.address||'';
}
function fillShipCoSelect(){
  const sel=$('ordShipCo'); if(!sel) return;
  const cur=sel.value;
  sel.innerHTML='<option value="">-- بدون شركة --</option>'+storeShipping.map(function(s){
    return `<option value="${s.id}">${s.name||s.id}</option>`;
  }).join('');
  if(cur) sel.value=cur;
}
function addOrderItemRow(item){
  const d=document.createElement('div');d.className='iv-row';
  // Manual website orders price from the WEBSITE catalog (the
  // transaction re-reads those same products from Firestore); the
  // local ERP catalog is only a fallback before the store signs in.
  const src=(storeProducts&&storeProducts.length)?storeProducts:products;
  const opts=src.map(function(p){
    const avail=storeInvAvail(p.id);
    const avTxt=avail==null?'':('— متاح'+avail);
    return `<option value="${p.id}" data-price="${p.price||0}">${p.name}${avTxt}</option>`;
  }).join('');
  d.innerHTML=`<select class="rp" data-eh-change="updOrderItemPrice" data-a0="__THIS__">${opts}</select><input type="number" class="rq" value="${item?.qty||1}" min="1" data-eh-input="updOrderItemsTotal"><input type="number" class="rpr" step="0.01" readonly><div class="iv-tot rt">0.00</div><button class="ra del" style="width:30px;height:30px" data-eh-click="updOrderItemsTotal" data-rm-parent="1">${icOrDot('x')}</button>`;
  $('ordItems').appendChild(d);
  if(item) d.querySelector('.rp').value=item.productId||'';
  updOrderItemPrice(d.querySelector('.rp'));
  updOrderItemsTotal();
  if(window.Menus&&window.Menus.enhanceSelect) window.Menus.enhanceSelect(d.querySelector('.rp'));
}
function updOrderItemPrice(sel){
  const opt=sel.options[sel.selectedIndex];
  sel.closest('.iv-row').querySelector('.rpr').value=opt?opt.dataset.price||0:0;
  updOrderItemsTotal();
}
function updOrderItemsTotal(){
  let t=0;
  const lines=[];
  document.querySelectorAll('#ordItems .iv-row').forEach(function(r){
    const q=parseFloat(r.querySelector('.rq').value)||0;
    const p=parseFloat(r.querySelector('.rpr').value)||0;
    const s=q*p;
    r.querySelector('.rt').textContent=fmt(s);
    t+=s;
    const pid=r.querySelector('.rp').value;
    const prod=storeProducts.find(function(x){return x.id===pid;});
    lines.push({ price: p, basePrice: (prod&&prod.basePrice!=null)?prod.basePrice:null, qty: q });
  });
  const el=$('ordSubtotal'); if(el) el.textContent=fmt(t);
  // Fee + amount-due preview (pricing): the canonical factory
  // helper, fee from the settings doc.
  const pv=$('ordFeePreview');
  if(pv){
    const st=(storeWebsiteSettings&&storeWebsiteSettings.settings)||{};
    let html='';
    try{
      const tot=window.StoreFBFactory.computeOrderTotals(lines, { deliveryFee: st.deliveryFee, freeDeliveryThreshold: st.freeDeliveryThreshold });
      html='رسوم التوصيل: '+(tot.deliveryFee===0?'مجاني':fmt(tot.deliveryFee)+' '+(cfg.currency||'ج.م'))+(tot.feeWaived?' (مجاني — فوق الحد)':'')+(tot.feeUnset?' (مفيش رسوم محددة)':'')+(tot.saleSavings>0?'<br>وفّرت من العرض: '+fmt(tot.saleSavings)+' '+(cfg.currency||'ج.م'):'')+'<br><b>المبلغ المستحق: '+fmt(tot.amountDue)+' '+(cfg.currency||'ج.م')+'</b>';
    }catch(e){ html=''; }
    pv.innerHTML=html;
  }
}
function filterSalesByCustomer(){
  const cid=$('ordCust').value;
  const linked=orders.map(o=>o.saleId).filter(Boolean);
  const avail=sales.filter(s=>(!cid||s.customerId===cid)&&!linked.includes(s.id));
  $('ordSaleLink').innerHTML='<option value="">-- بدون ربط --</option>'+avail.map(s=>{
    const c=customers.find(x=>x.id===s.customerId);
    return`<option value="${s.id}">#${s.id.slice(-6)} — ${c?.name||s.customerName||'نقدي'} — ${curr(s.total)}</option>`;
  }).join('');
}
function fillOrderFromSale(){
  const sid=$('ordSaleLink').value;
  if(!sid){ if(orderMode==='local') $('ordVal').value=''; return; }
  const s=sales.find(x=>x.id===sid);
  if(!s)return;
  if(orderMode==='store'){
    // prefill the items from the sale (the server reprices them from
    // the database — the local prices are only a preview)
    $('ordItems').innerHTML='';
    (s.items||[]).forEach(function(it){ addOrderItemRow(it); });
    if(!(s.items||[]).length) addOrderItemRow();
    $('ordCust').value=s.customerId||'';
    fillOrderAddress();
    $('ordSaleId').value=sid;
    updOrderItemsTotal();
    return;
  }
  $('ordVal').value=s.total||'';
  $('ordCust').value=s.customerId||'';
  $('ordSaleId').value=sid;
}
function editOrder(id){
  const o=orders.find(x=>x.id===id);if(!o)return;
  orderMode='local';
  $('ordId').value=o.id;$('ordSaleId').value=o.saleId||'';
  $('ordVal').value=o.value||'';$('ordShip').value=o.shipDate||'';
  $('ordDue').value=o.dueDate||'';$('ordRecv').value=o.receivedDate||'';
  $('ordNt').value=o.notes||'';$('ordStat').value=o.status||'pending';
  $('ordReason').value=o.reason||'';$('ordDelayTo').value=o.delayedTo||'';
  $('ordCust').innerHTML='<option value="">-- اختر عميل --</option>'+customers.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');
  $('ordCust').value=o.customerId||'';
  filterSalesByCustomer();
  // show current linked sale even if already linked to this order
  if(o.saleId){
    const already=$('ordSaleLink').querySelector(`option[value="${o.saleId}"]`);
    if(!already){
      const s=sales.find(x=>x.id===o.saleId);
      if(s){const opt=document.createElement('option');opt.value=s.id;opt.textContent=`#${s.id.slice(-6)} — ${s.customerName||'نقدي'} — ${curr(s.total)}`;$('ordSaleLink').appendChild(opt);}
    }
    $('ordSaleLink').value=o.saleId;
  }
  // local mode: the local fields back, the store fields hidden
  $('ordAddrRow').style.display='none';
  $('ordItemsRow').style.display='none';
  $('ordShipCoRow').style.display='none';
  $('ordValRow').style.display='';
  $('ordStatRow').style.display='';
  toggleDelayFields();
  $('mOrderT').textContent='تعديل الطلب';$('mOrder').classList.remove('hidden');
}
function toggleDelayFields(){
  const v=$('ordStat').value;
  const show=v==='late'||v==='delayed'||v==='pending';
  $('reasonRow').style.display=show?'flex':'none';
  $('delayRow').style.display=(v==='delayed')?'flex':'none';
}
function markDelivered(id){
  const o=orders.find(x=>x.id===id);if(!o)return;
  o.status='delivered';o.receivedDate=td();
  saveAll();rOrders();updatePendBadge();SFX.success();toast('تم تأكيد استلام الطلب');
}
function saveOrder(){
  // A new order always goes through the client transaction (it
  // reprices from the database, checks the stock and reserves —
  // the client never sets a price or a total).
  if(orderMode==='store'){ saveStoreOrder(); return; }
  const cid=$('ordCust').value;
  if(!cid){toast('اختر عميلاً','err');return;}
  const dueDate=$('ordDue').value;
  if(!dueDate){toast('موعد التسليم مطلوب','err');return;}
  const ct=customers.find(c=>c.id===cid);
  const id=$('ordId').value;
  const saleId=$('ordSaleLink')?.value||$('ordSaleId').value||'';
  const o={
    id:id||uid(),customerId:cid,customerName:ct?.name||'-',
    saleId:saleId||null,
    value:parseFloat($('ordVal').value)||0,
    shipDate:$('ordShip').value,dueDate,
    receivedDate:$('ordRecv').value,
    status:$('ordStat').value,
    reason:$('ordReason').value,
    delayedTo:$('ordDelayTo').value,
    notes:$('ordNt').value
  };
  if(id){const i=orders.findIndex(x=>x.id===id);if(i!==-1)orders[i]=o;}else{orders.push(o);}
  closeM('mOrder');rOrders();saveAll();updatePendBadge();SFX.success();toast('تم حفظ الطلب');
}
async function saveStoreOrder(){
  const fb=window.StoreFB;
  if(!fb||!fb.state.connected){ toast('سجّل دخول المتجر الأول','err'); return; }
  const cid=$('ordCust').value;
  if(!cid){ toast('اختر عميلاً','err'); return; }
  const ct=customers.find(function(c){return c.id===cid;});
  const address=($('ordAddr').value||'').trim();
  if(!address){ toast('اكتب عنوان العميل','err'); return; }
  const dueDate=$('ordDue').value;
  if(!dueDate){ toast('موعد التسليم مطلوب','err'); return; }
  const items=[];
  let bad=false;
  document.querySelectorAll('#ordItems .iv-row').forEach(function(r){
    const pid=r.querySelector('.rp').value;
    const qty=parseInt(r.querySelector('.rq').value)||0;
    if(pid&&qty>0) items.push({productId:pid,qty:qty});
    else bad=true;
  });
  if(!items.length){ toast('أضف صنف واحد على الأقل','err'); return; }
  if(bad){ toast('في صنف بكمية مش صحيحة','err'); return; }
  const phone=String((ct&&ct.phone)||'').replace(/\D/g,'');
  if(phone.length<10){ toast('رقم موبايل العميل ناقص — عدّله من صفحة العملاء','err'); return; }
  const btn=$('ordSaveBtn'); if(btn) btn.disabled=true;
  try{
    // The prices/total the form showed — the transaction compares
    // them with the database prices and throws PRICE_CHANGED /
    // TOTAL_CHANGED when they moved, so the form re-renders.
    const seenPrices={};
    let seenTotal=0;
    document.querySelectorAll('#ordItems .iv-row').forEach(function(r){
      const pid=r.querySelector('.rp').value;
      const pr=parseFloat(r.querySelector('.rpr').value)||0;
      const q=parseInt(r.querySelector('.rq').value)||0;
      if(pid) seenPrices[pid]=pr;
      seenTotal+=pr*q;
    });
    const input={
      clientOrderId: fb.newUuid(),
      items: items,
      customer: { name: (ct&&ct.name)||'-', phone: phone, address: address },
      shippingCompanyId: $('ordShipCo').value||null,
      notes: ($('ordNt').value||'').trim()||null,
      seenPrices: seenPrices,
      seenTotal: Math.round(seenTotal*100)/100
    };
    // 1.1.8 item 16: warn on a duplicate before any write. "إلغاء"
    // leaves the form open with its data; an override rides the
    // input into the create audit (best-effort) + the activity log.
    if (typeof buildManualOrderCandidate === 'function' && typeof checkOrderDuplicate === 'function') {
      const dupCandidate = buildManualOrderCandidate({ phone: phone, items: items, seenPrices: seenPrices });
      let dup = null;
      try { dup = await checkOrderDuplicate(dupCandidate, fb); } catch (e) { dup = null; }
      if (dup) {
        let proceed = false;
        try { proceed = await confirmDuplicateSave(dup); } catch (e) { proceed = false; }
        if (!proceed) return;
        input.duplicateOverride = true;
        input.duplicateOf = dup.id;
      }
    }
    const res=await fb.createManualOrder(input);
    // Attach the ERP-side metadata the callable does not store (the
    // sale link + the delivery dates the form keeps) in one audited
    // update after the order is created.
    const meta={};
    const saleId=$('ordSaleLink')?.value||'';
    if(saleId) meta.saleId=saleId;
    if($('ordShip').value) meta.shipDate=$('ordShip').value;
    if(dueDate) meta.dueDate=dueDate;
    if($('ordRecv').value) meta.receivedDate=$('ordRecv').value;
    if(res&&res.order&&res.order.id){
      try{ await fb.attachOrderMeta(res.order.id, meta); }
      catch(e){ console.warn('attach meta failed', e); toast('تم إنشاء الطلب، بس الربط بالفاتورة/التواريخ ما اتحفظش:'+(e.message||e),'err'); }
    }
    closeM('mOrder');
    toast('تم إنشاء الطلب في المتجر');
    SFX.success();
    if (input.duplicateOverride && res && res.order && res.order.id && typeof logDuplicateOverride === 'function') {
      try { logDuplicateOverride(res.order.id, input.duplicateOf); } catch (e) {}
    }
    if(storeOrdersSource==='store') rStoreOrders();
  }catch(e){
    // A price move re-renders the form rows from the website catalog
    // so the admin confirms against the current prices.
    if(e&&e.code==='PRICE_CHANGED'){
      document.querySelectorAll('#ordItems .rp').forEach(function(sel){ updOrderItemPrice(sel); });
    }
    toast(e.message||'تعذر إنشاء الطلب','err');
  }finally{
    if(btn) btn.disabled=false;
  }
}
async function delOrder(id){const ok=await confirmAction('هل تريد حذف هذا الطلب؟',{ico:'trash',ok:'حذف',danger:true});if(!ok)return;if(window.api)await window.api.deleteOrder(id);orders=orders.filter(o=>o.id!==id);rOrders();saveAll();updatePendBadge();SFX.del();toast('تم الحذف');}

// ---- Store orders ----
function setOrdersSource(src){
  storeOrdersSource=src;
  const lw=$('localOrdersWrap'), sw=$('storeOrdersWrap');
  const sb=$('ordSrcStoreBtn'), lb=$('ordSrcLocalBtn');
  if(lw) lw.classList.toggle('hidden',src!=='local');
  if(sw) sw.classList.toggle('hidden',src!=='store');
  if(sb){ sb.className='btn btn-sm'+(src==='store'?' btn-p':' btn-g'); }
  if(lb){ lb.className='btn btn-sm'+(src==='local'?' btn-p':' btn-g'); }
  if(src==='store'){
    if(!window.StoreFB||!window.StoreFB.state.connected){
      $('storeOrdersStatus').textContent='غير متصل — سجّل دخول المتجر من شاشة الدخول';
    }
    rStoreOrders();
    runStoreSweep();
  }else{
    rOrders();
  }
}

function rStoreOrders(){
  const listEl=$('storeOrdList'); if(!listEl) return;
  const filt=$('storeOrdFilter')?.value||'';
  const cancFilt=$('storeOrdCancelFilter')?.value||'';
  let l=[...storeOrders];
  if(filt) l=l.filter(function(o){return (o.status||'new')===filt;});
  // B5: cancelled and non-cancelled separate cleanly.
  if(cancFilt==='cancelled') l=l.filter(function(o){return (o.status||'new')==='cancelled';});
  if(cancFilt==='active') l=l.filter(function(o){return (o.status||'new')!=='cancelled';});
  // report strip (same shape as the local one, from the store orders)
  const total=storeOrders.length;
  const del=storeOrders.filter(function(o){return o.status==='delivered';}).length;
  const ret=storeOrders.filter(function(o){return o.status==='returned';}).length;
  const undel=storeOrders.filter(function(o){return o.status!=='delivered'&&o.status!=='cancelled'&&o.status!=='expired'&&o.status!=='returned';}).length;
  const pend=storeOrders.filter(function(o){return o.status==='new';}).length;
  const rate=total?Math.round((del/total)*100):0;
  $('storeOrdReport').innerHTML=`<div style="display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-bottom:4px">
    <div class="sc cg" style="padding:14px 16px;cursor:default"><div class="sc-iw" style="width:36px;height:36px;font-size:18px;margin-bottom:8px">${icOrDot('check')}</div><div class="sc-v" style="font-size:18px">${del}</div><div class="sc-l">تم التوصيل</div><div class="sc-bar"></div></div>
    <div class="sc co" style="padding:14px 16px;cursor:default"><div class="sc-iw" style="width:36px;height:36px;font-size:18px;margin-bottom:8px">${icOrDot('undo')}</div><div class="sc-v" style="font-size:18px">${ret}</div><div class="sc-l">مرتجع</div><div class="sc-bar"></div></div>
    <div class="sc cr" style="padding:14px 16px;cursor:default"><div class="sc-iw" style="width:36px;height:36px;font-size:18px;margin-bottom:8px">${icOrDot('clock')}</div><div class="sc-v mr" style="font-size:18px">${undel}</div><div class="sc-l">غير مستلمة</div><div class="sc-bar"></div></div>
    <div class="sc co" style="padding:14px 16px;cursor:default"><div class="sc-iw" style="width:36px;height:36px;font-size:18px;margin-bottom:8px">${icOrDot('star')}</div><div class="sc-v" style="font-size:18px">${pend}</div><div class="sc-l">جديدة</div><div class="sc-bar"></div></div>
    <div class="sc cb" style="padding:14px 16px;cursor:default"><div class="sc-iw" style="width:36px;height:36px;font-size:18px;margin-bottom:8px">${icOrDot('chart')}</div><div class="sc-v mb" style="font-size:18px">${rate}%</div><div class="sc-l">نسبة التوصيل</div><div class="sc-bar"></div></div>
  </div>`;
  // Reconciliation summary strip — every live order
  // accounted for once: projected / excluded / failed. The button
  // opens the full reconciliation view (showReconciliation).
  try{
    if(typeof buildReconciliation==='function'){
      var rec=buildReconciliation();
      var old=document.getElementById('reconStrip');
      if(old&&old.remove) old.remove();
      var strip=document.createElement('div');
      strip.id='reconStrip';
      strip.style.cssText='display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px;font-size:13px;color:var(--t2)';
      var txt=document.createTextNode('المطابقة: '+rec.counts.projected+' مسقطة · '+rec.counts.excluded+' مستبعدة · '+rec.counts.failed+' فاشلة');
      strip.appendChild(txt);
      var btn=document.createElement('button');
      btn.className='btn btn-g btn-sm';
      btn.textContent='عرض المطابقة';
      if(btn.addEventListener) btn.addEventListener('click',showReconciliation);
      strip.appendChild(btn);
      $('storeOrdReport').appendChild(strip);
    }
  }catch(e){}
  listEl.innerHTML=l.length?l.map(function(o){
    const st=o.status||'new';
    const nextRaw=(window.StoreFBFactory?window.StoreFBFactory.ORDER_TRANSITIONS[st]:[])||[];
    // 1.1.9 item 2 (J1/M5): hide 'new' (reopen) for a
    // cancelled-from-returned order — the return is terminal. The
    // select itself stays (the other options are untouched).
    const next=nextRaw.filter(function(n){ return n!=='new'||(typeof canReopenOrder==='function'?canReopenOrder(o):!o.cancelledFromReturned); });
    const items=(o.items||[]).map(function(it){return (it.name||it.productId)+' ×'+(it.qty||0);}).join('<br>');
    const pay=o.paymentStatus||'cod_pending';
    return`<tr>
      <td><span class="ci">#${String(o.id||'').slice(-6)}</span>${o.source==='admin_manual'?'<br><span class="bx bx-b" style="font-size:9px;margin-top:3px">يدوي</span>':''}<br><span style="font-size:11px;color:var(--t3)">${fbDateStr(o.createdAt)}</span></td>
      <td style="font-weight:700">${storeCust(o).name||'-'}<br><span style="font-weight:400;font-size:11px;color:var(--t3)">${storeCust(o).phone||''}</span>${storeCust(o).email?`<br><span style="font-weight:400;font-size:11px;color:var(--t3)">${storeCust(o).email}</span>`:''}</td>
      <td style="font-size:12px">${items||'-'}</td>
      <td class="mn-t mo2">${curr(o.amountDue!=null?o.amountDue:(o.total||0))}</td>
      <td><span class="ds ${STORE_STATUS_CLASS[st]||'ds-pend'}"><span class="ds-dot"></span>${STORE_STATUS_LABEL[st]||st}</span>${(typeof directionBadgeHtml==='function'?directionBadgeHtml(o):'')}${(typeof isReturnPending==='function'&&isReturnPending(o)&&typeof returnPendingBadgeHtml==='function')?'<br>'+returnPendingBadgeHtml(o):(st==='delivered'&&typeof returnBadgeHtml==='function'?'<br>'+returnBadgeHtml(o):'')}
        ${next.length?`<br><select style="margin-top:6px;padding:4px 8px;font-size:11px" data-eh-change="setStoreOrderStatus" data-a0="${o.id}" data-a1="${st}" data-a2="__THIS_VALUE__"><option value="">نقل إلى…</option>${next.map(function(n){return `<option value="${n}">${STORE_STATUS_LABEL[n]||n}</option>`;}).join('')}</select>`:''}
      </td>
      <td><select style="padding:4px 8px;font-size:11px" data-eh-change="setStoreOrderPayment" data-a0="${o.id}" data-a1="${pay}" data-a2="__THIS_VALUE__">${['cod_pending','cod_paid','cod_refused','cod_failed'].map(function(p){return `<option value="${p}"${p===pay?' selected':''}>${STORE_PAY_LABEL[p]}</option>`;}).join('')}</select></td>
      <td style="font-size:12px">${storeShipName(o.shippingCompanyId)}</td>
      <td style="font-size:12px">${o.dueDate?fdt(o.dueDate):'-'}</td>
      <td style="color:var(--t2);font-size:12px">${o.notes||'-'}</td>
      <td><div class="row-acts">
        <button class="ra view" data-eh-click="showStoreOrderDetail" data-a0="${o.id}" title="التفاصيل">${icOrDot('eye')}</button>
        <button class="ra view" data-eh-click="printStoreOrder" data-a0="${o.id}" title="طباعة الفاتورة">${icOrDot('printer')}</button>
        <button class="ra view" data-eh-click="printWaybill" data-a0="${o.id}" title="بوليصة شحن">${icOrDot('truck')}</button>
        ${typeof orderWhatsAppButtonHtml==='function'?orderWhatsAppButtonHtml(o):''}
        ${typeof orderDeleteButtonHtml==='function'?orderDeleteButtonHtml(o):''}
      </div></td>
    </tr>`;
  }).join(''):'<tr><td colspan="10">'+es(icOrDot('truck'),'لا توجد طلبات من المتجر')+'</td></tr>';
  // 1.1.7: themed selects (row status / payment transfer).
  if(window.Menus&&window.Menus.enhanceSelect){
    listEl.querySelectorAll('select').forEach(function(s){window.Menus.enhanceSelect(s);});
  }
  // undelivered report
  const und=storeOrders.filter(function(o){return o.status!=='delivered'&&o.status!=='cancelled'&&o.status!=='expired'&&o.status!=='returned';});
  $('storeUndelList').innerHTML=und.length?und.map(function(o){
    return`<tr>
      <td><span class="ci">#${String(o.id||'').slice(-6)}</span></td>
      <td style="font-weight:700">${storeCust(o).name||'-'}</td>
      <td>${o.dueDate?fdt(o.dueDate):'-'}</td>
      <td><span class="ds ${STORE_STATUS_CLASS[o.status||'new']||'ds-pend'}"><span class="ds-dot"></span>${STORE_STATUS_LABEL[o.status||'new']||o.status}</span></td>
      <td class="mn-t mo2">${curr(o.amountDue!=null?o.amountDue:(o.total||0))}</td>
    </tr>`;
  }).join(''):`<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--t3)">لا توجد طلبات غير مستلمة</td></tr>`;
}

async function setStoreOrderStatus(id,from,to){
  if(!to) return;
  const o=storeOrders.find(function(x){return x.id===id;});
  if(!o) return;
  const prevStatus=o.status||'new';
  if(prevStatus===to) return;
  // 1.1.9 Item 6 (D10): fail-closed guards — the UI select only
  // offers allowed transitions, but this is the single chokepoint:
  // refuse when permissions are unresolved, when the member lacks
  // orders.changeStatus, or when the transition is not allowed.
  // (can() fails open while myPermissions === null, so the null
  // check must come first.)
  var _permsOk=false;
  try{
    if(typeof myPermissions!=='undefined'&&myPermissions!==null&&typeof can==='function') _permsOk=can('orders.changeStatus');
  }catch(e){ _permsOk=false; }
  if(!_permsOk){
    try{ if(typeof logActivity==='function') logActivity('order-status-denied', id+' no permission or unresolved', {category:'orders', entityId:id, fields:{from:prevStatus, to:to}}); }catch(e){}
    toast('مش مسموح لك تغيّر حالة الطلبات','err');
    rStoreOrders();
    return;
  }
  var _trans=(window.StoreFBFactory&&window.StoreFBFactory.ORDER_TRANSITIONS)||null;
  if(_trans&&(_trans[prevStatus]||[]).indexOf(to)===-1){
    try{ if(typeof logActivity==='function') logActivity('order-status-denied', id+' transition '+prevStatus+' -> '+to+' not allowed', {category:'orders', entityId:id, fields:{from:prevStatus, to:to}}); }catch(e){}
    toast('الانتقال ده مش مسموح من الحالة الحالية','err');
    rStoreOrders();
    return;
  }
  // 1.1.8 items 5/7 (replaced in 1.1.9 item 4, B1): choosing
  // "مرتجع" files a RETURN REQUEST — it does not return the order
  // directly. The order stays 'delivered' and shows in the returns
  // page "pending approval" section until an owner/admin approves
  // it (requestStoreReturn -> approveStoreReturn). The window is
  // information only now: a late request is filed as late
  // (late:true on the flag) and the approval stamps the override —
  // the request itself is never refused for being late (gate 2-h:
  // every return waits for approval, even the owner's).
  if(to==='returned'){
    if(typeof returnWindow!=='function'||typeof isReturnPending!=='function'){
      // returns.js / return-request.js failed to load: fail closed,
      // never a blind request.
      try{ if(typeof logActivity==='function') logActivity('return-blocked', id+' returns.js missing'); }catch(e){}
      toast('تعذر التحقق من مهلة الاسترجاع','err');
      rStoreOrders();
      return;
    }
    if(isReturnPending(o)){
      toast('فيه طلب استرجاع معلّق للطلب ده أصلًا','err');
      rStoreOrders();
      return;
    }
    var win=returnWindow(o);
    var late=win.state!=='within';
    var confirmMsg=late
      ? 'الطلب عدّى مهلة الـ 14 يوم — هيروح لقايمة المرتجع بانتظار موافقة المالك/الأدمن، والموافقة عليه هتتسجّل تجاوز للمهلة.'
      : 'تأكيد طلب استرجاع الطلب؟ هيروح لقايمة المرتجع بانتظار موافقة المالك/الأدمن، والطلب هيفضل "تم التوصيل" لحد الموافقة.';
    var okReq=false;
    try{ okReq=await confirmAction(confirmMsg,{title:'طلب استرجاع',ok:'اطلب الاسترجاع',reason:'سبب الاسترجاع (اختياري)'}); }catch(e){ okReq=false; }
    if(!okReq){ rStoreOrders(); return; }
    var returnReason='';
    if(typeof confirmActionReason==='function') returnReason=confirmActionReason();
    // Optimistic flag: at is null until the push resolves it to
    // the server time (M6 — the flag is re-applied from the outbox
    // after every sync load, so it never vanishes silently).
    var myUid=null, myName='';
    try{
      if(typeof window!=='undefined'&&window.StoreFB&&window.StoreFB.state&&window.StoreFB.state.user){
        myUid=window.StoreFB.state.user.uid||null;
        myName=window.StoreFB.state.user.email||'';
      }
    }catch(e){}
    var flag={ by:myUid, byName:myName, at:null, atLocal:new Date().toISOString(), late:late };
    if(returnReason) flag.reason=returnReason;
    o.returnRequested=flag;
    o.updatedAt=new Date().toISOString();
    try{
      if(typeof updateCachedOrder==='function') updateCachedOrder(id,{returnRequested:flag});
      if(typeof enqueueOutbox==='function'){
        const entry={ kind:'return-request', orderId:id, by:myUid, byName:myName, atLocal:flag.atLocal };
        if(returnReason) entry.reason=returnReason;
        const r=await enqueueOutbox(entry);
        if(!r.ok) throw new Error('تعذر تسجيل طلب الاسترجاع');
      }
      toast('تم تسجيل طلب الاسترجاع — هيتبعت لما المزامنة تنجح');
      rStoreOrders(); rRets(); rCusts();
    }catch(e){
      delete o.returnRequested;
      if(typeof updateCachedOrder==='function') updateCachedOrder(id,{returnRequested:null});
      toast(e.message||'تعذر تسجيل طلب الاسترجاع','err');
      rStoreOrders();
    }
    return;
  }
  // No direct Firestore write — the change is recorded
  // optimistically in the cache and enqueued in the outbox; the sync
  // press pushes it. Works offline; the push carries the PRE-change
  // status (the factory no-ops when from === to).
  o.status=to;
  o.updatedAt=new Date().toISOString();
  try{
    if(typeof updateCachedOrder==='function') updateCachedOrder(id,{status:to});
    if(typeof enqueueOutbox==='function'){
      const entry={ kind:'order-status', orderId:id, from:from||prevStatus, to:to };
      const r=await enqueueOutbox(entry);
      if(!r.ok) throw new Error('تعذر تسجيل التغيير');
    }
    toast('تم تسجيل التحديث — هيتم الإرسال في المزامنة');
    rStoreOrders(); rRets(); rCusts();
  }catch(e){
    o.status=prevStatus; // roll the optimistic edit back
    if(typeof updateCachedOrder==='function') updateCachedOrder(id,{status:prevStatus});
    toast(e.message||'تعذر تحديث الحالة','err');
    rStoreOrders();
  }
}

async function setStoreOrderPayment(id,from,to){
  if(!to||to===from) return;
  const o=storeOrders.find(function(x){return x.id===id;});
  if(!o) return;
  const prevPay=o.paymentStatus||'cod_pending';
  // Outbox, same as the status change above.
  o.paymentStatus=to;
  o.updatedAt=new Date().toISOString();
  try{
    if(typeof updateCachedOrder==='function') updateCachedOrder(id,{paymentStatus:to});
    if(typeof enqueueOutbox==='function'){
      const r=await enqueueOutbox({ kind:'order-payment', orderId:id, from:from||prevPay, to:to });
      if(!r.ok) throw new Error('تعذر تسجيل التغيير');
    }
    toast('تم تسجيل تحديث الدفع — هيتم الإرسال في المزامنة');
    rStoreOrders();
  }catch(e){
    o.paymentStatus=prevPay;
    if(typeof updateCachedOrder==='function') updateCachedOrder(id,{paymentStatus:prevPay});
    toast(e.message||'تعذر تحديث الدفع','err');
    rStoreOrders();
  }
}

// Reopen a cancelled store order (cancelled -> new) from any derived
// row (customers / returns). Same outbox 'order_status' change as the
// orders table; the sync press pushes it.
async function reopenStoreOrder(orderId){
  const o=storeOrders.find(function(x){return x.id===orderId;});
  if(!o) return;
  const prevStatus=o.status||'new';
  // 1.1.8 item 5 (D1) + 1.1.9 item 2 (J1/M5): only a cancelled
  // order reopens — a returned order is terminal and never comes
  // back, and neither does a cancelled-from-returned one (the
  // return is terminal). The guard is here in the function, not
  // only in the UI that shows the button.
  if(prevStatus!=='cancelled') return;
  if(typeof canReopenOrder==='function' ? !canReopenOrder(o) : !!o.cancelledFromReturned) return;
  o.status='new';
  o.updatedAt=new Date().toISOString();
  try{
    if(typeof updateCachedOrder==='function') updateCachedOrder(orderId,{status:'new'});
    if(typeof enqueueOutbox==='function'){
      const r=await enqueueOutbox({ kind:'order-status', orderId:orderId, from:prevStatus, to:'new' });
      if(!r.ok) throw new Error('تعذر تسجيل التغيير');
    }
    toast('تمت إعادة فتح الطلب — هيتم الإرسال في المزامنة');
    rCusts(); rRets(); rStoreOrders();
  }catch(e){
    o.status=prevStatus;
    if(typeof updateCachedOrder==='function') updateCachedOrder(orderId,{status:prevStatus});
    toast(e.message||'تعذر إعادة فتح الطلب','err');
  }
}

// ---- Return-request decisions (1.1.9 item 4) ----
// Approve / reject / withdraw enqueue ONLY (M3) — no optimistic
// edit: the flag clears from the cache after the push succeeds and
// the sync pull lands (manualSync ends in applySnapshotToState).
// An optimistic clear would hide the flag for good if the push
// failed (the local cache is newer than the server, so every later
// pull drops the server version — the opposite of the J9 guarantee).
async function approveReturnRequestUI(orderId){
  const o=storeOrders.find(function(x){return x.id===orderId;});
  if(!o) return;
  if(typeof canApproveReturn==='function'&&!canApproveReturn()){
    toast('الموافقة على الاسترجاع للمالك/الأدمن بس','err');
    return;
  }
  try{
    if(typeof enqueueOutbox==='function'){
      const r=await enqueueOutbox({ kind:'return-approve', orderId:orderId });
      if(!r.ok) throw new Error('تعذر تسجيل الموافقة');
    }
    toast('تم تسجيل الموافقة — هيتبعت لما المزامنة تنجح');
    if(typeof rRets==='function') rRets();
  }catch(e){
    toast(e.message||'تعذر تسجيل الموافقة','err');
  }
}
async function rejectReturnRequestUI(orderId){
  const o=storeOrders.find(function(x){return x.id===orderId;});
  if(!o) return;
  if(typeof canApproveReturn==='function'&&!canApproveReturn()){
    toast('رفض الاسترجاع للمالك/الأدمن بس','err');
    return;
  }
  var ok=false;
  try{ ok=await confirmAction('رفض طلب استرجاع الطلب؟ الطلب هيفضل "تم التوصيل".',{title:'رفض طلب الاسترجاع',ok:'رفض الطلب',reason:'سبب الرفض (اختياري)'}); }catch(e){ ok=false; }
  if(!ok) return;
  var reason='';
  if(typeof confirmActionReason==='function') reason=confirmActionReason();
  try{
    if(typeof enqueueOutbox==='function'){
      const entry={ kind:'return-reject', orderId:orderId };
      if(reason) entry.reason=reason;
      const r=await enqueueOutbox(entry);
      if(!r.ok) throw new Error('تعذر تسجيل الرفض');
    }
    toast('تم تسجيل الرفض — هيتبعت لما المزامنة تنجح');
    if(typeof rRets==='function') rRets();
  }catch(e){
    toast(e.message||'تعذر تسجيل الرفض','err');
  }
}
async function withdrawReturnRequestUI(orderId){
  const o=storeOrders.find(function(x){return x.id===orderId;});
  if(!o) return;
  if(typeof canWithdrawReturn==='function'&&!canWithdrawReturn(o)){
    toast('سحب طلب الاسترجاع للي طلبه أو للمالك/الأدمن بس','err');
    return;
  }
  try{
    if(typeof enqueueOutbox==='function'){
      const r=await enqueueOutbox({ kind:'return-withdraw', orderId:orderId });
      if(!r.ok) throw new Error('تعذر تسجيل السحب');
    }
    toast('تم تسجيل سحب الطلب — هيتبعت لما المزامنة تنجح');
    if(typeof rRets==='function') rRets();
  }catch(e){
    toast(e.message||'تعذر تسجيل سحب الطلب','err');
  }
}

// Detail-modal wrappers: same audited writes as the table, then
// re-open the modal so it shows the new state.
async function setStoreOrderStatusFromDetail(id,from,to){
  if(!to) return;
  await setStoreOrderStatus(id,from,to);
  const o=storeOrders.find(function(x){return x.id===id;});
  if(o) showStoreOrderDetail(id);
}
async function setStoreOrderPaymentFromDetail(id,from,to){
  if(!to||to===from) return;
  await setStoreOrderPayment(id,from,to);
  const o=storeOrders.find(function(x){return x.id===id;});
  if(o) showStoreOrderDetail(id);
}

function showStoreOrderDetail(id){
  const o=storeOrders.find(function(x){return x.id===id;});
  if(!o) return;
  // 1.1.9 Item 6: the assistant's row context follows the open order.
  try{ if(typeof setAiSelectedRow==='function') setAiSelectedRow('order', id); }catch(e){}
  const st=o.status||'new';
  const nextRaw=(window.StoreFBFactory?window.StoreFBFactory.ORDER_TRANSITIONS[st]:[])||[];
  // 1.1.9 item 2 (J1/M5): same reopen filter as the table select.
  const next=nextRaw.filter(function(n){ return n!=='new'||(typeof canReopenOrder==='function'?canReopenOrder(o):!o.cancelledFromReturned); });
  const pay=o.paymentStatus||'cod_pending';
  // The per-line cost column is gated by cost.view —
  // it shows the stamped unitCost only (never a substituted local
  // cost); a line with no stamp shows '—'. Without the permission
  // no cost value appears anywhere in the detail.
  var showCost = true;
  try { if (typeof App !== 'undefined' && App.team && typeof App.team.can === 'function') showCost = App.team.can('cost.view'); } catch (e) {}
  const items=(o.items||[]).map(function(it){
    const lineTotal=it.subtotal||((it.price||0)*(it.qty||0));
    const lineSaving=(it.basePrice!=null&&it.basePrice>it.price)?(it.basePrice-it.price)*(it.qty||0):0;
    return `<tr><td>${it.name||it.productId}${(it.name&&it.productId)?`<br><span style="font-size:11px;color:var(--t3)">${it.productId}</span>`:''}</td><td style="text-align:center">${it.qty||0}</td><td class="mn-t">${(it.basePrice!=null&&it.basePrice>it.price)?`<span style="text-decoration:line-through;color:var(--t3);font-size:11px">${curr(it.basePrice)}</span> `:''}${curr(it.price||0)}</td>${showCost?`<td class="mn-t">${(it.unitCost>0)?curr(it.unitCost):'—'}</td>`:''}<td class="mn-t">${curr(lineTotal)}${lineSaving>0?`<br><span style="font-size:11px;color:var(--grn)">وفّر ${curr(lineSaving)}</span>`:''}</td></tr>`;
  }).join('');
  const _d=storeDisc(o);
  const saleSave=o.saleSavings||0;
  const codeSave=o.discountAmount||0;
  // Two savings lines (pricing): sale savings, then code discount —
  // the single "خصم {code} ({percent}%)" line is replaced. A legacy
  // order with a discount but no stored discountAmount keeps the
  // old-style line.
  const saveLines=(saleSave>0?`<div style="font-size:13px">${icOrDot('tag')} وفّرت من العرض ${curr(saleSave)}</div>`:'')+(codeSave>0?`<div style="font-size:13px">${icOrDot('tag')} خصم الكود ${curr(codeSave)}${_d?' ('+_d.code+')':''}</div>`:'')+((saleSave===0&&codeSave===0&&_d)?`<div style="font-size:13px">${icOrDot('tag')} خصم ${_d.code} (${_d.percent||0}%) — ${curr(_d.amount||0)}</div>`:'');
  const feeLine=(o.deliveryFee!=null)?`<div style="font-size:13px">${icOrDot('truck')} رسوم التوصيل: ${o.deliveryFee===0?'مجاني':curr(o.deliveryFee)}</div>`:'';
  const due=o.amountDue!=null?o.amountDue:(o.total||0);
  showInfoModal('طلب #'+String(o.id||'').slice(-6),
    `<div style="font-size:13px;line-height:1.9">
      <div>الحالة: <span class="ds ${STORE_STATUS_CLASS[o.status||'new']||'ds-pend'}"><span class="ds-dot"></span>${STORE_STATUS_LABEL[o.status||'new']||o.status}</span>${(o.status||'new')==='cancelled'?'· طلب ملغي'+(o.cancelledFromReturned?' (كان مرتجع)':'')+' — يُحسب مرتجع':''}${(o.status||'new')==='returned'?'· طلب مرتجع — تاريخ الاستلام '+fbDateStr(o.deliveredAt):''}${(typeof directionText==='function'?directionText(o):'')}${(typeof isReturnPending==='function'&&isReturnPending(o)&&typeof returnPendingBadgeHtml==='function')?'<br>'+returnPendingBadgeHtml(o):((o.status||'new')==='delivered'&&typeof returnBadgeHtml==='function'?'<br>'+returnBadgeHtml(o):'')}</div>
      <div>${icOrDot('user')} ${storeCust(o).name||'-'} — ${storeCust(o).phone||''}${o.customerPhone2?' · تليفون تاني: '+o.customerPhone2:''}${storeCust(o).email?' — '+storeCust(o).email:''}</div>
      <div>${icOrDot('pin')} ${o.governorate?draftGovName(o.governorate)+' — ':''}${o.detailedAddress||storeCust(o).address||'-'}</div>
      <div>${icOrDot('truck')} ${storeShipName(o.shippingCompanyId)} · ${o.dueDate?('موعد التسليم'+fdt(o.dueDate)):'بدون موعد'}</div>
      ${o.saleId?`<div>${icOrDot('receipt')} مرتبط بفاتورة بيع #${String(o.saleId).slice(-6)}</div>`:''}
      ${o.notes?`<div>${icOrDot('file')} ${o.notes}</div>`:''}
      ${saveLines}
      ${feeLine}
      <div>${icOrDot('money')} المبلغ المستحق: <b>${curr(due)}</b> · الدفع: ${STORE_PAY_LABEL[o.paymentStatus||'cod_pending']}</div>
      <div>${icOrDot('calendar')} ${fbDateStr(o.createdAt)}</div>
      <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
        ${next.length?`<select style="padding:6px 10px;font-size:12px" data-eh-change="setStoreOrderStatusFromDetail" data-a0="${o.id}" data-a1="${st}" data-a2="__THIS_VALUE__"><option value="">نقل الحالة إلى…</option>${next.map(function(n){return `<option value="${n}">${STORE_STATUS_LABEL[n]||n}</option>`;}).join('')}</select>`:''}
        <select style="padding:6px 10px;font-size:12px" data-eh-change="setStoreOrderPaymentFromDetail" data-a0="${o.id}" data-a1="${pay}" data-a2="__THIS_VALUE__">${['cod_pending','cod_paid','cod_refused','cod_failed'].map(function(p){return `<option value="${p}"${p===pay?' selected':''}>${STORE_PAY_LABEL[p]}</option>`;}).join('')}</select>
        <button class="btn btn-g btn-sm" data-eh-click="printStoreOrder" data-a0="${o.id}">${icOrDot('printer')} طباعة الفاتورة</button>
        <button class="btn btn-g btn-sm" data-eh-click="printWaybill" data-a0="${o.id}">${icOrDot('truck')} بوليصة شحن</button>
        ${(typeof whatsappUrlFor==='function'&&whatsappUrlFor(o))?`<button class="btn btn-g btn-sm" data-eh-click="orderWhatsApp" data-a0="${o.id}">${icOrDot('chat')} ${whatsappButtonLabel(o)}</button>`:''}
        ${(typeof orderDeleteButtonHtml==='function'&&orderDeleteButtonHtml(o))?`<button class="btn btn-g btn-sm" style="color:var(--red)" data-eh-click="deleteStoreOrderUI" data-a0="${o.id}">${icOrDot('trash')} حذف الطلب</button>`:''}
      </div>
    </div>
    <table style="margin-top:12px"><thead><tr><th>المنتج</th><th>الكمية</th><th>السعر</th>${showCost?'<th>التكلفة</th>':''}<th>الإجمالي</th></tr></thead><tbody>${items||'<tr><td colspan="'+(showCost?5:4)+'">—</td></tr>'}</tbody></table>`);
  // 1.1.7: themed selects (status / payment transfer in the detail).
  if(window.Menus&&window.Menus.enhanceSelect){
    document.querySelectorAll('#mInfoBody select').forEach(function(s){window.Menus.enhanceSelect(s);});
  }
}

// ---- Store feedback: one-way cards (contract §6) ----
// A card shows name / email / phone / complaint + date. No status,
// no priority, no replies, no tracking code. The only admin action
// is deleting a card (spam). Pre-change cards stored `address`
// instead of `phone` — shown as a fallback until they age out.
function rStoreFeedback(){
  const el=$('fbList'); if(!el) return;
  const st=$('storeFbStatus');
  if(!window.StoreFB||!window.StoreFB.state.connected){
    if(st) st.textContent='غير متصل — سجّل دخول المتجر من شاشة الدخول عشان تشوف الشكاوى.';
    el.innerHTML='';
    return;
  }
  let l=[...storeFeedback];
  if(st) st.textContent=storeFeedback.length?storeFeedback.length+'رسالة': 'لا توجد رسائل بعد.';
  el.innerHTML=l.length?l.map(function(f){
    const srcLbl=f.source==='exit-feedback'?' · من رسالة المغادرة':(f.source==='footer-feedback'?' · من رابط التذييل':'');
    return`<div class="cd" style="padding:16px">
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <div style="font-weight:800;font-size:14px">${escHtml(f.name||'(بدون اسم)')}</div>
        <span style="font-size:12px;color:var(--t3)">${fbDateStr(f.createdAt)}</span>
      </div>
      <div style="font-size:12px;color:var(--t3);margin:6px 0">${escHtml(f.email||'—')}${(f.phone||f.address)?' · '+escHtml(f.phone||f.address):''}${srcLbl}</div>
      <div style="font-size:13px;line-height:1.8;white-space:pre-wrap">${escHtml(f.message||'')}</div>
      <div style="display:flex;gap:8px;margin-top:12px">
        <button class="btn btn-g btn-sm" data-eh-click="deleteFeedbackCard" data-a0="${f.id}">${icOrDot('trash')} حذف (سبام)</button>
      </div>
    </div>`;
  }).join(''):es(icOrDot('chat'),'لا توجد رسائل');
}

async function deleteFeedbackCard(id){
  const ok=await confirmAction('حذف الرسالة دي نهائياً؟',{ico:'trash',ok:'حذف',danger:true});
  if(!ok) return;
  const fb=window.StoreFB; if(!fb) return;
  try{
    await fb.deleteFeedback(id);
    toast('تم حذف الرسالة');
  }catch(e){
    toast(e.message||'تعذر الحذف','err');
  }
}

// ════════════════════════════════════════
// INCOMPLETE ORDERS (checkout drafts)
// A draft is a LEAD, not an order — conversion happens only after the
// customer confirms by phone. Rows come from the live subscribeDrafts
// listener; conversion runs the same transaction as the Flutter app
// (status check + stock/price re-check + reserve + create order with
// doc id = draft id + mark converted).
// ════════════════════════════════════════
const DRAFT_STATUS_LABEL={new:'جديدة',contacted:'تم الاتصال','no-answer':'مردش',converted:'تم التحويل',dead:'ملغاة'};

function draftGovName(id){
  if(!id) return '';
  const list=(storeGovernorates&&storeGovernorates.entries)||[];
  const hit=list.find(function(g){return g.id===id;});
  if(hit) return hit.name;
  const F=window.StoreFBFactory;
  if(F&&F.GOVERNORATES_27){ const f=F.GOVERNORATES_27.find(function(g){return g.id===id;}); if(f) return f.name; }
  return id;
}

function draftScore(d){
  const F=window.StoreFBFactory;
  if(F&&F.draftTriageScore) return F.draftTriageScore({name:!!(d.name||'').trim(),phone:!!(d.phone||'').trim(),cart:(d.cart||[]).length>0,address:!!(d.detailedAddress||d.address||'').trim()});
  let s=0; if((d.name||'').trim())s+=25; if((d.phone||'').trim())s+=25; if((d.cart||[]).length)s+=25; if((d.detailedAddress||d.address||'').trim())s+=25; return s;
}

// Triage minimum (same rule as the factory's draftIsCallable):
// name + non-empty cart + full valid Egyptian mobile. Below-minimum
// drafts are not callable leads — the list hides them.
function draftIsCallable(d){
  const F=window.StoreFBFactory;
  if(F&&F.draftIsCallable) return F.draftIsCallable(d);
  const digits=String(d.phone||'').replace(/\D/g,'');
  const local=digits.length===12&&digits.indexOf('20')===0?'0'+digits.slice(2):digits;
  return !!(d.name||'').trim()&&(d.cart||[]).length>0&&/^01[0125][0-9]{8}$/.test(local);
}

function draftCartTotal(d){
  return (d.cart||[]).reduce(function(a,it){return a+((it.price||0)*(it.qty||0));},0);
}

function draftAvail(it){
  const inv=storeInventoryMap[it.productId];
  const avail=inv?((inv.stock||0)-(inv.reserved||0)):null;
  if(avail==null) return null;
  const F=window.StoreFBFactory;
  if(F&&F.lineAvailability) return F.lineAvailability(avail,it.qty||0);
  return {state:(avail<=0?'out':(avail<(it.qty||0)?'short':'ok')),availableQty:avail};
}

function draftProdName(pid){
  const p=(storeProducts||[]).find(function(x){return x.id===pid;});
  return p?p.name:pid;
}

function updateDraftBadge(){
  const b=$('incompleteBadge'); if(!b) return;
  // The badge counts callable new leads only — below-minimum drafts
  // are hidden from the list, so they must not inflate the badge.
  const n=(storeDrafts||[]).filter(function(d){return (d.status||'new')==='new'&&draftIsCallable(d);}).length;
  b.style.display=n?'':'none';
  b.textContent=n;
}

function rIncompleteOrders(){
  const el=$('incompleteList'); if(!el) return;
  const st=$('draftStatus');
  const fb=window.StoreFB;
  if(!fb||!fb.state.connected){
    if(st) st.textContent='غير متصل — سجّل دخول المتجر من شاشة الدخول عشان تشوف الطلبات الناقصة.';
    el.innerHTML='';
    updateDraftBadge();
    return;
  }
  const filt=$('draftFilter')?.value||'';
  // Dedup by phone (newest first) — a customer on two devices leaves
  // two drafts; the list shows one row per phone.
  let list=[...storeDrafts];
  const F=window.StoreFBFactory;
  if(F&&F.dedupDraftsByPhone) list=F.dedupDraftsByPhone(list);
  // Triage: below-minimum drafts (no name, empty cart, or no full
  // valid phone) are not callable leads — hide them from the list.
  // Closed records (converted / dead) stay visible as history.
  list=list.filter(function(d){const stt=d.status||'new'; return stt==='converted'||stt==='dead'||draftIsCallable(d);});
  const newCount=list.filter(function(d){return (d.status||'new')==='new';}).length;
  const visTotal=list.length;
  if(filt) list=list.filter(function(d){return (d.status||'new')===filt;});
  updateDraftBadge();
  if(st) st.textContent=visTotal?newCount+' طلب ناقص جديد · '+visTotal+' إجمالي':'لا توجد طلبات ناقصة بعد.';
  el.innerHTML=list.length?list.map(function(d){
    const sc=draftScore(d);
    const cart=(d.cart||[]).length+' منتجات — '+curr(draftCartTotal(d));
    const moot=draftMootByPhone[d.phone||''];
    const stt=d.status||'new';
    return`<tr>
      <td style="font-weight:700">${escHtml(d.name||'(بدون اسم)')}<br><span style="font-weight:400;font-size:11px;color:var(--t3)" dir="ltr">${escHtml(d.phone||'')}</span>${d.phone2?`<br><span style="font-weight:400;font-size:11px;color:var(--t3)" dir="ltr">${escHtml(d.phone2)}</span>`:''}${moot?`<br><button class="btn btn-g btn-sm" style="font-size:10px;padding:2px 8px;margin-top:3px" data-eh-click="showStoreOrderDetail" data-a0="${moot}" title="فتح الطلب">طلب قبل كده</button>`:''}</td>
      <td style="font-size:12px">${cart}</td>
      <td><div style="font-size:12px;font-weight:700">${sc}٪</div><div style="height:6px;background:var(--bg3);border-radius:3px;overflow:hidden;margin-top:4px"><div style="height:100%;width:${sc}%;background:${sc>=75?'var(--grn)':(sc>=50?'var(--gold)':'var(--red)')}"></div></div></td>
      <td style="font-size:12px;color:var(--t3)">${fbDateStr(d.lastSyncAt||d.createdAt)}</td>
      <td><span class="ds ${stt==='converted'?'ds-ok':(stt==='dead'?'ds-bad':'ds-pend')}"><span class="ds-dot"></span>${DRAFT_STATUS_LABEL[stt]||stt}</span></td>
      <td><div class="row-acts"><button class="ra view" data-eh-click="showDraftDetail" data-a0="${d.id}" title="التفاصيل">${icOrDot('eye')}</button></div></td>
    </tr>`;
  }).join(''):'<tr><td colspan="6">'+es(icOrDot('phone'),'لا توجد طلبات ناقصة')+'</td></tr>';
  // Moot badges: one query over the visible phones — did this customer
  // already place a real order after the draft started?
  const phones=[...new Set(list.map(function(d){return d.phone||'';}).filter(Boolean))];
  if(phones.length&&fb.fetchOrdersByPhones){
    fb.fetchOrdersByPhones(phones).then(function(byPhone){
      let changed=false;
      phones.forEach(function(ph){
        const o=byPhone[ph];
        const d=list.find(function(x){return x.phone===ph;});
        if(o&&d){
          const od=fbDate(o.createdAt), dd=fbDate(d.createdAt);
          if(od&&dd&&od.getTime()>=dd.getTime()&&!draftMootByPhone[ph]){ draftMootByPhone[ph]=o.id; changed=true; }
        }
      });
      if(changed) rIncompleteOrders();
    }).catch(function(){});
  }
}

function draftGovOptions(selected){
  const F=window.StoreFBFactory;
  let entries=(storeGovernorates&&storeGovernorates.entries)||[];
  if(!entries.length&&F&&F.GOVERNORATES_27) entries=F.GOVERNORATES_27.map(function(g){return {id:g.id,name:g.name,active:true};});
  const active=entries.filter(function(g){return g.active!==false;});
  if(!active.length) return '<option value="">التوصيل غير متاح حالياً — لم يتم إعداد مناطق التوصيل بعد</option>';
  return active.map(function(g){return `<option value="${g.id}"${g.id===selected?' selected':''}>${escHtml(g.name)}</option>`;}).join('');
}

function showDraftDetail(id){
  const d=(storeDrafts||[]).find(function(x){return x.id===id;});
  if(!d) return;
  const stt=d.status||'new';
  const terminal=(stt==='converted'||stt==='dead');
  const mootId=draftMootByPhone[d.phone||'']||'';
  const lines=(d.cart||[]).map(function(it){
    const av=draftAvail(it);
    const oos=av&&av.state!=='ok';
    const name=escHtml(it.name||draftProdName(it.productId));
    return `<tr${oos?' style="background:rgba(220,60,60,.08)"':''}><td>${name}${oos?'<br><span style="color:var(--red);font-size:11px;font-weight:700">المنتج خلص من المخزون — متاح '+av.availableQty+' بس</span>':''}</td><td style="text-align:center">${it.qty||0}</td><td class="mn-t">${curr(it.price||0)}</td><td class="mn-t">${curr((it.price||0)*(it.qty||0))}</td></tr>`;
  }).join('');
  const total=draftCartTotal(d);
  const sc=draftScore(d);
  showInfoModal('طلب ناقص — '+(d.name||'(بدون اسم)'),
   `<div style="font-size:13px;line-height:1.9">
      <div>الحالة: <span class="ds ${stt==='converted'?'ds-ok':(stt==='dead'?'ds-bad':'ds-pend')}"><span class="ds-dot"></span>${DRAFT_STATUS_LABEL[stt]||stt}</span>${d.orderId?` · طلب محوّل #${String(d.orderId).slice(-6)}`:''}${mootId?` · العميل طلب قبل كده من الموقع <button class="btn btn-g btn-sm" data-eh-click="showStoreOrderDetail" data-a0="${mootId}" title="فتح الطلب">طلب #${String(mootId).slice(-6)}</button>`:''}</div>
      <div>اكتمال البيانات: <b>${sc}٪</b> · آخر تحديث: ${fbDateStr(d.lastSyncAt||d.createdAt)}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0">
        <button class="btn btn-g btn-sm" data-eh-click="draftCall" data-a0="${escHtml(d.phone||'')}">اتصال</button>
        <button class="btn btn-g btn-sm" data-eh-click="draftWhatsApp" data-a0="${escHtml(d.phone||'')}">واتساب</button>
        ${d.phone2?`<button class="btn btn-g btn-sm" data-eh-click="draftCall" data-a0="${escHtml(d.phone2)}">اتصال (تاني)</button><button class="btn btn-g btn-sm" data-eh-click="draftWhatsApp" data-a0="${escHtml(d.phone2)}">واتساب (تاني)</button>`:''}
        <button class="btn btn-g btn-sm" data-eh-click="showJourneyDialog" data-a0="${d.sessionId||d.id}">رحلة العميل في المتجر</button>
      </div>
      <div class="fg">
        <div class="fgr"><label>الاسم</label><input id="drName" value="${escHtml(d.name||'')}"></div>
        <div class="fgr"><label>التليفون الأساسي</label><input id="drPhone" dir="ltr" style="text-align:left" value="${escHtml(d.phone||'')}"></div>
        <div class="fgr"><label>تليفون تاني (اختياري)</label><input id="drPhone2" dir="ltr" style="text-align:left" value="${escHtml(d.phone2||'')}"></div>
        <div class="fgr"><label>المحافظة</label><select id="drGov">${draftGovOptions(d.governorate)}</select></div>
        <div class="fgr full"><label>العنوان بالتفصيل</label><input id="drAddr" value="${escHtml(d.detailedAddress||d.address||'')}"></div>
      </div>
      ${d.address&&!d.detailedAddress?`<div style="font-size:12px;color:var(--t3)">العنوان القديم المسجّل: ${escHtml(d.address)}</div>`:''}
      <table style="margin-top:12px"><thead><tr><th>المنتج</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>${lines||'<tr><td colspan="4">—</td></tr>'}</tbody></table>
      <div style="margin-top:8px">إجمالي السلة: <b>${curr(total)}</b> (السعر النهائي بيتأكد وقت التحويل — سعر الموقع وقتها + رسوم التوصيل)</div>
      <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
        ${terminal?'':`<button class="btn btn-p" data-eh-click="convertDraftFromDetail" data-a0="${d.id}">تحويل لطلب حقيقي</button>
        <button class="btn btn-g" data-eh-click="setDraftStatus" data-a0="${d.id}" data-a1="contacted">تم الاتصال</button>
        <button class="btn btn-g" data-eh-click="setDraftStatus" data-a0="${d.id}" data-a1="no-answer">مردش</button>
        <button class="btn btn-g" data-eh-click="markDraftDead" data-a0="${d.id}" style="color:var(--red)">إغلاق كملغاة</button>`}
        <button class="btn btn-g" data-eh-click="deleteDraftCard" data-a0="${d.id}" style="color:var(--red)">حذف</button>
      </div>
      ${terminal?'<div style="font-size:12px;color:var(--t3);margin-top:8px">الطلب ده اتقفل — مينفعش يتعدّل أو يتحوّل تاني.</div>':''}
    </div>`);
  // 1.1.7: themed select (drGov governorate in the draft detail).
  if(window.Menus&&window.Menus.enhanceSelect) window.Menus.enhanceSelect($('drGov'));
}

async function convertDraftFromDetail(id){
  const d=(storeDrafts||[]).find(function(x){return x.id===id;});
  if(!d) return;
  const ok=await confirmAction('العميل أكد الطلب بالتلفون؟ التحويل بيعمل طلب حقيقي وبيحجز المخزون.',{ico:'phone',ok:'أيوه، أكد — حوّل'});
  if(!ok) return;
  const fb=window.StoreFB; if(!fb) return;
  const input={
    id:d.id,
    customerName:($('drName')?.value||'').trim(),
    customerPhone:($('drPhone')?.value||'').trim(),
    customerPhone2:($('drPhone2')?.value||'').trim(),
    governorate:$('drGov')?.value||'',
    detailedAddress:($('drAddr')?.value||'').trim(),
    customerAddress:($('drAddr')?.value||'').trim()
  };
  // 1.1.8 item 16: the same warning before a draft conversion.
  if (typeof buildDraftOrderCandidate === 'function' && typeof checkOrderDuplicate === 'function') {
    const dc = buildDraftOrderCandidate(d, input);
    let dup = null;
    try { dup = await checkOrderDuplicate(dc, fb); } catch (e) { dup = null; }
    if (dup) {
      let go = false;
      try { go = await confirmDuplicateSave(dup); } catch (e) { go = false; }
      if (!go) return;
      input.duplicateOverride = true;
      input.duplicateOf = dup.id;
    }
  }
  try{
    const res=await fb.convertDraft(input);
    if(res&&res.result==='ok'){ toast('تم تحويل الطلب — رقم الطلب #'+String(res.order.id).slice(-6)); if (input.duplicateOverride && res.order && res.order.id && typeof logDuplicateOverride === 'function') { try { logDuplicateOverride(res.order.id, input.duplicateOf); } catch (e) {} } $('mInfo').classList.add('hidden'); nav('orders'); }
    else if(res&&res.result==='ALREADY_CONVERTED'){ toast('الطلب ده اتحوّل قبل كده'); $('mInfo').classList.add('hidden'); }
    else if(res&&res.result==='MOOT'){ toast('العميل طلب من الموقع بنفسه — الطلب الناقص اتقفل','err'); $('mInfo').classList.add('hidden'); }
    else if(res&&res.result==='PRICE_CHANGED'){ toast('السعر اتغيّر في الموقع — راجع السلة وحاول تاني','err'); }
    else if(res&&res.result==='INSUFFICIENT_STOCK'){ toast('المخزون مش كافي — راجع الكميات','err'); }
    else toast('تعذر التحويل','err');
    rIncompleteOrders();
  }catch(e){
    toast(e.message||'تعذر التحويل','err');
  }
}

async function setDraftStatus(id,to){
  const fb=window.StoreFB; if(!fb) return;
  try{
    await fb.updateDraftStatus(id,to);
    toast('تم تحديث الحالة');
    $('mInfo').classList.add('hidden');
    rIncompleteOrders();
  }catch(e){ toast(e.message||'تعذر تحديث الحالة','err'); }
}

// Mark a draft dead ("not ordered") — terminal, but the record
// stays in the list as a visible closed row, unlike Delete which
// removes it. Confirmed first: dead can never convert again.
async function markDraftDead(id){
  const ok=await confirmAction('إغلاق الطلب الناقص ده كملغاة؟ مش هيتحوّل لطلب حقيقي بعد كده، بس هيفضل ظاهر في القايمة كسجل مقفول.',{ico:'trash',ok:'إغلاق كملغاة',danger:true});
  if(!ok) return;
  await setDraftStatus(id,'dead');
}

async function deleteDraftCard(id){
  const ok=await confirmAction('حذف الطلب الناقص ده نهائياً؟',{ico:'trash',ok:'حذف',danger:true});
  if(!ok) return;
  const fb=window.StoreFB; if(!fb) return;
  try{
    await fb.deleteDraft(id);
    toast('تم حذف الطلب الناقص');
    $('mInfo').classList.add('hidden');
    rIncompleteOrders();
  }catch(e){ toast(e.message||'تعذر الحذف','err'); }
}

// Call / WhatsApp from the draft detail. The Electron preload bridge
// (window.api.openExternal — same one the store-site link uses) opens
// tel:/wa.me: links in the system dialer / browser; when it is not
// available the link is copied so it is never a dead button.
function openExternalOrCopy(url,label){
  try{
    if(window.api&&window.api.openExternal){ window.api.openExternal(url); return; }
  }catch(e){
    // 1.1.8 item 20: a failed open must not vanish silently — the
    // diagnostics log carries the reason (label only, never a phone).
    try{ var fb0=window.StoreFB; if(fb0&&typeof fb0.logDiag==='function') fb0.logDiag('openExternal failed for '+label+': '+((e&&e.message)||e)); }catch(_){}
  }
  if(navigator.clipboard) navigator.clipboard.writeText(url).then(function(){ toast('اتنسخ: '+label); },function(err){
    try{ var fb1=window.StoreFB; if(fb1&&typeof fb1.logDiag==='function') fb1.logDiag('openExternal clipboard fallback failed for '+label+': '+((err&&err.message)||err)); }catch(_){}
    toast('تعذر فتح الرابط ونسخه: '+label,'err');
  });
  else toast(label);
}
function draftCall(phone){
  if(!phone) return;
  openExternalOrCopy('tel:'+String(phone).replace(/[^0-9+]/g,''),phone);
}
function draftWhatsApp(phone){
  if(!phone) return;
  const digits=String(phone).replace(/\D/g,'');
  const intl=digits.startsWith('20')?digits:(digits.startsWith('0')?'20'+digits.slice(1):digits);
  openExternalOrCopy('https://wa.me/'+intl,'رابط واتساب: '+phone);
}

async function showJourneyDialog(sessionId){
  const fb=window.StoreFB; if(!fb||!fb.getJourneySummary) return;
  try{
    const j=await fb.getJourneySummary(sessionId);
    if(!j){ toast('مفيش بيانات رحلة مسجلة للعميل ده'); return; }
    const F=window.StoreFBFactory;
    const entries=(j.entries||[]).map(function(e){
      const name=e.productId?draftProdName(e.productId):'—';
      const action=F&&F.journeyActionLabel?F.journeyActionLabel(e.action):(e.action||'');
      const dwell=e.dwellBand||'';
      return `<tr><td>${escHtml(name)}</td><td>${escHtml(action)}</td><td style="text-align:center">${escHtml(dwell)}</td></tr>`;
    }).join('');
    // Total visit time as the dwell band (same tokens as the rows),
    // not raw seconds.
    const totalBand=F&&F.dwellBand?F.dwellBand(j.totalSeconds||0):((j.totalSeconds||0)+' ثانية');
    showInfoModal('رحلة العميل في المتجر',
      `<div style="font-size:13px;line-height:1.9">
        <div>مدة الزيارة: <b>${totalBand}</b>${j.overflowCount?` · +${j.overflowCount} منتج زيادة مش معروضين (الحد 20)`:''}</div>
        <table style="margin-top:12px"><thead><tr><th>المنتج</th><th>الإجراء</th><th>مدة المشاهدة</th></tr></thead><tbody>${entries||'<tr><td colspan="3">—</td></tr>'}</tbody></table>
      </div>`);
  }catch(e){ toast(e.message||'تعذر تحميل الرحلة','err'); }
}

// ════════════════════════════════════════
// PRINT STORE ORDER INVOICE
// Same pattern as printInvoice(): a print window with the invoice
// HTML that calls window.print() on load.
// ════════════════════════════════════════
function printStoreOrder(id){
  const o=storeOrders.find(function(x){return x.id===id;});
  if(!o) return;
  const c=storeCust(o);
  const d=storeDisc(o);
  const co=cfg.companyName||'Store Manager';
  const cur=cfg.currency||'ج.م';
  const rows=(o.items||[]).map(function(item){
    return`<tr><td>${escHtml(item.name||item.productId)}</td><td style="text-align:center">${item.qty||0}</td><td style="text-align:center">${fmt(item.price||0)} ${cur}</td><td style="text-align:center">${fmt(item.subtotal||((item.price||0)*(item.qty||0)))} ${cur}</td></tr>`;
  }).join('')||'';
  const saleSave=o.saleSavings||0;
  const codeSave=(o.discountAmount!=null)?o.discountAmount:(d?d.amount||0:0);
  // The box deducts cleanly: base subtotal (before the sale) −
  // sale savings − code discount + fee = amount due. Legacy
  // orders carry no saleSavings, so the base equals the subtotal.
  const baseSubtotal=(o.subtotal||o.total||0)+saleSave;
  const due=o.amountDue!=null?o.amountDue:(o.total||0);
  const html=`
  <div style="font-family:'Cairo',sans-serif;color:#000;max-width:700px;margin:auto;padding:32px 40px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:32px;border-bottom:2px solid #000;padding-bottom:16px">
      <div><div style="font-size:24px;font-weight:900">${escHtml(co)}</div>
        ${cfg.address?`<div style="font-size:12px;color:#666;margin-top:4px">${escHtml(cfg.address)}</div>`:''}
        ${cfg.phone?`<div style="font-size:12px;color:#666">${escHtml(cfg.phone)}</div>`:''}
      </div>
      <div style="text-align:left">
        <div style="font-size:20px;font-weight:700">فاتورة طلب متجر</div>
        <div style="font-size:13px;color:#666;margin-top:4px">#${String(o.id||'').slice(-8)}</div>
        <div style="font-size:12px;color:#666">${fbDateStr(o.createdAt)}</div>
      </div>
    </div>
    <div style="margin-bottom:24px">
      <div style="font-size:11px;color:#999;margin-bottom:4px">العميل</div>
      <div style="font-size:16px;font-weight:700">${escHtml(c.name||'-')}</div>
      ${c.phone?`<div style="font-size:12px;color:#666">${escHtml(c.phone)}</div>`:''}
      ${c.address?`<div style="font-size:12px;color:#666">${escHtml(c.address)}</div>`:''}
      <div style="font-size:12px;color:#666;margin-top:6px">الحالة: ${STORE_STATUS_LABEL[o.status||'new']||o.status} · الدفع: ${STORE_PAY_LABEL[o.paymentStatus||'cod_pending']} · الشحن: ${escHtml(storeShipName(o.shippingCompanyId))}</div>
      ${o.notes?`<div style="font-size:12px;color:#666">ملاحظات: ${escHtml(o.notes)}</div>`:''}
    </div>
    <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
      <thead><tr style="background:#f5f5f5">
        <th style="padding:10px 14px;text-align:right;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">المنتج</th>
        <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">الكمية</th>
        <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">سعر الوحدة</th>
        <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">الإجمالي</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="display:flex;justify-content:flex-end">
      <div style="background:#f5f5f5;padding:16px 24px;border-radius:12px;min-width:220px">
        <div style="display:flex;justify-content:space-between;gap:40px;font-size:13px;color:#666;margin-bottom:6px"><span>المجموع</span><span>${fmt(baseSubtotal)} ${cur}</span></div>
        ${saleSave>0?`<div style="display:flex;justify-content:space-between;gap:40px;font-size:13px;color:#2e9e5b;margin-bottom:6px"><span>وفّرت من العرض</span><span>- ${fmt(saleSave)} ${cur}</span></div>`:''}
        ${codeSave>0?`<div style="display:flex;justify-content:space-between;gap:40px;font-size:13px;color:#e84545;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid #ddd"><span>خصم الكود${d?' '+escHtml(d.code):''}</span><span>- ${fmt(codeSave)} ${cur}</span></div>`:''}
        ${o.deliveryFee!=null?`<div style="display:flex;justify-content:space-between;gap:40px;font-size:13px;color:#666;margin-bottom:6px"><span>رسوم التوصيل</span><span>${o.deliveryFee===0?'مجاني':fmt(o.deliveryFee)+' '+cur}</span></div>`:''}
        <div style="display:flex;justify-content:space-between;gap:40px;font-size:15px;font-weight:900"><span>المبلغ المستحق</span><span>${fmt(due)} ${cur}</span></div>
      </div>
    </div>
    <div style="margin-top:32px;border-top:1px solid #eee;padding-top:16px"><div style="text-align:center;font-size:11px;color:#bbb">${cfg.invNote||('شكراً لتعاملكم معنا — '+escHtml(co))}</div></div>
  </div>`;
  if(window.SFX&&SFX.print) SFX.print();
  const pw=window.open('','_blank','width=750,height=900');
  if(!pw){ toast('المتصفح منع نافذة الطباعة','err'); return; }
  pw.document.write(`<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8">
    <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap" rel="stylesheet">
    <title>فاتورة طلب #${String(o.id||'').slice(-8)}</title>
    <style>body{margin:0;background:#fff}@media print{body{margin:0}}</style>
    </head><body>${html}</body></html>`);
  pw.document.close();
  printWindowAfterLoad(pw);
}

// ════════════════════════════════════════
// PRINT WAYBILL (بوليصة شحن) — approved shape, 2nd revision 2026-11-27.
// printWaybill() opens an editable preview (same printStoreOrder
// window pattern for the actual print); the customer address, phones,
// governorate, shipping company and notes are contenteditable in the
// preview, and doPrintWaybill() reads the edited values before
// printing. Pure data + HTML live in waybill.js (window.Waybill).
// ════════════════════════════════════════
function printWaybill(id){
  if(!window.Waybill){ toast('ملف البوليصة مش متحمل','err'); return; }
  const o=storeOrders.find(function(x){return x.id===id;});
  if(!o) return;
  const d=Waybill.buildWaybillData(o, storeShipName(o.shippingCompanyId), {
    dateStr: fbDateStr(o.createdAt),
    govName: (typeof draftGovName==='function'?draftGovName(o.governorate):o.governorate),
    currency: cfg.currency||'ج.م'
  });
  showInfoModal('بوليصة شحن #'+d.orderNo,
    Waybill.waybillSheetHtml(d, true) +
    `<div style="display:flex;gap:8px;margin-top:6px;justify-content:center;flex-wrap:wrap">
      <button class="btn btn-p" data-eh-click="doPrintWaybill" data-a0="${o.id}">${icOrDot('printer')} طباعة البوليصة</button>
    </div>
    <div style="text-align:center;font-size:11px;color:var(--t3);margin-top:8px">اضغط على أي خانة بخط برتقالي متقطع عشان تعدّلها قبل الطباعة — العنوان والأرقام وشركة الشحن والملاحظات.</div>`);
}
function doPrintWaybill(id){
  if(!window.Waybill) return;
  const o=storeOrders.find(function(x){return x.id===id;});
  if(!o) return;
  // Read the (possibly edited) preview fields; fall back to the
  // order's own data for anything the preview doesn't carry.
  const sheet=$('wbSheet');
  const get=function(k){
    const el=sheet&&sheet.querySelector('[data-wb="'+k+'"]');
    const v=el?el.textContent.trim():'';
    return (v==='—'||v==='')?null:v;
  };
  // Notes keep their raw text: clearing them in the preview must
  // print blank, not fall back to the order's notes.
  const getRaw=function(k){
    const el=sheet&&sheet.querySelector('[data-wb="'+k+'"]');
    return el?el.textContent.trim():null;
  };
  const d=Waybill.buildWaybillData(o, storeShipName(o.shippingCompanyId), {
    dateStr: fbDateStr(o.createdAt),
    govName: (typeof draftGovName==='function'?draftGovName(o.governorate):o.governorate),
    currency: cfg.currency||'ج.م',
    name: get('name'), governorate: get('governorate'), address: get('address'),
    phone: get('phone'), phone2: get('phone2'), shipco: get('shipco'), notes: getRaw('notes')
  });
  if(window.SFX&&SFX.print) SFX.print();
  const pw=window.open('','_blank','width=750,height=900');
  if(!pw){ toast('المتصفح منع نافذة الطباعة','err'); return; }
  pw.document.write(Waybill.waybillPrintDoc(d));
  pw.document.close();
  printWindowAfterLoad(pw);
  $('mInfo').classList.add('hidden');
}
// ════════════════════════════════════════
// RECONCILIATION VIEW
// One row per live order: projected (counted in the reports), excluded
// with its reason (cancelled/expired), or failed (quarantine). If the
// row count here does not equal the live order count, something was
// dropped — that is the point of the view.
// ════════════════════════════════════════
function showReconciliation(){
  if(typeof buildReconciliation!=='function'){ toast('المطابقة غير متاحة','err'); return; }
  var rec=buildReconciliation();
  var stateLbl={projected:'مسقطة', excluded:'مستبعدة', failed:'فاشلة'};
  var rows=rec.rows.map(function(r){
    return '<tr><td><span class="ci">#'+escHtml(String(r.orderId||'').slice(-6))+'</span></td>'
      +'<td>'+escHtml(r.customer||'-')+'</td>'
      +'<td class="mn-t mg">'+curr(r.amount||0)+'</td>'
      +'<td>'+(stateLbl[r.state]||r.state)+(r.reason?' <span style="font-size:11px;color:var(--t3)">('+escHtml(r.reason)+')</span>':'')+'</td></tr>';
  }).join('')||'<tr><td colspan="4" style="text-align:center;color:var(--t3)">لا توجد طلبات</td></tr>';
  showInfoModal('مطابقة الطلبات — كل طلب مسقط أو مستبعد أو فاشل',
    '<div style="font-size:13px;color:var(--t2);margin-bottom:10px">المطابقة: '+rec.counts.projected+' مسقطة · '+rec.counts.excluded+' مستبعدة · '+rec.counts.failed+' فاشلة — من أصل '+rec.total+' طلب. أي طلب مش موجود هنا يبقى ضايع.</div>'
    +'<table><thead><tr><th>الطلب</th><th>العميل</th><th>المبلغ</th><th>الحالة</th></tr></thead><tbody>'+rows+'</tbody></table>');
}

// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.orders = {
  getOrderStatus,
  statusPill,
  updatePendBadge,
  render: rOrders,
  openOrderM,
  fillOrderAddress,
  fillShipCoSelect,
  addOrderItemRow,
  updOrderItemPrice,
  updOrderItemsTotal,
  filterSalesByCustomer,
  fillOrderFromSale,
  editOrder,
  toggleDelayFields,
  markDelivered,
  saveOrder,
  saveStoreOrder,
  deleteOrder: delOrder,
  setOrdersSource,
  renderStoreOrders: rStoreOrders,
  setStoreOrderStatus,
  setStoreOrderPayment,
  reopenStoreOrder,
  approveReturnRequestUI,
  rejectReturnRequestUI,
  withdrawReturnRequestUI,
  setStoreOrderStatusFromDetail,
  setStoreOrderPaymentFromDetail,
  showStoreOrderDetail,
  renderStoreFeedback: rStoreFeedback,
  deleteFeedbackCard,
  draftGovName,
  draftScore,
  draftIsCallable,
  draftCartTotal,
  draftAvail,
  draftProdName,
  updateDraftBadge,
  renderIncompleteOrders: rIncompleteOrders,
  draftGovOptions,
  showDraftDetail,
  convertDraftFromDetail,
  setDraftStatus,
  markDraftDead,
  deleteDraftCard,
  openExternalOrCopy,
  draftCall,
  draftWhatsApp,
  showJourneyDialog,
  printStoreOrder,
  printWaybill,
  doPrintWaybill,
  showReconciliation,
};
