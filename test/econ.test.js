// node test/econ.test.js   (econ.js v6/v7.1: dawn, wagon, shop, regulars, Bergkäse, Heu, pile-up, score + stars, tutorial)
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
  assert.strictEqual(s.phase, 'dawn'); assert.strictEqual(s.cash, 30); assert.strictEqual(s.day, 1); assert.strictEqual(s.cows.length, 2);
  assert.deepStrictEqual(s.lv, { kessi: 1, keller: 1, weide: 1, ofen: 0 });
  assert.deepStrictEqual([s.tree, s.apples, s.eggs, s.hens], [E.TUNE.treeStart, [], [], []]); assert.deepStrictEqual(s.oven, { milch: null, ei: null, apfel: null, order: [], bake: null }); assert.deepStrictEqual([s.attiDay, s.attiN], [0, 0]);
  assert.ok(s.cans.length >= 0 && s.cans.length <= 4); assert.strictEqual(s.kettles.length, 1);
  assert.strictEqual(E.shelfCap(s), 5); assert.strictEqual(s.target, E.TUNE.target);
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
t('milk per cow 0-2, about 20/55/25; a dry cow is an event', () => {
  const hist = { 0: 0, 1: 0, 2: 0 }; let dry = 0; const m0 = E.TUNE.day1MinCans; E.TUNE.day1MinCans = 0; // the raw roll, without the day-1 floor
  for (let seed = 1; seed <= 400; seed++) { const st = E.newRun(seed); for (const ci of [0, 1]) hist[st.cans.filter(c => c.cow === ci).length]++; }
  assert.ok(hist[0] > 110 && hist[0] < 210, JSON.stringify(hist)); assert.ok(hist[1] > 360 && hist[1] < 520, JSON.stringify(hist)); assert.ok(hist[2] > 140 && hist[2] < 260, JSON.stringify(hist));
  for (let seed = 1; seed <= 40 && !dry; seed++) { const r = E.act(evening(E.newRun(seed)), { t: 'nextDay' }); dry += r.events.filter(e => e.type === 'dry').length; }
  E.TUNE.day1MinCans = m0;
  assert.ok(dry > 0);
});
t('one Kessi: caps 2 / 4 / 6, no second kettle', () => {
  let s = withCans(E.newRun(1), 10);
  s = A(s, { t: 'toKettle', can: 0 }).state; s = A(s, { t: 'toKettle', can: 0 }).state;
  assert.strictEqual(E.act(s, { t: 'toKettle', can: 0 }).why, 'kettle full');
  assert.strictEqual(E.act(s, { t: 'toKettle', can: 0, k: 1 }).why, 'no kettle');
  assert.strictEqual(E.act(s, { t: 'buy', id: 'kessi2' }).why, 'phase');
  s.phase = 'evening'; s.cash = 1000; assert.strictEqual(E.act(s, { t: 'buy', id: 'kessi2' }).why, 'unknown');
  s = A(s, { t: 'buy', id: 'kessi' }).state; assert.strictEqual(E.kettleCap(s, 0), 4);
  s = A(s, { t: 'buy', id: 'kessi' }).state; assert.strictEqual(E.kettleCap(s, 0), 6); assert.strictEqual(E.kettleCap(s, 1), 0);
  s.phase = 'make';
  for (let i = 0; i < 4; i++) s = A(s, { t: 'toKettle', can: 0 }).state;
  assert.strictEqual(s.kettles[0].used, 6); assert.ok(!E.act(s, { t: 'toKettle', can: 0 }).ok);
});
t('overnight Kessi: Mutschli beside it next morning, Laib in its reserved slot', () => {
  let s = withCans(E.newRun(1), 4); s.lv.kessi = 2;
  for (let i = 0; i < 3; i++) s = A(s, { t: 'toKettle', can: 0 }).state;
  s = A(s, { t: 'make', kind: 'laib' }).state; s = A(s, { t: 'make', kind: 'mutschli' }).state;
  assert.ok(s.cellar[0].pending); assert.strictEqual(E.freeSlot(s), 1); // tonight's Laib holds its slot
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
  assert.strictEqual(s.wagon.length, 4); assert.strictEqual(s.cellar[0].at, 'wagon'); assert.strictEqual(s.cellar[0].slot, -1);
  assert.deepStrictEqual(E.stacks(s).map(k => k.good + k.n), ['milch2', 'mutschli1', 'halbhart1']);
  let r = A(s, { t: 'unload', i: 3 }); assert.strictEqual(r.events[0].to, 'cellar'); assert.strictEqual(r.state.cellar[0].at, 'cellar'); assert.strictEqual(r.state.cellar[0].slot, 0);
  r = A(s, { t: 'unload', i: 0 }); assert.strictEqual(r.events[0].to, 'cans'); assert.strictEqual(r.state.cans.length, 2);
  s = r.state; const ci = s.cans.length - 1; s = A(s, { t: 'toKettle', can: ci }).state; // milk sent back up goes into the Kessi
  r = A(s, { t: 'unload', i: 1 }); assert.strictEqual(r.events[0].to, 'ready');
});
t('stock and unstock: one shelf of 5 spots (v7: no Brett)', () => {
  let s = withCans(E.newRun(2), 8);
  for (let i = 0; i < 8; i++) s = A(s, { t: 'load', from: 'can', i: 0 }).state;
  for (let i = 0; i < 5; i++) s = A(s, { t: 'stock', i: 0 }).state;
  assert.strictEqual(E.act(s, { t: 'stock', i: 0 }).why, 'shelf full');
  s = A(s, { t: 'unstock', i: 4 }).state; assert.strictEqual(s.shelf.length, 4); assert.strictEqual(s.wagon.length, 4);
  s.phase = 'evening'; s.cash = 999; assert.strictEqual(E.act(s, { t: 'buy', id: 'brett' }).why, 'unknown');
});
t('ladder selling, unsold milk sours on shelf and wagon, cans spill', () => {
  let s = withCans(E.newRun(5), 9);
  for (let i = 0; i < 9; i++) s = A(s, { t: 'load', from: 'can', i: 0 }).state;
  for (let i = 0; i < 5; i++) s = A(s, { t: 'stock', i: 0 }).state;
  s.cans = [{ uid: 'x', cow: 0, made: 1 }];
  const r = A(s, { t: 'close' });
  assert.deepStrictEqual(r.events.filter(e => e.type === 'sale').map(e => e.price), [5, 4, 3, 3, 2]);
  assert.strictEqual(r.events.filter(e => e.type === 'sour').length, 4, '4 left on the wagon');
  assert.strictEqual(r.events.filter(e => e.type === 'spilled').length, 1);
  assert.strictEqual(r.state.box, 17); assert.strictEqual(r.state.wagon.length, 0);
  assert.strictEqual(A(r.state, { t: 'tip' }).state.cash, 47);
});
t('v8: the fridge and the sign are gone; milk always sours, Mutschli keep 2 days', () => {
  const T = E.TUNE;
  for (const k of ['kuehlMutschli', 'kuehlMilk', 'schildRungs']) assert.ok(!(k in T), k + ' gone');
  assert.ok(!T.ups.kuehl && !T.ups.schild); assert.ok(E.UPGRADES.indexOf('kuehl') < 0 && E.UPGRADES.indexOf('schild') < 0);
  let s = withCans(E.newRun(5), 0); s.phase = 'evening'; s.cash = 999;
  assert.strictEqual(E.act(s, { t: 'buy', id: 'kuehl' }).why, 'unknown'); assert.strictEqual(E.act(s, { t: 'buy', id: 'schild' }).why, 'unknown');
  s = withCans(E.newRun(5), 0);
  s.wagon = [{ uid: 'm1', good: 'milch', made: 1 }, { uid: 'u1', good: 'mutschli', made: 1 }];
  let r = A(s, { t: 'close' }); assert.ok(!r.events.some(e => e.type === 'kept'));
  assert.ok(r.events.some(e => e.type === 'sour' && e.uid === 'm1' && e.where === 'wagon'), 'milk sours the first night');
  assert.deepStrictEqual(r.state.wagon.map(i => i.uid), ['u1']);
  s = toDay(A(r.state, { t: 'tip' }).state, 2); s = go(s); r = A(s, { t: 'close' });
  assert.ok(r.events.some(e => e.type === 'kitchen' && e.uid === 'u1' && e.good === 'mutschli'), 'day 2: kitchen');
  const st = E.newRun(5); st.lv.kessi = 3; st.lv.keller = 3; st.lv.weide = 3; st.lv.ofen = 1; st.hens = [{ name: 'Rosa', born: 1, paid: 8 }];
  assert.deepStrictEqual(E.tally(st).hofItems.map(i => i.label), ['Kessi Stufe 2', 'Kessi Stufe 3', 'Keller Stufe 2', 'Keller Stufe 3', 'Weide Stufe 2', 'Weide Stufe 3', 'Ofen', '2 Kühe', '1 Huhn'], 'no Schild or Kühlschrank line');
});
t('unsold wheels go back to the cellar from shelf and wagon', () => {
  let s = withCans(E.newRun(9), 0);
  s.cellar = [0, 1, 2, 3].map(i => ({ uid: 'w' + i, age: 0, slot: i, at: 'cellar' })); s.lv.keller = 2;
  for (let i = 0; i < 4; i++) s = A(s, { t: 'load', from: 'cellar', slot: i }).state;
  for (let i = 0; i < 4; i++) s = A(s, { t: 'stock', i: 0 }).state;
  const r = A(s, { t: 'close' });
  assert.deepStrictEqual(r.events.filter(e => e.type === 'sale').map(e => e.price), [14, 10, 6]);
  assert.strictEqual(r.events.filter(e => e.type === 'back').length, 1); assert.strictEqual(r.state.cellar[0].at, 'cellar');
});
t('aging: jung 0-1, halbhart 2-3, alt 4+', () => {
  assert.deepStrictEqual([0, 1, 2, 3, 4, 9].map(E.tierOf), ['jung', 'jung', 'halbhart', 'halbhart', 'alt', 'alt']);
});
t('Bergkäse: needs Keller 2, 3 cans, reift until age 4, ladder 40 30 20', () => {
  let s = withCans(E.newRun(9), 7); s.lv.kessi = 3;
  for (let i = 0; i < 6; i++) s = A(s, { t: 'toKettle', can: 0 }).state;
  assert.strictEqual(E.act(s, { t: 'make', kind: 'berg' }).why, 'locked');
  s.lv.keller = 2; s = A(s, { t: 'make', kind: 'berg' }).state; s = A(s, { t: 'make', kind: 'berg' }).state;
  assert.strictEqual(E.act(s, { t: 'make', kind: 'berg' }).why, 'need 3');
  s = skipDay(s); s = go(s);
  assert.strictEqual(E.wheelGood(s.cellar[0]), 'reift'); assert.strictEqual(E.act(s, { t: 'load', from: 'cellar', slot: 0 }).why, 'reift');
  assert.strictEqual(E.cellarValue(s), 0);
  let aged = []; for (let d = 0; d < 4; d++) { const r = A(evening(s), { t: 'nextDay' }); aged = aged.concat(r.events.filter(e => e.type === 'aged')); s = go(r.state); }
  assert.strictEqual(s.cellar[0].age, 4); assert.strictEqual(aged.filter(e => e.tier === 'berg').length, 2);
  s.rain = [30, 31]; s.day = 8;
  s = A(s, { t: 'load', from: 'cellar', slot: 0 }).state; s = A(s, { t: 'load', from: 'cellar', slot: 1 }).state;
  s = A(s, { t: 'stock', i: 0 }).state; s = A(s, { t: 'stock', i: 0 }).state;
  assert.deepStrictEqual(A(s, { t: 'close' }).events.filter(e => e.type === 'sale').map(e => e.price), [45, 34]);
});
t('sunday and rain rungs; no sign rungs (v8: ladders are the base)', () => {
  const s = E.newRun(11);
  assert.deepStrictEqual(E.ladders(s, 7).alt, [30, 22, 14, 14, 14]);
  assert.deepStrictEqual(E.ladders(s, s.rain[0]).mutschli, [9, 7, 6, 5]);
  const day = [3, 4, 5].find(d => E.kindOf(s, d) === 'normal');
  for (const g of ['milch', 'mutschli', 'jung', 'halbhart', 'alt', 'berg']) assert.deepStrictEqual(E.ladders(s, day)[g], E.TUNE.ladders[g]);
});
t('upgrades and costs', () => {
  let s = E.newRun(2); s.phase = 'evening'; s.cash = 1000;
  const costs = {}; for (const id of ['kessi', 'kessi', 'keller', 'keller', 'weide', 'weide', 'ofen']) { const r = A(s, { t: 'buy', id }); (costs[id] = costs[id] || []).push(r.events[0].cost); s = r.state; }
  const T = E.TUNE.ups; assert.deepStrictEqual(costs, { kessi: T.kessi.costs, keller: T.keller.costs, weide: T.weide.costs, ofen: T.ofen.costs });
  for (const id of ['kessi', 'keller', 'weide', 'ofen']) assert.strictEqual(E.act(s, { t: 'buy', id }).why, 'max');
  assert.strictEqual(E.cowCap(s), 7); assert.strictEqual(E.cellarCap(s), E.TUNE.cellar[2]); assert.strictEqual(E.kettleCap(s, 0), 6);
  assert.strictEqual(E.hof(s), Object.values(costs).flat().reduce((a, b) => a + b, 0) + 2 * E.TUNE.cowCost, 'Hof = every upgrade at its price + the two starting cows at cowCost');
  const poor = E.newRun(2); poor.phase = 'evening'; poor.cash = 29;
  assert.strictEqual(E.act(poor, { t: 'buy', id: 'kessi' }).why, 'cash');
  assert.ok(!E.act(E.newRun(2), { t: 'buy', id: 'kessi' }).ok, 'only in the evening');
});
t('Weide: two expansions, 3 then 5 then 7 cows; a cow arrives by helicopter at dawn (v7.1)', () => {
  let s = E.newRun(2); s.phase = 'evening'; s.cash = 1000; s.cans = [];
  assert.deepStrictEqual(E.TUNE.meadow, [3, 5, 7]);
  s = A(s, { t: 'buy', id: 'kuh' }).state;
  assert.strictEqual(E.act(s, { t: 'buy', id: 'kuh' }).why, 'weide voll');
  let r = A(s, { t: 'buy', id: 'weide' }); assert.deepStrictEqual([r.events[0].id, r.events[0].cost], ['weide', E.TUNE.ups.weide.costs[0]]); s = r.state;
  assert.strictEqual(E.cowCap(s), 5); s = A(s, { t: 'buy', id: 'kuh' }).state; s = A(s, { t: 'buy', id: 'kuh' }).state;
  assert.strictEqual(E.act(s, { t: 'buy', id: 'kuh' }).why, 'weide voll');
  r = A(s, { t: 'buy', id: 'weide' }); assert.deepStrictEqual([r.events[0].id, r.events[0].cost], ['weide', E.TUNE.ups.weide.costs[1]]); s = r.state;
  assert.strictEqual(s.lv.weide, 3); assert.strictEqual(E.cowCap(s), 7);
  s = A(s, { t: 'buy', id: 'kuh' }).state; s = A(s, { t: 'buy', id: 'kuh' }).state;
  assert.strictEqual(E.act(s, { t: 'buy', id: 'kuh' }).why, 'weide voll'); assert.strictEqual(E.act(s, { t: 'buy', id: 'weide' }).why, 'max');
  r = A(s, { t: 'nextDay' });
  assert.strictEqual(r.events.filter(e => e.type === 'heli').length, 5); assert.strictEqual(r.state.cows.length, 7);
  const p = k => E.TUNE.cowCost + E.TUNE.cowStep * k;
  assert.deepStrictEqual(r.state.cows.map(c => c.paid), [0, 0, p(0), p(1), p(2), p(3), p(4)]);
});
t('Heu: bales at 2.- / 3.- / 4.-, one per buy, in the evening, up to 14 (v7.1: two a cow for seven cows); the tip charges nothing', () => {
  assert.deepStrictEqual([1, 8, 9, 16, 17, 24].map(E.heuPer), [2, 2, 3, 3, 4, 4]);
  let s = withCans(E.newRun(2), 0); s.cash = 50; s.day = 12;
  assert.strictEqual(s.hay, E.TUNE.startHay); assert.strictEqual(E.act(s, { t: 'buy', id: 'heu' }).why, 'phase');
  let r = A(A(s, { t: 'close' }).state, { t: 'tip' }); assert.ok(!r.events.some(e => e.type === 'heu')); s = r.state; assert.strictEqual(s.cash, 50);
  r = A(s, { t: 'buy', id: 'heu' }); assert.deepStrictEqual([r.events[0].id, r.events[0].cost, r.events[0].hay], ['heu', 3, 3]); s = r.state;
  assert.strictEqual(s.cash, 47); assert.strictEqual(s.heuPaid, 3); assert.strictEqual(E.hof(s), 2 * E.TUNE.cowCost, 'hay is not on the Hof (only the two starting cows)');
  assert.strictEqual(E.TUNE.hayMax, 14);
  s.hay = 13; r = A(s, { t: 'buy', id: 'heu' }); assert.strictEqual(r.events[0].hay, 14); s = r.state;
  assert.strictEqual(E.act(s, { t: 'buy', id: 'heu' }).why, 'max');
  s.hay = 0; s.cash = 2; assert.strictEqual(E.act(s, { t: 'buy', id: 'heu' }).why, 'cash');
});
t('a full Weide (7 cows) on a full hayloft (14 bales): two nights fed, nobody hungry, the loft empty (v7.1)', () => {
  let s = E.newRun(2); ['Wachtel', 'Albula', 'Wanda', 'Fiona', 'Stella'].forEach(n => s.cows.push({ name: n, paid: E.TUNE.cowCost })); s.lv.weide = 3; s.cowsBought = 5;
  assert.strictEqual(E.cowCap(s), 7); s.hay = E.TUNE.hayMax;
  let r = A(evening(s), { t: 'nextDay' }); let ate = r.events.find(e => e.type === 'ate');
  assert.deepStrictEqual([ate.fed, ate.hungry.length, ate.left], [7, 0, 7]); s = r.state;
  r = A(evening(s), { t: 'nextDay' }); ate = r.events.find(e => e.type === 'ate');
  assert.deepStrictEqual([ate.fed, ate.hungry.length, ate.left], [7, 0, 0]);
  assert.ok(!r.events.some(e => e.type === 'hungry')); assert.strictEqual(r.state.cows.length, 7);
});
t('three cows unfed two nights leave the same morning, one cowLeft each, each its own cow (v7 §A)', () => {
  let s = E.newRun(2); ['Fiona', 'Stella', 'Wanda'].forEach((n, k) => s.cows.push({ name: n, paid: 25 + 5 * k })); s.lv.weide = 2; s.cowsBought = 3;
  s.hay = 2; s = A(evening(s), { t: 'nextDay' }).state; s.hay = 2; s.cans = [];
  const r = A(evening(s), { t: 'nextDay' }), left = r.events.filter(e => e.type === 'cowLeft');
  assert.deepStrictEqual(left.map(e => e.name), ['Fiona', 'Stella', 'Wanda']);
  assert.deepStrictEqual(r.state.cows.map(c => c.name), s.cows.slice(0, 2).map(c => c.name));
  // each event's index points at that cow in the herd as it was when the previous one left (so a client can remove them one by one)
  const herd = s.cows.map(c => c.name); for (const e of left) { assert.strictEqual(herd[e.cow], e.name); herd.splice(e.cow, 1); }
});
t('night: each cow eats a bale, oldest first; unfed = no milk ("hungry"); two hungry nights = she leaves; the last cow stays', () => {
  let s = E.newRun(2); s.cows.push({ name: 'Fiona', paid: 25 }); s.cowsBought = 1; s.hay = 2;
  s = evening(s); let r = A(s, { t: 'nextDay' }); s = r.state;
  const ate = r.events.find(e => e.type === 'ate'); assert.deepStrictEqual([ate.fed, ate.hungry, ate.left], [2, ['Fiona'], 0]);
  const h = r.events.find(e => e.type === 'hungry'); assert.deepStrictEqual([h.name, h.nights], ['Fiona', 1]);
  assert.ok(!s.cans.some(c => c.cow === 2), 'no milk from the hungry cow'); assert.ok(!r.events.some(e => e.type === 'dry' && e.cow === 2));
  s.hay = 2; s = evening(s); r = A(s, { t: 'nextDay' }); s = r.state;
  const left = r.events.find(e => e.type === 'cowLeft'); assert.strictEqual(left.name, 'Fiona'); assert.strictEqual(s.cows.length, 2);
  assert.ok(s.cowQueue.includes('Fiona')); s.phase = 'evening'; s.cash = 100; assert.ok(E.canBuy(s, 'kuh').ok, 'her place can be bought again');
  // fed again: the count resets
  let f = E.newRun(2); f.hay = 0; f = A(evening(f), { t: 'nextDay' }).state; assert.strictEqual(f.cows[0].hungry, 1);
  f.hay = 5; f = A(evening(f), { t: 'nextDay' }).state; assert.strictEqual(f.cows[0].hungry, 0); assert.strictEqual(f.cows.length, 2);
  let one = E.newRun(2); one.cows = [one.cows[0]]; one.hay = 0;
  for (let k = 0; k < 3; k++) one = A(evening(one), { t: 'nextDay' }).state;
  assert.strictEqual(one.cows.length, 1);
});
t('regulars pile up: every 2 days from day 2, daily from 10, one or two from 16, none after 22; at most 4 open, the rest queue', () => {
  const counts = {}; let twos = 0;
  for (let seed = 1; seed <= 30; seed++) { const st = E.newRun(seed); for (let d = 1; d <= 24; d++) { st.day = d; const n = E.ordersToday(st); counts[d] = Math.max(counts[d] || 0, n); if (d >= 16 && n === 2) twos++; if (d >= 16 && d <= 22) assert.ok(n >= 1 && n <= 2); } }
  assert.deepStrictEqual([1, 2, 3, 4, 5, 8, 9, 10, 11, 15, 23, 24].map(d => counts[d]), [0, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 0]);
  assert.ok(twos > 50 && twos < 160, 'about half the late days bring two: ' + twos);
  let s = E.newRun(3); assert.strictEqual(s.orders.length, 0);
  let r = A(evening(s), { t: 'nextDay' }); s = r.state;
  const oe = r.events.find(e => e.type === 'order'); assert.ok(oe); assert.ok(oe.due - 2 >= E.TUNE.orderDue[0] && oe.due - 2 <= E.TUNE.orderDue[1]);
  assert.strictEqual(oe.pay, E.orderPay(oe.goods, 0)); assert.strictEqual(s.posted, 1);
  const hold = st => st.orders.forEach(o => { o.due = 99; });
  for (let d = 3; d <= 12; d++) { hold(s); s = toDay(s, d); }
  assert.strictEqual(E.openOrders(s).length, 4); assert.strictEqual(s.orderQueue.length, 3); assert.strictEqual(s.posted, 4);
});
t('orders: never due after the last day, none pinned on the last day; late orders are 3-5 goods of aged cheese', () => {
  for (let seed = 1; seed <= 12; seed++) {
    let s = E.newRun(seed), late = 0, aged = 0;
    while (s.phase !== 'end') {
      if (s.phase === 'evening') { s.orders = []; /* free the slots so every asked order is pinned */ const r = A(s, { t: 'nextDay' }); for (const e of r.events) if (e.type === 'order') { assert.ok(e.due <= 24, 'due ' + e.due); assert.ok(r.state.day < 24); if (e.asked >= 16) { late++; assert.ok(e.goods.length >= 3 && e.goods.length <= 5, e.goods.join()); aged += e.goods.filter(g => g === 'alt' || g === 'berg').length; } } s = r.state; continue; }
      s = go(s); s.cans = []; s = evening(s);
    }
    assert.ok(late >= 2 && aged >= late, 'late orders lean on alt and Bergkäse');
  }
});
t('Keller: a wheel that leaves frees its slot; a new Laib can take it; back home it needs any free slot, else it stays on the wagon', () => {
  let s = withCans(E.newRun(9), 4); s.lv.kessi = 2;
  s.cellar = [0, 1, 2].map(i => ({ uid: 'w' + i, age: 2, slot: i, at: 'cellar' }));
  assert.strictEqual(E.freeSlot(s), -1);
  s = A(s, { t: 'load', from: 'cellar', slot: 1 }).state; assert.strictEqual(E.freeSlot(s), 1);
  for (let i = 0; i < 2; i++) s = A(s, { t: 'toKettle', can: 0 }).state;
  s = A(s, { t: 'make', kind: 'laib' }).state; assert.strictEqual(s.cellar.find(w => w.pending).slot, 1);
  const wi = s.wagon.findIndex(it => it.uid === 'w1');
  assert.strictEqual(E.act(s, { t: 'unload', i: wi }).why, 'keller voll');
  s = A(s, { t: 'stock', i: wi }).state; s.rain = [30, 31];
  // a full shop: the halbhart ladder has 3 rungs, so stock 4 wheels and one comes back with nowhere to go
  s.cellar.push({ uid: 'x1', age: 2, slot: -1, at: 'shelf' }, { uid: 'x2', age: 2, slot: -1, at: 'shelf' }, { uid: 'x3', age: 2, slot: -1, at: 'shelf' });
  s.shelf.push({ uid: 'x1', good: 'wheel' }, { uid: 'x2', good: 'wheel' }, { uid: 'x3', good: 'wheel' });
  const r = A(s, { t: 'close' }), b = r.events.find(e => e.type === 'back');
  assert.strictEqual(b.to, 'wagon'); assert.strictEqual(r.state.wagon.filter(it => it.good === 'wheel').length, 1);
  assert.strictEqual(r.state.shelf.length, 0); assert.strictEqual(r.state.cellar.find(w => w.uid === b.uid).at, 'wagon');
});
t('orders: pay grows with trust; trust +1 on fill, -1 on miss; trust 2 asks one good more', () => {
  assert.strictEqual(E.orderPay(['mutschli', 'mutschli', 'mutschli'], 0), 40);
  assert.strictEqual(E.orderPay(['mutschli', 'mutschli', 'mutschli'], 2), 50);
  assert.strictEqual(E.orderPay(['alt', 'alt'], 3), 130);
  let s = toDay(E.newRun(3), 3); s = go(s);
  const o = s.orders[0], b = o.buyer; o.items = [{ good: 'mutschli', uid: null }, { good: 'halbhart', uid: null }]; o.pay = 40;
  s.shelf = [{ uid: 'm1', good: 'milch', made: 3 }, { uid: 'u1', good: 'mutschli', made: 3 }];
  s.cellar = [{ uid: 'w1', age: 0, slot: 0, at: 'cellar' }, { uid: 'w2', age: 3, slot: 1, at: 'cellar' }];
  assert.strictEqual(E.act(s, { t: 'fill', order: o.id, from: 'shelf', i: 0 }).why, 'not wanted');
  assert.deepStrictEqual(E.findFill(s, o.id), { order: o.id, from: 'shelf', ref: 1 });
  s = A(s, { t: 'fill', order: o.id, from: 'shelf', i: 1 }).state; const cPre = s.cash, ePre = s.earned;
  const r = A(s, { t: 'fill', order: o.id, from: 'cellar', slot: 1 }); s = r.state;
  assert.strictEqual(r.events.find(e => e.type === 'filled').trust, 1); assert.strictEqual(s.trust[b], 1);
  const fe = r.events.find(e => e.type === 'filled'); assert.deepStrictEqual([fe.cashAfter, s.cash, s.earned], [cPre + 40, cPre + 40, ePre + 40]); // v8.2: paid on the spot
  s = A(s, { t: 'close' }).state; const c0 = s.cash + s.box;
  const tp = A(s, { t: 'tip' }); assert.strictEqual(tp.state.cash, c0); assert.ok(!tp.events.some(e => e.type === 'orderPaid'));
  assert.ok(!tp.state.orders.some(x => x.id === o.id), 'filled order cleared at tip');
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
t('end tally (v7.1): (Geld + Hof line items) x (1 + fill); open orders count as missed; legacy fields kept', () => {
  let s = E.newRun(4);
  s = toDay(s, 24); s = go(s);
  s.earned = 700; s.cash = 100; s.lv.kessi = 2; s.cows.push({ name: 'Fiona', paid: 20 });
  s.posted = 10; s.filledN = 6; s.orders = [{ id: 'oz', buyer: 'x', items: [{ good: 'alt', uid: null }], due: 24, pay: 30, status: 'open' }];
  s = go(s); s = A(s, { t: 'close' }).state; s.box = 0; s = A(s, { t: 'tip' }).state;
  const geld = s.cash, r = A(s, { t: 'nextDay' }); const e = r.events[0], ta = e.tally;
  assert.strictEqual(e.type, 'end'); assert.strictEqual(r.state.orders[0].status, 'missed');
  assert.strictEqual(ta.geld, geld);
  const st = r.state.cows.filter(c => !c.paid).length, cowV = st * E.TUNE.cowCost + 20; // unfed starting cows may have left on the way (never the last)
  assert.deepStrictEqual(ta.hofItems.map(it => [it.id, it.lv, it.value]), [['kessi', 2, E.TUNE.ups.kessi.costs[0]], ['kuh', st + 1, cowV]], 'one line per level, the cows as one line, starting cows at cowCost');
  ta.hofItems.forEach(it => assert.ok(typeof it.label === 'string' && it.label.length));
  assert.strictEqual(ta.hofTotal, E.TUNE.ups.kessi.costs[0] + cowV); assert.strictEqual(ta.subtotal, geld + ta.hofTotal);
  assert.deepStrictEqual(ta.fill, { done: 6, posted: 10, pct: 60 }); assert.strictEqual(ta.faktor, 1.6);
  assert.strictEqual(ta.score, Math.round(ta.subtotal * 1.6)); assert.strictEqual(e.score, ta.score);
  assert.strictEqual(e.stars, E.stars(e.score)); assert.strictEqual(ta.stars, e.stars);
  // legacy
  assert.strictEqual(ta.einkommen, 700); assert.strictEqual(ta.hof, ta.hofTotal); assert.strictEqual(ta.ruf, 60); assert.strictEqual(ta.rufBonus, ta.score - ta.subtotal);
  assert.strictEqual(ta.filled, 6); assert.strictEqual(ta.posted, 10); assert.strictEqual(ta.kessi, 4);
  assert.strictEqual(e.target, E.TUNE.target); assert.strictEqual(E.TUNE.target, E.TUNE.stars[0], "Ätti's mark is the first star");
});
t('tally: spending on an upgrade or a cow is score-neutral (cash moves into the Hof); hay is spent', () => {
  let s = E.newRun(9); s.phase = 'evening'; s.cash = 300; s.posted = 4; s.filledN = 3;
  const t0 = E.tally(s);
  for (const id of ['kessi', 'weide', 'kuh', 'keller', 'ofen', 'huhn', 'huhn']) {
    const before = E.tally(s), r = A(s, { t: 'buy', id }), c = r.events[0].cost; s = r.state; const after = E.tally(s);
    assert.strictEqual(after.geld, before.geld - c, id); assert.strictEqual(after.hofTotal, before.hofTotal + c, id);
    assert.strictEqual(after.subtotal, before.subtotal, id); assert.strictEqual(after.score, before.score, id + ' is score-neutral');
  }
  assert.strictEqual(E.tally(s).score, t0.score); assert.strictEqual(E.tally(s).hofItems.filter(it => it.id === 'kuh')[0].lv, 3, 'a pending cow is on the Hof');
  const b = E.tally(s), r = A(s, { t: 'buy', id: 'heu' }), a = E.tally(r.state);
  assert.strictEqual(a.subtotal, b.subtotal - r.events[0].cost, 'hay is eaten, not owned');
});
t('stars and next-star math; no orders posted counts as 100%', () => {
  const [one, two, three] = E.TUNE.stars;
  assert.deepStrictEqual([E.TUNE.shake - 1, one - 1, one, two, three - 1, three, 9999].map(E.stars), [0, 0, 1, 2, 2, 3, 3]);
  const s = E.newRun(5); s.cows = []; s.cowsPending = []; s.posted = 0; s.filledN = 0;
  let ta = E.tally(s); assert.deepStrictEqual([ta.hofItems.length, ta.hofTotal, ta.fill.pct, ta.faktor], [0, 0, 100, 2]);
  const at = cash => { s.cash = cash; return E.tally(s); };
  ta = at(10); assert.strictEqual(ta.score, 20); assert.deepStrictEqual(ta.next, { stars: 1, need: one - 20 });
  ta = at(one / 2); assert.strictEqual(ta.stars, 1); assert.deepStrictEqual(ta.next, { stars: 2, need: two - one });
  ta = at(Math.ceil(two / 2)); assert.strictEqual(ta.stars, 2); assert.deepStrictEqual(ta.next, { stars: 3, need: three - ta.score });
  ta = at(three); assert.strictEqual(ta.stars, 3); assert.strictEqual(ta.next, null);
  s.cash = 101; s.posted = 3; s.filledN = 1; ta = E.tally(s); assert.strictEqual(ta.faktor, 1.33); assert.strictEqual(ta.fill.pct, 33);
  assert.strictEqual(ta.score, Math.round(101 * (1 + 1 / 3)), 'score uses the exact share, faktor is for display');
});
t('Einkommen counts sales and orders; a filled order counts for Ruf', () => {
  let s = toDay(E.newRun(3), 3); s = go(s);
  const o = s.orders[0]; o.items = [{ good: 'milch', uid: null }]; o.pay = 15;
  s.wagon = [{ uid: 'm1', good: 'milch', made: 3 }, { uid: 'm2', good: 'milch', made: 3 }];
  const e0 = s.earned; s = A(s, { t: 'fill', order: o.id, from: 'wagon', i: 0 }).state; assert.strictEqual(s.earned - e0, 15, 'v8.2: counted when filled'); s = A(s, { t: 'stock', i: 0 }).state; s = A(A(s, { t: 'close' }).state, { t: 'tip' }).state;
  assert.strictEqual(s.earned - e0, 15 + E.TUNE.ladders.milch[0]); assert.strictEqual(s.filledN, 1); assert.strictEqual(E.ruf(s), 100);
});
t('tutorial run: fixed seed and cans, two of Kilians Mutschli ready, the day-2 order, no rain early', () => {
  const s = E.newRun(77, { tutorial: true });
  assert.strictEqual(s.seed, E.TUNE.tutSeed); assert.strictEqual(s.cans.length, 4); assert.strictEqual(s.ready.length, 2); assert.ok(s.rain.every(d => d >= 5));
  assert.deepStrictEqual(E.newRun(5, { tutorial: true }), s);
  let t = go(s); t.cash = 100; t = evening(t); t = A(t, { t: 'buy', id: 'kuh' }).state; for (let k = 0; k < 3; k++) t = A(t, { t: 'buy', id: 'heu' }).state;
  const r = A(t, { t: 'nextDay' }); t = r.state;
  assert.strictEqual(t.cans.length, 3); assert.deepStrictEqual(r.events.find(e => e.type === 'order').goods, ['mutschli', 'mutschli', 'jung']);
  t = skipDay(t); assert.strictEqual(t.cans.length, 4);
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
        while (s.ready.length) s = A(s, { t: 'load', from: 'ready', i: 0 }).state;
        while (s.wagon.length && s.shelf.length < E.shelfCap(s)) s = A(s, { t: 'stock', i: 0 }).state;
        s = A(s, { t: 'close' }).state;
      } else if (s.phase === 'dusk') s = A(s, { t: 'tip' }).state;
      else s = A(s, { t: 'nextDay' }).state;
    }
    assert.ok(E.score(s) > 0);
  }
});
// ------------------------------------------------------------ v8: the garden (bible v8 §B, §J)
function garden(seed, o) { // make phase with an oven, n cans, eggs / apples on the ground (made today unless given)
  o = o || {}; let s = withCans(E.newRun(seed || 5), o.cans == null ? 2 : o.cans); s.lv.ofen = 1; s.hay = 14;
  s.eggs = (o.eggs || []).map((m, i) => ({ uid: 'e' + i, made: m == null ? s.day : m }));
  s.apples = (o.apples || []).map((m, i) => ({ uid: 'a' + i, made: m == null ? s.day : m }));
  return s;
}
const evs = (r, ty) => r.events.filter(e => e.type === ty);
t('oven: milk + egg bake a Zopf overnight onto the wagon (made tomorrow); slots clear; night order ate, baked, rot, dawn, egg, grew, cans', () => {
  let s = garden(5, { eggs: [null] }); s.hens = [{ name: 'Rosa', born: 1, paid: 8 }]; s.tree = 2;
  let r = A(s, { t: 'ovenIn', from: 'can', i: 0 }); assert.deepStrictEqual(pick(evs(r, 'ovenIn')[0]), { uid: 'k0', good: 'milch', slot: 'milch' }); s = r.state;
  assert.strictEqual(E.ovenRecipe(s), null); assert.deepStrictEqual(E.ovenNeeds(s), ['ei']);
  r = A(s, { t: 'ovenIn', from: 'nest' }); assert.deepStrictEqual(pick(evs(r, 'ovenIn')[0]), { uid: 'e0', good: 'ei', slot: 'ei' }); s = r.state;
  assert.strictEqual(E.ovenRecipe(s), null, 'v8.1: loaded is not chosen'); assert.deepStrictEqual(E.ovenOptions(s), ['zopf']); assert.deepStrictEqual(evs(r, 'ovenIn')[0].options, ['zopf']);
  assert.deepStrictEqual(E.ovenNeeds(s), []); assert.strictEqual(s.eggs.length, 0); assert.strictEqual(s.cans.length, 1);
  r = A(s, { t: 'ovenBake', good: 'zopf' }); assert.deepStrictEqual(r.events, [{ type: 'ovenChosen', good: 'zopf', price: 12, was: null, keeps: [] }]); s = r.state;
  assert.strictEqual(E.ovenRecipe(s), 'zopf');
  r = A(s, { t: 'close' }); assert.deepStrictEqual(r.state.oven.milch.uid, 'k0', 'close leaves the oven alone (milk does not sour by day)');
  assert.ok(!evs(r, 'sour').some(e => e.where === 'oven'));
  s = A(r.state, { t: 'tip' }).state; const d = s.day;
  r = A(s, { t: 'nextDay' });
  const b = evs(r, 'baked')[0]; assert.deepStrictEqual([b.good, b.used], ['zopf', { milch: 'k0', ei: 'e0', apfel: null }]);
  const w = r.state.wagon.find(i => i.uid === b.uid); assert.deepStrictEqual([w.good, w.made], ['zopf', d + 1]);
  assert.deepStrictEqual(r.state.oven, { milch: null, ei: null, apfel: null, order: [], bake: null });
  const ty = r.events.map(e => e.type), at = k => ty.indexOf(k);
  assert.ok(at('ate') < at('baked') && at('baked') < at('dawn') && at('dawn') < at('egg') && at('egg') < at('grew') && at('grew') < ty.findIndex(x => x === 'can' || x === 'dry' || x === 'hungry'), ty.join(' '));
});
function pick(e) { return { uid: e.uid, good: e.good, slot: e.slot }; }
t('oven: + an apple = Apfelwähe; its price is fixed (22) and ignores Sunday and rain; bakes keep 2 days, never go home', () => {
  let s = garden(6, { eggs: [null], apples: [null] });
  s = A(s, { t: 'ovenIn', from: 'ground' }).state; s = A(s, { t: 'ovenIn', from: 'can', i: 0 }).state; s = A(s, { t: 'ovenIn', from: 'nest' }).state;
  assert.strictEqual(E.ovenRecipe(s), null); assert.deepStrictEqual(E.ovenOptions(s), ['zopf', 'waehe']);
  s = A(s, { t: 'ovenBake', good: 'waehe' }).state; assert.strictEqual(E.ovenRecipe(s), 'waehe');
  const r = A(evening(s), { t: 'nextDay' }), b = evs(r, 'baked')[0];
  assert.deepStrictEqual([b.good, b.used], ['waehe', { milch: 'k0', ei: 'e0', apfel: 'a0' }]);
  const n = E.shelfCap(s), F = E.TUNE.fixed;
  for (const d of [3, 7, s.rain[0]]) { const L = E.ladders(s, d); assert.deepStrictEqual(L.waehe, Array(n).fill(F.waehe), 'day ' + d); assert.deepStrictEqual(L.zopf, Array(n).fill(F.zopf)); }
  assert.deepStrictEqual([F.zopf, F.waehe], [12, 22]);
  let t2 = go(r.state); t2.rain = [30, 31]; t2.day = 7; // a Sunday
  t2.wagon = [{ uid: 'z1', good: 'zopf', made: 7 }, { uid: 'z2', good: 'zopf', made: 7 }, { uid: 'w1', good: 'waehe', made: 7 }, { uid: 'w2', good: 'waehe', made: 6 }];
  assert.strictEqual(E.act(t2, { t: 'unload', i: 0 }).why, 'no home');
  assert.deepStrictEqual(E.stacks(t2).map(x => [x.good, x.n]), [['zopf', 2], ['waehe', 2]]);
  for (let i = 0; i < 2; i++) t2 = A(t2, { t: 'stock', i: 0 }).state;
  t2 = A(t2, { t: 'stock', i: 0 }).state;
  const c = A(t2, { t: 'close' });
  assert.deepStrictEqual(evs(c, 'sale').map(e => [e.good, e.price]), [['zopf', 12], ['zopf', 12], ['waehe', 22]]);
  assert.deepStrictEqual(evs(c, 'kitchen').map(e => [e.uid, e.good]), [['w2', 'waehe']], 'baked yesterday: kitchen tonight; baked today: keeps');
  assert.deepStrictEqual(c.state.wagon.map(i => i.uid), []);
  const o = E.findFill(t2, (E.openOrders(t2)[0] || {}).id); assert.ok(!o || ['zopf', 'waehe'].indexOf(E.goodOf(t2, o.from, o.ref) && E.goodOf(t2, o.from, o.ref).good) < 0, 'bakes are not in orders');
  for (const tier of ['early', 'mid', 'late']) E.TUNE.orderPool[tier].forEach(g => assert.ok(g.indexOf('zopf') < 0 && g.indexOf('waehe') < 0));
});
t('oven: incomplete = nothing bakes; the milk sours in the oven, egg and apple stay and age (rot where oven)', () => {
  let s = garden(7, { apples: [null] }); s = A(s, { t: 'ovenIn', from: 'can', i: 0 }).state; s = A(s, { t: 'ovenIn', from: 'ground' }).state;
  let r = A(evening(s), { t: 'nextDay' });
  assert.ok(!evs(r, 'baked').length); assert.deepStrictEqual(evs(r, 'sour').map(e => [e.uid, e.where]), [['k0', 'oven']]);
  assert.strictEqual(r.state.oven.milch, null); assert.strictEqual(r.state.oven.apfel.uid, 'a0'); assert.deepStrictEqual(r.state.oven.order, ['apfel']);
  s = r.state; const d0 = s.day - 1;
  while (s.day - d0 < E.TUNE.appleKeeps) { s = go(s); s.cans = []; r = A(evening(s), { t: 'nextDay' }); s = r.state; }
  assert.deepStrictEqual(evs(r, 'rot').map(e => [e.uid, e.good, e.where]), [['a0', 'apfel', 'oven']]); assert.strictEqual(s.oven.apfel, null);
  let e = garden(7, { eggs: [null] }); e = A(e, { t: 'ovenIn', from: 'nest' }).state; r = A(evening(e), { t: 'nextDay' });
  assert.ok(!evs(r, 'baked').length && !evs(r, 'sour').some(x => x.where === 'oven')); assert.strictEqual(r.state.oven.ei.uid, 'e0', 'an egg alone waits');
});
t('ovenIn: phase, no ofen, slot full, nothing, not milk; a can only in make, wagon milk also in the evening', () => {
  let s = garden(8, { eggs: [null, null], cans: 2 });
  assert.strictEqual(E.act(E.newRun(8), { t: 'ovenIn', from: 'nest' }).why, 'phase');
  const no = JSON.parse(JSON.stringify(s)); no.lv.ofen = 0; assert.strictEqual(E.act(no, { t: 'ovenIn', from: 'nest' }).why, 'no ofen');
  s.wagon = [{ uid: 'mu', good: 'mutschli', made: s.day }, { uid: 'wm', good: 'milch', made: s.day }];
  assert.strictEqual(E.act(s, { t: 'ovenIn', from: 'wagon', i: 0 }).why, 'not milk');
  assert.strictEqual(E.act(s, { t: 'ovenIn', from: 'ground' }).why, 'nothing');
  assert.strictEqual(E.act(s, { t: 'ovenIn', from: 'can', i: 5 }).why, 'nothing');
  s = A(s, { t: 'ovenIn', from: 'wagon', i: 1 }).state; assert.strictEqual(s.oven.milch.uid, 'wm'); assert.strictEqual(s.wagon.length, 1);
  assert.strictEqual(E.act(s, { t: 'ovenIn', from: 'can', i: 0 }).why, 'slot full');
  s = A(s, { t: 'ovenIn', from: 'nest' }).state; assert.strictEqual(E.act(s, { t: 'ovenIn', from: 'nest' }).why, 'slot full');
  let ev = garden(8, { cans: 1 }); ev.wagon = [{ uid: 'wm', good: 'milch', made: ev.day }]; ev.phase = 'evening';
  assert.strictEqual(E.act(ev, { t: 'ovenIn', from: 'can', i: 0 }).why, 'phase', 'cans only stand in the make phase');
  assert.ok(A(ev, { t: 'ovenIn', from: 'wagon', i: 0 }).ok);
});
t('ovenOut: LIFO back to where it came from (milk to the cans, egg to the nest, apple to the ground); a slot by name; milk stays in the evening', () => {
  let s = garden(9, { eggs: [null], apples: [null] });
  s = A(s, { t: 'ovenIn', from: 'can', i: 0 }).state; s = A(s, { t: 'ovenIn', from: 'nest' }).state; s = A(s, { t: 'ovenIn', from: 'ground' }).state;
  let r = A(s, { t: 'ovenOut' }); assert.deepStrictEqual([evs(r, 'ovenOut')[0].good, evs(r, 'ovenOut')[0].to], ['apfel', 'ground']); s = r.state; assert.strictEqual(s.apples[0].uid, 'a0');
  r = A(s, { t: 'ovenOut', slot: 'milch' }); assert.deepStrictEqual([evs(r, 'ovenOut')[0].uid, evs(r, 'ovenOut')[0].to], ['k0', 'cans']); s = r.state;
  assert.ok(s.cans.some(c => c.uid === 'k0')); assert.deepStrictEqual(s.oven.order, ['ei']);
  r = A(s, { t: 'ovenOut' }); assert.deepStrictEqual(evs(r, 'ovenOut')[0].to, 'nest'); s = r.state; assert.strictEqual(s.eggs[0].uid, 'e0');
  assert.strictEqual(E.act(s, { t: 'ovenOut' }).why, 'nothing');
  s = A(s, { t: 'ovenIn', from: 'can', i: 0 }).state; s = A(s, { t: 'ovenIn', from: 'nest' }).state;
  let e = A(A(s, { t: 'close' }).state, { t: 'tip' }).state;
  assert.strictEqual(E.act(e, { t: 'ovenOut', slot: 'milch' }).why, 'milk stays');
  r = A(e, { t: 'ovenOut' }); assert.strictEqual(evs(r, 'ovenOut')[0].good, 'ei', 'egg out in the evening is fine');
  assert.strictEqual(E.act(r.state, { t: 'ovenOut' }).why, 'milk stays');
});
t('ovenLoad (§J): one tap fills every free slot; missing names what is not there; Zopf still planned without an apple', () => {
  let s = garden(10, { eggs: [2, null], apples: [null] }); s.day = 3; s.eggs[0].made = 2; s.eggs[1].made = 3;
  let r = E.act(s, { t: 'ovenLoad' }); assert.ok(r.ok);
  assert.deepStrictEqual(evs(r, 'ovenIn').map(e => e.good), ['milch', 'ei', 'apfel']); assert.deepStrictEqual(r.missing, []);
  assert.strictEqual(r.state.oven.ei.uid, 'e0', 'the oldest egg'); assert.deepStrictEqual([r.recipe, r.options], [null, ['zopf', 'waehe']]); assert.strictEqual(r.state.cans.length, 1);
  assert.strictEqual(E.act(r.state, { t: 'ovenLoad' }).why, 'full');
  r = E.act(garden(10, { apples: [null] }), { t: 'ovenLoad' }); assert.ok(r.ok); assert.deepStrictEqual(r.missing, ['ei']); assert.deepStrictEqual(E.ovenNeeds(r.state), ['ei']);
  assert.deepStrictEqual(evs(r, 'ovenIn').map(e => e.good), ['milch', 'apfel']);
  r = E.act(garden(10, { eggs: [null] }), { t: 'ovenLoad' }); assert.ok(r.ok); assert.deepStrictEqual(r.missing, ['apfel']); assert.deepStrictEqual(E.ovenOptions(r.state), ['zopf']);
  r = E.act(garden(10, { cans: 0 }), { t: 'ovenLoad' }); assert.ok(!r.ok); assert.strictEqual(r.why, 'nothing'); assert.deepStrictEqual(r.missing, ['milch', 'ei', 'apfel']);
  let p = garden(10, { cans: 0, eggs: [null] }); p.oven.milch = { uid: 'x', made: p.day }; p.oven.order = ['milch'];
  r = E.act(p, { t: 'ovenLoad' }); assert.deepStrictEqual([r.ok, r.missing, r.options], [true, ['apfel'], ['zopf']], 'a filled slot is left alone');
  let ev = garden(10, { cans: 2, eggs: [null] }); ev.phase = 'evening'; ev.wagon = [{ uid: 'wm', good: 'milch', made: ev.day }];
  r = E.act(ev, { t: 'ovenLoad' }); assert.strictEqual(r.state.oven.milch.uid, 'wm', 'evening: wagon milk, never a can');
  assert.strictEqual(E.act(E.newRun(10), { t: 'ovenLoad' }).why, 'phase');
  const no = garden(10); no.lv.ofen = 0; assert.strictEqual(E.act(no, { t: 'ovenLoad' }).why, 'no ofen');
});
t('hens: need the oven, huhnCost each, at most 3 (Rosa, Fini, Gret); a new hen arrives at dawn and lays for sure that first morning; Hof line', () => {
  let s = E.newRun(11); s.phase = 'evening'; s.cash = 200; s.cans = [];
  assert.deepStrictEqual(E.act(s, { t: 'buy', id: 'huhn' }).why, 'req');
  let r = A(s, { t: 'buy', id: 'ofen' }); assert.deepStrictEqual([r.events[0].id, r.events[0].cost], ['ofen', E.TUNE.ups.ofen.costs[0]]); s = r.state;
  r = A(s, { t: 'buy', id: 'huhn' }); const hc = E.TUNE.huhnCost; assert.deepStrictEqual(pickB(r.events[0]), { id: 'huhn', name: 'Rosa', hens: 1, cost: hc }); s = r.state;
  assert.deepStrictEqual(s.hens[0], { name: 'Rosa', born: 2, paid: hc });
  r = A(s, { t: 'nextDay' });
  assert.deepStrictEqual(evs(r, 'henArrives').map(e => e.name), ['Rosa']); const eg = evs(r, 'egg'); assert.strictEqual(eg.length, 1); assert.strictEqual(eg[0].hen, 'Rosa');
  assert.deepStrictEqual(r.state.eggs, [{ uid: eg[0].uid, made: 2 }]);
  s = go(r.state); s = evening(s); s.cash = 200;
  s = A(s, { t: 'buy', id: 'huhn' }).state; s = A(s, { t: 'buy', id: 'huhn' }).state;
  assert.deepStrictEqual(s.hens.map(h => h.name), ['Rosa', 'Fini', 'Gret']);
  assert.strictEqual(E.act(s, { t: 'buy', id: 'huhn' }).why, 'max');
  const hl = E.tally(s).hofItems.filter(i => i.id === 'huhn' || i.id === 'ofen').map(i => [i.label, i.value]);
  assert.deepStrictEqual(hl, [['Ofen', E.TUNE.ups.ofen.costs[0]], ['3 Hühner', 3 * hc]]);
  r = A(s, { t: 'nextDay' }); assert.strictEqual(evs(r, 'egg').length, 1, 'never more than one egg a morning'); assert.strictEqual(evs(r, 'henArrives').length, 2);
});
function pickB(e) { return { id: e.id, name: e.name, hens: e.hens, cost: e.cost }; }
t('eggs: one roll a morning on its own stream, ~eggOdds by hen count; deterministic; rot after eggKeeps days in the nest', () => {
  const T = E.TUNE; let laid = [0, 0, 0], days = 0;
  for (let seed = 1; seed <= 60; seed++) for (let h = 1; h <= 3; h++) {
    let s = E.newRun(seed); s.phase = 'evening'; s.lv.ofen = 1; s.hay = 99; s.hens = T.henNames.slice(0, h).map(n => ({ name: n, born: 1, paid: 8 }));
    for (let d = 0; d < 10; d++) { const r = A(s, { t: 'nextDay' }); const n = evs(r, 'egg').length; assert.ok(n <= 1); laid[h - 1] += n; if (h === 1) days++; s = r.state; s.phase = 'evening'; s.cans = []; }
  }
  laid.forEach((n, i) => assert.ok(Math.abs(n / days - T.eggOdds[i]) < 0.08, 'hens ' + (i + 1) + ': ' + n / days));
  const a = E.newRun(3), b = E.newRun(3); for (const s of [a, b]) { s.phase = 'evening'; s.lv.ofen = 1; s.hens = [{ name: 'Rosa', born: 1 }]; }
  assert.deepStrictEqual(A(a, { t: 'nextDay' }).events, A(b, { t: 'nextDay' }).events, 'deterministic');
  let s = E.newRun(4); s.phase = 'evening'; s.eggs = [{ uid: 'e1', made: 1 }, { uid: 'e2', made: 2 }]; s.hay = 99;
  const rots = []; for (let d = 1; d <= T.eggKeeps + 1; d++) { const r = A(s, { t: 'nextDay' }); evs(r, 'rot').forEach(e => rots.push([r.state.day, e.uid, e.good, e.where])); s = r.state; s.phase = 'evening'; s.cans = []; }
  assert.deepStrictEqual(rots, [[1 + T.eggKeeps, 'e1', 'ei', 'nest'], [2 + T.eggKeeps, 'e2', 'ei', 'nest']]);
});
t('tree: starts with 2, +1 each dawn up to 5 (grew); shake drops all (make or evening); ground apples rot after appleKeeps', () => {
  const T = E.TUNE; let s = E.newRun(12); assert.strictEqual(s.tree, 2);
  assert.strictEqual(E.act(s, { t: 'shake' }).why, 'phase');
  s.phase = 'evening'; s.hay = 99; const grew = [];
  for (let d = 0; d < 5; d++) { const r = A(s, { t: 'nextDay' }); evs(r, 'grew').forEach(e => grew.push(e.tree)); s = r.state; s.phase = 'evening'; s.cans = []; }
  assert.deepStrictEqual(grew, [3, 4, 5], 'stops at treeMax'); assert.strictEqual(s.tree, T.treeMax);
  let r = A(s, { t: 'shake' }); const sh = evs(r, 'shaken')[0]; assert.strictEqual(sh.n, 5); assert.strictEqual(sh.uids.length, 5);
  s = r.state; assert.strictEqual(s.tree, 0); assert.ok(s.apples.every(a => a.made === s.day)); assert.strictEqual(E.act(s, { t: 'shake' }).why, 'nothing');
  const d0 = s.day; let rotN = 0, rotDay = 0;
  while (!rotN) { r = A(s, { t: 'nextDay' }); rotN = evs(r, 'rot').filter(e => e.good === 'apfel' && e.where === 'ground').length; s = r.state; rotDay = s.day; s.phase = 'evening'; s.cans = []; }
  assert.deepStrictEqual([rotN, rotDay - d0], [5, T.appleKeeps]); assert.strictEqual(s.apples.length, 0);
  s.phase = 'make'; assert.ok(A(s, { t: 'shake' }).ok, 'make phase too');
});
t('feed (v8.1): one apple per cow per day; next morning +1 can on top of her roll (a dry cow gives 1, the apple can is marked); hungry still wins; then cleared', () => {
  let found = 0;
  for (let seed = 1; seed <= 300 && found < 3; seed++) {
    const s = E.newRun(seed); s.phase = 'evening'; s.hay = 99; s.apples = [{ uid: 'a1', made: 1 }, { uid: 'a2', made: 1 }];
    const plain = A(s, { t: 'nextDay' }); if (!evs(plain, 'dry').some(e => e.cow === 0)) continue;
    found++;
    let r = A(s, { t: 'feed', cow: 0 }); assert.deepStrictEqual(r.events[0], { type: 'fed', cow: 0, name: s.cows[0].name, uid: 'a1' });
    assert.strictEqual(E.act(r.state, { t: 'feed', cow: 0 }).why, 'full'); assert.ok(A(r.state, { t: 'feed', cow: 1 }).ok, 'another cow may');
    const m = A(r.state, { t: 'nextDay' });
    assert.ok(!evs(m, 'dry').some(e => e.cow === 0)); assert.deepStrictEqual(evs(m, 'can').filter(e => e.cow === 0).map(e => !!e.apple), [true]);
    assert.ok(!m.state.cows[0].apple, 'cleared');
    const h = JSON.parse(JSON.stringify(r.state)); h.hay = 0; h.cows[0].hungry = 0; h.cows.forEach(c => { c.hungry = 0; });
    const hm = A(h, { t: 'nextDay' }); assert.ok(evs(hm, 'hungry').some(e => e.cow === 0), 'hungry wins over the apple');
  }
  assert.ok(found >= 3);
  let plus = 0;
  for (let seed = 1; seed <= 200 && plus < 5; seed++) { // a cow that gives 1 or 2 anyway gives one more
    const s = E.newRun(seed); s.phase = 'evening'; s.hay = 99; s.apples = [{ uid: 'a1', made: 1 }];
    const n0 = evs(A(s, { t: 'nextDay' }), 'can').filter(e => e.cow === 0).length; if (!n0) continue; plus++;
    const c = evs(A(A(s, { t: 'feed', cow: 0 }).state, { t: 'nextDay' }), 'can').filter(e => e.cow === 0);
    assert.strictEqual(c.length, n0 + E.TUNE.cowApple); assert.deepStrictEqual(c.map(e => !!e.apple), Array(n0).fill(false).concat([true]));
  }
  assert.strictEqual(plus, 5);
  const s = garden(13); assert.strictEqual(E.act(s, { t: 'feed', cow: 0 }).why, 'nothing'); s.apples = [{ uid: 'a', made: s.day }];
  assert.strictEqual(E.act(s, { t: 'feed', cow: 9 }).why, 'no cow'); assert.strictEqual(E.act(E.newRun(13), { t: 'feed', cow: 0 }).why, 'phase');
});
t('v8.1 ovenBake: loaded is not chosen; a tag commits; fails phase, no ofen, kind, not ready, no apple, chosen; another tag switches; an ingredient out drops it', () => {
  let s = garden(20, { eggs: [null], apples: [null] });
  assert.strictEqual(E.act(s, { t: 'ovenBake', good: 'zopf' }).why, 'not ready');
  assert.strictEqual(E.act(E.newRun(20), { t: 'ovenBake', good: 'zopf' }).why, 'phase');
  const no = JSON.parse(JSON.stringify(s)); no.lv.ofen = 0; assert.strictEqual(E.act(no, { t: 'ovenBake', good: 'zopf' }).why, 'no ofen');
  s = A(s, { t: 'ovenIn', from: 'can', i: 0 }).state; s = A(s, { t: 'ovenIn', from: 'nest' }).state;
  assert.strictEqual(E.act(s, { t: 'ovenBake', good: 'brot' }).why, 'kind');
  assert.strictEqual(E.act(s, { t: 'ovenBake', good: 'waehe' }).why, 'no apple');
  s = A(s, { t: 'ovenBake', good: 'zopf' }).state; assert.strictEqual(E.act(s, { t: 'ovenBake', good: 'zopf' }).why, 'chosen');
  let r = A(s, { t: 'ovenIn', from: 'ground' }); assert.deepStrictEqual([evs(r, 'ovenIn')[0].recipe, evs(r, 'ovenIn')[0].options], ['zopf', ['zopf', 'waehe']], 'an apple in keeps the Zopf choice');
  r = A(r.state, { t: 'ovenBake', good: 'waehe' }); assert.deepStrictEqual(r.events[0], { type: 'ovenChosen', good: 'waehe', price: 22, was: 'zopf', keeps: [] }); s = r.state;
  r = A(s, { t: 'ovenOut', slot: 'apfel' }); const o = evs(r, 'ovenOut')[0];
  assert.deepStrictEqual([o.recipe, o.options, o.unchosen], [null, ['zopf'], 'waehe'], 'apple out drops the Wähe'); assert.strictEqual(r.state.oven.bake, null);
  s = A(r.state, { t: 'ovenBake', good: 'zopf' }).state; r = A(s, { t: 'ovenOut', slot: 'ei' }); assert.strictEqual(evs(r, 'ovenOut')[0].unchosen, 'zopf');
  s = A(r.state, { t: 'ovenIn', from: 'nest' }).state; s.phase = 'evening'; assert.ok(A(s, { t: 'ovenBake', good: 'zopf' }).ok, 'evening too');
});
t('v8.1 no tag chosen = nothing bakes: milk + egg loaded, the milk sours (unbaked), the egg stays', () => {
  let s = garden(21, { eggs: [null] }); s = A(s, { t: 'ovenLoad' }).state; assert.deepStrictEqual(E.ovenOptions(s), ['zopf']);
  const r = A(evening(s), { t: 'nextDay' });
  assert.strictEqual(evs(r, 'baked').length, 0); assert.deepStrictEqual(evs(r, 'sour').filter(e => e.where === 'oven').map(e => [e.uid, e.unbaked]), [['k0', true]]);
  assert.strictEqual(r.state.oven.milch, null); assert.strictEqual(r.state.oven.ei.uid, 'e0'); assert.deepStrictEqual(r.state.oven.order, ['ei']);
});
t('v8.1 Zopf with an apple loaded: the Zopf bakes, the apple stays in its slot (baked.kept), ages there', () => {
  let s = garden(22, { eggs: [null], apples: [null] }); s = A(s, { t: 'ovenLoad' }).state;
  const r0 = A(s, { t: 'ovenBake', good: 'zopf' }); assert.deepStrictEqual(r0.events[0].keeps, ['apfel']);
  const r = A(evening(r0.state), { t: 'nextDay' }), b = evs(r, 'baked')[0];
  assert.deepStrictEqual([b.good, b.used, b.kept], ['zopf', { milch: 'k0', ei: 'e0', apfel: null }, { apfel: 'a0' }]);
  assert.deepStrictEqual(r.state.oven, { milch: null, ei: null, apfel: { uid: 'a0', made: s.day }, order: ['apfel'], bake: null });
});
t('v8.1 eggs basket: the nest holds eggMax (4); a full nest lays none (nestFull); basket{} puts one eier on the wagon at the fixed price, keeps 2 days, no home', () => {
  const T = E.TUNE; assert.strictEqual(T.eggMax, 4);
  let s = garden(23, { eggs: [null, null, null] });
  assert.strictEqual(E.act(s, { t: 'basket' }).why, 'not full'); assert.strictEqual(E.act(E.newRun(23), { t: 'basket' }).why, 'phase');
  let e = evening(s); e.hens = [{ name: 'Rosa', born: e.day + 1, paid: 10 }];
  let r = A(e, { t: 'nextDay' }); assert.deepStrictEqual(evs(r, 'egg').map(x => [x.eggs, x.full]), [[4, true]]); s = r.state;
  s.eggs.forEach(x => { x.made = s.day; }); // keep them fresh for the test
  s = evening(s); s.hens[0].born = s.day + 1; r = A(s, { t: 'nextDay' });
  assert.deepStrictEqual(evs(r, 'egg'), []); assert.deepStrictEqual(evs(r, 'nestFull').map(x => [x.hen, x.eggs]), [['Rosa', 4]]); s = go(r.state);
  s.oven.ei = { uid: 'eo', made: s.day }; s.oven.order = ['ei']; assert.strictEqual(E.act(s, { t: 'ovenOut' }).why, 'nest full');
  r = A(s, { t: 'basket' }); const k = evs(r, 'basket')[0];
  assert.deepStrictEqual([k.good, k.eggs.length, k.price, k.made, k.nest], ['eier', 4, T.fixed.eier, s.day, 0]); s = r.state;
  assert.strictEqual(s.eggs.length, 0); const w = s.wagon.find(x => x.uid === k.uid); assert.deepStrictEqual([w.good, w.made], ['eier', s.day]);
  assert.strictEqual(E.act(s, { t: 'unload', i: s.wagon.indexOf(w) }).why, 'no home');
  assert.deepStrictEqual(E.ladders(s, 7).eier, Array(E.shelfCap(s)).fill(T.fixed.eier), 'Sunday leaves it alone');
  assert.deepStrictEqual(E.stacks(s).find(x => x.good === 'eier').n, 1);
  let sh = A(s, { t: 'stock', i: s.wagon.indexOf(w) }).state; sh.rain = [30, 31];
  const c = A(sh, { t: 'close' }); assert.deepStrictEqual(evs(c, 'sale').filter(x => x.good === 'eier').map(x => x.price), [T.fixed.eier]);
  // unsold: keeps bakeKeeps days, then the kitchen
  let u = A(s, { t: 'close' }); assert.ok(!evs(u, 'kitchen').some(x => x.uid === k.uid)); u = A(A(u.state, { t: 'tip' }).state, { t: 'nextDay' }); u = go(u.state); u.cans = [];
  assert.deepStrictEqual(evs(A(u, { t: 'close' }), 'kitchen').filter(x => x.uid === k.uid).map(x => x.good), ['eier']);
  // in the evening the basket sells from tomorrow
  let v = garden(23, { eggs: [null, null, null, null] }); v = evening(v); const kv = evs(A(v, { t: 'basket' }), 'basket')[0]; assert.strictEqual(kv.made, v.day + 1);
  for (const tier of ['early', 'mid', 'late']) T.orderPool[tier].forEach(g => assert.ok(g.indexOf('eier') < 0));
});
t('v8.2 feedAtti: oldest ground apple, once a day (full), tip straight to cash in make and evening; phase, nothing', () => {
  let s = garden(24, { apples: [2, 1] }); s.day = 3; s.box = 5; const c1 = s.cash, e1 = s.earned;
  assert.strictEqual(E.act(E.newRun(24), { t: 'feedAtti' }).why, 'phase');
  let r = A(s, { t: 'feedAtti' }); assert.deepStrictEqual(r.events, [{ type: 'attiAte', uid: 'a1', tip: 2, n: 1, to: 'cash', cashAfter: c1 + 2 }]);
  assert.deepStrictEqual([r.state.cash, r.state.earned, r.state.box], [c1 + 2, e1 + 2, 5]);
  assert.deepStrictEqual(r.state.apples.map(a => a.uid), ['a0']); assert.strictEqual(E.act(r.state, { t: 'feedAtti' }).why, 'full');
  const cash = r.state.cash, t2 = A(A(r.state, { t: 'close' }).state, { t: 'tip' }); assert.strictEqual(evs(t2, 'tipped')[0].amount, 5); assert.strictEqual(t2.state.cash, cash + 5);
  let e = garden(24, { apples: [null] }); e.phase = 'evening'; e.day = 12; const c0 = e.cash;
  r = A(e, { t: 'feedAtti' }); assert.deepStrictEqual([r.events[0].to, r.events[0].tip, r.events[0].cashAfter, r.state.cash, r.state.box], ['cash', 3, c0 + 3, c0 + 3, 0]);
  assert.strictEqual(E.act(r.state, { t: 'feedAtti' }).why, 'nothing');
  e = r.state; e.apples = [{ uid: 'b', made: e.day }]; e = go(A(e, { t: 'nextDay' }).state); assert.ok(A(e, { t: 'feedAtti' }).ok, 'tomorrow again');
});
t('v8.1 the oven stays the better use of an egg: a basket pays less per egg than the Zopf adds over a can of milk', () => {
  const T = E.TUNE; assert.ok(T.fixed.eier / T.eggMax < T.fixed.zopf - T.ladders.mutschli[0], T.fixed.eier / T.eggMax + ' per egg');
});
t('a whole summer with the garden (oven, 3 hens, shake, ovenLoad, feed) never fails and is deterministic', () => {
  const run = seed => {
    let s = E.newRun(seed), bakes = 0, log = [];
    while (s.phase !== 'end') {
      if (s.phase === 'dawn') s = A(s, { t: 'go' }).state;
      else if (s.phase === 'make') {
        if (s.tree >= 3) s = A(s, { t: 'shake' }).state;
        if (s.lv.ofen && s.eggs.length && !s.oven.milch) { const r = E.act(s, { t: 'ovenLoad' }); if (r.ok) s = r.state; }
        if (E.ovenOptions(s).length && !E.ovenRecipe(s)) s = A(s, { t: 'ovenBake', good: E.ovenOptions(s).slice(-1)[0] }).state;
        if (s.eggs.length >= E.TUNE.eggMax) s = A(s, { t: 'basket' }).state;
        if (s.apples.length && s.attiDay !== s.day) s = A(s, { t: 'feedAtti' }).state;
        if (s.apples.length > 2) s = A(s, { t: 'feed', cow: 0 }).state;
        while (s.cans.length && s.kettles[0].used < E.kettleCap(s, 0)) s = A(s, { t: 'toKettle', can: 0 }).state;
        while (s.kettles[0].pending) s = A(s, { t: 'make', kind: 'mutschli' }).state;
        while (s.ready.length) s = A(s, { t: 'load', from: 'ready', i: 0 }).state;
        while (s.wagon.length && s.shelf.length < E.shelfCap(s)) s = A(s, { t: 'stock', i: s.wagon.length - 1 }).state;
        s = A(s, { t: 'close' }).state;
      } else if (s.phase === 'dusk') s = A(s, { t: 'tip' }).state;
      else {
        for (const id of ['heu', 'heu', 'heu', 'ofen', 'huhn']) if (E.canBuy(s, id).ok) s = A(s, { t: 'buy', id }).state;
        const r = A(s, { t: 'nextDay' }); bakes += evs(r, 'baked').length; log.push(r.events.length); s = r.state;
      }
    }
    return { score: E.score(s), bakes, log };
  };
  let any = 0; for (let seed = 1; seed <= 10; seed++) { const a = run(seed); assert.deepStrictEqual(run(seed), a); any += a.bakes; }
  assert.ok(any > 0, 'something baked');
});
t('day 1 of a real summer brings at least 3 cans; the tutorial keeps its scripted cans', () => {
  for (let seed = 1; seed <= 300; seed++) { const st = E.newRun(seed); assert.ok(st.cans.length >= E.TUNE.day1MinCans, 'seed ' + seed + ': ' + st.cans.length); }
});
console.log('econ: ' + n + ' tests passed');
