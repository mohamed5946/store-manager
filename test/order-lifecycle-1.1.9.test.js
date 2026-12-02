// Store Manager 1.1.9 — order lifecycle (items 2 + 3 + 4).
// Factory tests (fake Firestore, same harness as
// test/firebase-store.test.js) + pure-module tests (js/return-request.js,
// js/order-delete.js in a stub-DOM vm world) + sync tests
// (outbox kinds, push routing, stale-entry cleanup, optimistic-flag
// re-application). Draft: group-order-lifecycle-draft.md §10.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const StoreFB = require(path.join(ROOT, 'firebase-store.js'));

const CONFIG = {
  apiKey: 'test-key', authDomain: 'store-3384c.firebaseapp.com',
  projectId: 'store-3384c', storageBucket: 'store-3384c.firebasestorage.app',
  messagingSenderId: '1', appId: '1:1:web:test'
};

// ---- Fake Firebase (copied from test/firebase-store.test.js) ----
function createFakeFirebase() {
  const store = {};
  const callableCalls = [];
  const callableHandlers = {};
  let autoId = 0;

  function docRef(coll, id) {
    if (id === undefined || id === null) id = 'auto_' + (++autoId);
    return {
      id,
      path: coll + '/' + id,
      get: async () => {
        if (fake._failGets) throw new Error('offline');
        const data = store[coll + '/' + id];
        return { exists: data !== undefined, id, data: () => (data ? { ...data } : undefined) };
      },
      set: async (data, opts) => {
        const key = coll + '/' + id;
        const next = (opts && opts.merge) ? { ...(store[key] || {}) } : {};
        Object.keys(data || {}).forEach((k) => {
          if (data[k] && data[k].__delete) delete next[k];
          else next[k] = data[k];
        });
        store[key] = next;
      },
      update: async (data) => {
        const key = coll + '/' + id;
        const next = { ...(store[key] || {}) };
        Object.keys(data || {}).forEach((k) => {
          if (data[k] && data[k].__delete) delete next[k];
          else next[k] = data[k];
        });
        store[key] = next;
      },
      delete: async () => { delete store[coll + '/' + id]; },
      onSnapshot: (cb) => {
        const data = store[coll + '/' + id];
        cb({ exists: data !== undefined, id, data: () => (data ? { ...data } : undefined) });
        return () => {};
      },
      collection: (sub) => collectionRef(coll + '/' + id + '/' + sub)
    };
  }
  function comparable(v) {
    if (v == null) return v;
    if (typeof v === 'object' && typeof v.seconds === 'number') return v.seconds * 1000;
    if (v instanceof Date) return v.getTime();
    if (v && v.__serverTimestamp) return Date.now();
    return v;
  }
  function collectionRef(coll) {
    const filters = [];
    const q = {
      doc: (id) => docRef(coll, id),
      orderBy: () => q,
      limit: () => q,
      where: (field, op, value) => { filters.push({ field, op, value }); return q; },
      get: async () => {
        const docs = Object.keys(store)
          .filter((k) => k.startsWith(coll + '/') && !k.slice(coll.length + 1).includes('/'))
          .map((k) => ({ id: k.slice(coll.length + 1), data: () => ({ ...store[k] }) }))
          .filter((d) => filters.every((f) => {
            const v = comparable(d.data()[f.field]);
            const want = comparable(f.value);
            if (f.op === '==') return v === want;
            if (f.op === '<') return v < want;
            if (f.op === '<=') return v <= want;
            if (f.op === '>') return v > want;
            if (f.op === '>=') return v >= want;
            if (f.op === 'in') return Array.isArray(want) && want.indexOf(v) !== -1;
            return true;
          }));
        return { forEach: (fn) => docs.forEach(fn), docs, empty: docs.length === 0 };
      },
      onSnapshot: (cb) => {
        const docs = Object.keys(store)
          .filter((k) => k.startsWith(coll + '/') && !k.slice(coll.length + 1).includes('/'))
          .map((k) => ({ id: k.slice(coll.length + 1), data: () => ({ ...store[k] }) }));
        cb({ forEach: (fn) => docs.forEach(fn), docs, empty: docs.length === 0 });
        return () => {};
      }
    };
    return q;
  }
  const db = {
    collection: (name) => collectionRef(name),
    batch: () => {
      const ops = [];
      return {
        set: (ref, data, opts) => { ops.push({ ref, data, merge: !!(opts && opts.merge) }); },
        delete: (ref) => { ops.push({ ref, del: true }); },
        commit: async () => {
          for (const op of ops) {
            if (op.del) { delete store[op.ref.path]; continue; }
            const next = op.merge ? { ...(store[op.ref.path] || {}) } : {};
            Object.keys(op.data || {}).forEach((k) => {
              if (op.data[k] && op.data[k].__delete) delete next[k];
              else next[k] = op.data[k];
            });
            store[op.ref.path] = next;
          }
        }
      };
    },
    runTransaction: async (fn) => {
      const tx = {
        get: (ref) => ref.get(),
        set: (ref, data, opts) => ref.set(data, opts),
        update: (ref, data) => ref.update(data),
        delete: (ref) => ref.delete()
      };
      const res = await fn(tx);
      if (fake._txEndHook) fake._txEndHook();
      return res;
    }
  };
  const authState = { user: null, cbs: [] };
  const auth = {
    get currentUser() { return authState.user; },
    signInWithEmailAndPassword: async (email, password) => {
      if (password === 'wrong') {
        const e = new Error('bad password');
        e.code = 'auth/wrong-password';
        throw e;
      }
      authState.user = { uid: 'uid-admin', email };
      authState.cbs.forEach((cb) => cb(authState.user));
      return { user: authState.user };
    },
    signOut: async () => {
      authState.user = null;
      authState.cbs.forEach((cb) => cb(null));
    },
    setPersistence: async (mode) => {
      authState.persistence = mode;
    },
    onAuthStateChanged: (cb) => {
      authState.cbs.push(cb);
      cb(authState.user);
      return () => {};
    }
  };
  const apps = [];
  const fake = {
    apps,
    initializeApp: (cfg) => {
      const app = { options: cfg };
      apps.push(app);
      return app;
    },
    auth: () => auth,
    firestore: Object.assign(() => db, {
      FieldValue: {
        serverTimestamp: () => ({ __serverTimestamp: true }),
        delete: () => ({ __delete: true })
      }
    }),
    functions: () => ({
      httpsCallable: (name) => async (data) => {
        callableCalls.push({ name, data });
        if (callableHandlers[name]) return callableHandlers[name](data);
        return { data: { ok: true } };
      }
    }),
    _store: store,
    _callableCalls: callableCalls,
    _callableHandlers: callableHandlers,
    _setRole: (uid, role) => { store['admins/' + uid] = { role }; }
  };
  fake.auth.Auth = { Persistence: { LOCAL: 'local', SESSION: 'session' } };
  fake._authState = authState;
  return fake;
}

async function signedInFbAs(role) {
  const fake = createFakeFirebase();
  fake._setRole('uid-admin', role);
  const fb = StoreFB.create(fake, CONFIG);
  await fb.init();
  await fb.signIn('admin@store.test', 'correct');
  return { fake, fb };
}
async function signedInFb() { return signedInFbAs('admin'); }
async function signedInOwnerFb() { return signedInFbAs('owner'); }

