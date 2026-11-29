# مقترح قواعد Firestore — حالة المرتجع `returned` + حارس المهلة (PC 1.1.8)

**ممنوع نشر أي قواعد لايف من هذا الملف** — هذا الملف docs فقط. النشر يتم بعد
موافقة محمد، وبعد مطابقة الـ anchor أدناه مع الملف الحي في المستودع الآخر
(`mohamed5946/store` — `firestore.rules`)، وفوق قواعد الـ go-live (city/specs)
مش فوق قواعد 1.1.6.

## القاعدة الحالية (anchor — متحقق من النسخة المحلية)

من `/home/store-work/firestore.rules` — `orderTransitionOk()` (السطور 285-296
في النسخة المحلية):

```
function orderTransitionOk() {
  let from = resource.data.status;
  let to = request.resource.data.status;
  return from == to
    || (from == 'new' && to in ['accepted', 'cancelled', 'expired'])
    || (from == 'accepted' && to in ['preparing', 'cancelled'])
    || (from == 'preparing' && to in ['ready', 'cancelled'])
    || (from == 'ready' && to in ['in_transit', 'cancelled'])
    || (from == 'in_transit' && to == 'delivered')
    || (from == 'cancelled' && to == 'new');
}
```

**تحذير الـ anchor:** النسخة المحلية دي مفيهاش `city` ولا `specs` (grep رجّع
صفر) — يعني أقدم من قواعد الـ go-live. **لازم مطابقة السطور دي مع الملف الحي
قبل أي تعديل أو deploy**، والتعديل يتبني فوق نسخة الـ go-live.

## القاعدة المقترحة

### 1. الانتقال `delivered → returned` (سطر واحد في `orderTransitionOk`)

```
    || (from == 'delivered' && to == 'returned')
    || (from == 'cancelled' && to == 'new');
```

`returned` نهائية: مفيش سطر خروج منها، ومفيش `returned → new` — أي محاولة
إعادة فتح بتترفض من نفس الدالة.

### 2. حارس المهلة (دالة جديدة — جنب `orderTransitionOk`)

```
function returnWindowOk() {
  // A return is on time when the delivery stamp is at most 14 days old
  // by the server clock; a late return needs an owner/admin override
  // flag on the write itself.
  let to = request.resource.data.status;
  if (to != 'returned') return true;
  let deliveredAt = resource.data.deliveredAt;
  if (deliveredAt == null) return false; // unknown counts as late (Q1)
  let late = request.time.toMillis() - deliveredAt.toMillis() > 14 * 24 * 60 * 60 * 1000;
  return !late
    || (request.resource.data.returnOverride == true
        && (isOwner() || isAdmin()));
}
```

ملاحظة: المقارنة بالملي ثانية من ساعة السيرفر (`request.time`) — مش
ساعة العميل — فهي الضمان الحقيقي للمهلة؛ فحص الـ PC بيقارن بنفس المنطق
بس بساعة العميل.

### 3. الحقول الجديدة في مفاتيح الكتابة

الكتابة بتاعة الاسترجاع بتضيف `returnedAt` + `returnReason` (اختياري) +
`returnOverride` (لما يكون تجاوز مهلة). أي قايمة تحقق على مفاتيح كتابة
الطلبات (`sensitiveValuesOk` أو ما يعادلها) لازم تسمح بالتلاتة، وتسمح بـ
`deliveredAt` إنه **يفضل موجود** بعد الاسترجاع (مش بيتمسح — هو تاريخ
الاستلام اللي الشارة والتقارير محتاجاه).

### 4. الربط في الـ allow

في الـ `match /orders/{orderId}` بتاع تحديث الحالة، الشرط يبقى:

```
allow update: if orderTransitionOk() && returnWindowOk() && /* باقي الشروط الحالية */;
```

## ملاحظات

1. فرض المهلة في 1.1.8 **client-only** (accepted risk صريح — قرار G6):
   القواعد دي هي اللي بتقفله لما تتنشر. لحد ما تتنشر، أي حد معاه وصول للـ
   Console يقدر يتجاوز فحص المهلة بتاع الـ PC.
2. الـ `returnOverride` بيتسجّل `true` بس لما يكون تجاوز مهلة بموافقة
   مالك/أدمن؛ غيابه = `false`. الـ PC بيحط العلامة دي في الـ outbox entry
   والـ factory بيمررها للترانزاكشن.
3. `returnReason` نص حر اختياري — خطر PII في النص الحر = accepted risk في
   v1 (قرار Q7). مفيش فحص آلي عليه في القواعد دي.
4. خطوات النشر (بعد موافقة محمد): مطابقة الـ anchor مع الملف الحي في
   المستودع التاني فوق قواعد الـ go-live → اختبار في الـ emulator
   (محاولة `delivered → returned` من غير override بعد المهلة بتتفشل، ومع
   override كمالك بتنجح، و`returned → new` بتتفشل دايمًا) → deploy من الـ
   CLI → rollback = شيل سطر `delivered → returned` من `orderTransitionOk()`
   (الطلبات المرتجعة بتفضل مرتجعة — حالة نهائية).
5. ترتيب النشر (قرار D9): go-live سوقنا (تم) → rules الـ `returned` دي →
   كود PC/Flutter. ممنوع عكس الترتيب.
