/* Kässeli: tools/sim.js. Balance sim for econ.js v5 (bible v5 §E). Node only, never runs in the browser.
 * node tools/sim.js [seeds=50] [--verbose]
 * Two players: 'greedy' (a naive player: fill the Kessi, sell what it has, buy whatever it can afford in a fixed order)
 * and 'planner' (sells to the rungs, ages wheels, uses Bergkäse, buys by rollout: tries each affordable upgrade and plays the summer out).
 * Targets: planner median 550-750, greedy 300-450, every building bought by the planner in >= 30% of runs.
 * Safety: the planner has a rollout budget (ROLL_MAX, default 600 per run) and rollouts mutate a private copy (econ act inPlace). 50 seeds ~12 s.
 */
'use strict';
const E = require('../econ.js');
const N = +(process.argv.find(a => /^\d+$/.test(a)) || 50), VERBOSE = process.argv.includes('--verbose');
const T = E.TUNE;
if (process.env.TUNE) { const o = JSON.parse(process.env.TUNE); for (const k in o) { if (k === 'ups') for (const u in o.ups) Object.assign(T.ups[u], o.ups[u]); else T[k] = o[k]; } } // try tunings without editing econ.js
let INPLACE = false;
function A(s, a) { const r = E.act(s, a, INPLACE); if (!r.ok) throw new Error(JSON.stringify(a) + ' ' + r.why + ' day ' + s.day + ' ' + s.phase); return r.state; }
function tryA(s, a) { const r = E.act(s, a); return r.ok ? r.state : s; }

// ---------------------------------------------------------------- one day of play
function fillOrders(s) {
  for (let guard = 0; guard < 40; guard++) {
    let did = false;
    for (const o of E.openOrders(s)) { const f = E.findFill(s, o.id); if (f) { s = A(s, f.from === 'cellar' ? { t: 'fill', order: o.id, from: 'cellar', slot: f.ref } : { t: 'fill', order: o.id, from: f.from, i: f.ref }); did = true; break; } }
    if (!did) break;
  }
  return s;
}
// goods still wanted by open orders (planner keeps them back from the shelf)
function wanted(s) { const w = {}; for (const o of E.openOrders(s)) for (const it of o.items) if (!it.uid) w[it.good] = (w[it.good] || 0) + 1; return w; }
function make(s, smart) {
  const last = T.days;
  for (let k = 0; k < 2; k++) {
    if (!E.kettleCap(s, k)) continue;
    while (s.cans.length && s.kettles[k].used < E.kettleCap(s, k)) s = A(s, { t: 'toKettle', can: 0, k });
  }
  const L = E.ladders(s, Math.min(last, s.day + 1));
  let mut = s.ready.length;
  for (let k = 0; k < 2; k++) {
    while (s.kettles[k].pending > 0) {
      const P = s.kettles[k].pending, free = E.freeSlot(s) >= 0;
      if (smart) {
        // cellar slots are the scarce thing: fill them with wheels that can still age (Bergkäse first), the rest becomes Mutschli
        if (E.bergOk(s) && P >= 3 && free && s.day <= last - T.bergAge - 1) { s = A(s, { t: 'make', kind: 'berg', k }); continue; }
        if (P >= 2 && free && s.day <= last - 3 && !(E.bergOk(s) && s.day <= last - T.bergAge - 1 && P === 2 && mut < 2)) { s = A(s, { t: 'make', kind: 'laib', k }); continue; }
        if (s.day < last && mut < L.mutschli.length + 1) { s = A(s, { t: 'make', kind: 'mutschli', k }); mut++; continue; }
        break;
      } else {
        if (P >= 2 && free) { s = A(s, { t: 'make', kind: 'laib', k }); continue; }
        if (s.day < last) { s = A(s, { t: 'make', kind: 'mutschli', k }); continue; }
        break;
      }
    }
  }
  return s;
}
function playMake(s, smart) {
  s = fillOrders(s);
  s = make(s, smart);
  while (s.ready.length) s = A(s, { t: 'load', from: 'ready', i: 0 });
  while (s.cans.length) s = A(s, { t: 'load', from: 'can', i: 0 });
  // wheels onto the wagon
  const L = E.ladders(s), want = smart ? wanted(s) : {};
  const wheels = s.cellar.filter(w => w.at === 'cellar' && !w.pending).sort((a, b) => b.age - a.age);
  const free = E.freeSlot(s) >= 0, cnt = {};
  for (const w of wheels) {
    const g = E.wheelGood(w); if (g === 'reift') continue;
    const r = cnt[g] || 0; if (r >= L[g].length) continue;
    let sell;
    if (!smart) sell = g !== 'jung' || !free;
    else {
      if (want[g] > 0) { want[g]--; continue; }
      const last = s.day >= T.days;
      const nfree = E.cellarCap(s) - s.cellar.length - (cnt.sold || 0) * 0, need = Math.max(1, Math.floor((E.kettleCap(s, 0) + E.kettleCap(s, 1) - 4) / 2.5));
      sell = !last && ((g === 'alt' || g === 'berg') ? L[g][r] >= 14 : g === 'halbhart' ? r === 0 || (nfree < need + 1 && L[g][r] >= 10) : nfree < need && L[g][r] >= 6);
    }
    if (sell) { s = A(s, { t: 'load', from: 'cellar', slot: w.slot }); cnt[g] = r + 1; }
  }
  s = fillOrders(s);
  // stock the shelf by the next rung's price
  const used = {};
  for (;;) {
    if (s.shelf.length >= E.shelfCap(s) || !s.wagon.length) break;
    let best = -1, bp = 0;
    s.wagon.forEach((it, i) => { const g = E.goodOf(s, 'wagon', i).good; const r = used[g] || 0, p = (L[g] || [])[r] || 0; if (p > bp) { bp = p; best = i; } });
    if (best < 0) break;
    const g = E.goodOf(s, 'wagon', best).good; used[g] = (used[g] || 0) + 1;
    s = A(s, { t: 'stock', i: best });
  }
  const r = E.act(s, { t: 'close' }, INPLACE); if (!r.ok) throw new Error('close ' + r.why);
  if (process.env.DAYLOG && !inRoll) { const sold = {}; let rev = 0; r.events.forEach(e => { if (e.type === 'sale') { sold[e.good] = (sold[e.good] || 0) + 1; rev += e.price; } }); console.log('day', s.day, 'cows', s.cows.length, 'cap', E.kettleCap(s, 0) + E.kettleCap(s, 1), 'cellar', s.cellar.length + '/' + E.cellarCap(s), 'shelf', s.shelf.length + '/' + E.shelfCap(s), 'wagonLeft', s.wagon.length, 'rev', rev, JSON.stringify(sold), 'cash', s.cash); }
  return r.state;
}

