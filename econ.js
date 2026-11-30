/* Kässeli: econ.js. The Alpsommer economy (bible v2 §2, §8). Pure, deterministic from the seed.
 *
 * window.Econ (also module.exports under node):
 *   var st = Econ.newRun(seed);                   // day 1, phase 'make', the first cans already stand at the barn
 *   var r = Econ.act(st, {t:'toKettle', can:0});  // -> {ok, state, events, why?}; st is never mutated
 * Actions: toKettle{can} make{kind:'mutschli'|'laib'} toHut{can} sendMutschli{i} shelveWheel{slot} unshelve{i}
 *          fill{order, from:'shelf'|'cellar', i|slot}   (v4 orders; helpers findFill(st, orderId), openOrders(st))
 *          close tip buy{id} nextDay
 * v3: each cow gives 1-3 cans a day (seeded per day and cow). The Kessi works overnight: make() queues the batch,
 *     Mutschli appear next morning beside the Kessi (st.ready), a Laib reserves its cellar slot now (pending) and
 *     appears there next morning at age 0. Ladders are steeper; extra rungs continue the table's last drop, floor 1.
 * Helpers: ladders(st) kindOf(st, day) tierOf(age) kettleCap(st) cellarCap(st) cowCap(st) cost(st,id)
 *          canBuy(st,id) score(st) cellarValue(st) TUNE
 * Phases: 'make' (alp + hut, before the latch) -> close -> 'dusk' (box full) -> tip -> 'evening' (buy)
 *         -> nextDay -> 'make' of the next day, or 'end' after the last day.
 */