const DAY = 24 * 60 * 60 * 1000;
function daysAgoIso(days) { return new Date(Date.now() - days * DAY).toISOString(); }
function seedInv(fake, stock, reserved) {
  fake._store['products/p1'] = { name: 'منتج 1', price: 100, inStock: (stock - reserved) > 0 };
  fake._store['inventory/p1'] = { stock, reserved };
  fake._store['products/p2'] = { name: 'منتج 2', price: 50, inStock: true };
  fake._store['inventory/p2'] = { stock: 20, reserved: 0 };
}
// A stored OLD order: the same product on two lines (2+3). Current
// creation dedupes, so only a stored document can look like this.
function seedOldDupOrder(fake, id, over) {
  const o = Object.assign({
    status: 'new', paymentStatus: 'cod_pending', total: 500,
    customer: { name: 'أحمد', phone: '01557887719' },
    items: [
      { productId: 'p1', name: 'منتج 1', price: 100, qty: 2 },
      { productId: 'p1', name: 'منتج 1', price: 100, qty: 3 },
    ],
    createdAt: new Date().toISOString(),
  }, over || {});
  fake._store['orders/' + id] = o;
  return id;
}
function seedDeliveredOrder(fake, id, over) {
  const o = Object.assign({
    status: 'delivered', paymentStatus: 'cod_pending', total: 200,
    deliveredAt: daysAgoIso(5),
    customer: { name: 'أحمد', phone: '01557887719' },
    items: [{ productId: 'p1', name: 'منتج 1', price: 100, qty: 2 }],
    createdAt: new Date().toISOString(),
  }, over || {});
  fake._store['orders/' + id] = o;
  return id;
}
// The server resolves the request flag's `at` to a real timestamp;
// the test pins it (requested `minutesAgo` minutes ago) so the
// approval lateness is deterministic.
function pinFlagAt(fake, id, minutesAgo) {
  fake._store['orders/' + id].returnRequested.at = new Date(Date.now() - minutesAgo * 60 * 1000);
}
function movements(fake, type) {
  return Object.values(fake._store).filter((v) => v && v.type === type);
}

// ---- §2.1 constants table: what each status still holds, and what delete releases ----
test('constants table: delete releases exactly what the order still holds, per status', async () => {
  // Live (new..in_transit): the reservation is released.
  for (const status of ['new', 'accepted', 'preparing', 'ready', 'in_transit']) {
    const { fake, fb } = await signedInOwnerFb();
    seedInv(fake, 10, 5);
    fake._store['orders/o1'] = {
      status, paymentStatus: 'cod_pending', total: 300,
      items: [{ productId: 'p1', qty: 2 }, { productId: 'p2', qty: 3 }],
    };
    const res = await fb.deleteStoreOrder('o1');
    assert.equal(res.releasedStock, true, status + ': the reservation is released');
    assert.equal(fake._store['inventory/p1'].reserved, 3, status + ': p1 reserved 5 - 2');
    assert.equal(fake._store['inventory/p2'].reserved, 0, status + ': p2 had no reservation to release beyond its 0');
    assert.equal(fake._store['orders/o1'], undefined);
  }
  // Settled (cancelled / expired / returned): nothing is held, nothing moves.
  for (const status of ['cancelled', 'expired', 'returned']) {
    const { fake, fb } = await signedInOwnerFb();
    seedInv(fake, 10, 5);
    fake._store['orders/o1'] = {
      status, paymentStatus: 'cod_pending', total: 300,
      items: [{ productId: 'p1', qty: 2 }],
    };
    const res = await fb.deleteStoreOrder('o1');
    assert.equal(res.releasedStock, false, status + ': nothing held any more');
    assert.equal(fake._store['inventory/p1'].reserved, 5, status + ': reservation untouched');
    assert.equal(movements(fake, 'order_delete_release').length, 0, status + ': no release movement');
  }
  // Delivered / paid: deletable now (1.1.12 group 6) — the warning lives
  // in the UI, the factory deletes with no stock move and records the
  // factory-derived warning reason in the audit.
  for (const [over, reason, released] of [[{ status: 'delivered' }, 'delivered_unpaid', false], [{ paymentStatus: 'cod_paid' }, 'paid', true]]) {
    const { fake, fb } = await signedInOwnerFb();
    seedInv(fake, 10, 5);
    fake._store['orders/o1'] = Object.assign({
      status: 'new', paymentStatus: 'cod_pending', total: 300,
      items: [{ productId: 'p1', qty: 2 }],
    }, over);
    const res = await fb.deleteStoreOrder('o1');
    assert.deepEqual(res, { deleted: true, releasedStock: released, fromStatus: over.status || 'new', wasReturned: false });
    assert.equal(fake._store['orders/o1'], undefined, 'the order is gone');
    // The release list is new..in_transit, payment-independent (§3.3):
    // a new + cod_paid order releases its 2 reserved units.
    assert.equal(fake._store['inventory/p1'].reserved, released ? 3 : 5, 'stock moves only for a releasable status');
    assert.equal(movements(fake, 'order_delete_release').length, released ? 1 : 0, 'release movement only for a releasable status');
    const audit = fake._store['audit/del_orders_o1'];
    assert.ok(audit, 'the audit still lands');
    assert.equal(audit.deleteWarning, reason, 'the factory derives the warning reason from the fresh doc');
  }
});

// ---- Item 3 (b): the duplicated line — delete releases the SUM ----
test('aggregation: deleting a stored order with the same product twice (2+3) releases 5, one movement', async () => {
  const { fake, fb } = await signedInOwnerFb();
  seedInv(fake, 10, 5);
  seedOldDupOrder(fake, 'o-dup');
  const res = await fb.deleteStoreOrder('o-dup');
  assert.equal(res.releasedStock, true);
  assert.equal(fake._store['inventory/p1'].reserved, 0, 'reserved 5 - (2+3)');
  const mvs = movements(fake, 'order_delete_release');
  assert.equal(mvs.length, 1, 'one movement per product, not per line');
  assert.equal(mvs[0].qty, 5, 'the movement carries the SUM');
});

test('aggregation: cancelling a stored order with the same product twice releases the SUM', async () => {
  const { fake, fb } = await signedInFb();
  seedInv(fake, 10, 5);
  seedOldDupOrder(fake, 'o-dup');
  assert.equal(await fb.updateOrderStatus({ id: 'o-dup', status: 'new' }, 'cancelled'), true);
  assert.equal(fake._store['inventory/p1'].reserved, 0, 'reserved 5 - (2+3)');
  const mvs = movements(fake, 'order_cancel');
  assert.equal(mvs.length, 1, 'one movement per product');
  assert.equal(mvs[0].qty, 5);
});

test('aggregation: approving a return of a stored order with the same product twice returns the SUM', async () => {
  const { fake, fb } = await signedInFb();
  seedInv(fake, 8, 0);
  seedOldDupOrder(fake, 'o-dup', { status: 'delivered', deliveredAt: daysAgoIso(5) });
  assert.deepEqual(await fb.requestStoreReturn({ id: 'o-dup', status: 'delivered', deliveredAt: daysAgoIso(5) }), { ok: true });
  pinFlagAt(fake, 'o-dup', 1);
  assert.deepEqual(await fb.approveStoreReturn({ id: 'o-dup' }), { ok: true, late: false });
  assert.equal(fake._store['inventory/p1'].stock, 13, 'stock 8 + (2+3)');
  const mvs = movements(fake, 'order_return');
  assert.equal(mvs.length, 1, 'one movement per product');
  assert.equal(mvs[0].qty, 5, 'the movement carries the SUM');
});

