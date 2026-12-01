// node test/econ.test.js   (econ.js v5: dawn, wagon, shop, regulars, Kessi 2, Bergkäse)
'use strict';
const assert = require('assert');
const E = require('../econ.js');
let n = 0;
function t(name, fn) { try { fn(); n++; } catch (e) { console.error('FAIL', name); throw e; } }
function A(st, a) { const r = E.act(st, a); assert.ok(r.ok, JSON.stringify(a) + ' failed: ' + r.why); return r; }
function go(st) { return st.phase === 'dawn' ? A(st, { t: 'go' }).state : st; }
function evening(st) { st = go(st); st = A(st, { t: 'close' }).state; return A(st, { t: 'tip' }).state; }
function nextDay(st) { return A(st, { t: 'nextDay' }).state; }
function skipDay(st) { return nextDay(evening(st)); }
function made(s) { s = go(s); s.rain = [20, 23]; return s; }
function withCans(s, n) { s = made(s); s.cans = []; for (let i = 0; i < n; i++) s.cans.push({ uid: 'k' + i, cow: 0, made: s.day }); return s; }
function toDay(s, d) { while (s.day < d) { if (s.phase === 'evening') { s = nextDay(s); continue; } s = go(s); s.cans = []; s = skipDay(s); } return s; }

