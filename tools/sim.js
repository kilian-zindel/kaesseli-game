/* Kässeli: tools/sim.js. Balance sim for econ.js v8 (bible v6 §C, v8 §C). Node only, never runs in the browser.
 * node tools/sim.js [seeds=50] [--verbose]
 * Three players:
 *   'mutschli' makes and sells only Mutschli and milk, buys cows, Weide and Kessi (the friend's strategy).
 *   'greedy'   a naive player: fills the Kessi, makes a Laib when a slot is free, sells everything, buys whatever it can afford.
 *   'planner'  ages wheels for the orders, uses Bergkäse, buys by rollout (tries each affordable upgrade and plays the summer out).
 * Targets (§C): mutschli median 1 star and fill < 50%; planner median 2 stars, p90 3 stars, fill 65-85%; greedy median <= 1 star;
 *   every building bought by the planner in >= 30% of runs; the whole sim < 60 s.
 * v7.1: Weide L3 (7 cows). Also prints how often Kessi L3, Weide L3 and cows six and seven are bought before the last evening
 *   (a last-evening buy only banks Hof; the brief wants the big Kessi fed by real cows). BUYLOG=1 prints purchase days.
 * v8 garden: planner and greedy (once they own an oven) shake at >= 3 hanging and load 1 can + egg (+ apple) whenever an egg is there;
 *   never feed apples. 'nooven' = the planner that never buys the oven (a choice, not a must). Prints the v8 §C table.
 * v8.1: the oven bakes only a chosen tag: the sim picks Wähe when an apple is in, else Zopf. A full nest (eggMax) goes to the wagon as a basket.
 *   Never feeds Ätti or cows. env NOBAKE=1: never loads the oven (eggs only go in baskets), NOBASKET=1: never baskets. Prints eggs laid / baked / basketed / rotted / lost to a full nest.
 * Safety: the planner has a rollout budget (ROLL_MAX, default 250 per run; v7.1: 300 gave identical results, slower) and rollouts mutate a private copy (econ act inPlace).
 */
'use strict';
const E = require('../econ.js');
const N = +(process.argv.find(a => /^\d+$/.test(a)) || 50), VERBOSE = process.argv.includes('--verbose');
const T = E.TUNE;
if (process.env.TUNE) { const o = JSON.parse(process.env.TUNE); for (const k in o) { if (k === 'ups') for (const u in o.ups) Object.assign(T.ups[u], o.ups[u]); else T[k] = o[k]; } } // try tunings without editing econ.js
let INPLACE = false, inRoll = false;
let HUN = 0, GONE = 0, POLICY = '';
let G8 = null; // this run's garden stats (outside rollouts): bakes, waehe, eggs, rotE, sales by good
const noOven = () => POLICY === 'nooven';
const BUYDAY = {};
function A(s, a) { if (!inRoll && a.t === 'buy') logBuy(s, a.id);
  const r = E.act(s, a, INPLACE);
  if (!inRoll && r.ok && a.t === 'fill') for (const e of r.events) if (e.type === 'filled') { // v8.2: paid when filled; order pay split over its goods by their top price
    const o = r.state.orders.find(x => x.id === e.order); const w = o.items.reduce((x, it) => x + T.ladders[it.good][0], 0); for (const it of o.items) G8.orders[it.good] = (G8.orders[it.good] || 0) + o.pay * T.ladders[it.good][0] / w; }
  if (!r.ok) throw new Error(JSON.stringify(a) + ' ' + r.why + ' day ' + s.day + ' ' + s.phase); if (!inRoll && a.t === 'nextDay') for (const e of r.events) { if (e.type === 'hungry') HUN++; if (e.type === 'cowLeft') GONE++;
    if (e.type === 'baked') { G8.bakes++; if (e.good === 'waehe') G8.waehe++; } if (e.type === 'egg') G8.eggs++; if (e.type === 'rot' && e.good === 'ei') G8.rotE++; if (e.type === 'nestFull') G8.lost++; }
  if (!inRoll && a.t === 'basket') G8.baskets++;
  return r.state; }
