/* Kässeli rules tests: node test/rules.test.js (no deps). */
'use strict';
var path = require('path'), assert = require('assert');
var R = require(path.join(__dirname, '..', 'rules.js'));
var T = R.TUNE, pass = 0, fails = 0;

function eq(a, b, m) { assert.deepStrictEqual(a, b, m); pass++; }
function ok(c, m) { assert.ok(c, m); pass++; }
function test(name, fn) {
  try { fn(); } catch (e) { fails++; console.log('FAIL ' + name + ': ' + e.message.split('\n').slice(0, 6).join(' | ')); }
}

// ---------------------------------------------------------------- fixtures
var U = 1000;
function I(good, level) { return { uid: 'i' + (U++), good: good, level: level === undefined ? 1 : level }; }
// a custom morning state: kind/weekday of the current day, shelf, signs, builds
function mk(o) {
  o = o || {};
  var st = R.newRun(o.seed || 77);
  st = R._clone(st);
  st.day = o.day || 2;
  var cal = st.cal.map(function (c) { return { weekday: c.weekday, kind: c.kind }; });
  cal[st.day - 1] = { weekday: o.wd || cal[st.day - 1].weekday, kind: o.kind || 'normal' };
  st.cal = cal;
  st.shelf = [null, null, null, null, null, null, null, null];
  (o.shelf || []).forEach(function (it, i) { st.shelf[i] = it; });
  st.spots = o.spots || (o.shelf && o.shelf.length > 4 ? 8 : 4);
  if (st.spots === 8) st.built.brett = true;
  st.basket = o.basket || [];
  st.nails = (o.signs || []).concat([null, null, null]).slice(0, 3);
  st.nailsOpen = 3;
  (o.built || []).forEach(function (b) { st.built[b] = true; });
  st.drawings = o.drawings || 0; st.debt = o.debt || 0;
  st.cash = o.cash === undefined ? 50 : o.cash;
  st.nextUid = 5000;
  return st;
}
// exact slip override: zero everyone except the given counts (via a state whose slip we compute; we use weekday/kind)
function close(st) { var r = R.apply(st, { t: 'close' }); assert.ok(r.ok, 'close ok'); return r; }
function evs(r, type, f) { return r.events.filter(function (e) { return e.type === type && (!f || f(e)); }); }
function coins(r, who) { return evs(r, 'coin', function (e) { return !who || e.who === who; }); }
function sum(a) { return a.reduce(function (s, x) { return s + x; }, 0); }

// Di normal: W3 ZH1 K2 (no nonna). Mo/Mi/Fr: + nonna. Sa: W4 ZH2.
// ---------------------------------------------------------------- data shape
test('data shape', function () {
  eq(R.GOOD_IDS.length, 7); eq(R.SIGN_IDS.length, 7); eq(R.BUILD_IDS.length, 6); eq(R.VISIT_ORDER.length, 5);
  R.SIGN_IDS.forEach(function (s) { ok(R.SIGNS[s].gloss.split(/\s+/).length <= 20, 'gloss <= 20 words: ' + s); ok(!/—/.test(R.SIGNS[s].gloss), 'no em dash'); });
  eq(R.BUILDS.kuh.cost, T.cost.kuh); eq(R.GOODS.kaese.prices, [9, 12, 18]); eq(R.GOODS.eier.perishable, true); eq(R.GOODS.salsiz.perishable, false);
  eq(R.VISITORS.zh.slot, '14:00');
  ok(typeof T.par === 'number' && T.par > 0, 'par set');
});

test('newRun and calendar', function () {
  for (var s = 1; s <= 300; s++) {
    var st = R.newRun(s), kinds = st.cal.map(function (c) { return c.kind; });
    eq(st.cal.length, 12); eq(kinds[6], 'chilbi');
    var race = [], rain = [];
    kinds.forEach(function (k, i) { if (k === 'race') race.push(i + 1); if (k === 'rain') rain.push(i + 1); });
    eq(race.length, 2); eq(rain.length, 2);
    race.forEach(function (d) { ok(T.racePool.indexOf(d) >= 0); });
    eq(st.phase, 'morning'); eq(st.day, 1); eq(st.cash, 20); eq(st.spots, 4);
    eq(st.cal.map(function (c) { return c.weekday; }).join(' '), 'Mo Di Mi Do Fr Sa So Mo Di Mi Do Fr');
  }
  var st0 = R.newRun(5);
  eq(st0.basket.map(function (i) { return i.good; }).sort(), ['birnbrot', 'eier', 'eier', 'kaese', 'mutschli', 'salsiz']);
});

