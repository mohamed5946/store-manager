# مقترح قواعد Firestore — حذف طلبات المتجر owner-only (PC 1.1.8، البند 6)

**ممنوع نشر أي قواعد لايف من هذا الملف** — هذا الملف docs فقط. النشر يتم بعد
موافقة محمد، وبعد مطابقة الـ anchor أدناه مع الملف الحي في المستودع الآخر
(`mohamed5946/store` — `firestore.rules`)، وفوق قواعد الـ go-live (city/specs)
مش فوق قواعد 1.1.6. كود الـ PC مبني كامل (`deleteStoreOrder` + `requireOwner`)
لكن الحذف الحي مرفوض من القواعد الحالية لأي admin — والتفعيل الحي مقفول على
نشر التعديل ده.

## القاعدة الحالية (anchor — متحقق من النسخة المحلية)

من `/home/store-work/firestore.rules` (النسخة المحلية، 1413 سطر):

```ruby
# isAdmin — السطور ~181-184 (النسخة المحلية):
function isAdmin() {
  return request.auth != null
    && get(/databases/$(database)/documents/admins/$(request.auth.uid)).data.role == 'admin';
}

# hasDeleteAudit — السطور 261-269:
function hasDeleteAudit(collection, docId) {
  let entry = auditAfter(deleteAuditId(collection, docId));
  return entry != null
    && entry.data.get('actor', null) == request.auth.uid
    && entry.data.get('timestamp', null) == request.time
    && entry.data.get('operation', null) == 'delete'
    && entry.data.get('collection', null) == collection
    && entry.data.get('docId', null) == docId;
}

# حذف الطلبات — السطر 1197:
allow delete: if isAdmin() && hasDeleteAudit('orders', doc);
```

**تحذير الـ anchor (مهم):**
- النسخة المحلية دي مفيهاش `city` ولا `specs` (grep رجّع صفر) — يعني أقدم من
  قواعد الـ go-live. **لازم مطابقة السطور دي مع الملف الحي قبل أي تعديل أو
  deploy**، والتعديل يتبني فوق نسخة الـ go-live.
- النسخة المحلية **مفيهاش `isOwner()` أصلًا** (grep رجّع صفر) — الدالة لازم
  تتضاف من الصفر، مش تتعدل.
- قيمة `role` المخزنة في `admins/{uid}` بتاع محمد لازم تتطابق مع تعريف
  `isOwner()` أدناه — لو القيمة الفعلية `'admin'` مش `'owner'`، الـ owner
  نفسه هيترفض. **يتأكد من الـ Console قبل النشر** (سؤال تنفيذي مفتوح من
  المسودة، §Security).

## القاعدة المقترحة

### 1. دالة `isOwner()` جديدة — جنب `isAdmin()`

```ruby
function isOwner() {
  return request.auth != null
    && get(/databases/$(database)/documents/admins/$(request.auth.uid)).data.role == 'owner';
}
```

ملحوظة: نفس نمط `isAdmin()` بالظبط (قراءة `admins/{uid}` واحدة). لو الملف
الحي بقى فيه `isOwner()` أصلًا (من اقتراح تاني، زي حارس المهلة بتاع المرتجعات)،
يتعاد استخدام التعريف الموجود بدل ما يتضاف واحد تاني.

### 2. قاعدة حذف `orders` — السطر 1197

```ruby
allow delete: if isOwner() && hasDeleteAudit('orders', doc);
```

من `isAdmin() && hasDeleteAudit(...)` لـ `isOwner() && hasDeleteAudit(...)`.
مفيش أي تغيير تاني في الـ match بتاع `orders`: القراءة والتحديث والإنشاء
بيفضلوا زي ما هم.

### 3. ليه مفيش تغيير في `match /audit`

قاعدة إنشاء الـ audit (السطور ~1333-1338) بتطلب: `actor == request.auth.uid`
+ `operationId == operationId` (الـ id الحتمي) + `timestamp == request.time`
+ `docIds` map مش فاضية + `newValuesByDoc` map. مدخل الحذف اللي كود الـ PC
بيكتبه (`del_orders_<id>`, operation `delete`, actor = الـ uid الحالي،
timestamp = serverTimestamp، `docIds['orders/<id>']` = حقول الـ snapshot،
`newValuesByDoc` map) بيعدّي الشروط دي زي ما هي — و`hasDeleteAudit` بيتحقق
من actor/timestamp/operation/collection/docId بس. فمفيش تعديل مطلوب هنا.
الحقول الإضافية على المدخل (`deletedFromStatus`، `releasedStock`) مسموحة
لأن القاعدة مفيهاش `hasOnly` على حقول الـ entry.

### 4. قراءة الـ audit — مفيش تغيير في v1 (Q10)

قراءة الـ audit النهاردة `allow read: if isAdminOrManager()` (السطر 1332) —
مدير المبيعات يقدر يقرأ أي مدخل. الـ snapshot اللي كود الـ PC بيكتبه **من
غير PII** (من غير تليفون/عنوان/إيميل/ملاحظات حرة) بالظبط عشان كده. لو محمد
وافق بعدين على snapshot كامل بـ PII، الشرط المسبق: قاعدة قراءة owner-only
لمدخلات delete-audit (أو collection منفصلة owner-only) + مدة احتفاظ — قبل
أي كود، مش في التعديل ده.

## اختبار الـ emulator (M14) — معلّق على الـ CI

الـ emulator مبيشتغلش في الـ VM دي (الـ endpoint بيرجع 503 والـ gRPC writes
بتفشل RST_STREAM — نفس اللي حصل مع قواعد سوقنا في 29 نوفمبر 2026، واتحل
بالتشغيل في CI: run #55 نجح 112/112). **الاختبار ده متعملش هنا ومتدّعيش إنه
اتعمل.** اللي يتعمل في الـ CI (على نسخة قواعد الـ go-live + التعديل ده):

1. حذف owner لطلب `new` مع audit حتمي `del_orders_<id>` → **ناجح**.
2. حذف admin لنفس الطلب ونفس الـ audit → **مرفوض** (ده اللي القاعدة الحالية
   بتسمح بيه — التعديل ده هو اللي بيقفله). نفس الرفض لأي حساب الـ doc بتاعه
   مش `owner` — دور متحلّش أو دور تاني.
3. حذف owner من غير audit (أو بـ audit id عشوائي) → **مرفوض**.
4. حذف owner لطلب `delivered` من الـ Console (من غير فحص الـ factory) →
   **مرفوض من القواعد؟ لأ** — القواعد مبتعرفش حالة الطلب قبل الحذف في
   `allow delete` دي؛ الرفض بتاع delivered/paid عايش في الـ factory بس
   (`deleteStoreOrder` بتعيد قراءة الطلب في الـ transaction). الاختبار ده
   بيتعمل على مستوى الـ factory (اختبارات `test/firebase-store.test.js`)
   مش الـ emulator — ومتسجل هنا عشان محدش يفتكره gap في القواعد.

## الترتيب

1. مطابقة الـ anchor مع الملف الحي (go-live).
2. تأكيد قيمة `role` بتاع محمد في الـ Console.
3. التعديل + اختبار الـ emulator في الـ CI (الأربع حالات فوق).
4. النشر بعد موافقة محمد — وبعدها بس الحذف من الـ PC يشتغل حي.