// ---------------------------------------------------------------- buying
const GREEDY_ORDER = ['kuh', 'kessi', 'keller', 'weide', 'schild', 'brett', 'kuehl', 'kessi2'];
function buyGreedy(s) { if (T.days - s.day < 6) return s; for (let g = 0; g < 20; g++) { const id = GREEDY_ORDER.find(i => E.canBuy(s, i).ok); if (!id) break; s = A(s, { t: 'buy', id }); } return s; }
// the planner's cheap inner buyer for rollouts: buys capacity where it binds, while enough summer is left to pay it back
function buyHeur(s) {
  for (let g = 0; g < 10; g++) {
    const cans = 2 * E.cowsTotal(s), kcap = E.kettleCap(s, 0) + E.kettleCap(s, 1), left = T.days - s.day, ok = i => E.canBuy(s, i).ok;
    const cash = s.cash, cowC = E.cost(s, 'kuh');
    let id = null;
    if (ok('kessi') && cans > kcap && left >= 4) id = 'kessi';
    else if (ok('keller') && s.cellar.length >= E.cellarCap(s) - 1 && left >= 5) id = 'keller';
    else if (ok('kuh') && cans + 2 <= kcap + 5 && left >= 6) id = 'kuh';
    else if (ok('weide') && E.cowsTotal(s) >= E.cowCap(s) && cans + 2 <= kcap + 5 && left >= 8 && cash >= E.cost(s, 'weide') + cowC) id = 'weide';
    else if (ok('kessi2') && cans >= 8 && left >= 5) id = 'kessi2';
    else if (ok('brett') && cans >= 7 && left >= 5) id = 'brett';
    else if (ok('schild') && left >= 6 && cans >= (s.lv.schild === 1 ? 6 : 10)) id = 'schild';
    else if (ok('kuehl') && cans >= 10 && left >= 6) id = 'kuehl';
    if (!id) break;
    s = A(s, { t: 'buy', id });
  }
  return s;
}
function playSummer(s, smart, buyer) {
  while (s.phase !== 'end') {
    if (s.phase === 'dawn') { s = fillOrders(s); s = A(s, { t: 'go' }); }
    else if (s.phase === 'make') s = playMake(s, smart);
    else if (s.phase === 'dusk') s = A(s, { t: 'tip' });
    else if (s.phase === 'evening') { s = buyer(s); s = A(s, { t: 'nextDay' }); }
  }
  return s;
}
// rollout buyer: each evening try every affordable purchase (and a few chains: Weide then cows), play the rest of the
// summer out without further buying, keep the best if it beats buying nothing. A purchase must pay for itself.
const buyNone = s => s;
const CHAINS = [['weide', 'kuh'], ['weide', 'kuh', 'kuh'], ['kuh', 'kuh'], ['kessi', 'kuh'], ['keller', 'kessi'], ['kessi2', 'kuh'], ['weide', 'kuh', 'kessi2']];
// search budget: a run never does more than ROLL_MAX rollouts; after that the planner buys like buyHeur.
const ROLL_MAX = +(process.env.ROLL_MAX || 600);
let rolls = 0, inRoll = false;
function buyPlanner(s) {
  const roll1 = (st, by) => { rolls++; inRoll = true; const c = A(st, { t: 'nextDay' }); INPLACE = true; let v; try { v = E.score(playSummer(c, true, by)); } finally { INPLACE = false; inRoll = false; } return v; };
  // value of a state = the better of 'stop buying' and 'keep buying by the heuristic'
  const roll = st => Math.max(roll1(st, buyNone), roll1(st, buyHeur));
  for (let g = 0; g < 3; g++) {
    if (rolls >= ROLL_MAX) return buyHeur(s);
    const opts = E.UPGRADES.filter(i => E.canBuy(s, i).ok).map(i => [i]);
    if (!opts.length) break;
    for (const ch of CHAINS) if (E.canBuy(s, ch[0]).ok) opts.push(ch);
    let best = null, bv = roll(s), bs = null;
    for (const ch of opts) {
      if (rolls >= ROLL_MAX) break;
      let b = s, ok = true; for (const id of ch) { if (!E.canBuy(b, id).ok) { ok = false; break; } b = A(b, { t: 'buy', id }); }
      if (!ok) continue;
      const v = roll(b); if (v > bv) { bv = v; best = ch; bs = b; }
    }
    if (!best) break;
    s = bs;
  }
  return s;
}
function bought(s) {
  const b = {}; for (const id in T.ups) for (let l = T.ups[id].lv0 + 1; l <= s.lv[id]; l++) b[id + (T.ups[id].max > 1 ? '.' + l : '')] = 1;
  for (let c = 1; c <= s.cowsBought; c++) b['kuh.' + c] = 1; return b;
}