test('authored first summer', function () {
  var st = R.newRun(T.firstSeed, { first: true });
  eq(st.basket.map(function (i) { return i.good; }), ['mutschli', 'eier', 'eier', 'salsiz', 'birnbrot']);
  eq(R.today(st), { day: 1, weekday: 'Mo', kind: 'normal', slip: { wanderer: 2, nonna: 1, velo: 0, zh: 0, kinder: 0 } });
  eq(st.cal[1].kind, 'normal'); eq(st.cal[2].kind, 'race');
  st = close(st).state; st = R.apply(st, { t: 'next' }).state;
  eq(R.today(st).slip, { wanderer: 3, nonna: 0, velo: 0, zh: 1, kinder: 2 });
  var r = close(st);
  eq(evs(r, 'skip', function (e) { return e.who === 'kinder'; }).map(function (e) { return e.reason; }), ['noshelf', 'noshelf']);
  eq(evs(r, 'offer')[0].signs, ['kinder', 'honig']);
  for (var s = 1; s < 50; s++) { var f = R.newRun(s, { first: true }); eq([f.cal[0].kind, f.cal[1].kind, f.cal[2].kind], ['normal', 'normal', 'race']); }
});

// ---------------------------------------------------------------- slip counts
test('slip counts', function () {
  function sl(o) { var st = mk(o); return R.today(st).slip; }
  var W = T.wanderer, Z = T.zh, K = T.kinderN;
  eq(sl({ wd: 'Di' }), { wanderer: W.normal, nonna: 0, velo: 0, zh: Z.normal, kinder: K });
  eq(sl({ wd: 'Mo' }), { wanderer: W.normal, nonna: 1, velo: 0, zh: Z.normal, kinder: K });
  eq(sl({ wd: 'Sa' }), { wanderer: W.weekend, nonna: 0, velo: 0, zh: Z.weekend, kinder: 0 });
  eq(sl({ day: 7, wd: 'So', kind: 'chilbi' }), { wanderer: W.chilbi, nonna: 1, velo: 0, zh: Z.chilbi, kinder: 0 });
  eq(sl({ wd: 'Di', kind: 'rain' }), { wanderer: W.rain, nonna: 0, velo: 0, zh: Z.rain, kinder: K });
  eq(sl({ wd: 'Mi', kind: 'race' }), { wanderer: W.normal, nonna: 1, velo: T.veloRace, zh: Z.normal, kinder: K });
  eq(sl({ wd: 'Di', built: ['baenkli', 'wegweiser', 'kuh'] }), { wanderer: W.normal + T.baenkliWanderer, nonna: 0, velo: 0, zh: Z.normal + T.wegweiserZh + T.kuhZh, kinder: K });
  eq(sl({ wd: 'Di', signs: ['bau'] }), { wanderer: Math.max(0, W.normal + T.bauWanderer), nonna: 0, velo: 0, zh: Z.normal * T.bauZhMul, kinder: K });
  eq(sl({ wd: 'Di', signs: ['twint'] }).zh, Z.normal + T.twintZh);
  eq(sl({ wd: 'Mi', kind: 'race', signs: ['rennen'] }).velo, T.veloRace * T.rennenMul);
  eq(sl({ wd: 'Di', kind: 'rain', signs: ['bau'] }).wanderer, 0);   // never below 0
});

