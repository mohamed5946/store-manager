# Backfill rules check — 1.1.8 (M7, critic fix round)

**Checked:** `firestore.rules` from the public store repo `mohamed5946/store`,
branch `main`, fetched read-only on **29 Nov 2026** (raw.githubusercontent.com).
2844 lines, header «Store Admin — Firestore Security Rules (no-functions
build, contract 2026-11-26)» — current main, post-Souqna-go-live (includes
the city content). The local fixture copy in `/home/store-work`
(`fix-template-preview-rules` @ `a52cdd6`, 1413 lines) is older and was
**not** used for this check.

**The write under test** (`js/backfill.js`, operation `backfill_cost`,
via `StoreFB.auditedWrite`): `orders/<id>` =
`{items: <lines stamped with unitCost + backfilled:true>,
backfill: <run marker>, approximate: true}`, `sensitive: {}`,
`oldValues: {items: <source items>}`, `topNewValues: {runId, orders:[...]}`.
Scope: last 90 days, skip cancelled/expired/returned. Same status, same
paymentStatus, audit entry included.

## Write shape: PASSES

Checked against the fetched rules (line numbers are in the fetched file):

- Orders `allow update` (~2412–2424) requires `isAdminOrManager()` +
  `orderTransitionOk()` + status/paymentStatus allow-lists +
  `hasAudit(operationId, 'orders', doc, changedUpdate())`.
- The backfill changes no status (`orderTransitionOk`: `from == to` → true)
  and no `paymentStatus`.
- Changed keys = `{items, backfill, approximate, operationId, updatedAt}`.
  None is a sensitive field: `sensitiveValuesOk` (~459–489) checks only
  `price` / `stock` / `reserved` / `status` / `paymentStatus` / `inStock` /
  `percent` / `basePrice` / `deliveryFee` / `saleSavings` / `amountDue`,
  so the audit check is satisfiable.
- `buildAuditEntry` covers all written fields + `operationId` + `updatedAt`
  in `docIds`; the audit create rule (~2686–2708) requires actor == uid,
  `operationId` == doc id, timestamp == request.time, `docIds` map size > 0,
  `newValuesByDoc` map — all satisfiable by the audited write.
- `orderShapeOk` size windows (22–27 / 25–31, ~835) apply to CREATE only
  («the update rule never checks size anyway», line 817).
- Per-line shape checks were CUT by CUT-8, so stamping `unitCost` /
  `backfilled:true` on lines is unchecked on update.
- The word `backfill` appears nowhere in the rules — neutral: no explicit
  allow, no explicit deny.

## Role: BLOCKED — the gate stays closed

The fetched live rules contain **no `'owner'` handling at all** (zero
matches for `isOwner` / `'owner'`). `isAdmin()` = admins-doc role ==
`'admin'`; `isAdminOrManager()` = role in `['admin','manager']`.

But the PC owner session carries role `'owner'` (admins doc →
`checkMyAdminDoc` → `setMyPermissions` → `isOwner()` = role === `'owner'`;
Mohamed's account became owner (D5) in the 1.1.7 phase-0 work). **Under
main's rules as fetched, the backfill write as the owner would be DENIED
by `isAdminOrManager()`** — and so would every other admin write from
that session.

This contradicts the standing note that «قواعد Firestore 1.1.6 اتنشرت
(isAdmin يقبل owner وadmin، وفيه isOwner)» — that claim is NOT reflected
in main's rules as fetched. Possibilities (unresolved):

1. The rules actually deployed to Firebase differ from main (deployed from
   elsewhere, never committed).
2. The admins-doc role is actually `'admin'` — but then PC `isOwner()`
   would be false and owner-only UI (including the backfill card) would
   not render.

**Cannot verify what is actually deployed from this VM** (no Firebase
console/CLI credentials here; the Firestore emulator does not work in
this VM).

## What must happen before the gate opens

- Confirm the deployed rules — Firebase console, or
  `firebase firestore:rules:get` — and check whether the deployed set
  accepts the `'owner'` role; **or**
- Run the emulator test with the main rules file.
- Until then: **do not run the backfill** (Gate 9a stays closed: explicit
  approval after dry-run + working backup, plus this rules confirmation).
- Do NOT change live rules from here.
