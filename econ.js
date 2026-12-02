/* Kässeli: econ.js. The Alpsommer economy (bible v2 §2, v5 §A-F, v6 §A-C). Pure, deterministic from the seed.
 *
 * window.Econ (also module.exports under node):
 *   var st = Econ.newRun(seed, {target, tutorial});  // day 1, phase 'dawn' (at the hut); today's cans already stand at the barn
 *   tutorial: fixed cans on days 1-3, two of Ätti's Mutschli ready on day 1, no rain before day 5, the day-2 order is 2 Mutschli + 1 jung.
 *   var r = Econ.act(st, {t:'go'});               // -> {ok, state, events, why?}; st is never mutated
 * Phases: 'dawn' (hut: fill, go) -> 'make' (alp + hut) -> close -> 'dusk' -> tip -> 'evening' (buy) -> nextDay -> 'dawn', or 'end'.
 * Actions: go  toKettle{can}  make{kind:'mutschli'|'laib'|'berg'}  load{from:'can'|'ready'|'cellar', i|slot}
 *          unload{i} (wagon -> home, alp; a wheel needs a free cellar slot)  stock{i} (wagon -> shelf)  unstock{i} (shelf -> wagon)
 *          fill{order, from:'shelf'|'wagon'|'cellar', i|slot}  close  tip  buy{id}  nextDay
 * Goods: milch mutschli jung halbhart alt berg ('reift' = a Bergkäse under 4 days: unsellable).
 * One Kessi (v6). A wheel out of the cellar (wagon, shelf) holds no slot (slot -1); coming back it takes any free slot or stays on the wagon.
 * Heu (v6.1): bales bought one per buy{id:'heu'} in the evening (heuPer by day), stacked up to hayMax. Each night every cow on the alp eats one,
 *   oldest first ('ate'). An unfed cow gives no milk next morning ('hungry'); unfed two nights running she leaves ('cowLeft'; never the last cow).
 * Score (v7.1): (Geld = cash at the end + Hof = line items owned at the price paid, starting cows at cowCost) x (1 + orders filled/posted).
 *   tally() also keeps the old fields (einkommen, ruf, rufBonus = the order bonus). Stars by TUNE.stars.
 * Helpers: ladders kindOf tierOf goodOf stacks kettleCap cellarCap cowCap shelfCap cost canBuy score tally stars heuPer cellarValue findFill openOrders orderPay TUNE
 */