// ---------------------------------------------------------------- run
// a fixed "build everything" path, used to check that the full build can pay off (--verbose only)
const SEQ = ['kessi', 'kuh', 'keller', 'weide', 'kuh', 'kessi', 'keller', 'kuh', 'brett', 'schild', 'kessi2', 'weide', 'kuh', 'kuh', 'kuh', 'schild', 'kuehl'];
function buySeq(s) { for (let g = 0; g < 6; g++) { const done = bought(s); let k = 0; const cnt = {}; let id = null; for (const x of SEQ) { cnt[x] = (cnt[x] || 0) + 1; const key = x === 'kuh' ? 'kuh.' + cnt[x] : T.ups[x].max > 1 ? x + '.' + (T.ups[x].lv0 + cnt[x]) : x; if (!done[key]) { id = x; break; } } if (!id || !E.canBuy(s, id).ok) break; s = A(s, { t: 'buy', id }); } return s; }
const pol = { greedy: [false, buyGreedy], heur: [true, buyHeur], none: [true, buyNone], seq: [true, buySeq], planner: [true, buyPlanner] };
if (!VERBOSE) { delete pol.heur; delete pol.none; delete pol.seq; }
if (process.env.POL) for (const k of Object.keys(pol)) if (k !== 'planner' && k !== 'greedy' && !process.env.POL.split(',').includes(k)) delete pol[k];
const out = {}, t0 = Date.now();
for (const name in pol) {
  const scores = [], buys = {}, extra = { orders: 0, filled: 0, berg: 0, wheels: 0 };
  for (let seed = 1; seed <= N; seed++) {
    rolls = 0;
    const end = playSummer(E.newRun(seed * 7919), pol[name][0], pol[name][1]);
    scores.push(E.score(end));
    for (const k in bought(end)) buys[k] = (buys[k] || 0) + 1;
    extra.orders += end.orderSeq; extra.filled += Object.values(end.trust).reduce((a, b) => a + b, 0);
    if (VERBOSE && process.env.EACH) console.log(name, seed, E.score(end), JSON.stringify(end.lv), 'cows', end.cows.length);
  }
  scores.sort((a, b) => a - b);
  const q = p => scores[Math.floor(p * (scores.length - 1))];
  out[name] = { median: q(.5), p10: q(.1), p90: q(.9), min: scores[0], max: scores[scores.length - 1], buys };
  console.log(`${name.padEnd(8)} median ${q(.5)}  p10 ${q(.1)}  p90 ${q(.9)}  min ${scores[0]}  max ${scores[scores.length - 1]}  trust/run ${(extra.filled / N).toFixed(1)}`);
  console.log('  bought in % of runs: ' + Object.keys(buys).sort().map(k => k + ' ' + Math.round(buys[k] / N * 100)).join(', '));
}
const P = out.planner, G = out.greedy;
const bld = ['kessi.2', 'kessi.3', 'keller.2', 'keller.3', 'weide.2', 'weide.3', 'schild.2', 'schild.3', 'brett', 'kuehl', 'kessi2'];
const low = bld.filter(k => (P.buys[k] || 0) / N < .3);
console.log('time ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s');
console.log('targets: planner median 550-750 ' + (P.median >= 550 && P.median <= 750 ? 'OK' : 'MISS') + ', greedy 300-450 ' + (G.median >= 300 && G.median <= 450 ? 'OK' : 'MISS') + ', buildings >= 30% ' + (low.length ? 'MISS ' + low.join(' ') : 'OK'));
