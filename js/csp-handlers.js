// CSP migration (1.1.9 §7.0) — generated from index.html inline
// event handlers. Each data-eh-<event>="N" attribute on a static
// element is bound here with addEventListener. The handler body is
// the ORIGINAL inline expression verbatim, inside a classic
// function so `this` is the element and `event` is in scope —
// exactly the inline-handler semantics. Do not hand-edit: re-run
// the migration if an index.html handler changes.
// Counts: 122 click, 27 change, 11 input, 3 keydown, 2 mouseover, 2 mouseout.
// 1.1.10: bind(8) was hand-edited (theme toggle became a checkbox:
// click -> change) — no migration generator exists in scripts/,
// so these counts were updated by hand with this note.
(function(){
  function bind(n, ev, fn){
    var el = document.querySelector('[data-eh-' + ev + '="' + n + '"]');
    if (el) el.addEventListener(ev, fn);
  }
  // index.html:970 onkeydown
  bind(1, 'keydown', function(event){ if(event.key==='Enter')storeSignInFromLogin() });
  // index.html:971 onkeydown
  bind(2, 'keydown', function(event){ if(event.key==='Enter')storeSignInFromLogin() });
  // index.html:974 onclick
  bind(3, 'click', function(event){ storeSignInFromLogin() });
  // index.html:984 onclick
  bind(4, 'click', function(event){ window.api?.close() });
  // index.html:985 onclick
  bind(5, 'click', function(event){ window.api?.minimize() });
  // index.html:986 onclick
  bind(6, 'click', function(event){ window.api?.maximize() });
  // index.html:988 onclick
  bind(7, 'click', function(event){ toggleLang() });
  // index.html:1019 onchange (1.1.10: theme toggle is a checkbox now)
  bind(8, 'change', function(event){ setThemeChecked(event.target.checked) });
  // index.html:990 onclick
  bind(9, 'click', function(event){ toggleNotif() });
  // index.html:1002 oninput
  bind(11, 'input', function(event){ spSearch(this.value) });
  // index.html:1002 onkeydown
  bind(12, 'keydown', function(event){ spKey(event) });
  // index.html:1018 onclick
  bind(13, 'click', function(event){ clearNotifs() });
  // index.html:1082 onclick
  bind(14, 'click', function(event){ openStoreSite() });
  // index.html:1083 onmouseover
  bind(15, 'mouseover', function(event){ this.style.color='var(--acctx)';this.style.borderColor='var(--accg)' });
  // index.html:1084 onmouseout
  bind(16, 'mouseout', function(event){ this.style.color='var(--t2)';this.style.borderColor='var(--bdr2)' });
  // index.html:1087 onclick
  bind(17, 'click', function(event){ openAccountM() });
  // index.html:1094 onclick
  bind(18, 'click', function(event){ doLogout() });
  // index.html:1095 onmouseover
  bind(19, 'mouseover', function(event){ this.style.background='var(--redg)';this.style.color='var(--red)';this.style.borderColor='var(--redg)' });
  // index.html:1096 onmouseout
  bind(20, 'mouseout', function(event){ this.style.background='var(--hov)';this.style.color='var(--t2)';this.style.borderColor='var(--bdr2)' });
  // index.html:1145 onclick
  bind(21, 'click', function(event){ nav('incomplete') });
  // index.html:1158 oninput — 1.1.9 item 5 retarget (merge): rProds() -> rProductsMerged().
  bind(22, 'input', function(event){ rProductsMerged() });
  // index.html:1158 onclick — 1.1.9 item 5 retarget (merge): openProdM() -> openNewProductChooser(this).
  bind(23, 'click', function(event){ openNewProductChooser(this) });
  // index.html:1168 onclick
  bind(24, 'click', function(event){ exportSalesCSV() });
  // index.html:1168 onclick
  bind(25, 'click', function(event){ openQuoteM() });
  // index.html:1168 onclick
  bind(26, 'click', function(event){ openSaleM() });
  // index.html:1169 onchange
  bind(27, 'change', function(event){ rSales() });
  // index.html:1169 onchange
  bind(28, 'change', function(event){ rSales() });
  // index.html:1169 onclick
  bind(29, 'click', function(event){ rSales() });
  // index.html:1169 onclick
  bind(30, 'click', function(event){ sfr.value='';sto.value='';sCustFilter.value='';sPayFilter.value='';rSales() });
  // index.html:1175 onclick
  bind(31, 'click', function(event){ openPurchM() });
  // index.html:1176 onclick
  bind(32, 'click', function(event){ rPurchs() });
  // index.html:1176 onclick
  bind(33, 'click', function(event){ pfr.value='';pto.value='';rPurchs() });
  // index.html:1182 oninput
  bind(34, 'input', function(event){ rCusts() });
  // index.html:1182 onclick
  bind(35, 'click', function(event){ openCustM() });
  // index.html:1188 oninput
  bind(36, 'input', function(event){ rSups() });
  // index.html:1188 onclick
  bind(37, 'click', function(event){ openSupM() });
  // index.html:1196 onclick
  bind(38, 'click', function(event){ openOrderM() });
  // index.html:1199 onclick
  bind(39, 'click', function(event){ setOrdersSource('store') });
  // index.html:1200 onclick
  bind(40, 'click', function(event){ setOrdersSource('local') });
  // index.html:1207 onchange
  bind(41, 'change', function(event){ rOrders() });
  // index.html:1217 onclick
  bind(42, 'click', function(event){ rOrders() });
  // index.html:1218 onclick
  bind(43, 'click', function(event){ oFr.value='';oTo.value='';ordFilter.value='';rOrders() });
  // index.html:1235 onchange
  bind(44, 'change', function(event){ rStoreOrders() });
  // index.html:1248 onchange
  bind(45, 'change', function(event){ rStoreOrders() });
  // index.html:1253 onclick
  bind(46, 'click', function(event){ storeOrdFilter.value='';storeOrdCancelFilter.value='';rStoreOrders() });
  // index.html:1256 onclick
  bind(47, 'click', function(event){ checkOrphanOrders() });
  // index.html:1287 onclick
  bind(48, 'click', function(event){ activateStoreTemplateSelected() });
  // index.html:1288 onclick
  bind(49, 'click', function(event){ rollbackStoreTemplate() });
  // index.html:1303 onchange
  bind(50, 'change', function(event){ rIncompleteOrders() });
  // index.html:1322 oninput
  bind(51, 'input', function(event){ rWebsiteProducts() });
  // index.html:1322 onclick
  bind(52, 'click', function(event){ openWebProductM() });
  // index.html:1335 onclick
  bind(53, 'click', function(event){ openWebCategoryM() });
  // index.html:1361 onchange
  bind(54, 'change', function(event){ uploadHeroImage(this) });
  // index.html:1362 onclick
  bind(55, 'click', function(event){ $('hpImageFile').click() });
  // index.html:1395 onclick
  bind(56, 'click', function(event){ saveWebsiteHomepage() });
  // index.html:1404 onclick
  bind(57, 'click', function(event){ openSelectedTemplatePreview() });
  // index.html:1405 onclick
  bind(58, 'click', function(event){ reloadWebsitePreview() });
  // index.html:1406 onclick
  bind(59, 'click', function(event){ openStoreSite() });
  // index.html:1416 onclick
  bind(60, 'click', function(event){ openRetM() });
  // index.html:1427 onclick
  bind(61, 'click', function(event){ calcPr() });
  // index.html:1443 onclick
  bind(62, 'click', function(event){ setSalesPeriod('day') });
  // index.html:1444 onclick
  bind(63, 'click', function(event){ setSalesPeriod('week') });
  // index.html:1445 onclick
  bind(64, 'click', function(event){ setSalesPeriod('month') });
  // index.html:1479 onchange
  bind(65, 'change', function(event){ renderMonthly() });
  // index.html:1480 onclick
  bind(66, 'click', function(event){ renderMonthly() });
  // index.html:1496 onchange
  bind(67, 'change', function(event){ renderDailyCloseCard() });
  // index.html:1507 oninput
  bind(68, 'input', function(event){ rDebts() });
  // index.html:1508 onchange
  bind(69, 'change', function(event){ rDebts() });
  // index.html:1522 onclick
  bind(70, 'click', function(event){ openExpM() });
  // index.html:1539 onchange
  bind(71, 'change', function(event){ loadLogo(this) });
  // index.html:1540 onclick
  bind(72, 'click', function(event){ $('cfgLogoFile').click() });
  // index.html:1541 onclick
  bind(73, 'click', function(event){ removeLogo() });
  // index.html:1559 onclick
  bind(74, 'click', function(event){ saveCfg() });
  // index.html:1577 onclick
  bind(75, 'click', function(event){ saveWhatsAppSettings() });
  // index.html:1587 onclick
  bind(76, 'click', function(event){ saveDeliveryFeeSettings() });
  // index.html:1595 onclick
  bind(77, 'click', function(event){ saveGovernoratesSettings() });
  // index.html:1595 onclick
  bind(78, 'click', function(event){ renderGovernoratesSettings() });
  // index.html:1605 onclick
  bind(79, 'click', function(event){ saveDeletionSettings() });
  // index.html:1605 onclick
  bind(80, 'click', function(event){ renderDeletionSettings() });
  // index.html:1617 onclick
  bind(81, 'click', function(event){ saveQuotaSettings() });
  // index.html:1624 onclick
  bind(82, 'click', function(event){ nav('updates') });
  // index.html:1704 onclick
  bind(83, 'click', function(event){ startTour(true) });
  // index.html:1738 onclick
  bind(84, 'click', function(event){ downloadAndInstallUpdate() });
  // index.html:1743 onclick
  bind(85, 'click', function(event){ checkForUpdate() });
  // index.html:1744 onclick
  bind(86, 'click', function(event){ downloadFromBrowser() });
  // index.html:1667 onclick
  bind(87, 'click', function(event){ switchActLogTab('activity') });
  // index.html:1668 onclick
  bind(88, 'click', function(event){ switchActLogTab('price') });
  // index.html:1669 oninput
  bind(89, 'input', function(event){ filterActLog() });
  // index.html:1670 onchange
  bind(90, 'change', function(event){ filterActLog() });
  // index.html:1673 onclick
  bind(91, 'click', function(event){ exportActLogCSV() });
  // index.html:1674 onclick
  bind(92, 'click', function(event){ clearActivityLog() });
  // index.html:1687 oninput
  bind(93, 'input', function(event){ priceHistPage=0;renderPriceHistoryPage() });
  // index.html:1688 onchange
  bind(94, 'change', function(event){ priceHistPage=0;renderPriceHistoryPage() });
  // index.html:1694 onchange
  bind(95, 'change', function(event){ priceHistPage=0;renderPriceHistoryPage() });
  // index.html:1695 onchange
  bind(96, 'change', function(event){ priceHistPage=0;renderPriceHistoryPage() });
  // index.html:1723 onclick
  bind(97, 'click', function(event){ closeDailySummary() });
  // index.html:1736 onclick
  bind(98, 'click', function(event){ $('mConfirm').classList.add('hidden');rejectConfirm() });
  // index.html:1737 onclick
  bind(99, 'click', function(event){ $('mConfirm').classList.add('hidden');_confirmResolve?.() });
  // index.html:1750 oninput
  bind(100, 'input', function(event){ updateDeleteConfirmButton() });
  // index.html:1753 onclick
  bind(101, 'click', function(event){ closeDeleteConfirm(false) });
  // index.html:1754 onclick
  bind(102, 'click', function(event){ closeDeleteConfirm(true) });
  // index.html:1761 onclick
  bind(103, 'click', function(event){ if(event.target===this)closeKbOverlay() });
  // index.html:1787 onclick
  bind(104, 'click', function(event){ closeFab() });
  // index.html:1789 onclick
  bind(105, 'click', function(event){ openOrderM();closeFab() });
  // index.html:1793 onclick
  bind(106, 'click', function(event){ openExpM();closeFab() });
  // index.html:1797 onclick
  bind(107, 'click', function(event){ openRetM();closeFab() });
  // index.html:1801 onclick
  bind(108, 'click', function(event){ openPurchM();closeFab() });
  // index.html:1805 onclick
  bind(109, 'click', function(event){ openSaleM();closeFab() });
  // index.html:1809 onclick
  bind(110, 'click', function(event){ openProdM();closeFab() });
  // index.html:1814 onclick
  bind(111, 'click', function(event){ toggleFab() });
  // index.html:1828 onclick
  bind(112, 'click', function(event){ tourPrev() });
  // index.html:1829 onclick
  bind(113, 'click', function(event){ tourSkip() });
  // index.html:1831 onclick
  bind(114, 'click', function(event){ tourNext() });
  // index.html:1854 onclick
  bind(115, 'click', function(event){ closeM('mProd') });
  // index.html:1854 onclick
  bind(116, 'click', function(event){ saveProd() });
  // index.html:1868 onclick
  bind(117, 'click', function(event){ addQI() });
  // index.html:1871 oninput
  bind(118, 'input', function(event){ updQT() });
  // index.html:1872 onchange
  bind(119, 'change', function(event){ updQT() });
  // index.html:1876 onclick
  bind(120, 'click', function(event){ closeM('mQuote') });
  // index.html:1877 onclick
  bind(121, 'click', function(event){ printQuote() });
  // index.html:1878 onclick
  bind(122, 'click', function(event){ convertQuoteToSale() });
  // index.html:1889 onchange
  bind(123, 'change', function(event){ $('sPartialRow').style.display=this.value==='partial'?'flex':'none' });
  // index.html:1895 onclick
  bind(124, 'click', function(event){ addSI() });
  // index.html:1898 oninput
  bind(125, 'input', function(event){ updST() });
  // index.html:1899 onchange
  bind(126, 'change', function(event){ updST() });
  // index.html:1904 onclick
  bind(127, 'click', function(event){ closeM('mSale') });
  // index.html:1904 onclick
  bind(128, 'click', function(event){ saveSale() });
  // index.html:1919 onclick
  bind(129, 'click', function(event){ addPI() });
  // index.html:1921 onclick
  bind(130, 'click', function(event){ closeM('mPurch') });
  // index.html:1921 onclick
  bind(131, 'click', function(event){ savePurch() });
  // index.html:1934 onclick
  bind(132, 'click', function(event){ closeM('mCust') });
  // index.html:1934 onclick
  bind(133, 'click', function(event){ saveCust() });
  // index.html:1946 onclick
  bind(134, 'click', function(event){ closeM('mAccount') });
  // index.html:1946 onclick
  bind(135, 'click', function(event){ saveAccount() });
  // index.html:1959 onclick
  bind(136, 'click', function(event){ closeM('mSup') });
  // index.html:1959 onclick
  bind(137, 'click', function(event){ saveSup() });
  // index.html:1968 onchange
  bind(138, 'change', function(event){ filterSalesByCustomer();fillOrderAddress() });
  // index.html:1969 onchange
  bind(139, 'change', function(event){ fillOrderFromSale() });
  // index.html:1975 onclick
  bind(140, 'click', function(event){ addOrderItemRow() });
  // index.html:1985 onchange
  bind(141, 'change', function(event){ toggleDelayFields() });
  // index.html:1997 onclick
  bind(142, 'click', function(event){ closeM('mOrder') });
  // index.html:1997 onclick
  bind(143, 'click', function(event){ saveOrder() });
  // index.html:2004 onclick
  bind(144, 'click', function(event){ closeM('mInfo') });
  // index.html:2023 onchange
  bind(145, 'change', function(event){ uploadWebProductImage(this) });
  // index.html:2024 onclick
  bind(146, 'click', function(event){ $('wpImgFile').click() });
  // index.html:2030 onclick
  bind(147, 'click', function(event){ closeM('mWebProduct') });
  // index.html:2030 onclick
  bind(148, 'click', function(event){ saveWebProduct() });
  // index.html:2041 onclick
  bind(149, 'click', function(event){ closeM('mWebCategory') });
  // index.html:2041 onclick
  bind(150, 'click', function(event){ saveWebCategory() });
  // index.html:2048 onchange
  bind(151, 'change', function(event){ updRetPty() });
  // index.html:2055 onclick
  bind(152, 'click', function(event){ addRI() });
  // index.html:2057 onclick
  bind(153, 'click', function(event){ closeM('mRet') });
  // index.html:2057 onclick
  bind(154, 'click', function(event){ saveRet() });
  // index.html:2070 onclick
  bind(155, 'click', function(event){ closeM('mExp') });
  // index.html:2070 onclick
  bind(156, 'click', function(event){ saveExp() });
  // index.html:2124 onclick
  bind(157, 'click', function(event){ closeM('mSupHis') });
  // index.html:2138 onclick
  bind(158, 'click', function(event){ closeM('mCustProfile') });
  // index.html:2148 onclick
  bind(159, 'click', function(event){ closeM('mRestore') });
  // index.html:2148 onclick
  bind(160, 'click', function(event){ confirmRestore() });
  // index.html:2155 onclick
  bind(161, 'click', function(event){ closeM('mCustHis') });
  // index.html (merged products page) onchange — 1.1.9 item 5: new static binding for the low-stock-only checkbox (did not exist at 4f3eab7; added by the products merge after the migration numbering was fixed at 161).
  bind(162, 'change', function(event){ rProductsMerged() });
  // index.html (store texts card) onclick — 1.1.11: save button.
  bind(163, 'click', function(event){ saveStoreTexts() });
  // 1.1.12: bind 164 RETIRED — it bound the template tab's per-field
  // reset buttons; the template tab was removed, so the number stays
  // unused (never reused for another handler).
  // index.html:1450 onclick (delegated on #storeTextsCard) — 1.1.12 group 3: store-texts image upload.
  bind(165, 'click', function(event){ var b=event.target.closest('[data-st-upload]'); if(b){ var f=document.querySelector('input[type=file][data-st-upload-file="'+b.getAttribute('data-st-upload')+'"]'); if(f) f.click(); } });
  // index.html:1450 onchange (delegated on #storeTextsCard) — 1.1.12 group 3.
  bind(166, 'change', function(event){ var f=event.target.closest('[data-st-upload-file]'); if(f) uploadStoreTextImage(f); });
  // index.html:1420 onclick — 1.1.12 group 3: delivery banner upload.
  bind(167, 'click', function(event){ $('hpDelImageFile').click() });
  // index.html:1419 onchange — 1.1.12 group 3.
  bind(168, 'change', function(event){ uploadDeliveryImage(this) });
  // index.html:1463 onclick (store texts card) — 1.1.12 group 4: reset-all.
  bind(169, 'click', function(event){ resetStoreTexts() });
})();
