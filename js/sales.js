// Store Manager 1.1.6 — sales (Step 0 split from index.html; no behavior change).
// Sales: invoices, dashboard, profit/reports, purchases, suppliers, returns, expenses, quotes.
globalThis.App = globalThis.App || {};

// ════════════════════════════════════════
// DASHBOARD
// ════════════════════════════════════════
function rDash(){
  $('dDate').textContent=new Date().toLocaleDateString('en-US',{weekday:'long',year:'numeric',month:'long',day:'numeric'});
  // The dashboard reads the unified feed (local manual
  // sales + projected website orders), never the local arrays alone.
  const feed=(typeof buildUnifiedFeed==='function')?buildUnifiedFeed():{sales:sales,customers:customers,products:products};
  const uSales=feed.sales;
  // Surface projection failures — the quarantine badge
  // appears in the dashboard header whenever an order failed to
  // project. AFTER the feed build: the projection is what fills the
  // ledger, so a badge call before it would always see it empty.
  try{ if(typeof renderQuarantineBadge==='function') renderQuarantineBadge(); }catch(e){}
  // 1.1.8 item 9b (D1/D2): every money figure here comes from
  // js/money.js — revenue is COLLECTED only (local paid / partialAmt,
  // store delivered AND cod_paid). Credit is a debt, never revenue.
  // "Collected today" (C3) is dated by the COLLECTION day
  // (deliveredAt for store, date for local) — the same day the
  // day-close report uses — not by the order's creation day.
  const todayStr=td();
  const ts=collectedRevenue(uSales,{from:todayStr,to:todayStr},{byCollectionDay:true}).amount;
  const rev=collectedRevenue(uSales).amount;
  const creditToday=newCredit(uSales,{from:todayStr,to:todayStr}).amount;
  // COGS = stamped unitCost only (money.js) — a projected line with
  // no stamped unitCost contributes 0, never an invented cost; the
  // missing-cost count lives on the feed.
  const _cogs=cogsFor(uSales,products);
  // مرتجعات المبيعات تقلل الإيراد، مرتجعات المشتريات تقلل التكلفة
  const _retSaleAmt=returns.filter(r=>r.returnType==='sale').reduce((a,r)=>a+(r.total||0),0);
  const _retPurchAmt=returns.filter(r=>r.returnType==='purchase').reduce((a,r)=>a+(r.total||0),0);
  const netRev=rev-_retSaleAmt;
  const netCogs=Math.max(0,_cogs-_retPurchAmt);
  const exp=expenses.reduce((a,e)=>a+(parseFloat(e.amount)||0),0);
  const pr=netRev-netCogs-exp;
  const ls=feed.products.filter(p=>(p.stock||0)<=(cfg.lowStockLimit||5));
  const late=orders.filter(o=>getOrderStatus(o)==='late').length;

  // last 30 days vs previous 30 days comparison
  const now=new Date(),d30=new Date(now);d30.setDate(d30.getDate()-30);
  const d60=new Date(now);d60.setDate(d60.getDate()-60);
  const k30=d30.toISOString().split('T')[0],k60=d60.toISOString().split('T')[0],kNow=now.toISOString().split('T')[0];
  const k30Prev=new Date(d30);k30Prev.setDate(k30Prev.getDate()-1);
  const k30PrevStr=k30Prev.toISOString().split('T')[0];
  const cur30=collectedRevenue(uSales,{from:k30,to:kNow}).amount;
  const prev30=collectedRevenue(uSales,{from:k60,to:k30PrevStr}).amount;
  const cmpPct=(ref,cur)=>{
    if(!ref&&!cur) return {pct:0,cls:'eq',arrow:'—'};
    if(!ref) return {pct:100,cls:'up',arrow:ic('arrowUp')};
    const p=Math.round(((cur-ref)/ref)*100);
    return {pct:Math.abs(p),cls:p>0?'up':p<0?'dn':'eq',arrow:p>0?ic('arrowUp'):p<0?ic('arrowDown'):'—'};
  };
  const cRev=cmpPct(prev30,cur30);
  const prevProds=products.length; // static comparison placeholder

  // حساب الديون — نفس دالة صفحة الديون (js/money.js
  // buildDebtGroups): الفيد هو مصدر الإجمالي، وصفوف COD مدخل
  // مصالحة (المدفوع الجزئي + الشطب) مش مصدر تاني — كارت اللوحة
  // وصفحة الديون رقم واحد (S2).
  const _debtGroups=buildDebtGroups(uSales,(typeof syncCodDebts==='function')?syncCodDebts(feed):[],{today:todayStr,graceDays:debtGraceDaysOf(cfg),customerFor:localCustomerFor});
  const totalDebt=_debtGroups.total;
  const debtCount=_debtGroups.count;
  // The net-profit card is cost-derived (net =
  // revenue - COGS - expenses) — without cost.view it is a dash,
  // value, sign and colour class alike (the sign alone would bound
  // the cost). Revenue, expenses and counts still show. The card
  // still navigates to the profits page, whose figures are gated
  // the same way, so it is not a dead button.
  const showCost = canSeeCost();
  const _netCard = showCost
    ? `<div class="sc ${pr>=0?'co':'cr'}" data-eh-click="nav" data-a0="profits" style="cursor:pointer"><div class="sc-iw">${icOrDot('money')}</div><div class="sc-v ${pr>=0?'mo2':'mr'}" data-count="${Math.abs(pr)}" data-prefix="${pr<0?'-':''}" data-suffix=" ${cfg.currency||'ج.م'}">0</div><div class="sc-l">${t('stat_net_profit')}</div><div class="sc-bar"></div></div>`
    : `<div class="sc" data-eh-click="nav" data-a0="profits" style="cursor:pointer"><div class="sc-iw">${icOrDot('money')}</div><div class="sc-v">—</div><div class="sc-l">${t('stat_net_profit')}</div><div class="sc-bar"></div></div>`;
  $('dStats').innerHTML=`
    <div class="sc cb" data-eh-click="nav" data-a0="sales" style="cursor:pointer"><div class="sc-iw">${icOrDot('cart')}</div><div class="sc-v" data-count="${ts}" data-prefix="" data-suffix=" ${cfg.currency||'ج.م'}">0</div><div class="sc-l">${t('stat_collected_today')}</div>${creditToday>0?`<div class="sc-cmp dn">آجل اليوم: ${curr(creditToday)}</div>`:''}<div class="sc-bar"></div></div>
    <div class="sc cg" data-eh-click="nav" data-a0="sales" style="cursor:pointer"><div class="sc-iw">${icOrDot('money')}</div><div class="sc-v" data-count="${rev}" data-prefix="" data-suffix=" ${cfg.currency||'ج.م'}">0</div><div class="sc-l">${t('stat_total_rev')}</div><div class="sc-cmp ${cRev.cls}">${cRev.arrow} ${cRev.pct}% vs 30 ${isArabic?'يوم سابق':'days ago'}</div><div class="sc-bar"></div></div>
    ${_netCard}
    <div class="sc ${totalDebt>0?'cr':'cg'}" data-eh-click="nav" data-a0="debts" style="cursor:pointer"><div class="sc-iw">${icOrDot('dot-r')}</div><div class="sc-v ${totalDebt>0?'mr':'mg'}" data-count="${totalDebt}" data-prefix="" data-suffix=" ${cfg.currency||'ج.م'}">0</div><div class="sc-l">الديون المستحقة</div>${totalDebt>0?`<div class="sc-cmp dn">${debtCount} فاتورة آجلة</div>`:''}<div class="sc-bar"></div></div>
    <div class="sc cp" data-eh-click="nav" data-a0="inventory" style="cursor:pointer"><div class="sc-iw">${icOrDot('box')}</div><div class="sc-v" data-count="${feed.products.length}" data-prefix="" data-suffix="">0</div><div class="sc-l">${t('stat_products')}</div><div class="sc-bar"></div></div>
    <div class="sc ${late>0?'cr':'cg'}" data-eh-click="nav" data-a0="orders" style="cursor:pointer"><div class="sc-iw">${icOrDot('truck')}</div><div class="sc-v ${late>0?'mr':'mg'}" data-count="${late}" data-prefix="" data-suffix="${late>0?' '+t('stat_late'):' '+t('stat_updated')}">0</div><div class="sc-l">${t('stat_delivery')}</div><div class="sc-bar"></div></div>
    <div class="sc cn" data-eh-click="nav" data-a0="customers" style="cursor:pointer"><div class="sc-iw">${icOrDot('users')}</div><div class="sc-v" data-count="${feed.customers.length+cancelledStoreCustomers().length}" data-prefix="" data-suffix="">0</div><div class="sc-l">${t('stat_customers')}</div><div class="sc-bar"></div></div>`;
  // animate counters
  animateCounters();
  $('lsList').innerHTML=ls.length?ls.map(p=>`<div class="ls-i"><div class="ls-n"><span class="sd sd-r"></span>${p.name}</div><span class="bx bx-r">${p.stock||0} ${p.unit||t('unit_piece')}</span></div>`).join(''):es(icOrDot('check'),t('stock_ok'));
  // smooth curve chart — collected revenue only (1.1.8 item 9b).
  const days=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const k=d.toISOString().split('T')[0];days.push({l:d.toLocaleDateString(isArabic?'ar-EG':'en-US',{weekday:'short'}),v:collectedRevenue(uSales,{from:k,to:k}).amount});}
  drawCurveChart('sCh', days);
  // delivery today — local orders + store orders due today
  const todayOrds=orders.filter(o=>o.dueDate===td());
  const todayStore=storeOrders.filter(o=>o.dueDate===td());
  const todayHtml=todayOrds.map(o=>{const c=customers.find(x=>x.id===o.customerId);return`<div class="ls-i"><div class="ls-n">${c?.name||o.customerName||'-'}</div>${statusPill(o)}</div>`;}).join('')
    +todayStore.map(o=>{const st=o.status||'new';return`<div class="ls-i"><div class="ls-n">${(o.customer&&o.customer.name)||'-'} <span class="bx bx-b" style="font-size:9px">متجر</span></div><span class="ds ${STORE_STATUS_CLASS[st]||'ds-pend'}"><span class="ds-dot"></span>${STORE_STATUS_LABEL[st]||st}</span></div>`;}).join('');
  $('dDelivery').innerHTML=(todayOrds.length||todayStore.length)?todayHtml:es(icOrDot('box'),t('no_deliveries_today'));
  // delivery rate — local orders + live (non-cancelled) store orders
  const total=orders.length+storeOrders.filter(o=>o.status!=='cancelled'&&o.status!=='expired'&&o.status!=='returned').length;
  const delivered=orders.filter(o=>o.status==='delivered').length+storeOrders.filter(o=>o.status==='delivered').length;
  const rate=total?Math.round((delivered/total)*100):0;
  $('dDeliveryRate').innerHTML=`<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><span style="font-size:14px;font-weight:700;color:var(--t2)">${t('delivery_rate_lbl')}</span><span style="font-size:28px;font-weight:900;font-family:'JetBrains Mono',monospace;color:${rate>=70?'var(--grn)':rate>=40?'var(--goldtx)':'var(--red)'}">${rate}%</span></div><div class="progress-wrap"><div class="progress-bar" style="width:${rate}%"></div></div><div style="display:flex;justify-content:space-between;margin-top:8px;font-size:11px;color:var(--t3)"><span>${icOrDot('check')} ${t('delivered_lbl')}: ${delivered}</span><span>${icOrDot('box')} ${t('total_lbl')}: ${total}</span></div>`;
  // recent sales — unified feed, projected rows marked as store sales
  const rec=[...uSales].sort((a,b)=>new Date(b.date)-new Date(a.date)).slice(0,8);
  $('rSales').innerHTML=rec.length?rec.map(s=>{const c=customers.find(x=>x.id===s.customerId);return`<tr><td><span class="ci">#${s.source==='store'?String(s.orderId||'').slice(-6):s.id?.slice(-6)}</span></td><td style="font-weight:600">${c?.name||s.customerName||t('cash')}${s.source==='store'?' <span class="bx bx-b" style="font-size:9px">متجر</span>':''}</td><td>${fdt(s.date)}</td><td class="mn-t mg">${curr(s.total)}</td><td><span class="bx bx-g">${icOrDot('check')} ${t('completed')}</span></td></tr>`;}).join(''):`<tr><td colspan="5" style="text-align:center;padding:30px;color:var(--t3)">${t('no_sales_yet')}</td></tr>`;
  // top 5 customers — one unified feed (the old per-source merges are
  // gone: projected sales carry customerId 'store:<key>' and their
  // amountDue as total, so one loop covers both sources). Amounts are
  // collected only (1.1.8 item 9b).
  const custTotals={};
  const custNames={};
  uSales.forEach(s=>{if(!s.customerId) return; const a=saleCollectedAmount(s); if(!a) return; custTotals[s.customerId]=(custTotals[s.customerId]||0)+a; if(s.customerName) custNames[s.customerId]=s.customerName;});
  const top5=Object.entries(custTotals).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const maxT=top5[0]?.[1]||1;
  $('dTopCusts').innerHTML=top5.length?top5.map(([cid,amt],i)=>{
    const c=customers.find(x=>x.id===cid);
    const pct=Math.round((amt/maxT)*100);
    const rankCls=i===0?' gold':i===1?' silver':i===2?' bronze':'';
    return`<div style="display:flex;align-items:center;gap:10px;padding:8px 16px">
      <span class="rank-badge${rankCls}">${i+1}</span>
      <div style="flex:1">
        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600;margin-bottom:4px">
          <span>${c?.name||custNames[cid]||'عميل محذوف'}</span>
          <span style="color:var(--grn)">${curr(amt)}</span>
        </div>
        <div style="height:5px;background:var(--bg3);border-radius:3px">
          <div style="height:100%;width:${pct}%;background:linear-gradient(90deg,var(--acc),var(--grn));border-radius:3px;transition:.6s ease"></div>
        </div>
      </div>
    </div>`;
  }).join(''):es(icOrDot('users'),'لا توجد بيانات');

  // 3-month comparison bars
  const months3=[];
  for(let i=2;i>=0;i--){
    const d=new Date(); d.setMonth(d.getMonth()-i);
    const mStr=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    const mName=d.toLocaleDateString('ar-EG',{month:'long'});
    const mRev=collectedRevenue(uSales.filter(s=>s.date?.startsWith(mStr))).amount;
    const mExp=expenses.filter(e=>e.date?.startsWith(mStr)).reduce((a,e)=>a+(parseFloat(e.amount)||0),0);
    months3.push({mName,mRev,mExp});
  }
  const maxMV=Math.max(...months3.map(m=>Math.max(m.mRev,m.mExp)),1);
  $('dMonthComp').innerHTML=`
    <div style="display:flex;gap:16px;align-items:flex-end;height:120px;margin-bottom:8px">
      ${months3.map(m=>`
        <div style="flex:1;display:flex;flex-direction:column;gap:4px;align-items:center">
          <div style="width:100%;display:flex;gap:3px;align-items:flex-end;height:90px">
            <div style="flex:1;background:var(--grn);border-radius:4px 4px 0 0;height:${Math.round((m.mRev/maxMV)*90)}px;opacity:.85;transition:.6s ease" title="إيرادات: ${curr(m.mRev)}"></div>
            <div style="flex:1;background:var(--red);border-radius:4px 4px 0 0;height:${Math.round((m.mExp/maxMV)*90)}px;opacity:.7;transition:.6s ease" title="مصروفات: ${curr(m.mExp)}"></div>
          </div>
          <div style="font-size:11px;color:var(--t3);text-align:center">${m.mName}</div>
        </div>`).join('')}
    </div>
    <div style="display:flex;gap:16px;justify-content:center">
      <span style="font-size:11px;color:var(--t3)"><span style="display:inline-block;width:10px;height:10px;background:var(--grn);border-radius:2px;margin-left:4px"></span>إيرادات</span>
      <span style="font-size:11px;color:var(--t3)"><span style="display:inline-block;width:10px;height:10px;background:var(--red);border-radius:2px;margin-left:4px"></span>مصروفات</span>
    </div>`;

  // store orders on the dashboard (B3): full data, live from Firestore
  renderStoreDash();
  // build smart notifications after rendering
  buildNotifs();
  // sparklines + drag-drop after DOM update
  requestAnimationFrame(()=>{ addSparklines(); initDragDrop(); });
}

