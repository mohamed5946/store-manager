# مقترح قواعد Firestore — تعديل الـ admin لأعضاء الفريق (PC 1.1.7)

**ممنوع نشر أي قواعد لايف من هذا الملف** — هذا الملف docs فقط. النشر يتم بعد
موافقة محمد، وبعد مطابقة الـ anchor أدناه مع الملف الحي في المستودع الآخر.

## القاعدة الحالية (anchor — UNVERIFIED)

ملف `firestore.rules` ليس في هذا الريبو (`CHANGES.md:173`: "لم يُمس
`firestore.rules` هنا، فهو في مستودع آخر")، والسطر أدناه منقول من أرضية
التصميم والذاكرة، وليس من الملف الحي. **لازم مطابقة مع الملف الحي قبل أي
deploy.**

في `match /admins/{uid}`:

```
allow update: if isOwner();
```

## القاعدة المقترحة

نص كامل جاهز للصق في ملف القواعد، في نفس الـ `match /admins/{uid}` —
يستبدل سطر `allow update` الحالي:

```
function isEditableMemberRole(role) {
  return role == 'sales-manager' || role == 'customer-replies';
}
// في نفس match /admins/{uid} — يستبدل سطر allow update الحالي:
allow update: if isOwner()
  || (isAdmin()
      && isEditableMemberRole(resource.data.role)
      && isEditableMemberRole(request.resource.data.role));
```

## ملحوظات

1. `isAdmin()` في قواعد 1.1.6 بيقبل owner+admin — لو التعريف مختلف في الملف
   الحي، السطر يتظبط على تعريفه.
2. الشرط على `resource.data.role` (الحالي) **و** `request.resource.data.role`
   (الجديد) معًا هو اللي بيمنع الترقية لـ admin/owner.
3. الـ admin بيعدل عضو نفسه؟ لا — دوره الحالي `admin` مش في المجموعة
   فمرفوض تلقائيًا.
4. الـ write الواحدة بتاعة `updateAdminRole` بتكتب role + permissions +
   name/email — القاعدة بتسمح بيها كلها للهدف القابل للتعديل، ومفيش تقييد
   fields إضافي في المقترح ده.
5. خطوات النشر (بعد موافقة محمد): مطابقة الـ anchor مع الملف الحي في
   المستودع التاني → deploy من الـ CLI → تأكيد إن تعديل admin لـ
   sales-manager بينجح وإن تعديله لـ admin/owner بيتفشل بـ permission-denied
   → rollback = إرجاع سطر `allow update: if isOwner();`.
6. Accepted risk — سقف الصلاحيات: القواعد بتقيد الدور بس، مش سقف الـ picks؛
   تنفيذ السقف server-side خارج النطاق. الـ UI cap (قص الـ picks لـ
   `ROLE_DEFAULTS` قبل الـ enqueue) هو الـ control الوحيد — لو حد تجاوز الـ
   UI (مثلًا من الـ Console)، مفيش قاعدة بتمنعه.