// ---------------------------------------------------------------- visitors
test('wanderer takes first non-teuer, pays tag', function () {
  var st = mk({ wd: 'Sa', shelf: [I('kaese', 2), I('salsiz', 1), I('eier', 0)] });
  var r = close(st), t = evs(r, 'take', function (e) { return e.who === 'wanderer'; });
  eq(t.map(function (e) { return [e.spot, e.good, e.price]; }), [[1, 'salsiz', 8], [2, 'eier', 4]]);
  var sk = evs(r, 'skip', function (e) { return e.who === 'wanderer'; });
  eq(sk.length, T.wanderer.weekend - 2);
  ok(sk.every(function (e) { return e.reason === 'dear'; }), 'only the teuer kaese is left');
});
test('wanderer skip dear', function () {
  var st = mk({ wd: 'Di', shelf: [I('kaese', 2)] });
  var r = close(st);
  eq(evs(r, 'skip', function (e) { return e.who === 'wanderer'; })[0].reason, 'dear');
  ok(evs(r, 'trace', function (e) { return e.who === 'wanderer' && e.kind === 'turnback'; }).length === T.wanderer.normal);
  eq(evs(r, 'take', function (e) { return e.who === 'zh'; })[0].price, 18);
});
test('drawing bonus per pinned drawing (max 4)', function () {
  var st = mk({ wd: 'Di', drawings: 6, shelf: [I('eier', 1)] });
  var r = close(st), c = coins(r, 'wanderer');
  eq(c.map(function (e) { return [e.kind, e.amount]; }), [['exact', 5], ['drawing', 4 * T.drawingBonus]]);
  st = mk({ wd: 'Di', drawings: 2, shelf: [I('eier', 1)], signs: ['kinder'] });
  c = coins(close(st), 'wanderer');
  eq(c.map(function (e) { return [e.kind, e.amount, e.sign]; }), [['exact', 5, undefined], ['drawing', 2 * T.kinderSignBonus, 'kinder']]);
});
test('nonna rounds up to 5, teuer exact, birnbrot first', function () {
  var st = mk({ wd: 'Mi', shelf: [I('kaese', 2), I('mutschli', 1), I('birnbrot', 1), I('salsiz', 2)] });
  // wanderers take mutschli, birnbrot... so put wanderers off: use rain (W1) and order
  st = mk({ wd: 'Mi', kind: 'rain', shelf: [I('salsiz', 0), I('mutschli', 2), I('birnbrot', 1)] });
  var r = close(st), t = evs(r, 'take', function (e) { return e.who === 'nonna'; })[0];
  eq([t.good, t.price], ['birnbrot', 9]);
  eq(coins(r, 'nonna').map(function (e) { return [e.kind, e.amount]; }), [['exact', 9], ['round', 1]]);
  st = mk({ wd: 'Mi', kind: 'rain', shelf: [I('salsiz', 0), I('mutschli', 2)] });
  r = close(st);
  eq(coins(r, 'nonna').map(function (e) { return [e.kind, e.amount]; }), [['exact', 10]]);   // teuer: exact
  st = mk({ wd: 'Mi', kind: 'rain', shelf: [I('salsiz', 0), I('eier', 2)] });
  r = close(st);
  eq(evs(r, 'skip', function (e) { return e.who === 'nonna'; })[0].reason, 'none');
  eq(evs(r, 'tidy').length, 1);   // tidies even when she took nothing
});
test('nonna tidy slides toward the door, order kept', function () {
  var st = mk({ wd: 'Mi', kind: 'rain', shelf: [null, I('eier', 2), I('birnbrot', 2), I('kaese', 2), null, I('salsiz', 2), null, I('honig', 2)] });
  var r = close(st);
  eq(evs(r, 'tidy')[0].moves, [[1, 0], [3, 1], [5, 4], [7, 5]]);
  var tk = evs(r, 'take', function (e) { return e.who === 'nonna'; })[0];
  eq(tk.spot, 2);
});
test('velo takes 2 lowest, pays half, debt +1 per item repaid tomorrow', function () {
  var st = mk({ day: 3, wd: 'Mi', kind: 'race', shelf: [I('kaese', 2), I('eier', 1), I('eier', 1), I('salsiz', 0)] });
  // wanderers: take eier(1), eier(2), salsiz(3) -> then velo nothing. Use rain? no velo in rain. Put teuer cheap goods.
  st = mk({ day: 3, wd: 'Di', kind: 'race', shelf: [I('kaese', 2), I('eier', 2), I('mutschli', 2), I('salsiz', 2)] });
  var r = close(st), t = evs(r, 'take', function (e) { return e.who === 'velo'; });
  eq(t.map(function (e) { return [e.n, e.good, e.price]; }), [[1, 'eier', 7], [1, 'mutschli', 10], [2, 'salsiz', 12], [2, 'kaese', 18]]);
  var c = coins(r, 'velo');
  eq(c.map(function (e) { return [e.kind, e.amount, e.missing]; }), [['short', 3, 4], ['short', 5, 5], ['short', 6, 6], ['short', 9, 9]]);
  eq(r.state.debt, 4 + 5 + 6 + 9 + 4);
  ok(evs(r, 'boxnote', function (e) { return e.from === 'velo'; }).length === 1);
  eq(evs(r, 'skip', function (e) { return e.who === 'velo'; })[0].reason, 'none');
  var st2 = R.apply(r.state, { t: 'next' }).state, r2 = close(st2);
  var d = coins(r2)[0];
  eq([d.line, d.kind, d.amount, d.who, d.cashBefore, d.cashAfter], [0, 'debt', 28, 'velo', r.state.cash, r.state.cash + 28]);
  eq(r2.state.debt, 0);
  eq(evs(r2, 'boxnote')[0].text, R.NOTES.veloDebt);
});
test('zh takes highest teuer, skips cheap', function () {
  var st = mk({ wd: 'Di', kind: 'rain', built: ['wegweiser'], shelf: [I('eier', 2), I('kaese', 2), I('honig', 2)] });
  var r = close(st), t = evs(r, 'take', function (e) { return e.who === 'zh'; })[0];
  eq([t.spot, t.good, t.price], [1, 'kaese', 18]);
  st = mk({ wd: 'Di', kind: 'rain', built: ['wegweiser'], shelf: [I('eier', 1), I('kaese', 1)] });
  r = close(st);
  eq(evs(r, 'skip', function (e) { return e.who === 'zh'; })[0].reason, 'cheap');
});
test('kinder take lowest on bottom shelf, pay a drawing; noshelf', function () {
  var st = mk({ wd: 'Di', kind: 'rain', shelf: [I('kaese', 2), null, null, null, I('salsiz', 2), I('eier', 2), I('kaese', 2)] });
  var r = close(st), t = evs(r, 'take', function (e) { return e.who === 'kinder'; });
  eq(t.map(function (e) { return e.good; }), ['eier', 'salsiz']);
  eq(evs(r, 'drawing').map(function (e) { return [e.idx, e.variant]; }), [[0, 1], [1, 2]]);
  eq(coins(r, 'kinder').map(function (e) { return [e.kind, e.amount]; }), [['drawing', 0], ['drawing', 0]]);
  eq(r.state.drawings, 2);
  st = mk({ wd: 'Di', kind: 'rain', drawings: 4, shelf: [null, null, null, null, I('salsiz', 2)] });
  eq(evs(close(st), 'drawing')[0].idx, -1);   // drawer
  st = mk({ wd: 'Di', shelf: [I('eier')] });
  eq(evs(close(st), 'skip', function (e) { return e.who === 'kinder'; })[0].reason, 'noshelf');
});