// Store orders on the dashboard (B3): the newest store orders with
// their full data (customer, items, total, status, payment, date),
// plus a small strip of store totals. Re-runs on every store-orders
// update; shows "غير متصل" until the store signs in.
function renderStoreDash(){
  const body=$('dStoreOrders'); if(!body) return;
  const countEl=$('storeDashCount'), statsEl=$('dStoreStats');
  if(!window.StoreFB||!window.StoreFB.state.connected){
    if(countEl) countEl.textContent='غير متصل';
    if(statsEl) statsEl.innerHTML='';
    body.innerHTML=`<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--t3)">سجّل دخول المتجر من شاشة الدخول عشان تشوف طلباته هنا.</td></tr>`;
    return;
  }
  const total=storeOrders.length;
  const del=storeOrders.filter(o=>o.status==='delivered').length;
  const canc=storeOrders.filter(o=>o.status==='cancelled').length;
  const todayRev=storeOrders.filter(o=>{
    const d=fbDate(o.createdAt);
    // 1.1.8 item 9b (D1/M9#5, C1): revenue is DELIVERED and cod_paid
    // only — a prepaid (paid, not delivered) order and a cancelled
    // cod_paid order are not today's revenue. The realised-only
    // definition lives in js/money.js (unified feed) and the
    // profits page; this card follows it.
    return d&&d.toISOString().split('T')[0]===td()&&o.status==='delivered'&&o.paymentStatus==='cod_paid';
  }).reduce((a,o)=>a+(o.amountDue!=null?o.amountDue:(o.total||0)),0);
  if(countEl) countEl.textContent=total+'طلب';
  // Pricing counters (Technical Plan §11, entry 8) — from existing
  // order docs (cash = Σ amountDue) and attempt docs (rejections).
  // 1.1.8 item 9b (M9.6): the counters sum every order they are
  // given with no status/payment filter, so they are AMOUNTS DUE,
  // not collected cash — the labels say so, and the call site passes
  // non-excluded orders only (cancelled / expired / returned out).
  let pcHtml='';
  try{
    const pcOrders=storeOrders.filter(o=>o.status!=='cancelled'&&o.status!=='expired'&&o.status!=='returned');
    const pc=window.StoreFBFactory.computePricingCounters(pcOrders, storeAttempts);
    pcHtml=`<span>طلبات عليها خصم: <b>${pc.saleOrders} (${pc.saleOrderShare}٪)</b></span><span>إجمالي التوفير من العروض: <b>${curr(pc.totalSaleSavings)}</b></span><span>رسوم توصيل مستحقة: <b>${curr(pc.totalFeeCollected)}</b></span><span>نقدية مستحقة: <b>${curr(pc.cashCollected)}</b></span>`+(pc.attempts?`<span>محاولات مرفوضة (سعر/رسوم): <b>${pc.priceChangeRejections} (${pc.rejectionRate}٪)</b></span>`:'');
  }catch(e){}
  if(statsEl) statsEl.innerHTML=`<span>إيراد المتجر اليوم: <b>${curr(todayRev)}</b></span><span>تم التوصيل: <b>${del}</b></span><span>ملغي: <b>${canc}</b></span>`+pcHtml;
  const rec=[...storeOrders].sort((a,b)=>{
    const da=fbDate(a.createdAt), db=fbDate(b.createdAt);
    return (db?db.getTime():0)-(da?da.getTime():0);
  }).slice(0,8);
  rStoreLowStock();
  body.innerHTML=rec.length?rec.map(o=>{
    const st=o.status||'new';
    const pay=o.paymentStatus||'cod_pending';
    return`<tr>
      <td><span class="ci">#${String(o.id||'').slice(-6)}</span></td>
      <td style="font-weight:600">${storeCust(o).name||'-'}<br><span style="font-weight:400;font-size:11px;color:var(--t3)">${storeCust(o).phone||''}</span></td>
      <td style="font-size:12px">${(o.items||[]).map(it=>(it.name||it.productId)+' ×'+(it.qty||0)).join('<br>')||'-'}</td>
      <td class="mn-t mo2">${curr(o.amountDue!=null?o.amountDue:(o.total||0))}</td>
      <td><span class="ds ${STORE_STATUS_CLASS[st]||'ds-pend'}"><span class="ds-dot"></span>${STORE_STATUS_LABEL[st]||st}</span></td>
      <td style="font-size:12px">${STORE_PAY_LABEL[pay]||pay}</td>
      <td>${fbDateStr(o.createdAt)}</td>
    </tr>`;
  }).join(''):`<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--t3)">لا توجد طلبات من المتجر بعد</td></tr>`;
  renderDraftFunnel();
}

