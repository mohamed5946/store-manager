# Firestore rules proposal — returns approval flow (Store Manager PC 1.1.9)

**Status: proposal only — docs, not deployed.** The live rules still reject
`delivered → returned` (verified, draft §2.4): `orderTransitionOk()` has no
such transition and `'returned'` is not in the orders status allow-list, so
the 1.1.8 returns feature is broken live today. This document is the §7.4
proposal from `group-order-lifecycle-draft.md`, written to be applied on top
of the **live rules file** (`/home/store-work/firestore.rules` @ `c6daa2f` —
the version with city/specs + `owner`), not on the old 1.1.8 anchor.

**Publish is in scope for 1.1.9** (Mohamed's decision, 30 Nov 2026 01:04 —
"do everything recommended"): CI emulator green first, then
`firebase deploy --only firestore:rules` from Cloud Shell as
`ma46701564@gmail.com` (`ma4670156@gmail.com` gets 403), then verify the
live ruleset matches the file. **Order: rules first, then PC code**, in one
announced maintenance session (see §6).

The PC code in this patch already follows the approval flow regardless of
whether the rules are deployed yet — it never writes a direct return.

---

## 1. `orderTransitionOk()` — two new lines

In `firestore.rules:287-296`, add:

```js
|| (from == 'delivered' && to == 'returned')
|| (from == 'returned' && to == 'cancelled')
```

`returned → new` stays rejected — there is no line for it. The reopen of a
cancelled-from-returned order is refused by branch (d) below, not here.

## 2. Orders status allow-list — add `'returned'`

In the orders `allow update` (`firestore.rules:1233-1240`), add `'returned'`
to the status list:

```js
request.resource.data.status in ['new', 'accepted', 'preparing', 'ready', 'in_transit', 'delivered', 'cancelled', 'expired', 'returned']
```

Without it the return is rejected even when the transition is allowed —
the second gap in draft §2.4.

## 3. The composite `allow update` — branches by write type

The old draft stated the conditions as separate prose sentences; a literal
implementation of that would have broken the flow: a global atomicity
condition would have rejected approve/reject/withdraw themselves (all three
write to an order that already has a pending flag), the withdraw condition
had no null guard (accessing `.by` on an absent flag is a rules error), and
an `isAdmin()` branch with no `from != to` guard would have failed
`returnWindowOk()` on any later update to an already-returned order (e.g. a
`paymentStatus` change) and frozen returned orders. So the update rule is
one composite expression — branches by the kind of write. The existing outer
conditions stay as they are: the status list, the `paymentStatus` list, and
the audit (`hasAudit(...)`).

### New helpers — real functions in the file, not comments

```js
// orderRole() reads the writer's role from admins/{uid}; each branch
// calls its own helper. Repeated get() calls for the same document
// inside one request are deduped by the rules engine, so calling the
// helper more than once does not break the 10-read budget. The
// getAfter() of hasAudit is a separate read — no claim is made here
// that "the role is read once / one get".
function orderRole() {
  return request.auth != null
    ? get(/databases/$(database)/documents/admins/$(request.auth.uid)).data.role
    : null;
}
function isOrderStatusChanger() {
  return orderRole() in ['owner', 'admin', 'manager', 'sales-manager'];
}
```

`isOrderStatusChanger()` covers both spellings — legacy `'manager'` and
canonical `'sales-manager'`. It is **not** `isTeamMember()`: the old name
included `'customer-replies'`, and customer-replies is excluded from
writing the flag in v1 (it cannot return today at all — the rules reject
any order update from it, and `ROLE_DEFAULTS` gives it only
`orders.view` + `orders.notes`).

### The composite rule

