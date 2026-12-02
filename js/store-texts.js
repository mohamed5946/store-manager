// Store Manager 1.1.12 — store texts (Home & Design section).
// One card inside #pg-website-homepage: every customer-facing string
// on the website, editable by the owner, saved with a single
// auditedWrite. Field entry: {t: tab, d: Firestore doc in
// storeSettings, f: field, k: kind (text|area|url|tpl),
// l: Arabic label, le: English label, v: default shown when the
// field is not stored, c: tab-5 card}.
// A blank field means "delete the field, fall back to the default"
// (brandName is the only exception: blank is refused).
globalThis.App = globalThis.App || {};

var STORE_TEXT_TABS = [
  { id: 'identity', name: 'الهوية', nameEn: 'Identity' },
  { id: 'header', name: 'الهيدر والتنقل', nameEn: 'Header & Navigation' },
  { id: 'products', name: 'المنتجات', nameEn: 'Products' },
  { id: 'cart', name: 'السلة والطلب', nameEn: 'Cart & Order' },
  { id: 'footer', name: 'الفوتر', nameEn: 'Footer' },
  { id: 'feedback', name: 'بانر الملاحظات', nameEn: 'Feedback Banner' },
  { id: 'system', name: 'رسائل النظام', nameEn: 'System Messages' },
];

// Short UI strings for the section chrome, both languages.
var STORE_TEXT_UI = {
  ar: {
    defBadge: 'افتراضي',
    cartCard: 'السلة', formCard: 'فورم الطلب', successCard: 'نجاح الطلب'
  },
  en: {
    defBadge: 'default',
    cartCard: 'Cart', formCard: 'Order form', successCard: 'Order success'
  }
};