// ---- Item 3 (D10): manual new -> expired releases the reservation like the sweep ----
test('manual expire: new -> expired releases the reservation, stamps cancelReason + cancelledAt', async () => {
  const { fake, fb } = await signedInFb();
  seedInv(fake, 10, 5);
  fake._store['orders/o1'] = {
    status: 'new', paymentStatus: 'cod_pending', total: 200,
    items: [{ productId: 'p1', qty: 2 }],
    createdAt: new Date().toISOString(),
  };
  assert.equal(await fb.updateOrderStatus({ id: 'o1', status: 'new' }, 'expired'), true);
  assert.equal(fake._store['orders/o1'].status, 'expired');
  assert.equal(fake._store['orders/o1'].cancelReason, 'reservation_expired');
  assert.ok(fake._store['orders/o1'].cancelledAt, 'cancelledAt is stamped, like the sweep');
  assert.equal(fake._store['inventory/p1'].reserved, 3, 'reserved 5 - 2');
  const mvs = movements(fake, 'reservation_expire');
  assert.equal(mvs.length, 1);
  assert.equal(mvs[0].qty, 2, 'positive qty, same sign as the sweep');
  // The manual expire is no longer a leak: deleting the expired
  // order afterwards releases nothing more (no double release).
  const { fake: fake2, fb: fb2 } = await signedInOwnerFb();
  fake2._store['products/p1'] = { name: 'منتج 1', price: 100, inStock: true };
  fake2._store['inventory/p1'] = { stock: 10, reserved: 3 };
  fake2._store['orders/o1'] = {
    status: 'expired', paymentStatus: 'cod_pending', total: 200,
    cancelReason: 'reservation_expired', cancelledAt: new Date().toISOString(),
    items: [{ productId: 'p1', qty: 2 }],
  };
  await fb2.deleteStoreOrder('o1');
  assert.equal(fake2._store['inventory/p1'].reserved, 3, 'delete after expire releases nothing twice');
});

test('sweep: expired orders carry cancelledAt next to cancelReason (D10 — both paths write the same fields)', async () => {
  const { fake, fb } = await signedInFb();
  const nowSec = Math.floor(Date.now() / 1000);
  seedInv(fake, 5, 1);
  fake._store['orders/o-old'] = { status: 'new', total: 100, createdAt: { seconds: nowSec - 25 * 3600 }, items: [{ productId: 'p1', qty: 1 }] };
  const res = await fb.runLazySweep();
  assert.equal(res.swept, 1);
  assert.equal(fake._store['orders/o-old'].status, 'expired');
  assert.equal(fake._store['orders/o-old'].cancelReason, 'reservation_expired');
  assert.ok(fake._store['orders/o-old'].cancelledAt, 'cancelledAt is stamped by the sweep too');
  assert.equal(fake._store['inventory/p1'].reserved, 0);
});

// ---- Item 2: cancelling a returned order is a non-stock move ----
test('cancel from returned: no stock move even with a shared reserved counter, flag stamped, owner/admin only', async () => {
  // Other live orders hold 5 of p1; the returned order held 3.
  // Cancelling it must NOT touch the shared counter (B2).
  const { fake, fb } = await signedInFb(); // admin
  seedInv(fake, 10, 5);
  const returnedAt = daysAgoIso(2);
  fake._store['orders/o1'] = {
    status: 'returned', paymentStatus: 'cod_paid', total: 300,
    returnedAt, deliveredAt: daysAgoIso(5),
    items: [{ productId: 'p1', qty: 3 }],
  };
  assert.equal(await fb.updateOrderStatus({ id: 'o1', status: 'returned' }, 'cancelled'), true);
  assert.equal(fake._store['orders/o1'].status, 'cancelled');
  assert.equal(fake._store['orders/o1'].cancelledFromReturned, true, 'the explicit flag is stamped');
  assert.ok(fake._store['orders/o1'].cancelledAt, 'cancelledAt follows the convention');
  assert.equal(fake._store['orders/o1'].returnedAt, returnedAt, 'returnedAt stays — the return history is kept');
  assert.equal(fake._store['inventory/p1'].reserved, 5, 'the shared counter is untouched');
  assert.equal(fake._store['inventory/p1'].stock, 10, 'stock is untouched');
  assert.equal(movements(fake, 'order_cancel').length, 0, 'no fake order_cancel movement');
  // A manager may not cancel a returned order (B3) — it opens
  // delete for a cod_paid order (Q1).
  const { fake: fake2, fb: fb2 } = await signedInFbAs('sales-manager');
  fake2._store['orders/o1'] = {
    status: 'returned', paymentStatus: 'cod_paid', total: 300,
    items: [{ productId: 'p1', qty: 3 }],
  };
  await assert.rejects(
    fb2.updateOrderStatus({ id: 'o1', status: 'returned' }, 'cancelled'),
    /للمالك\/الأدمن بس/);
  assert.equal(fake2._store['orders/o1'].status, 'returned', 'untouched');
});

// ---- Item 2 (Q1): orderDeleteWarningReason + factory delete for cancelled-from-returned ----
test('Q1: a cancelled-from-returned cod_paid order is deletable; a plain cancelled cod_paid order is too (with a warning)', async () => {
  // Factory side: the explicit flag opens the delete, and the
  // delete releases no stock (the goods came back at return time).
  const { fake, fb } = await signedInOwnerFb();
  seedInv(fake, 10, 5);
  fake._store['orders/o1'] = {
    status: 'cancelled', paymentStatus: 'cod_paid', total: 300,
    cancelledFromReturned: true, returnedAt: daysAgoIso(2),
    items: [{ productId: 'p1', qty: 3 }],
  };
  const res = await fb.deleteStoreOrder('o1');
  assert.deepEqual(res, { deleted: true, releasedStock: false, fromStatus: 'cancelled', wasReturned: true });
  assert.equal(fake._store['inventory/p1'].reserved, 5, 'no second release');
  const audit = fake._store['audit/del_orders_o1'];
  assert.equal(audit.wasReturned, true, 'the audit records the returned origin from the flag');
  assert.equal(audit.deletedFromStatus, 'cancelled');
  assert.equal(audit.deleteWarning, 'cancelled_from_returned', 'the factory derives the warning reason');
  // Without the flag, a cancelled cod_paid order deletes too now
  // (1.1.12 group 6) — with reason 'paid', not 'cancelled_from_returned'.
  const { fake: fake2, fb: fb2 } = await signedInOwnerFb();
  seedInv(fake2, 10, 5);
  fake2._store['orders/o2'] = {
    status: 'cancelled', paymentStatus: 'cod_paid', total: 300,
    returnedAt: daysAgoIso(2), // returnedAt alone must NOT mark cancelled-from-returned (B4)
    items: [{ productId: 'p1', qty: 3 }],
  };
  const res2 = await fb2.deleteStoreOrder('o2');
  assert.deepEqual(res2, { deleted: true, releasedStock: false, fromStatus: 'cancelled', wasReturned: false });
  assert.equal(fake2._store['inventory/p1'].reserved, 5, 'no stock move');
  assert.equal(movements(fake2, 'order_delete_release').length, 0, 'no release movement');
  const audit2 = fake2._store['audit/del_orders_o2'];
  assert.equal(audit2.wasReturned, false);
  assert.equal(audit2.deleteWarning, 'paid');
  // A directly deleted returned + cod_pending order records wasReturned too.
  const { fake: fake3, fb: fb3 } = await signedInOwnerFb();
  seedInv(fake3, 10, 5);
  fake3._store['orders/o3'] = {
    status: 'returned', paymentStatus: 'cod_pending', total: 300,
    items: [{ productId: 'p1', qty: 3 }],
  };
  await fb3.deleteStoreOrder('o3');
  assert.equal(fake3._store['audit/del_orders_o3'].wasReturned, true);
  assert.equal(fake3._store['audit/del_orders_o3'].deleteWarning, 'returned');
});

