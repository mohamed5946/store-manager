// Store Manager 1.1.11 — store texts (Settings section).
// One card inside #pg-settings: every customer-facing string on the
// website, editable by the owner, saved with a single auditedWrite.
// Field entry: {t: tab, d: Firestore doc in storeSettings, f: field,
// k: kind (text|area|url|tpl|announce), l: Arabic label, le: English
// label, v: default shown when the field is not stored, c: tab-5 card,
// p: template id for template-tab fields}.
// A blank field means "delete the field, fall back to the default"
// (brandName is the only exception: blank is refused). Template
// fields live in one doc per template (templateCopy_<id>), never in a
// subcollection — the rules and auditedWrite only address direct docs.
globalThis.App = globalThis.App || {};

var STORE_TEXT_TABS = [
  { id: 'identity', name: 'الهوية', nameEn: 'Identity' },
  { id: 'hero', name: 'الواجهة Hero', nameEn: 'Hero' },
  { id: 'header', name: 'الهيدر والتنقل', nameEn: 'Header & Navigation' },
  { id: 'products', name: 'المنتجات', nameEn: 'Products' },
  { id: 'cart', name: 'السلة والطلب', nameEn: 'Cart & Order' },
  { id: 'footer', name: 'الفوتر', nameEn: 'Footer' },
  { id: 'feedback', name: 'بانر الملاحظات', nameEn: 'Feedback Banner' },
  { id: 'system', name: 'رسائل النظام', nameEn: 'System Messages' },
  { id: 'template', name: 'نصوص القالب النشط', nameEn: 'Active Template Texts' },
];

var STORE_TEXT_TEMPLATE_IDS = ['classic', 'bazaar', 'gallery', 'scroll', 'speclab', 'boutique'];

// Short UI strings for the section chrome, both languages.
var STORE_TEXT_UI = {
  ar: {
    defBadge: 'افتراضي', reset: 'رجوع لافتراضي القالب', enabled: 'مفعّل',
    loading: 'جارٍ التحميل…',
    souqnaNote: 'سوقنا نصوصه في التبويبات اللي فوق؛ التبويب ده للقوالب الستة',
    otherNote: 'القالب النشط ملوش نصوص قابلة للتعديل هنا',
    cartCard: 'السلة', formCard: 'فورم الطلب', successCard: 'نجاح الطلب'
  },
  en: {
    defBadge: 'default', reset: 'Reset to template default', enabled: 'Enabled',
    loading: 'Loading…',
    souqnaNote: 'Souqna texts live in the tabs above; this tab is for the six templates',
    otherNote: 'The active template has no editable texts here',
    cartCard: 'Cart', formCard: 'Order form', successCard: 'Order success'
  }
};