var STORE_TEXT_FIELDS = [
  // Tab 1 — identity (storeSettings/settings)
  { t: 'identity', d: 'settings', f: 'brandName', k: 'text', l: 'اسم المتجر', le: 'Store name', v: 'سوقنا' },
  { t: 'identity', d: 'settings', f: 'tagline', k: 'text', l: 'السطر التعريفي', le: 'Tagline', v: 'كل اللي تحتاجه، في مكان واحد' },
  { t: 'identity', d: 'settings', f: 'logoImageUrl', k: 'url', l: 'صورة اللوجو (رابط)', le: 'Logo image (URL)', v: '' },
  // Tab 3 — header & navigation (storeSettings/copy)
  { t: 'header', d: 'copy', f: 'searchPlaceholder', k: 'text', l: 'نص البحث', le: 'Search placeholder', v: 'ابحث عن منتج… سماعات، خلاط، حذاء رياضي' },
  { t: 'header', d: 'copy', f: 'deliveryToLabel', k: 'text', l: 'عنوان التوصيل', le: 'Delivery-to label', v: 'التوصيل إلى' },
  { t: 'header', d: 'copy', f: 'cartLabel', k: 'text', l: 'نص زر السلة', le: 'Cart button', v: 'السلة' },
  { t: 'header', d: 'copy', f: 'dealsTitle', k: 'text', l: 'عنوان العروض', le: 'Deals title', v: 'عروض' },
  { t: 'header', d: 'copy', f: 'dealsTitleAccent', k: 'text', l: 'الكلمة المميزة في العنوان', le: 'Deals title accent', v: 'اليوم' },
  { t: 'header', d: 'copy', f: 'allOffersLink', k: 'text', l: 'نص رابط العروض', le: 'All offers link', v: 'شوف كل العروض' },
  { t: 'header', d: 'copy', f: 'gridTitleAll', k: 'text', l: 'عنوان الشبكة (الكل)', le: 'Grid title (all)', v: 'كل المنتجات' },
  { t: 'header', d: 'copy', f: 'sortLabel', k: 'text', l: 'عنوان الترتيب', le: 'Sort label', v: 'ترتيب حسب' },
  { t: 'header', d: 'copy', f: 'sortFeatured', k: 'text', l: 'الأكثر شعبية', le: 'Most popular', v: 'الأكثر شعبية' },
  { t: 'header', d: 'copy', f: 'sortPriceAsc', k: 'text', l: 'السعر: من الأقل للأعلى', le: 'Price: low to high', v: 'السعر: من الأقل للأعلى' },
  { t: 'header', d: 'copy', f: 'sortPriceDesc', k: 'text', l: 'السعر: من الأعلى للأقل', le: 'Price: high to low', v: 'السعر: من الأعلى للأقل' },
  { t: 'header', d: 'copy', f: 'sortDiscount', k: 'text', l: 'أكبر خصم', le: 'Biggest discount', v: 'أكبر خصم' },
  { t: 'header', d: 'copy', f: 'allCategories', k: 'text', l: 'زر «الكل» في شريط الأقسام', le: '"All" categories button', v: 'الكل' },
  { t: 'header', d: 'copy', f: 'noResultsTitle', k: 'text', l: 'عنوان «لا توجد نتائج»', le: 'No-results title', v: 'لا توجد نتائج مطابقة' },
  { t: 'header', d: 'copy', f: 'noResultsHint', k: 'text', l: 'تلميح «لا توجد نتائج»', le: 'No-results hint', v: 'جرّب كلمة بحث مختلفة أو تصفّح قسم آخر.' },
  { t: 'header', d: 'copy', f: 'noResultsCta', k: 'text', l: 'زر «عرض كل المنتجات»', le: 'Show-all-products button', v: 'عرض كل المنتجات' },
  // Tab 4 — products (storeSettings/copy)
  { t: 'products', d: 'copy', f: 'recommendedTitle', k: 'text', l: 'عنوان المقترحات', le: 'Recommended title', v: 'منتجات قد تعجبك' },
  { t: 'products', d: 'copy', f: 'discountBadge', k: 'tpl', l: 'نص شارة الخصم', le: 'Discount badge', v: 'خصم {pct}٪' },
  { t: 'products', d: 'copy', f: 'saveLabel', k: 'tpl', l: 'نص التوفير', le: 'Save label', v: 'وفّر {amount}' },
  { t: 'products', d: 'copy', f: 'featuredBadge', k: 'text', l: 'نص شارة مميز', le: 'Featured badge', v: 'منتج مميز' },
  { t: 'products', d: 'copy', f: 'featuredMonthBadge', k: 'text', l: 'نص شارة منتج الشهر', le: 'Product-of-the-month badge', v: 'منتج الشهر' },
  { t: 'products', d: 'copy', f: 'outOfStockBadge', k: 'text', l: 'نص نفاد الكمية', le: 'Out-of-stock badge', v: 'نفدت الكمية' },
  { t: 'products', d: 'copy', f: 'addToCart', k: 'text', l: 'نص زر الإضافة للسلة', le: 'Add-to-cart button', v: 'أضف إلى السلة' },
  { t: 'products', d: 'copy', f: 'specsTitle', k: 'text', l: 'عنوان المواصفات', le: 'Specs title', v: 'المواصفات' },
  { t: 'products', d: 'copy', f: 'qtyLabel', k: 'text', l: 'عنوان الكمية', le: 'Quantity label', v: 'الكمية:' },
  { t: 'products', d: 'copy', f: 'returnNote', k: 'text', l: 'ملاحظة الاسترجاع', le: 'Return note', v: 'استرجاع مجاني خلال 14 يوم من الاستلام.' },
  { t: 'products', d: 'copy', f: 'promoCta', k: 'text', l: 'نص زرار العروض', le: 'Promo button', v: 'اطلب الآن' },
  { t: 'products', d: 'copy', f: 'backToStore', k: 'text', l: 'زر الرجوع للمتجر', le: 'Back-to-store button', v: '‹ رجوع للمتجر' },
  { t: 'products', d: 'copy', f: 'inStockLabel', k: 'text', l: 'حالة التوفر: متوفر', le: 'In-stock label', v: 'متوفر' },
  { t: 'products', d: 'copy', f: 'outOfStockShort', k: 'text', l: 'حالة التوفر: غير متوفر (مختصر)', le: 'Out-of-stock (short)', v: 'غير متوفر' },
  { t: 'products', d: 'copy', f: 'outOfStockDetail', k: 'text', l: 'حالة التوفر: غير متوفر (التفاصيل)', le: 'Out-of-stock (detail)', v: 'غير متوفر — نفدت الكمية' },
  { t: 'products', d: 'copy', f: 'availableQtyLabel', k: 'tpl', l: 'حالة التوفر: المتاح بس', le: 'Available-quantity label', v: 'المتاح {qty} بس' },
  { t: 'products', d: 'copy', f: 'buyNow', k: 'text', l: 'زر «اشترِ الآن»', le: 'Buy-now button', v: 'اشترِ الآن' },
  // Tab 5 — cart & order (storeSettings/copy), three cards in the tab
  { t: 'cart', d: 'copy', f: 'cartTitle', k: 'text', l: 'عنوان السلة', le: 'Cart title', v: 'سلة التسوق', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'cartEmptyTitle', k: 'text', l: 'عنوان السلة الفارغة', le: 'Empty-cart title', v: 'السلة فارغة', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'cartEmptyText', k: 'text', l: 'نص السلة الفارغة', le: 'Empty-cart text', v: 'لسه مضفتش أي منتج للسلة.', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'continueShopping', k: 'text', l: 'زر المتابعة', le: 'Continue-shopping button', v: 'متابعة التسوق', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'summaryTitle', k: 'text', l: 'عنوان ملخص الطلب', le: 'Order summary title', v: 'ملخص الطلب', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'checkoutSummaryTitle', k: 'text', l: 'عنوان ملخص الـ checkout', le: 'Checkout summary title', v: 'طلبك', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'summarySubtotal', k: 'text', l: 'المجموع الفرعي', le: 'Subtotal', v: 'المجموع الفرعي', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'summarySaved', k: 'text', l: 'وفّرت من العرض', le: 'Saved from offer', v: 'وفّرت من العرض', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'summaryShipping', k: 'text', l: 'الشحن', le: 'Shipping', v: 'الشحن', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'summaryFree', k: 'text', l: 'مجاني', le: 'Free', v: 'مجاني', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'summaryTotal', k: 'text', l: 'الإجمالي المستحق', le: 'Total due on delivery', v: 'الإجمالي المستحق عند الاستلام', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'freeShipYes', k: 'text', l: 'نص الشحن المجاني', le: 'Free-shipping earned', v: 'مبروك — طلبك مؤهل للشحن المجاني', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'freeShipAdd', k: 'tpl', l: 'نص اقتراب الشحن المجاني', le: 'Almost-free-shipping', v: 'أضف منتجات بقيمة {amount} واحصل على شحن مجاني', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'stockOutLine', k: 'text', l: 'سطر نفاد المخزون', le: 'Stock-out line', v: 'المنتج خلص من المخزون', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'stockOutAvailable', k: 'tpl', l: 'سطر الكمية المتاحة', le: 'Available-quantity line', v: 'المتاح من المنتج ده {qty} بس — قلل الكمية', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'stockOutRemove', k: 'text', l: 'زر حذف من السلة', le: 'Remove-from-cart button', v: 'حذف من السلة', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'checkoutBtn', k: 'text', l: 'زر إتمام الطلب', le: 'Checkout button', v: 'إتمام الطلب', c: 'cart' },
  { t: 'cart', d: 'copy', f: 'checkoutTitle', k: 'text', l: 'عنوان الفورم', le: 'Checkout form title', v: 'بيانات التوصيل', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formName', k: 'text', l: 'الاسم بالكامل', le: 'Full name', v: 'الاسم بالكامل', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formPhone', k: 'text', l: 'رقم الموبايل', le: 'Mobile number', v: 'رقم الموبايل', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formPhone2', k: 'text', l: 'رقم موبايل احتياطي (اختياري)', le: 'Backup mobile (optional)', v: 'رقم موبايل احتياطي (اختياري)', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formGovernorate', k: 'text', l: 'المحافظة', le: 'Governorate', v: 'المحافظة', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formCity', k: 'text', l: 'المدينة / المنطقة', le: 'City / area', v: 'المدينة / المنطقة', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formAddress', k: 'text', l: 'العنوان بالتفصيل', le: 'Detailed address', v: 'العنوان بالتفصيل', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formNotes', k: 'text', l: 'ملاحظات للمندوب (اختياري)', le: 'Notes for courier (optional)', v: 'ملاحظات للمندوب (اختياري)', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formPayment', k: 'text', l: 'طريقة الدفع', le: 'Payment method', v: 'طريقة الدفع', c: 'form' },
  { t: 'cart', d: 'copy', f: 'hintName', k: 'text', l: 'مثال الاسم', le: 'Name example', v: 'مثال: محمد أحمد', c: 'form' },
  { t: 'cart', d: 'copy', f: 'hintPhone', k: 'text', l: 'مثال الموبايل', le: 'Phone example', v: '01xxxxxxxxx', c: 'form' },
  { t: 'cart', d: 'copy', f: 'hintCity', k: 'text', l: 'مثال المدينة', le: 'City example', v: 'مثال: مدينة نصر', c: 'form' },
  { t: 'cart', d: 'copy', f: 'hintAddress', k: 'text', l: 'مثال العنوان', le: 'Address example', v: 'اسم الشارع، رقم العمارة، الدور، الشقة، وأي علامة مميزة', c: 'form' },
  { t: 'cart', d: 'copy', f: 'hintNotes', k: 'text', l: 'مثال الملاحظات', le: 'Notes example', v: 'مثال: الاتصال قبل الوصول', c: 'form' },
  { t: 'cart', d: 'copy', f: 'hintGovernorate', k: 'text', l: 'مثال المحافظة', le: 'Governorate example', v: '— اختر المحافظة —', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formErrName', k: 'text', l: 'خطأ الاسم', le: 'Name error', v: 'من فضلك اكتب الاسم بالكامل.', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formErrPhone', k: 'text', l: 'خطأ الموبايل', le: 'Phone error', v: 'اكتب رقم موبايل مصري صحيح من 11 رقم يبدأ بـ 01.', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formErrPhone2', k: 'text', l: 'خطأ الموبايل الاحتياطي', le: 'Backup phone error', v: 'اكتب رقم موبايل مصري صحيح من 11 رقم يبدأ بـ 01.', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formErrGov', k: 'text', l: 'خطأ المحافظة', le: 'Governorate error', v: 'من فضلك اختر المحافظة.', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formErrCity', k: 'text', l: 'خطأ المدينة', le: 'City error', v: 'من فضلك اكتب المدينة أو المنطقة.', c: 'form' },
  { t: 'cart', d: 'copy', f: 'formErrAddress', k: 'text', l: 'خطأ العنوان', le: 'Address error', v: 'من فضلك اكتب العنوان بالتفصيل عشان المندوب يوصلك بسهولة.', c: 'form' },
  { t: 'cart', d: 'copy', f: 'codTitle', k: 'text', l: 'عنوان الدفع', le: 'Cash-on-delivery title', v: 'الدفع عند الاستلام — كاش', c: 'form' },
  { t: 'cart', d: 'copy', f: 'codNote', k: 'area', l: 'شرح الدفع', le: 'COD note', v: 'ادفع قيمة الطلب والشحن للمندوب عند وصول طلبك. الدفع عند الاستلام هو الطريقة الوحيدة المتاحة: لا يوجد دفع بالبطاقة ولا تقسيط.', c: 'form' },
  { t: 'cart', d: 'copy', f: 'confirmOrder', k: 'text', l: 'زر تأكيد الطلب', le: 'Confirm-order button', v: 'تأكيد الطلب — ادفع عند الاستلام', c: 'form' },
  { t: 'cart', d: 'copy', f: 'orderWhatsapp', k: 'text', l: 'زر اطلب عبر واتساب', le: 'Order-via-WhatsApp button', v: 'اطلب عبر واتساب', c: 'form' },
  { t: 'cart', d: 'copy', f: 'backToCart', k: 'text', l: 'زر رجوع للسلة', le: 'Back-to-cart button', v: 'رجوع للسلة', c: 'form' },
  { t: 'cart', d: 'copy', f: 'noDeliverySetup', k: 'text', l: 'التوصيل غير متاح (لم تُعد المناطق)', le: 'Delivery unavailable (no areas)', v: 'التوصيل غير متاح حالياً — لم يتم إعداد مناطق التوصيل بعد', c: 'form' },
  { t: 'cart', d: 'copy', f: 'noDeliveryGov', k: 'text', l: 'التوصيل غير متاح (المحافظة)', le: 'Delivery unavailable (governorate)', v: 'التوصيل غير متاح للمحافظة دي حالياً', c: 'form' },
  { t: 'cart', d: 'copy', f: 'orderSuccessTitle', k: 'text', l: 'عنوان النجاح', le: 'Success title', v: 'تم استلام طلبك بنجاح', c: 'success' },
  { t: 'cart', d: 'copy', f: 'orderSuccessNo', k: 'tpl', l: 'رقم الطلب', le: 'Order number', v: 'رقم الطلب: {id}', c: 'success' },
  { t: 'cart', d: 'copy', f: 'orderSuccessTotal', k: 'tpl', l: 'الإجمالي المستحق', le: 'Success total', v: 'الإجمالي المستحق عند الاستلام: {amount} — هندفع كاش لما الطلب يوصلك.', c: 'success' },
  { t: 'cart', d: 'copy', f: 'orderSuccessCod', k: 'text', l: 'ملاحظة الدفع كاش', le: 'Success COD note', v: 'الدفع كاش عند الاستلام. هنتصل بيك على رقم الموبايل لتأكيد الطلب قبل الشحن.', c: 'success' },
  // Shared with the cart card above: one path, two rows in the tab.
  { t: 'cart', d: 'copy', f: 'continueShopping', k: 'text', l: 'زر المتابعة', le: 'Continue-shopping button', v: 'متابعة التسوق', c: 'success' },
  // Tab 6 — footer (storeSettings/copy)
  { t: 'footer', d: 'copy', f: 'aboutTitle', k: 'text', l: 'عنوان «عن المتجر»', le: 'About title', v: 'عن سوقنا' },
  { t: 'footer', d: 'copy', f: 'aboutText', k: 'area', l: 'فقرة «عن المتجر»', le: 'About text', v: 'متجر إلكتروني مصري عام — منتجات من كل الأقسام' },
  { t: 'footer', d: 'copy', f: 'footerLine1', k: 'text', l: 'سطر فوتر 1', le: 'Footer line 1', v: 'أسعار منافسة وعروض يومية' },
  { t: 'footer', d: 'copy', f: 'footerLine2', k: 'text', l: 'سطر فوتر 2', le: 'Footer line 2', v: 'توصيل لكل المحافظات' },
  { t: 'footer', d: 'copy', f: 'serviceTitle', k: 'text', l: 'عنوان خدمة العملاء', le: 'Customer service title', v: 'خدمة العملاء' },
  { t: 'footer', d: 'copy', f: 'serviceLine1', k: 'text', l: 'سطر خدمة 1', le: 'Service line 1', v: 'استرجاع واستبدال خلال 14 يوم' },
  { t: 'footer', d: 'copy', f: 'serviceLine2', k: 'text', l: 'سطر خدمة 2', le: 'Service line 2', v: 'الدعم متاح يوميًا من 9 صباحًا لـ 11 مساءً' },
  { t: 'footer', d: 'copy', f: 'payShipTitle', k: 'text', l: 'عنوان الدفع والشحن', le: 'Payment & shipping title', v: 'الدفع والشحن' },
  { t: 'footer', d: 'copy', f: 'payShipCod', k: 'text', l: 'الدفع كاش فقط', le: 'COD only', v: 'الدفع عند الاستلام — كاش فقط' },
  { t: 'footer', d: 'copy', f: 'payShipNoCard', k: 'text', l: 'لا بطاقة ولا تقسيط', le: 'No card or installments', v: 'لا يوجد دفع بالبطاقة أو تقسيط' },
  { t: 'footer', d: 'copy', f: 'footerBottom', k: 'text', l: 'سطر أسفل الفوتر', le: 'Footer bottom line', v: 'الدفع عند الاستلام في كل الطلبات' },
  // Tab 7 — feedback banner (storeSettings/copy)
  { t: 'feedback', d: 'copy', f: 'exitBannerTitle', k: 'text', l: 'عنوان البانر', le: 'Banner title', v: 'قبل ما تمشي… ليه؟' },
  { t: 'feedback', d: 'copy', f: 'exitBannerText', k: 'area', l: 'نص البانر', le: 'Banner text', v: 'قولّنا إيه اللي معجبكش أو إيه اللي ناقص — ردك بيساعدنا نحسّن المتجر.' },
  { t: 'feedback', d: 'copy', f: 'exitBannerPlaceholder', k: 'text', l: 'مثال حقل الرسالة', le: 'Message placeholder', v: 'اكتب ملاحظتك هنا' },
  { t: 'feedback', d: 'copy', f: 'exitBannerSend', k: 'text', l: 'زر الإرسال', le: 'Send button', v: 'إرسال' },
  { t: 'feedback', d: 'copy', f: 'exitBannerClose', k: 'text', l: 'زر الإغلاق', le: 'Close button', v: 'إغلاق' },
  { t: 'feedback', d: 'copy', f: 'exitBannerMinError', k: 'text', l: 'خطأ الرسالة القصيرة', le: 'Short-message error', v: 'اكتب رسالتك (10 حروف على الأقل)' },
  { t: 'feedback', d: 'copy', f: 'msgFeedbackSent', k: 'text', l: 'toast بعد الإرسال', le: 'Feedback-sent toast', v: 'تم إرسال ملاحظتك، شكرًا' },
  // Tab 8 — system messages (storeSettings/copy)
  { t: 'system', d: 'copy', f: 'msgAdded', k: 'text', l: 'تمت الإضافة للسلة', le: 'Added to cart', v: 'تمت الإضافة للسلة' },
  { t: 'system', d: 'copy', f: 'msgAddedNamed', k: 'tpl', l: 'تمت إضافة «…» إلى السلة', le: 'Added "{name}" to cart', v: 'تمت إضافة «{name}» إلى السلة' },
  { t: 'system', d: 'copy', f: 'msgRemoved', k: 'text', l: 'تم حذف المنتج من السلة', le: 'Removed from cart', v: 'تم حذف المنتج من السلة' },
  { t: 'system', d: 'copy', f: 'msgCartEmpty', k: 'text', l: 'السلة فارغة حالياً', le: 'Cart is empty', v: 'السلة فارغة حالياً' },
  { t: 'system', d: 'copy', f: 'msgStockOut', k: 'text', l: 'المنتج خلص من المخزون', le: 'Product out of stock', v: 'المنتج ده خلص من المخزون' },
  { t: 'system', d: 'copy', f: 'msgStockOutCart', k: 'text', l: 'منتجات خلصت في السلة', le: 'Some cart items out of stock', v: 'في منتجات خلصت من المخزون — شيلها أو قلل الكمية' },
  { t: 'system', d: 'copy', f: 'msgOrderFail', k: 'text', l: 'تعذر إرسال الطلب', le: 'Order send failed', v: 'تعذر إرسال الطلب، حاول تاني' },
  { t: 'system', d: 'copy', f: 'msgGenericError', k: 'text', l: 'حصلت مشكلة', le: 'Something went wrong', v: 'حصلت مشكلة — حاول تاني' },
  { t: 'system', d: 'copy', f: 'msgLoadFail', k: 'text', l: 'تعذر تحميل المتجر', le: 'Store load failed', v: 'تعذر تحميل المتجر — اتأكد من الإنترنت وحاول تاني' },
  { t: 'system', d: 'copy', f: 'msgCustomerMissing', k: 'text', l: 'بيانات العميل ناقصة', le: 'Customer data missing', v: 'بيانات العميل ناقصة' },
  { t: 'system', d: 'copy', f: 'msgTooLarge', k: 'text', l: 'الطلب أكبر من الحد', le: 'Order too large', v: 'الطلب فيه منتجات أكتر من الحد المسموح' },
  { t: 'system', d: 'copy', f: 'msgFeeChanged', k: 'text', l: 'اتغيرت رسوم التوصيل', le: 'Delivery fee changed', v: 'اتغيرت رسوم التوصيل — دي الرسوم الجديدة، راجع الإجمالي وأكد تاني' },
  { t: 'system', d: 'copy', f: 'msgPriceChanged', k: 'text', l: 'اتغير سعر منتج', le: 'A price changed', v: 'اتغير سعر منتج من اللي شفتهم — دي الأسعار الجديدة، راجع الإجمالي وأكد تاني' },
  { t: 'system', d: 'copy', f: 'msgTotalChanged', k: 'text', l: 'اتغير الإجمالي', le: 'Total changed', v: 'اتغير الإجمالي — راجع الإجمالي الجديد وأكد تاني' },
  { t: 'system', d: 'copy', f: 'msgChangedNotice', k: 'text', l: 'اتغيرت الأسعار أو الرسوم (إشعار سوقنا)', le: 'Prices or fees changed (notice)', v: 'اتغيرت الأسعار أو الرسوم — دي الأرقام الجديدة، راجع الإجمالي وأكد تاني' },
  { t: 'system', d: 'copy', f: 'msgChangedToast', k: 'text', l: 'اتغير الإجمالي (toast سوقنا)', le: 'Total changed (toast)', v: 'اتغير الإجمالي — راجع الأرقام الجديدة' },
  { t: 'system', d: 'copy', f: 'msgStockShort', k: 'text', l: 'الكمية أكبر من المتاح', le: 'Quantity exceeds stock', v: 'الكمية المطلوبة أكبر من المتاح' },
  { t: 'system', d: 'copy', f: 'msgNameRequired', k: 'text', l: 'اكتب الاسم (toast)', le: 'Name required', v: 'اكتب الاسم' },
  { t: 'system', d: 'copy', f: 'msgPhoneInvalid', k: 'text', l: 'رقم موبايل غير صحيح (toast)', le: 'Invalid phone', v: 'اكتب رقم موبايل صحيح (01xxxxxxxxx)' },
  { t: 'system', d: 'copy', f: 'msgPhone2Invalid', k: 'text', l: 'الموبايل الاحتياطي غير صحيح', le: 'Invalid backup phone', v: 'رقم الموبايل الاحتياطي مش صحيح' },
  { t: 'system', d: 'copy', f: 'msgGovRequired', k: 'text', l: 'اختار المحافظة (toast)', le: 'Governorate required', v: 'اختار المحافظة' },
  { t: 'system', d: 'copy', f: 'msgCityRequired', k: 'text', l: 'اكتب المدينة (toast)', le: 'City required', v: 'اكتب المدينة أو المنطقة' },
  { t: 'system', d: 'copy', f: 'msgAddressRequired', k: 'text', l: 'اكتب العنوان (toast)', le: 'Address required', v: 'اكتب العنوان بالتفصيل' },
  { t: 'system', d: 'copy', f: 'msgCheckData', k: 'text', l: 'راجع بيانات التوصيل', le: 'Check delivery data', v: 'راجع بيانات التوصيل' },
  { t: 'system', d: 'copy', f: 'msgNoDeliveryAreas', k: 'text', l: 'مناطق التوصيل لسه متحددتش', le: 'No delivery areas yet', v: 'مناطق التوصيل لسه متحددتش' },
  { t: 'system', d: 'copy', f: 'msgDeliverTo', k: 'tpl', l: 'التوصيل إلى …', le: 'Deliver to {gov}', v: 'التوصيل إلى {gov}' },
];

// ---- State ----
var storeTextsBuilt = false;
var storeTextsCache = null; // {settings, homepage, design, copy}
var storeTextsActiveTab = 'identity';
var storeTextsFilled = {};
// Last value fillStoreTexts wrote into each input, keyed
// doc/field/kind. A live-sync refill only overwrites a field whose
// current input still equals this value — anything else is a typed
// edit the owner has not saved yet. Cleared after a successful save
// (or reset) so the next fill takes the saved values in full.

var STORE_TEXT_FIELD_BY_KEY = {};
STORE_TEXT_FIELDS.forEach(function (f) { STORE_TEXT_FIELD_BY_KEY[f.d + '/' + f.f] = f; });

// ---- Small helpers ----
function storeTextUi() {
  try { if (typeof isArabic !== 'undefined' && !isArabic) return STORE_TEXT_UI.en; } catch (e) {}
  return STORE_TEXT_UI.ar;
}
function storeTextLabel(f) {
  try { if (typeof isArabic !== 'undefined' && !isArabic && f.le) return f.le; } catch (e) {}
  return f.l;
}
function storeTextTabName(t) {
  try { if (typeof isArabic !== 'undefined' && !isArabic && t.nameEn) return t.nameEn; } catch (e) {}
  return t.name;
}
function storeTextIsOwner() {
  try { return (typeof isOwner === 'function') ? isOwner() : false; } catch (e) { return false; }
}
function storeTextDeleteSentinel() {
  return window.firebase.firestore.FieldValue.delete();
}

// ---- Rendering ----
function storeTextFieldHtml(f) {
  var ui = storeTextUi();
  var label = escHtml(storeTextLabel(f));
  var badge = ' <span class="bx st-def-badge" style="display:none">' + escHtml(ui.defBadge) + '</span>';
  var input = '';
  if (f.k === 'area') {
    input = '<textarea rows="2" data-st-doc="' + f.d + '" data-st-field="' + f.f + '" data-st-kind="area"></textarea>';
  } else if (f.k === 'url') {
    input = '<div style="display:flex;gap:8px;align-items:center">'
      + '<input data-st-doc="' + f.d + '" data-st-field="' + f.f + '" data-st-kind="url" placeholder="https://… أو ارفع صورة" style="direction:ltr;text-align:left;flex:1">'
      + '<input type="file" accept="image/*" style="display:none" data-st-upload-file="' + f.d + '/' + f.f + '">'
      + '<button class="btn btn-g btn-sm" data-st-upload="' + f.d + '/' + f.f + '">ارفع صورة</button>'
      + '</div>'
      + '<div data-st-preview="' + f.d + '/' + f.f + '" style="margin-top:8px"></div>';
  } else {
    input = '<input data-st-doc="' + f.d + '" data-st-field="' + f.f + '" data-st-kind="' + f.k + '">';
  }
  var cls = 'fgr' + (f.k === 'area' ? ' full' : '');
  return '<div class="' + cls + '" data-st-row="' + f.d + '/' + f.f + '"><label>' + label + badge + '</label>' + input + '</div>';
}

// 1.1.12 group 3: store-texts image upload. Mirrors uploadHeroImage
// except the target lookup: the field identity comes from the file
// input's OWN data-st-upload-file="doc/field" (never data-st-field
// / data-st-doc — the delegated mirror listener would throw
// InvalidStateError on a file input carrying those). No auto-save:
// the URL is a field value until the section's Save is pressed.
async function uploadStoreTextImage(input) {
  var file = input.files && input.files[0];
  if (!file) return;
  if (!window.App || !App.products || !App.products.uploadToCloudinary) {
    toast('خدمة رفع الصور مش متاحة', 'err');
    logActivity('cloudinary-upload-failed', 'upload service unavailable');
    input.value = '';
    return;
  }
  var parts = String(input.getAttribute('data-st-upload-file') || '').split('/');
  var doc = parts[0], field = parts[1];
  var row = input.closest ? input.closest('[data-st-row]') : null;
  var urlInput = row ? row.querySelector('[data-st-doc="' + doc + '"][data-st-field="' + field + '"]') : null;
  var preview = row ? row.querySelector('[data-st-preview="' + doc + '/' + field + '"]') : null;
  try {
    toast('جارٍ رفع الصورة…');
    var url = await window.App.products.uploadToCloudinary(file);
    if (url) {
      if (urlInput) { urlInput.value = url; storeTextRefreshRowBadge(urlInput); }
      if (preview) preview.innerHTML = '<img src="' + escHtml(url) + '" style="width:120px;height:70px;object-fit:cover;border-radius:10px">';
      toast('تم رفع الصورة');
    }
  } catch (e) {
    toast((e && e.message) || 'تعذر رفع الصورة', 'err');
    logActivity('cloudinary-upload-failed', (e && e.message) || String(e));
  } finally {
    input.value = '';
  }
}

function storeTextTabHtml(tabId) {
  var fields = STORE_TEXT_FIELDS.filter(function (f) { return f.t === tabId; });
  if (tabId === 'cart') {
    var ui = storeTextUi();
    var out = '<div class="fg">';
    var cards = [['cart', 'cartCard'], ['form', 'formCard'], ['success', 'successCard']];
    cards.forEach(function (pair, idx) {
      var list = fields.filter(function (f) { return f.c === pair[0]; });
      if (!list.length) return;
      out += '<div data-st-carthead="' + pair[1] + '" style="grid-column:1/-1;font-size:13px;font-weight:700;' + (idx > 0 ? 'margin-top:10px' : '') + '">' + escHtml(ui[pair[1]]) + '</div>';
      out += list.map(storeTextFieldHtml).join('');
    });
    return out + '</div>';
  }
  return '<div class="fg">' + fields.map(storeTextFieldHtml).join('') + '</div>';
}

// The «default» badge shows when the input holds the default text
// (stored absent, or typed back to it) or is empty (empty saves as a
// delete, so the default applies). Anything else is a stored value.
function storeTextRefreshRowBadge(el) {
  var row = el.closest ? el.closest('[data-st-row]') : null;
  if (!row || !row.querySelector) return;
  var badge = row.querySelector('.st-def-badge');
  if (!badge || !badge.style) return;
  var isDefault = false;
  var def = STORE_TEXT_FIELD_BY_KEY[el.getAttribute('data-st-doc') + '/' + el.getAttribute('data-st-field')];
  var v = String(el.value || '');
  isDefault = v.trim() === '' || (def && v === def.v);
  badge.style.display = isDefault ? '' : 'none';
}

// 1.1.12 group 3: refresh the 120x70 preview under a k:'url' row from
// the input's CURRENT value (typed edits stay visible); a half-typed
// URL never renders a broken image. No preview div -> no-op.
function storeTextRefreshImagePreview(el) {
  var row = el.closest ? el.closest('[data-st-row]') : null;
  if (!row || !row.querySelector) return;
  var doc = el.getAttribute('data-st-doc');
  var field = el.getAttribute('data-st-field');
  var preview = row.querySelector('[data-st-preview="' + doc + '/' + field + '"]');
  if (!preview) return;
  var url = String(el.value || '').trim();
  preview.innerHTML = /^https?:\/\//i.test(url)
    ? '<img src="' + escHtml(url) + '" style="width:120px;height:70px;object-fit:cover;border-radius:10px">'
    : '';
}

function buildStoreTextsSection() {
  var card = $('storeTextsCard');
  if (!card) return false;
  if (storeTextsBuilt) return true;
  var tabsEl = $('stTabs');
  if (tabsEl) {
    tabsEl.innerHTML = STORE_TEXT_TABS.map(function (t, i) {
      return '<button type="button" class="btn btn-sm ' + (i === 0 ? 'btn-p' : 'btn-g') + '" data-tab="' + t.id + '">' + escHtml(storeTextTabName(t)) + '</button>';
    }).join('');
    // Tabs are display state only (same pattern as aiSettingsWired):
    // one direct listener on the bar, no CSP number.
    tabsEl.addEventListener('click', function (ev) {
      var b = ev.target && ev.target.closest ? ev.target.closest('[data-tab]') : null;
      if (b) switchStoreTextsTab(b.getAttribute('data-tab'));
    });
  }
  STORE_TEXT_TABS.forEach(function (t) {
    var panel = $('stTab-' + t.id);
    if (panel) panel.innerHTML = storeTextTabHtml(t.id);
  });
  // Typing mirrors a shared path into its other row (continueShopping
  // appears in the cart card and the success card) and refreshes the
  // «default» badge of the edited row.
  card.addEventListener('input', function (ev) {
    var el = ev.target;
    if (!el || !el.getAttribute) return;
    var field = el.getAttribute('data-st-field');
    if (!field) return;
    var doc = el.getAttribute('data-st-doc');
    var all = card.querySelectorAll('[data-st-field="' + field + '"]');
    for (var i = 0; i < all.length; i++) {
      if (all[i] !== el && all[i].getAttribute('data-st-doc') === doc) all[i].value = el.value;
    }
    storeTextRefreshRowBadge(el);
  });
  storeTextsBuilt = true;
  return true;
}

function storeTextSetTextNode(el, text, last) {
  if (!el || !el.childNodes) return;
  if (last) {
    for (var i = el.childNodes.length - 1; i >= 0; i--) {
      if (el.childNodes[i] && el.childNodes[i].nodeType === 3) { el.childNodes[i].nodeValue = text; return; }
    }
    return;
  }
  for (var j = 0; j < el.childNodes.length; j++) {
    if (el.childNodes[j] && el.childNodes[j].nodeType === 3) { el.childNodes[j].nodeValue = text; return; }
  }
}

// Language toggle, without rebuilding: buildStoreTextsSection bakes
// the tab names and field labels into innerHTML once, and applyLang
// only translates [data-i18n] elements — so this pass walks the
// already-built DOM and swaps the chrome texts (tab buttons, field
// labels, «default» badges, cart sub-headings) for the
// current language. Inputs are never touched: typed values and
// unsaved edits survive the toggle.
function retranslateStoreTextsSection() {
  if (!storeTextsBuilt) return false;
  var ui = storeTextUi();
  var tabsEl = $('stTabs');
  if (tabsEl && tabsEl.querySelectorAll) {
    var btns = tabsEl.querySelectorAll('[data-tab]');
    for (var i = 0; i < btns.length; i++) {
      var tabId = btns[i].getAttribute ? btns[i].getAttribute('data-tab') : null;
      var tab = null;
      STORE_TEXT_TABS.forEach(function (t) { if (t.id === tabId) tab = t; });
      if (tab) btns[i].textContent = storeTextTabName(tab);
    }
  }
  var card = $('storeTextsCard');
  if (!card || !card.querySelectorAll) return true;
  var rows = card.querySelectorAll('[data-st-row]');
  for (var j = 0; j < rows.length; j++) {
    var row = rows[j];
    var key = row.getAttribute ? row.getAttribute('data-st-row') : null;
    var def = key ? STORE_TEXT_FIELD_BY_KEY[key] : null;
    if (!def || !row.querySelector) continue;
    var label = row.querySelector('label');
    if (label) storeTextSetTextNode(label, storeTextLabel(def), false);
    var badge = row.querySelector('.st-def-badge');
    if (badge) badge.textContent = ui.defBadge;
  }
  var heads = card.querySelectorAll('[data-st-carthead]');
  for (var k = 0; k < heads.length; k++) {
    var hkey = heads[k].getAttribute ? heads[k].getAttribute('data-st-carthead') : null;
    if (hkey && ui[hkey]) heads[k].textContent = ui[hkey];
  }
  return true;
}

function fillStoreTexts() {
  var card = $('storeTextsCard');
  if (!card) return;
  if (!storeTextsBuilt) buildStoreTextsSection();
  var owner = storeTextIsOwner();
  var lock = $('storeTextsLocked');
  if (lock) lock.style.display = owner ? 'none' : '';
  var lockBadge = $('storeTextsLock');
  if (lockBadge) lockBadge.style.display = owner ? 'none' : '';
  var saveBtn = $('storeTextsSave');
  if (saveBtn) saveBtn.disabled = !owner;
  var cache = storeTextsCache || {};
  // Snapshot the previous pass's written values before this pass
  // records its own: two rows of one shared field (continueShopping
  // in the cart and success cards) must both compare against the old
  // baseline, not against the row just written above them.
  var prevFilled = storeTextsFilled;
  storeTextsFilled = {};
  var inputs = card.querySelectorAll ? card.querySelectorAll('[data-st-field]') : [];
  for (var i = 0; i < inputs.length; i++) {
    var el = inputs[i];
    var doc = el.getAttribute('data-st-doc');
    var field = el.getAttribute('data-st-field');
    var kind = el.getAttribute('data-st-kind');
    var def = STORE_TEXT_FIELD_BY_KEY[doc + '/' + field];
    var stored = cache[doc] ? cache[doc][field] : undefined;
    var nextValue = '';
    nextValue = (stored == null) ? (def ? def.v : '') : String(stored);
    // A live-sync refill (website-settings / pointer subscription)
    // must not wipe a typed edit: only a field whose input still
    // holds what the last fill wrote takes the new value. A dirty
    // field keeps its typed value and its old baseline, so it stays
    // dirty until the next save clears the map.
    var filledKey = doc + '/' + field + '/' + kind;
    var lastFilled = prevFilled[filledKey];
    var dirty = false;
    if (lastFilled !== undefined) {
      dirty = (String(el.value || '') !== String(lastFilled));
    }
    if (!dirty) {
      el.value = nextValue;
      storeTextsFilled[filledKey] = el.value;
    } else {
      storeTextsFilled[filledKey] = lastFilled;
    }
    el.disabled = !owner;
    storeTextRefreshRowBadge(el);
    if (kind === 'url') storeTextRefreshImagePreview(el);
  }
  var btns = card.querySelectorAll ? card.querySelectorAll('button') : [];
  for (var j = 0; j < btns.length; j++) {
    var b = btns[j];
    if (b.getAttribute && b.getAttribute('data-tab')) continue;
    b.disabled = !owner;
  }
}

async function renderStoreTexts() {
  if (!buildStoreTextsSection()) return;
  var fb = (typeof window !== 'undefined') ? window.StoreFB : null;
  // Offline or signed out: show the defaults, no network.
  if (!fb || !fb.fetchSettingsDoc || !fb.state || !fb.state.connected) { fillStoreTexts(); return; }
  var docIds = ['settings', 'homepage', 'design', 'copy'];
  try {
    var results = await Promise.all(docIds.map(function (d) { return fb.fetchSettingsDoc(d); }));
    var cache = {};
    docIds.forEach(function (d, i) { cache[d] = results[i] || {}; });
    storeTextsCache = cache;
  } catch (e) { /* keep the previous cache; the section still shows defaults */ }
  fillStoreTexts();
}

// Switching tabs only changes visibility. It deliberately does NOT
// refill inputs from cache: refilling would discard edits typed in
// another tab, and the section saves all tabs with one button.
function switchStoreTextsTab(tabId) {
  var ids = STORE_TEXT_TABS.map(function (t) { return t.id; });
  if (ids.indexOf(tabId) === -1) return;
  storeTextsActiveTab = tabId;
  STORE_TEXT_TABS.forEach(function (t) {
    var panel = $('stTab-' + t.id);
    if (panel && panel.classList) panel.classList.toggle('hidden', t.id !== tabId);
  });
  var tabsEl = $('stTabs');
  if (tabsEl && tabsEl.querySelectorAll) {
    var btns = tabsEl.querySelectorAll('[data-tab]');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-tab') === tabId;
      if (btns[i].classList) {
        btns[i].classList.remove(on ? 'btn-g' : 'btn-p');
        btns[i].classList.add(on ? 'btn-p' : 'btn-g');
      }
    }
  }
}