// ---- Item 4: request / approve / reject / withdraw ----
test('return flow: request stamps the flag, reject clears it, approve after reject fails (race)', async () => {
  const { fake, fb } = await signedInFb();
  seedInv(fake, 8, 0);
  seedDeliveredOrder(fake, 'o1');
  // Request: flag on, status stays delivered, no stock moves.
  const req = await fb.requestStoreReturn(
    { id: 'o1', status: 'delivered', deliveredAt: daysAgoIso(5) },
    { reason: 'عيب مصنع' });
  assert.deepEqual(req, { ok: true });
  const flag = fake._store['orders/o1'].returnRequested;
  assert.equal(flag.by, 'uid-admin');
  assert.equal(flag.byName, 'admin@store.test');
  assert.ok(flag.at, 'at is a server timestamp sentinel');
  assert.ok(flag.atLocal, 'atLocal is the client time for display');
  assert.equal(flag.reason, 'عيب مصنع');
  assert.equal(flag.late, false);
  assert.equal(fake._store['orders/o1'].status, 'delivered');
  assert.equal(fake._store['inventory/p1'].stock, 8);
  // Second request while the flag is synced: idempotent no-write.
  const dup = await fb.requestStoreReturn(
    { id: 'o1', status: 'delivered', deliveredAt: daysAgoIso(5), returnRequested: flag });
  assert.deepEqual(dup, { ok: false, reason: 'already-pending' });
  assert.equal(Object.keys(fake._store).filter((k) => k.startsWith('audit/')).length, 1, 'no second audit for the duplicate');
  // An optimistic flag (at == null) is NOT a duplicate — it is this
  // very request still waiting for its push (B3).
  const opt = await fb.requestStoreReturn(
    { id: 'o2', status: 'delivered', deliveredAt: daysAgoIso(5), returnRequested: { by: 'uid-admin', at: null, atLocal: new Date().toISOString() } });
  assert.deepEqual(opt, { ok: true });
  // Reject with an optional reason clears the flag; the order
  // stays delivered and the badge goes back to the window.
  const stored = fake._store['orders/o1'];
  const rej = await fb.rejectStoreReturn({ id: 'o1', status: 'delivered', returnRequested: stored.returnRequested }, { reason: 'المنتج سليم' });
  assert.deepEqual(rej, { ok: true });
  assert.equal(fake._store['orders/o1'].returnRequested, undefined, 'the flag is deleted');
  assert.equal(fake._store['orders/o1'].status, 'delivered');
  assert.equal(fake._store['inventory/p1'].stock, 8, 'no stock move on reject');
  // Race: approve AFTER the reject must fail explicitly — the flag
  // is gone, so there is nothing to approve.
  await assert.rejects(fb.approveStoreReturn({ id: 'o1' }), /no-pending-request/);
  assert.equal(fake._store['orders/o1'].status, 'delivered', 'untouched by the failed approve');
});

test('return flow: reject after approve is an explicit no-op; reject with no flag is no-pending-request', async () => {
  const { fake, fb } = await signedInFb();
  seedInv(fake, 8, 0);
  seedDeliveredOrder(fake, 'o1');
  await fb.requestStoreReturn({ id: 'o1', status: 'delivered', deliveredAt: daysAgoIso(5) });
  pinFlagAt(fake, 'o1', 1);
  await fb.approveStoreReturn({ id: 'o1' });
  assert.equal(fake._store['orders/o1'].status, 'returned');
  const auditsBefore = Object.keys(fake._store).filter((k) => k.startsWith('audit/')).length;
  // Reject after approve: no write, no audit, explicit reason.
  const rej = await fb.rejectStoreReturn({ id: 'o1', status: 'returned' });
  assert.deepEqual(rej, { ok: false, reason: 'already-approved' });
  assert.equal(Object.keys(fake._store).filter((k) => k.startsWith('audit/')).length, auditsBefore, 'no audit for the no-op');
  assert.equal(fake._store['orders/o1'].status, 'returned');
  // Withdraw after approve: same explicit no-op.
  const wd = await fb.withdrawStoreReturn({ id: 'o1', status: 'returned' });
  assert.deepEqual(wd, { ok: false, reason: 'already-approved' });
  // Reject with no flag at all (delivered, never requested).
  seedDeliveredOrder(fake, 'o2');
  const rej2 = await fb.rejectStoreReturn({ id: 'o2', status: 'delivered' });
  assert.deepEqual(rej2, { ok: false, reason: 'no-pending-request' });
  const wd2 = await fb.withdrawStoreReturn({ id: 'o2', status: 'delivered' });
  assert.deepEqual(wd2, { ok: false, reason: 'no-pending-request' });
  // Approve with no flag: an explicit rejection, never a silent return.
  await assert.rejects(fb.approveStoreReturn({ id: 'o2' }), /no-pending-request/);
  assert.equal(fake._store['orders/o2'].status, 'delivered');
});

test('return flow: withdraw works for the requester, is refused for anyone else (non-admin)', async () => {
  const { fake, fb } = await signedInFbAs('sales-manager');
  seedInv(fake, 8, 0);
  seedDeliveredOrder(fake, 'o1');
  // The manager files the request; the flag carries his uid.
  await fb.requestStoreReturn({ id: 'o1', status: 'delivered', deliveredAt: daysAgoIso(5) });
  const flag = fake._store['orders/o1'].returnRequested;
  assert.equal(flag.by, 'uid-admin', 'the requester is the signed-in uid');
  const wd = await fb.withdrawStoreReturn({ id: 'o1', status: 'delivered', returnRequested: flag });
  assert.deepEqual(wd, { ok: true });
  assert.equal(fake._store['orders/o1'].returnRequested, undefined);
  // A flag owned by someone else: the same manager may not withdraw it.
  seedDeliveredOrder(fake, 'o2');
  await fb.requestStoreReturn({ id: 'o2', status: 'delivered', deliveredAt: daysAgoIso(5) }, { by: 'uid-other', byName: 'other@test' });
  const flag2 = fake._store['orders/o2'].returnRequested;
  assert.equal(flag2.by, 'uid-other');
  await assert.rejects(
    fb.withdrawStoreReturn({ id: 'o2', status: 'delivered', returnRequested: flag2 }),
    /للي طلبه أو للمالك\/الأدمن بس/);
  assert.ok(fake._store['orders/o2'].returnRequested, 'the flag survives the refused withdraw');
});