var STORE_TEXT_FIELDS = [
  // Tab 1 — identity (storeSettings/settings)
  { t: 'identity', d: 'settings', f: 'brandName', k: 'text', l: 'اسم المتجر', le: 'Store name', v: 'سوقنا' },
  { t: 'identity', d: 'settings', f: 'tagline', k: 'text', l: 'السطر التعريفي', le: 'Tagline', v: 'كل اللي تحتاجه، في مكان واحد' },
  { t: 'identity', d: 'settings', f: 'logoImageUrl', k: 'url', l: 'صورة اللوجو (رابط)', le: 'Logo image (URL)', v: '' },
  // Tab 2 — Hero (storeSettings/homepage + storeSettings/design)
  { t: 'hero', d: 'homepage', f: 'heroTitle', k: 'text', l: 'عنوان الـ Hero', le: 'Hero title', v: 'نبض التكنولوجيا' },
  { t: 'hero', d: 'homepage', f: 'heroAccent', k: 'text', l: 'الكلمة المميزة', le: 'Hero accent word', v: 'في كل تفصيلة' },
  { t: 'hero', d: 'homepage', f: 'heroSubtitle', k: 'area', l: 'فقرة الـ Hero', le: 'Hero paragraph', v: 'سماعات، شواحن، باور بانك وإكسسوارات مختارة بعناية، بجودة تستحق ثقتك وتوصيل يصلك لباب البيت.' },
  { t: 'hero', d: 'homepage', f: 'heroImageUrl', k: 'url', l: 'صورة الـ Hero (رابط)', le: 'Hero image (URL)', v: '' },
  { t: 'hero', d: 'homepage', f: 'heroCta1', k: 'text', l: 'زرار Hero الأول', le: 'Hero first button', v: 'تسوق الآن' },
  { t: 'hero', d: 'homepage', f: 'heroCta2', k: 'text', l: 'زرار Hero الثاني', le: 'Hero second button', v: 'استعرض الأقسام' },
  { t: 'hero', d: 'design', f: 'announcementBar', k: 'announce', l: 'شريط الإعلانات', le: 'Announcement bar', v: '' },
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
  // Tab 9 — active template only (storeSettings/templateCopy_<id>).
  // Classic nav labels: the template file hardcodes its nav links
  // (الأقسام / الأكثر مبيعاً / العروض / عن المتجر / تواصل معنا,
  // classic/1.0.0/index.html:41-47) — «تسوق» is the brand tagline
  // under the brand name (#brandTag :37) and «المتجر» is the brand
  // name (#brandName :36, <title> :6), so navShop/navStore were
  // dropped: an exact-match write would have hit the tagline/title
  // instead of a nav link. navSections + navOffers stay (real nav
  // links); the brand strings stay governed by brandName/applyBrand.
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'eyebrow', k: 'text', l: 'السطر الصغير فوق العنوان', le: 'Eyebrow', v: 'مجموعة جديدة — 2026' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'shopByCategory', k: 'text', l: 'تسوق حسب القسم', le: 'Shop by category', v: 'تسوق حسب القسم' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'bestSellers', k: 'text', l: 'الأكثر مبيعاً', le: 'Best sellers', v: 'الأكثر مبيعاً' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'priceFrom', k: 'text', l: 'السعر من', le: 'Price from', v: 'السعر من' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'priceTo', k: 'text', l: 'إلى', le: 'to', v: 'إلى' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'whyCard1Title', k: 'text', l: 'عنوان البطاقة 1', le: 'Why card 1 title', v: 'تشكيلة متجددة' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'whyCard1Text', k: 'text', l: 'نص البطاقة 1', le: 'Why card 1 text', v: 'منتجات وأقسام بتتحدث من البرنامج.' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'whyCard2Title', k: 'text', l: 'عنوان البطاقة 2', le: 'Why card 2 title', v: 'اطلب في خطوتين' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'whyCard2Text', k: 'text', l: 'نص البطاقة 2', le: 'Why card 2 text', v: 'بياناتك، مراجعة، وتأكيد — وطلبك يتحرك.' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'whyCard3Text', k: 'text', l: 'نص البطاقة 3', le: 'Why card 3 text', v: 'ادفع كاش لما طلبك يوصلك لحد البيت.' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'sectionSubtitle', k: 'text', l: 'العنوان الفرعي للقسم', le: 'Section subtitle', v: 'كل ما يحتاجه جهازك في مكان واحد' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'chipFast', k: 'text', l: 'شارة الشحن السريع', le: 'Fast-shipping chip', v: 'شحن سريع 65W' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'contactTitle', k: 'text', l: 'عنوان التواصل', le: 'Contact title', v: 'تواصل معنا' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'contactSubtitle', k: 'text', l: 'نص التواصل', le: 'Contact subtitle', v: 'عندك شكوى أو اقتراح؟ ابعتهالنا.' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'feedbackPrompt', k: 'text', l: 'دعوة الملاحظات', le: 'Feedback prompt', v: 'عندك ملاحظة؟ قلّنا رأيك' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'orderConfirmed', k: 'text', l: 'تأكيد الطلب', le: 'Order confirmed', v: 'طلبك اتأكد واتحرك!' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'skipLabel', k: 'text', l: 'تخطي', le: 'Skip', v: 'تخطي' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'navSections', k: 'text', l: 'رابط الأقسام', le: 'Sections link', v: 'الأقسام' },
  { t: 'template', d: 'templateCopy_classic', p: 'classic', f: 'navOffers', k: 'text', l: 'رابط العروض', le: 'Offers link', v: 'العروض' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'heroTitle', k: 'text', l: 'عنوان الـ Hero', le: 'Hero title', v: 'بازار — عروض كل يوم، أسعار على قد الإيد' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'shopByCategory', k: 'text', l: 'تسوق حسب القسم', le: 'Shop by category', v: 'تسوّق حسب القسم' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'offersTitle', k: 'text', l: 'عنوان العروض', le: 'Offers title', v: 'عروض اليوم' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'discountUpTo', k: 'tpl', l: 'خصومات تصل لـ…', le: 'Discounts up to', v: 'خصومات تصل لـ {pct}٪' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'trustLine', k: 'text', l: 'سطر الثقة', le: 'Trust line', v: 'الدفع عند الاستلام • توصيل لكل المحافظات' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'reassureTitle', k: 'text', l: 'عنوان الطمأنة', le: 'Reassurance title', v: 'اطلب وانت مطمّن' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'contactTitle', k: 'text', l: 'عنوان التواصل', le: 'Contact title', v: 'عندك شكوى؟' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'contactText', k: 'text', l: 'نص التواصل', le: 'Contact text', v: 'راسلنا واتساب على الرقم ده وهنرد عليك في أقرب وقت' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'searchPlaceholder', k: 'text', l: 'نص البحث', le: 'Search placeholder', v: 'دوّر على عرض…' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'whatsappLabel', k: 'text', l: 'واتساب', le: 'WhatsApp', v: 'واتساب' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'deliveryLabel', k: 'text', l: 'توصيل', le: 'Delivery', v: 'توصيل' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'deliveryAll', k: 'text', l: 'توصيل لكل المحافظات', le: 'Delivery everywhere', v: 'توصيل لكل المحافظات' },
  { t: 'template', d: 'templateCopy_bazaar', p: 'bazaar', f: 'discountLabel', k: 'text', l: 'خصم', le: 'Discount', v: 'خصم' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'heroTitle1', k: 'text', l: 'عنوان Hero 1', le: 'Hero title 1', v: 'كل ما تحتاجه.' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'heroTitle2', k: 'text', l: 'عنوان Hero 2', le: 'Hero title 2', v: 'ولا شيء زائد.' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'heroSubtitle', k: 'text', l: 'فقرة Hero', le: 'Hero subtitle', v: 'منتجات مختارة بعناية، وأسعار واضحة، والدفع عند الاستلام.' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'heroCta', k: 'text', l: 'زرار Hero', le: 'Hero button', v: 'تسوّق الآن' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'pickedTitle', k: 'text', l: 'عنوان المختارات', le: 'Picked title', v: 'اخترنا لك' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'newTitle', k: 'text', l: 'عنوان الجديد', le: 'New title', v: 'وصل حديثاً' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'aboutText', k: 'text', l: 'نص عن المتجر', le: 'About text', v: 'متجر صغير، منتجات مختارة، وتجربة هادئة.' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'contactTitle', k: 'text', l: 'عنوان التواصل', le: 'Contact title', v: 'تواصل معنا' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'contactText', k: 'text', l: 'نص التواصل', le: 'Contact text', v: 'عندك سؤال أو شكوى؟' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'whatsappText', k: 'text', l: 'نص واتساب', le: 'WhatsApp text', v: 'كلمنا واتساب، وهنرد عليك.' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'shopByCategory', k: 'text', l: 'تسوق حسب القسم', le: 'Shop by category', v: 'تسوّق حسب القسم' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'allProducts', k: 'text', l: 'كل المنتجات', le: 'All products', v: 'كل المنتجات' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'categoriesTitle', k: 'text', l: 'عنوان الأقسام', le: 'Categories title', v: 'الأقسام' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'productsTitle', k: 'text', l: 'عنوان المنتجات', le: 'Products title', v: 'المنتجات' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'newBadge', k: 'text', l: 'شارة جديد', le: 'New badge', v: 'جديد' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'picksTitle', k: 'text', l: 'عنوان المختارات', le: 'Picks title', v: 'مختارات' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'deliveryFeeLabel', k: 'text', l: 'رسوم التوصيل', le: 'Delivery fee label', v: 'رسوم التوصيل:' },
  { t: 'template', d: 'templateCopy_gallery', p: 'gallery', f: 'whatsappOrder', k: 'text', l: 'واتساب للطلب', le: 'WhatsApp to order', v: 'واتساب للطلب' },
  { t: 'template', d: 'templateCopy_scroll', p: 'scroll', f: 'heroText', k: 'text', l: 'نص Hero', le: 'Hero text', v: 'متجر صغير بيوصلك اللي تحتاجه لحد باب البيت، والدفع عند الاستلام.' },
  { t: 'template', d: 'templateCopy_scroll', p: 'scroll', f: 'filterTitle', k: 'text', l: 'عنوان الفلترة', le: 'Filter title', v: 'فلترة وترتيب' },
  { t: 'template', d: 'templateCopy_scroll', p: 'scroll', f: 'featuredLabel', k: 'text', l: 'مميز', le: 'Featured', v: 'مميز' },
  { t: 'template', d: 'templateCopy_scroll', p: 'scroll', f: 'orderNow', k: 'text', l: 'اطلب الآن', le: 'Order now', v: 'اطلب الآن' },
  { t: 'template', d: 'templateCopy_scroll', p: 'scroll', f: 'productView', k: 'text', l: 'عرض المنتج', le: 'Product view', v: 'عرض المنتج' },
  { t: 'template', d: 'templateCopy_scroll', p: 'scroll', f: 'contactTitle', k: 'text', l: 'عنوان التواصل', le: 'Contact title', v: 'تواصل معنا' },
  { t: 'template', d: 'templateCopy_scroll', p: 'scroll', f: 'contactText', k: 'text', l: 'نص التواصل', le: 'Contact text', v: 'عندك شكوى أو استفسار؟ راسلنا واتساب على الرقم ده وهنرد عليك.' },
  { t: 'template', d: 'templateCopy_scroll', p: 'scroll', f: 'complaintsNote', k: 'text', l: 'ملاحظة الشكاوى', le: 'Complaints note', v: 'الشكاوى بتترد عليها من المتجر مباشرة.' },
  { t: 'template', d: 'templateCopy_scroll', p: 'scroll', f: 'allLabel', k: 'text', l: 'الكل', le: 'All', v: 'الكل' },
  { t: 'template', d: 'templateCopy_scroll', p: 'scroll', f: 'deliveryFeeLabel', k: 'text', l: 'رسوم التوصيل', le: 'Delivery fee label', v: 'رسوم التوصيل' },
  { t: 'template', d: 'templateCopy_scroll', p: 'scroll', f: 'codNote', k: 'text', l: 'ملاحظة الدفع كاش', le: 'COD note', v: 'ادفع كاش لما تستلم طلبك.' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'aboutTitle', k: 'text', l: 'عنوان عن المتجر', le: 'About title', v: 'ABOUT // عن المتجر' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'aboutWho', k: 'text', l: 'إحنا مين', le: 'Who we are', v: 'إحنا مين' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'aboutText', k: 'text', l: 'نص عن المتجر', le: 'About text', v: 'متجر بيبيع منتجات مختارة، والدفع عند الاستلام. قارن المواصفات والسعر قبل ما تطلب — اللي شايفه هو اللي هيوصلك.' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'labPick', k: 'text', l: 'مختار المختبر', le: 'Lab pick', v: 'LAB PICK' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'labPickAr', k: 'text', l: 'مختار المختبر (عربي)', le: 'Lab pick (Arabic)', v: 'مختار المختبر' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'productsTitle', k: 'text', l: 'عنوان المنتجات', le: 'Products title', v: 'PRODUCTS // الكل' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'listView', k: 'text', l: 'عرض قائمة', le: 'List view', v: 'قائمة' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'gridView', k: 'text', l: 'عرض شبكة', le: 'Grid view', v: 'شبكة' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'compareTitle', k: 'text', l: 'عنوان المقارنة', le: 'Compare title', v: 'COMPARE // مقارنة' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'compareHint', k: 'text', l: 'تلميح المقارنة', le: 'Compare hint', v: 'اختار منتجين أو أكثر من زر «قارن» عشان تشوف مواصفاتهم جنب بعض.' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'compareCta', k: 'text', l: 'زرار قارن', le: 'Compare button', v: 'قارن' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'compareTeaser', k: 'text', l: 'دعوة المقارنة', le: 'Compare teaser', v: 'قارن المواصفات قبل ما تشتري' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'complaintsTitle', k: 'text', l: 'عنوان الشكاوى', le: 'Complaints title', v: 'COMPLAINTS // شكاوى' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'complaintsText', k: 'text', l: 'نص الشكاوى', le: 'Complaints text', v: 'عندك شكوى أو ملاحظة؟' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'complaintsNote', k: 'text', l: 'ملاحظة الشكاوى', le: 'Complaints note', v: 'قولنا اللي حصل وهنرد عليك. للشكاوى راسلنا واتساب على الرقم:' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'searchPlaceholder', k: 'text', l: 'نص البحث', le: 'Search placeholder', v: 'ابحث عن منتج… وقارن المواصفات' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'allLabel', k: 'text', l: 'الكل', le: 'All', v: 'الكل' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'availableLabel', k: 'text', l: 'متوفر', le: 'Available', v: 'متوفر' },
  { t: 'template', d: 'templateCopy_speclab', p: 'speclab', f: 'whatsappOrder', k: 'text', l: 'اطلب واتساب', le: 'Order via WhatsApp', v: 'اطلب واتساب' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'aboutTitle', k: 'text', l: 'عنوان عن المتجر', le: 'About title', v: 'إحنا مين وليه تشتري مننا' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'aboutText', k: 'text', l: 'نص عن المتجر', le: 'About text', v: 'إحنا دكان صغير بقلب كبير. بنختار كل قطعة بنعرضها بنفسنا، وبنحط سعرها بوضوح من غير لف ودوران.' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'picksTitle', k: 'text', l: 'عنوان المختارات', le: 'Picks title', v: 'مختاراتنا' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'picksSubtitle', k: 'text', l: 'نص المختارات', le: 'Picks subtitle', v: 'قطع اخترناها لك بعناية' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'shopByCategory', k: 'text', l: 'تسوق حسب القسم', le: 'Shop by category', v: 'تسوّق حسب القسم' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'categoryHint', k: 'text', l: 'تلميح الأقسام', le: 'Category hint', v: 'اختار القسم اللي يناسبك، وابدأ منه' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'allProducts', k: 'text', l: 'كل المنتجات', le: 'All products', v: 'كل المنتجات' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'storeLine', k: 'text', l: 'سطر المتجر', le: 'Store line', v: 'كل حاجة في الدكان، في مكان واحد' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'heroLine', k: 'text', l: 'سطر Hero', le: 'Hero line', v: 'كل اللي تحتاجه، من مكان واحد' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'heroSubtitle', k: 'text', l: 'فقرة Hero', le: 'Hero subtitle', v: 'قطع مختارة بعناية، وأسعار واضحة، والدفع عند الاستلام.' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'shopNow', k: 'text', l: 'تسوّق دلوقتي', le: 'Shop now', v: 'تسوّق دلوقتي' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'orderNow', k: 'text', l: 'اطلب دلوقتي', le: 'Order now', v: 'اطلب دلوقتي، وادفع لما طلبك يوصلك' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'contactTitle', k: 'text', l: 'عنوان التواصل', le: 'Contact title', v: 'تواصل معنا' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'contactText', k: 'text', l: 'نص التواصل', le: 'Contact text', v: 'عندك شكوى أو ملاحظة أو سؤال عن طلبك؟ ابعتلنا، وهنرد عليك في أقرب وقت.' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'contactNote', k: 'text', l: 'ملاحظة التواصل', le: 'Contact note', v: 'بنقرأ كل رسالة بنفسنا، ورأيك بيفرق معانا.' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'whatsappCta', k: 'text', l: 'كلّمنا واتساب', le: 'WhatsApp us', v: 'كلّمنا واتساب' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'whatsappNote', k: 'text', l: 'ملاحظة واتساب', le: 'WhatsApp note', v: 'لو محتاج تسأل عن أي حاجة قبل ما تطلب، ابعتلنا على واتساب وهنرد عليك بنفسنا.' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'whatsappOrder', k: 'text', l: 'واتساب للطلب', le: 'WhatsApp to order', v: 'واتساب للطلب' },
  { t: 'template', d: 'templateCopy_boutique', p: 'boutique', f: 'deliveryAll', k: 'text', l: 'توصيل لكل المحافظات', le: 'Delivery everywhere', v: 'توصيل لكل المحافظات' },
];