```js
allow update: if
  orderTransitionOk()
  && (!('status' in request.resource.data)
      || request.resource.data.status in ['new','accepted','preparing','ready','in_transit','delivered','cancelled','expired','returned'])
  && (!('paymentStatus' in request.resource.data)
      || request.resource.data.paymentStatus in ['cod_pending','cod_paid','cod_refused','cod_failed'])
  && hasAudit(request.resource.data.get('operationId', null), 'orders', doc, changedUpdate())
  && (
    // (a) State change TO 'returned' (approval only) — from != to is
    // mandatory, a pending flag must exist BEFORE the write, and the
    // approval clears the flag in the same write. cancelledFromReturned
    // stays unchanged before/after (extra defence). returnOverride is
    // deliberately left unconstrained: it is stamped in the same
    // late-approval write (D5/B4).
    (request.resource.data.status == 'returned'
     && resource.data.status != 'returned'
     && isAdmin()
     && resource.data.get('returnRequested', null) != null
     && request.resource.data.get('returnRequested', null) == null
     && returnWindowOk(resource.data, request.resource.data)
     && request.resource.data.get('cancelledFromReturned', null)
          == resource.data.get('cancelledFromReturned', null))
    ||
    // (b) Writing the flag (return request) — the status does not
    // change, the flag was absent, and the current status must already
    // be 'delivered'. Without that last condition a direct write could
    // plant the flag on a new, cancelled, or returned order.
    // cancelledFromReturned and returnOverride stay unchanged
    // before/after: without that, a manager could stamp the flag
    // bound to stamping cancelledFromReturned.
    (request.resource.data.status == resource.data.status
     && resource.data.status == 'delivered'
     && resource.data.get('returnRequested', null) == null
     && request.resource.data.get('returnRequested', null) != null
     && isOrderStatusChanger()
     && request.resource.data.get('cancelledFromReturned', null)
          == resource.data.get('cancelledFromReturned', null)
     && request.resource.data.get('returnOverride', null)
          == resource.data.get('returnOverride', null))
    ||
    // (c) Clearing the flag (reject/withdraw) — the status does not
    // change, the flag was present (null guard), and the writer is the
    // requester or an admin. cancelledFromReturned and returnOverride
    // stay unchanged before/after: without that, the requester could
    // stamp the flag or the override bound to clearing the flag.
    // Access to `by` is via .get('by', null): a direct `.by` on a
    // flag missing that key is a rules error and would reject the
    // clear for everyone including admins, leaving the flag stuck
    // forever (there is no other clear path — branch (d) requires
    // no change).
    (request.resource.data.status == resource.data.status
     && resource.data.get('returnRequested', null) != null
     && request.resource.data.get('returnRequested', null) == null
     && (request.auth.uid == resource.data.get('returnRequested', null).get('by', null)
         || isAdmin())
     && request.resource.data.get('cancelledFromReturned', null)
          == resource.data.get('cancelledFromReturned', null)
     && request.resource.data.get('returnOverride', null)
          == resource.data.get('returnOverride', null))
    ||
    // (d) Any other update — restricted: it does not allow changing
    // the status TO 'returned', nor any change to the flag — both have
    // their own branches (a/b/c) — nor changing cancelledFromReturned
    // or returnOverride (security keys — they have their own branch
    // (e)) — nor reopening a cancelled-from-returned order — nor the
    // returned -> cancelled transition itself: without that last
    // condition a manager could cancel a returned order without
    // stamping the flag (the flag stays null == null) and pass the
    // whole branch (d) — branch (e) is the only path for that
    // transition.
    (isAdminOrManager()
     && !(request.resource.data.status == 'returned'
          && resource.data.status != 'returned')
     && !(resource.data.status == 'returned'
          && request.resource.data.status == 'cancelled')
     && !(resource.data.status == 'cancelled'
          && request.resource.data.status == 'new'
          && resource.data.get('cancelledFromReturned', false) == true)
     && request.resource.data.get('returnRequested', null)
          == resource.data.get('returnRequested', null)
     && request.resource.data.get('cancelledFromReturned', null)
          == resource.data.get('cancelledFromReturned', null)
     && request.resource.data.get('returnOverride', null)
          == resource.data.get('returnOverride', null))
    ||
    // (e) Cancelling a returned order (the only legitimate write of
    // the flag): returned -> cancelled with cancelledFromReturned:
    // true stamped — owner/admin only (isAdmin()), because cancelling
    // a returned order is the step that opens delete for a cod_paid
    // order (Q1), so its role is the same as approval (branch (a)),
    // not any manager (branch (d)). returnRequested stays as it was.
    (request.resource.data.status == 'cancelled'
     && resource.data.status == 'returned'
     && isAdmin()
     && request.resource.data.get('cancelledFromReturned', null) == true
     && request.resource.data.get('returnRequested', null)
          == resource.data.get('returnRequested', null)
     && request.resource.data.get('returnOverride', null)
          == resource.data.get('returnOverride', null))
  );
```

### The window guard — `returnWindowOk()`, full body