// ════════════════════════════════════════
// SALES
// ════════════════════════════════════════
function rSales(){
  // populate customer filter
  const cf=$('sCustFilter');
  if(cf){const cv=cf.value;cf.innerHTML='<option value="">الكل</option>'+customers.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');cf.value=cv;}
  // Manual sales + projected website orders in one
  // list, source marked per row. The customer filter lists local
  // customers only, so a set filter hides the projected rows (their
  // customerId is 'store:<key>'); the date and payment filters apply
  // to both sources (projected payStatus is paid/unpaid/pending).
  const feed=(typeof buildUnifiedFeed==='function')?buildUnifiedFeed():{sales:sales};
  let l=[...feed.sales].sort((a,b)=>new Date(b.date)-new Date(a.date));
  const fr=$('sfr')?.value,to=$('sto')?.value;
  const custF=$('sCustFilter')?.value, payF=$('sPayFilter')?.value;
  if(fr)l=l.filter(s=>s.date>=fr);
  if(to)l=l.filter(s=>s.date<=to+'T23:59:59');
  if(custF)l=l.filter(s=>s.customerId===custF);
  if(payF)l=l.filter(s=>(s.payStatus||'paid')===payF);
  const grandTotal=l.reduce((a,s)=>a+(s.total||0),0);
  const payLbl={paid:'<span class="bx bx-g">'+ic('check')+'مدفوع</span>',partial:'<span class="bx bx-o"><span class="dot dot-o"></span> جزئي</span>',unpaid:'<span class="bx bx-r"><span class="dot dot-r"></span> آجل</span>',pending:'<span class="bx bx-o"><span class="dot dot-o"></span> قيد التنفيذ</span>'};
  $('sList').innerHTML=(l.length?l.map(s=>{
    if(s.source==='store'){
      const ps=s.payStatus||'pending';
      return`<tr>
        <td><span class="ci">${getInvDisplay(s.orderId)}</span> <span class="bx bx-b" style="font-size:9px">متجر</span></td>
        <td style="font-weight:600">${s.customerName||'عميل المتجر'}</td>
        <td>${fdt(s.date)}</td><td>${s.items?.length||0} صنف</td>
        <td class="mn-t mg">${curr(s.total)}</td>
        <td>${payLbl[ps]||payLbl.pending}</td>
        <td style="color:var(--t2)">طلب متجر ${s.status||''}</td>
        <td><div class="row-acts"><button class="ra view" data-eh-click="showStoreOrderDetail" data-a0="${s.sourceOrderId}" title="عرض الطلب">${icOrDot('eye')}</button><button class="ra view" data-eh-click="printStoreOrder" data-a0="${s.sourceOrderId}" title="طباعة">${icOrDot('printer')}</button></div></td>
      </tr>`;
    }
    const c=customers.find(x=>x.id===s.customerId);const ps=s.payStatus||'paid';return`<tr>
    <td><span class="ci">${getInvDisplay(s.id,s.invNum)}</span></td>
    <td style="font-weight:600;cursor:pointer" data-eh-click="openCustHistory" data-a0="${s.customerId}" title="تاريخ العميل">${c?.name||s.customerName||'نقدي'}</td>
    <td>${fdt(s.date)}</td><td>${s.items?.length||0} صنف</td>
    <td class="mn-t mg">${curr(s.total)}${ps==='partial'?'<div style="font-size:10px;color:var(--t3)">مدفوع:'+curr(s.partialAmt||0)+'</div>':''}</td>
    <td>${payLbl[ps]||payLbl.paid}</td>
    <td style="color:var(--t2)">${s.notes||'-'}</td>
    <td><div class="row-acts"><button class="ra edit" data-eh-click="editSale" data-a0="${s.id}" title="تعديل">${icOrDot('edit')}</button><button class="ra del" data-eh-click="delSale" data-a0="${s.id}" title="حذف">${icOrDot('trash')}</button><button class="ra view" data-eh-click="printInvoice" data-a0="${s.id}" data-a1="sale" title="طباعة">${icOrDot('printer')}</button></div></td>
  </tr>`;}).join(''):'<tr><td colspan="8">'+es(icOrDot('cart'),'لا توجد مبيعات')+'</td></tr>')
  +`<tr style="background:var(--bg2);font-weight:700"><td colspan="4" style="padding:10px 14px;color:var(--t2)">الإجمالي (${l.length} فاتورة)</td><td class="mn-t mg" style="padding:10px 14px">${curr(grandTotal)}</td><td colspan="3"></td></tr>`;
}
function openSaleM(id=null){
  $('sId').value='';$('sDt').value=td();$('sNt').value='';$('sItems').innerHTML='';
  $('sCust').innerHTML='<option value="">-- نقدي --</option>'+customers.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');
  $('sCr').textContent=cfg.currency||'ج.م';
  $('sPaySt').value='paid';$('sPartialRow').style.display='none';$('sPartialAmt').value='';
  if($('sDisc')){$('sDisc').value='';$('sDiscType').value='flat';}
  $('mSaleT').textContent='فاتورة بيع جديدة';
  addSI();updST();$('mSale').classList.remove('hidden');
}
function editSale(id){
  const s=sales.find(x=>x.id===id);if(!s)return;
  $('sId').value=s.id;$('sDt').value=s.date?.split('T')[0]||td();$('sNt').value=s.notes||'';$('sItems').innerHTML='';
  $('sCust').innerHTML='<option value="">-- نقدي --</option>'+customers.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');
  $('sCust').value=s.customerId||'';$('sCr').textContent=cfg.currency||'ج.م';
  $('sPaySt').value=s.payStatus||'paid';
  $('sPartialAmt').value=s.partialAmt||'';
  $('sPartialRow').style.display=(s.payStatus==='partial')?'flex':'none';
  $('mSaleT').textContent='تعديل الفاتورة';
  if($('sDisc')){$('sDisc').value=s.discount||'';$('sDiscType').value=s.discountType||'flat';}
  s.items?.forEach(item=>{addSI(item);});updST();$('mSale').classList.remove('hidden');
}
function addSI(item=null){
  const d=document.createElement('div');d.className='iv-row';
  d.innerHTML=`<div style="position:relative;flex:2">
    <select class="sp" data-eh-change="fSP" data-a0="__THIS__" style="width:100%">${products.map(p=>`<option value="${p.id}" data-pr="${p.price}" data-stock="${p.stock||0}" data-unit="${p.unit||''}">${p.name}</option>`).join('')}</select>
    <span class="stock-badge" style="position:absolute;left:4px;top:50%;transform:translateY(-50%);font-size:10px;padding:1px 5px;border-radius:6px;pointer-events:none;background:var(--bg3);color:var(--t2)"></span>
  </div>
  <input type="number" class="sq" value="${item?.qty||1}" min="1" data-eh-input="updST" data-also="chkStock" data-also-a0="__THIS__">
  <input type="number" class="spr" step="0.01" data-eh-input="updST" value="${item?.unitPrice||products[0]?.price||0}">
  <div class="iv-tot st">0.00</div>
  <button class="ra del" style="width:30px;height:30px" data-eh-click="updST" data-rm-parent="1">${icOrDot('x')}</button>`;
  $('sItems').appendChild(d);
  if(item){d.querySelector('.sp').value=item.productId||'';}
  updStockBadge(d.querySelector('.sp'));
  updST();
  if(window.Menus&&window.Menus.enhanceSelect) window.Menus.enhanceSelect(d.querySelector('.sp'));
}
async function saveSale(){
  const items=[];let total=0;
  let subTotal=0;
  document.querySelectorAll('#sItems .iv-row').forEach(r=>{const pid=r.querySelector('.sp').value,qty=parseFloat(r.querySelector('.sq').value)||0,price=parseFloat(r.querySelector('.spr').value)||0;if(pid&&qty>0){const _rp=products.find(x=>x.id===pid);const unitCost=_rp?.costPrice||0;items.push({productId:pid,qty,unitPrice:price,unitCost,subtotal:qty*price});subTotal+=qty*price;}});
  const _dv=parseFloat($('sDisc')?.value)||0;const _dt=$('sDiscType')?.value||'flat';
  const discAmt=_dt==='pct'?subTotal*(_dv/100):_dv;
  total=Math.max(0,subTotal-discAmt);
  if(!items.length){toast('أضف صنف واحد على الأقل','err');return;}
  const cid=$('sCust').value,ct=customers.find(c=>c.id===cid);
  const existId=$('sId').value;
  //  تحقق من توفر المخزون قبل الخصم (مع مراعاة التعديل: كمية الفاتورة القديمة ترجع أولاً)
  {
    const need={};
    items.forEach(it=>{need[it.productId]=(need[it.productId]||0)+it.qty;});
    const oldSale=existId?sales.find(x=>x.id===existId):null;
    for(const pid of Object.keys(need)){
      const prod=products.find(p=>p.id===pid);
      const oldQty=oldSale?.items?.filter(i=>i.productId===pid).reduce((a,i)=>a+i.qty,0)||0;
      const available=(prod?.stock||0)+oldQty;
      if(need[pid]>available){toast(`الكمية المطلوبة من "${prod?.name||'المنتج'}"(${need[pid]}) أكبر من المتاح (${available})`,'err');return;}
    }
  }
  //  FIX: if editing, restore old stock first then deduct new quantities
  if(existId){
    const old=sales.find(x=>x.id===existId);
    if(old?.items) old.items.forEach(item=>{
      const pi=products.findIndex(p=>p.id===item.productId);
      if(pi!==-1) products[pi].stock=(products[pi].stock||0)+item.qty; // restore
    });
  }
  // deduct new quantities
  items.forEach(item=>{
    const pi=products.findIndex(p=>p.id===item.productId);
    if(pi!==-1) products[pi].stock=(products[pi].stock||0)-item.qty;
  });
  const _ps=$('sPaySt').value;const _pa=_ps==='partial'?(parseFloat($('sPartialAmt').value)||0):0;
  const _dv2=parseFloat($('sDisc')?.value)||0;const _dt2=$('sDiscType')?.value||'flat';
  const sale={id:existId||null,customerId:cid,customerName:ct?.name||'نقدي',items,total,subTotal,discount:_dv2,discountType:_dt2,discountAmt:discAmt,payStatus:_ps,partialAmt:_pa,notes:$('sNt').value,date:$('sDt').value+'T12:00:00'};
  const newSaleId=sale.id||uid();
  if(!sale.id) sale.invNum=nextInvNum('sale');
  let sv=window.api?await window.api.saveSale(sale):{...sale,id:newSaleId,date:sale.date||new Date().toISOString()};
  if(existId){const i=sales.findIndex(x=>x.id===existId);if(i!==-1)sales[i]=sv;}else{sales.push(sv);}
  closeM('mSale');rSales();saveAll();SFX.sale();toast('تم حفظ الفاتورة');
}
// 1.1.8 item 11: mark one local invoice paid (or partially
// paid) from the debts page. saveSale() cannot do this — it reads
// the invoice form from the DOM and takes no arguments. Two
// guarantees: (1) NO stock movement — the same items are passed
// back, so the save-sale handler's reverse-then-apply nets to zero
// (main.js save-sale); (2) the invoice DATE never changes — the
// handler only stamps date on a new invoice. A local paidAt (+
// paidAtAmount, the amount of this closing payment) is stamped so
// the day-close report can count "cash that entered today";
// a partial payment stamps paidAt too, on the latest payment.
async function markSalePaid(id, amount){
  const sale=(typeof sales!=='undefined'?sales:[]).find(x=>x.id===id);
  if(!sale) return { error:'not-found' };
  if(sale.payStatus==='paid') return { error:'closed' };
  const total=sale.total||0;
  const paidSoFar=(sale.payStatus==='partial')?(sale.partialAmt||0):0;
  let amt=parseFloat(amount);
  if(!(amt>0)) return { error:'amount' };
  const remaining=Math.max(0,total-paidSoFar);
  if(amt>remaining) amt=remaining;
  const next=Object.assign({},sale,{items:sale.items});
  next.partialAmt=paidSoFar+amt;
  next.paidAt=new Date().toISOString();
  next.paidAtAmount=amt;
  if(next.partialAmt>=total){ next.payStatus='paid'; next.partialAmt=total; }
  else next.payStatus='partial';
  let saved=next;
  try{
    if(typeof window!=='undefined'&&window.api&&window.api.saveSale) saved=await window.api.saveSale(next);
  }catch(e){
    try{ if(typeof logActivity==='function') logActivity('sale-paid-failed',id+' '+(e.message||e)); }catch(_){}
    return { error:'save-failed', message:(e&&e.message)||String(e) };
  }
  const i=sales.findIndex(x=>x.id===id);
  if(i!==-1) sales[i]=saved;
  try{ if(typeof logActivity==='function') logActivity('sale-paid',id+' +'+amt,{category:'general',entityId:id}); }catch(e){}
  return { sale:saved, amount:amt, state:next.payStatus };
}
async function delSale(id){
  const ok=await confirmAction('هل تريد حذف هذه الفاتورة؟',{ico:'trash',ok:'حذف',danger:true});if(!ok)return;
  const s=sales.find(x=>x.id===id);
  if(s?.items) s.items.forEach(item=>{
    const pi=products.findIndex(p=>p.id===item.productId);
    if(pi!==-1) products[pi].stock=(products[pi].stock||0)+item.qty;
  });
  if(window.api) await window.api.deleteSale(id);
  sales=sales.filter(s=>s.id!==id);
  rSales();saveAll();SFX.del();toast('تم الحذف');
}

// ════════════════════════════════════════
// PURCHASES
// ════════════════════════════════════════
function rPurchs(){
  let l=[...purchases].sort((a,b)=>new Date(b.date)-new Date(a.date));
  const fr=$('pfr')?.value,to=$('pto')?.value;
  if(fr)l=l.filter(p=>p.date>=fr);if(to)l=l.filter(p=>p.date<=to+'T23:59:59');
  const pGrandTotal=l.reduce((a,p)=>a+(p.total||0),0);
  $('puList').innerHTML=(l.length?l.map(p=>{const s=suppliers.find(x=>x.id===p.supplierId);return`<tr>
    <td><span class="ci">${getInvDisplay(p.id,p.invNum)}</span></td>
    <td style="font-weight:600">${s?.name||p.supplierName||'-'}</td>
    <td>${fdt(p.date)}</td><td>${p.items?.length||0} صنف</td>
    <td class="mn-t mr">${curr(p.total)}</td>
    <td style="color:var(--t2)">${p.notes||'-'}</td>
    <td><div class="row-acts"><button class="ra edit" data-eh-click="editPurch" data-a0="${p.id}" title="تعديل">${icOrDot('edit')}</button><button class="ra del" data-eh-click="delPurch" data-a0="${p.id}" title="حذف">${icOrDot('trash')}</button><button class="ra view" data-eh-click="printPurchInvoice" data-a0="${p.id}" title="طباعة">${icOrDot('printer')}</button></div></td>
  </tr>`;}).join(''):'<tr><td colspan="7">'+es(icOrDot('box'),'لا توجد مشتريات')+'</td></tr>')
  +`<tr style="background:var(--bg2);font-weight:700"><td colspan="4" style="padding:10px 14px;color:var(--t2)">الإجمالي (${l.length} فاتورة)</td><td class="mn-t mr" style="padding:10px 14px">${curr(pGrandTotal)}</td><td colspan="2"></td></tr>`;
}
function openPurchM(draft){$('puId').value='';$('puDt').value=td();$('puNt').value='';$('puItems').innerHTML='';$('puSup').innerHTML='<option value="">-- بدون مورد --</option>'+suppliers.map(s=>`<option value="${s.id}">${s.name}</option>`).join('');$('puCr').textContent=cfg.currency||'ج.م';$('mPurchT').textContent='فاتورة شراء جديدة';
  if(draft){
    // 1.1.8 item 18: pre-filled from a low-stock row — the member
    // reviews and confirms; nothing is saved until savePurch runs.
    if(draft.supplierId) $('puSup').value=draft.supplierId;
    (draft.items||[]).forEach(item=>addPI(item));
    const note=$('purchDraftNote');
    if(note) note.textContent=draft.note||'';
    if(!draft.items||!draft.items.length) addPI();
  } else {
    const note=$('purchDraftNote');
    if(note) note.textContent='';
    addPI();
  }
  updPT();$('mPurch').classList.remove('hidden');}
function editPurch(id){
  const p=purchases.find(x=>x.id===id); if(!p) return;
  $('puId').value=p.id; $('puDt').value=p.date?.split('T')[0]||td(); $('puNt').value=p.notes||'';
  $('puSup').innerHTML='<option value="">-- بدون مورد --</option>'+suppliers.map(s=>`<option value="${s.id}">${s.name}</option>`).join('');
  $('puSup').value=p.supplierId||'';
  $('puCr').textContent=cfg.currency||'ج.م';
  $('puItems').innerHTML='';
  p.items?.forEach(item=>addPI(item));
  updPT(); $('mPurchT').textContent='تعديل فاتورة الشراء';
  $('mPurch').classList.remove('hidden');
}
function addPI(item=null){
  // 1.1.8 item 18: the unit cost comes from the row's own product —
  // its last paid unit cost, else its recorded cost — never from
  // products[0], which belongs to a different product.
  const pid=item?.productId||products[0]?.id;
  const prod=products.find(p=>p.id===pid);
  const lastCost=(typeof lastUnitCostForProduct==='function')?lastUnitCostForProduct(pid,purchases):null;
  const unitCost=item?.unitCost??(lastCost!=null?lastCost:(prod?.costPrice||0));
  const d=document.createElement('div');d.className='iv-row';d.innerHTML=`<select class="pp" data-eh-change="updPIPrice" data-a0="__THIS__">${products.map(p=>`<option value="${p.id}">${p.name}</option>`).join('')}</select><input type="number" class="pq" value="${item?.qty||1}" min="1" data-eh-input="updPT"><input type="number" class="pcs" step="0.01" data-eh-input="updPT" value="${unitCost}"><div class="iv-tot pt">0.00</div><button class="ra del" style="width:30px;height:30px" data-eh-click="updPT" data-rm-parent="1">${icOrDot('x')}</button>`;$('puItems').appendChild(d);if(item)d.querySelector('.pp').value=item.productId||'';updPT();if(window.Menus&&window.Menus.enhanceSelect)window.Menus.enhanceSelect(d.querySelector('.pp'));}
// 1.1.8 item 18: switching the product on a filled row re-derives
// the unit cost from the newly chosen product — the old product's
// price must not survive the switch.
function updPIPrice(sel){
  const row=sel.closest('.iv-row'); if(!row) return;
  const pid=sel.value;
  const prod=products.find(p=>p.id===pid);
  const lastCost=(typeof lastUnitCostForProduct==='function')?lastUnitCostForProduct(pid,purchases):null;
  const input=row.querySelector('.pcs');
  if(input) input.value=(lastCost!=null?lastCost:(prod?.costPrice||0));
  updPT();
}
function updPT(){let t=0;document.querySelectorAll('#puItems .iv-row').forEach(r=>{const q=parseFloat(r.querySelector('.pq').value)||0,c=parseFloat(r.querySelector('.pcs').value)||0,s=q*c;r.querySelector('.pt').textContent=fmt(s);t+=s;});$('puTtl').textContent=fmt(t);}
async function savePurch(){
  const items=[];let total=0;
  document.querySelectorAll('#puItems .iv-row').forEach(r=>{const pid=r.querySelector('.pp').value,qty=parseFloat(r.querySelector('.pq').value)||0,cost=parseFloat(r.querySelector('.pcs').value)||0;if(pid&&qty>0){items.push({productId:pid,qty,unitCost:cost,subtotal:qty*cost});total+=qty*cost;}});
  if(!items.length){toast('أضف صنف واحد على الأقل','err');return;}
  const sid=$('puSup').value,sup=suppliers.find(s=>s.id===sid);
  const existId=$('puId').value;
  // لو تعديل: رجّع المخزون القديم الأول
  if(existId){
    const old=purchases.find(x=>x.id===existId);
    if(old?.items) old.items.forEach(item=>{
      const pi=products.findIndex(p=>p.id===item.productId);
      if(pi!==-1) products[pi].stock=Math.max(0,(products[pi].stock||0)-item.qty);
    });
  }
  const purch={id:existId||null,supplierId:sid,supplierName:sup?.name||'-',items,total,notes:$('puNt').value,date:$('puDt').value+'T12:00:00'};
  if(!purch.id) purch.invNum=nextInvNum('purchase');
  // 1.1.8 item 17: capture the recorded cost of every line BEFORE
  // the save — saving the invoice writes costPrice = unitCost, and
  // that implicit change must be recorded, not pass silently.
  const oldCosts={};
  items.forEach(item=>{const pr=products.find(x=>x.id===item.productId);if(pr) oldCosts[item.productId]=pr.costPrice;});
  let sv=window.api?await window.api.savePurchase(purch):{...purch,id:purch.id||uid(),date:purch.date||new Date().toISOString()};
  if(existId){const i=purchases.findIndex(x=>x.id===existId);if(i!==-1)purchases[i]=sv;}else{purchases.push(sv);}
  sv.items.forEach(item=>{const pi=products.findIndex(p=>p.id===item.productId);if(pi!==-1){products[pi].stock=(products[pi].stock||0)+item.qty;products[pi].costPrice=item.unitCost;}});
  closeM('mPurch');rPurchs();saveAll();SFX.purchase();toast('تم تسجيل المشتريات');
  if(typeof recordPriceChange==='function'){
    for(const item of sv.items){
      const pr=products.find(x=>x.id===item.productId);
      try{ await recordPriceChange({productId:item.productId,productName:pr?pr.name:item.productId,field:'costPrice',from:oldCosts[item.productId],to:item.unitCost,source:'purchase-invoice'}); }catch(e){}
    }
  }
}
async function delPurch(id){
  const ok=await confirmAction('هل تريد حذف هذه الفاتورة؟',{ico:'trash',ok:'حذف',danger:true});if(!ok)return;
  const p=purchases.find(x=>x.id===id);
  if(p?.items) p.items.forEach(item=>{
    const pi=products.findIndex(pr=>pr.id===item.productId);
    if(pi!==-1) products[pi].stock=Math.max(0,(products[pi].stock||0)-item.qty);
  });
  if(window.api) await window.api.deletePurchase(id);
  purchases=purchases.filter(p=>p.id!==id);
  rPurchs();saveAll();SFX.del();toast('تم الحذف');
}

// ════════════════════════════════════════
// SUPPLIERS
// ════════════════════════════════════════
function rSups(){
  const q=($('supSearch')?.value||'').toLowerCase();
  const list=suppliers.filter(s=>!q||s.name?.toLowerCase().includes(q)||s.phone?.includes(q)||s.email?.toLowerCase().includes(q));
  $('spList').innerHTML=list.length?list.map((s,i)=>`<tr><td class="ci">${i+1}</td><td style="font-weight:700;cursor:pointer" data-eh-click="openSupHistory" data-a0="${s.id}" title="عرض التاريخ">${s.name}</td><td>${s.phone||'-'}</td><td>${s.email||'-'}</td><td>${s.address||'-'}</td><td><div class="row-acts"><button class="ra view" data-eh-click="openSupHistory" data-a0="${s.id}" title="التاريخ">${icOrDot('list')}</button><button class="ra edit" data-eh-click="editSup" data-a0="${s.id}">${icOrDot('edit')}</button><button class="ra del" data-eh-click="delSup" data-a0="${s.id}">${icOrDot('trash')}</button></div></td></tr>`).join(''):'<tr><td colspan="6">'+es(icOrDot('factory'),q?'لا توجد نتائج':'لا يوجد موردون بعد')+'</td></tr>';
}
function openSupM(){['spId','spNm','spPh','spEm','spAd','spNt'].forEach(id=>$(id).value='');$('mSupT').textContent='إضافة مورد';$('mSup').classList.remove('hidden');}
function editSup(id){const s=suppliers.find(x=>x.id===id);if(!s)return;$('spId').value=s.id;$('spNm').value=s.name||'';$('spPh').value=s.phone||'';$('spEm').value=s.email||'';$('spAd').value=s.address||'';$('spNt').value=s.notes||'';$('mSupT').textContent='تعديل المورد';$('mSup').classList.remove('hidden');}
async function saveSup(){const nm=$('spNm').value.trim();if(!nm){toast('اسم المورد مطلوب','err');return;}const s={id:$('spId').value||null,name:nm,phone:$('spPh').value,email:$('spEm').value,address:$('spAd').value,notes:$('spNt').value};let sv=window.api?await window.api.saveSupplier(s):{...s,id:s.id||uid()};const i=suppliers.findIndex(x=>x.id===sv.id);if(i!==-1)suppliers[i]=sv;else suppliers.push(sv);closeM('mSup');rSups();saveAll();SFX.success();toast('تم حفظ المورد');}
async function delSup(id){const ok=await confirmAction('هل تريد حذف هذا المورد؟',{ico:'trash',ok:'حذف',danger:true});if(!ok)return;if(window.api)await window.api.deleteSupplier(id);suppliers=suppliers.filter(s=>s.id!==id);rSups();saveAll();toast('تم الحذف');}
let salesPeriod='day'; // 'day' | 'week' | 'month'

// ════════════════════════════════════════
// SALES BY PERIOD — contract §8 (non-cancelled order totals)
// ════════════════════════════════════════
function setSalesPeriod(period){
  salesPeriod=period;
  renderSalesByPeriod();
}
function renderSalesByPeriod(){
  const body=$('salesPeriodBody'); if(!body) return;
  ['day','week','month'].forEach(function(p){
    const b=$('sp'+p.charAt(0).toUpperCase()+p.slice(1)+'Btn');
    if(b) b.className='btn btn-sm'+(salesPeriod===p?' btn-p':' btn-g');
  });
  if(!window.StoreFB||!window.StoreFB.state.connected){
    body.innerHTML='<div style="font-size:13px;color:var(--t3)">سجّل دخول المتجر من شاشة الدخول عشان يظهر تقرير مبيعات المتجر هنا.</div>';
    return;
  }
  const buckets=(window.StoreFBFactory&&window.StoreFBFactory.salesByPeriod)
    ? window.StoreFBFactory.salesByPeriod(storeOrders, salesPeriod) : [];
  if(!buckets.length){
    body.innerHTML='<div style="font-size:13px;color:var(--t3)">لا توجد بيانات.</div>';
    return;
  }
  const max=Math.max.apply(null, buckets.map(function(b){ return b.total; }).concat([1]));
  const periodLbl=salesPeriod==='day'?'يومي':(salesPeriod==='week'?'أسبوعي':'شهري');
  body.innerHTML=`<div style="font-size:12px;color:var(--t3);margin-bottom:12px">إجمالي طلبات المتجر غير الملغاة — ${periodLbl} (محجوز، مش محصّل)</div>
  <div style="display:flex;align-items:flex-end;gap:6px;height:150px;padding-top:8px">
    ${buckets.map(function(b){
      const h=Math.max(2, Math.round((b.total/max)*120));
      return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:5px;min-width:0" title="${b.label}: ${curr(b.total)} (${b.count} طلب)">
        <div style="font-size:10px;color:var(--t2);white-space:nowrap">${b.total>0?fmt(b.total):''}</div>
        <div style="width:100%;max-width:34px;height:${h}px;background:linear-gradient(180deg,var(--acc),rgba(10,132,255,.35));border-radius:5px 5px 0 0"></div>
        <div style="font-size:10px;color:var(--t3);white-space:nowrap">${b.label}</div>
      </div>`;
    }).join('')}
  </div>`;
}

// ════════════════════════════════════════
// RETURNS
// ════════════════════════════════════════
// Returns (B5): local returns + cancelled store orders, which count
// as returns. The store rows are editable through their source order
// (reopen select + detail view, same audited 'order_status' write as
// the orders table) — no local delete, since the order itself lives
// in Firestore; the detail view of a cancelled order still opens
// from the orders page too.
function rRets(){
  const cancRows=storeOrders.filter(function(o){return (o.status||'new')==='cancelled';});
  // 1.1.8 item 5: returned store orders count as returns exactly like
  // cancelled ones (draft §6 G2). The two lists share one row shape,
  // newest event first; a returned order is terminal so its row has
  // no status select (ORDER_TRANSITIONS['returned'] is empty).
  const retRows=storeOrders.filter(function(o){return (o.status||'new')==='returned';});
  // 1.1.9 item 4: the "pending approval" section on top — delivered
  // orders carrying a returnRequested flag (synced or optimistic),
  // oldest request first. The approve/reject/withdraw buttons are
  // drawn only for the roles that may use them — never a dead
  // disabled button (canApproveReturn / canWithdrawReturn).
  // Goldfish B1: sort by the REQUEST date (flag.at, fallback
  // atLocal), not the order creation date — the queue surfaces stale
  // requests, and the "معلّق من N يوم" badge counts from the request.
  // Goldfish M1: only delivered orders can carry a pending request
  // (draft D3); a stale flag on a returned order (e.g. a 1.1.8 client
  // direct-returned it mid-rollout) must not render a row that can
  // never clear — same guard as reapplyOptimisticReturnFlags (sync.js).
  function pendingReqDate(o){
    var f=(o&&o.returnRequested)||{};
    var d=(typeof parseRequestDate==='function')?(parseRequestDate(f.at)||parseRequestDate(f.atLocal)):null;
    return d?d.getTime():0;
  }
  const pendingRows=(typeof isReturnPending==='function'?storeOrders.filter(function(o){return isReturnPending(o)&&((o.status||'new')==='delivered');}):[]).sort(function(a,b){
    return pendingReqDate(a)-pendingReqDate(b);
  });
  const pendingHtml=pendingRows.length?('<tr><td colspan="7" style="font-weight:800;padding:10px 8px 4px">بانتظار الموافقة ('+pendingRows.length+')</td></tr>'+pendingRows.map(function(o){
    var age=(typeof returnPendingAgeDays==='function')?returnPendingAgeDays(o):null;
    var ageTxt=(age!=null&&age>3)?'معلّق من '+age+' يوم':'طلب استرجاع معلّق';
    var canAppr=(typeof canApproveReturn==='function')?canApproveReturn():false;
    var canWd=(typeof canWithdrawReturn==='function')?canWithdrawReturn(o):false;
    var flag=(o.returnRequested||{});
    return`<tr><td><span class="ci">#${String(o.id||'').slice(-6)}</span></td><td><span class="bx bx-o">بانتظار الموافقة</span></td><td style="font-weight:600">${storeCust(o).name||'-'}${flag.byName?'<br><span style="font-weight:400;font-size:11px;color:var(--t3)">طلبه: '+flag.byName+'</span>':''}</td><td>${fbDateStr(o.createdAt)}</td><td class="mn-t mo2">${curr(o.total||0)}</td><td style="color:var(--t2)">${ageTxt}${flag.reason?' — '+flag.reason:''}</td><td><div style="display:flex;gap:6px;align-items:center">${canAppr?`<button class="btn btn-p btn-sm" data-eh-click="approveReturnRequestUI" data-a0="${o.id}">موافقة</button><button class="btn btn-g btn-sm" data-eh-click="rejectReturnRequestUI" data-a0="${o.id}">رفض</button>`:''}${canWd?`<button class="btn btn-g btn-sm" data-eh-click="withdrawReturnRequestUI" data-a0="${o.id}">سحب الطلب</button>`:''}<button class="ra view" data-eh-click="showStoreOrderDetail" data-a0="${o.id}" title="التفاصيل">${icOrDot('eye')}</button></div></td></tr>`;
  }).join('')):'';
  const storeRetRows=cancRows.concat(retRows).sort(function(a,b){
    var da=fbDate(a.returnedAt)||fbDate(a.createdAt), db=fbDate(b.returnedAt)||fbDate(b.createdAt);
    return (db?db.getTime():0)-(da?da.getTime():0);
  });
  const localHtml=returns.length?[...returns].sort((a,b)=>new Date(b.date)-new Date(a.date)).map(r=>{const pty=r.returnType==='sale'?customers.find(c=>c.id===r.partyId):suppliers.find(s=>s.id===r.partyId);return`<tr><td><span class="ci">#${r.id?.slice(-6)}</span></td><td><span class="bx ${r.returnType==='sale'?'bx-o':'bx-b'}">${r.returnType==='sale'?'مبيعات':'مشتريات'}</span></td><td style="font-weight:600">${pty?.name||r.partyName||'-'}</td><td>${fdt(r.date)}</td><td class="mn-t mo2">${curr(r.total)}</td><td style="color:var(--t2)">${r.reason||'-'}</td><td><div class="row-acts"><button class="ra del" data-eh-click="delRet" data-a0="${r.id}">${icOrDot('trash')}</button></div></td></tr>`;}).join(''):'';
  const cancHtml=storeRetRows.map(function(o){
    const st=o.status||'new';
    const nextRaw=(window.StoreFBFactory?window.StoreFBFactory.ORDER_TRANSITIONS[st]:[])||[];
    // 1.1.9 item 2 (J1/M5): same reopen filter as the orders table.
    const next=nextRaw.filter(function(n){ return n!=='new'||(typeof canReopenOrder==='function'?canReopenOrder(o):!o.cancelledFromReturned); });
    const isRet=st==='returned';
    // 1.1.9 item 2 (J1): a cancelled-from-returned order is labelled
    // by the EXPLICIT flag — never guessed from returnedAt.
    const badgeTxt=isRet?'طلب مرتجع':(o.cancelledFromReturned?'ملغي (كان مرتجع)':'طلب ملغي');
    const noteTxt=isRet?'طلب متجر مرتجع — يُحسب مرتجع':(o.cancelledFromReturned?'طلب متجر ملغي بعد الاسترجاع — يُحسب مرتجع':'طلب متجر ملغي — يُحسب مرتجع');
    return`<tr><td><span class="ci">#${String(o.id||'').slice(-6)}</span></td><td><span class="bx bx-r">${badgeTxt}</span></td><td style="font-weight:600">${storeCust(o).name||'-'}</td><td>${fbDateStr(isRet?(o.returnedAt||o.createdAt):o.createdAt)}</td><td class="mn-t mo2">${curr(o.total||0)}</td><td style="color:var(--t2)">${noteTxt}</td><td><div style="display:flex;gap:6px;align-items:center">${next.length?`<select style="padding:4px 8px;font-size:11px" data-eh-change="setStoreOrderStatus" data-a0="${o.id}" data-a1="${st}" data-a2="__THIS_VALUE__"><option value="">نقل إلى…</option>${next.map(function(n){return `<option value="${n}">${STORE_STATUS_LABEL[n]||n}</option>`;}).join('')}</select>`:''}<button class="ra view" data-eh-click="showStoreOrderDetail" data-a0="${o.id}" title="التفاصيل">${icOrDot('eye')}</button></div></td></tr>`;
  }).join('');
  $('retList').innerHTML=(returns.length||storeRetRows.length||pendingRows.length)?(pendingHtml+localHtml+cancHtml):'<tr><td colspan="7">'+es(icOrDot('undo'),'لا توجد مرتجعات')+'</td></tr>';
  // 1.1.7: themed selects (cancelled-order status transfer).
  if(window.Menus&&window.Menus.enhanceSelect){
    $('retList').querySelectorAll('select').forEach(function(s){window.Menus.enhanceSelect(s);});
  }
}
function openRetM(){$('retDt').value=td();$('retRs').value='';$('retItems').innerHTML='';$('retCr').textContent=cfg.currency||'ج.م';updRetPty();addRI();updRT();$('mRet').classList.remove('hidden');}
function updRetPty(){
  const tp=$('retTp').value,l=tp==='sale'?customers:suppliers;
  $('retPtyL').textContent=tp==='sale'?'العميل':'المورد';
  $('retPty').innerHTML=(tp==='sale'?'<option value="">نقدي</option>':'<option value="">بدون مورد</option>')+l.map(x=>`<option value="${x.id}">${x.name}</option>`).join('');
  // تحديث أسعار الأصناف الموجودة حسب نوع المرتجع
  document.querySelectorAll('#retItems .rp').forEach(sel=>updRIPrice(sel));
}
function addRI(item=null){
  const d=document.createElement('div');d.className='iv-row';
  d.innerHTML=`<select class="rp" data-eh-change="updRIPrice" data-a0="__THIS__">${products.map(p=>`<option value="${p.id}" data-price="${p.price||0}" data-cost="${p.costPrice||0}">${p.name}</option>`).join('')}</select><input type="number" class="rq" value="${item?.qty||1}" min="1" data-eh-input="updRT"><input type="number" class="rpr" step="0.01" data-eh-input="updRT" value="${item?.unitPrice||products[0]?.price||0}"><div class="iv-tot rt">0.00</div><button class="ra del" style="width:30px;height:30px" data-eh-click="updRT" data-rm-parent="1">${icOrDot('x')}</button>`;
  $('retItems').appendChild(d);
  if(item) d.querySelector('.rp').value=item.productId||'';
  updRT();
  if(window.Menus&&window.Menus.enhanceSelect) window.Menus.enhanceSelect(d.querySelector('.rp'));
}
function updRIPrice(sel){
  const tp=$('retTp').value;
  const opt=sel.options[sel.selectedIndex];
  // مرتجع مبيعات: سعر البيع | مرتجع مشتريات: سعر التكلفة
  sel.closest('.iv-row').querySelector('.rpr').value=tp==='sale'?(opt.dataset.price||0):(opt.dataset.cost||0);
  updRT();
}
function updRT(){let t=0;document.querySelectorAll('#retItems .iv-row').forEach(r=>{const q=parseFloat(r.querySelector('.rq').value)||0,p=parseFloat(r.querySelector('.rpr').value)||0,s=q*p;r.querySelector('.rt').textContent=fmt(s);t+=s;});$('retTtl').textContent=fmt(t);}
async function saveRet(){const items=[];let total=0;document.querySelectorAll('#retItems .iv-row').forEach(r=>{const pid=r.querySelector('.rp').value,qty=parseFloat(r.querySelector('.rq').value)||0,price=parseFloat(r.querySelector('.rpr').value)||0;if(pid&&qty>0){const _rp=products.find(x=>x.id===pid);const unitCost=_rp?.costPrice||0;items.push({productId:pid,qty,unitPrice:price,unitCost,subtotal:qty*price});total+=qty*price;}});if(!items.length){toast('أضف صنف واحد على الأقل','err');return;}const pid=$('retPty').value,tp=$('retTp').value,pty=(tp==='sale'?customers:suppliers).find(x=>x.id===pid);const ret={returnType:tp,partyId:pid,partyName:pty?.name||'-',items,total,reason:$('retRs').value,date:$('retDt').value+'T12:00:00'};let sv=window.api?await window.api.saveReturn(ret):{...ret,id:uid(),date:ret.date||new Date().toISOString()};returns.push(sv);sv.items.forEach(item=>{const pi=products.findIndex(p=>p.id===item.productId);if(pi!==-1){
    if(sv.returnType==='sale'){
      // مرتجع مبيعات: البضاعة رجعت للمخزون
      products[pi].stock=(products[pi].stock||0)+item.qty;
    } else {
      // مرتجع مشتريات: البضاعة رجعت للمورد، تنقص من المخزون
      products[pi].stock=Math.max(0,(products[pi].stock||0)-item.qty);
    }
  }});closeM('mRet');rRets();saveAll();SFX.success();toast('تم تسجيل المرتجع');}