(function (root) {
  'use strict';

  var TUNE = {
    days: 24, startCash: 20, cansOdds: [0.25, 0.75], shelfCap: 12,
    sundays: [7, 14, 21], rainDays: 2,
    ladders: {
      milch: [4, 3, 2, 1, 1],
      mutschli: [8, 6, 4, 2],
      jung: [14, 10, 6],
      halbhart: [22, 16, 10],
      alt: [34, 24, 14]
    },
    tiers: [[0, 1, 'jung'], [2, 4, 'halbhart'], [5, 1e9, 'alt']], // v4: aging is felt from day 1
    mutschliKeeps: 2,
    kettle: [2, 4, 7], cellar: [3, 6, 10], meadow: [3, 5, 8], hutRungs: [0, 1, 2],
    costs: { kessi: [30, 80], keller: [40, 100], weide: [50, 120], huette: [35, 90] },
    cowCost: 45, cowStep: 15,
    // v4 orders: pinned at the hut on these days, at most 2 open, deadline 4-6 days, pay 1.5x first rungs rounded to 5
    orderDays: [3, 7, 11, 15, 19], orderOpenMax: 2, orderDue: [4, 6], orderPayK: 1.5,
    orderBuyers: ['Hotel am See', 'Familie Caflisch', 'Skihaus Scharmoin', 'Restaurant Lai', 'Pfarrhaus Lantsch'],
    orderPool: {
      early: [['mutschli', 'mutschli', 'mutschli'], ['milch', 'milch', 'jung']],
      mid: [['halbhart', 'halbhart'], ['halbhart', 'mutschli', 'mutschli']],
      late: [['alt', 'alt'], ['alt', 'halbhart', 'mutschli', 'mutschli']]
    },
    target: 400, // Ätti's mark
    startCows: ['Bella', 'Nora'],
    cowNames: ['Wachtel', 'Albula', 'Wanda', 'Fiona', 'Stella', 'Nelke']
  };
  var GOODS = ['milch', 'mutschli', 'jung', 'halbhart', 'alt'];
  var UPGRADES = ['kessi', 'keller', 'weide', 'huette', 'kuh'];

  // ------------------------------------------------------------ rng (mulberry32)
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function newRun(seed) {
    seed = (seed >>> 0) || 1;
    var R = rng(seed);
    // two rain days, never day 1, never a Sunday, never back to back
    var rain = [];
    while (rain.length < TUNE.rainDays) {
      var d = 2 + Math.floor(R() * (TUNE.days - 1));
      if (TUNE.sundays.indexOf(d) >= 0 || rain.indexOf(d) >= 0 || rain.indexOf(d - 1) >= 0 || rain.indexOf(d + 1) >= 0) continue;
      rain.push(d);
    }
    rain.sort(function (a, b) { return a - b; });
    var names = TUNE.cowNames.slice();
    for (var i = names.length - 1; i > 0; i--) { var j = Math.floor(R() * (i + 1)), t = names[i]; names[i] = names[j]; names[j] = t; }
    // the summer's orders, seeded: rising difficulty, a buyer each, a deadline 4-6 days after pinning
    var buyers = TUNE.orderBuyers.slice();
    for (var bi = buyers.length - 1; bi > 0; bi--) { var bj = Math.floor(R() * (bi + 1)), bt = buyers[bi]; buyers[bi] = buyers[bj]; buyers[bj] = bt; }
    var plan = TUNE.orderDays.map(function (d, k) {
      var tier = k < 2 ? 'early' : k < 4 ? 'mid' : 'late', pool = TUNE.orderPool[tier], goods = pool[Math.floor(R() * pool.length)];
      return { id: 'o' + (k + 1), day: d, buyer: buyers[k % buyers.length], goods: goods.slice(), dueIn: TUNE.orderDue[0] + Math.floor(R() * (TUNE.orderDue[1] - TUNE.orderDue[0] + 1)), pay: orderPay(goods) };
    });
    var st = {
      v: 2, seed: seed, day: 1, phase: 'make', cash: TUNE.startCash, box: 0,
      lv: { kessi: 1, keller: 1, weide: 1, huette: 1 },
      cows: TUNE.startCows.map(function (n) { return { name: n }; }),
      cowQueue: names, cowsPending: [], cowsBought: 0,
      rain: rain, uid: 0,
      cans: [], kettleUsed: 0, kettlePending: 0,
      shelf: [], ready: [], overnight: [],           // [{uid, good:'milch'|'mutschli'|'wheel', made?, wheel uid?}] in selling order
      cellar: [],          // [{uid, age, slot, shelved}]
      log: [], lastSales: [],
      orderPlan: plan, orderQueue: [], orders: [], orderPayDue: 0
    };
    morningCans(st, []);
    return st;
  }
  function nid(st, p) { st.uid++; return p + st.uid; }
  function cansFor(st, ci) {
    var r = rng((st.seed ^ Math.imul(st.day, 0x9E3779B1) ^ Math.imul(ci + 1, 0x85EBCA6B)) >>> 0)();
    r = rng(((r * 4294967296) >>> 0) ^ 0x5bd1e995)();
    return r < TUNE.cansOdds[0] ? 1 : r < TUNE.cansOdds[1] ? 2 : 3;
  }
  function morningCans(st, ev) {
    st.cows.forEach(function (c, ci) {
      var n = cansFor(st, ci);
      for (var k = 0; k < n; k++) { var can = { uid: nid(st, 'c') , cow: ci }; st.cans.push(can); ev.push({ type: 'can', uid: can.uid, cow: ci, name: c.name, idx: st.cans.length - 1 }); }
    });
  }

  // ------------------------------------------------------------ derived
  function kindOf(st, day) {
    if (TUNE.sundays.indexOf(day) >= 0) return 'sunday';
    if (st.rain.indexOf(day) >= 0) return 'rain';
    return 'normal';
  }
  function tierOf(age) { for (var i = 0; i < TUNE.tiers.length; i++) if (age >= TUNE.tiers[i][0] && age <= TUNE.tiers[i][1]) return TUNE.tiers[i][2]; return 'alt'; }
  function kettleCap(st) { return TUNE.kettle[st.lv.kessi - 1]; }
  function cellarCap(st) { return TUNE.cellar[st.lv.keller - 1]; }
  function cowCap(st) { return TUNE.meadow[st.lv.weide - 1]; }
  // today's ladders: base, + hut rungs, +2 Sunday, -2 rain. Extra rungs repeat the last price.
  function ladders(st, day) {
    day = day || st.day;
    var extra = TUNE.hutRungs[st.lv.huette - 1], kind = kindOf(st, day);
    if (kind === 'sunday') extra += 2; else if (kind === 'rain') extra -= 2;
    var out = {};
    GOODS.forEach(function (g) {
      var base = TUNE.ladders[g].slice();
      var drop = base.length > 1 ? base[base.length - 2] - base[base.length - 1] : 0;
      if (extra > 0) for (var i = 0; i < extra; i++) base.push(Math.max(1, base[base.length - 1] - drop));
      else if (extra < 0) base = base.slice(0, Math.max(0, base.length + extra));
      out[g] = base;
    });
    return out;
  }
  function cost(st, id) {
    if (id === 'kuh') return TUNE.cowCost + TUNE.cowStep * st.cowsBought;
    var lv = st.lv[id]; if (!lv || lv >= 3) return null;
    return TUNE.costs[id][lv - 1];
  }
  function cowsTotal(st) { return st.cows.length + st.cowsPending.length; }
  function canBuy(st, id) {
    if (st.phase !== 'evening') return { ok: false, why: 'phase' };
    if (UPGRADES.indexOf(id) < 0) return { ok: false, why: 'unknown' };
    var c = cost(st, id); if (c == null) return { ok: false, why: 'max' };
    if (id === 'kuh') { if (cowsTotal(st) >= cowCap(st)) return { ok: false, why: 'weide voll' }; if (!st.cowQueue.length) return { ok: false, why: 'max' }; }
    if (st.cash < c) return { ok: false, why: 'cash' };
    return { ok: true, cost: c };
  }
  function wheelValue(age) { return TUNE.ladders[tierOf(age)][0]; }
  function cellarValue(st) { return st.cellar.reduce(function (s, w) { return s + (w.pending ? 0 : wheelValue(w.age)); }, 0); }
  function score(st) { return st.cash + st.box + cellarValue(st); }
  function orderPay(goods) { var sum = 0; goods.forEach(function (g) { sum += TUNE.ladders[g][0]; }); return Math.round(sum * TUNE.orderPayK / 5) * 5; }
  function openOrders(st) { return st.orders.filter(function (o) { return o.status === 'open'; }); }
  // which good a thing is, for orders: milch, mutschli, or the wheel's tier
  function goodOf(st, from, ref) {
    if (from === 'shelf') { var it = st.shelf[ref]; if (!it) return null; if (it.good !== 'wheel') return { good: it.good, item: it }; var w = st.cellar.filter(function (x) { return x.uid === it.uid; })[0]; return w ? { good: tierOf(w.age), item: it, wheel: w } : null; }
    if (from === 'cellar') { var c = st.cellar.filter(function (x) { return x.slot === ref && !x.shelved && !x.pending; })[0]; return c ? { good: tierOf(c.age), wheel: c } : null; }
    return null;
  }
  // the first good at the hut that an open order still needs: {order, from, ref} or null (shelf first, then the cellar bench)
  function findFill(st, orderId) {
    var o = st.orders.filter(function (x) { return x.id === orderId && x.status === 'open'; })[0]; if (!o) return null;
    var need = o.items.filter(function (it) { return !it.uid; }).map(function (it) { return it.good; });
    for (var i = 0; i < st.shelf.length; i++) { var g = goodOf(st, 'shelf', i); if (g && need.indexOf(g.good) >= 0) return { order: o.id, from: 'shelf', ref: i }; }
    var wheels = st.cellar.filter(function (x) { return !x.shelved && !x.pending; }).sort(function (a, b) { return a.slot - b.slot; });
    for (var k = 0; k < wheels.length; k++) if (need.indexOf(tierOf(wheels[k].age)) >= 0) return { order: o.id, from: 'cellar', ref: wheels[k].slot };
    return null;
  }
  function pinOrders(st, ev) {
    TUNE.orderDays.forEach(function (d, k) { if (d === st.day) st.orderQueue.push(st.orderPlan[k]); });
    while (st.orderQueue.length && openOrders(st).length < TUNE.orderOpenMax) {
      var p = st.orderQueue.shift();
      var o = { id: p.id, buyer: p.buyer, items: p.goods.map(function (g) { return { good: g, uid: null, ret: null }; }), pinned: st.day, due: st.day + p.dueIn, pay: p.pay, status: 'open' };
      st.orders.push(o);
      ev.push({ type: 'order', id: o.id, buyer: o.buyer, goods: p.goods.slice(), due: o.due, pay: o.pay });
    }
  }
  function freeSlot(st) { var used = {}; st.cellar.forEach(function (w) { used[w.slot] = 1; }); for (var i = 0; i < cellarCap(st); i++) if (!used[i]) return i; return -1; }

  // ------------------------------------------------------------ actions
  function fail(st, why) { return { ok: false, state: st, events: [], why: why }; }
  function act(st0, a) {
    if (!st0 || !a) return fail(st0, 'bad');
    var t = a.t || a.type, st = clone(st0), ev = [];
    switch (t) {
      case 'toKettle': {
        if (st.phase !== 'make') return fail(st0, 'phase');
        var i = a.can | 0; if (!st.cans[i]) return fail(st0, 'nocan');
        if (st.kettleUsed >= kettleCap(st)) return fail(st0, 'kettle full');
        var can = st.cans.splice(i, 1)[0]; st.kettleUsed++; st.kettlePending++;
        ev.push({ type: 'pour', uid: can.uid, used: st.kettleUsed, cap: kettleCap(st), pending: st.kettlePending });
        break;
      }
      case 'make': {
        if (st.phase !== 'make') return fail(st0, 'phase');
        if (a.kind === 'mutschli') {
          if (st.kettlePending < 1) return fail(st0, 'empty');
          st.kettlePending -= 1;
          var m = { uid: nid(st, 'm') };
          st.overnight.push(m);
          ev.push({ type: 'made', kind: 'mutschli', uid: m.uid, overnight: st.overnight.length, pending: st.kettlePending });
        } else if (a.kind === 'laib') {
          if (st.kettlePending < 2) return fail(st0, 'need 2');
          var slot = freeSlot(st); if (slot < 0) return fail(st0, 'keller voll');
          st.kettlePending -= 2;
          var w = { uid: nid(st, 'w'), age: 0, slot: slot, shelved: false, pending: true };
          st.cellar.push(w);
          ev.push({ type: 'made', kind: 'laib', uid: w.uid, slot: slot, pending: st.kettlePending });
        } else return fail(st0, 'kind');
        break;
      }
      case 'toHut': {
        if (st.phase !== 'make') return fail(st0, 'phase');
        var k = a.can | 0; if (!st.cans[k]) return fail(st0, 'nocan');
        if (st.shelf.length >= TUNE.shelfCap) return fail(st0, 'shelf full');
        var c2 = st.cans.splice(k, 1)[0], it = { uid: c2.uid, good: 'milch' };
        st.shelf.push(it);
        ev.push({ type: 'sent', uid: it.uid, shelfIdx: st.shelf.length - 1 });
        break;
      }
      case 'sendMutschli': {
        if (st.phase !== 'make') return fail(st0, 'phase');
        var mi = a.i | 0, mu = st.ready[mi]; if (!mu) return fail(st0, 'none');
        if (st.shelf.length >= TUNE.shelfCap) return fail(st0, 'shelf full');
        st.ready.splice(mi, 1); st.shelf.push({ uid: mu.uid, good: 'mutschli', made: mu.made });
        ev.push({ type: 'sent', uid: mu.uid, good: 'mutschli', shelfIdx: st.shelf.length - 1 });
        break;
      }
      case 'fill': {
        if (st.phase !== 'make') return fail(st0, 'phase');
        var ord = st.orders.filter(function (x) { return x.id === a.order && x.status === 'open'; })[0]; if (!ord) return fail(st0, 'no order');
        var gd = goodOf(st, a.from, a.from === 'shelf' ? a.i | 0 : a.slot | 0); if (!gd) return fail(st0, 'nothing');
        var slotIt = ord.items.filter(function (it) { return !it.uid && it.good === gd.good; })[0]; if (!slotIt) return fail(st0, 'not wanted');
        var uidF = gd.item ? gd.item.uid : gd.wheel.uid;
        if (gd.item) st.shelf.splice(a.i | 0, 1);
        if (gd.wheel) st.cellar = st.cellar.filter(function (x) { return x.uid !== gd.wheel.uid; });
        slotIt.uid = uidF; slotIt.ret = gd.wheel ? { kind: 'wheel', age: gd.wheel.age } : { kind: gd.item.good, made: gd.item.made };
        ev.push({ type: 'ticked', order: ord.id, k: ord.items.indexOf(slotIt), uid: uidF, good: gd.good, from: a.from });
        if (ord.items.every(function (it) { return it.uid; })) { ord.status = 'filled'; st.orderPayDue += ord.pay; ev.push({ type: 'filled', order: ord.id, buyer: ord.buyer, pay: ord.pay }); }
        break;
      }
      case 'shelveWheel': {
        if (st.phase !== 'make') return fail(st0, 'phase');
        var wh = st.cellar.filter(function (x) { return x.slot === (a.slot | 0); })[0];
        if (!wh || wh.shelved || wh.pending) return fail(st0, 'noslot');
        if (st.shelf.length >= TUNE.shelfCap) return fail(st0, 'shelf full');
        wh.shelved = true; st.shelf.push({ uid: wh.uid, good: 'wheel' });
        ev.push({ type: 'shelved', uid: wh.uid, slot: wh.slot, shelfIdx: st.shelf.length - 1, tier: tierOf(wh.age) });
        break;
      }
      case 'unshelve': {
        if (st.phase !== 'make') return fail(st0, 'phase');
        var s = st.shelf[a.i | 0]; if (!s || s.good !== 'wheel') return fail(st0, 'notwheel');
        st.shelf.splice(a.i | 0, 1);
        var w2 = st.cellar.filter(function (x) { return x.uid === s.uid; })[0]; w2.shelved = false;
        ev.push({ type: 'unshelved', uid: s.uid, slot: w2.slot });
        break;
      }
      case 'close': {
        if (st.phase !== 'make') return fail(st0, 'phase');
        var L = ladders(st), next = {}; GOODS.forEach(function (g) { next[g] = 0; });
        ev.push({ type: 'shut', day: st.day, kind: kindOf(st, st.day), ladders: L });
        var keep = [], sales = [];
        st.shelf.forEach(function (item, idx) {
          var good = item.good, wheel = null;
          if (good === 'wheel') { wheel = st.cellar.filter(function (x) { return x.uid === item.uid; })[0]; good = tierOf(wheel.age); }
          var r = next[good];
          if (r < L[good].length) {
            next[good]++;
            var price = L[good][r]; st.box += price;
            var e = { type: 'sale', uid: item.uid, shelfIdx: idx, good: good, rung: r, price: price, box: st.box };
            ev.push(e); sales.push(e);
            if (wheel) st.cellar = st.cellar.filter(function (x) { return x.uid !== wheel.uid; });
          } else {
            ev.push({ type: 'unsold', uid: item.uid, shelfIdx: idx, good: good });
            keep.push(item);
          }
        });
        // evening consequences
        var shelf2 = [];
        keep.forEach(function (item) {
          if (item.good === 'milch') ev.push({ type: 'sour', uid: item.uid });
          else if (item.good === 'wheel') { var w3 = st.cellar.filter(function (x) { return x.uid === item.uid; })[0]; w3.shelved = false; ev.push({ type: 'back', uid: item.uid, slot: w3.slot }); }
          else if (item.good === 'mutschli' && st.day - item.made + 1 >= TUNE.mutschliKeeps) ev.push({ type: 'kitchen', uid: item.uid });
          else shelf2.push(item);
        });
        st.shelf = shelf2;
        st.ready = st.ready.filter(function (m) { if (st.day - m.made + 1 >= TUNE.mutschliKeeps) { ev.push({ type: 'kitchen', uid: m.uid, from: 'kessi' }); return false; } return true; });
        st.cans.forEach(function (c) { ev.push({ type: 'spilled', uid: c.uid }); });
        if (st.kettlePending) ev.push({ type: 'spilled', uid: 'kettle', n: st.kettlePending });
        st.cans = []; st.kettlePending = 0;
        st.lastSales = sales.map(function (e) { return { good: e.good, rung: e.rung, price: e.price }; });
        st.phase = 'dusk';
        ev.push({ type: 'dusk', box: st.box, sold: sales.length });
        break;
      }
      case 'tip': {
        if (st.phase !== 'dusk') return fail(st0, 'phase');
        st.orders.forEach(function (o) { if (o.status === 'filled') { st.cash += o.pay; ev.push({ type: 'orderPaid', order: o.id, buyer: o.buyer, pay: o.pay }); } });
        st.orders = st.orders.filter(function (o) { return o.status !== 'filled'; }); st.orderPayDue = 0;
        var amt = st.box; st.cash += amt; st.box = 0;
        st.log.push({ day: st.day, take: amt });
        ev.push({ type: 'tipped', amount: amt, cashAfter: st.cash });
        st.phase = 'evening';
        break;
      }
      case 'buy': {
        var chk = canBuy(st, a.id); if (!chk.ok) return fail(st0, chk.why);
        st.cash -= chk.cost;
        if (a.id === 'kuh') {
          var name = st.cowQueue.shift(); st.cowsPending.push({ name: name }); st.cowsBought++;
          ev.push({ type: 'bought', id: 'kuh', name: name, cost: chk.cost, cashAfter: st.cash });
        } else {
          st.lv[a.id]++;
          ev.push({ type: 'bought', id: a.id, level: st.lv[a.id], cost: chk.cost, cashAfter: st.cash });
        }
        break;
      }
      case 'nextDay': {
        if (st.phase !== 'evening') return fail(st0, 'phase');
        // the night: wheels age, the Kessi's batch comes out
        st.cellar.forEach(function (w) { if (!w.pending) w.age++; });
        var night = [];
        st.cellar.forEach(function (w) { if (w.pending) { w.pending = false; w.age = 0; night.push({ type: 'cured', uid: w.uid, slot: w.slot }); } });
        st.overnight.forEach(function (m) { st.ready.push({ uid: m.uid, made: st.day + 1 }); night.push({ type: 'ready', uid: m.uid, idx: st.ready.length - 1 }); });
        st.overnight = [];
        if (st.day >= TUNE.days) {
          st.phase = 'end';
          ev.push({ type: 'end', cash: st.cash, cellar: cellarValue(st), wheels: st.cellar.length, score: score(st), target: TUNE.target, beaten: score(st) > TUNE.target });
          break;
        }
        st.day++; st.kettleUsed = 0;
        ev.push({ type: 'dawn', day: st.day, kind: kindOf(st, st.day), tomorrow: st.day < TUNE.days ? kindOf(st, st.day + 1) : null });
        night.forEach(function (e) { ev.push(e); });
        // orders: yesterday's missed notes blow away, overdue ones are struck (their goods go back), new ones are pinned
        st.orders = st.orders.filter(function (o) { if (o.status === 'missed' && o.missedDay < st.day) { ev.push({ type: 'orderGone', order: o.id }); return false; } return true; });
        st.orders.forEach(function (o) {
          if (o.status !== 'open' || o.due >= st.day) return;
          o.status = 'missed'; o.missedDay = st.day; var back = [];
          o.items.forEach(function (it) {
            if (!it.uid) return;
            if (it.ret.kind === 'wheel') {
              var fs = freeSlot(st);
              if (fs >= 0) { st.cellar.push({ uid: it.uid, age: it.ret.age, slot: fs, shelved: false }); back.push({ uid: it.uid, to: 'cellar', slot: fs }); }
              else back.push({ uid: it.uid, to: 'lost' }); // no cellar room: the kitchen has it
            } else if (st.shelf.length < TUNE.shelfCap) {
              var ret = { uid: it.uid, good: it.ret.kind }; if (it.ret.kind === 'mutschli') ret.made = st.day; // a fresh start on the shelf
              st.shelf.push(ret); back.push({ uid: it.uid, to: 'shelf' });
            } else back.push({ uid: it.uid, to: 'lost' });
          });
          ev.push({ type: 'orderMissed', order: o.id, buyer: o.buyer, back: back });
        });
        pinOrders(st, ev);
        st.cellar.forEach(function (w) { if (w.age > 0 && (w.age === TUNE.tiers[1][0] || w.age === TUNE.tiers[2][0])) ev.push({ type: 'aged', uid: w.uid, slot: w.slot, tier: tierOf(w.age) }); });
        st.cowsPending.forEach(function (c) { st.cows.push(c); ev.push({ type: 'heli', name: c.name, cow: st.cows.length - 1 }); });
        st.cowsPending = [];
        st.phase = 'make';
        morningCans(st, ev);
        break;
      }
      default: return fail(st0, 'unknown action');
    }
    return { ok: true, state: st, events: ev };
  }

  var API = {
    TUNE: TUNE, GOODS: GOODS, UPGRADES: UPGRADES, newRun: newRun, act: act, ladders: ladders, kindOf: kindOf, tierOf: tierOf,
    kettleCap: kettleCap, cellarCap: cellarCap, cowCap: cowCap, cost: cost, canBuy: canBuy, score: score,
    cellarValue: cellarValue, freeSlot: freeSlot, cowsTotal: cowsTotal, findFill: findFill, openOrders: openOrders, orderPay: orderPay
  };
  if (root) root.Econ = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