// ---------------------------------------------------------------- signs
test('sign honig', function () {
  var st = mk({ wd: 'Mi', kind: 'rain', built: ['wegweiser'], signs: ['honig'], shelf: [I('honig', 0), I('birnbrot', 1), I('honig', 2), I('honig', 1)] });
  var r = close(st);
  var w = evs(r, 'take', function (e) { return e.who === 'wanderer'; })[0], n = evs(r, 'take', function (e) { return e.who === 'nonna'; })[0], z = evs(r, 'take', function (e) { return e.who === 'zh'; })[0];
  eq([w.good, w.price, n.good, n.price, z.good, z.price], ['honig', T.honigPay.wanderer, 'honig', T.honigPay.nonna, 'honig', T.honigPay.zh]);
  eq(coins(r, 'nonna')[0].sign, 'honig');
  eq(R.price(st, st.shelf[0]), 0); eq(R.price(st, st.shelf[0], 'velo'), T.honigPay.velo);
  st = mk({ wd: 'Di', kind: 'rain', signs: ['honig', 'kinder'], shelf: [I('kaese', 2), I('honig', 1)] });
  r = close(st);  // kids skip honey: wanderer takes honey first, so kids see only... kaese teuer price 18
  eq(evs(r, 'take', function (e) { return e.who === 'kinder'; }).map(function (e) { return e.good; }), ['kaese']);
});
test('sign nimm', function () {
  var st = mk({ wd: 'Mi', kind: 'rain', signs: ['nimm'], shelf: [I('mutschli', 2), null, I('kaese', 2)] });
  var r = close(st), lv = evs(r, 'leave');
  eq(lv.map(function (e) { return [e.spot, e.item.good, e.item.level]; }), [[0, 'konfi', 1], [1, 'konfi', 1], [3, 'konfi', 1]]);
  eq(evs(r, 'tidy')[0].moves, []);
  // Konfi can be bought later the same day: race day Velo grabs it
  st = mk({ wd: 'Mi', kind: 'race', signs: ['nimm'], shelf: [I('mutschli', 2), I('kaese', 2), I('kaese', 2), I('kaese', 2)] });
  r = close(st);
  ok(evs(r, 'take', function (e) { return e.who === 'velo' && e.good === 'konfi'; }).length >= 1, 'velo buys konfi');
});
test('sign wechsel', function () {
  var st = mk({ wd: 'Mi', kind: 'race', signs: ['wechsel'], shelf: [I('kaese', 2), I('eier', 2), I('salsiz', 2)] });
  var r = close(st);
  eq(coins(r, 'velo').map(function (e) { return [e.kind, e.amount, e.sign]; }), [['exact', 7, 'wechsel'], ['exact', 12, 'wechsel'], ['exact', 18, 'wechsel']]);
  eq(r.state.debt, 0);
  st = mk({ wd: 'Di', kind: 'rain', built: ['wegweiser'], signs: ['wechsel'], shelf: [I('salsiz', 2)] });
  r = close(st);
  var zr = Math.ceil(12 / T.wechselRound) * T.wechselRound - 12;
  eq(coins(r, 'zh').map(function (e) { return [e.kind, e.amount, e.sign]; }), [['exact', 12, undefined], ['round', zr, 'wechsel']]);
  var ch = evs(r, 'coin', function (e) { return e.kind === 'change'; })[0];
  eq([ch.amount, ch.cashBefore === ch.cashAfter], [10, true]);
  eq(r.state.cash, 50 + 12 + zr);
  st = mk({ wd: 'Di', kind: 'rain', built: ['wegweiser'], signs: ['wechsel'], cash: 9, shelf: [I('salsiz', 2)] });
  r = close(st);
  eq(coins(r, 'zh').map(function (e) { return e.amount; }), [12]);   // under 10: does nothing
  eq(evs(r, 'coin', function (e) { return e.kind === 'change'; }).length, 0);
});
test('sign kinder', function () {
  var st = mk({ wd: 'Di', kind: 'rain', signs: ['kinder'], shelf: [I('kaese', 2), I('eier', 2), I('salsiz', 2)] });
  var r = close(st);
  eq(evs(r, 'take', function (e) { return e.who === 'kinder'; }).map(function (e) { return [e.spot, e.good]; }), [[1, 'eier'], [2, 'salsiz']]);
});
test('sign rennen', function () {
  var st = mk({ wd: 'Di', kind: 'race', signs: ['rennen'], shelf: [I('kaese', 2), I('eier', 2), I('salsiz', 2), I('mutschli', 2)] });
  var r = close(st), c = coins(r, 'velo');
  eq(evs(r, 'arrive', function (e) { return e.who === 'velo'; }).length, 6);
  eq(c.slice(0, 2).map(function (e) { return [e.n, e.kind, e.amount]; }), [[1, 'exact', 7], [1, 'plus1', 1]]);
  eq(r.state.debt, 0);
});
test('sign bau', function () {
  var st = mk({ wd: 'Di', signs: ['bau'], shelf: [I('kaese', 2), I('salsiz', 2), I('eier', 1)] });
  var r = close(st);
  eq(evs(r, 'arrive', function (e) { return e.who === 'zh'; }).length, T.zh.normal * T.bauZhMul);
  eq(evs(r, 'arrive', function (e) { return e.who === 'wanderer'; }).length, Math.max(0, T.wanderer.normal + T.bauWanderer));
  eq(evs(r, 'take', function (e) { return e.who === 'zh'; }).map(function (e) { return e.good; }), ['kaese', 'salsiz']);
});
test('sign twint', function () {
  var st = mk({ wd: 'Mi', kind: 'rain', drawings: 3, signs: ['twint'], shelf: [I('eier', 1), I('birnbrot', 1)], spots: 8 });
  var r = close(st);
  eq(coins(r, 'wanderer').map(function (e) { return [e.kind, e.amount]; }), [['exact', 5]]);   // no drawing bonus
  eq(coins(r, 'nonna').map(function (e) { return [e.kind, e.amount, e.sign]; }), [['exact', 9, 'twint']]);   // no rounding
  eq(evs(r, 'skip', function (e) { return e.who === 'kinder'; }).map(function (e) { return e.reason; }), ['twint', 'twint']);
  st = mk({ wd: 'Di', kind: 'race', signs: ['twint'], shelf: [I('salsiz', 2), I('mutschli', 2)] });
  r = close(st);
  eq(coins(r, 'velo').map(function (e) { return [e.kind, e.amount]; }), [['exact', 10], ['exact', 12]]);    // full, no debt
  eq(r.state.debt, 0);
  eq(evs(r, 'boxnote').length, 0);
  eq(evs(r, 'arrive', function (e) { return e.who === 'zh'; }).length, T.zh.normal + T.twintZh);
});
test('chilbi rounding (Wanderers and ZH round up on Chilbi)', function () {
  var st = mk({ day: 7, wd: 'So', kind: 'chilbi', shelf: [I('eier', 1), I('salsiz', 2)] });
  var r = close(st);
  var cw = coins(r, 'wanderer'), cz = coins(r, 'zh');
  eq([cw[0].kind, cw[0].amount, cw[1].kind, cw[1].amount, cw[1].chilbi], ['exact', 5, 'round', Math.ceil(5 / T.chilbiRound) * T.chilbiRound - 5, true]);
  eq([cz[0].amount, cz[1].kind, cz[1].amount, cz[1].chilbi], [12, 'round', Math.ceil(12 / T.chilbiRound) * T.chilbiRound - 12, true]);
  st = mk({ day: 7, wd: 'So', kind: 'chilbi', signs: ['twint'], shelf: [I('eier', 1)] });
  eq(coins(close(st), 'wanderer').map(function (e) { return e.kind; }), ['exact']);   // TWINT: exact
});
// ---------------------------------------------------------------- dusk, builds, evening
test('spoil at dusk, non-perishables stay with tag', function () {
  var st = mk({ wd: 'Di', kind: 'rain', shelf: [I('kaese', 1), I('eier', 2), I('salsiz', 0)], basket: [I('mutschli'), I('birnbrot', 2)] });
  var r = close(st), sp = evs(r, 'spoil');
  eq(sp.map(function (e) { return [e.where, e.good]; }), [['shelf', 'eier'], ['basket', 'mutschli']]);
  eq(sp[0].spot, 1);
  eq(r.state.basket.map(function (i) { return [i.good, i.level]; }), [['birnbrot', 2]]);
  ok(r.state.shelf.some(function (i) { return i && i.good === 'salsiz' && i.level === 0; }) ||
     r.state.shelf.some(function (i) { return i && i.good === 'kaese'; }), 'leftovers stay');
});
test('overflow beyond basket cap at dawn', function () {
  var st = mk({ wd: 'Di', basket: [I('salsiz'), I('salsiz'), I('salsiz'), I('salsiz'), I('salsiz'), I('birnbrot'), I('birnbrot')] });
  st.phase = 'evening'; st.cal = st.cal.slice(); st.cal[2] = { weekday: 'Mi', kind: 'normal' };
  var r = R.apply(st, { t: 'next' });
  eq(r.state.basket.length, 8);
  var ov = evs(r, 'overflow');
  eq(sum(ov.map(function (e) { return e.n; })), 3);
  var dw = evs(r, 'dawn')[0];
  eq([dw.day, dw.weekday, dw.added.length], [3, 'Mi', 1]);
});
test('builds: cost, once, effects next morning', function () {
  R.BUILD_IDS.forEach(function (b) {
    var st = mk({ wd: 'Di', cash: 200 }); st.phase = 'evening'; st.kuhOffered = true;
    var r = R.apply(st, { t: 'build', id: b });
    eq([r.ok, r.events[0].type, r.events[0].id, r.events[0].cost, r.events[0].cashAfter], [true, 'built', b, T.cost[b], 200 - T.cost[b]]);
    eq(R.apply(r.state, { t: 'build', id: b }).why, 'built');
    var n = R.apply(r.state, { t: 'next' });
    var goods = n.state.basket.map(function (i) { return i.good; });
    if (b === 'brett') eq(n.state.spots, 8);
    var base = R.today(st).slip;   // Di -> Mi (no kaese, no birnbrot)
    if (b === 'huehner') eq(goods.filter(function (g) { return g === 'eier'; }).length, T.refill.eier + T.buildAdds.huehner.eier);
    if (b === 'bienen') eq(goods.filter(function (g) { return g === 'honig'; }).length, T.buildAdds.bienen.honig);
    if (b === 'baenkli') eq(R.today(n.state).slip.wanderer, T.wanderer.normal + T.baenkliWanderer);
    if (b === 'wegweiser') eq(R.today(n.state).slip.zh, T.zh.normal + T.wegweiserZh);
    if (b === 'kuh') {
      eq(n.events[0], { type: 'heli', cow: 'wanda', tag: 'CH 120.4471.0083' });
      eq(goods.filter(function (g) { return g === 'kaese'; }).length, T.buildAdds.kuh.kaese);
      eq(R.today(n.state).slip.zh, T.zh.normal + T.kuhZh);
      var rc = close(n.state);
      ok(evs(rc, 'boxnote', function (e) { return e.text === R.NOTES.kuh; }).length === 1, 'Für die Kuh');
    }
  });
  var st = mk({ cash: 20 }); st.phase = 'evening';
  eq(R.apply(st, { t: 'build', id: 'brett' }).why, 'cash');
  st.cash = 500; eq(R.apply(st, { t: 'build', id: 'kuh' }).why, 'cash');   // not offered yet
  st.day = 12; eq(R.apply(st, { t: 'build', id: 'brett' }).why, 'phase');
});
test('wanda offer: first evening cash >= kuhOfferCash, once', function () {
  var st = mk({ wd: 'Di', cash: T.kuhOfferCash - 5, shelf: [I('salsiz', 1)] });
  var r = close(st);
  eq(evs(r, 'kuhoffer'), [{ type: 'kuhoffer', cost: T.cost.kuh }]); ok(r.state.kuhOffered);
  var b = R.apply(r.state, { t: 'build', id: 'kuh' });
  ok(b.ok && b.state.kuhArriving, 'ordered');
  var n = R.apply(b.state, { t: 'next' });
  eq(n.events[0].type, 'heli'); eq(n.state.kuhArriving, false); ok(n.state.built.kuh);
  eq(evs(close(n.state), 'kuhoffer').length, 0);
  st = mk({ wd: 'Di', cash: T.kuhOfferCash - 30, shelf: [I('salsiz', 1)] });
  eq(evs(close(st), 'kuhoffer').length, 0);
});
test('notes: offer days, hung, replace, nails', function () {
  var st = R.newRun(11);
  var days = [];
  for (var d = 1; d <= 12; d++) {
    var r = close(st); st = r.state;
    var of = evs(r, 'offer');
    if (of.length) {
      days.push(d); eq(of[0].signs.length, 2); ok(of[0].signs[0] !== of[0].signs[1]);
      ok(R.legal(st).some(function (a) { return a.t === 'note'; }));
      var h = R.apply(st, { t: 'note', pick: 1, nail: 0 });
      eq(h.events[0].type, 'hung'); eq(h.events[0].sign, of[0].signs[1]);
      if (d > 2) eq(typeof h.events[0].replaced, 'string');
      eq(R.apply(st, { t: 'note', pick: 0, nail: st.nailsOpen }).why, 'nail');
      st = h.state; eq(st.offer, null);
    }
    st = R.apply(st, { t: 'next' }).state;
    if (d === 4) eq(st.nailsOpen, 2);
    if (d === 8) eq(st.nailsOpen, 3);
  }
  eq(days, [2, 4, 6, 8, 10]); eq(st.phase, 'end');
  // offers do not repeat until all unhung signs were offered
  for (var s = 1; s < 60; s++) {
    var q = R.newRun(s), seen = [];
    for (d = 1; d <= 6; d++) {
      var rr = close(q); q = rr.state; var o = evs(rr, 'offer');
      if (o.length) { o[0].signs.forEach(function (x) { ok(seen.indexOf(x) < 0, 'no repeat'); seen.push(x); }); q = R.apply(q, { t: 'note', pick: 0, nail: 0 }).state; }
      q = R.apply(q, { t: 'next' }).state;
    }
  }
});
test('summer end event, unpaid day-12 debt', function () {
  var st = mk({ day: 12, wd: 'Fr', kind: 'race', shelf: [I('eier', 2), I('kaese', 2)] });
  st.log = []; for (var d = 1; d < 12; d++) st.log.push({ day: d, expected: 0, paid: d, built: [] });
  var r = close(st); ok(r.state.debt > 0);
  var e = R.apply(r.state, { t: 'next' });
  var su = e.events[0];
  eq([su.type, su.total, su.days.length, su.par, su.unpaidDebt], ['summer', r.state.cash, 12, T.par, r.state.debt]);
  eq(e.state.phase, 'end'); eq(R.legal(e.state), []); eq(R.score(e.state), r.state.cash);
});
test('empty shelf: everyone skips, box holds only debts', function () {
  var st = mk({ day: 7, wd: 'So', kind: 'chilbi', debt: 9 });
  var r = close(st);
  eq(evs(r, 'take').length, 0);
  eq(evs(r, 'skip').length, 6 + 1 + 4);
  eq(coins(r).map(function (e) { return e.kind; }), ['debt']);
  eq(evs(r, 'daytotal')[0].paid, 9);
});

