// Store Manager 1.1.6 — customers (Step 0 split from index.html; no behavior change).
// Customers: local customers + store-customer derivation.
globalThis.App = globalThis.App || {};

// ════════════════════════════════════════
// CUSTOMERS
// ════════════════════════════════════════
function rCusts(){
  const q=($('custSearch')?.value||'').toLowerCase();
  const list=customers.filter(c=>!q||c.name?.toLowerCase().includes(q)||c.phone?.includes(q)||c.email?.toLowerCase().includes(q));
  // Phone-derived store customers (latest non-cancelled
  // order wins) merge into the same list, marked as store customers
  // and read-only — their data lives on the order document, so the
  // eye opens the source order; nothing is copied locally.
  const derived=(typeof deriveCustomers==='function')
    ? deriveCustomers(customers, (typeof storeOrders!=='undefined')?storeOrders:[]).filter(c=>!q||c.name?.toLowerCase().includes(q)||c.phone?.includes(q)||c.email?.toLowerCase().includes(q))
    : [];
  // Cancelled-order store customers (B3): not in the local CRUD — they
  // are listed so they are never dropped, with a dash for any missing
  // field. The row is editable through its source order: the eye opens
  // the order detail (status + payment controls) and the undo reopens
  // the cancelled order (audited 'order_status' write). The customer
  // data itself lives on the order document, so it is edited there —
  // never copied into the local customers file.
  const storeList=cancelledStoreCustomers().filter(c=>!q||c.name?.toLowerCase().includes(q)||c.phone?.includes(q)||c.email?.toLowerCase().includes(q));
  const localHtml=list.map((c,i)=>`<tr data-id="${c.id}"><td class="ci">${i+1}</td><td style="font-weight:700;cursor:pointer" data-eh-click="openCustomerProfile" data-a0="local:${c.id}" data-field="name" class="qe-cell" title="اضغط لعرض ملف العميل">${c.name}</td><td data-field="phone" class="qe-cell" title="دبل كليك للتعديل">${c.phone||'-'}</td><td data-field="email" class="qe-cell" title="دبل كليك للتعديل">${c.email||'-'}</td><td>${c.address||'-'}</td><td><div class="row-acts"><button class="ra edit" data-eh-click="editCust" data-a0="${c.id}">${icOrDot('edit')}</button><button class="ra del" data-eh-click="delCust" data-a0="${c.id}">${icOrDot('trash')}</button></div></td></tr>`).join('');
  const derivedHtml=derived.map((c,i)=>`<tr><td class="ci">${list.length+i+1}</td><td style="font-weight:700;cursor:pointer" data-eh-click="openCustomerProfile" data-a0="${c.id}" title="اضغط لعرض ملف العميل">${c.name||'—'} <span class="bx bx-b" style="font-size:9px">متجر</span></td><td>${c.phone||'—'}</td><td>${c.email||'—'}</td><td>${c.address||'—'}</td><td><div class="row-acts"><button class="ra view" data-eh-click="showStoreOrderDetail" data-a0="${c.orderId}" title="عرض الطلب">${icOrDot('eye')}</button></div></td></tr>`).join('');
  const storeHtml=storeList.map((c,i)=>{
    // 1.1.9 item 2 (J1/M5): the undo button is not drawn at all for
    // a cancelled-from-returned order — the return is terminal. The
    // row builder resolves the order from storeOrders and checks it
    // with the same canReopenOrder helper as the three selects.
    var _co=null;
    try{ _co=(typeof storeOrders!=='undefined'?storeOrders.find(function(x){return x&&x.id===c.orderId;}):null)||null; }catch(e){ _co=null; }
    var _canReopen=_co?((typeof canReopenOrder==='function')?canReopenOrder(_co):!_co.cancelledFromReturned):true;
    return `<tr><td class="ci">${list.length+derived.length+i+1}</td><td style="font-weight:700;cursor:pointer" data-eh-click="openCustomerProfile" data-a0="${c.orderId?('store:'+storeCustKey(c)):''}" title="اضغط لعرض ملف العميل">${c.name||'—'} <span class="bx bx-b" style="font-size:9px">متجر · طلب ملغي</span></td><td>${c.phone||'—'}</td><td>${c.email||'—'}</td><td>${c.address||'—'}</td><td><div class="row-acts"><button class="ra view" data-eh-click="showStoreOrderDetail" data-a0="${c.orderId}" title="عرض الطلب">${icOrDot('eye')}</button>${_canReopen?`<button class="ra edit" data-eh-click="reopenStoreOrder" data-a0="${c.orderId}" title="إعادة فتح الطلب">${icOrDot('undo')}</button>`:''}</div></td></tr>`;
  }).join('');
  $('cList').innerHTML=(list.length||derived.length||storeList.length)?(localHtml+derivedHtml+storeHtml):'<tr><td colspan="6">'+es(icOrDot('users'),q?'لا توجد نتائج':'لا يوجد عملاء بعد')+'</td></tr>';
  requestAnimationFrame(initQuickEdits);
}
function openCustM(){['cId','cNm','cPh','cEm','cAd','cNt'].forEach(id=>$(id).value='');$('mCustT').textContent='إضافة عميل';$('mCust').classList.remove('hidden');}
function editCust(id){const c=customers.find(x=>x.id===id);if(!c)return;$('cId').value=c.id;$('cNm').value=c.name||'';$('cPh').value=c.phone||'';$('cEm').value=c.email||'';$('cAd').value=c.address||'';$('cNt').value=c.notes||'';$('mCustT').textContent='تعديل العميل';$('mCust').classList.remove('hidden');}
async function saveCust(){const nm=$('cNm').value.trim();if(!nm){toast('اسم العميل مطلوب','err');return;}const c={id:$('cId').value||null,name:nm,phone:$('cPh').value,email:$('cEm').value,address:$('cAd').value,notes:$('cNt').value};let sv=window.api?await window.api.saveCustomer(c):{...c,id:c.id||uid()};const i=customers.findIndex(x=>x.id===sv.id);if(i!==-1)customers[i]=sv;else customers.push(sv);closeM('mCust');rCusts();saveAll();SFX.success();toast('تم حفظ العميل');}
async function delCust(id){const ok=await confirmAction('هل تريد حذف هذا العميل؟',{ico:'trash',ok:'حذف',danger:true});if(!ok)return;if(window.api)await window.api.deleteCustomer(id);customers=customers.filter(c=>c.id!==id);rCusts();saveAll();toast('تم الحذف');}
// Firestore Timestamp / ISO string / number  Date (or null).
function fbDate(v){
  if(!v) return null;
  if(v.toDate) { try{ return v.toDate(); }catch(e){ return null; } }
  if(typeof v==='object'&&typeof v.seconds==='number') return new Date(v.seconds*1000);
  const d=new Date(v);
  return isNaN(d)?null:d;
}
function fbDateStr(v){const d=fbDate(v);return d?d.toLocaleDateString('en-US',{year:'numeric',month:'2-digit',day:'2-digit'}):'-';}
function storeShipName(id){const s=storeShipping.find(x=>x.id===id);return s?(s.name||id):(id||'-');}
function storeInvAvail(pid){const inv=storeInventoryMap[pid];return inv?Math.max(0,(inv.stock||0)-(inv.reserved||0)):null;}
// New (§1) orders carry flat customerName/Phone/Address; older
// orders carry a nested customer block. Pre-removal orders may
// still carry a discount{code,percent,amount} from a promo code
// that was applied back then — storeDisc() reads it only so those
// old orders still render their real totals; no new order has one.
function storeCust(o){
  if(!o) return {name:'',phone:'',email:'',address:''};
  if(o.customer) return {name:o.customer.name||'',phone:o.customer.phone||'',email:o.customer.email||'',address:o.customer.address||''};
  return {name:o.customerName||'',phone:o.customerPhone||'',email:o.customerEmail||'',address:o.customerAddress||''};
}
function storeDisc(o){
  if(!o) return null;
  if(o.discount&&o.discount.code) return {code:o.discount.code,percent:o.discount.percent||0,amount:o.discount.amount||0};
  if(o.discountCode) return {code:o.discountCode,percent:o.discountPercent||0,amount:o.discountAmount||0};
  return null;
}