async function delRet(id){
  const ok=await confirmAction('هل تريد حذف هذا المرتجع؟',{ico:'trash',ok:'حذف',danger:true});if(!ok)return;
  const ret=returns.find(r=>r.id===id);
  if(ret?.items) ret.items.forEach(item=>{
    const pi=products.findIndex(p=>p.id===item.productId);
    if(pi!==-1){
      if(ret.returnType==='sale'){
        // كان قد زاد المخزون، دلوقتي نرجعه
        products[pi].stock=Math.max(0,(products[pi].stock||0)-item.qty);
      } else {
        // كان قد نقص المخزون، دلوقتي نرجعه
        products[pi].stock=(products[pi].stock||0)+item.qty;
      }
    }
  });
  if(window.api) await window.api.deleteReturn(id);
  returns=returns.filter(r=>r.id!==id);
  rRets();saveAll();SFX.del();toast('تم الحذف');
}

// ════════════════════════════════════════
// PROFITS
// ════════════════════════════════════════
// Cost figures are gated by cost.view — the same
// check for the products cost column and the order
// detail. Fail-open when the team module is not loaded (pre-sign-in
// the resolver itself is fail-open; see js/team.js can()).
function canSeeCost(){
  try { if (typeof App !== 'undefined' && App.team && typeof App.team.can === 'function') return App.team.can('cost.view'); } catch (e) {}
  return true;
}
function calcPr(){
  const fr=$('prFrom')?.value,to=$('prTo')?.value;
  // Profits read the unified feed (local + projected).
  const feed=(typeof buildUnifiedFeed==='function')?buildUnifiedFeed():{sales:sales,missingCostCount:0,missingCostLines:[]};
  let fS=[...feed.sales],fP=[...purchases],fE=[...expenses];
  if(fr){fS=fS.filter(s=>s.date>=fr);fP=fP.filter(p=>p.date>=fr);fE=fE.filter(e=>e.date>=fr);}
  if(to){fS=fS.filter(s=>s.date<=to+'T23:59:59');fP=fP.filter(p=>p.date<=to+'T23:59:59');fE=fE.filter(e=>e.date<=to+'T23:59:59');}
  // Coverage line (N3, design Cache and manual sync): "showing X of
  // Y orders in range" — X is the sales in the selected period, Y
  // the whole unified feed. A partial sync, or a range starting
  // before the 90-day cache window (HISTORY_DAYS in js/sync.js),
  // warns that the numbers may be incomplete.
  var _cov=$('prCoverage');
  if(_cov){
    var _txt='عرض '+fS.length+' من '+feed.sales.length+' عملية بيع'+((fr||to)?' في الفترة المحددة':'');
    var _warns=[];
    try{ if(typeof App!=='undefined'&&App.sync&&typeof App.sync.getSyncStatus==='function'&&App.sync.getSyncStatus().partial) _warns.push('مزامنة جزئية — ممكن تكون بعض الطلبات ناقصة'); }catch(e){}
    var _win=new Date(Date.now()-90*24*3600*1000);
    var _winStr=_win.getFullYear()+'-'+String(_win.getMonth()+1).padStart(2,'0')+'-'+String(_win.getDate()).padStart(2,'0');
    if(fr&&fr<_winStr) _warns.push('الفترة قبل '+_winStr+' مش في النسخة المحفوظة (آخر 90 يوم بس)');
    if(_warns.length) _txt+=' — '+_warns.join('؛ ');
    _cov.textContent=_txt;
  }
  // 1.1.8 item 9b (D2): headline revenue is COLLECTED only
  // (js/money.js) — credit never enters it.
  const rev=collectedRevenue(fS).amount;
  // تكلفة البضاعة المباعة فعلاً = كمية مباعة × سعر تكلفة المنتج.
  // Projected lines use only their stamped unitCost: a missing stamp
  // contributes 0 and is counted in the missing-cost note below —
  // the local costPrice is never substituted for a store order.
  const cogs=cogsFor(fS,products);
  // مرتجعات مبيعات في الفترة تقلل الإيراد
  const fR=returns.filter(r=>{
    if(!r.date) return false;
    if(fr&&r.date<fr) return false;
    if(to&&r.date>to+'T23:59:59') return false;
    return true;
  });
  const retSaleAmt=fR.filter(r=>r.returnType==='sale').reduce((a,r)=>a+(r.total||0),0);
  // مرتجعات مشتريات في الفترة تقلل التكلفة
  const retPurchAmt=fR.filter(r=>r.returnType==='purchase').reduce((a,r)=>a+(r.total||0),0);
  const netRev=rev-retSaleAmt;
  const netCogs=Math.max(0,cogs-retPurchAmt);
  const exp=fE.reduce((a,e)=>a+(parseFloat(e.amount)||0),0);
  const cost=netCogs;
  const gr=netRev-cost,net=gr-exp,mg=netRev?((net/netRev)*100).toFixed(1):0;
  // Without cost.view the cost-derived cards are
  // dashes, not numbers — a shown net profit would let the cost be
  // derived (cost = revenue - expenses - net). Revenue and expenses
  // are not cost figures and still show.
  var showCost = canSeeCost();
  var _costCard = showCost
    ? `<div class="pr-c"><div class="pr-l">${icOrDot('box')} تكلفة البضاعة المباعة</div><div class="pr-v dn" data-count="${cost}" data-prefix="" data-suffix=" ${cfg.currency||'ج.م'}">0</div></div>`
    : `<div class="pr-c"><div class="pr-l">${icOrDot('box')} تكلفة البضاعة المباعة</div><div class="pr-v dn">—</div></div>`;
  var _grossCard = showCost
    ? `<div class="pr-c"><div class="pr-l">${icOrDot('chart')} إجمالي الربح</div><div class="pr-v ${gr>=0?'up':'dn'}" data-count="${Math.abs(gr)}" data-prefix="${gr<0?'-':''}" data-suffix=" ${cfg.currency||'ج.م'}">0</div></div>`
    : `<div class="pr-c"><div class="pr-l">${icOrDot('chart')} إجمالي الربح</div><div class="pr-v">—</div></div>`;
  var _netCard = showCost
    ? `<div class="pr-c gld"><div class="pr-l">${icOrDot('money')} صافي الربح</div><div class="pr-v gl" data-count="${Math.abs(net)}" data-prefix="${net<0?'-':''}" data-suffix=" ${cfg.currency||'ج.م'}">0</div></div>`
    : `<div class="pr-c gld"><div class="pr-l">${icOrDot('money')} صافي الربح</div><div class="pr-v gl">—</div></div>`;
  var _mgCard = showCost
    ? `<div class="pr-c"><div class="pr-l">${icOrDot('chart')} هامش الربح</div><div class="pr-v ${net>=0?'up':'dn'}" data-count="${Math.abs(mg)}" data-prefix="${net<0?'-':''}" data-suffix="%">0</div></div>`
    : `<div class="pr-c"><div class="pr-l">${icOrDot('chart')} هامش الربح</div><div class="pr-v">—</div></div>`;
  $('prCards').innerHTML=`
    <div class="pr-c"><div class="pr-l">${icOrDot('money')} إجمالي الإيرادات</div><div class="pr-v up" data-count="${netRev}" data-prefix="" data-suffix=" ${cfg.currency||'ج.م'}">0</div><div style="font-size:10px;color:var(--t3);margin-top:4px">${retSaleAmt>0?'بعد خصم مرتجعات:'+curr(retSaleAmt):''}</div></div>
    ${_costCard}
    <div class="pr-c"><div class="pr-l">${icOrDot('wallet')} المصروفات</div><div class="pr-v dn" data-count="${exp}" data-prefix="" data-suffix=" ${cfg.currency||'ج.م'}">0</div></div>
    ${_grossCard}
    ${_netCard}
    ${_mgCard}`;
  animateCounters();
  // The donut's segments are net/cost/expenses —
  // without cost.view it is cleared, not drawn with a cost segment
  // or a net label (both would expose the cost).
  if (showCost) drawDonut(rev, cost, exp, net);
  else { const _ds=$('donutSvg'); if(_ds) _ds.innerHTML=''; const _dl=$('donutLabel'); if(_dl) _dl.textContent='—'; const _dg=$('donutLegend'); if(_dg) _dg.innerHTML=''; }
  // Per-product table — built from the unified feed only (the old
  // store merge is gone, and cost now comes from the sale lines'
  // stamped unitCost, the same rule as the headline COGS above —
  // not from total purchase cost, which overstated cost for products
  // bought in bulk. A line without a cost flags the row approximate.
  // 1.1.8 item 9b: the breakdown lives in js/money.js (D2).
  const bp=productProfitBreakdown(fS,products);
  // The per-product store merge is REMOVED (design:
  // no screen merges local and store data outside the unified feed).
  // The projected sales are already inside fS, so merging
  // storeProfit.byProduct here would double-count them. The store
  // box itself (renderStoreProfit) stays until a later review
  // demotes it to a reconciliation line.
  let storeProfit=null;
  if(window.StoreFBFactory&&window.StoreFBFactory.computeStoreProfit){
    storeProfit=window.StoreFBFactory.computeStoreProfit(storeOrders,products,{from:fr,to:to});
  }
  renderStoreProfit(storeProfit);
  // Missing-cost note: projected lines without a stamped unitCost are
  // approximate — the count and the viewable list live here.
  // 1.1.8 item 9a (B1): backfilled lines are a second approximate
  // bucket — today's cost, not the cost at sale time.
  const _bfCount=feed.backfilledCostCount||0;
  if(feed.missingCostCount>0||_bfCount>0){
    $('prCards').innerHTML+=`<div class="pr-c"><div class="pr-l">${icOrDot('alert')} أصناف بدون سعر تكلفة (تقريبي)</div><div style="font-size:13px;color:var(--t2);margin-top:4px">${feed.missingCostCount>0?`${feed.missingCostCount} صنف في طلبات المتجر بدون سعر تكلفة — مستبعدة من التكلفة. `:''}${_bfCount>0?`${_bfCount} صنف بتكلفة تقديرية من الـ backfill (تكلفة اليوم، مش تكلفة وقت البيع). `:''}<button class="btn btn-g btn-sm" data-eh-click="showMissingCostList">عرض القايمة</button></div></div>`;
  }
  // 1.1.8 item 9b — reconciliation line: the collected revenue
  // above dropped the credit, so the period's credit and prepaid
  // show here in the same card row, on the same feed and range.
  // (S1: dashboard revenue = profits revenue = day-close
  // "realised today" on the same feed and date.)
  try{
    const _credit=newCredit(fS).amount;
    const _prepaid=prepaidAmount(fS).amount;
    $('prCards').innerHTML+=`<div class="pr-c"><div class="pr-l">${icOrDot('layers')} مطابقة الفترة — محصّل / آجل / مدفوع مقدمًا</div><div style="font-size:13px;color:var(--t2);margin-top:4px;display:flex;gap:14px;flex-wrap:wrap"><span>المحصّل: <b>${curr(netRev)}</b></span><span>آجل الفترة: <b>${curr(_credit)}</b></span><span>مدفوع مقدمًا: <b>${curr(_prepaid)}</b></span></div><div style="font-size:11px;color:var(--t3);margin-top:4px">الآجل دين مش إيراد، والمدفوع مقدمًا طلبات اتدفعت ولسه متوصّلتش — الاتنين برّه الإيراد.</div></div>`;
  }catch(e){}
  // Per-KPI source split — how much of the revenue is
  // manual vs store-projected. Click a part to drill down to the
  // records behind it (source IDs included).
  try{
    if(typeof kpiSourceSplit==='function'){
      var rs=kpiSourceSplit('revenue');
      $('prCards').innerHTML+=`<div class="pr-c"><div class="pr-l">${icOrDot('layers')} الإيراد حسب المصدر</div><div style="font-size:13px;color:var(--t2);margin-top:4px;display:flex;gap:10px;flex-wrap:wrap"><button class="btn btn-g btn-sm" data-eh-click="showSourceSplit" data-a0="revenue">محلي: ${curr(rs.local.amount)} (${rs.local.count})</button><button class="btn btn-g btn-sm" data-eh-click="showSourceSplit" data-a0="revenue">متجر: ${curr(rs.projected.amount)} (${rs.projected.count})</button></div></div>`;
    }
  }catch(e){}
  renderSalesByPeriod();
  const bpSorted=Object.entries(bp).sort((a,b)=>(b[1].rev-b[1].cost)-(a[1].rev-a[1].cost));
  // Without cost.view the cost and profit cells are
  // dashes, not figures (revenue still shows).
  $('prByProd').innerHTML=bpSorted.map(([pid,d],i)=>{const prod=products.find(p=>p.id===pid),pr=d.rev-d.cost;return`<tr><td style="font-weight:700">${prod?.name||pid}</td><td style="text-align:center">${d.qty}</td><td class="mn-t mg">${curr(d.rev)}</td><td class="mn-t mr">${(!showCost||d.missingCost)?'—':curr(d.cost)}</td><td class="mn-t ${(!showCost||d.missingCost)?'':(pr>=0?'mo2':'mr')}" style="font-weight:700" title="${(showCost&&d.missingCost)?'سعر التكلفة ناقص لصنف أو أكثر — الربح غير محسوب':''}">${(!showCost||d.missingCost)?'—':curr(pr)}</td></tr>`;}).join('')||'<tr><td colspan="5" style="text-align:center;padding:20px;color:var(--t3)">لا توجد بيانات</td></tr>';
  const bc={};fE.forEach(e=>{bc[e.category]=(bc[e.category]||0)+parseFloat(e.amount||0);});
  $('expSum').innerHTML=Object.entries(bc).map(([c,a])=>`<tr><td>${c}</td><td class="mn-t mr">${curr(a)}</td></tr>`).join('')||'<tr><td colspan="2" style="text-align:center;padding:20px;color:var(--t3)">لا توجد مصروفات</td></tr>';
  calcDebt();
  initMonthlyYear(fS);
  renderMonthly(fS);
  // 1.1.8 item 21: the day-close card lives on this page.
  try{ if(typeof renderDailyCloseCard==='function') renderDailyCloseCard(); }catch(e){}
}
// Store account card (B6): revenue + cost of goods + gross for the
// realised store orders in the period. Cost is '—' when every costed
// item is missing its cost; gross is marked approximate while any
// item lacks a cost, because the cost total excludes it.
function renderStoreProfit(sp){
  const badge=$('storeProfitBadge'), body=$('storeProfitBody');
  if(!badge||!body) return;
  if(!window.StoreFB||!window.StoreFB.state.connected){
    badge.textContent='غير متصل';
    body.innerHTML='<div style="font-size:13px;color:var(--t3)">سجّل دخول المتجر من شاشة الدخول عشان يظهر حساب المتجر هنا.</div>';
    return;
  }
  if(!sp){ badge.textContent='—'; body.innerHTML=''; return; }
  badge.textContent='متصل';
  // Without cost.view the store cost and gross are
  // dashes; the revenue is not a cost figure and still shows. The
  // missing-cost note carries no figures, so it stays.
  const showCost = canSeeCost();
  const costHtml = !showCost ? '—' : ((sp.cogs>0||sp.missingCount===0)?curr(sp.cogs):'—');
  const grossHtml = !showCost ? '—' : curr(sp.gross);
  body.innerHTML=`
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">
      <div class="pr-c"><div class="pr-l">إيراد المتجر</div><div class="pr-v up" style="font-size:20px">${curr(sp.revenue)}</div></div>
      <div class="pr-c"><div class="pr-l">تكلفة بضاعة المتجر</div><div class="pr-v dn" style="font-size:20px">${costHtml}</div></div>
      <div class="pr-c"><div class="pr-l">إجمالي ربح المتجر${(showCost&&sp.missingCount>0)?' (تقريبي)':''}</div><div class="pr-v ${!showCost?'':(sp.gross>=0?'up':'dn')}" style="font-size:20px">${grossHtml}</div></div>
    </div>
    ${sp.missingCount>0?`<div style="font-size:12px;color:var(--t3);margin-top:12px">${sp.missingCount} صنف في طلبات المتجر بدون سعر تكلفة — مستبعدة من التكلفة وتظهر بشرطة (—) بدل رقم مخترع.</div>`:''}`;
}

