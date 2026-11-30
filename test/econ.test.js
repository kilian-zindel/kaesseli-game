// node test/econ.test.js
'use strict';
const assert = require('assert');
const E = require('../econ.js');
let n = 0;
function t(name, fn) { try { fn(); n++; } catch (e) { console.error('FAIL', name); throw e; } }
function A(st, a) { const r = E.act(st, a); assert.ok(r.ok, JSON.stringify(a) + ' failed: ' + r.why); return r; }
function evening(st) { st = A(st, { t: 'close' }).state; return A(st, { t: 'tip' }).state; }
function nextDay(st) { return A(st, { t: 'nextDay' }).state; }
function skipDay(st) { return nextDay(evening(st)); }

t('start state', () => {
  const s = E.newRun(42);
  assert.strictEqual(s.cash, 20); assert.strictEqual(s.day, 1); assert.strictEqual(s.cows.length, 2);
  assert.deepStrictEqual(s.lv, { kessi: 1, keller: 1, weide: 1, huette: 1 });
  assert.strictEqual(s.rain.length, 2); assert.ok(!s.rain.includes(1));
  assert.deepStrictEqual(E.newRun(42), s, 'deterministic');
});
t('cans per cow: 1, 2 or 3, seeded per day and cow, about 25/50/25', () => {
  let s = E.newRun(1);
  const n1 = s.cans.length; assert.ok(n1 >= 2 && n1 <= 6);
  assert.strictEqual(E.newRun(1).cans.length, n1, 'deterministic');
  const r = A(evening(s), { t: 'nextDay' });
  const ce = r.events.filter(e => e.type === 'can');
  assert.strictEqual(r.state.cans.length, ce.length);
  for (const ci of [0, 1]) { const k = ce.filter(e => e.cow === ci).length; assert.ok(k >= 1 && k <= 3); }
  const hist = { 1: 0, 2: 0, 3: 0 };
  for (let seed = 1; seed <= 400; seed++) { const st = E.newRun(seed); for (const ci of [0, 1]) hist[st.cans.filter(c => c.cow === ci).length]++; }
  assert.ok(hist[1] > 140 && hist[1] < 260, JSON.stringify(hist)); assert.ok(hist[2] > 320 && hist[2] < 480, JSON.stringify(hist)); assert.ok(hist[3] > 140 && hist[3] < 260, JSON.stringify(hist));
});
function withCans(s, n) { s.cans = []; for (let i = 0; i < n; i++) s.cans.push({ uid: 'k' + i, cow: 0 }); return s; }
t('kettle cap', () => {
  let s = withCans(E.newRun(1), 4);
  s = A(s, { t: 'toKettle', can: 0 }).state; s = A(s, { t: 'toKettle', can: 0 }).state;
  const r = E.act(s, { t: 'toKettle', can: 0 }); assert.ok(!r.ok); assert.strictEqual(r.why, 'kettle full');
  s = A(s, { t: 'make', kind: 'mutschli' }).state; // making does not refund the cap
  assert.ok(!E.act(s, { t: 'toKettle', can: 0 }).ok);
  assert.strictEqual(E.kettleCap(s), 2);
});
t('the Kessi works overnight: Mutschli beside it next morning, Laib in its reserved slot', () => {
  let s = withCans(E.newRun(1), 4); s.lv.kessi = 2; s.rain = [20, 23];
  for (let i = 0; i < 3; i++) s = A(s, { t: 'toKettle', can: 0 }).state;
  assert.ok(!E.act(withCans(E.newRun(1), 1), { t: 'make', kind: 'laib' }).ok, 'laib needs 2');
  s = A(s, { t: 'make', kind: 'laib' }).state; s = A(s, { t: 'make', kind: 'mutschli' }).state;
  assert.strictEqual(s.cellar.length, 1); assert.ok(s.cellar[0].pending); assert.strictEqual(s.kettlePending, 0);
  assert.strictEqual(s.ready.length, 0); assert.strictEqual(s.shelf.length, 0, 'nothing ready today');
  assert.ok(!E.act(s, { t: 'shelveWheel', slot: 0 }).ok, 'a pending wheel cannot be shelved');
  assert.strictEqual(E.freeSlot(s), 1, 'the slot is reserved');
  const r = A(evening(s), { t: 'nextDay' }); s = r.state;
  assert.strictEqual(r.events.filter(e => e.type === 'ready').length, 1);
  assert.strictEqual(r.events.filter(e => e.type === 'cured').length, 1);
  assert.strictEqual(s.ready.length, 1); assert.ok(!s.cellar[0].pending); assert.strictEqual(s.cellar[0].age, 0);
  s = A(s, { t: 'sendMutschli', i: 0 }).state;
  assert.strictEqual(s.ready.length, 0); assert.strictEqual(s.shelf[0].good, 'mutschli');
});
t('laib needs a free cellar slot', () => {
  let s = withCans(E.newRun(3), 2);
  s.cellar = [0, 1, 2].map(i => ({ uid: 'x' + i, age: 0, slot: i, shelved: false }));
  s = A(s, { t: 'toKettle', can: 0 }).state; s = A(s, { t: 'toKettle', can: 0 }).state;
  const r = E.act(s, { t: 'make', kind: 'laib' }); assert.ok(!r.ok); assert.strictEqual(r.why, 'keller voll');
  assert.ok(E.act(s, { t: 'make', kind: 'mutschli' }).ok);
  assert.strictEqual(E.freeSlot(s), -1);
});
t('ladder selling, crossing off, unsold', () => {
  let s = withCans(E.newRun(5), 7); s.rain = [20, 23];
  for (let i = 0; i < 7; i++) s = A(s, { t: 'toHut', can: 0 }).state;
  const r = A(s, { t: 'close' });
  const sales = r.events.filter(e => e.type === 'sale');
  assert.deepStrictEqual(sales.map(e => e.price), [4, 3, 2, 1, 1]);
  assert.deepStrictEqual(sales.map(e => e.rung), [0, 1, 2, 3, 4]);
  assert.strictEqual(r.events.filter(e => e.type === 'unsold').length, 2);
  assert.strictEqual(r.events.filter(e => e.type === 'sour').length, 2);
  assert.strictEqual(r.state.box, 11); assert.strictEqual(r.state.cash, 20);
  const tp = A(r.state, { t: 'tip' }); assert.strictEqual(tp.state.cash, 31); assert.strictEqual(tp.events[0].amount, 11);
});
t('cans left on the alp spill', () => {
  let s = E.newRun(5); const n = s.cans.length;
  const r = A(s, { t: 'close' });
  assert.strictEqual(r.events.filter(e => e.type === 'spilled').length, n);
  assert.strictEqual(r.state.cans.length, 0);
});
t('mutschli keep 2 days from appearing, then the kitchen (shelf and Kessi alike)', () => {
  let s = E.newRun(5); s.day = 2; s.rain = [20, 23]; s.cans = [];
  s.ready = [{ uid: 'r1', made: 2 }];
  s.shelf = Array.from({ length: 5 }, (_, i) => ({ uid: 'm' + i, good: 'mutschli', made: 2 }));
  let r = A(s, { t: 'close' });
  assert.deepStrictEqual(r.events.filter(e => e.type === 'sale').map(e => e.price), [8, 6, 4, 2]);
  assert.strictEqual(r.events.filter(e => e.type === 'kitchen').length, 0, 'first day: they keep');
  assert.strictEqual(r.state.shelf.length, 1); assert.strictEqual(r.state.ready.length, 1);
  s = nextDay(A(r.state, { t: 'tip' }).state); s.cans = [];
  s.shelf.unshift(...Array.from({ length: 4 }, (_, i) => ({ uid: 'n' + i, good: 'mutschli', made: 3 })));
  r = A(s, { t: 'close' });
  const k = r.events.filter(e => e.type === 'kitchen');
  assert.strictEqual(k.length, 2, 'one from the shelf, one from beside the Kessi');
  assert.ok(k.some(e => e.from === 'kessi'));
  assert.strictEqual(r.state.ready.length, 0); assert.strictEqual(r.state.shelf.length, 0);
});
t('aging tiers and wheel sale', () => {
  assert.strictEqual(E.tierOf(0), 'jung'); assert.strictEqual(E.tierOf(1), 'jung');
  assert.strictEqual(E.tierOf(2), 'halbhart'); assert.strictEqual(E.tierOf(4), 'halbhart'); assert.strictEqual(E.tierOf(5), 'alt'); assert.strictEqual(E.tierOf(12), 'alt');
  let s = withCans(E.newRun(9), 2); s.rain = [20, 23];
  s = A(s, { t: 'toKettle', can: 0 }).state; s = A(s, { t: 'toKettle', can: 0 }).state; s = A(s, { t: 'make', kind: 'laib' }).state;
  let aged = [];
  for (let d = 0; d < 5; d++) { const r = A(evening(s), { t: 'nextDay' }); aged = aged.concat(r.events.filter(e => e.type === 'aged')); s = r.state; }
  assert.strictEqual(s.cellar[0].age, 4); assert.strictEqual(aged.length, 1); assert.strictEqual(aged[0].tier, 'halbhart');
  s = A(s, { t: 'shelveWheel', slot: 0 }).state;
  const r = A(s, { t: 'close' }); const sale = r.events.find(e => e.type === 'sale');
  assert.strictEqual(sale.good, 'halbhart'); assert.strictEqual(sale.price, 22); assert.strictEqual(r.state.cellar.length, 0);
});
t('unsold wheel goes back to the cellar; unshelve', () => {
  let s = E.newRun(9); s.rain = [20, 23];
  s.cellar = [0, 1, 2].map(i => ({ uid: 'w' + i, age: 0, slot: i, shelved: false }));
  s.lv.huette = 1;
  for (let i = 0; i < 3; i++) s = A(s, { t: 'shelveWheel', slot: i }).state;
  s.cellar.push({ uid: 'w9', age: 0, slot: 3, shelved: false }); s.lv.keller = 2;
  s = A(s, { t: 'shelveWheel', slot: 3 }).state;
  assert.ok(!E.act(s, { t: 'shelveWheel', slot: 0 }).ok, 'already shelved');
  let u = A(s, { t: 'unshelve', i: 0 }).state; assert.strictEqual(u.shelf.length, 3); assert.ok(!u.cellar[0].shelved);
  const r = A(s, { t: 'close' });
  assert.deepStrictEqual(r.events.filter(e => e.type === 'sale').map(e => e.price), [14, 10, 6]);
  const back = r.events.filter(e => e.type === 'back'); assert.strictEqual(back.length, 1);
  assert.strictEqual(r.state.cellar.length, 1); assert.ok(!r.state.cellar[0].shelved);
});
t('sunday and rain rungs, hut level rungs', () => {
  const s = E.newRun(11);
  const L1 = E.ladders(s, 3); assert.strictEqual(L1.milch.length, 5); assert.strictEqual(L1.alt.length, 3); assert.deepStrictEqual(L1.mutschli, [8, 6, 4, 2]);
  const Ls = E.ladders(s, 7); assert.strictEqual(E.kindOf(s, 7), 'sunday');
  assert.deepStrictEqual(Ls.milch, [4, 3, 2, 1, 1, 1, 1]); assert.deepStrictEqual(Ls.jung, [14, 10, 6, 2, 1]); assert.deepStrictEqual(Ls.alt, [34, 24, 14, 4, 1]);
  const Lr = E.ladders(s, s.rain[0]); assert.strictEqual(E.kindOf(s, s.rain[0]), 'rain');
  assert.deepStrictEqual(Lr.milch, [4, 3, 2]); assert.deepStrictEqual(Lr.jung, [14]); assert.deepStrictEqual(Lr.mutschli, [8, 6]);
  const h = JSON.parse(JSON.stringify(s)); h.lv.huette = 2; assert.deepStrictEqual(E.ladders(h, 3).mutschli, [8, 6, 4, 2, 1]);
  h.lv.huette = 3; assert.deepStrictEqual(E.ladders(h, 3).halbhart, [22, 16, 10, 4, 1]);
  // dawn tells tomorrow's kind
  let st = s; st.day = 6; st.phase = 'evening';
  const r = A(st, { t: 'nextDay' }); assert.strictEqual(r.events[0].kind, 'sunday');
});
t('upgrades and costs', () => {
  let s = E.newRun(2); s.phase = 'evening'; s.cash = 1000;
  assert.ok(!E.act(E.newRun(2), { t: 'buy', id: 'kessi' }).ok, 'only in the evening');
  s = A(s, { t: 'buy', id: 'kessi' }).state; assert.strictEqual(s.cash, 970); assert.strictEqual(E.kettleCap(s), 4);
  s = A(s, { t: 'buy', id: 'kessi' }).state; assert.strictEqual(s.cash, 890); assert.strictEqual(E.kettleCap(s), 7);
  assert.strictEqual(E.act(s, { t: 'buy', id: 'kessi' }).why, 'max');
  s = A(s, { t: 'buy', id: 'keller' }).state; assert.strictEqual(E.cellarCap(s), 6); assert.strictEqual(s.cash, 850);
  s = A(s, { t: 'buy', id: 'huette' }).state; assert.strictEqual(s.cash, 815);
  s = A(s, { t: 'buy', id: 'weide' }).state; assert.strictEqual(E.cowCap(s), 5); assert.strictEqual(s.cash, 765);
  const poor = E.newRun(2); poor.phase = 'evening'; poor.cash = 29;
  assert.strictEqual(E.act(poor, { t: 'buy', id: 'kessi' }).why, 'cash');
});
t('cow needs a meadow place; cost steps; arrives by helicopter', () => {
  let s = E.newRun(2); s.phase = 'evening'; s.cash = 1000; s.cans = [];
  let r = A(s, { t: 'buy', id: 'kuh' }); assert.strictEqual(r.events[0].cost, 45); s = r.state;
  assert.strictEqual(E.act(s, { t: 'buy', id: 'kuh' }).why, 'weide voll');
  s = A(s, { t: 'buy', id: 'weide' }).state;
  r = A(s, { t: 'buy', id: 'kuh' }); assert.strictEqual(r.events[0].cost, 60); s = r.state;
  r = A(s, { t: 'nextDay' });
  assert.strictEqual(r.events.filter(e => e.type === 'heli').length, 2);
  assert.strictEqual(r.state.cows.length, 4);
  for (const ci of [2, 3]) { const k = r.state.cans.filter(c => c.cow === ci).length; assert.ok(k >= 1 && k <= 3, 'new cows give milk the day they land'); }
  assert.ok(E.TUNE.cowNames.includes(r.state.cows[2].name));
});
t('end score: cash plus cellar at its tier', () => {
  let s = E.newRun(4);
  for (let d = 1; d < 24; d++) s = skipDay(s);
  assert.strictEqual(s.day, 24);
  s.cellar = [{ uid: 'a', age: 1, slot: 0 }, { uid: 'b', age: 5, slot: 1 }, { uid: 'c', age: 9, slot: 2 }];
  s = evening(s);
  const r = A(s, { t: 'nextDay' });
  assert.strictEqual(r.state.phase, 'end');
  const e = r.events[0]; assert.strictEqual(e.type, 'end');
  assert.strictEqual(e.cellar, 22 + 34 + 34); assert.strictEqual(e.score, s.cash + 90); // ages 2, 6, 10 after the last night
  assert.ok(!E.act(r.state, { t: 'nextDay' }).ok);
});
t('state is never mutated', () => {
  const s = E.newRun(8), j = JSON.stringify(s);
  E.act(s, { t: 'toKettle', can: 0 }); E.act(s, { t: 'close' });
  assert.strictEqual(JSON.stringify(s), j);
});