// ---- Store customers merged into the dashboard + customers list (B3) ----
// A store order's customer is {name, phone, email, address}. Local
// customers win on duplicates (same phone, else same name); a
// cancelled-order customer that matches nothing local is listed as a
// store customer (read-only, source 'store'). Missing fields render
// as a dash where the row is built.
// The shared phone key. Accepts a customer object
// ({phone, name}) or a bare phone string. Phones canonicalise
// through normalizePhone (projection.js: Egyptian mobiles to the
// 12-digit 20-form, so 015… / +20… / 155… merge to one key); a
// customer with no phone keys by lowercase name. The key is computed,
// never stored, so changing the rule re-keys both sides consistently.
function storeCustKey(c){
  var ph='', nm='';
  if(typeof c==='string'){
    ph=(typeof normalizePhone==='function')?normalizePhone(c):String(c).replace(/\D/g,'');
  }else if(c){
    ph=(typeof normalizePhone==='function')?normalizePhone(c.phone||''):String(c.phone||'').replace(/\D/g,'');
    nm=String(c.name||'').trim().toLowerCase();
  }
  if(ph) return 'ph:'+ph;
  return nm?'nm:'+nm:'';
}
function cancelledStoreCustomers(){
  const seen={};
  customers.forEach(function(c){ const k=storeCustKey(c); if(k) seen[k]=true; });
  // A phone that already has a live (non-cancelled)
  // order is listed once, as a derived customer — the cancelled-order
  // row must not duplicate it.
  if(typeof deriveCustomers==='function'&&typeof storeOrders!=='undefined'){
    try{
      deriveCustomers(customers, storeOrders).forEach(function(c){ const k=storeCustKey(c); if(k) seen[k]=true; });
    }catch(e){ /* derivation is best-effort here; rCusts still lists */ }
  }
  const out=[];
  storeOrders.forEach(function(o){
    if((o.status||'new')!=='cancelled') return;
    const c=storeCust(o);
    const cust={name:c.name||'',phone:c.phone||'',email:c.email||'',address:c.address||'',source:'store',orderId:o.id||''};
    const k=storeCustKey(cust);
    if(k&&seen[k]) return;
    if(k) seen[k]=true;
    out.push(cust);
  });
  return out;
}