// ════════════════════════════════════════
// CUSTOMER HISTORY
// ════════════════════════════════════════
function openSupHistory(supId){
  if(!supId) return;
  const s=suppliers.find(x=>x.id===supId);
  if(!s){toast('المورد غير موجود','err');return;}
  const supPurchs=[...purchases].filter(p=>p.supplierId===supId).sort((a,b)=>new Date(b.date)-new Date(a.date));
  const supRets=[...returns].filter(r=>r.returnType==='purchase'&&r.partyId===supId);
  const totalPurchased=supPurchs.reduce((a,p)=>a+(p.total||0),0);
  const totalReturned=supRets.reduce((a,r)=>a+(r.total||0),0);
  const netPurchased=totalPurchased-totalReturned;
  $('mSupHisT').textContent='تاريخ'+s.name;
  $('mSupHisStats').innerHTML=`
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:16px">
      <div class="pr-c"><div class="pr-l">${icOrDot('box')} عدد الفواتير</div><div class="pr-v up" style="font-size:22px">${supPurchs.length}</div></div>
      <div class="pr-c"><div class="pr-l">${icOrDot('money')} إجمالي المشتريات</div><div class="pr-v dn" style="font-size:18px">${curr(totalPurchased)}</div></div>
      <div class="pr-c"><div class="pr-l">${icOrDot('undo')} المرتجعات</div><div class="pr-v mo2" style="font-size:18px">${curr(totalReturned)}</div></div>
      <div class="pr-c"><div class="pr-l">${icOrDot('receipt')} الصافي</div><div class="pr-v dn" style="font-size:18px">${curr(netPurchased)}</div></div>
    </div>`;
  $('mSupHisList').innerHTML=supPurchs.length?supPurchs.map(p=>`<tr>
    <td><span class="ci">${getInvDisplay(p.id,p.invNum)}</span></td>
    <td>${fdt(p.date)}</td>
    <td>${p.items?.length||0} صنف</td>
    <td class="mn-t mr">${curr(p.total)}</td>
    <td style="color:var(--t2)">${p.notes||'-'}</td>
    <td><button class="ra view" data-eh-click="printPurchInvoice" data-a0="${p.id}" title="طباعة">${icOrDot('printer')}</button></td>
  </tr>`).join(''):'<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--t3)">لا توجد فواتير شراء</td></tr>';
  $('mSupHis').classList.remove('hidden');
}

// Local-sale customer lookup for the unified debt key: the
// phone/name come from the customers table by customerId; when the
// customer is gone, the invoice's own customerName is used.
function localCustomerFor(s){
  if(!s || s.source==='store') return null;
  const c=(typeof customers!=='undefined'?customers:[]).find(x=>x.id===s.customerId);
  if(c) return { phone: c.phone||'', name: c.name||'' };
  return { phone: '', name: s.customerName||'' };
}

function calcDebt(){
  // 1.1.8 item 11: a thin wrapper over js/money.js buildDebtGroups —
  // the same function the debts page uses, so the profits summary
  // and the debts page can never disagree (S2).
  const el=$('debtList'); if(!el) return;
  const feed=(typeof buildUnifiedFeed==='function')?buildUnifiedFeed():{sales:sales};
  const groups=buildDebtGroups(feed.sales,(typeof syncCodDebts==='function')?syncCodDebts(feed):[],{today:(typeof td==='function')?td():new Date().toISOString().split('T')[0],graceDays:debtGraceDaysOf(cfg),customerFor:localCustomerFor});
  const rows=groups.groups.filter(g=>g.total>0);
  el.innerHTML=rows.length?rows.map(g=>{
    const remain=g.total;
    const viewBtn=g.storeOrderId
      ?`<button class="btn btn-g btn-sm" data-eh-click="showStoreOrderDetail" data-a0="${g.storeOrderId}">عرض الطلب</button>`
      :`<button class="btn btn-g btn-sm" data-eh-click="nav" data-a0="debts">عرض في الديون</button>`;
    return`<tr>
      <td style="font-weight:700;cursor:pointer" data-eh-click="nav" data-a0="debts" title="فتح صفحة الديون">${g.name}${g.invoices.some(i=>i.source==='store')?' <span class="bx bx-b" style="font-size:9px">متجر</span>':''}</td>
      <td style="text-align:center">${g.count}</td>
      <td class="mn-t mg">${curr(g.total+g.paid)}</td>
      <td class="mn-t mo2">${curr(g.paid)}</td>
      <td class="mn-t mr" style="font-weight:700">${curr(remain)}</td>
      <td>${viewBtn}</td>
    </tr>`;
  }).join(''):`<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--t3)">${icOrDot('check')} لا توجد ديون مستحقة</td></tr>`;
  // COD debt management button (delivered-but-unpaid
  // store orders have their own lifecycle: created -> paid /
  // partially-paid / written-off, or voided on cancellation).
  try{
    const debts=(typeof syncCodDebts==='function')?syncCodDebts():[];
    const open=debts.filter(d=>d.state==='created'||d.state==='partially-paid');
    const host=$('debtList')&&$('debtList').closest&&$('debtList').closest('.cd');
    if(host){
      var old=document.getElementById('codDebtBtnRow');
      if(old&&old.remove) old.remove();
      if(debts.length){
        var row=document.createElement('div');
        row.id='codDebtBtnRow';
        row.style.cssText='display:flex;justify-content:flex-end;margin-top:10px';
        var btn=document.createElement('button');
        btn.className='btn btn-p btn-sm';
        btn.textContent='إدارة ديون COD ('+open.length+' مفتوحة)';
        if(btn.addEventListener) btn.addEventListener('click',showCodDebts);
        row.appendChild(btn);
        host.appendChild(row);
      }
    }
  }catch(e){}
}

// ════════════════════════════════════════
// COD DEBT LIFECYCLE
// A delivered-but-unpaid COD order is a debt row: created -> paid |
// partially-paid | written-off (owner action with a reason, logged).
// Cancellation after delivery voids the debt with a reversing entry
// linked to the original order — never a silent delete. Rows persist
// in localStorage; the order document stays the source of truth for
// the amount and the payment status, so a sync re-derives the state.
// ════════════════════════════════════════
var COD_DEBT_KEY='sb_coddebts_v1';
function loadCodDebts(){ try{ return JSON.parse(localStorage.getItem(COD_DEBT_KEY)||'[]'); }catch(e){ return []; } }
function saveCodDebts(list){ try{ localStorage.setItem(COD_DEBT_KEY,JSON.stringify(list||[])); }catch(e){} }