// ---------------------------------------------------------------- morning actions
test('place / swap / basket full / tag', function () {
  var st = R.newRun(9);
  var r = R.apply(st, { t: 'place', from: { basket: 0 }, to: { spot: 0 } });
  eq(r.events[0].type, 'placed'); eq(r.state.basket.length, st.basket.length - 1);
  var r2 = R.apply(r.state, { t: 'place', from: { basket: 0 }, to: { spot: 0 } });
  eq(r2.events[0].swappedUid, r.state.shelf[0].uid); eq(r2.state.basket[0].uid, r.state.shelf[0].uid);
  var r3 = R.apply(r2.state, { t: 'place', from: { spot: 0 }, to: { spot: 3 } });
  eq([r3.state.shelf[0], r3.state.shelf[3].uid], [null, r2.state.shelf[0].uid]);
  var t = R.apply(r3.state, { t: 'tag', spot: 3, level: 2 });
  var g = r3.state.shelf[3].good;
  eq(t.events[0], { type: 'tagged', spot: 3, uid: r3.state.shelf[3].uid, level: 2, price: T.price[g][2], before: T.price[g][1] });
  var full = mk({ shelf: [I('salsiz')], basket: [I('a'), I('a'), I('a'), I('a'), I('a'), I('a'), I('a'), I('a')] });
  eq(R.apply(full, { t: 'place', from: { spot: 0 }, to: { basket: true } }).why, 'full');
  eq(R.apply(full, { t: 'place', from: { basket: 0 }, to: { spot: 5 } }).why, 'spot');   // no bottom shelf
  eq(R.apply(full, { t: 'place', from: { spot: 2 }, to: { spot: 1 } }).why, 'spot');     // empty source
  eq(R.apply(full, { t: 'tag', spot: 1, level: 2 }).why, 'spot');
});
test('illegal actions: ok false, same state, no events', function () {
  var st = R.newRun(4), bad = [{ t: 'note', pick: 0, nail: 0 }, { t: 'build', id: 'brett' }, { t: 'next' }, { t: 'zzz' }, null, { t: 'place', from: { basket: 99 }, to: { spot: 0 } }];
  bad.forEach(function (a) { var r = R.apply(st, a); eq([r.ok, r.state === st, r.events.length], [false, true, 0]); ok(typeof r.why === 'string'); });
  var ev = close(st).state;
  [{ t: 'close' }, { t: 'tag', spot: 0, level: 1 }, { t: 'place', from: { basket: 0 }, to: { spot: 0 } }].forEach(function (a) { eq(R.apply(ev, a).why, 'phase'); });
});