let RUNBUY = {}; // this run's purchases (key -> day), for the 'bought before the last evening' rates
function logBuy(s, id) { if (id === 'heu') return; const k = id + (id === 'kuh' ? '.' + (s.cowsBought + 1) : id === 'huhn' ? '.' + (s.hens.length + 1) : T.ups[id].max > 1 ? '.' + (s.lv[id] + 1) : ''); RUNBUY[k] = s.day; if (process.env.BUYLOG) (BUYDAY[k] = BUYDAY[k] || []).push(s.day); }

// ---------------------------------------------------------------- orders
function fillOrders(s, only) {
  for (let guard = 0; guard < 40; guard++) {
    let did = false;
    for (const o of E.openOrders(s)) {
      const f = E.findFill(s, o.id); if (!f) continue;
      if (only && !only(E.goodOf(s, f.from, f.ref).good)) continue;
      s = A(s, f.from === 'cellar' ? { t: 'fill', order: o.id, from: 'cellar', slot: f.ref } : { t: 'fill', order: o.id, from: f.from, i: f.ref }); did = true; break;
    }
    if (!did) break;
  }
  return s;
}
// goods still wanted by open (and, for the planner, queued) orders
function wanted(s, queued) {
  const w = {};
  for (const o of E.openOrders(s)) for (const it of o.items) if (!it.uid) w[it.good] = (w[it.good] || 0) + 1;
  if (queued) for (const q of s.orderQueue) for (const g of q.goods) w[g] = (w[g] || 0) + 1;
  return w;
}

// ---------------------------------------------------------------- making
function pour(s) { while (s.cans.length && s.kettles[0].used < E.kettleCap(s, 0)) s = A(s, { t: 'toKettle', can: 0 }); return s; }
const MAKE = {
  mutschli(s) {
    s = pour(s);
    while (s.kettles[0].pending > 0 && s.day < T.days) s = A(s, { t: 'make', kind: 'mutschli' });
    return s;
  },
  greedy(s) {
    s = pour(s);
    while (s.kettles[0].pending > 0) {
      const P = s.kettles[0].pending;
      if (P >= 2 && E.freeSlot(s) >= 0) { s = A(s, { t: 'make', kind: 'laib' }); continue; }
      if (s.day < T.days) { s = A(s, { t: 'make', kind: 'mutschli' }); continue; }
      break;
    }
    return s;
  },
  // the orders first: hold back milk, make the Mutschli they want; then keep the cellar full of wheels (Bergkäse when it can ripen), the rest Mutschli
  planner(s) {
    const need = wanted(s, false), have = { milch: 0, mutschli: s.ready.length + s.overnight.length };
    for (const it of s.wagon.concat(s.shelf)) if (it.good === 'milch' || it.good === 'mutschli') have[it.good]++;
    const hold = Math.max(0, (need.milch || 0) - have.milch);
    while (s.cans.length > hold && s.kettles[0].used < E.kettleCap(s, 0)) s = A(s, { t: 'toKettle', can: 0 });
    const left = T.days - s.day, L = E.ladders(s, Math.min(T.days, s.day + 1)), wq = wanted(s, true);
    let mNeed = Math.max(0, (need.mutschli || 0) - have.mutschli), mut = have.mutschli;
    while (mNeed > 0 && s.kettles[0].pending > 0 && left > 0) { s = A(s, { t: 'make', kind: 'mutschli' }); mNeed--; mut++; }
    while (s.kettles[0].pending > 0) {
      const P = s.kettles[0].pending, free = E.freeSlot(s) >= 0;
      const bergs = s.cellar.filter(x => x.berg).length;
      if (E.bergOk(s) && P >= 3 && free && left >= T.bergAge && bergs < Math.max(+(process.env.BMIN || 2), (wq.berg || 0) + +(process.env.BADD || 1))) { s = A(s, { t: 'make', kind: 'berg' }); continue; }
      if (P >= 2 && free && left >= 1) { s = A(s, { t: 'make', kind: 'laib' }); continue; }
      if (left > 0 && mut < L.mutschli.length + 2) { s = A(s, { t: 'make', kind: 'mutschli' }); mut++; continue; }
      break;
    }
    return s;
  }
};