t('start state: day 1 at dawn, cans waiting, deterministic', () => {
  const s = E.newRun(42);
  assert.strictEqual(s.phase, 'dawn'); assert.strictEqual(s.cash, 20); assert.strictEqual(s.day, 1); assert.strictEqual(s.cows.length, 2);
  assert.deepStrictEqual(s.lv, { kessi: 1, keller: 1, weide: 1, schild: 1, brett: 0, kuehl: 0, kessi2: 0 });
  assert.ok(s.cans.length >= 2 && s.cans.length <= 6);
  assert.strictEqual(E.shelfCap(s), 6); assert.strictEqual(s.target, 400);
  assert.strictEqual(E.newRun(42, { target: 617 }).target, 617);
  assert.deepStrictEqual(E.newRun(42), s, 'deterministic');
});
t('dawn: only fill and go', () => {
  const s = E.newRun(1);
  assert.strictEqual(E.act(s, { t: 'toKettle', can: 0 }).why, 'phase');
  assert.strictEqual(E.act(s, { t: 'load', from: 'can', i: 0 }).why, 'phase');
  assert.strictEqual(E.act(s, { t: 'close' }).why, 'phase');
  const r = A(s, { t: 'go' }); assert.strictEqual(r.state.phase, 'make'); assert.strictEqual(r.events[0].type, 'go');
  assert.strictEqual(E.act(r.state, { t: 'go' }).why, 'phase');
});
t('cans per cow 1-3, about 25/50/25', () => {
  const hist = { 1: 0, 2: 0, 3: 0 };
  for (let seed = 1; seed <= 400; seed++) { const st = E.newRun(seed); for (const ci of [0, 1]) hist[st.cans.filter(c => c.cow === ci).length]++; }
  assert.ok(hist[1] > 140 && hist[1] < 260, JSON.stringify(hist)); assert.ok(hist[2] > 320 && hist[2] < 480, JSON.stringify(hist));
});
t('kettle cap; the second kettle needs Kessi 3 and holds 7', () => {
  let s = withCans(E.newRun(1), 10);
  s = A(s, { t: 'toKettle', can: 0 }).state; s = A(s, { t: 'toKettle', can: 0 }).state;
  assert.strictEqual(E.act(s, { t: 'toKettle', can: 0 }).why, 'kettle full');
  assert.strictEqual(E.act(s, { t: 'toKettle', can: 0, k: 1 }).why, 'no kettle');
  s.phase = 'evening'; s.cash = 1000;
  assert.strictEqual(E.act(s, { t: 'buy', id: 'kessi2' }).why, 'req');
  s = A(s, { t: 'buy', id: 'kessi' }).state; s = A(s, { t: 'buy', id: 'kessi' }).state;
  const r = A(s, { t: 'buy', id: 'kessi2' }); assert.strictEqual(r.events[0].cost, 60); s = r.state; s.phase = 'make';
  for (let i = 0; i < 7; i++) s = A(s, { t: 'toKettle', can: 0, k: 1 }).state;
  assert.strictEqual(s.kettles[1].used, 7); assert.ok(!E.act(s, { t: 'toKettle', can: 0, k: 1 }).ok);
  s = A(s, { t: 'make', kind: 'laib', k: 1 }).state; assert.strictEqual(s.kettles[1].pending, 5);
});
t('overnight Kessi: Mutschli beside it next morning, Laib in its reserved slot', () => {
  let s = withCans(E.newRun(1), 4); s.lv.kessi = 2;
  for (let i = 0; i < 3; i++) s = A(s, { t: 'toKettle', can: 0 }).state;
  s = A(s, { t: 'make', kind: 'laib' }).state; s = A(s, { t: 'make', kind: 'mutschli' }).state;
  assert.ok(s.cellar[0].pending); assert.strictEqual(E.freeSlot(s), 1);
  assert.strictEqual(E.act(s, { t: 'load', from: 'cellar', slot: 0 }).why, 'noslot');
  const r = A(evening(s), { t: 'nextDay' }); s = r.state;
  assert.strictEqual(r.events.filter(e => e.type === 'ready').length, 1); assert.strictEqual(r.events.filter(e => e.type === 'cured').length, 1);
  assert.strictEqual(s.phase, 'dawn'); assert.strictEqual(s.cellar[0].age, 0);
});
t('the wagon: load from cans, ready row and cellar; stacks by good; unload goes home', () => {
  let s = withCans(E.newRun(2), 3);
  s.ready = [{ uid: 'r1', made: 1 }]; s.cellar = [{ uid: 'w1', age: 3, slot: 0, at: 'cellar' }, { uid: 'w2', age: 1, slot: 1, at: 'cellar' }];
  s = A(s, { t: 'load', from: 'can', i: 0 }).state; s = A(s, { t: 'load', from: 'can', i: 0 }).state;
  s = A(s, { t: 'load', from: 'ready', i: 0 }).state; s = A(s, { t: 'load', from: 'cellar', slot: 0 }).state;
  assert.strictEqual(s.wagon.length, 4); assert.strictEqual(s.cellar[0].at, 'wagon');
  assert.deepStrictEqual(E.stacks(s).map(k => k.good + k.n), ['milch2', 'mutschli1', 'halbhart1']);
  let r = A(s, { t: 'unload', i: 3 }); assert.strictEqual(r.events[0].to, 'cellar'); assert.strictEqual(r.state.cellar[0].at, 'cellar');
  r = A(s, { t: 'unload', i: 0 }); assert.strictEqual(r.events[0].to, 'cans'); assert.strictEqual(r.state.cans.length, 2);
  s = r.state; const ci = s.cans.length - 1; s = A(s, { t: 'toKettle', can: ci }).state; // milk sent back up goes into the Kessi
  r = A(s, { t: 'unload', i: 1 }); assert.strictEqual(r.events[0].to, 'ready');
});
t('stock and unstock: shelf 6 spots, 12 with the Brett', () => {
  let s = withCans(E.newRun(2), 8);
  for (let i = 0; i < 8; i++) s = A(s, { t: 'load', from: 'can', i: 0 }).state;
  for (let i = 0; i < 6; i++) s = A(s, { t: 'stock', i: 0 }).state;
  assert.strictEqual(E.act(s, { t: 'stock', i: 0 }).why, 'shelf full');
  s = A(s, { t: 'unstock', i: 5 }).state; assert.strictEqual(s.shelf.length, 5); assert.strictEqual(s.wagon.length, 3);
  s.lv.brett = 1; assert.strictEqual(E.shelfCap(s), 12);
  for (let i = 0; i < 3; i++) s = A(s, { t: 'stock', i: 0 }).state; assert.strictEqual(s.shelf.length, 8);
});
t('ladder selling, unsold milk sours on shelf and wagon, cans spill', () => {
  let s = withCans(E.newRun(5), 9);
  for (let i = 0; i < 9; i++) s = A(s, { t: 'load', from: 'can', i: 0 }).state;
  s.lv.brett = 1; for (let i = 0; i < 7; i++) s = A(s, { t: 'stock', i: 0 }).state;
  s.cans = [{ uid: 'x', cow: 0, made: 1 }];
  const r = A(s, { t: 'close' });
  assert.deepStrictEqual(r.events.filter(e => e.type === 'sale').map(e => e.price), [4, 3, 3, 2, 2, 1]);
  assert.strictEqual(r.events.filter(e => e.type === 'sour').length, 3, '1 from the shelf, 2 from the wagon');
  assert.strictEqual(r.events.filter(e => e.type === 'spilled').length, 1);
  assert.strictEqual(r.state.box, 15); assert.strictEqual(r.state.wagon.length, 0);
  assert.strictEqual(A(r.state, { t: 'tip' }).state.cash, 35);
});
t('Kühlschrank: milk keeps one night, Mutschli two more days, on shelf and wagon', () => {
  let s = withCans(E.newRun(5), 0); s.lv.kuehl = 1;
  s.wagon = [{ uid: 'm1', good: 'milch', made: 1 }, { uid: 'u1', good: 'mutschli', made: 1 }];
  let r = A(s, { t: 'close' }); assert.strictEqual(r.events.filter(e => e.type === 'kept').length, 1); assert.strictEqual(r.state.wagon.length, 2);
  s = toDay(A(r.state, { t: 'tip' }).state, 2); s = go(s); r = A(s, { t: 'close' });
  assert.ok(r.events.some(e => e.type === 'sour' && e.uid === 'm1'), 'second night: sour');
  assert.ok(!r.events.some(e => e.type === 'kitchen'), 'Mutschli still keeps on day 2');
  s = toDay(A(r.state, { t: 'tip' }).state, 4); s = go(s); r = A(s, { t: 'close' });
  assert.ok(r.events.some(e => e.type === 'kitchen' && e.uid === 'u1'), 'day 4: kitchen');
  let p = withCans(E.newRun(5), 0); p.wagon = [{ uid: 'u2', good: 'mutschli', made: 0 }];
  assert.ok(A(p, { t: 'close' }).events.some(e => e.type === 'kitchen'), 'without the fridge: 2 days');
});
t('unsold wheels go back to the cellar from shelf and wagon', () => {
  let s = withCans(E.newRun(9), 0);
  s.cellar = [0, 1, 2, 3].map(i => ({ uid: 'w' + i, age: 0, slot: i, at: 'cellar' })); s.lv.keller = 2;
  for (let i = 0; i < 4; i++) s = A(s, { t: 'load', from: 'cellar', slot: i }).state;
  for (let i = 0; i < 4; i++) s = A(s, { t: 'stock', i: 0 }).state;
  const r = A(s, { t: 'close' });
  assert.deepStrictEqual(r.events.filter(e => e.type === 'sale').map(e => e.price), [12, 8, 5]);
  assert.strictEqual(r.events.filter(e => e.type === 'back').length, 1); assert.strictEqual(r.state.cellar[0].at, 'cellar');
});
t('Bergkäse: needs Keller 3, 3 cans, reift until age 6, ladder 40 30 20', () => {
  let s = withCans(E.newRun(9), 7); s.lv.kessi = 3;
  for (let i = 0; i < 7; i++) s = A(s, { t: 'toKettle', can: 0 }).state;
  assert.strictEqual(E.act(s, { t: 'make', kind: 'berg' }).why, 'locked');
  s.lv.keller = 3; s = A(s, { t: 'make', kind: 'berg' }).state; s = A(s, { t: 'make', kind: 'berg' }).state;
  assert.strictEqual(E.act(s, { t: 'make', kind: 'berg' }).why, 'need 3');
  s = skipDay(s); s = go(s);
  assert.strictEqual(E.wheelGood(s.cellar[0]), 'reift'); assert.strictEqual(E.act(s, { t: 'load', from: 'cellar', slot: 0 }).why, 'reift');
  assert.strictEqual(E.cellarValue(s), 0);
  let aged = []; for (let d = 0; d < 6; d++) { const r = A(evening(s), { t: 'nextDay' }); aged = aged.concat(r.events.filter(e => e.type === 'aged')); s = go(r.state); }
  assert.strictEqual(s.cellar[0].age, 6); assert.strictEqual(aged.filter(e => e.tier === 'berg').length, 2);
  s.rain = [30, 31]; s.day = 8;
  s = A(s, { t: 'load', from: 'cellar', slot: 0 }).state; s = A(s, { t: 'load', from: 'cellar', slot: 1 }).state;
  s = A(s, { t: 'stock', i: 0 }).state; s = A(s, { t: 'stock', i: 0 }).state;
  assert.deepStrictEqual(A(s, { t: 'close' }).events.filter(e => e.type === 'sale').map(e => e.price), [40, 30]);
});
t('sunday and rain rungs, sign rungs', () => {
  const s = E.newRun(11);
  assert.deepStrictEqual(E.ladders(s, 7).alt, [26, 18, 12, 12, 12]);
  assert.deepStrictEqual(E.ladders(s, s.rain[0]).mutschli, [8, 6, 5, 4]);
  const h = JSON.parse(JSON.stringify(s)); h.lv.schild = 2; assert.deepStrictEqual(E.ladders(h, 3).mutschli, [8, 6, 5, 4, 3, 2, 2]);
  h.lv.schild = 3; assert.deepStrictEqual(E.ladders(h, 3).berg, [40, 30, 20, 20, 20]);
});
t('upgrades and costs', () => {
  let s = E.newRun(2); s.phase = 'evening'; s.cash = 1000;
  const costs = {}; for (const id of ['kessi', 'kessi', 'keller', 'keller', 'weide', 'weide', 'schild', 'schild', 'brett', 'kuehl', 'kessi2']) { const r = A(s, { t: 'buy', id }); (costs[id] = costs[id] || []).push(r.events[0].cost); s = r.state; }
  assert.deepStrictEqual(costs, { kessi: [30, 80], keller: [50, 120], weide: [40, 40], schild: [30, 45], brett: [30], kuehl: [20], kessi2: [60] });
  for (const id of ['kessi', 'keller', 'weide', 'schild', 'brett', 'kuehl', 'kessi2']) assert.strictEqual(E.act(s, { t: 'buy', id }).why, 'max');
  assert.strictEqual(E.cowCap(s), 8); assert.strictEqual(E.cellarCap(s), 12); assert.strictEqual(E.kettleCap(s, 1), 7);
  const poor = E.newRun(2); poor.phase = 'evening'; poor.cash = 29;
  assert.strictEqual(E.act(poor, { t: 'buy', id: 'kessi' }).why, 'cash');
  assert.ok(!E.act(E.newRun(2), { t: 'buy', id: 'kessi' }).ok, 'only in the evening');
});
t('cow needs a meadow place; arrives by helicopter at dawn', () => {
  let s = E.newRun(2); s.phase = 'evening'; s.cash = 1000; s.cans = [];
  s = A(s, { t: 'buy', id: 'kuh' }).state;
  assert.strictEqual(E.act(s, { t: 'buy', id: 'kuh' }).why, 'weide voll');
  s = A(s, { t: 'buy', id: 'weide' }).state; s = A(s, { t: 'buy', id: 'kuh' }).state;
  const r = A(s, { t: 'nextDay' });
  assert.strictEqual(r.events.filter(e => e.type === 'heli').length, 2); assert.strictEqual(r.state.cows.length, 4);
});
t('regulars: an order every 2 days from day 2, at most 3 open, queue', () => {
  let s = E.newRun(3); assert.strictEqual(s.orders.length, 0);
  let r = A(evening(s), { t: 'nextDay' }); s = r.state;
  const oe = r.events.find(e => e.type === 'order'); assert.ok(oe); assert.ok(oe.due - 2 >= 4 && oe.due - 2 <= 5);
  assert.strictEqual(oe.pay, E.orderPay(oe.goods, 0));
  s = toDay(s, 3); assert.strictEqual(s.orders.length, 1, 'nothing on odd days');
  s.orders.forEach(o => { o.due = 99; });
  s = toDay(s, 4); s.orders.forEach(o => { o.due = 99; }); s = toDay(s, 6); s.orders.forEach(o => { o.due = 99; }); s = toDay(s, 8);
  assert.strictEqual(E.openOrders(s).length, 3); assert.strictEqual(s.orderQueue.length, 1);
});
t('orders: pay grows with trust; trust +1 on fill, -1 on miss; trust 2 asks one good more', () => {
  assert.strictEqual(E.orderPay(['mutschli', 'mutschli', 'mutschli'], 0), 30);
  assert.strictEqual(E.orderPay(['mutschli', 'mutschli', 'mutschli'], 2), 45);
  assert.strictEqual(E.orderPay(['alt', 'alt'], 3), 105);
  let s = toDay(E.newRun(3), 3); s = go(s);
  const o = s.orders[0], b = o.buyer; o.items = [{ good: 'mutschli', uid: null }, { good: 'halbhart', uid: null }]; o.pay = 40;
  s.shelf = [{ uid: 'm1', good: 'milch', made: 3 }, { uid: 'u1', good: 'mutschli', made: 3 }];
  s.cellar = [{ uid: 'w1', age: 0, slot: 0, at: 'cellar' }, { uid: 'w2', age: 3, slot: 1, at: 'cellar' }];
  assert.strictEqual(E.act(s, { t: 'fill', order: o.id, from: 'shelf', i: 0 }).why, 'not wanted');
  assert.deepStrictEqual(E.findFill(s, o.id), { order: o.id, from: 'shelf', ref: 1 });
  s = A(s, { t: 'fill', order: o.id, from: 'shelf', i: 1 }).state;
  const r = A(s, { t: 'fill', order: o.id, from: 'cellar', slot: 1 }); s = r.state;
  assert.strictEqual(r.events.find(e => e.type === 'filled').trust, 1); assert.strictEqual(s.trust[b], 1);
  s = A(s, { t: 'close' }).state; const c0 = s.cash + s.box;
  assert.strictEqual(A(s, { t: 'tip' }).state.cash, c0 + 40);
  // trust 2: one good bigger
  const q = E.newRun(3); q.trust[q.buyers[0]] = 2; const qs = toDay(q, 2);
  const big = qs.orders[0]; assert.ok(big.items.length >= 4, JSON.stringify(big.items));
});
t('orders: fill at dawn from the cellar; a miss strikes the note, goods go back, trust -1', () => {
  let s = toDay(E.newRun(3), 3); assert.strictEqual(s.phase, 'dawn');
  const o = s.orders[0]; o.items = [{ good: 'mutschli', uid: null }, { good: 'jung', uid: null }, { good: 'alt', uid: null }]; o.due = 3;
  s.trust[o.buyer] = 1; s.wagon = [{ uid: 'u1', good: 'mutschli', made: 3 }]; s.cellar = [{ uid: 'w1', age: 1, slot: 0, at: 'cellar' }];
  s = A(s, { t: 'fill', order: o.id, from: 'cellar', slot: 0 }).state;
  s = A(s, { t: 'fill', order: o.id, from: 'wagon', i: 0 }).state;
  s = evening(s); const cash = s.cash;
  let r = A(s, { t: 'nextDay' }); s = r.state;
  const m = r.events.find(e => e.type === 'orderMissed'); assert.ok(m); assert.strictEqual(m.trust, 0);
  assert.deepStrictEqual(m.back.map(b => b.to).sort(), ['cellar', 'wagon']);
  assert.ok(s.wagon.some(i => i.uid === 'u1')); assert.strictEqual(s.cash, cash);
  s = evening(s); r = A(s, { t: 'nextDay' }); assert.ok(r.events.some(e => e.type === 'orderGone'));
});
t('end score: cash plus cellar at its tier; mark from the profile', () => {
  let s = E.newRun(4, { target: 500 });
  s = toDay(s, 24); s = go(s);
  s.cellar = [{ uid: 'a', age: 1, slot: 0, at: 'cellar' }, { uid: 'b', age: 5, slot: 1, at: 'cellar' }, { uid: 'c', age: 9, slot: 2, at: 'cellar', berg: true }];
  s = evening(s); s.cash = 480;
  const r = A(s, { t: 'nextDay' }); const e = r.events[0];
  assert.strictEqual(e.type, 'end'); assert.strictEqual(e.cellar, 18 + 26 + 40); assert.strictEqual(e.score, 480 + 84);
  assert.strictEqual(e.target, 500); assert.strictEqual(e.beaten, true);
});
t('state is never mutated', () => {
  const s = go(E.newRun(8)), j = JSON.stringify(s);
  E.act(s, { t: 'toKettle', can: 0 }); E.act(s, { t: 'load', from: 'can', i: 0 }); E.act(s, { t: 'close' });
  assert.strictEqual(JSON.stringify(s), j);
});
t('a whole summer by a naive policy never fails an action', () => {
  for (let seed = 1; seed <= 20; seed++) {
    let s = E.newRun(seed);
    while (s.phase !== 'end') {
      if (s.phase === 'dawn') s = A(s, { t: 'go' }).state;
      else if (s.phase === 'make') {
        while (s.cans.length && s.kettles[0].used < E.kettleCap(s, 0)) s = A(s, { t: 'toKettle', can: 0 }).state;
        while (s.kettles[0].pending) s = A(s, { t: 'make', kind: 'mutschli' }).state;
        while (s.cans.length) s = A(s, { t: 'load', from: 'can', i: 0 }).state;
        while (s.wagon.length && s.shelf.length < E.shelfCap(s)) s = A(s, { t: 'stock', i: 0 }).state;
        s = A(s, { t: 'close' }).state;
      } else if (s.phase === 'dusk') s = A(s, { t: 'tip' }).state;
      else s = A(s, { t: 'nextDay' }).state;
    }
    assert.ok(E.score(s) > 0);
  }
});
console.log('econ: ' + n + ' tests passed');