```js
function returnWindowOk(order, req) {
  // order = resource.data (before the write); req = request.resource.data (after the write)
  // Type guard: a legacy deliveredAt/at (string/number) would make
  // the subtraction a rules error and reject the write — so the first
  // branch requires Timestamp explicitly, and anything else counts as
  // unknown (late, overrideable).
  // NOTE: duration('14d') has zero prior use in the live file — it
  // must be verified in the emulator run (§5) that it compiles and
  // works before deploy.
  let flag = order.get('returnRequested', null);
  let at = flag != null ? flag.get('at', null) : null;
  let deliveredAt = order.get('deliveredAt', null);
  let inWindow = deliveredAt is timestamp && at is timestamp
    && at - deliveredAt <= duration('14d');
  let lateOverride = req.get('returnOverride', false) == true && isAdmin();
  return inWindow || lateOverride;
}
```

Wiring, all defined:

- `returnWindowOk()` is called in `allow update` **only when the write
  changes the status to `'returned'`** — not on every order write.
- Writing/clearing the flag itself (`from == to`) is exempt from the
  window check — a request 20 days late must still be fileable (if the
  check applied to flag writes, a late request could never be filed).
- The override chain: approving a late request **stamps
  `returnOverride: true` on the order** in the same approval transaction
  (factory `approveStoreReturn`, D5) — the rules read `returnOverride`
  from `request.resource.data` at the transition to `'returned'`. Without
  the stamp in the approval, a correct late approval would always be
  rejected by the rules. The rules read the flag from `resource.data`
  (before the write), not `request.resource.data` (after — the flag is
  cleared in the same write, so it would be null there).
- A missing `deliveredAt` (unknown) does **not** make the subtraction an
  error that rejects the write even with the override — the function
  returns `false` for the first branch and relies on the override branch.
  That matches 1.1.8 behaviour (`js/returns.js`: `returnWindow` returns
  `unknown`; missing `deliveredAt` is treated as late and allowed with
  an override).
- **New rule: `delivered → returned` requires a pending flag to already
  exist** (`resource.data.returnRequested != null`) — without it, the
  emulator test "approval without a pending flag fails" would have no
  matching rule. And with the direct-`return` branch removed from
  `updateOrderStatus` (§7.3a/B1), this rule enforces the path, not just
  the flag's existence — there is no direct path left to bypass approval.

### Known pre-existing inconsistency (out of scope, documented)

Branch (d) still uses `isAdminOrManager()`, which checks `'manager'`
literally, not `'sales-manager'` — so a sales manager stored as
`'sales-manager'` has their other updates rejected by the rules today.
Branch (b) covers both spellings so the new return path does not inherit
that bug. **Mandatory verification step before deploy:** open `admins` in
the Console and check the stored `role` value for the sales manager
(`'sales-manager'` vs `'manager'`) — and confirm no third role (e.g.
`'customer-replies'` on a sales manager by mistake) would be covered by
the helper.

## 4. The flag — shape and audit

- Writing the flag passes the orders `allow update` alone: `from == to`
  in `orderTransitionOk()`, the `status` (`delivered`) is in the list,
  and `sensitiveValuesOk` (`firestore.rules:234-252`) only restricts the
  named sensitive fields — the flag is not one of them. **The only
  remaining condition is a sound audit covering the written/cleared key**
  (`hasAudit`, `:216-232` — the approval's `docIds` cover `status` +
  `returnedAt` + `returnRequested` + `returnOverride` when stamped, plus
  `operationId` and `updatedAt`, which `buildAuditEntry` adds
  automatically). Keys of other documents (inventory/product/movement)
  are derived automatically from `writes` by `buildAuditEntry`
  (`firebase-store.js:1429`) — the implementer does not build a manual
  `docIds` map for them.
- The flag's legal shape is the same as in draft §7.1 —
  `{by, byName, at, atLocal, reason?, late}` — **but the rules do NOT
  check the flag's inner shape** (no rule inspects fields inside
  `returnRequested`). The shape is a client-side contract enforced in
  the factory (`requestStoreReturn`) and verified in the tests, not in
  the rules. Any claim that the rules "check the shape" is wrong.
- The atomicity guarantee is real and lives in the rules: the flag-write
  condition `resource.data.returnRequested == null` on branch (b) means
  two concurrent requests for the same order — only one passes, the
  other gets permission-denied (the factory translates that error to
  "there is already a pending request").

## 5. Emulator test list (before deploy)

Run in the CI emulator (`rules-emulator.yml` — must be green) against the
live rules file:

- `delivered → returned` in-window succeeds.
- `delivered → returned` after the window without override fails.
- `returned → cancelled` succeeds.
- `returned → new` always fails.
- A return request without owner/admin for approval fails.
- Approval without a pending flag fails (has a matching rule in §3 —
  the flag requirement).
- Writing the flag passes.
- Clearing the flag (reject/withdraw) passes.
- Writing the flag without an audit fails.
- **Two concurrent requests for the same order — the second fails
  (the atomicity condition).**
- **Withdrawing a request by a member who is neither the requester nor
  an admin fails.**
- **Writing a flag as `customer-replies` fails (branch (b) excludes it).**
- **A later update to an already-returned order (changing
  `paymentStatus` without changing the status) passes — but via branch
  (d), not branch (a): branch (a) is `false` when the status stays
  `returned`. For owner/admin/`manager` only; `sales-manager` spelled
  `'sales-manager'` is REJECTED — branch (d) excludes it and branches
  (a/b/c) are `false` — a known spelling bug, out of scope.**
- **Clearing a non-existent flag passes via branch (d) for
  owner/admin/`manager` (an ordinary no-effect update) — the failing
  case is clearing a non-existent flag as `sales-manager` (branch (d)
  excludes it, branch (c) requires an existing flag).**
- **Writing a flag on a non-`delivered` order (e.g. `new`, `cancelled`,
  or `returned`) fails (branch (b)).**
- **Reopening a cancelled-from-returned order (`cancelled → new` with
  the flag set) fails even for owner/admin (branch (d)).**
- **Writing `cancelledFromReturned: true` directly from a manager on an
  ordinary order fails (branch (d)).**
- **Cancelling a returned order from a manager (not owner/admin) fails
  (branch (e)).**
- **Cancelling a returned order from owner/admin WITH the flag stamped
  succeeds (branch (e)).**
- **Cancelling a returned order without stamping the flag fails for a
  manager (branch (d)) — and ALSO fails for owner/admin (branch (d):
  the transition itself is rejected outside branch (e)).**
- **Writing a flag bound to stamping `cancelledFromReturned` from a
  manager fails (branch (b)).**
- **Clearing a flag bound to stamping the flag/`returnOverride` from
  the requester fails (branch (c)).**
- **Verify in the emulator run itself that `duration('14d')` compiles
  and works (zero prior use in the live file).**

## 6. Publish — inside the 1.1.9 scope

1. Match the anchor against the live file.
2. **Verify the stored role string in the Console (mandatory step):**
   open `admins` and check the stored `role` for the sales manager
   (`'sales-manager'` vs `'manager'`) — and confirm no third role is
   stored that the helper would cover by mistake.
3. Emulator test (§5) — must be green.
4. Deploy from the CLI (Cloud Shell — `ma46701564@gmail.com`):
   `firebase deploy --only firestore:rules`.
5. Verify the live ruleset matches the file.
6. **Publish order: rules first, then PC code** (the reverse of 1.1.8's
   D9 — because the new PC code depends on the new rules on every return
   path; the reverse — new code on old rules — rejects every return).
   **The intermediate window:** after the rules deploy and before the PC
   code deploys, live 1.1.8 direct returns are rejected (branch (a)
   requires a pending flag) — a window that "worked" before only thanks
   to the branch-(d) bug. Mitigation: **one announced maintenance
   session** — rules deploy and PC deploy back-to-back in the same
   session (rules first, PC immediately after); any return attempt in
   between stays `failed` in the outbox and is handled by manual
   `retryOutbox` after both deploys complete.

### Rollback — staged, in this order (mandatory)

Removing the two transition lines alone is NOT a rollback — it leaves
branches (a/b/c/e) and the helpers alive. The real rollback restores the
`allow update`, the composite formula, and the status list to their
pre-change state. And the order is mandatory:

1. **Freeze the request path first** — stop writing new flags from the
   PC (or roll back the PC code first) **before** anything else: resolving
   old flags before the rollback is not enough, because live 1.1.9 PC can
   write a new flag after the rollback (the old rules pass flag writes
   for owner/admin/`manager` — `from == to` + audit) and that new flag
   could never be approved, staying pending forever.
2. Resolve every pending flag (approve/reject/withdraw).
3. Move any existing `returned` order to `cancelled` (from the PC UI
   while the new rules are still deployed — or from the Firebase Console
   by the owner's hand) so no returned order is left with no exit.
4. Revert the rules.

Removing the two lines without these steps leaves stuck orders and stuck
flags — rejected.