// ---------------------------------------------------------------- which wheels go down to sell
function sellWheels(s, pol) {
  const L = E.ladders(s), last = s.day >= T.days;
  const wheels = s.cellar.filter(w => w.at === 'cellar' && !w.pending && E.wheelGood(w) !== 'reift').sort((a, b) => b.age - a.age);
  const cnt = {};
  if (pol === 'mutschli') return s;
  if (pol === 'greedy') {
    for (const w of wheels) { const g = E.wheelGood(w), r = cnt[g] || 0; if (r >= L[g].length) continue; if (g !== 'jung' || E.freeSlot(s) < 0 || last) { s = A(s, { t: 'load', from: 'cellar', slot: w.slot }); cnt[g] = r + 1; } }
    return s;
  }
  // planner: keep what the orders (open and queued) want, a few aged wheels for the late orders; sell the rest, and everything on the last day
  const want = wanted(s, true), cap = E.cellarCap(s);
  let used = s.cellar.filter(w => w.at === 'cellar').length, reserve = s.day >= 12 ? +(process.env.RES || 2) : s.day >= 8 ? 2 : 0;
  for (const w of wheels) {
    const g = E.wheelGood(w), r = cnt[g] || 0; if (r >= L[g].length) continue;
    if (!last) {
      if (want[g] > 0) { want[g]--; continue; }
      if (g === 'halbhart' && want.alt > 0) { want.alt--; continue; }
      if (g === 'jung' && (want.halbhart > 0 || want.alt > 0)) { if (want.halbhart > 0) want.halbhart--; else want.alt--; continue; }
      if (used < cap - 1 && (g === 'jung' || g === 'halbhart')) continue;               // let it age while there is room
      if ((g === 'alt' || g === 'berg') && reserve > 0) { reserve--; continue; }
    }
    s = A(s, { t: 'load', from: 'cellar', slot: w.slot }); cnt[g] = r + 1; used--;
  }
  return s;
}

// ---------------------------------------------------------------- one day of play
// v8 garden: shake at >= 3 hanging; with an egg there, one tap loads 1 can + egg (+ apple). Never on the last day (nothing bakes).
function garden(s) {
  if (!s.lv.ofen) return s;
  if (s.tree >= 3) s = A(s, { t: 'shake' });
  if (s.day < T.days && !process.env.NOBAKE && (s.eggs.length || s.oven.ei) && !E.ovenOptions(s).length) { const r = E.act(s, { t: 'ovenLoad' }, INPLACE); if (r.ok) s = r.state; }
  const o = E.ovenOptions(s); if (o.length && !E.ovenRecipe(s)) s = A(s, { t: 'ovenBake', good: o[o.length - 1] }); // v8.1: choose the tag (Wähe if it can)
  if (s.eggs.length >= T.eggMax && !process.env.NOBASKET) s = A(s, { t: 'basket' });
  return s;
}
function playMake(s, pol) {
  const onlyMut = pol === 'mutschli' ? g => g === 'mutschli' || g === 'milch' : null;
  s = fillOrders(s, onlyMut);
  if (pol !== 'mutschli') s = garden(s);
  s = MAKE[pol](s);
  while (s.ready.length) s = A(s, { t: 'load', from: 'ready', i: 0 });
  while (s.cans.length) s = A(s, { t: 'load', from: 'can', i: 0 });
  s = sellWheels(s, pol);
  s = fillOrders(s, onlyMut);
  // the planner keeps back what the open orders still want (Mutschli and milk only keep a night or two)
  const L = E.ladders(s), keep = pol === 'planner' ? wanted(s, false) : {};
  const used = {};
  for (;;) {
    if (s.shelf.length >= E.shelfCap(s) || !s.wagon.length) break;
    let best = -1, bp = 0;
    s.wagon.forEach((it, i) => {
      const g = E.goodOf(s, 'wagon', i).good; if (g === 'reift') return;
      const held = (keep[g] || 0) > 0 && g === 'mutschli' && s.day < T.days;
      const r = used[g] || 0, p = held ? 0 : (L[g] || [])[r] || 0; if (p > bp) { bp = p; best = i; }
    });
    if (best < 0) break;
    const g = E.goodOf(s, 'wagon', best).good; used[g] = (used[g] || 0) + 1;
    s = A(s, { t: 'stock', i: best });
  }
  if (process.env.MISS && !inRoll) for (const o of E.openOrders(s)) if (o.due === s.day) { const k = o.items.map(it => (it.uid ? '+' : '-') + it.good).join(','); MISSED[k] = (MISSED[k] || 0) + 1; }
  const r = E.act(s, { t: 'close' }, INPLACE); if (!r.ok) throw new Error('close ' + r.why);
  if (!inRoll) for (const e of r.events) if (e.type === 'sale') G8.sales[e.good] = (G8.sales[e.good] || 0) + e.price;
  if (process.env.DAYLOG && !inRoll) { const sold = {}; let rev = 0; r.events.forEach(e => { if (e.type === 'sale') { sold[e.good] = (sold[e.good] || 0) + 1; rev += e.price; } }); console.log('day', s.day, 'cows', s.cows.length, 'kessi', E.kettleCap(s, 0), 'cellar', s.cellar.filter(w => w.at === 'cellar').length + '/' + E.cellarCap(s), 'open', E.openOrders(s).length, 'q', s.orderQueue.length, 'rev', rev, JSON.stringify(sold), 'cash', s.cash, 'filled', s.filledN + '/' + s.posted); }
  return r.state;
}