// Pure reconciliation: stored rows + the current feed -> fresh rows.
// Creates a row for every delivered-unpaid COD sale; a row whose
// order is now cod_paid becomes paid; a row whose order was cancelled
// after delivery becomes voided with a reversing entry. Rows whose
// order left the feed (aged out of the window) are kept as-is.
function buildCodDebts(feed, stored){
  var byId={};
  (stored||[]).forEach(function(d){
    if(!d||!d.orderId) return;
    byId[d.orderId]=Object.assign({},d,{history:(d.history||[]).slice()});
  });
  var f=feed||{projected:[],excluded:[]};
  var feedById={};
  (f.projected||[]).forEach(function(s){ feedById[s.orderId]=s; });
  (f.projected||[]).forEach(function(s){
    if(!s.codDebt) return;
    if(!byId[s.orderId]){
      byId[s.orderId]={
        orderId:s.orderId, sourceOrderId:s.sourceOrderId||'', customerName:s.customerName||'',
        phone:s.phone||'', amountDue:s.amountDue||0, paid:0, state:'created',
        history:[{type:'created', at:new Date().toISOString(), amount:s.amountDue||0}],
      };
    }else{
      byId[s.orderId].amountDue=s.amountDue||byId[s.orderId].amountDue;
      byId[s.orderId].customerName=s.customerName||byId[s.orderId].customerName;
    }
  });
  Object.keys(byId).forEach(function(id){
    var d=byId[id];
    var s=feedById[id];
    var excluded=(f.excluded||[]).find(function(e){ return e.orderId===id; });
    if(d.state==='written-off'||d.state==='voided') return;
    if(s&&s.paymentStatus==='cod_paid'&&d.state!=='paid'){
      d.paid=d.amountDue;
      d.state='paid';
      // N4: stamp the flip from the order's last-change time when it
      // is known (setStoreOrderPayment stamps updatedAt at the flip),
      // not from the day this sync first noticed the flip.
      var flipAt=null;
      try{ var fu=s.updatedAt?new Date(s.updatedAt):null; if(fu&&!isNaN(fu.getTime())) flipAt=fu.toISOString(); }catch(e){ flipAt=null; }
      d.history.push({type:'paid', at:flipAt||new Date().toISOString(), amount:d.amountDue});
      try{ if(typeof logActivity==='function') logActivity('cod-paid',id+' '+d.amountDue); }catch(e){}
    }else if(excluded&&(excluded.reason==='cancelled'||excluded.reason==='expired'||excluded.reason==='returned')&&d.state!=='voided'){
      var remaining=d.amountDue-(d.paid||0);
      d.state='voided';
      d.history.push({type:'void', at:new Date().toISOString(), amount:-remaining, note:excluded.reason==='returned'?'returned after delivery':'cancelled after delivery'});
      try{ if(typeof logActivity==='function') logActivity('cod-void',id+' -'+remaining); }catch(e){}
    }
  });
  return Object.keys(byId).map(function(k){ return byId[k]; });
}

function recordCodPayment(debts, orderId, amount){
  var list=debts||[];
  var d=list.find(function(x){ return x.orderId===orderId; });
  if(!d) return { error:'not-found' };
  if(d.state==='paid'||d.state==='written-off'||d.state==='voided') return { error:'closed' };
  var amt=parseFloat(amount)||0;
  if(amt<=0) return { error:'amount' };
  var remaining=d.amountDue-(d.paid||0);
  if(amt>remaining) amt=remaining;
  d.paid=(d.paid||0)+amt;
  d.state=(d.paid>=d.amountDue)?'paid':'partially-paid';
  d.history.push({type:(d.state==='paid'?'paid':'partial'), at:new Date().toISOString(), amount:amt});
  try{ if(typeof logActivity==='function') logActivity('cod-payment',orderId+' +'+amt); }catch(e){}
  return { debts:list, debt:d };
}

function writeOffCodDebt(debts, orderId, reason){
  var list=debts||[];
  var d=list.find(function(x){ return x.orderId===orderId; });
  if(!d) return { error:'not-found' };
  if(d.state==='paid'||d.state==='voided') return { error:'closed' };
  if(!reason||!String(reason).trim()) return { error:'reason' };
  d.state='written-off';
  d.writeOffReason=String(reason).trim();
  d.history.push({type:'written-off', at:new Date().toISOString(), amount:0, note:d.writeOffReason});
  try{ if(typeof logActivity==='function') logActivity('cod-writeoff',orderId+' '+d.writeOffReason); }catch(e){}
  return { debts:list, debt:d };
}

function syncCodDebts(feed){
  // feed is optional: callers that already built it (rDash, calcDebt,
  // the debts page) pass it in so the feed is not rebuilt twice.
  var f=feed||((typeof buildUnifiedFeed==='function')?buildUnifiedFeed():{projected:[],excluded:[]});
  var debts=buildCodDebts(f,loadCodDebts());
  saveCodDebts(debts);
  return debts;
}

// COD management view: every debt row with its state, paid/remaining,
// and the two owner actions (record a payment, write off with a reason).
function showCodDebts(){
  var debts=syncCodDebts();
  if(!debts.length){ toast('مفيش ديون COD'); return; }
  // 1.1.8 item 11 (Q8): write-off is owner-only — the controls are
  // not rendered at all for anyone else (not just disabled).
  var canWriteOff=(typeof isOwner==='function')?isOwner():false;
  var stateLbl={created:'جديد', 'partially-paid':'مدفوع جزئياً', paid:'مدفوع', 'written-off':'مشطوب', voided:'ملغي (قيد عكسي)'};
  var rows=debts.map(function(d){
    var remain=d.amountDue-(d.paid||0);
    var open=d.state==='created'||d.state==='partially-paid';
    return '<tr><td><span class="ci">#'+escHtml(String(d.orderId||'').slice(-6))+'</span><br><span style="font-size:11px;color:var(--t3)">'+escHtml(d.customerName||'')+'</span></td>'
      +'<td class="mn-t mg">'+curr(d.amountDue)+'</td>'
      +'<td class="mn-t mo2">'+curr(d.paid||0)+'</td>'
      +'<td class="mn-t mr" style="font-weight:700">'+curr(remain)+'</td>'
      +'<td>'+(stateLbl[d.state]||d.state)+(d.writeOffReason?'<br><span style="font-size:11px;color:var(--t3)">'+escHtml(d.writeOffReason)+'</span>':'')+'</td>'
      +'<td>'+(open
        ?'<div style="display:flex;gap:6px;align-items:center"><input type="number" id="codPay_'+escHtml(d.orderId)+'" placeholder="المبلغ" min="1" style="width:90px;padding:6px 8px"><button class="btn btn-p btn-sm" data-eh-click="recordCodPaymentUI" data-a0="\'+escHtml(d.orderId)+\'">دفعة</button></div>'
          +(canWriteOff?'<div style="display:flex;gap:6px;align-items:center;margin-top:6px"><input type="text" id="codReason_'+escHtml(d.orderId)+'" placeholder="سبب الشطب" style="width:90px;padding:6px 8px"><button class="btn btn-g btn-sm" data-eh-click="writeOffCodDebtUI" data-a0="\'+escHtml(d.orderId)+\'">شطب</button></div>':'')
        :'<span style="font-size:12px;color:var(--t3)">مغلق</span>')+'</td></tr>';
  }).join('');
  showInfoModal('ديون الدفع عند الاستلام (COD)',
    '<div style="font-size:13px;color:var(--t2);margin-bottom:10px">طلبات اتوصلت ولسه فلوسها متجمعتش. سجّل الدفعات هنا، والشطب لازم يكون بسبب مكتوب وبيتسجل في سجل النشاط.</div>'
    +'<table><thead><tr><th>الطلب</th><th>المستحق</th><th>المدفوع</th><th>المتبقي</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>'+rows+'</tbody></table>');
}
function recordCodPaymentUI(orderId){
  // 1.1.8 item 11: a thin wrapper over recordDebtPayment
  // (js/debts.js) — the routing owner. A full payment ALSO flips the
  // order to cod_paid in Firestore through the outbox; the old
  // localStorage-only path was the bug (the order stayed a debt
  // after "payment"). Fail closed when the router is not loaded.
  if(typeof recordDebtPayment!=='function'){
    try{ if(typeof logActivity==='function') logActivity('cod-payment-blocked',orderId+' recordDebtPayment missing'); }catch(e){}
    toast('تعذر تسجيل الدفعة — أعد تحميل البرنامج','err');
    return;
  }
  var inp=$(('codPay_'+orderId));
  var amt=inp?parseFloat(inp.value)||0:0;
  var r=recordDebtPayment({kind:'store',orderId:orderId},amt);
  if(r&&typeof r.then==='function'){
    r.then(function(res){ recordCodPaymentUIDone(orderId,res); });
    return;
  }
  recordCodPaymentUIDone(orderId,r);
}
function recordCodPaymentUIDone(orderId,r){
  if(!r) return;
  if(r.error==='not-found'){ toast('الدين مش موجود','err'); return; }
  if(r.error==='closed'){ toast('الدين ده مقفول','err'); return; }
  if(r.error==='amount'){ toast('اكتب مبلغ صحيح أكبر من صفر','err'); return; }
  if(r.error==='forbidden'){ toast('دي مش من صلاحياتك','err'); return; }
  if(r.error){ toast('تعذر تسجيل الدفعة','err'); return; }
  toast(r.state==='paid'?'تم تحصيل الدين بالكامل':'تم تسجيل الدفعة');
  showCodDebts();
}
function writeOffCodDebtUI(orderId){
  // 1.1.8 item 11 (Q8): write-off is owner-only.
  if(typeof isOwner==='function'&&!isOwner()){
    try{ if(typeof logActivity==='function') logActivity('cod-writeoff-denied',orderId+' not owner'); }catch(e){}
    toast('الشطب للمالك بس','err');
    return;
  }
  var inp=$(('codReason_'+orderId));
  var reason=inp?inp.value:'';
  var debts=loadCodDebts();
  var r=writeOffCodDebt(debts,orderId,reason);
  if(r.error==='not-found'){ toast('الدين مش موجود','err'); return; }
  if(r.error==='closed'){ toast('الدين ده مقفول','err'); return; }
  if(r.error==='reason'){ toast('اكتب سبب الشطب الأول','err'); return; }
  saveCodDebts(r.debts);
  toast('تم شطب الدين');
  showCodDebts();
}

// ---- Per-KPI source splits, drill-down view ----
function showSourceSplit(metric){
  if(typeof kpiSourceSplit!=='function'){ toast('تقسيم المصادر غير متاح','err'); return; }
  var split=kpiSourceSplit(metric);
  var title={revenue:'الإيراد حسب المصدر', realised:'المحقق حسب المصدر', customers:'العملاء حسب المصدر', orders:'الطلبات حسب المصدر'}[metric]||('تقسيم المصدر: '+metric);
  function partHtml(label, part){
    var rows=(part.records||[]).map(function(r){
      return '<tr><td><span class="ci">'+escHtml(String(r.id||'').slice(-6)||'-')+'</span>'+(r.source==='store'?' <span class="bx bx-b" style="font-size:9px">متجر</span>':'')+'</td><td>'+escHtml(r.customer||'-')+'</td><td class="mn-t mg">'+curr(r.amount||0)+'</td><td style="font-size:12px;color:var(--t3)">'+escHtml(r.date?r.date.slice(0,10):'')+'</td></tr>';
    }).join('')||'<tr><td colspan="4" style="text-align:center;color:var(--t3)">لا توجد سجلات</td></tr>';
    return '<div style="font-weight:700;margin:12px 0 6px">'+label+' — '+part.count+' · '+curr(part.amount)+'</div><table><thead><tr><th>المعرّف</th><th>العميل</th><th>المبلغ</th><th>التاريخ</th></tr></thead><tbody>'+rows+'</tbody></table>';
  }
  showInfoModal(title, partHtml('محلي (يدوي)',split.local)+partHtml('متجر (مسقط)',split.projected));
}

// ════════════════════════════════════════
// MONTHLY / ANNUAL REPORT
// ════════════════════════════════════════
// The viewable missing-cost list. Shows every
// projected line without a stamped unitCost (order, product, qty) so
// the owner can see exactly which lines the profit is approximate for.
function showMissingCostList(){
  const feed=(typeof buildUnifiedFeed==='function')?buildUnifiedFeed():null;
  const list=feed?feed.missingCostLines:[];
  const bfList=feed?feed.backfilledCostLines||[]:[];
  if(!list.length&&!bfList.length){ toast('مفيش أصناف ناقصة تكلفة'); return; }
  const rows=list.map(l=>`<tr><td><span class="ci">#${escHtml(String(l.orderId||'').slice(-6))}</span></td><td style="font-weight:700">${escHtml(l.name||l.productId||'-')}</td><td style="text-align:center">${l.qty||0}</td></tr>`).join('');
  const bfRows=bfList.map(l=>`<tr><td><span class="ci">#${escHtml(String(l.orderId||'').slice(-6))}</span></td><td style="font-weight:700">${escHtml(l.name||l.productId||'-')}</td><td style="text-align:center">${l.qty||0}</td></tr>`).join('');
  showInfoModal('أصناف بدون سعر تكلفة',
    `<div style="font-size:13px;color:var(--t2);margin-bottom:10px">دي الطلبات اللي اتعملت قبل ما يتختم سعر التكلفة على السطور — الربح بتاعها تقريبي لأن التكلفة مستبعدة.</div>
    ${rows?`<table><thead><tr><th>الطلب</th><th>الصنف</th><th>الكمية</th></tr></thead><tbody>${rows}</tbody></table>`:'<div style="font-size:13px;color:var(--t2)">مفيش أصناف ناقصة تكلفة.</div>'}
    ${bfRows?`<div style="font-size:13px;font-weight:700;margin:16px 0 8px">تكلفة تقديرية (من الـ backfill)</div><div style="font-size:12px;color:var(--t2);margin-bottom:8px">السطور دي اتختمت بتكلفة اليوم، مش تكلفة وقت البيع — الربح بتاعها تقريبي.</div><table><thead><tr><th>الطلب</th><th>الصنف</th><th>الكمية</th></tr></thead><tbody>${bfRows}</tbody></table>`:''}`);
}