// ---- State ----
var storeTextsBuilt = false;
var storeTextsCache = null; // {settings, homepage, design, copy, templateCopy_<id>}
var storeTextsActiveTab = 'identity';
var storeTextsTplKey = '';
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
// Active template id from the pointer doc (js/sync.js), falling back
// to the live id the template subscription keeps. '' while unknown.
function storeTextActiveTemplateId() {
  try {
    if (typeof storePointer !== 'undefined' && storePointer && storePointer.templateId) return storePointer.templateId;
  } catch (e) {}
  try { if (typeof window !== 'undefined' && window._storeLiveTemplateId) return window._storeLiveTemplateId; } catch (e) {}
  return '';
}
function storeTextDeleteSentinel() {
  return window.firebase.firestore.FieldValue.delete();
}

// ---- Rendering ----
function storeTextFieldHtml(f) {
  var ui = storeTextUi();
  var label = escHtml(storeTextLabel(f));
  var badge = ' <span class="bx st-def-badge" style="display:none">' + escHtml(ui.defBadge) + '</span>';
  var reset = '';
  if (f.t === 'template') {
    reset = ' <button type="button" class="btn btn-g btn-sm" data-reset-field="' + f.f + '">' + escHtml(ui.reset) + '</button>';
  }
  var input = '';
  if (f.k === 'area') {
    input = '<textarea rows="2" data-st-doc="' + f.d + '" data-st-field="' + f.f + '" data-st-kind="area"></textarea>';
  } else if (f.k === 'announce') {
    input = '<input data-st-doc="' + f.d + '" data-st-field="' + f.f + '" data-st-kind="announce-text">'
      + '<label class="cbx" style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" data-st-doc="' + f.d + '" data-st-field="' + f.f + '" data-st-kind="announce-enabled"><span class="cbx-box">✓</span> ' + escHtml(ui.enabled) + '</label>';
  } else {
    input = '<input data-st-doc="' + f.d + '" data-st-field="' + f.f + '" data-st-kind="' + f.k + '"' + (f.k === 'url' ? ' style="direction:ltr;text-align:left"' : '') + '>';
  }
  var cls = 'fgr' + ((f.k === 'area' || f.k === 'announce') ? ' full' : '');
  return '<div class="' + cls + '" data-st-row="' + f.d + '/' + f.f + '"><label>' + label + badge + reset + '</label>' + input + '</div>';
}