// ---- Values: collect / validate / build writes (pure) ----
function collectStoreTextValues() {
  var values = {};
  var card = $('storeTextsCard');
  if (!card) return values;
  var inputs = card.querySelectorAll ? card.querySelectorAll('[data-st-field]') : [];
  for (var i = 0; i < inputs.length; i++) {
    var el = inputs[i];
    var doc = el.getAttribute('data-st-doc');
    var field = el.getAttribute('data-st-field');
    var kind = el.getAttribute('data-st-kind');
    var key = doc + '/' + field;
    if (!(key in values)) values[key] = el.value || '';
  }
  return values;
}

// Every check runs before any write, so a failed save writes nothing.
function validateStoreTextValues(values) {
  var brand = String(values['settings/brandName'] || '').trim();
  if (!brand) return 'اسم المتجر مينفعش يبقى فاضي';
  if (brand.length > 80) return 'اسم المتجر أطول من 80 حرف';
  var bad = null;
  STORE_TEXT_FIELDS.forEach(function (f) {
    if (bad || f.k !== 'url') return;
    var v = String(values[f.d + '/' + f.f] || '').trim();
    if (v && !/^https?:\/\//i.test(v)) bad = f;
  });
  if (bad) return 'رابط «' + storeTextLabel(bad) + '» لازم يبدأ بـ http:// أو https://';
  return '';
}

// One writes map for a single auditedWrite. Empty field -> delete
// sentinel (the site falls back to the default).
function buildStoreTextWrites(values, del) {
  var writes = {};
  function put(doc, field, value) {
    var key = 'storeSettings/' + doc;
    if (!writes[key]) writes[key] = {};
    writes[key][field] = value;
  }
  STORE_TEXT_FIELDS.forEach(function (f) {
    var v = String(values[f.d + '/' + f.f] == null ? '' : values[f.d + '/' + f.f]).trim();
    put(f.d, f.f, v === '' ? del : v);
  });
  return writes;
}

// 1.1.12 group 4: reset-all writes map — DELETE for every field in
// scope (128 unique fields in settings + copy), never a written
// value. brandName is excluded (red line — live EGO must not
// change); there is no templateCopy or homepage/design field left
// in the table, so the map has exactly two docs. No UI read, no
// validate (validate would refuse a blank brandName before any
// write); the duplicate continueShopping key merges on its own.
function buildResetWrites(del) {
  var writes = {};
  function put(doc, field, value) {
    var key = 'storeSettings/' + doc;
    if (!writes[key]) writes[key] = {};
    writes[key][field] = value;
  }
  STORE_TEXT_FIELDS.forEach(function (f) {
    if (f.d === 'settings' && f.f === 'brandName') return;
    put(f.d, f.f, del);
  });
  return writes;
}

// ---- Actions ----
async function saveStoreTexts() {
  if (!storeTextIsOwner()) { toast('المالك بس اللي يقدر يعدّل النصوص', 'err'); return false; }
  var fb = (typeof window !== 'undefined') ? window.StoreFB : null;
  if (!fb || !fb.state || !fb.state.connected) { toast('سجّل دخول المتجر الأول', 'err'); return false; }
  var values = collectStoreTextValues();
  var err = validateStoreTextValues(values);
  if (err) { toast(err, 'err'); return false; }
  var writes = buildStoreTextWrites(values, storeTextDeleteSentinel());
  try {
    await fb.auditedWrite({ writes: writes, sensitive: {}, operation: 'settings_store_texts' });
    toast('تم حفظ نصوص المتجر');
    // The save took the typed values in: the next fill takes the
    // saved values in full instead of treating them as dirty edits.
    storeTextsFilled = {};
    await renderStoreTexts();
    return true;
  } catch (e) { toast((e && e.message) || 'تعذر الحفظ', 'err'); return false; }
}

// 1.1.12 group 4: restore every store text to its built-in default
// by deleting the stored values (the site falls back to its own
// defaults, same mechanism as the save). Cancel is silent: no
// write, no log, no toast, typed edits survive. A confirmed reset
// wipes unsaved typed edits — the confirm text is the guard.
async function resetStoreTexts() {
  if (!storeTextIsOwner()) { toast('المالك بس اللي يقدر يعدّل النصوص', 'err'); return false; }
  var fb = (typeof window !== 'undefined') ? window.StoreFB : null;
  if (!fb || !fb.state || !fb.state.connected) { toast('سجّل دخول المتجر الأول', 'err'); return false; }
  var ok = await confirmAction('هيرجّع كل نصوص المتجر للافتراضي — متأكد؟', { ico: 'alert', ok: 'استعادة', danger: true });
  if (!ok) return false;
  try {
    await fb.auditedWrite({ writes: buildResetWrites(storeTextDeleteSentinel()), sensitive: {}, operation: 'settings_store_texts_reset_all' });
    logActivity('settings_store_texts_reset_all',
      'استعادة نصوص المتجر للافتراضي — 128 حقل في مستندين (settings/copy)، من غير brandName ومن غير templateCopy',
      { fields: { docs: 2, fields: 128, brandName: 'excluded', templateCopy: 'excluded' } });
    // The reset took the stored values out: the next fill takes the
    // defaults in full instead of treating typed edits as dirty.
    storeTextsFilled = {};
    await renderStoreTexts();
    toast('تمت استعادة نصوص المتجر للافتراضي');
    return true;
  } catch (e) { toast((e && e.message) || 'تعذر الاستعادة', 'err'); return false; }
}

App.storeTexts = {
  STORE_TEXT_TABS: STORE_TEXT_TABS,
  STORE_TEXT_FIELDS: STORE_TEXT_FIELDS,
  STORE_TEXT_UI: STORE_TEXT_UI,
  renderStoreTexts: renderStoreTexts,
  saveStoreTexts: saveStoreTexts,
  switchStoreTextsTab: switchStoreTextsTab,
  buildStoreTextsSection: buildStoreTextsSection,
  retranslateStoreTextsSection: retranslateStoreTextsSection,
  fillStoreTexts: fillStoreTexts,
  collectStoreTextValues: collectStoreTextValues,
  validateStoreTextValues: validateStoreTextValues,
  buildStoreTextWrites: buildStoreTextWrites,
  buildResetWrites: buildResetWrites,
  resetStoreTexts: resetStoreTexts,
  uploadStoreTextImage: uploadStoreTextImage,
  storeTextRefreshImagePreview: storeTextRefreshImagePreview,
};