(function (root) {
  'use strict';

  var TUNE = {
    days: 24, startCash: 30, cansOdds: [0.2, 0.75], // a cow gives 0 / 1 / 2 cans
    tutSeed: 4242, tutCans: { 1: [2, 2], 2: [1, 1, 1], 3: [2, 1, 1] }, tutOrder: ['mutschli', 'mutschli', 'jung'],
    sundays: [7, 14, 21], rainDays: 2,
    ladders: {
      milch: [5, 4, 3, 3, 2, 1],
      mutschli: [9, 7, 6, 5, 4, 3],
      jung: [14, 10, 6],
      halbhart: [20, 15, 10],
      alt: [30, 22, 14],
      berg: [45, 34, 24]
    },
    tiers: [[0, 1, 'jung'], [2, 3, 'halbhart'], [4, 1e9, 'alt']],
    bergAge: 4, bergKeller: 2,
    mutschliKeeps: 2, kuehlMutschli: 2, kuehlMilk: 1,
    kettle: [2, 4, 6], cellar: [3, 6, 12], meadow: [3, 5, 7], schildRungs: [0, 1, 2], shelf: [5], extraDrop: 0, // v7: shelf is one row of 5 (brett cut); // extra rungs (sign, Sunday) continue the last drop times extraDrop
    // id: start level, max level, costs per next level, requirement
    ups: {
      kessi: { lv0: 1, max: 3, costs: [30, 60] },
      keller: { lv0: 1, max: 3, costs: [50, 120] },
      weide: { lv0: 1, max: 3, costs: [40, 80] },
      schild: { lv0: 1, max: 3, costs: [30, 45] },
      kuehl: { lv0: 0, max: 1, costs: [20] }
    },
    heu: [[8, 2], [16, 3], [1e9, 4]], // price of a bale: up to day 8 2.-, up to 16 3.-, then 4.-
    startHay: 2, hayMax: 14, hungryLeave: 2,
    stars: [300, 700, 1400], rufK: 3, // v7.1: score = (Geld + Hof) x (1 + fill) // star thresholds (1 = Ätti's mark); below shake = Ätti shakes his head
    shake: 200,
    cowCost: 20, cowStep: 0, // v7.1: one flat price, so cows six and seven pay for the big Kessi
    // v6 regulars: a new order every 2 days from day 2, every day from day 10, one or two a day from day 16; at most 4 open; due <= last day
    orderFirst: 2, orderDaily: 10, orderDouble: 16, orderDoubleP: 0.5, orderLast: 22, orderOpenMax: 4, orderDue: [6, 7], orderPayK: 1.4, orderTrustK: 0.25,
    orderBuyers: ['Hotel am See', 'Familie Caflisch', 'Skihaus Scharmoin', 'Restaurant Lai', 'Pfarrhaus Lantsch'],
    orderPool: {
      early: [['mutschli', 'mutschli', 'mutschli'], ['milch', 'milch', 'jung'], ['mutschli', 'mutschli', 'jung']],
      mid: [['halbhart', 'halbhart'], ['halbhart', 'mutschli', 'mutschli'], ['jung', 'jung', 'mutschli'], ['alt', 'mutschli'], ['halbhart', 'jung', 'milch']],
      // late orders are bigger (3-5 goods) and lean on aged cheese and Bergkäse
      late: [['alt', 'alt', 'halbhart'], ['alt', 'halbhart', 'mutschli', 'mutschli'], ['berg', 'alt', 'jung'], ['berg', 'berg', 'halbhart'],
        ['alt', 'alt', 'berg', 'mutschli'], ['halbhart', 'alt', 'jung', 'mutschli'], ['berg', 'halbhart', 'mutschli', 'milch']] // trust 2 adds a fifth
    },
    orderExtra: { early: 'mutschli', mid: 'jung', late: 'halbhart' },
    target: 300, // Ätti's mark (= the first star)
    startCows: ['Bella', 'Nora'],
    cowNames: ['Wachtel', 'Albula', 'Wanda', 'Fiona', 'Stella', 'Nelke']
  };
  var GOODS = ['milch', 'mutschli', 'jung', 'halbhart', 'alt', 'berg'];
  var UPGRADES = ['kessi', 'keller', 'weide', 'schild', 'kuehl', 'kuh'];

  // ------------------------------------------------------------ rng (mulberry32)
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function shuffle(a, R) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(R() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  function newRun(seed, opts) {
    seed = (seed >>> 0) || 1; opts = opts || {};
    var tut = !!opts.tutorial; if (tut) seed = TUNE.tutSeed;
    var R = rng(seed), rain = [];
    while (rain.length < TUNE.rainDays) {
      var d = 2 + Math.floor(R() * (TUNE.days - 1));
      if ((tut && d < 5) || TUNE.sundays.indexOf(d) >= 0 || rain.indexOf(d) >= 0 || rain.indexOf(d - 1) >= 0 || rain.indexOf(d + 1) >= 0) continue;
      rain.push(d);
    }
    rain.sort(function (a, b) { return a - b; });
    var names = shuffle(TUNE.cowNames.slice(), R), buyers = shuffle(TUNE.orderBuyers.slice(), R), trust = {};
    buyers.forEach(function (b) { trust[b] = 0; });
    var lv = {}; for (var id in TUNE.ups) lv[id] = TUNE.ups[id].lv0;
    var st = {
      v: 6, seed: seed, tut: tut, day: 1, phase: 'dawn', cash: TUNE.startCash, box: 0, target: opts.target > 0 ? opts.target | 0 : TUNE.target,
      lv: lv, cows: TUNE.startCows.map(function (n) { return { name: n, paid: 0 }; }),
      cowQueue: names, cowsPending: [], cowsBought: 0, cowLeaves: null, rain: rain, uid: 0,
      cans: [], kettles: [{ used: 0, pending: 0 }],
      wagon: [], shelf: [], ready: [], overnight: [],   // items {uid, good:'milch'|'mutschli'|'wheel', made}
      cellar: [],                                       // wheels {uid, age, slot (-1 when out), at:'cellar'|'wagon'|'shelf', pending?, berg?}
      log: [], lastSales: [],
      buyers: buyers, trust: trust, orderSeq: 0, orderQueue: [], orders: [], orderPayDue: 0,
      hay: TUNE.startHay, earned: 0, heuPaid: 0, posted: 0, filledN: 0, missedN: 0
    };
    if (tut) { st.buyers = TUNE.orderBuyers.slice(); for (var k = 0; k < 2; k++) st.ready.push({ uid: nid(st, 'm'), made: 1 }); }
    var ev = []; morningCans(st, ev); pinOrders(st, ev);
    return st;
  }
  function nid(st, p) { st.uid++; return p + st.uid; }
  function cansFor(st, ci) {
    if (st.tut && TUNE.tutCans[st.day]) return TUNE.tutCans[st.day][ci] || 0;
    var r = rng((st.seed ^ Math.imul(st.day, 0x9E3779B1) ^ Math.imul(ci + 1, 0x85EBCA6B)) >>> 0)();
    r = rng(((r * 4294967296) >>> 0) ^ 0x5bd1e995)();
    return r < TUNE.cansOdds[0] ? 0 : r < TUNE.cansOdds[1] ? 1 : 2;
  }
  function morningCans(st, ev) {
    st.cows.forEach(function (c, ci) {
      if (c.hungry) { ev.push({ type: 'hungry', cow: ci, name: c.name, nights: c.hungry }); return; } // not fed last night: no milk
      var n = cansFor(st, ci);
      for (var k = 0; k < n; k++) { var can = { uid: nid(st, 'c'), cow: ci, made: st.day }; st.cans.push(can); ev.push({ type: 'can', uid: can.uid, cow: ci, name: c.name, idx: st.cans.length - 1 }); }
      if (!n) ev.push({ type: 'dry', cow: ci, name: c.name }); // no milk from her today
    });
  }

  // ------------------------------------------------------------ derived
  function kindOf(st, day) {
    if (TUNE.sundays.indexOf(day) >= 0) return 'sunday';
    if (st.rain.indexOf(day) >= 0) return 'rain';
    return 'normal';
  }
  function tierOf(age) { for (var i = 0; i < TUNE.tiers.length; i++) if (age >= TUNE.tiers[i][0] && age <= TUNE.tiers[i][1]) return TUNE.tiers[i][2]; return 'alt'; }
  function wheelGood(w) { return w.berg ? (w.age >= TUNE.bergAge ? 'berg' : 'reift') : tierOf(w.age); }
  function kettleCap(st, k) { return k ? 0 : TUNE.kettle[st.lv.kessi - 1]; }
  function cellarCap(st) { return TUNE.cellar[st.lv.keller - 1]; }
  function cowCap(st) { return TUNE.meadow[st.lv.weide - 1]; }
  function shelfCap(st) { return TUNE.shelf[0]; }
  function bergOk(st) { return st.lv.keller >= TUNE.bergKeller; }
  function heuPer(day) { for (var i = 0; i < TUNE.heu.length; i++) if (day <= TUNE.heu[i][0]) return TUNE.heu[i][1]; return TUNE.heu[TUNE.heu.length - 1][1]; }
  // today's ladders: base, + sign rungs, +2 Sunday, -2 rain. Extra rungs continue the last drop, floor 1.
  function ladders(st, day) {
    day = day || st.day;
    var extra = TUNE.schildRungs[st.lv.schild - 1], kind = kindOf(st, day);
    if (kind === 'sunday') extra += 2; else if (kind === 'rain') extra -= 2;
    var out = {};
    GOODS.forEach(function (g) {
      var base = TUNE.ladders[g].slice();
      var drop = base.length > 1 ? base[base.length - 2] - base[base.length - 1] : 0;
      if (extra > 0) for (var i = 0; i < extra; i++) base.push(Math.max(1, base[base.length - 1] - Math.round(drop * TUNE.extraDrop)));
      else if (extra < 0) base = base.slice(0, Math.max(0, base.length + extra));
      out[g] = base;
    });
    return out;
  }
  function cost(st, id) {
    if (id === 'heu') return heuPer(st.day);
    if (id === 'kuh') return TUNE.cowCost + TUNE.cowStep * st.cowsBought;
    var u = TUNE.ups[id]; if (!u) return null;
    var lv = st.lv[id]; if (lv >= u.max) return null;
    return u.costs[lv - u.lv0];
  }
  function cowsTotal(st) { return st.cows.length + st.cowsPending.length - (st.cowLeaves ? 1 : 0); }
  function canBuy(st, id) {
    if (st.phase !== 'evening') return { ok: false, why: 'phase' };
    if (UPGRADES.indexOf(id) < 0 && id !== 'heu') return { ok: false, why: 'unknown' };
    if (id === 'heu' && st.hay >= TUNE.hayMax) return { ok: false, why: 'max' };
    var c = cost(st, id); if (c == null) return { ok: false, why: 'max' };
    var u = TUNE.ups[id]; if (u && u.req && st.lv[u.req[0]] < u.req[1]) return { ok: false, why: 'req', cost: c };
    if (id === 'kuh') { if (cowsTotal(st) >= cowCap(st)) return { ok: false, why: 'weide voll', cost: c }; if (!st.cowQueue.length) return { ok: false, why: 'max' }; }
    if (st.cash < c) return { ok: false, why: 'cash', cost: c };
    return { ok: true, cost: c };
  }
  function wheelValue(w) { var g = wheelGood(w); return g === 'reift' ? 0 : TUNE.ladders[g][0]; }
  function cellarValue(st) { return st.cellar.reduce(function (s, w) { return s + (w.pending ? 0 : wheelValue(w)); }, 0); }
  // Hof (v7.1): line items of everything owned, each at the price paid. Every upgrade level is a line; the cows are one line,
  // bought cows at their price, the starting cows at TUNE.cowCost; a cow leaving tonight no longer counts.
  var UPLABEL = { kessi: 'Kessi', keller: 'Keller', weide: 'Weide', schild: 'Schild', kuehl: 'Kühlschrank' };
  function hofItems(st) {
    var items = [];
    for (var id in TUNE.ups) {
      var u = TUNE.ups[id];
      for (var l = u.lv0; l < st.lv[id]; l++) items.push({ id: id, lv: l + 1, label: u.max > 1 ? UPLABEL[id] + ' Stufe ' + (l + 1) : UPLABEL[id], value: u.costs[l - u.lv0] });
    }
    var n = 0, v = 0;
    st.cows.concat(st.cowsPending).forEach(function (c) { if (c.name === st.cowLeaves) return; n++; v += c.paid || TUNE.cowCost; });
    if (n) items.push({ id: 'kuh', lv: n, label: n === 1 ? '1 Kuh' : n + ' Kühe', value: v });
    return items;
  }
  function hof(st) { return hofItems(st).reduce(function (a, it) { return a + it.value; }, 0); }
  function ruf(st) { return st.posted ? Math.round(100 * st.filledN / st.posted) : 0; }
  // Score (v7.1): (Geld + Hof) x (1 + share of orders filled). 0 posted counts as 100%.
  function tally(st) {
    var items = hofItems(st), hofTotal = items.reduce(function (a, it) { return a + it.value; }, 0);
    var pct = st.posted ? st.filledN / st.posted : 1, subtotal = st.cash + hofTotal, faktor = 1 + pct;
    var t = { einkommen: st.earned, hof: hofTotal, ruf: ruf(st), filled: st.filledN, posted: st.posted, kessi: kettleCap(st, 0), cows: st.cows.length,
      geld: st.cash, hofItems: items, hofTotal: hofTotal, subtotal: subtotal,
      fill: { done: st.filledN, posted: st.posted, pct: Math.round(100 * pct) }, faktor: Math.round(faktor * 100) / 100 };
    t.score = Math.round(subtotal * faktor); t.rufBonus = t.score - subtotal; t.stars = stars(t.score);
    var nx = TUNE.stars[t.stars]; t.next = nx === undefined ? null : { stars: t.stars + 1, need: nx - t.score };
    return t;
  }
  function stars(sc) { var n = 0; TUNE.stars.forEach(function (x) { if (sc >= x) n++; }); return n; }
  function score(st) { return tally(st).score; }
  function orderPay(goods, trust) { var sum = 0; goods.forEach(function (g) { sum += TUNE.ladders[g][0]; }); return Math.round(sum * (TUNE.orderPayK + TUNE.orderTrustK * (trust || 0)) / 5) * 5; }
  function openOrders(st) { return st.orders.filter(function (o) { return o.status === 'open'; }); }
  function wheelBy(st, uid) { for (var i = 0; i < st.cellar.length; i++) if (st.cellar[i].uid === uid) return st.cellar[i]; return null; }
  // which good a thing is: milch, mutschli, or the wheel's tier ('reift' for a young Bergkäse)
  function goodOf(st, from, ref) {
    if (from === 'shelf' || from === 'wagon') {
      var it = st[from][ref]; if (!it) return null;
      if (it.good !== 'wheel') return { good: it.good, item: it };
      var w = wheelBy(st, it.uid); return w ? { good: wheelGood(w), item: it, wheel: w } : null;
    }
    if (from === 'cellar') { var c = st.cellar.filter(function (x) { return x.slot === ref && x.at === 'cellar' && !x.pending; })[0]; return c ? { good: wheelGood(c), wheel: c } : null; }
    return null;
  }
  // the wagon as stacks by good, in GOODS order: [{good, idx:[wagon indices], n}]
  function stacks(st) {
    var by = {};
    st.wagon.forEach(function (it, i) { var g = goodOf(st, 'wagon', i); if (!g) return; (by[g.good] = by[g.good] || []).push(i); });
    return GOODS.filter(function (g) { return by[g]; }).map(function (g) { return { good: g, idx: by[g], n: by[g].length }; });
  }
  // the first good an open order still needs: shelf first, then the wagon, then the cellar
  function findFill(st, orderId) {
    var o = st.orders.filter(function (x) { return x.id === orderId && x.status === 'open'; })[0]; if (!o) return null;
    var need = o.items.filter(function (it) { return !it.uid; }).map(function (it) { return it.good; });
    var srcs = ['shelf', 'wagon'];
    for (var s = 0; s < srcs.length; s++) for (var i = 0; i < st[srcs[s]].length; i++) { var g = goodOf(st, srcs[s], i); if (g && need.indexOf(g.good) >= 0) return { order: o.id, from: srcs[s], ref: i }; }
    var wheels = st.cellar.filter(function (x) { return x.at === 'cellar' && !x.pending; }).sort(function (a, b) { return a.slot - b.slot; });
    for (var k = 0; k < wheels.length; k++) if (need.indexOf(wheelGood(wheels[k])) >= 0) return { order: o.id, from: 'cellar', ref: wheels[k].slot };
    return null;
  }
  function orderTier(day) { return day <= 8 ? 'early' : day <= 15 ? 'mid' : 'late'; }
  function makeOrder(st, n) {
    var k = st.orderSeq++, R = rng((st.seed ^ Math.imul(k + 1, 0x2545F491) ^ 0x6F4F2A1D) >>> 0);
    var buyer = st.buyers[k % st.buyers.length], trust = st.trust[buyer] || 0, tier = orderTier(st.day), pool = TUNE.orderPool[tier];
    var goods = st.tut && st.day === 2 ? TUNE.tutOrder.slice() : pool[Math.floor(R() * pool.length)].slice();
    if (trust >= 2 && goods.length < 5) goods.push(bergOk(st) && st.day >= 12 && R() < 0.5 ? 'berg' : TUNE.orderExtra[tier]);
    var due = TUNE.orderDue[0] + Math.floor(R() * (TUNE.orderDue[1] - TUNE.orderDue[0] + 1));
    return { id: 'o' + (k + 1), buyer: buyer, goods: goods, dueIn: due, pay: orderPay(goods, trust), trust: trust, asked: st.day };
  }
  // how many new orders a morning brings: every 2 days from day 2, daily from day 10, one or two from day 16, none after orderLast
  function ordersToday(st) {
    var d = st.day;
    if (d < TUNE.orderFirst || d > TUNE.orderLast) return 0;
    if (d < TUNE.orderDaily) return (d - TUNE.orderFirst) % 2 === 0 ? 1 : 0;
    if (d < TUNE.orderDouble) return 1;
    return 1 + (rng((st.seed ^ Math.imul(d, 0x27D4EB2F) ^ 0x165667B1) >>> 0)() < TUNE.orderDoubleP ? 1 : 0);
  }
  function pinOrders(st, ev) {
    for (var n = ordersToday(st); n > 0; n--) st.orderQueue.push(makeOrder(st));
    // a queued order is pinned only while it can still be filled in time (due <= last day, at least one more day after today)
    while (st.orderQueue.length && openOrders(st).length < TUNE.orderOpenMax && st.day < TUNE.days) {
      var p = st.orderQueue.shift();
      var o = { id: p.id, buyer: p.buyer, items: p.goods.map(function (g) { return { good: g, uid: null, ret: null }; }), pinned: st.day, due: Math.min(TUNE.days, st.day + p.dueIn), pay: p.pay, trust: p.trust, status: 'open' };
      st.orders.push(o); st.posted++;
      ev.push({ type: 'order', id: o.id, buyer: o.buyer, goods: p.goods.slice(), due: o.due, pay: o.pay, trust: o.trust, asked: p.asked, queued: st.orderQueue.length });
    }
  }
  // a slot is held only by a wheel in the cellar (or curing there tonight); wheels on the wagon or shelf hold none
  function freeSlot(st) { var used = {}; st.cellar.forEach(function (w) { if (w.at === 'cellar') used[w.slot] = 1; }); for (var i = 0; i < cellarCap(st); i++) if (!used[i]) return i; return -1; }
  function wheelHome(st, w) { var fs = freeSlot(st); if (fs < 0) return false; w.at = 'cellar'; w.slot = fs; return true; }
  function keepsMutschli(st) { return TUNE.mutschliKeeps + (st.lv.kuehl ? TUNE.kuehlMutschli : 0); }

  // ------------------------------------------------------------ actions
  function fail(st, why) { return { ok: false, state: st, events: [], why: why }; }
  // inPlace (sim rollouts only): mutate st0 instead of a copy. Every check runs before any change, so a failed action leaves it intact.
  function act(st0, a, inPlace) {
    if (!st0 || !a) return fail(st0, 'bad');
    var t = a.t || a.type, st = inPlace ? st0 : clone(st0), ev = [], ph = st.phase;
    var inMake = ph === 'make';
    switch (t) {
      case 'go': {
        if (ph !== 'dawn') return fail(st0, 'phase');
        st.phase = 'make'; ev.push({ type: 'go', day: st.day });
        break;
      }
      case 'toKettle': {
        if (!inMake) return fail(st0, 'phase');
        var k = a.k ? 1 : 0, i = a.can | 0, K = st.kettles[k]; if (!st.cans[i]) return fail(st0, 'nocan');
        if (!kettleCap(st, k) || !K) return fail(st0, 'no kettle');
        if (K.used >= kettleCap(st, k)) return fail(st0, 'kettle full');
        var can = st.cans.splice(i, 1)[0]; K.used++; K.pending++;
        ev.push({ type: 'pour', uid: can.uid, k: k, used: K.used, cap: kettleCap(st, k), pending: K.pending });
        break;
      }
      case 'make': {
        if (!inMake) return fail(st0, 'phase');
        var km = a.k ? 1 : 0, Km = st.kettles[km]; if (!Km) return fail(st0, 'no kettle');
        if (a.kind === 'mutschli') {
          if (Km.pending < 1) return fail(st0, 'empty');
          Km.pending -= 1;
          var m = { uid: nid(st, 'm') }; st.overnight.push(m);
          ev.push({ type: 'made', kind: 'mutschli', k: km, uid: m.uid, overnight: st.overnight.length, pending: Km.pending });
        } else if (a.kind === 'laib' || a.kind === 'berg') {
          var berg = a.kind === 'berg', need = berg ? 3 : 2;
          if (berg && !bergOk(st)) return fail(st0, 'locked');
          if (Km.pending < need) return fail(st0, 'need ' + need);
          var slot = freeSlot(st); if (slot < 0) return fail(st0, 'keller voll');
          Km.pending -= need;
          var w = { uid: nid(st, 'w'), age: 0, slot: slot, at: 'cellar', pending: true }; if (berg) w.berg = true;
          st.cellar.push(w);
          ev.push({ type: 'made', kind: a.kind, k: km, uid: w.uid, slot: slot, pending: Km.pending });
        } else return fail(st0, 'kind');
        break;
      }
      case 'load': {
        if (!inMake) return fail(st0, 'phase');
        if (a.from === 'can') {
          var ci = a.i != null ? a.i | 0 : a.can | 0; if (!st.cans[ci]) return fail(st0, 'nocan');
          var c2 = st.cans.splice(ci, 1)[0]; st.wagon.push({ uid: c2.uid, good: 'milch', made: c2.made || st.day });
          ev.push({ type: 'loaded', uid: c2.uid, good: 'milch', from: 'can' });
        } else if (a.from === 'ready') {
          var mu = st.ready[a.i | 0]; if (!mu) return fail(st0, 'none');
          st.ready.splice(a.i | 0, 1); st.wagon.push({ uid: mu.uid, good: 'mutschli', made: mu.made });
          ev.push({ type: 'loaded', uid: mu.uid, good: 'mutschli', from: 'ready' });
        } else if (a.from === 'cellar') {
          var wh = st.cellar.filter(function (x) { return x.slot === (a.slot | 0) && x.at === 'cellar'; })[0];
          if (!wh || wh.pending) return fail(st0, 'noslot');
          if (wheelGood(wh) === 'reift') return fail(st0, 'reift');
          var oldSlot = wh.slot; wh.at = 'wagon'; wh.slot = -1; st.wagon.push({ uid: wh.uid, good: 'wheel' }); // its slot is free at once
          ev.push({ type: 'loaded', uid: wh.uid, good: wheelGood(wh), from: 'cellar', slot: oldSlot });
        } else return fail(st0, 'from');
        break;
      }
      case 'unload': {
        if (!inMake) return fail(st0, 'phase');
        var u = st.wagon[a.i | 0]; if (!u) return fail(st0, 'none');
        if (u.good === 'wheel' && freeSlot(st) < 0) return fail(st0, 'keller voll');
        st.wagon.splice(a.i | 0, 1);
        if (u.good === 'milch') { st.cans.push({ uid: u.uid, cow: -1, made: u.made }); ev.push({ type: 'unloaded', uid: u.uid, good: 'milch', to: 'cans', idx: st.cans.length - 1 }); }
        else if (u.good === 'mutschli') { st.ready.push({ uid: u.uid, made: u.made }); ev.push({ type: 'unloaded', uid: u.uid, good: 'mutschli', to: 'ready', idx: st.ready.length - 1 }); }
        else { var wu = wheelBy(st, u.uid); wheelHome(st, wu); ev.push({ type: 'unloaded', uid: u.uid, good: wheelGood(wu), to: 'cellar', slot: wu.slot }); }
        break;
      }
      case 'stock': {
        if (!inMake) return fail(st0, 'phase');
        var s1 = st.wagon[a.i | 0]; if (!s1) return fail(st0, 'none');
        if (st.shelf.length >= shelfCap(st)) return fail(st0, 'shelf full');
        st.wagon.splice(a.i | 0, 1); st.shelf.push(s1);
        if (s1.good === 'wheel') wheelBy(st, s1.uid).at = 'shelf';
        ev.push({ type: 'stocked', uid: s1.uid, good: goodOf(st, 'shelf', st.shelf.length - 1).good, shelfIdx: st.shelf.length - 1 });
        break;
      }
      case 'unstock': {
        if (!inMake) return fail(st0, 'phase');
        var s2 = st.shelf[a.i | 0]; if (!s2) return fail(st0, 'none');
        st.shelf.splice(a.i | 0, 1); st.wagon.push(s2);
        if (s2.good === 'wheel') wheelBy(st, s2.uid).at = 'wagon';
        ev.push({ type: 'unstocked', uid: s2.uid, good: goodOf(st, 'wagon', st.wagon.length - 1).good });
        break;
      }
      case 'fill': {
        if (!inMake && ph !== 'dawn') return fail(st0, 'phase');
        var ord = st.orders.filter(function (x) { return x.id === a.order && x.status === 'open'; })[0]; if (!ord) return fail(st0, 'no order');
        var ref = a.from === 'cellar' ? a.slot | 0 : a.i | 0, gd = goodOf(st, a.from, ref); if (!gd) return fail(st0, 'nothing');
        var slotIt = ord.items.filter(function (it) { return !it.uid && it.good === gd.good; })[0]; if (!slotIt) return fail(st0, 'not wanted');
        var uidF = gd.item ? gd.item.uid : gd.wheel.uid;
        if (gd.item) st[a.from].splice(ref, 1);
        if (gd.wheel) st.cellar = st.cellar.filter(function (x) { return x.uid !== gd.wheel.uid; });
        slotIt.uid = uidF; slotIt.ret = gd.wheel ? { kind: 'wheel', age: gd.wheel.age, berg: !!gd.wheel.berg } : { kind: gd.item.good, made: gd.item.made };
        ev.push({ type: 'ticked', order: ord.id, k: ord.items.indexOf(slotIt), uid: uidF, good: gd.good, from: a.from });
        if (ord.items.every(function (it) { return it.uid; })) {
          ord.status = 'filled'; st.orderPayDue += ord.pay;
          var tr = st.trust[ord.buyer] = Math.min(3, (st.trust[ord.buyer] || 0) + 1);
          st.filledN++;
          ev.push({ type: 'filled', order: ord.id, buyer: ord.buyer, pay: ord.pay, trust: tr });
        }
        break;
      }
      case 'close': {
        if (!inMake) return fail(st0, 'phase');
        var L = ladders(st), next = {}; GOODS.forEach(function (g) { next[g] = 0; });
        ev.push({ type: 'shut', day: st.day, kind: kindOf(st, st.day), ladders: L });
        var keep = [], sales = [];
        st.shelf.forEach(function (item, idx) {
          var gq = goodOf(st, 'shelf', idx), good = gq.good, r = next[good];
          if (good !== 'reift' && r < L[good].length) {
            next[good]++;
            var price = L[good][r]; st.box += price;
            var e = { type: 'sale', uid: item.uid, shelfIdx: idx, good: good, rung: r, price: price, box: st.box };
            ev.push(e); sales.push(e);
            if (gq.wheel) st.cellar = st.cellar.filter(function (x) { return x.uid !== item.uid; });
          } else { ev.push({ type: 'unsold', uid: item.uid, shelfIdx: idx, good: good }); keep.push(item); }
        });
        // the night ahead: milk sours, Mutschli tire, wheels go home; the Kühlschrank protects shelf and wagon
        var kM = keepsMutschli(st), kuehl = !!st.lv.kuehl;
        function overnight(list, where) {
          var out = [];
          list.forEach(function (item) {
            if (item.good === 'milch') { if (kuehl && st.day - item.made < TUNE.kuehlMilk) { out.push(item); ev.push({ type: 'kept', uid: item.uid, good: 'milch', where: where }); } else ev.push({ type: 'sour', uid: item.uid, where: where }); }
            else if (item.good === 'wheel') {
              var w3 = wheelBy(st, item.uid);
              if (wheelHome(st, w3)) ev.push({ type: 'back', uid: item.uid, slot: w3.slot, where: where, to: 'cellar' });
              else { w3.at = 'wagon'; out.push(item); ev.push({ type: 'back', uid: item.uid, slot: -1, where: where, to: 'wagon' }); } // Keller voll: it stays on the wagon
            }
            else if (st.day - item.made + 1 >= kM) ev.push({ type: 'kitchen', uid: item.uid, where: where });
            else out.push(item);
          });
          return out;
        }
        var wagonKeep = overnight(st.wagon, 'wagon'), shelfKeep = overnight(keep, 'shelf');
        // a wheel that found no cellar slot waits on the wagon; the shelf keeps only what is not a wheel
        st.wagon = wagonKeep.concat(shelfKeep.filter(function (it) { return it.good === 'wheel'; }));
        st.shelf = shelfKeep.filter(function (it) { return it.good !== 'wheel'; });
        st.ready = st.ready.filter(function (m) { if (st.day - m.made + 1 >= TUNE.mutschliKeeps) { ev.push({ type: 'kitchen', uid: m.uid, from: 'kessi', where: 'ready' }); return false; } return true; });
        st.cans.forEach(function (c) { ev.push({ type: 'spilled', uid: c.uid }); });
        st.kettles.forEach(function (K2, kk) { if (K2.pending) ev.push({ type: 'spilled', uid: 'kettle' + kk, k: kk, n: K2.pending }); K2.pending = 0; });
        st.cans = [];
        st.lastSales = sales.map(function (e) { return { good: e.good, rung: e.rung, price: e.price }; });
        st.phase = 'dusk';
        ev.push({ type: 'dusk', box: st.box, sold: sales.length });
        break;
      }
      case 'tip': {
        if (ph !== 'dusk') return fail(st0, 'phase');
        st.orders.forEach(function (o) { if (o.status === 'filled') { st.cash += o.pay; st.earned += o.pay; ev.push({ type: 'orderPaid', order: o.id, buyer: o.buyer, pay: o.pay }); } });
        st.orders = st.orders.filter(function (o) { return o.status !== 'filled'; }); st.orderPayDue = 0;
        var amt = st.box; st.cash += amt; st.earned += amt; st.box = 0;
        st.log.push({ day: st.day, take: amt });
        ev.push({ type: 'tipped', amount: amt, cashAfter: st.cash });
        st.phase = 'evening';
        break;
      }
      case 'buy': {
        var chk = canBuy(st, a.id); if (!chk.ok) return fail(st0, chk.why);
        st.cash -= chk.cost;
        if (a.id === 'heu') {
          st.hay++; st.heuPaid += chk.cost;
          ev.push({ type: 'bought', id: 'heu', hay: st.hay, cost: chk.cost, cashAfter: st.cash });
        } else if (a.id === 'kuh') {
          var name = st.cowQueue.shift(); st.cowsPending.push({ name: name, paid: chk.cost }); st.cowsBought++;
          ev.push({ type: 'bought', id: 'kuh', name: name, cost: chk.cost, cashAfter: st.cash });
        } else {
          st.lv[a.id]++;
          ev.push({ type: 'bought', id: a.id, level: st.lv[a.id], cost: chk.cost, cashAfter: st.cash });
        }
        break;
      }
      case 'nextDay': {
        if (ph !== 'evening') return fail(st0, 'phase');
        st.cellar.forEach(function (w) { if (!w.pending) w.age++; });
        var night = [];
        st.cellar.forEach(function (w) { if (w.pending) { w.pending = false; w.age = 0; night.push({ type: 'cured', uid: w.uid, slot: w.slot, berg: !!w.berg }); } });
        st.overnight.forEach(function (m) { st.ready.push({ uid: m.uid, made: st.day + 1 }); night.push({ type: 'ready', uid: m.uid, idx: st.ready.length - 1 }); });
        st.overnight = [];
        if (st.day >= TUNE.days) {
          // the summer is over: orders still open count as missed
          st.orders.forEach(function (o) { if (o.status === 'open') { o.status = 'missed'; o.missedDay = st.day + 1; st.missedN++; } });
          st.phase = 'end';
          var ta = tally(st);
          ev.push({ type: 'end', cash: st.cash, cellar: cellarValue(st), wheels: st.cellar.length, score: ta.score, tally: ta, stars: ta.stars, target: st.target, beaten: ta.score >= st.target });
          break;
        }
        // the night: every cow on the alp eats a bale, oldest first; the rest go hungry
        var fed = 0, hungryN = [], leave = [];
        st.cows.forEach(function (c) {
          if (st.hay > 0) { st.hay--; fed++; c.hungry = 0; }
          else { c.hungry = (c.hungry || 0) + 1; hungryN.push(c.name); if (c.hungry >= TUNE.hungryLeave) leave.push(c.name); }
        });
        night.unshift({ type: 'ate', fed: fed, hungry: hungryN, left: st.hay });
        st.day++; st.kettles.forEach(function (K3) { K3.used = 0; K3.pending = 0; });
        ev.push({ type: 'dawn', day: st.day, kind: kindOf(st, st.day), tomorrow: st.day < TUNE.days ? kindOf(st, st.day + 1) : null });
        night.forEach(function (e) { ev.push(e); });
        // orders: yesterday's missed notes blow away, overdue ones are struck (trust -1, their goods go back), new ones are pinned
        st.orders = st.orders.filter(function (o) { if (o.status === 'missed' && o.missedDay < st.day) { ev.push({ type: 'orderGone', order: o.id }); return false; } return true; });
        st.orders.forEach(function (o) {
          if (o.status !== 'open' || o.due >= st.day) return;
          o.status = 'missed'; o.missedDay = st.day; st.missedN++; var back = [];
          st.trust[o.buyer] = Math.max(0, (st.trust[o.buyer] || 0) - 1);
          o.items.forEach(function (it) {
            if (!it.uid) return;
            if (it.ret.kind === 'wheel') {
              var bw = { uid: it.uid, age: it.ret.age + 1, slot: -1, at: 'wagon' }; if (it.ret.berg) bw.berg = true; st.cellar.push(bw);
              if (wheelHome(st, bw)) back.push({ uid: it.uid, to: 'cellar', slot: bw.slot });
              else { st.wagon.push({ uid: it.uid, good: 'wheel' }); back.push({ uid: it.uid, to: 'wagon' }); }
            } else {
              var ret = { uid: it.uid, good: it.ret.kind, made: st.day }; // a fresh start on the wagon
              st.wagon.push(ret); back.push({ uid: it.uid, to: 'wagon' });
            }
          });
          ev.push({ type: 'orderMissed', order: o.id, buyer: o.buyer, back: back, trust: st.trust[o.buyer] });
        });
        pinOrders(st, ev);
        st.cellar.forEach(function (w) {
          if (w.berg) { if (w.age === TUNE.bergAge) ev.push({ type: 'aged', uid: w.uid, slot: w.slot, tier: 'berg' }); }
          else if (w.age > 0 && (w.age === TUNE.tiers[1][0] || w.age === TUNE.tiers[2][0])) ev.push({ type: 'aged', uid: w.uid, slot: w.slot, tier: tierOf(w.age) });
        });
        leave.forEach(function (nm) { // two hungry nights: she leaves on the helicopter; her place on the meadow can be bought again (the last cow stays)
          if (st.cows.length <= 1) return;
          var li = -1; st.cows.forEach(function (c, i) { if (c.name === nm) li = i; });
          if (li >= 0) { st.cows.splice(li, 1); st.cowQueue.push(nm); ev.push({ type: 'cowLeft', name: nm, cow: li }); }
        });
        st.cowsPending.forEach(function (c) { st.cows.push(c); ev.push({ type: 'heli', name: c.name, cow: st.cows.length - 1 }); });
        st.cowsPending = [];
        st.phase = 'dawn';
        morningCans(st, ev);
        break;
      }
      default: return fail(st0, 'unknown action');
    }
    return { ok: true, state: st, events: ev };
  }

  var API = {
    TUNE: TUNE, GOODS: GOODS, UPGRADES: UPGRADES, newRun: newRun, act: act, ladders: ladders, kindOf: kindOf, tierOf: tierOf, wheelGood: wheelGood,
    goodOf: goodOf, stacks: stacks, kettleCap: kettleCap, cellarCap: cellarCap, cowCap: cowCap, shelfCap: shelfCap, bergOk: bergOk, cost: cost, canBuy: canBuy,
    score: score, tally: tally, stars: stars, hof: hof, hofItems: hofItems, ruf: ruf, heuPer: heuPer, ordersToday: ordersToday, cellarValue: cellarValue, freeSlot: freeSlot, cowsTotal: cowsTotal, findFill: findFill, openOrders: openOrders, orderPay: orderPay
  };
  if (root) root.Econ = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