test('return flow: roles — a customer-replies member may not request, a manager may not approve', async () => {
  const { fake, fb } = await signedInFbAs('customer-replies');
  seedInv(fake, 8, 0);
  seedDeliveredOrder(fake, 'o1');
  await assert.rejects(
    fb.requestStoreReturn({ id: 'o1', status: 'delivered', deliveredAt: daysAgoIso(5) }),
    /بيقدر يغيّر حالة الطلب/);
  assert.equal(fake._store['orders/o1'].returnRequested, undefined);
  const { fake: fake2, fb: fb2 } = await signedInFbAs('sales-manager');
  seedInv(fake2, 8, 0);
  seedDeliveredOrder(fake2, 'o1');
  await fb2.requestStoreReturn({ id: 'o1', status: 'delivered', deliveredAt: daysAgoIso(5) });
  pinFlagAt(fake2, 'o1', 1);
  await assert.rejects(fb2.approveStoreReturn({ id: 'o1' }), /للمالك\/الأدمن بس/);
  assert.equal(fake2._store['orders/o1'].status, 'delivered');
  await assert.rejects(
    fb2.rejectStoreReturn({ id: 'o1', status: 'delivered', returnRequested: fake2._store['orders/o1'].returnRequested }),
    /للمالك\/الأدمن بس/);
  assert.ok(fake2._store['orders/o1'].returnRequested, 'the flag survives the refused reject');
});

test('return flow: request on a non-delivered order is refused', async () => {
  const { fake, fb } = await signedInFb();
  fake._store['orders/o1'] = { status: 'new', paymentStatus: 'cod_pending', total: 100, items: [] };
  await assert.rejects(
    fb.requestStoreReturn({ id: 'o1', status: 'new' }),
    /المسلَّمة بس/);
});

// ---- Item 4 (B1/N5): the guard order — returned -> returned is a no-op, not an error ----
test('updateOrderStatus guard: returned -> returned is a legal no-op (false), delivered -> returned rejects', async () => {
  const { fake, fb } = await signedInFb();
  assert.equal(await fb.updateOrderStatus({ id: 'o-x', status: 'returned' }, 'returned'), false);
  fake._store['orders/o1'] = { status: 'delivered', total: 100, items: [] };
  await assert.rejects(
    fb.updateOrderStatus({ id: 'o1', status: 'delivered' }, 'returned'),
    /استخدم مسار طلب الاسترجاع/);
});

// ---- Item 2 (J1): reopen of a cancelled-from-returned order is refused in the factory ----
test('reopen refusal: cancelled-from-returned cannot reopen in the factory', async () => {
  const { fake, fb } = await signedInFb();
  seedInv(fake, 10, 0);
  fake._store['orders/o1'] = {
    status: 'cancelled', paymentStatus: 'cod_pending', total: 300,
    cancelledFromReturned: true, cancelledAt: new Date().toISOString(),
    items: [{ productId: 'p1', qty: 2 }],
  };
  await assert.rejects(
    fb.updateOrderStatus({ id: 'o1', status: 'cancelled' }, 'new'),
    /مينفعش يتفتح تاني/);
  assert.equal(fake._store['orders/o1'].status, 'cancelled', 'untouched');
  assert.equal(fake._store['inventory/p1'].reserved, 0, 'no re-reservation');
  // A plain cancelled order still reopens.
  fake._store['orders/o2'] = {
    status: 'cancelled', paymentStatus: 'cod_pending', total: 300,
    items: [{ productId: 'p1', qty: 2 }],
  };
  assert.equal(await fb.updateOrderStatus({ id: 'o2', status: 'cancelled' }, 'new'), true);
  assert.equal(fake._store['orders/o2'].status, 'new');
  assert.equal(fake._store['inventory/p1'].reserved, 2, 're-reserved');
});

// ---- Pure modules: js/return-request.js + js/order-delete.js ----
function makePureWorld(team) {
  const ctx = { console, setTimeout, clearTimeout, Date };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.StoreFB = { state: { user: { uid: 'uid-1', email: 'owner@test' } } };
  // team === undefined -> default owner team; team === null -> no team
  // at all (canApproveReturn must fail closed on it).
  ctx.App = { team: team === undefined ? { isOwner: () => true, isAdmin: () => false, can: () => true } : team };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'returns.js'), 'utf8'), ctx, { filename: 'js/returns.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'return-request.js'), 'utf8'), ctx, { filename: 'js/return-request.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', 'order-delete.js'), 'utf8'), ctx, { filename: 'js/order-delete.js' });
  return ctx;
}

test('return-request.js passes node --check and index.html loads it after returns.js', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'js', 'return-request.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'js/return-request.js fails node --check:\n' + (result.stderr || result.stdout || ''));
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const ret = html.indexOf('<script src="js/returns.js"></script>');
  const req = html.indexOf('<script src="js/return-request.js"></script>');
  assert.ok(ret !== -1 && req !== -1, 'both script tags must exist');
  assert.ok(req > ret, 'return-request.js must load after returns.js (it uses parseReturnDate)');
  assert.ok(fs.existsSync(path.join(ROOT, 'js', 'return-request.js')), 'the tagged file must exist');
});

test('App.returnRequest exists with its named functions after load', () => {
  const ctx = makePureWorld();
  const r = vm.runInContext('App.returnRequest', ctx);
  assert.equal(typeof r, 'object', 'App.returnRequest must exist');
  for (const fn of ['returnRequestFlag', 'isReturnPending', 'returnPendingAgeDays', 'returnPendingBadgeHtml', 'canApproveReturn', 'canWithdrawReturn', 'canReopenOrder']) {
    assert.equal(typeof r[fn], 'function', 'App.returnRequest.' + fn + ' must be a function');
  }
});

const FLAG = { by: 'uid-1', byName: 'owner@test', at: new Date(Date.now() - 5 * DAY).toISOString(), atLocal: new Date(Date.now() - 5 * DAY).toISOString(), late: false };

test('return-request pure helpers: flag, pending, age, badge', () => {
  const ctx = makePureWorld();
  assert.equal(vm.runInContext('isReturnPending({status:"delivered"})', ctx), false);
  assert.equal(vm.runInContext(`isReturnPending({status:"delivered", returnRequested:${JSON.stringify(FLAG)}})`, ctx), true);
  assert.equal(vm.runInContext(`returnRequestFlag({returnRequested:${JSON.stringify(FLAG)}}).by`, ctx), 'uid-1');
  assert.equal(vm.runInContext('returnRequestFlag({})', ctx), null);
  assert.equal(vm.runInContext(`returnPendingAgeDays({returnRequested:${JSON.stringify(FLAG)}})`, ctx), 5);
  // Optimistic flag (at == null): the age falls back to atLocal.
  const opt = { by: 'uid-1', at: null, atLocal: new Date(Date.now() - 2 * DAY).toISOString() };
  assert.equal(vm.runInContext(`returnPendingAgeDays({returnRequested:${JSON.stringify(opt)}})`, ctx), 2);
  assert.equal(vm.runInContext('returnPendingAgeDays({})', ctx), null);
  const badge = vm.runInContext(`returnPendingBadgeHtml({returnRequested:${JSON.stringify(FLAG)}})`, ctx);
  assert.ok(badge.includes('بانتظار موافقة الاسترجاع'), 'the badge names the pending state, got: ' + badge);
  assert.ok(badge.includes('معلّق من 5 يوم'), 'older than 3 days, the badge names the age');
  const fresh = { by: 'uid-1', at: new Date(Date.now() - DAY).toISOString(), atLocal: new Date(Date.now() - DAY).toISOString() };
  const badge2 = vm.runInContext(`returnPendingBadgeHtml({returnRequested:${JSON.stringify(fresh)}})`, ctx);
  assert.ok(!badge2.includes('معلّق من'), 'fresh requests show no age suffix');
});