function toDay(s, d) { while (s.day < d) { s.cans = []; s = skipDay(s); } return s; }
t('orders: pinned on days 3/7/11/15/19, at most 2 open, pay 1.5x first rungs rounded to 5', () => {
  assert.strictEqual(E.orderPay(['mutschli', 'mutschli', 'mutschli']), 35);
  assert.strictEqual(E.orderPay(['milch', 'milch', 'jung']), 35);
  assert.strictEqual(E.orderPay(['halbhart', 'halbhart']), 65);
  assert.strictEqual(E.orderPay(['halbhart', 'mutschli', 'mutschli']), 55);
  assert.strictEqual(E.orderPay(['alt', 'alt']), 100);
  assert.strictEqual(E.orderPay(['alt', 'halbhart', 'mutschli', 'mutschli']), 110);
  let s = E.newRun(3);
  assert.deepStrictEqual(s.orderPlan.map(o => o.day), [3, 7, 11, 15, 19]);
  assert.ok(s.orderPlan.every(o => o.dueIn >= 4 && o.dueIn <= 6));
  assert.ok(['early', 'early', 'mid', 'mid', 'late'].every((k, i) => E.TUNE.orderPool[k].some(g => g.join() === s.orderPlan[i].goods.join())));
  assert.strictEqual(new Set(s.orderPlan.map(o => o.buyer)).size, 5);
  s = toDay(s, 2); assert.strictEqual(s.orders.length, 0);
  const r = A(evening(s), { t: 'nextDay' }); s = r.state;
  const oe = r.events.find(e => e.type === 'order'); assert.ok(oe); assert.strictEqual(s.orders[0].due, 3 + s.orderPlan[0].dueIn);
  // a third order waits while two are open
  s.orders.push({ id: 'x', buyer: 'X', items: [{ good: 'alt', uid: null }], pinned: 3, due: 30, pay: 50, status: 'open' });
  s = toDay(s, 7); assert.strictEqual(E.openOrders(s).length, 2); assert.strictEqual(s.orderQueue.length, 1);
});
t('orders: fill from shelf and cellar bench, paid at the tip as its own line', () => {
  let s = toDay(E.newRun(3), 3); s.orders = [{ id: 'q', buyer: 'Hotel am See', items: [{ good: 'mutschli', uid: null }, { good: 'halbhart', uid: null }], pinned: 3, due: 8, pay: 40, status: 'open' }];
  s.shelf = [{ uid: 'm1', good: 'milch' }, { uid: 'u1', good: 'mutschli', made: 3 }];
  s.cellar = [{ uid: 'w1', age: 0, slot: 0, shelved: false }, { uid: 'w2', age: 3, slot: 1, shelved: false }];
  assert.strictEqual(E.act(s, { t: 'fill', order: 'q', from: 'shelf', i: 0 }).why, 'not wanted');
  assert.strictEqual(E.act(s, { t: 'fill', order: 'q', from: 'cellar', slot: 0 }).why, 'not wanted', 'a jung wheel is not halb');
  assert.deepStrictEqual(E.findFill(s, 'q'), { order: 'q', from: 'shelf', ref: 1 });
  let r = A(s, { t: 'fill', order: 'q', from: 'shelf', i: 1 }); s = r.state;
  assert.strictEqual(r.events[0].type, 'ticked'); assert.strictEqual(s.shelf.length, 1);
  assert.deepStrictEqual(E.findFill(s, 'q'), { order: 'q', from: 'cellar', ref: 1 });
  r = A(s, { t: 'fill', order: 'q', from: 'cellar', slot: 1 }); s = r.state;
  assert.ok(r.events.some(e => e.type === 'filled')); assert.strictEqual(s.cellar.length, 1); assert.strictEqual(s.orders[0].status, 'filled');
  s = A(s, { t: 'close' }).state; const cash0 = s.cash, box = s.box;
  r = A(s, { t: 'tip' });
  const paid = r.events.find(e => e.type === 'orderPaid'); assert.strictEqual(paid.pay, 40);
  assert.strictEqual(r.state.cash, cash0 + box + 40); assert.strictEqual(r.state.orders.length, 0);
});
t('orders: a missed deadline strikes the note for a day, ticked goods go back, no penalty', () => {
  let s = toDay(E.newRun(3), 3); s.orders = [{ id: 'q', buyer: 'B', items: [{ good: 'mutschli', uid: null }, { good: 'jung', uid: null }, { good: 'alt', uid: null }], pinned: 3, due: 3, pay: 60, status: 'open' }];
  s.shelf = [{ uid: 'u1', good: 'mutschli', made: 3 }]; s.cellar = [{ uid: 'w1', age: 1, slot: 0, shelved: false }];
  s = A(s, { t: 'fill', order: 'q', from: 'shelf', i: 0 }).state; s = A(s, { t: 'fill', order: 'q', from: 'cellar', slot: 0 }).state;
  s = evening(s); const cash = s.cash;
  let r = A(s, { t: 'nextDay' }); s = r.state;
  const m = r.events.find(e => e.type === 'orderMissed'); assert.ok(m); assert.strictEqual(s.orders[0].status, 'missed');
  assert.deepStrictEqual(m.back.map(b => b.to).sort(), ['cellar', 'shelf']);
  assert.ok(s.cellar.some(w => w.uid === 'w1')); assert.ok(s.shelf.some(i => i.uid === 'u1'));
  assert.strictEqual(s.cash, cash, 'no penalty');
  s = evening(s); r = A(s, { t: 'nextDay' });
  assert.ok(r.events.some(e => e.type === 'orderGone')); assert.ok(!r.state.orders.some(o => o.id === 'q'));
});
t("Ätti's mark is on the end event", () => {
  let s = E.newRun(4); s = toDay(s, 24); s.cash = 401; s = evening(s);
  const e = A(s, { t: 'nextDay' }).events[0]; assert.strictEqual(e.target, 400); assert.strictEqual(e.beaten, true);
});
console.log('econ: ' + n + ' tests passed');
