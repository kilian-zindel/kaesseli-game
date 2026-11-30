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
t('cans per cow', () => {
  let s = E.newRun(1); assert.strictEqual(s.cans.length, 4);
  const r = A(evening(s), { t: 'nextDay' });
  assert.strictEqual(r.state.cans.length, 4);
  assert.strictEqual(r.events.filter(e => e.type === 'can').length, 4);
});
t('kettle cap', () => {
  let s = E.newRun(1);
  s = A(s, { t: 'toKettle', can: 0 }).state; s = A(s, { t: 'toKettle', can: 0 }).state;
  const r = E.act(s, { t: 'toKettle', can: 0 }); assert.ok(!r.ok); assert.strictEqual(r.why, 'kettle full');
  // making does not refund the cap
  s = A(s, { t: 'make', kind: 'mutschli' }).state;
  assert.ok(!E.act(s, { t: 'toKettle', can: 0 }).ok);
  assert.strictEqual(E.kettleCap(s), 2);
});
t('mutschli 1 can, laib 2 cans', () => {
  let s = E.newRun(1);
  s = A(s, { t: 'toKettle', can: 0 }).state;
  assert.ok(!E.act(s, { t: 'make', kind: 'laib' }).ok, 'laib needs 2');
  s = A(s, { t: 'toKettle', can: 0 }).state;
  const r = A(s, { t: 'make', kind: 'laib' });
  assert.strictEqual(r.state.cellar.length, 1); assert.strictEqual(r.state.kettlePending, 0);
  assert.strictEqual(r.events[0].slot, 0);
});
t('laib needs a free cellar slot', () => {
  let s = E.newRun(3);
  s.cellar = [0, 1, 2].map(i => ({ uid: 'x' + i, age: 0, slot: i, shelved: false }));
  s = A(s, { t: 'toKettle', can: 0 }).state; s = A(s, { t: 'toKettle', can: 0 }).state;
  const r = E.act(s, { t: 'make', kind: 'laib' }); assert.ok(!r.ok); assert.strictEqual(r.why, 'keller voll');
  assert.ok(E.act(s, { t: 'make', kind: 'mutschli' }).ok);
  assert.strictEqual(E.freeSlot(s), -1);
});
t('ladder selling, crossing off, unsold', () => {
  let s = E.newRun(5);
  s.cows.push({ name: 'X' }, { name: 'Y' }); s.cans = [];
  for (let i = 0; i < 7; i++) s.cans.push({ uid: 'k' + i, cow: 0 });
  for (let i = 0; i < 7; i++) s = A(s, { t: 'toHut', can: 0 }).state;
  const r = A(s, { t: 'close' });
  const sales = r.events.filter(e => e.type === 'sale');
  assert.deepStrictEqual(sales.map(e => e.price), [3, 3, 2, 2, 1]);
  assert.deepStrictEqual(sales.map(e => e.rung), [0, 1, 2, 3, 4]);
  assert.strictEqual(r.events.filter(e => e.type === 'unsold').length, 2);
  assert.strictEqual(r.events.filter(e => e.type === 'sour').length, 2);
  assert.strictEqual(r.state.box, 11); assert.strictEqual(r.state.cash, 20);
  const tp = A(r.state, { t: 'tip' }); assert.strictEqual(tp.state.cash, 31); assert.strictEqual(tp.events[0].amount, 11);
});
t('cans left on the alp spill', () => {
  let s = E.newRun(5);
  const r = A(s, { t: 'close' });
  assert.strictEqual(r.events.filter(e => e.type === 'spilled').length, 4);
  assert.strictEqual(r.state.cans.length, 0);
});
t('mutschli keeps 2 days then goes to the kitchen', () => {
  let s = E.newRun(5); s.day = 2; // avoid Sunday/rain noise: just check flow
  s.rain = [20, 23];
  s.cans = []; for (let i = 0; i < 4; i++) s.cans.push({ uid: 'k' + i, cow: 0 });
  s.lv.kessi = 2;
  for (let i = 0; i < 4; i++) s = A(s, { t: 'toKettle', can: 0 }).state;
  for (let i = 0; i < 4; i++) s = A(s, { t: 'make', kind: 'mutschli' }).state;
  let r = A(s, { t: 'close' });
  assert.strictEqual(r.events.filter(e => e.type === 'sale').length, 3);
  assert.strictEqual(r.state.shelf.length, 1, 'one mutschli kept overnight');
  s = nextDay(A(r.state, { t: 'tip' }).state);
  s.cans = []; // nothing new: the old mutschli sells first next day
  r = A(s, { t: 'close' });
  assert.strictEqual(r.events.filter(e => e.type === 'sale')[0].price, 7);
  // unsold on its second day: kitchen
  s = E.newRun(5); s.day = 2; s.rain = [20, 23]; s.cans = [];
  s.shelf = [{ uid: 'm1', good: 'mutschli', made: 1 }];
  s.lastSales = []; const L = E.ladders(s); assert.ok(L.mutschli.length > 0);
  s.shelf = Array.from({ length: L.mutschli.length + 1 }, (_, i) => ({ uid: 'm' + i, good: 'mutschli', made: 1 }));
  r = A(s, { t: 'close' });
  assert.strictEqual(r.events.filter(e => e.type === 'kitchen').length, 1);
  assert.strictEqual(r.state.shelf.length, 0);
});
t('aging tiers and wheel sale', () => {
  assert.strictEqual(E.tierOf(0), 'jung'); assert.strictEqual(E.tierOf(3), 'jung');
  assert.strictEqual(E.tierOf(4), 'halbhart'); assert.strictEqual(E.tierOf(7), 'halbhart'); assert.strictEqual(E.tierOf(8), 'alt');
  let s = E.newRun(9); s.rain = [20, 23];
  s = A(s, { t: 'toKettle', can: 0 }).state; s = A(s, { t: 'toKettle', can: 0 }).state; s = A(s, { t: 'make', kind: 'laib' }).state;
  let aged = [];
  for (let d = 0; d < 4; d++) { const r = A(evening(s), { t: 'nextDay' }); aged = aged.concat(r.events.filter(e => e.type === 'aged')); s = r.state; }
  assert.strictEqual(s.cellar[0].age, 4); assert.strictEqual(aged.length, 1); assert.strictEqual(aged[0].tier, 'halbhart');
  s = A(s, { t: 'shelveWheel', slot: 0 }).state;
  const r = A(s, { t: 'close' }); const sale = r.events.find(e => e.type === 'sale');
  assert.strictEqual(sale.good, 'halbhart'); assert.strictEqual(sale.price, 20); assert.strictEqual(r.state.cellar.length, 0);
});
t('unsold wheel goes back to the cellar; unshelve', () => {
  let s = E.newRun(9); s.rain = [20, 23];
  s.cellar = [0, 1, 2].map(i => ({ uid: 'w' + i, age: 0, slot: i, shelved: false }));
  for (let i = 0; i < 3; i++) s = A(s, { t: 'shelveWheel', slot: i }).state;
  assert.ok(!E.act(s, { t: 'shelveWheel', slot: 0 }).ok, 'already shelved');
  let u = A(s, { t: 'unshelve', i: 0 }).state; assert.strictEqual(u.shelf.length, 2); assert.ok(!u.cellar[0].shelved);
  const r = A(s, { t: 'close' });
  assert.strictEqual(r.events.filter(e => e.type === 'sale').length, 2);
  const back = r.events.filter(e => e.type === 'back'); assert.strictEqual(back.length, 1);
  assert.strictEqual(r.state.cellar.length, 1); assert.ok(!r.state.cellar[0].shelved);
});
t('sunday and rain rungs, hut level rungs', () => {
  const s = E.newRun(11);
  const L1 = E.ladders(s, 3); assert.strictEqual(L1.milch.length, 5); assert.strictEqual(L1.alt.length, 2);
  const Ls = E.ladders(s, 7); assert.strictEqual(E.kindOf(s, 7), 'sunday'); assert.strictEqual(Ls.milch.length, 7); assert.strictEqual(Ls.jung.length, 4);
  const Lr = E.ladders(s, s.rain[0]); assert.strictEqual(E.kindOf(s, s.rain[0]), 'rain'); assert.strictEqual(Lr.milch.length, 3); assert.strictEqual(Lr.jung.length, 0);
  const h = JSON.parse(JSON.stringify(s)); h.lv.huette = 2; assert.strictEqual(E.ladders(h, 3).mutschli.length, 4);
  h.lv.huette = 3; assert.strictEqual(E.ladders(h, 3).mutschli.length, 5); assert.strictEqual(E.ladders(h, 3).mutschli[4], 5);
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
  assert.strictEqual(r.state.cows.length, 4); assert.strictEqual(r.state.cans.length, 8);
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
  assert.strictEqual(e.cellar, 12 + 20 + 32); assert.strictEqual(e.score, s.cash + 64);
  assert.ok(!E.act(r.state, { t: 'nextDay' }).ok);
});
t('state is never mutated', () => {
  const s = E.newRun(8), j = JSON.stringify(s);
  E.act(s, { t: 'toKettle', can: 0 }); E.act(s, { t: 'close' });
  assert.strictEqual(JSON.stringify(s), j);
});
console.log('econ: ' + n + ' tests passed');