test('return-request pure helpers: approve / withdraw / reopen gates', () => {
  const ownerCtx = makePureWorld({ isOwner: () => true, isAdmin: () => false, can: () => true });
  const adminCtx = makePureWorld({ isOwner: () => false, isAdmin: () => true, can: () => true });
  const mgrCtx = makePureWorld({ isOwner: () => false, isAdmin: () => false, can: () => true });
  const noneCtx = makePureWorld(null);
  for (const [ctx, want, label] of [[ownerCtx, true, 'owner'], [adminCtx, true, 'admin'], [mgrCtx, false, 'manager'], [noneCtx, false, 'no team']]) {
    assert.equal(vm.runInContext('canApproveReturn()', ctx), want, label + ' approve gate');
  }
  // Withdraw: the requester (uid-1) or owner/admin; anyone else no.
  assert.equal(vm.runInContext(`canWithdrawReturn({returnRequested:${JSON.stringify(FLAG)}})`, ownerCtx), true, 'owner withdraws any request');
  assert.equal(vm.runInContext(`canWithdrawReturn({returnRequested:${JSON.stringify(FLAG)}})`, mgrCtx), true, 'the requester withdraws his own request');
  const otherFlag = Object.assign({}, FLAG, { by: 'uid-other' });
  assert.equal(vm.runInContext(`canWithdrawReturn({returnRequested:${JSON.stringify(otherFlag)}})`, mgrCtx), false, 'a manager may not withdraw someone else\'s request');
  assert.equal(vm.runInContext(`canWithdrawReturn({returnRequested:${JSON.stringify(otherFlag)}})`, adminCtx), true, 'an admin withdraws any request');
  assert.equal(vm.runInContext('canWithdrawReturn({})', ownerCtx), false, 'no flag, no withdraw');
  // Reopen: only the explicit flag blocks it.
  assert.equal(vm.runInContext('canReopenOrder({status:"cancelled"})', ownerCtx), true);
  assert.equal(vm.runInContext('canReopenOrder({status:"cancelled", cancelledFromReturned:true})', ownerCtx), false);
  assert.equal(vm.runInContext('canReopenOrder({status:"cancelled", returnedAt:"2026-11-20"})', ownerCtx), true, 'returnedAt alone never blocks reopen');
});

test('orderDeleteWarningReason per Q1: the explicit flag decides, never returnedAt', () => {
  const ctx = makePureWorld();
  const t = (o) => vm.runInContext(`orderDeleteWarningReason(${JSON.stringify(o)})`, ctx);
  assert.equal(t({ status: 'cancelled', paymentStatus: 'cod_paid', cancelledFromReturned: true }), 'cancelled_from_returned', 'cancelled-from-returned + cod_paid warns as such (Q1)');
  assert.equal(t({ status: 'cancelled', paymentStatus: 'cod_paid' }), 'paid', 'plain cancelled + cod_paid is paid, not cancelled-from-returned');
  assert.equal(t({ status: 'cancelled', paymentStatus: 'cod_paid', returnedAt: '2026-11-20' }), 'paid', 'returnedAt alone does NOT mark cancelled-from-returned (B4)');
  assert.equal(t({ status: 'delivered', paymentStatus: 'cod_pending' }), 'delivered_unpaid', 'delivered warns even unpaid');
  assert.equal(t({ status: 'returned', paymentStatus: 'cod_paid' }), 'returned', 'a live returned + cod_paid order warns as returned');
  assert.equal(t({ status: 'returned', paymentStatus: 'cod_pending' }), 'returned');
  assert.equal(t({ status: 'cancelled', paymentStatus: 'cod_pending' }), null);
  assert.equal(t({ status: 'new', paymentStatus: 'cod_pending' }), null);
});

// ---- The three selects + the customer undo button filter reopen through canReopenOrder ----
test('UI wiring: the three status selects and the customer undo button filter reopen through canReopenOrder', () => {
  const ordersSrc = fs.readFileSync(path.join(ROOT, 'js', 'orders.js'), 'utf8');
  const salesSrc = fs.readFileSync(path.join(ROOT, 'js', 'sales.js'), 'utf8');
  const custSrc = fs.readFileSync(path.join(ROOT, 'js', 'customers.js'), 'utf8');
  const filterRe = /nextRaw\.filter\(function\(n\)\{ return n!=='new'\|\|\(typeof canReopenOrder==='function'\?canReopenOrder\(o\):!o\.cancelledFromReturned\); \}\)/g;
  assert.equal((ordersSrc.match(filterRe) || []).length, 2, 'orders.js filters reopen in the row select AND the detail select');
  assert.equal((salesSrc.match(filterRe) || []).length, 1, 'sales.js filters reopen in the returns-page select');
  assert.ok(custSrc.includes('canReopenOrder'), 'customers.js gates the undo button with canReopenOrder');
  assert.ok(ordersSrc.includes("if(typeof canReopenOrder==='function' ? !canReopenOrder(o) : !!o.cancelledFromReturned) return;"), 'reopenStoreOrder itself refuses a cancelled-from-returned order');
  assert.ok(ordersSrc.includes('approveReturnRequestUI'), 'the approve button handler exists');
  assert.ok(ordersSrc.includes('rejectReturnRequestUI'), 'the reject button handler exists');
  assert.ok(ordersSrc.includes('withdrawReturnRequestUI'), 'the withdraw button handler exists');
  assert.ok(salesSrc.includes('بانتظار الموافقة'), 'rRets has the pending-approval section');
  assert.ok(salesSrc.includes('ملغي (كان مرتجع)'), 'rRets labels cancelled-from-returned by the explicit flag');
});

// ---- Sync: outbox kinds, push routing, cleanup, optimistic-flag re-application ----
const SYNC_MODULES = ['projection', 'sync', 'orders', 'products', 'money', 'sales', 'customers', 'team', 'settings', 'diagnostics', 'auth'];

function makeSyncWorld() {
  const store = {};
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const makeEl = () => ({
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, textContent: '', innerHTML: '', value: '', checked: false,
    setAttribute() {}, getAttribute() { return null; },
    appendChild() {}, querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {}, removeEventListener() {},
    getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0, bottom: 0, right: 0 }; },
    offsetWidth: 0, clientWidth: 0, clientHeight: 0,
    remove() {}, click() {}, focus() {}, closest() { return null; },
  });
  const document = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener() {}, removeEventListener() {},
    createElement: () => makeEl(),
    documentElement: { setAttribute() {}, getAttribute() { return null; } },
    head: { appendChild() {} },
    body: makeEl(),
  };
  const ctx = {
    console, setTimeout, clearTimeout, localStorage, document,
    window: null, navigator: {}, location: { href: '' },
    uid: () => 'test-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
  };
  ctx.window = ctx;
  ctx.window.addEventListener = () => {};
  ctx.window.StoreFB = undefined;
  ctx.window.Tour = undefined;
  ctx.window.api = undefined;
  vm.createContext(ctx);
  for (const m of SYNC_MODULES) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', m + '.js'), 'utf8'), ctx, { filename: 'js/' + m + '.js' });
  }
  return ctx;
}