function openCustHistory(custId){
  // 1.1.8 item 19: the old local-only history opens the unified
  // profile instead — it also accepts store keys ('store:ph:...'),
  // which the old history could never open.
  if(typeof openCustomerProfile==='function'){
    if(!custId||custId==='cash'||custId===''){toast('لا يوجد عميل محدد','err');return;}
    openCustomerProfile(String(custId).indexOf('store:')===0?custId:'local:'+custId);
    return;
  }
  if(!custId||custId==='cash'||custId===''){toast('لا يوجد عميل محدد','err');return;}
  const c=customers.find(x=>x.id===custId);
  if(!c){toast('العميل غير موجود','err');return;}
  const custSales=[...sales].filter(s=>s.customerId===custId).sort((a,b)=>new Date(b.date)-new Date(a.date));
  const totalRev=custSales.reduce((a,s)=>a+(s.total||0),0);
  const totalPaid=custSales.reduce((a,s)=>a+(s.payStatus==='paid'?s.total:s.payStatus==='partial'?(s.partialAmt||0):0),0);
  const totalDebt=totalRev-totalPaid;
  const payLbl={paid:'<span class="bx bx-g">'+ic('check')+'مدفوع</span>',partial:'<span class="bx bx-o"><span class="dot dot-o"></span> جزئي</span>',unpaid:'<span class="bx bx-r"><span class="dot dot-r"></span> آجل</span>'};
  $('mCustHisT').textContent='تاريخ'+c.name;
  $('mCustHisStats').innerHTML=`
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:16px">
      <div class="pr-c"><div class="pr-l">${icOrDot('receipt')} عدد الفواتير</div><div class="pr-v up" style="font-size:22px">${custSales.length}</div></div>
      <div class="pr-c"><div class="pr-l">${icOrDot('money')} إجمالي المشتريات</div><div class="pr-v up" style="font-size:18px">${curr(totalRev)}</div></div>
      <div class="pr-c"><div class="pr-l">${icOrDot('dot-r')} الديون المتبقية</div><div class="pr-v ${totalDebt>0?'dn':'up'}" style="font-size:18px">${curr(totalDebt)}</div></div>
    </div>`;
  $('mCustHisList').innerHTML=custSales.length?custSales.map(s=>`<tr>
    <td><span class="ci">${getInvDisplay(s.id,s.invNum)}</span></td>
    <td>${fdt(s.date)}</td>
    <td>${s.items?.length||0} صنف</td>
    <td class="mn-t mg">${curr(s.total)}</td>
    <td>${payLbl[s.payStatus||'paid']}</td>
    <td><button class="ra view" data-eh-click="printInvoice" data-a0="${s.id}" data-a1="sale" title="طباعة">${icOrDot('printer')}</button></td>
  </tr>`).join(''):'<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--t3)">لا توجد فواتير</td></tr>';
  $('mCustHis').classList.remove('hidden');
}
// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.customers = {
  render: rCusts,
  openCustomer: openCustM,
  editCustomer: editCust,
  saveCustomer: saveCust,
  deleteCustomer: delCust,
  formatFbDate: fbDate,
  formatFbDateStr: fbDateStr,
  storeShipName,
  storeInventoryAvailable: storeInvAvail,
  storeCustomer: storeCust,
  storeDiscount: storeDisc,
  storeCustomerKey: storeCustKey,
  cancelledStoreCustomers,
  openCustomerHistory: openCustHistory,
  openCustomerProfile: function (key) { if (typeof openCustomerProfile === 'function') return openCustomerProfile(key); return null; },
};