function storeTextTemplatePanelHtml(activeId) {
  var ui = storeTextUi();
  if (!activeId) return '<div data-st-note="loading" style="font-size:13px;color:var(--t3)">' + escHtml(ui.loading) + '</div>';
  if (activeId === 'souqna') return '<div data-st-note="souqna" style="font-size:13px;color:var(--t3)">' + escHtml(ui.souqnaNote) + '</div>';
  if (STORE_TEXT_TEMPLATE_IDS.indexOf(activeId) === -1) {
    return '<div data-st-note="other" style="font-size:13px;color:var(--t3)">' + escHtml(ui.otherNote) + '</div>';
  }
  var fields = STORE_TEXT_FIELDS.filter(function (f) { return f.t === 'template' && f.p === activeId; });
  return '<div class="fg">' + fields.map(storeTextFieldHtml).join('') + '</div>';
}

function storeTextTabHtml(tabId) {
  if (tabId === 'template') return storeTextTemplatePanelHtml(storeTextActiveTemplateId());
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
  var kind = el.getAttribute('data-st-kind');
  var isDefault = false;
  if (kind === 'announce-text' || kind === 'announce-enabled') {
    var txtEl = row.querySelector('[data-st-kind="announce-text"]');
    var enEl = row.querySelector('[data-st-kind="announce-enabled"]');
    isDefault = !(txtEl && String(txtEl.value || '').trim()) && !(enEl && enEl.checked);
  } else {
    var def = STORE_TEXT_FIELD_BY_KEY[el.getAttribute('data-st-doc') + '/' + el.getAttribute('data-st-field')];
    var v = String(el.value || '');
    isDefault = v.trim() === '' || (def && v === def.v);
  }
  badge.style.display = isDefault ? '' : 'none';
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
    var kind = el.getAttribute('data-st-kind');
    if (kind !== 'announce-enabled') {
      var doc = el.getAttribute('data-st-doc');
      var all = card.querySelectorAll('[data-st-field="' + field + '"]');
      for (var i = 0; i < all.length; i++) {
        if (all[i] !== el && all[i].getAttribute('data-st-doc') === doc) all[i].value = el.value;
      }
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
// labels, «default» badges, cart sub-headings, template reset
// buttons, the template note, the announce checkbox caption) for the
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
    if (def.k === 'announce') {
      var cbx = row.querySelector('label.cbx');
      if (cbx) storeTextSetTextNode(cbx, ' ' + ui.enabled, true);
    }
  }
  var heads = card.querySelectorAll('[data-st-carthead]');
  for (var k = 0; k < heads.length; k++) {
    var hkey = heads[k].getAttribute ? heads[k].getAttribute('data-st-carthead') : null;
    if (hkey && ui[hkey]) heads[k].textContent = ui[hkey];
  }
  var resets = card.querySelectorAll('button[data-reset-field]');
  for (var m = 0; m < resets.length; m++) resets[m].textContent = ui.reset;
  var notes = card.querySelectorAll('[data-st-note]');
  for (var n = 0; n < notes.length; n++) {
    var nkey = notes[n].getAttribute ? notes[n].getAttribute('data-st-note') : null;
    if (nkey === 'loading') notes[n].textContent = ui.loading;
    else if (nkey === 'souqna') notes[n].textContent = ui.souqnaNote;
    else if (nkey === 'other') notes[n].textContent = ui.otherNote;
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
  // The template panel depends on the active template: rebuild it
  // when the pointer arrives or the template changes.
  var activeId = storeTextActiveTemplateId();
  var tplKey = !activeId ? 'loading' : (activeId === 'souqna' ? 'souqna' : (STORE_TEXT_TEMPLATE_IDS.indexOf(activeId) !== -1 ? activeId : 'other:' + activeId));
  if (storeTextsTplKey !== tplKey) {
    storeTextsTplKey = tplKey;
    var tplPanel = $('stTab-template');
    if (tplPanel) tplPanel.innerHTML = storeTextTemplatePanelHtml(activeId);
  }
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
    var nextChecked = false;
    if (kind === 'announce-text') {
      if (stored && typeof stored === 'object') nextValue = stored.text || '';
      else if (typeof stored === 'string') nextValue = stored;
    } else if (kind === 'announce-enabled') {
      if (stored && typeof stored === 'object') nextChecked = !!stored.enabled;
      else if (typeof stored === 'string') nextChecked = true;
    } else {
      nextValue = (stored == null) ? (def ? def.v : '') : String(stored);
    }
    // A live-sync refill (website-settings / pointer subscription)
    // must not wipe a typed edit: only a field whose input still
    // holds what the last fill wrote takes the new value. A dirty
    // field keeps its typed value and its old baseline, so it stays
    // dirty until the next save clears the map.
    var filledKey = doc + '/' + field + '/' + kind;
    var lastFilled = prevFilled[filledKey];
    var dirty = false;
    if (lastFilled !== undefined) {
      dirty = (kind === 'announce-enabled')
        ? (el.checked !== lastFilled)
        : (String(el.value || '') !== String(lastFilled));
    }
    if (!dirty) {
      if (kind === 'announce-enabled') {
        el.checked = nextChecked;
        storeTextsFilled[filledKey] = el.checked;
      } else {
        el.value = nextValue;
        storeTextsFilled[filledKey] = el.value;
      }
    } else {
      storeTextsFilled[filledKey] = lastFilled;
    }
    el.disabled = !owner;
    storeTextRefreshRowBadge(el);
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
  var activeId = storeTextActiveTemplateId();
  // Offline or signed out: show the defaults, no network.
  if (!fb || !fb.fetchSettingsDoc || !fb.state || !fb.state.connected) { fillStoreTexts(); return; }
  var docIds = ['settings', 'homepage', 'design', 'copy'];
  if (activeId && STORE_TEXT_TEMPLATE_IDS.indexOf(activeId) !== -1) docIds.push('templateCopy_' + activeId);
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
    if (kind === 'announce-text') { values['design/announcementBarText'] = el.value || ''; continue; }
    if (kind === 'announce-enabled') { values['design/announcementBarEnabled'] = el.checked ? '1' : ''; continue; }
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
// sentinel (the site falls back to the default). The templateCopy doc
// is included only for the six templates, so saving while souqna is
// active never creates an empty templateCopy_souqna doc.
function buildStoreTextWrites(values, activeTemplateId, del) {
  var writes = {};
  function put(doc, field, value) {
    var key = 'storeSettings/' + doc;
    if (!writes[key]) writes[key] = {};
    writes[key][field] = value;
  }
  STORE_TEXT_FIELDS.forEach(function (f) {
    if (f.t === 'template') {
      if (!activeTemplateId || STORE_TEXT_TEMPLATE_IDS.indexOf(activeTemplateId) === -1) return;
      if (f.p !== activeTemplateId) return;
    }
    if (f.k === 'announce') {
      var text = String(values['design/announcementBarText'] || '').trim();
      var enabled = values['design/announcementBarEnabled'] === '1';
      if (!text && !enabled) put('design', 'announcementBar', del);
      else put('design', 'announcementBar', { text: text, enabled: enabled });
      return;
    }
    var v = String(values[f.d + '/' + f.f] == null ? '' : values[f.d + '/' + f.f]).trim();
    put(f.d, f.f, v === '' ? del : v);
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
  var writes = buildStoreTextWrites(values, storeTextActiveTemplateId(), storeTextDeleteSentinel());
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

async function resetTemplateField(field) {
  if (!storeTextIsOwner()) { toast('المالك بس اللي يقدر يعدّل النصوص', 'err'); return false; }
  var activeId = storeTextActiveTemplateId();
  if (!activeId || STORE_TEXT_TEMPLATE_IDS.indexOf(activeId) === -1) { toast('مفيش قالب نشط من القوالب الستة', 'err'); return false; }
  var def = null;
  STORE_TEXT_FIELDS.forEach(function (f) {
    if (f.t === 'template' && f.p === activeId && f.f === field) def = f;
  });
  if (!def) { toast('الحقل ده مش من حقول القالب النشط', 'err'); return false; }
  var fb = (typeof window !== 'undefined') ? window.StoreFB : null;
  if (!fb || !fb.state || !fb.state.connected) { toast('سجّل دخول المتجر الأول', 'err'); return false; }
  var writes = {};
  writes['storeSettings/templateCopy_' + activeId] = {};
  writes['storeSettings/templateCopy_' + activeId][field] = storeTextDeleteSentinel();
  try {
    await fb.auditedWrite({ writes: writes, sensitive: {}, operation: 'settings_store_texts_reset' });
    toast('رجعنا الحقل للافتراضي بتاع القالب');
    storeTextsFilled = {};
    await renderStoreTexts();
    return true;
  } catch (e) { toast((e && e.message) || 'تعذر الحفظ', 'err'); return false; }
}

App.storeTexts = {
  STORE_TEXT_TABS: STORE_TEXT_TABS,
  STORE_TEXT_TEMPLATE_IDS: STORE_TEXT_TEMPLATE_IDS,
  STORE_TEXT_FIELDS: STORE_TEXT_FIELDS,
  STORE_TEXT_UI: STORE_TEXT_UI,
  renderStoreTexts: renderStoreTexts,
  saveStoreTexts: saveStoreTexts,
  resetTemplateField: resetTemplateField,
  switchStoreTextsTab: switchStoreTextsTab,
  buildStoreTextsSection: buildStoreTextsSection,
  retranslateStoreTextsSection: retranslateStoreTextsSection,
  fillStoreTexts: fillStoreTexts,
  collectStoreTextValues: collectStoreTextValues,
  validateStoreTextValues: validateStoreTextValues,
  buildStoreTextWrites: buildStoreTextWrites,
  storeTextActiveTemplateId: storeTextActiveTemplateId
};