function makeSyncFakeApi(ctx) {
  let stored = null;
  let storedText = null;
  const empty = () => vm.runInContext('App.sync.emptySnapshot()', ctx);
  return {
    _get: () => stored,
    _set: (s) => { storedText = JSON.stringify(s); stored = s ? JSON.parse(storedText) : null; },
    cacheRead: async () => (stored ? JSON.parse(JSON.stringify(stored)) : null),
    cacheWrite: async (s) => { storedText = JSON.stringify(s); stored = JSON.parse(storedText); return true; },
    outboxPush: async (entry) => {
      if (!stored) stored = empty();
      stored.outbox.push(JSON.parse(JSON.stringify(entry)));
      return stored.outbox.length;
    },
  };
}

function makeSyncFakeFb(opts) {
  const o = opts || {};
  const calls = [];
  const fb = {
    calls,
    state: { connected: true, user: { email: 'owner@test', uid: 'uid-owner' } },
    fetchOrdersPage: async () => ({ docs: JSON.parse(JSON.stringify(o.orders || [])), lastDoc: null }),
    fetchCollectionPage: async () => ({ docs: [], lastDoc: null }),
    fetchSettingsDoc: async () => ({}),
    updateOrderStatus: async (order, to, opts2) => { calls.push({ fn: 'updateOrderStatus', id: order.id, to, opts: opts2 }); return true; },
    updateOrderPaymentStatus: async (order, to) => { calls.push({ fn: 'updateOrderPaymentStatus', id: order.id, to }); return true; },
    requestStoreReturn: async (order, opts2) => { calls.push({ fn: 'requestStoreReturn', order: JSON.parse(JSON.stringify(order)), opts: opts2 }); return { ok: true }; },
    approveStoreReturn: async (order) => { calls.push({ fn: 'approveStoreReturn', order: JSON.parse(JSON.stringify(order)) }); return { ok: true }; },
    rejectStoreReturn: async (order, opts2) => { calls.push({ fn: 'rejectStoreReturn', order: JSON.parse(JSON.stringify(order)), opts: opts2 }); return { ok: true }; },
    withdrawStoreReturn: async (order) => { calls.push({ fn: 'withdrawStoreReturn', order: JSON.parse(JSON.stringify(order)) }); return { ok: true }; },
    runLazySweep: async () => ({ swept: 0 }),
    getUsageCounters: () => ({
      day: new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }),
      reads: { total: 0, byCollection: {} },
      writes: { total: 0, byCollection: {} },
    }),
  };
  return fb;
}

function syncOrderDoc(id, extra) {
  const d = new Date(Date.now() - 5 * DAY);
  return Object.assign({
    id, status: 'delivered', paymentStatus: 'cod_pending',
    total: 230, amountDue: 230,
    createdAt: d.toISOString(), updatedAt: d.toISOString(),
    deliveredAt: d.toISOString(),
    items: [{ productId: 'p1', name: 'لمبة', qty: 2, price: 100 }],
    customer: { name: 'عميل', phone: '01557887719' },
  }, extra || {});
}

test('outbox: the four return-request kinds enqueue and push to the right factory functions', async () => {
  const ctx = makeSyncWorld();
  const api = makeSyncFakeApi(ctx);
  const fb = makeSyncFakeFb({ orders: [] });
  ctx.window.api = api;
  ctx.window.StoreFB = fb;
  const sync = vm.runInContext('App.sync', ctx);
  await sync.loadCacheIntoState();
  for (const kind of ['return-request', 'return-approve', 'return-reject', 'return-withdraw']) {
    const r = await sync.enqueueOutbox({ kind, orderId: 'o1' });
    assert.equal(r.ok, true, kind + ' must be whitelisted in OUTBOX_KINDS');
  }
  // Seed the cache with the delivered order the push resolves.
  const snap = api._get();
  snap.collections.orders = [syncOrderDoc('o1')];
  api._set(snap);
  await sync.loadCacheIntoState();
  const res = await sync.runSync({ sleep: () => Promise.resolve() });
  assert.equal(res.ok, true, 'the sync runs clean, got: ' + JSON.stringify(res));
  const byFn = (fn) => fb.calls.filter((c) => c.fn === fn);
  assert.equal(byFn('requestStoreReturn').length, 1);
  assert.equal(byFn('requestStoreReturn')[0].order.id, 'o1', 'the request passes the FULL cached order');
  assert.equal(byFn('requestStoreReturn')[0].order.status, 'delivered');
  assert.equal(byFn('approveStoreReturn').length, 1);
  assert.deepEqual(byFn('approveStoreReturn')[0].order, { id: 'o1' }, 'approve passes only the id — it reads fresh in its transaction');
  assert.equal(byFn('rejectStoreReturn').length, 1);
  assert.equal(byFn('rejectStoreReturn')[0].order.id, 'o1');
  assert.equal(byFn('withdrawStoreReturn').length, 1);
  assert.equal(byFn('withdrawStoreReturn')[0].order.id, 'o1');
  assert.equal(byFn('updateOrderStatus').length, 0, 'no return ever rides kind order-status');
  assert.equal(api._get().outbox.length, 0, 'all four entries pushed and left the outbox');
});

test('outbox: a second return-request for the same order is dropped as a duplicate, never pushed', async () => {
  const ctx = makeSyncWorld();
  const api = makeSyncFakeApi(ctx);
  const fb = makeSyncFakeFb({ orders: [] });
  ctx.window.api = api;
  ctx.window.StoreFB = fb;
  const sync = vm.runInContext('App.sync', ctx);
  const snap = vm.runInContext('App.sync.emptySnapshot()', ctx);
  snap.collections.orders = [syncOrderDoc('o1')];
  api._set(snap);
  await sync.loadCacheIntoState();
  await sync.enqueueOutbox({ kind: 'return-request', orderId: 'o1', by: 'uid-1', byName: 'a@b', atLocal: new Date().toISOString() });
  await sync.enqueueOutbox({ kind: 'return-request', orderId: 'o1', by: 'uid-1', byName: 'a@b', atLocal: new Date().toISOString() });
  await sync.enqueueOutbox({ kind: 'return-request', orderId: 'o2', by: 'uid-1', byName: 'a@b', atLocal: new Date().toISOString() });
  const res = await sync.runSync({ sleep: () => Promise.resolve() });
  assert.equal(res.ok, false, 'the o2 push fails (no cached order), so the run is not ok — the duplicate is still dropped, not failed');
  // o1 pushed once, o2 pushed once (it resolves to a missing cached
  // order and fails — the duplicate for o1 never even reaches the push).
  const reqs = fb.calls.filter((c) => c.fn === 'requestStoreReturn');
  assert.equal(reqs.length, 1, 'only the first o1 request pushes, got: ' + JSON.stringify(reqs.map((r) => r.order.id)));
  assert.equal(reqs[0].order.id, 'o1');
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  assert.ok(log.some((e) => e.action === 'outbox-duplicate' && e.detail.includes('o1')), 'the dropped duplicate is in the activity log, got: ' + JSON.stringify(log.map((e) => e.action + ':' + e.detail)));
  const kept = api._get().outbox;
  assert.equal(kept.length, 1, 'the o2 entry failed (no cached order) and stays failed for manual retry');
  assert.equal(kept[0].orderId, 'o2');
  assert.equal(kept[0].state, 'failed');
});