// ---------------------------------------------------------------- buying
const left = s => T.days - s.day;
// hay (v6.1): every evening, enough bales for tonight; the planner stocks up before the price steps up (days 8 and 16)
function buyHay(s, stock) {
  const want = Math.min(T.hayMax, stock && (s.day === 8 || s.day === 16) ? E.cowsTotal(s) * 3 : s.cows.length);
  while (s.hay < want && E.canBuy(s, 'heu').ok) s = A(s, { t: 'buy', id: 'heu' });
  return s;
}
const heuReserve = s => E.heuPer(Math.min(T.days, s.day + 1)) * (E.cowsTotal(s) + 1);
const GREEDY_ORDER = ['kuh', 'kessi', 'keller', 'weide', 'ofen', 'huhn'];
function buyGreedy(s) { s = buyHay(s); for (let g = 0; g < 20; g++) { const id = GREEDY_ORDER.find(i => E.canBuy(s, i).ok); if (!id) break; s = A(s, { t: 'buy', id }); } return s; }
// the Mutschli player: more cows, a bigger Kessi; it keeps a little for the Heu
function buyMutschli(s) {
  s = buyHay(s);
  for (let g = 0; g < 6; g++) {
    const ok = i => E.canBuy(s, i).ok && s.cash - E.cost(s, i) >= heuReserve(s);
    const id = ['kuh', 'kessi', 'weide'].find(ok); if (!id) break; s = A(s, { t: 'buy', id });
  }
  return s;
}
// the planner's cheap inner buyer for rollouts: buys capacity where it binds, while enough summer is left
function buyHeur(s) {
  s = buyHay(s, true);
  for (let g = 0; g < 10; g++) {
    const cans = E.cowsTotal(s) * 1.05, kcap = E.kettleCap(s, 0), ok = i => !(i === 'ofen' && noOven()) && E.canBuy(s, i).ok && s.cash - E.cost(s, i) >= heuReserve(s);
    let id = null;
    const inCellar = s.cellar.filter(w => w.at === 'cellar').length;
    if (ok('kuh') && cans + 1 <= kcap + 2 && left(s) >= 5) id = 'kuh';
    else if (ok('keller') && (inCellar >= E.cellarCap(s) - 1 || s.lv.keller === 1) && s.day >= 4 && left(s) >= 4) id = 'keller';
    else if (ok('kessi') && cans >= kcap - 1 && left(s) >= 3) id = 'kessi';
    else if (ok('weide') && E.cowsTotal(s) >= E.cowCap(s) && left(s) >= 6) id = 'weide';
    else if (ok('ofen') && left(s) >= +(process.env.OFENLEFT || 6)) id = 'ofen';
    else if (ok('huhn') && left(s) >= 3) id = 'huhn';
    else if (left(s) === 0) id = ['keller', 'kessi', 'weide', 'ofen', 'huhn'].find(i => !(i === 'ofen' && noOven()) && E.canBuy(s, i).ok) || null; // the last evening: the Hof counts
    if (!id) break;
    s = A(s, { t: 'buy', id });
  }
  return s;
}
const buyNone = s => (left(s) === 0 ? buyHeur(s) : s);
const MISSED = {};
const ROLL_MAX = +(process.env.ROLL_MAX || 250);
let rolls = 0;
function playSummer(s, pol, buyer) {
  while (s.phase !== 'end') {
    if (s.phase === 'dawn') { s = fillOrders(s, pol === 'mutschli' ? g => g === 'mutschli' || g === 'milch' : null); s = A(s, { t: 'go' }); }
    else if (s.phase === 'make') s = playMake(s, pol);
    else if (s.phase === 'dusk') s = A(s, { t: 'tip' });
    else if (s.phase === 'evening') { s = buyer(s); s = A(s, { t: 'nextDay' }); }
  }
  return s;
}
// rollout buyer: each evening try every affordable purchase, play the rest out with the heuristic, keep the best if it beats waiting
function buyPlanner(s) {
  if (left(s) === 0) return buyHeur(s);
  s = buyHay(s, true);
  const roll = (st) => { rolls++; inRoll = true; const c = A(st, { t: 'nextDay' }); INPLACE = true; let v; try { v = E.score(playSummer(c, 'planner', buyHeur)); } finally { INPLACE = false; inRoll = false; } return v; };
  for (let g = 0; g < 3; g++) {
    if (rolls >= ROLL_MAX) return buyHeur(s);
    const opts = E.UPGRADES.filter(i => !(i === 'ofen' && noOven()) && E.canBuy(s, i).ok && s.cash - E.cost(s, i) >= heuReserve(s));
    if (!opts.length) break;
    let best = null, bv = roll(s), bs = null;
    for (const id of opts) {
      if (rolls >= ROLL_MAX) break;
      inRoll = true; const b = A(s, { t: 'buy', id }); inRoll = false; const v = roll(b); if (v > bv) { bv = v; best = id; bs = b; }
    }
    if (!best) break;
    logBuy(s, best); s = bs;
  }
  return s;
}
function bought(s) {
  const b = {}; for (const id in T.ups) for (let l = T.ups[id].lv0 + 1; l <= s.lv[id]; l++) b[id + (T.ups[id].max > 1 ? '.' + l : '')] = 1;
  for (let c = 1; c <= s.cowsBought; c++) b['kuh.' + c] = 1; for (let h = 1; h <= s.hens.length; h++) b['huhn.' + h] = 1; return b;
}