function initMonthlyYear(list){
  const sel=$('monthlyYear'); if(!sel) return;
  const years=new Set();
  const curY=new Date().getFullYear();
  (list||sales).forEach(s=>{if(s.date) years.add(s.date.slice(0,4));});
  expenses.forEach(e=>{if(e.date) years.add(e.date.slice(0,4));});
  if(!years.size) years.add(String(curY));
  sel.innerHTML=[...years].sort((a,b)=>b-a).map(y=>`<option value="${y}" ${y==curY?'selected':''}>${y}</option>`).join('');
  // 1.1.7: re-sync the themed monthlyYear after the refill.
  if(window.Menus&&window.Menus.refreshSelect) window.Menus.refreshSelect(sel);
}
function renderMonthly(list){
  // The monthly table's COGS, net and margin columns
  // are cost-derived — without cost.view they render as dashes.
  // Revenue and expenses still show. (Called from calcPr and
  // directly from the year select, so the check lives here.)
  const showCost = canSeeCost();
  const yr=$('monthlyYear')?.value||new Date().getFullYear();
  const months=['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  let totRev=0,totCogs=0,totExp=0;
  const uSales=list||sales;
  const rows=months.map((mName,mi)=>{
    const mStr=yr+'-'+String(mi+1).padStart(2,'0');
    const mSales=uSales.filter(s=>s.date?.startsWith(mStr));
    const mExps=expenses.filter(e=>e.date?.startsWith(mStr));
    // 1.1.8 item 9b (D2): monthly revenue is collected only.
    const rev=collectedRevenue(mSales).amount;
    const retAmt=returns.filter(r=>r.returnType==='sale'&&r.date?.startsWith(mStr)).reduce((a,r)=>a+(r.total||0),0);
    const netRev=rev-retAmt;
    const cogs=cogsFor(mSales,products);
    const exp=mExps.reduce((a,e)=>a+(parseFloat(e.amount)||0),0);
    const net=netRev-cogs-exp;
    const mg=netRev?((net/netRev)*100).toFixed(1):0;
    totRev+=netRev; totCogs+=cogs; totExp+=exp;
    if(!netRev&&!cogs&&!exp) return null;
    return {mName,netRev,cogs,exp,net,mg};
  }).filter(Boolean);
  const totNet=totRev-totCogs-totExp;
  const totMg=totRev?((totNet/totRev)*100).toFixed(1):0;
  $('monthlyTbl').innerHTML=(rows.length?rows.map(r=>`<tr>
    <td style="font-weight:600">${r.mName}</td>
    <td class="mn-t mg">${curr(r.netRev)}</td>
    <td class="mn-t mr">${showCost?curr(r.cogs):'—'}</td>
    <td class="mn-t mr">${curr(r.exp)}</td>
    <td class="mn-t ${showCost?(r.net>=0?'mo2':'mr'):''}" style="font-weight:700">${showCost?curr(r.net):'—'}</td>
    <td><span class="bx ${showCost?(r.net>=0?'bx-g':'bx-r'):''}">${showCost?r.mg+'%':'—'}</span></td>
  </tr>`).join(''):'<tr><td colspan="6" style="text-align:center;padding:20px;color:var(--t3)">لا توجد بيانات لهذه السنة</td></tr>')
  +(rows.length?`<tr style="background:var(--bg2);font-weight:700;border-top:2px solid var(--br)">
    <td style="padding:10px 14px">${icOrDot('chart')} الإجمالي ${yr}</td>
    <td class="mn-t mg" style="padding:10px 14px">${curr(totRev)}</td>
    <td class="mn-t mr" style="padding:10px 14px">${showCost?curr(totCogs):'—'}</td>
    <td class="mn-t mr" style="padding:10px 14px">${curr(totExp)}</td>
    <td class="mn-t ${showCost?(totNet>=0?'mo2':'mr'):''}" style="padding:10px 14px;font-weight:900">${showCost?curr(totNet):'—'}</td>
    <td style="padding:10px 14px"><span class="bx ${showCost?(totNet>=0?'bx-g':'bx-r'):''}">${showCost?totMg+'%':'—'}</span></td>
  </tr>`:'');
}

// ════════════════════════════════════════
// ANIMATED COUNTER
// ════════════════════════════════════════
function animateCounters(){
  document.querySelectorAll('[data-count]').forEach(el=>{
    const target=parseFloat(el.dataset.count)||0;
    const prefix=el.dataset.prefix||'';
    const suffix=el.dataset.suffix||'';
    const isFloat=target%1!==0||suffix.includes(cfg.currency||'ج.م');
    const dur=900, fps=60, steps=Math.round(dur/1000*fps);
    let frame=0;
    const ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2; // easeInOut
    const run=()=>{
      frame++;
      const progress=ease(Math.min(frame/steps,1));
      const val=target*progress;
      el.textContent=prefix+(isFloat?val.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}):Math.round(val).toLocaleString('en-US'))+suffix;
      if(frame<steps) requestAnimationFrame(run);
    };
    requestAnimationFrame(run);
  });
}

// ════════════════════════════════════════
// SMOOTH CURVE CHART (SVG)
// ════════════════════════════════════════
function drawCurveChart(containerId, days){
  const W=400,H=130,pad={t:16,r:12,b:24,l:12};
  const vals=days.map(d=>d.v);
  const mx=Math.max(...vals,1);
  const iw=W-pad.l-pad.r, ih=H-pad.t-pad.b;
  const pts=days.map((d,i)=>[
    pad.l + (i/(days.length-1||1))*iw,
    pad.t + ih - (d.v/mx)*ih
  ]);

  // smooth bezier path
  let path='M '+pts[0][0]+' '+pts[0][1];
  for(let i=1;i<pts.length;i++){
    const cx=(pts[i-1][0]+pts[i][0])/2;
    path+=` C ${cx} ${pts[i-1][1]}, ${cx} ${pts[i][1]}, ${pts[i][0]} ${pts[i][1]}`;
  }
  // fill path (close to bottom)
  let fill=path+` L ${pts[pts.length-1][0]} ${H-pad.b} L ${pts[0][0]} ${H-pad.b} Z`;

  const accentColor='var(--acc)';
  const tooltipId='sct-'+containerId;

  const svg=`<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" style="overflow:visible;display:block">
    <defs>
      <linearGradient id="cg-${containerId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--acc)" stop-opacity=".28"/>
        <stop offset="100%" stop-color="var(--acc)" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <!-- fill -->
    <path d="${fill}" fill="url(#cg-${containerId})"/>
    <!-- line -->
    <path d="${path}" fill="none" stroke="var(--acc)" stroke-width="2.2" stroke-linecap="round"
      style="stroke-dasharray:1000;stroke-dashoffset:1000;animation:dashIn 1s .1s var(--ease) forwards"/>
    <!-- dots + tooltips -->
    ${pts.map((p,i)=>`
      <circle cx="${p[0]}" cy="${p[1]}" r="4" fill="var(--acc)" opacity="${vals[i]?1:.3}"
        style="cursor:pointer;transition:r .15s"
        data-eh-mouseenter="__tipOn" data-tip="stt-${containerId}-${i}" data-r="6"
        data-eh-mouseleave="__tipOff" data-tip="stt-${containerId}-${i}" data-r="4"/>
      <g id="stt-${containerId}-${i}" style="opacity:0;transition:opacity .15s;pointer-events:none">
        <rect x="${p[0]-36}" y="${p[1]-30}" width="72" height="20" rx="6" fill="var(--card)" stroke="var(--bdr2)" stroke-width="1"/>
        <text x="${p[0]}" y="${p[1]-16}" text-anchor="middle" font-size="9" font-weight="600" fill="var(--t1)" font-family="-apple-system,Cairo,sans-serif">${curr(vals[i])}</text>
      </g>
    `).join('')}
    <!-- x labels -->
    ${days.map((d,i)=>`<text x="${pts[i][0]}" y="${H-4}" text-anchor="middle" font-size="9" fill="var(--t3)" font-family="-apple-system,Cairo,sans-serif" font-weight="600">${d.l}</text>`).join('')}
  </svg>`;

  const c=$(containerId);
  if(c) c.innerHTML=svg;
}
// animation keyframe for chart line
if(!document.getElementById('chartStyle')){
  const s=document.createElement('style');
  s.id='chartStyle';
  s.textContent='@keyframes dashIn{to{stroke-dashoffset:0}}';
  document.head.appendChild(s);
}

// ════════════════════════════════════════
// DONUT CHART
// ════════════════════════════════════════
function drawDonut(rev, cost, exp, net){
  const svg=$('donutSvg');
  const lbl=$('donutLabel');
  const leg=$('donutLegend');
  if(!svg) return;

  const cx=70,cy=70,R=54,r=36,τ=2*Math.PI;
  const total=rev||1;
  const segs=[
    {label:'إيراد صافي',val:Math.max(net,0),color:'var(--grn)'},
    {label:'تكلفة الشراء',val:cost,color:'var(--red)'},
    {label:'مصروفات',val:exp,color:'var(--gold)'},
  ].filter(s=>s.val>0);

  if(!segs.length){svg.innerHTML='';lbl.textContent='—';leg.innerHTML='';return;}

  const sumSegs=segs.reduce((a,s)=>a+s.val,0)||1;
  let angle=-Math.PI/2;
  let paths='';
  segs.forEach((seg,i)=>{
    const sweep=(seg.val/sumSegs)*τ;
    const x1=cx+R*Math.cos(angle), y1=cy+R*Math.sin(angle);
    const x2=cx+R*Math.cos(angle+sweep), y2=cy+R*Math.sin(angle+sweep);
    const xi1=cx+r*Math.cos(angle), yi1=cy+r*Math.sin(angle);
    const xi2=cx+r*Math.cos(angle+sweep), yi2=cy+r*Math.sin(angle+sweep);
    const large=sweep>Math.PI?1:0;
    const d=`M ${x1} ${y1} A ${R} ${R} 0 ${large} 1 ${x2} ${y2} L ${xi2} ${yi2} A ${r} ${r} 0 ${large} 0 ${xi1} ${yi1} Z`;
    const pct=Math.round((seg.val/sumSegs)*100);
    paths+=`<path d="${d}" fill="${seg.color}" opacity=".85"
      style="cursor:pointer;transform-origin:${cx}px ${cy}px;transition:transform .18s"
      data-eh-mouseenter="__tipOn" data-tip="dtip${i}" data-scale="1.06"
      data-eh-mouseleave="__tipOff" data-tip="dtip${i}" data-scale=""/>
      <g id="dtip${i}" style="opacity:0;transition:opacity .15s;pointer-events:none">
        <rect x="${cx-38}" y="${cy-12}" width="76" height="18" rx="5" fill="var(--card)" stroke="var(--bdr2)" stroke-width="1"/>
        <text x="${cx}" y="${cy+2}" text-anchor="middle" font-size="9" font-weight="700" fill="var(--t1)" font-family="-apple-system,Cairo,sans-serif">${pct}% — ${seg.label}</text>
      </g>`;
    angle+=sweep;
  });

  svg.innerHTML=paths;
  lbl.textContent=curr(Math.max(net,0));

  leg.innerHTML=segs.map(s=>`
    <div style="display:flex;align-items:center;gap:8px;font-size:11px">
      <span style="width:10px;height:10px;border-radius:3px;background:${s.color};flex-shrink:0;opacity:.85"></span>
      <span style="color:var(--t2);flex:1">${s.label}</span>
      <span style="font-weight:700;color:var(--t1);font-family:'JetBrains Mono',monospace;font-size:10px">${curr(s.val)}</span>
    </div>`).join('');
}

// ════════════════════════════════════════
// EXPENSES
// ════════════════════════════════════════
function rExps(){const l=[...expenses].sort((a,b)=>new Date(b.date)-new Date(a.date));$('expList').innerHTML=l.length?l.map((e,i)=>`<tr><td class="ci">${i+1}</td><td style="font-weight:700">${e.description}</td><td><span class="bx bx-b">${e.category}</span></td><td class="mn-t mr">${curr(e.amount)}</td><td>${fdt(e.date)}</td><td><div class="row-acts"><button class="ra edit" data-eh-click="editExp" data-a0="${e.id}">${icOrDot('edit')}</button><button class="ra del" data-eh-click="delExp" data-a0="${e.id}">${icOrDot('trash')}</button></div></td></tr>`).join(''):'<tr><td colspan="6">'+es(icOrDot('wallet'),'لا توجد مصروفات')+'</td></tr>';}
function openExpM(){['expId','expDs','expAm','expNt'].forEach(id=>$(id).value='');$('expDt').value=td();$('expCat').value='إيجار';$('mExpT').textContent='إضافة مصروف';$('mExp').classList.remove('hidden');}
function editExp(id){
  const e=expenses.find(x=>x.id===id); if(!e) return;
  $('expId').value=e.id; $('expDs').value=e.description||'';
  $('expAm').value=e.amount||''; $('expDt').value=e.date||td();
  $('expNt').value=e.notes||''; $('expCat').value=e.category||'إيجار';
  $('mExpT').textContent='تعديل المصروف';
  $('mExp').classList.remove('hidden');
}
async function saveExp(){
  const ds=$('expDs').value.trim(),am=parseFloat($('expAm').value);
  if(!ds||!am){toast('الوصف والمبلغ مطلوبان','err');return;}
  const existId=$('expId').value;
  const e={id:existId||null,description:ds,category:$('expCat').value,amount:am,date:$('expDt').value,notes:$('expNt').value};
  let sv=window.api?await window.api.saveExpense(e):{...e,id:e.id||uid()};
  if(existId){const i=expenses.findIndex(x=>x.id===existId);if(i!==-1)expenses[i]=sv;}else{expenses.push(sv);}
  closeM('mExp');rExps();saveAll();SFX.success();toast('تم حفظ المصروف');
}
async function delExp(id){const ok=await confirmAction('هل تريد حذف هذا المصروف؟',{ico:'trash',ok:'حذف',danger:true});if(!ok)return;if(window.api)await window.api.deleteExpense(id);expenses=expenses.filter(e=>e.id!==id);rExps();saveAll();toast('تم الحذف');}

// ════════════════════════════════════════
// PRINT INVOICE
// ════════════════════════════════════════
function printInvoice(saleId, type='sale'){
  const s=sales.find(x=>x.id===saleId);
  if(!s) return;
  const c=customers.find(x=>x.id===s.customerId);
  const co=cfg.companyName||'Store Manager';
  const cur=cfg.currency||'ج.م';
  const rows=s.items?.map(item=>{
    const p=products.find(x=>x.id===item.productId);
    return`<tr><td>${p?.name||item.productId}</td><td>${item.qty}</td><td>${fmt(item.unitPrice)} ${cur}</td><td>${fmt(item.subtotal)} ${cur}</td></tr>`;
  }).join('')||'';
  const html=`
  <div style="font-family:'Cairo',sans-serif;color:#000;max-width:700px;margin:auto;padding:32px 40px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:32px;border-bottom:2px solid #000;padding-bottom:16px">
      <div style="display:flex;align-items:center;gap:16px">
        ${localStorage.getItem('sb_logo')?`<img src="${localStorage.getItem('sb_logo')}" style="width:64px;height:64px;object-fit:contain;border-radius:10px">`:''}
        <div>
          <div style="font-size:24px;font-weight:900;letter-spacing:-1px">${co}</div>
          ${cfg.address?`<div style="font-size:12px;color:#666;margin-top:4px">${cfg.address}</div>`:''}
          ${cfg.phone?`<div style="font-size:12px;color:#666">${cfg.phone}</div>`:''}
          ${cfg.email?`<div style="font-size:12px;color:#666">${cfg.email}</div>`:''}
        </div>
      </div>
      <div style="text-align:left">
        <div style="font-size:20px;font-weight:700">فاتورة بيع</div>
        <div style="font-size:13px;color:#666;margin-top:4px">${s.invNum||('#'+s.id?.slice(-8))}</div>
        <div style="font-size:12px;color:#666">${fdt(s.date)}</div>
      </div>
    </div>
    <div style="margin-bottom:24px">
      <div style="font-size:11px;color:#999;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">العميل</div>
      <div style="font-size:16px;font-weight:700">${c?.name||s.customerName||'نقدي'}</div>
      ${c?.phone?`<div style="font-size:12px;color:#666">${c.phone}</div>`:''}
    </div>
    <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
      <thead>
        <tr style="background:#f5f5f5">
          <th style="padding:10px 14px;text-align:right;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">المنتج</th>
          <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">الكمية</th>
          <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">سعر الوحدة</th>
          <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">الإجمالي</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="display:flex;justify-content:flex-end">
      <div style="background:#f5f5f5;padding:16px 24px;border-radius:12px;min-width:220px">
        ${s.discountAmt>0?`<div style="display:flex;justify-content:space-between;gap:40px;font-size:13px;color:#666;margin-bottom:6px"><span>المجموع</span><span>${fmt(s.subTotal||s.total)} ${cur}</span></div><div style="display:flex;justify-content:space-between;gap:40px;font-size:13px;color:#e84545;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid #ddd"><span>خصم ${s.discountType==='pct'?s.discount+'%':''}</span><span>- ${fmt(s.discountAmt)} ${cur}</span></div>`:''}
        <div style="display:flex;justify-content:space-between;gap:40px;font-size:15px;font-weight:900">
          <span>الإجمالي</span><span>${fmt(s.total)} ${cur}</span>
        </div>
        ${s.payStatus==='partial'?`<div style="display:flex;justify-content:space-between;gap:40px;font-size:12px;color:#666;margin-top:6px"><span>مدفوع</span><span>${fmt(s.partialAmt||0)} ${cur}</span></div><div style="display:flex;justify-content:space-between;gap:40px;font-size:12px;color:#e84545;margin-top:4px"><span>المتبقي</span><span>${fmt((s.total||0)-(s.partialAmt||0))} ${cur}</span></div>`:s.payStatus==='unpaid'?`<div style="margin-top:8px;text-align:center;color:#e84545;font-size:12px;font-weight:700">${icOrDot('dot-r')} غير مدفوع</div>`:''}
      </div>
    </div>
    ${s.notes?`<div style="margin-top:20px;padding:12px 16px;background:#fffbe6;border-radius:8px;font-size:12px;color:#666">${icOrDot('file')} ${s.notes}</div>`:''}
    ${cfg.payTerms?`<div style="margin-top:12px;padding:10px 16px;background:#f0f6ff;border-radius:8px;font-size:12px;color:#0a84ff;border:1px solid #c7dcff">${icOrDot('wallet')} شروط الدفع: ${cfg.payTerms}</div>`:''}
    <div style="margin-top:32px;border-top:1px solid #eee;padding-top:16px">
      <div style="text-align:center;font-size:11px;color:#bbb">${cfg.invNote||('شكراً لتعاملكم معنا —'+co)}</div>
    </div>
  </div>`;
  SFX.print();
  const pw=window.open('','_blank','width=750,height=900');
  pw.document.write(`<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8">
    <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap" rel="stylesheet">
    <title>فاتورة #${s.id?.slice(-8)}</title>
    <style>body{margin:0;background:#fff}@media print{body{margin:0}}</style>
    </head><body>${html}</body></html>`);
  pw.document.close();
  printWindowAfterLoad(pw);
}