test('loadCacheIntoState: stale direct-return entries are cleaned, pending and failed (Goldfish M1)', async () => {
  const ctx = makeSyncWorld();
  const api = makeSyncFakeApi(ctx);
  const fb = makeSyncFakeFb({ orders: [] });
  ctx.window.api = api;
  ctx.window.StoreFB = fb;
  const sync = vm.runInContext('App.sync', ctx);
  const snap = vm.runInContext('App.sync.emptySnapshot()', ctx);
  snap.collections.orders = [syncOrderDoc('o1')];
  snap.outbox = [
    { id: 'ob-1', kind: 'order-status', orderId: 'o1', from: 'delivered', to: 'returned', state: 'pending', attempts: 0, reason: '', createdAt: new Date().toISOString() },
    { id: 'ob-2', kind: 'order-status', orderId: 'o1', from: 'delivered', to: 'returned', state: 'failed', attempts: 3, reason: 'permission-denied', createdAt: new Date().toISOString() },
    { id: 'ob-3', kind: 'order-status', orderId: 'o1', from: 'new', to: 'ready', state: 'pending', attempts: 0, reason: '', createdAt: new Date().toISOString() },
  ];
  api._set(snap);
  await sync.loadCacheIntoState();
  const kept = api._get().outbox;
  assert.equal(kept.length, 1, 'both stale direct-return entries are gone, the unrelated one stays');
  assert.ok(!kept.some((e) => e.id === 'ob-1'), 'pending direct-return entries are cleaned');
  assert.ok(!kept.some((e) => e.id === 'ob-2'), 'failed direct-return entries are cleaned too — their retry can never succeed (updateOrderStatus rejects to=returned)');
  assert.ok(kept.some((e) => e.id === 'ob-3'), 'unrelated pending entries are untouched');
  const log = vm.runInContext('App.diagnostics.getLog()', ctx);
  assert.ok(log.some((e) => e.action === 'outbox-cleanup'), 'the cleanup is in the activity log');
  // Idempotent: a second load cleans nothing more.
  await sync.loadCacheIntoState();
  assert.equal(api._get().outbox.length, 1, 'second load: only the unrelated entry remains');
});

test('loadCacheIntoState: optimistic return-request flags are re-applied after every sync load (M6)', async () => {
  const ctx = makeSyncWorld();
  const api = makeSyncFakeApi(ctx);
  const fb = makeSyncFakeFb({ orders: [] });
  ctx.window.api = api;
  ctx.window.StoreFB = fb;
  const sync = vm.runInContext('App.sync', ctx);
  const snap = vm.runInContext('App.sync.emptySnapshot()', ctx);
  const atLocal = new Date(Date.now() - 2 * DAY).toISOString();
  snap.collections.orders = [
    syncOrderDoc('o1'),
    syncOrderDoc('o2', { status: 'returned', returnedAt: new Date().toISOString() }),
  ];
  snap.outbox = [
    { id: 'ob-1', kind: 'return-request', orderId: 'o1', by: 'uid-1', byName: 'a@b', atLocal, state: 'pending', attempts: 0, reason: 'عيب مصنع', createdAt: new Date().toISOString() },
    { id: 'ob-2', kind: 'return-request', orderId: 'o2', by: 'uid-1', byName: 'a@b', atLocal, state: 'failed', attempts: 3, reason: 'permission-denied', createdAt: new Date().toISOString() },
  ];
  api._set(snap);
  await sync.loadCacheIntoState();
  const o1 = vm.runInContext(`storeOrders.find(function(o){return o.id==='o1';})`, ctx);
  assert.ok(o1.returnRequested, 'the optimistic flag is re-applied from the outbox entry');
  assert.equal(o1.returnRequested.at, null, 'at stays null until the push resolves it');
  assert.equal(o1.returnRequested.by, 'uid-1');
  assert.equal(o1.returnRequested.byName, 'a@b');
  assert.equal(o1.returnRequested.atLocal, atLocal);
  assert.equal(o1.returnRequested.reason, 'عيب مصنع', 'the reason survives the re-apply (Goldfish M6)');
  const o2 = vm.runInContext(`storeOrders.find(function(o){return o.id==='o2';})`, ctx);
  assert.equal(o2.returnRequested, undefined, 'the state guard never shows a pending badge on a returned order');
});

// ---- Backfill tooling + rules proposal docs ----
test('backfill script: pure planner, dry-run first, live run refused without backup + confirm', () => {
  const result = spawnSync(process.execPath, ['--check', path.join(ROOT, 'scripts', 'backfill-expired-reservations.js')], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0, 'the backfill script fails node --check:\n' + (result.stderr || result.stdout || ''));
  const plan = require(path.join(ROOT, 'scripts', 'backfill-expired-reservations.js'));
  // Candidates: expired orders WITHOUT the reservation_expired stamp.
  const orders = [
    { id: 'o1', status: 'expired', items: [{ productId: 'p1', qty: 2 }] },
    { id: 'o2', status: 'expired', cancelReason: 'reservation_expired', items: [{ productId: 'p1', qty: 3 }] },
    { id: 'o3', status: 'new', items: [{ productId: 'p1', qty: 1 }] },
    { id: 'o4', status: 'expired', cancelReason: 'something-else', items: [{ productId: 'p1', qty: 4 }] },
  ];
  const inventory = { p1: { stock: 10, reserved: 3 } };
  const p = plan.planBackfill(orders, inventory);
  assert.deepEqual(p.candidates.map((c) => c.id), ['o1', 'o4'], 'only unstamped expired orders are candidates');
  assert.equal(p.liveReserved.p1, 1, 'live orders (new..in_transit) hold 1 of p1');
  assert.equal(p.storedReserved.p1, 3, 'stored reserved is 3');
  assert.equal(p.leaked.p1, 2, 'the leaked reservation is stored - live = 2');
  assert.equal(p.writes.length, 1, 'one write planned (p1 reserved 3 -> 1)');
  assert.equal(p.writes[0].to, 1);
  const report = plan.renderDryRun(p);
  assert.ok(report.includes('DRY-RUN'), 'the report says dry-run');
  assert.ok(report.includes('o1'), 'the report names the candidates');
  assert.ok(!report.includes('WRITES APPLIED'), 'a dry-run never claims writes');
  assert.throws(() => plan.runLive(p, {}), /backup/i, 'a live run without a backup path refuses');
  assert.throws(() => plan.runLive(p, { backupPath: '/tmp/b.json' }), /confirm/i, 'a live run without explicit confirm refuses');
});

test('backfill planner: string quantities are coerced to numbers (Goldfish N5)', () => {
  const plan = require(path.join(ROOT, 'scripts', 'backfill-expired-reservations.js'));
  const orders = [
    { id: 'o1', status: 'new', items: [{ productId: 'p1', qty: '2' }] },
    { id: 'o2', status: 'new', items: [{ productId: 'p1', qty: 3 }] },
  ];
  const p = plan.planBackfill(orders, { p1: { stock: 10, reserved: 5 } });
  assert.equal(p.liveReserved.p1, 5, 'live reserved is 2 + 3 as a number, not "02" + 3');
  assert.equal(p.writes.length, 0, 'no leak when stored matches live');
});