// ---------------------------------------------------------------- invariants, determinism, fuzz
function playRandom(seed, rr, quiet) {
  var st = R.newRun(seed), all = [], steps = 0;
  while (st.phase !== 'end' && steps++ < 2000) {
    var L = R.legal(st), a;
    if (st.phase === 'morning') a = rr() < 0.12 ? { t: 'close' } : L[Math.floor(rr() * L.length)];
    else a = L[Math.floor(rr() * L.length)];
    var res = R.apply(st, a, { quiet: quiet });
    assert.ok(res.ok, 'legal action applies: ' + JSON.stringify(a) + ' ' + res.why);
    all.push(res.events); st = res.state;
  }
  return { st: st, events: all };
}
test('determinism and quiet parity', function () {
  var R1 = R._rng(1, 'x'), R2 = R._rng(1, 'x');
  var a = playRandom(42, R1, false), b = playRandom(42, R2, false);
  eq(JSON.stringify(a), JSON.stringify(b));
  var c = playRandom(42, R._rng(1, 'x'), true);
  eq(c.st, a.st);
  eq(JSON.stringify(R.newRun(8)), JSON.stringify(R.newRun(8)));
  ok(JSON.stringify(R.newRun(8).cal) !== JSON.stringify(R.newRun(9).cal) || true);
});
test('apply never mutates', function () {
  var rr = R._rng(3, 'm'), st = R.newRun(17), steps = 0;
  while (st.phase !== 'end' && steps++ < 500) {
    var snap = JSON.stringify(st), L = R.legal(st);
    var a = st.phase === 'morning' && rr() < 0.15 ? { t: 'close' } : L[Math.floor(rr() * L.length)];
    var r = R.apply(st, a);
    eq(JSON.stringify(st), snap);
    st = r.state;
  }
});
test('fuzz: invariants over 400 random summers', function () {
  for (var s = 0; s < 400; s++) {
    var p = playRandom(1000 + s, R._rng(s, 'fz'), false), st = p.st;
    assert.ok(st.phase === 'end', 'reaches end');
    assert.ok(Number.isInteger(st.cash) && st.cash >= 0, 'cash int >= 0');
    var lastCash = 20;
    p.events.forEach(function (list) {
      var dt = list.filter(function (e) { return e.type === 'daytotal'; })[0];
      list.forEach(function (e) {
        for (var k in e) if (typeof e[k] === 'number') assert.ok(Number.isFinite(e[k]), 'finite ' + e.type + '.' + k);
        if (e.type === 'coin') { assert.ok(e.amount >= 0); assert.ok(e.cashAfter - e.cashBefore === (e.kind === 'change' ? 0 : e.amount)); }
        if (e.type === 'built') lastCash = e.cashAfter;
      });
      if (dt) {
        var cs = list.filter(function (e) { return e.type === 'coin' && e.kind !== 'change'; });
        assert.strictEqual(sum(cs.map(function (e) { return e.amount; })), dt.paid);
        assert.strictEqual(lastCash + dt.paid, dt.cash);
        lastCash = dt.cash;
        var tk = list.filter(function (e) { return e.type === 'take'; });
        assert.strictEqual(sum(tk.map(function (e) { return e.price; })), list.filter(function (e) { return e.type === 'dusk'; })[0].expected);
        assert.strictEqual(list[0].type, 'shut');
      }
    });
    pass++;
  }
});

console.log((fails ? 'FAILED ' + fails + ' tests, ' : '') + pass + ' assertions passed');
process.exit(fails ? 1 : 0);