// ════════════════════════════════════════
// QUOTE / PRICE OFFER
// ════════════════════════════════════════
function openQuoteM(){
  $('qCust').innerHTML='<option value="">— نقدي —</option>'+customers.map(c=>`<option value="${c.id}">${c.name}</option>`).join('');
  $('qCr').textContent=cfg.currency||'ج.م';
  $('qDt').value=td();
  $('qItems').innerHTML='';
  $('qDisc').value=''; $('qDiscType').value='flat';
  $('qNt').value='';
  addQI(); updQT();
  $('mQuote').classList.remove('hidden');
}
function addQI(item=null){
  const d=document.createElement('div'); d.className='iv-row';
  d.innerHTML=`<select class="qp" data-eh-change="fQP" data-a0="__THIS__" style="flex:2">${products.map(p=>`<option value="${p.id}" data-pr="${p.price}">${p.name}</option>`).join('')}</select><input type="number" class="qq" value="${item?.qty||1}" min="1" data-eh-input="updQT"><input type="number" class="qpr" step="0.01" data-eh-input="updQT" value="${item?.unitPrice||products[0]?.price||0}"><div class="iv-tot qt">0.00</div><button class="ra del" style="width:30px;height:30px" data-eh-click="updQT" data-rm-parent="1">${icOrDot('x')}</button>`;
  $('qItems').appendChild(d);
  if(item) d.querySelector('.qp').value=item.productId||'';
  updQT();
  if(window.Menus&&window.Menus.enhanceSelect) window.Menus.enhanceSelect(d.querySelector('.qp'));
}
function fQP(s){ s.closest('.iv-row').querySelector('.qpr').value=s.options[s.selectedIndex].dataset.pr||0; updQT(); }
function updQT(){
  let sub=0;
  document.querySelectorAll('#qItems .iv-row').forEach(r=>{
    const q=parseFloat(r.querySelector('.qq').value)||0,p=parseFloat(r.querySelector('.qpr').value)||0,s=q*p;
    r.querySelector('.qt').textContent=fmt(s); sub+=s;
  });
  const dv=parseFloat($('qDisc')?.value)||0, dt=$('qDiscType')?.value||'flat';
  const da=dt==='pct'?sub*(dv/100):dv;
  $('qTtl').textContent=fmt(Math.max(0,sub-da));
}
function printQuote(){
  const items=[];
  document.querySelectorAll('#qItems .iv-row').forEach(r=>{
    const pid=r.querySelector('.qp').value,qty=parseFloat(r.querySelector('.qq').value)||0,price=parseFloat(r.querySelector('.qpr').value)||0;
    if(pid&&qty>0) items.push({productId:pid,qty,unitPrice:price,subtotal:qty*price});
  });
  if(!items.length){ toast('أضف صنف واحد على الأقل','err'); return; }
  const cid=$('qCust').value, c=customers.find(x=>x.id===cid);
  const co=cfg.companyName||'Store Manager', cur=cfg.currency||'ج.م';
  const logo=localStorage.getItem('sb_logo');
  const dv=parseFloat($('qDisc')?.value)||0, dt=$('qDiscType')?.value||'flat';
  let sub=items.reduce((a,i)=>a+i.subtotal,0);
  const da=dt==='pct'?sub*(dv/100):dv, total=Math.max(0,sub-da);
  const validity=$('qValidity')?.value||30;
  const expDate=new Date(); expDate.setDate(expDate.getDate()+parseInt(validity));
  const rows=items.map(item=>{
    const p=products.find(x=>x.id===item.productId);
    return`<tr><td>${p?.name||item.productId}</td><td style="text-align:center">${item.qty}</td><td style="text-align:center">${fmt(item.unitPrice)} ${cur}</td><td style="text-align:center">${fmt(item.subtotal)} ${cur}</td></tr>`;
  }).join('');
  const quoteNum='QUO-'+Date.now().toString().slice(-6);
  const html=`<div style="font-family:'Cairo',sans-serif;color:#000;max-width:700px;margin:auto;padding:32px 40px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:28px;border-bottom:3px solid #0a84ff;padding-bottom:16px">
      <div style="display:flex;align-items:center;gap:16px">
        ${logo?`<img src="${logo}" style="width:64px;height:64px;object-fit:contain;border-radius:10px">`:''}
        <div>
          <div style="font-size:24px;font-weight:900">${co}</div>
          ${cfg.address?`<div style="font-size:12px;color:#666;margin-top:2px">${cfg.address}</div>`:''}
          ${cfg.phone?`<div style="font-size:12px;color:#666">${cfg.phone}</div>`:''}
        </div>
      </div>
      <div style="text-align:left;background:#f0f6ff;padding:12px 18px;border-radius:12px">
        <div style="font-size:20px;font-weight:800;color:#0a84ff">${icOrDot('list')} عرض سعر</div>
        <div style="font-size:13px;color:#666;margin-top:4px">#${quoteNum}</div>
        <div style="font-size:11px;color:#666">التاريخ: ${fdt($('qDt').value+'T12:00:00')}</div>
        <div style="font-size:11px;color:#e84545;margin-top:2px">صالح حتى: ${fdt(expDate.toISOString())}</div>
      </div>
    </div>
    <div style="margin-bottom:20px;padding:12px 16px;background:#f9f9f9;border-radius:10px">
      <div style="font-size:11px;color:#999;margin-bottom:4px">مقدم إلى</div>
      <div style="font-size:16px;font-weight:700">${c?.name||'عميل عام'}</div>
      ${c?.phone?`<div style="font-size:12px;color:#666">${c.phone}</div>`:''}
    </div>
    <table style="width:100%;border-collapse:collapse;margin-bottom:20px">
      <thead><tr style="background:#0a84ff;color:#fff">
        <th style="padding:10px 14px;text-align:right;font-size:12px;font-weight:700">المنتج</th>
        <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700">الكمية</th>
        <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700">سعر الوحدة</th>
        <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700">الإجمالي</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="display:flex;justify-content:flex-end">
      <div style="background:#f0f6ff;padding:16px 24px;border-radius:12px;min-width:240px">
        ${da>0?`<div style="display:flex;justify-content:space-between;gap:40px;font-size:13px;color:#666;margin-bottom:6px"><span>المجموع</span><span>${fmt(sub)} ${cur}</span></div><div style="display:flex;justify-content:space-between;gap:40px;font-size:13px;color:#e84545;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid #ddd"><span>خصم</span><span>- ${fmt(da)} ${cur}</span></div>`:''}
        <div style="display:flex;justify-content:space-between;gap:40px;font-size:16px;font-weight:900;color:#0a84ff"><span>الإجمالي</span><span>${fmt(total)} ${cur}</span></div>
      </div>
    </div>
    ${$('qNt').value?`<div style="margin-top:16px;padding:10px 16px;background:#fffbe6;border-radius:8px;font-size:12px;color:#666">${icOrDot('file')} ${$('qNt').value}</div>`:''}
    ${cfg.payTerms?`<div style="margin-top:10px;padding:10px 16px;background:#f0f6ff;border-radius:8px;font-size:12px;color:#0a84ff">${icOrDot('wallet')} ${cfg.payTerms}</div>`:''}
    <div style="margin-top:28px;text-align:center;border-top:1px solid #eee;padding-top:14px;font-size:11px;color:#bbb">هذا عرض سعر وليس فاتورة رسمية — ${co}</div>
  </div>`;
  const pw=window.open('','_blank','width=750,height=950');
  pw.document.write(`<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8"><link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap" rel="stylesheet"><title>عرض سعر #${quoteNum}</title><style>body{margin:0;background:#fff}@media print{body{margin:0}}</style></head><body>${html}</body></html>`);
  pw.document.close();
  printWindowAfterLoad(pw);
  SFX.print();
}
function convertQuoteToSale(){
  // انقل بيانات عرض السعر لـ modal البيع
  const cid=$('qCust').value;
  closeM('mQuote');
  openSaleM();
  // انتظر الـ modal يفتح ثم املأ البيانات
  requestAnimationFrame(()=>{
    $('sCust').value=cid;
    $('qItems').querySelectorAll('.iv-row').forEach(r=>{
      // already cleared - rebuild from quote
    });
    // نسخ الأصناف
    const qRows=document.querySelectorAll('#qItems .iv-row');
    if(!qRows.length){
      // قراءة من الـ items array اللي بنيناه
      document.querySelectorAll('#sItems .iv-row:not(:first-child)').forEach(r=>r.remove());
    }
    toast('حوّل عرض السعر لفاتورة — راجع البيانات قبل الحفظ');
  });
}

// ════════════════════════════════════════
// EXPORT SALES CSV
// ════════════════════════════════════════
function exportSalesCSV(){
  let l=[...sales].sort((a,b)=>new Date(b.date)-new Date(a.date));
  const fr=$('sfr')?.value,to=$('sto')?.value;
  const custF=$('sCustFilter')?.value,payF=$('sPayFilter')?.value;
  if(fr)l=l.filter(s=>s.date>=fr);
  if(to)l=l.filter(s=>s.date<=to+'T23:59:59');
  if(custF)l=l.filter(s=>s.customerId===custF);
  if(payF)l=l.filter(s=>(s.payStatus||'paid')===payF);
  const payMap={paid:'مدفوع',partial:'جزئي',unpaid:'آجل'};
  const rows=[['رقم الفاتورة','العميل','التاريخ','الأصناف','الإجمالي','الخصم','بعد الخصم','حالة الدفع','المدفوع','المتبقي','ملاحظات']];
  l.forEach(s=>{
    const c=customers.find(x=>x.id===s.customerId);
    const remain=s.payStatus==='unpaid'?s.total:s.payStatus==='partial'?(s.total-(s.partialAmt||0)):0;
    rows.push([
      '#'+s.id?.slice(-8),
      c?.name||s.customerName||'نقدي',
      s.date?.split('T')[0]||'',
      s.items?.length||0,
      s.subTotal||s.total,
      s.discountAmt||0,
      s.total,
      payMap[s.payStatus||'paid'],
      s.payStatus==='partial'?(s.partialAmt||0):s.payStatus==='paid'?s.total:0,
      remain,
      s.notes||''
    ]);
  });
    var lines=rows.map(function(row){return row.map(function(v){var sv=String(v);return '"'+sv.split('"').join('""')+'"';}).join(',');});
  const csv=lines.join('\n');
  const bom='﻿';
  const blob=new Blob([bom+csv],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;
  a.download=`مبيعات_${td()}.csv`;a.click();URL.revokeObjectURL(url);
  toast('تم تصدير'+l.length+'فاتورة');
}

// ════════════════════════════════════════
// PRINT PURCHASE INVOICE
// ════════════════════════════════════════
function printPurchInvoice(purchId){
  const p=purchases.find(x=>x.id===purchId); if(!p) return;
  const sup=suppliers.find(x=>x.id===p.supplierId);
  const co=cfg.companyName||'Store Manager';
  const cur=cfg.currency||'ج.م';
  const rows=p.items?.map(item=>{
    const prod=products.find(x=>x.id===item.productId);
    return`<tr><td>${prod?.name||item.productId}</td><td style="text-align:center">${item.qty}</td><td style="text-align:center">${fmt(item.unitCost)} ${cur}</td><td style="text-align:center">${fmt(item.subtotal)} ${cur}</td></tr>`;
  }).join('')||'';
  const html=`
  <div style="font-family:'Cairo',sans-serif;color:#000;max-width:700px;margin:auto;padding:32px 40px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:32px;border-bottom:2px solid #000;padding-bottom:16px">
      <div style="display:flex;align-items:center;gap:16px">
        ${localStorage.getItem('sb_logo')?`<img src="${localStorage.getItem('sb_logo')}" style="width:64px;height:64px;object-fit:contain;border-radius:10px">`:''}
        <div>
          <div style="font-size:24px;font-weight:900;letter-spacing:-1px">${co}</div>
          ${cfg.address?`<div style="font-size:12px;color:#666;margin-top:4px">${cfg.address}</div>`:''}
          ${cfg.phone?`<div style="font-size:12px;color:#666">${cfg.phone}</div>`:''}
        </div>
      </div>
      <div style="text-align:left">
        <div style="font-size:20px;font-weight:700;color:#0a84ff">فاتورة شراء</div>
        <div style="font-size:13px;color:#666;margin-top:4px">${p.invNum||('#'+p.id?.slice(-8))}</div>
        <div style="font-size:12px;color:#666">${fdt(p.date)}</div>
      </div>
    </div>
    <div style="margin-bottom:24px">
      <div style="font-size:11px;color:#999;text-transform:uppercase;letter-spacing:.5px;margin-bottom:4px">المورد</div>
      <div style="font-size:16px;font-weight:700">${sup?.name||p.supplierName||'—'}</div>
      ${sup?.phone?`<div style="font-size:12px;color:#666">${sup.phone}</div>`:''}
    </div>
    <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
      <thead>
        <tr style="background:#f0f6ff">
          <th style="padding:10px 14px;text-align:right;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">المنتج</th>
          <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">الكمية</th>
          <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">سعر الوحدة</th>
          <th style="padding:10px 14px;text-align:center;font-size:12px;font-weight:700;border-bottom:1px solid #ddd">الإجمالي</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="display:flex;justify-content:flex-end">
      <div style="background:#f0f6ff;padding:16px 24px;border-radius:12px;min-width:220px">
        <div style="display:flex;justify-content:space-between;gap:40px;font-size:15px;font-weight:900">
          <span>إجمالي الشراء</span><span>${fmt(p.total)} ${cur}</span>
        </div>
      </div>
    </div>
    ${p.notes?`<div style="margin-top:20px;padding:12px 16px;background:#f0f6ff;border-radius:8px;font-size:12px;color:#666">${p.notes}</div>`:''}
    <div style="margin-top:40px;text-align:center;font-size:11px;color:#bbb;border-top:1px solid #eee;padding-top:12px">
      ${co} — فاتورة مشتريات داخلية
    </div>
  </div>`;
  const pw=window.open('','_blank','width=750,height=900');
  pw.document.write(`<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8">
    <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap" rel="stylesheet">
    <title>فاتورة شراء #${p.id?.slice(-8)}</title>
    <style>body{margin:0;background:#fff}@media print{body{margin:0}}</style>
    </head><body>${html}</body></html>`);
  pw.document.close();
  printWindowAfterLoad(pw);
}
// ---- App namespace (1.1.6 Step 0): named interface for other modules ----
App.sales = {
  renderDashboard: rDash,
  renderStoreDashboard: renderStoreDash,
  render: rSales,
  openSale: openSaleM,
  editSale,
  addSI,
  saveSale,
  deleteSale: delSale,
  markSalePaid,
  localCustomerFor,
  renderPurchases: rPurchs,
  openPurchM,
  editPurch,
  addPI,
  updPIPrice,
  updPT,
  savePurch,
  delPurch,
  renderSuppliers: rSups,
  openSupM,
  editSup,
  saveSup,
  delSup,
  setSalesPeriod,
  renderSalesByPeriod,
  renderReturns: rRets,
  openRetM,
  updRetPty,
  addRI,
  updRIPrice,
  updRT,
  saveRet,
  delRet,
  calculateProfit: calcPr,
  renderStoreProfit,
  showMissingCostList,
  buildCodDebts,
  loadCodDebts,
  saveCodDebts,
  recordCodPayment,
  writeOffCodDebt,
  syncCodDebts,
  showCodDebts,
  recordCodPaymentUI,
  writeOffCodDebtUI,
  showSourceSplit,
  openSupplierHistory: openSupHistory,
  calculateDebt: calcDebt,
  initMonthlyYear,
  renderMonthly,
  animateCounters,
  drawCurveChart,
  drawDonut,
  renderExpenses: rExps,
  openExpM,
  editExp,
  saveExp,
  delExp,
  printInvoice,
  openQuote: openQuoteM,
  addQI,
  fQP,
  updQT,
  printQuote,
  convertQuoteToSale,
  exportSalesCSV,
  printPurchInvoice,
};