// ---------------------------------------------------------------- run
const pol = { mutschli: buyMutschli, greedy: buyGreedy, planner: buyPlanner, nooven: buyPlanner };
const MAKEPOL = { nooven: 'planner' };
if (process.env.POL) for (const k of Object.keys(pol)) if (!process.env.POL.split(',').includes(k)) delete pol[k];
const out = {}, t0 = Date.now();
for (const name in pol) {
  const scores = [], starsL = [], fills = [], buys = {}, mid = {}, sum = { ein: 0, hof: 0, heu: 0, left: 0, kessi: 0, hun: 0, gone: 0, cows: 0 };
  const g8 = { ofenDays: [], hens: [], bakes: [], waehe: 0, eggs: 0, rotE: 0, lost: 0, baskets: 0, sales: {}, orders: {} };
  POLICY = name;
  for (let seed = 1; seed <= N; seed++) {
    rolls = 0; HUN = 0; GONE = 0; RUNBUY = {}; G8 = { bakes: 0, waehe: 0, eggs: 0, rotE: 0, lost: 0, baskets: 0, sales: {}, orders: {} };
    const end = playSummer(E.newRun(seed * 7919), MAKEPOL[name] || name, pol[name]), ta = E.tally(end);
    if (end.lv.ofen) g8.ofenDays.push(RUNBUY.ofen || T.days); g8.hens.push(end.hens.length); g8.bakes.push(G8.bakes);
    g8.waehe += G8.waehe; g8.eggs += G8.eggs; g8.rotE += G8.rotE; g8.lost += G8.lost; g8.baskets += G8.baskets; for (const k in G8.sales) g8.sales[k] = (g8.sales[k] || 0) + G8.sales[k];
    for (const k in G8.orders) g8.orders[k] = (g8.orders[k] || 0) + G8.orders[k];
    scores.push(ta.score); starsL.push(ta.stars); fills.push(ta.posted ? ta.filled / ta.posted : 0);
    sum.ein += ta.einkommen; sum.hof += ta.hof; sum.heu += end.heuPaid; sum.kessi += ta.kessi; sum.left += end.cowQueue.length; sum.hun += HUN; sum.cows += end.cows.length; sum.gone += GONE;
    for (const k in bought(end)) buys[k] = (buys[k] || 0) + 1;
    for (const k in RUNBUY) if (RUNBUY[k] < T.days) mid[k] = (mid[k] || 0) + 1;
    if (VERBOSE) console.log(name, seed, ta.score, '★' + ta.stars, 'ein', ta.einkommen, 'hof', ta.hof, 'ruf', ta.ruf + '%', ta.filled + '/' + ta.posted, JSON.stringify(end.lv), 'cows', end.cows.length);
  }
  const srt = a => a.slice().sort((x, y) => x - y), q = (a, p) => srt(a)[Math.floor(p * (a.length - 1))];
  const fm = fills.reduce((a, b) => a + b, 0) / N;
  out[name] = { median: q(scores, .5), s50: q(starsL, .5), s90: q(starsL, .9), fill: fm, buys, mid, g8, q };
  console.log(`${name.padEnd(8)} score median ${q(scores, .5)}  p10 ${q(scores, .1)}  p90 ${q(scores, .9)} | stars median ${q(starsL, .5)} p90 ${q(starsL, .9)} [0:${starsL.filter(x => !x).length} 1:${starsL.filter(x => x === 1).length} 2:${starsL.filter(x => x === 2).length} 3:${starsL.filter(x => x === 3).length}] | fill ${(fm * 100).toFixed(1)}% | Einkommen ${(sum.ein / N).toFixed(0)} Hof ${(sum.hof / N).toFixed(0)} Heu ${(sum.heu / N).toFixed(0)} hungry ${(sum.hun / N).toFixed(1)} left ${(sum.gone / N).toFixed(2)} Kessi ${(sum.kessi / N).toFixed(1)} cows ${(sum.cows / N).toFixed(1)}`);
  console.log('  bought in % of runs: ' + Object.keys(buys).sort().map(k => k + ' ' + Math.round(buys[k] / N * 100)).join(', '));
  console.log('  bought before the last evening: ' + ['kessi.3', 'weide.3', 'kuh.4', 'kuh.5'].map(k => k + ' ' + Math.round((mid[k] || 0) / N * 100) + '%').join(', '));
}
const M = out.mutschli, G = out.greedy, P = out.planner, NO = out.nooven;
const bld = ['kessi.2', 'kessi.3', 'keller.2', 'keller.3', 'weide.2', 'weide.3', 'ofen'];
const ok = b => (b ? 'OK' : 'MISS');
console.log('time ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s   stars at ' + T.stars.join(' / ') + ' (shake < ' + T.shake + ')');
if (M) console.log('mutschli: median 1 star ' + ok(M.s50 === 1) + ', fill < 50% ' + ok(M.fill < .5));
if (G) console.log('greedy: median <= 1 star ' + ok(G.s50 <= 1));
if (P) { const low = bld.filter(k => (P.buys[k] || 0) / N < .3); console.log('planner: median 2 stars ' + ok(P.s50 === 2) + ', p90 3 stars ' + ok(P.s90 === 3) + ', fill 65-85% ' + ok(P.fill >= .65 && P.fill <= .85) + ', buildings >= 30% ' + (low.length ? 'MISS ' + low.join(' ') : 'OK')); }
// ---------------------------------------------------------------- v8 §C table
const V72 = 1080; // v7.2 planner median score, 200 seeds (before the garden)
const row = (c, v, pass) => console.log('  ' + c.padEnd(44) + String(v).padEnd(26) + (pass ? 'PASS' : 'FAIL'));
if (P) {
  // sales income = shelf sales + order pay (orders split over their goods); bakes are never in orders
  const g = P.g8, q = P.q, sum = o => Object.values(o).reduce((a, b) => a + b, 0), S = {}; for (const k in g.sales) S[k] = g.sales[k]; for (const k in g.orders) S[k] = (S[k] || 0) + g.orders[k];
  const all = sum(S), shelf = sum(g.sales);
  const bake = (S.zopf || 0) + (S.waehe || 0), cheese = ['mutschli', 'jung', 'halbhart', 'alt', 'berg'].reduce((a, k) => a + (S[k] || 0), 0);
  const ob = g.ofenDays.length / N, h1 = g.hens.filter(h => h >= 1).length / N, bk = q(g.bakes, .5), sb = g.bakes.reduce((a, b) => a + b, 0);
  console.log('v8 §C (planner, ' + N + ' seeds)');
  row('oven bought >= 70% of seeds', (ob * 100).toFixed(0) + '%', ob >= .7);
  row('oven day median <= 10', g.ofenDays.length ? q(g.ofenDays, .5) : '-', g.ofenDays.length && q(g.ofenDays, .5) <= 10);
  row('>= 1 hen in >= 70%', (h1 * 100).toFixed(0) + '%', h1 >= .7);
  row('median hens 2 or 3', q(g.hens, .5), q(g.hens, .5) >= 2);
  row('bakes median >= 8', bk + ' (p10 ' + q(g.bakes, .1) + ', p90 ' + q(g.bakes, .9) + ')', bk >= 8);
  row('Apfelwaehe >= 40% of bakes', (sb ? 100 * g.waehe / sb : 0).toFixed(0) + '%', sb && g.waehe / sb >= .4);
  row('eggs rotted <= 35% of laid', (g.eggs ? 100 * g.rotE / g.eggs : 0).toFixed(0) + '% (' + g.rotE + '/' + g.eggs + ')', !g.eggs || g.rotE / g.eggs <= .35);
  console.log('  eggs per run: laid ' + (g.eggs / N).toFixed(1) + ', baked ' + (sb / N).toFixed(1) + ', in baskets ' + (g.baskets * T.eggMax / N).toFixed(1) + ' (' + (g.baskets / N).toFixed(2) + ' baskets), rotted ' + (g.rotE / N).toFixed(1) + ', not laid (nest full) ' + (g.lost / N).toFixed(1) + '; basket sales ' + (100 * (S.eier || 0) / all).toFixed(1) + '% of income');
  row('bake sales 6-18% of sales income', (100 * bake / all).toFixed(1) + '% (of shelf only ' + (100 * bake / shelf).toFixed(0) + '%)', bake / all >= .06 && bake / all <= .18);
  row('cheese (Mutschli + wheels) >= 60% of sales', (100 * cheese / all).toFixed(1) + '%', cheese / all >= .6);
  if (NO) row('no-oven planner within 15% of planner', NO.median + ' vs ' + P.median + ' (' + (100 * (P.median - NO.median) / P.median).toFixed(1) + '%)', Math.abs(P.median - NO.median) / P.median <= .15);
  row('median 2 stars', P.s50, P.s50 === 2); row('p90 3 stars', P.s90, P.s90 === 3); row('fill >= 62%', (P.fill * 100).toFixed(1) + '%', P.fill >= .62);
  row('median <= +15% vs v7.2 (' + V72 + ')', P.median + ' (' + (100 * (P.median / V72 - 1)).toFixed(1) + '%)', P.median <= V72 * 1.15);
}
if (G) console.log('  greedy: oven ' + Math.round(G.g8.ofenDays.length / N * 100) + '%, bakes median ' + G.q(G.g8.bakes, .5) + ', median hens ' + G.q(G.g8.hens, .5));
if (process.env.BUYLOG) for (const k of Object.keys(BUYDAY).sort()) { const d = BUYDAY[k].sort((x, y) => x - y); console.log('  ' + k.padEnd(9) + ' n ' + d.length + ' day median ' + d[d.length >> 1] + ' last-evening ' + d.filter(x => x === T.days).length); }
if (process.env.MISS) console.log(Object.entries(MISSED).sort((a, b) => b[1] - a[1]).slice(0, 25).map(e => e[1] + ' ' + e[0]).join('\n'));
