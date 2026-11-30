#!/usr/bin/env node
/* Kässeli balance harness: node tools/balance-sim.js [--seeds 200] [--seed0 1000] [--workers N] [--tune '{"par":330}']
 *   [--climb 40] [--best 120] [--models random,lazy,cue,greedy,climb,best]
 * Calls rules.js directly (apply with quiet:true, and _evalDay, the same resolver apply uses).
 * Prints the report and the §9 gates; exits 1 on any FAIL.
 */
'use strict';
var path = require('path'), wt = require('worker_threads'), os = require('os');
var R = require(path.join(__dirname, '..', 'rules.js'));
var T = R.TUNE;

function arg(name, def) { var i = process.argv.indexOf('--' + name); return i >= 0 ? process.argv[i + 1] : def; }
var CFG = wt.isMainThread ? {
  seeds: +arg('seeds', 200), seed0: +arg('seed0', 1000), workers: +arg('workers', os.cpus().length),
  climb: +arg('climb', 40), best: +arg('best', 120), tune: JSON.parse(arg('tune', '{}')),
  models: arg('models', 'random,lazy,cue,greedy,climb,best').split(',')
} : wt.workerData.cfg;
function setTune(t) { for (var k in t) T[k] = t[k]; R.retune(); }
setTune(CFG.tune);

var BIDS = R.BUILD_IDS;
function has(a, x) { return a.indexOf(x) !== -1; }
function shuffle(a, r) { return R._shuffle(a, r); }
function A(st, a) { var r = R.apply(st, a, { quiet: true }); if (!r.ok) throw new Error('illegal ' + JSON.stringify(a) + ' ' + r.why + ' day ' + st.day); return r.state; }
function retail(g) { return T.price[g][1]; }

// ------------------------------------------------------------------ day optimizer
// P: {lam: value of a kept non-perishable (x recht price), mu: value of a new pinned drawing per day left, noKids, restarts}
function optDay(st, P, r) {
  var ns = st.spots, pool = [], i, j, p;
  for (i = 0; i < ns; i++) if (st.shelf[i]) pool.push(st.shelf[i]);
  for (i = 0; i < st.basket.length; i++) pool.push(st.basket[i]);
  var np = pool.length, V = pool.map(function (it) { return [0, 1, 2].map(function (l) { return { uid: it.uid, good: it.good, level: l }; }); });
  var daysLeft = T.days - st.day, sh = [null, null, null, null, null, null, null, null];
  var sgHon = st.nails.indexOf('honig') >= 0;
  function value(as, lv) {
    var placed = 0, k;
    for (k = 0; k < 8; k++) sh[k] = null;
    for (k = 0; k < ns; k++) if (as[k] >= 0) { sh[k] = V[as[k]][lv[as[k]]]; placed++; }
    if (np - placed > T.basketCap) return -1e9;
    var e = R._evalDay(st, sh), v = e.income;
    if (P.noKids && e.drawingsNew > 0) return -1e9;
    if (P.lam && daysLeft > 0) {
      var keep = 0, onShelf = {};
      var kv = P.teuer ? function (g) { return T.price[g][2]; } : retail;   // hoarding for Chilbi values stock at the teuer tag
      for (k = 0; k < 8; k++) if (e.shelf[k]) { onShelf[e.shelf[k].uid] = 1; if (!T.perishable[e.shelf[k].good]) keep += (sgHon && e.shelf[k].good === 'honig') ? 20 : kv(e.shelf[k].good); }
      var used = {};
      for (k = 0; k < ns; k++) if (as[k] >= 0) used[as[k]] = 1;
      for (k = 0; k < np; k++) if (!used[k] && !T.perishable[pool[k].good]) keep += (sgHon && pool[k].good === 'honig') ? 20 : kv(pool[k].good);
      v += P.lam * keep;
    }
    if (P.mu && e.drawingsNew > 0) {
      var pinned = Math.max(0, Math.min(T.drawingsWall, st.drawings + e.drawingsNew) - st.drawings);
      v += P.mu * pinned * daysLeft;
    }
    return v;
  }
  function climb(as, lv) {
    var cur = value(as, lv), improved = true, guard = 0;
    while (improved && guard++ < 60) {
      improved = false;
      var placedSet = {};
      for (var k = 0; k < ns; k++) if (as[k] >= 0) placedSet[as[k]] = 1;
      var mv = [];
      for (var s = 0; s < ns; s++) {
        for (var q = 0; q < np; q++) if (!placedSet[q]) mv.push([0, s, q]);
        for (var t = s + 1; t < ns; t++) if (as[s] >= 0 || as[t] >= 0) mv.push([1, s, t]);
        if (as[s] >= 0) { mv.push([2, s]); mv.push([3, s, (lv[as[s]] + 1) % 3]); mv.push([3, s, (lv[as[s]] + 2) % 3]); }
      }
      shuffle(mv, r);
      for (var m = 0; m < mv.length; m++) {
        var M = mv[m], a2 = as.slice(), l2 = lv;
        if (M[0] === 0) a2[M[1]] = M[2];
        else if (M[0] === 1) { a2[M[1]] = as[M[2]]; a2[M[2]] = as[M[1]]; }
        else if (M[0] === 2) a2[M[1]] = -1;
        else { l2 = lv.slice(); l2[as[M[1]]] = M[2]; }
        var v = value(a2, l2);
        if (v > cur) { as = a2; lv = l2; cur = v; improved = true; break; }
      }
    }
    return { as: as, lv: lv, v: cur };
  }
  var order = pool.map(function (_, k) { return k; }).sort(function (a, b) { return retail(pool[b].good) - retail(pool[a].good); });
  var starts = [];
  var s1 = [], l1 = pool.map(function () { return 1; });
  for (j = 0; j < ns; j++) s1.push(j < order.length ? order[j] : -1);
  starts.push([s1, l1]);
  var l2 = l1.slice(); if (order.length) l2[order[0]] = 2; starts.push([s1.slice(), l2]);
  for (i = 0; i < (P.restarts || 1); i++) {
    var ord = shuffle(order.slice(), r), s3 = [], l3 = pool.map(function () { return Math.floor(r() * 3); });
    for (j = 0; j < ns; j++) s3.push(j < ord.length && r() < 0.85 ? ord[j] : -1);
    starts.push([s3, l3]);
  }
  var best = null;
  for (i = 0; i < starts.length; i++) { var c = climb(starts[i][0], starts[i][1]); if (!best || c.v > best.v) best = c; }
  var target = [];
  for (j = 0; j < ns; j++) target.push(best.as[j] >= 0 ? { uid: pool[best.as[j]].uid, level: best.lv[best.as[j]] } : null);
  return target;
}
// turn a target arrangement into legal place/tag actions
function realize(st, target) {
  var ns = st.spots, j, k;
  for (j = 0; j < ns; j++) if (target[j]) {
    var u = target[j].uid, at = -1, bi = -1;
    for (k = 0; k < ns; k++) if (st.shelf[k] && st.shelf[k].uid === u) at = k;
    if (at < 0) for (k = 0; k < st.basket.length; k++) if (st.basket[k].uid === u) bi = k;
    if (at >= 0 && at !== j) st = A(st, { t: 'place', from: { spot: at }, to: { spot: j } });
    else if (bi >= 0) st = A(st, { t: 'place', from: { basket: bi }, to: { spot: j } });
    if (st.shelf[j].level !== target[j].level) st = A(st, { t: 'tag', spot: j, level: target[j].level });
  }
  for (j = 0; j < ns; j++) if (!target[j] && st.shelf[j] && st.basket.length < T.basketCap) st = A(st, { t: 'place', from: { spot: j }, to: { basket: true } });
  return st;
}
function shelfTarget(st) { var t = []; for (var j = 0; j < st.spots; j++) t.push(st.shelf[j] ? { uid: st.shelf[j].uid, level: st.shelf[j].level } : null); return t; }

// ------------------------------------------------------------------ summer runner
// pol.morning(st, ctx) -> st (after placing); pol.evening(st, ctx) -> st (before next)
function runSummer(seed, pol, first) {
  var st = R.newRun(seed, { first: !!first }), ctx = { rec: { builds: {}, signs: [], offers: [], days: [], drawingsBy5: 0, replay: [] }, seed: seed };
  while (st.phase !== 'end') {
    ctx.morning = st;
    st = pol.morning(st, ctx);
    st = A(st, { t: 'close' });
    ctx.rec.days.push(st.log[st.log.length - 1].paid);
    if (st.day === 5) ctx.rec.drawingsBy5 = st.drawings;
    if (st.offer) ctx.rec.offers.push(st.offer.slice());
    var hungBefore = st.nails.slice(), offer = st.offer;
    st = pol.evening(st, ctx);
    if (offer) { var ch = null; for (var k = 0; k < 3; k++) if (st.nails[k] !== hungBefore[k]) ch = st.nails[k]; ctx.rec.signs.push(ch); }
    for (var b in st.built) if (st.built[b] && !ctx.rec.builds[b]) ctx.rec.builds[b] = st.day;
    st = A(st, { t: 'next' });
  }
  ctx.rec.total = st.cash; ctx.rec.drawings = st.drawings;
  return ctx.rec;
}
function freeNail(st) { for (var k = 0; k < st.nailsOpen; k++) if (!st.nails[k]) return k; return 0; }
function pickNote(st, pick, nail) {
  var a = { t: 'note', pick: pick, nail: Math.min(nail, st.nailsOpen - 1) };
  var r = R.apply(st, a, { quiet: true });
  return r.ok ? r.state : st;
}

// --- random
function polRandom(r) {
  return {
    morning: function (st) {
      var n = 3 + Math.floor(r() * 15);
      for (var i = 0; i < n; i++) { var L = R.legal(st).filter(function (a) { return a.t !== 'close'; }); if (!L.length) break; st = A(st, L[Math.floor(r() * L.length)]); }
      return st;
    },
    evening: function (st) {
      for (var g = 0; g < 10; g++) {
        var L = R.legal(st), a = L[Math.floor(r() * L.length)];
        if (a.t === 'next') break;
        st = A(st, a);
      }
      return st;
    }
  };
}
// --- lazy
function lazyFill(st) {
  for (var j = 0; j < st.spots && st.basket.length; j++) if (!st.shelf[j]) st = A(st, { t: 'place', from: { basket: 0 }, to: { spot: j } });
  return st;
}
var polLazy = {
  morning: function (st) { return lazyFill(st); },
  evening: function (st) { if (st.offer) st = pickNote(st, 0, freeNail(st)); return st; }
};
// --- cue: lazy plus the lessons
function cueMorning(st) {
  // lazy plus the lessons: eggs don't keep (perishables out first, nearest the door), wanderers walk past teuer,
  // Zürich doesn't trust cheap (one teuer item per ZH on the slip), Nonna's Birnbrot, stock less on race days,
  // kids look low (with the bottom shelf, the cheapest leftovers go down there).
  var td = R.today(st), slip = td.slip, ns = st.spots, pool = [], i;
  for (i = 0; i < ns; i++) if (st.shelf[i]) pool.push(st.shelf[i]);
  pool = pool.concat(st.basket);
  var used = {}, top = [], teuer = [];
  var want = td.kind === 'race' ? Math.max(1, ns - 2) : ns;
  if (slip.nonna > 0) {
    var nb = pool.filter(function (it) { return it.good === 'birnbrot'; })[0] || pool.filter(function (it) { return it.good === 'mutschli'; })[0];
    if (nb) { used[nb.uid] = 1; teuer.push(nb); }
  }
  var byVal = pool.filter(function (it) { return !used[it.uid] && !T.perishable[it.good]; }).sort(function (a, b) { return retail(b.good) - retail(a.good); });
  for (i = 0; i < slip.zh && i < byVal.length && teuer.length < want - 1; i++) { used[byVal[i].uid] = 1; teuer.push(byVal[i]); }
  var per = pool.filter(function (it) { return !used[it.uid] && T.perishable[it.good]; });
  var rest = pool.filter(function (it) { return !used[it.uid] && !T.perishable[it.good]; });
  var plain = per.concat(rest);
  var t = [];
  plain.slice(0, Math.max(0, want - teuer.length)).forEach(function (it) { t.push({ uid: it.uid, level: 1 }); });
  teuer.forEach(function (it) { t.push({ uid: it.uid, level: 2 }); });
  t = t.slice(0, want);
  while (t.length < ns) t.push(null);
  return realize(st, t);
}
var polCue = {
  morning: cueMorning,
  evening: function (st) {
    if (st.offer) st = pickNote(st, 0, freeNail(st));
    var L = R.legal(st).filter(function (a) { return a.t === 'build'; }).sort(function (a, b) { return T.cost[a.id] - T.cost[b.id]; });
    if (L.length) st = A(st, L[0]);
    return st;
  }
};
// --- greedy: today-optimal shelf; builds/notes by (days left x marginal) on today's morning
function hypo(st, mod) {
  var s = R._clone(st);
  if (mod.build) {
    s.built[mod.build] = true;
    if (mod.build === 'brett') s.spots = T.spotsAll;
    var adds = T.buildAdds[mod.build];
    for (var g in adds) for (var k = 0; k < adds[g]; k++) if (s.basket.length < T.basketCap) s.basket.push({ uid: 'h' + g + k, good: g, level: 1 });
  }
  if (mod.sign) { s.nails = s.nails.slice(); s.nails[mod.nail] = mod.sign; }
  return s;
}
function dayValue(st, P, r) {
  var tg = optDay(st, P, r), s = realize(st, tg), e = R._evalDay(s, s.shelf);
  return e.income;
}
function polGreedy(seed) {
  return {
    plan: { build: {}, notes: [], lam: 0.001, mu: 0.001 },
    // today's paid; ties broken toward keeping stock and pinning drawings (free when the item would not sell anyway)
    morning: function (st) { return realize(st, optDay(st, { restarts: 1, lam: 0.001, mu: 0.001 }, R._rng(seed, 'g' + st.day))); },
    evening: function (st, ctx) {
      var m = ctx.morning, P = { restarts: 0 }, r = R._rng(seed, 'ge' + st.day), base = dayValue(m, P, r), left = T.days - st.day;
      if (st.offer) {
        var bestV = 0, bestA = null;
        for (var p = 0; p < 2; p++) for (var k = 0; k < st.nailsOpen; k++) {
          if (st.nails.indexOf(st.offer[p]) >= 0) continue;
          var v = dayValue(hypo(m, { sign: st.offer[p], nail: k }), P, r) - base + (st.nails[k] ? 0 : 0.5);
          if (v > bestV) { bestV = v; bestA = [p, k]; }
        }
        this.plan.notes.push(bestA);
        if (bestA) st = pickNote(st, bestA[0], bestA[1]);
      }
      var cand = BIDS.filter(function (b) { return !st.built[b] && (b !== 'kuh' || st.kuhOffered); }).map(function (b) {
        return { b: b, gain: left * (dayValue(hypo(m, { build: b }), P, r) - base) - T.cost[b] };
      }).filter(function (c) { return c.gain > 0; }).sort(function (a, b) { return b.gain - a.gain; });
      for (var i = 0; i < cand.length; i++) if (st.cash >= T.cost[cand[i].b] && st.day < T.days) { st = A(st, { t: 'build', id: cand[i].b }); this.plan.build[cand[i].b] = st.day; }
      return st;
    }
  };
}
// --- plan executor (climb, best)
function polPlan(seed, plan, opt) {
  opt = opt || {};
  var noteIdx = 0;
  return {
    morning: function (st, ctx) {
      var pre = st.day < T.chilbiDay && plan.lamPre != null;
      var P = { lam: pre ? plan.lamPre : plan.lam, teuer: pre, mu: plan.mu, noKids: opt.noKids, restarts: (opt.restarts || 1) + (st.cal[st.day - 1].kind === 'chilbi' ? 3 : 0) };
      var tg = optDay(st, P, R._rng(seed, 'p' + st.day));
      if (opt.replay && ctx.prevTarget && st.day > 1 && st.cal[st.day - 1].kind !== 'normal') {
        // gate 6: yesterday's arrangement and tags, rebuilt from today's goods
        var opt0 = R._evalDay(realize(st, tg), realize(st, tg).shelf).paid;
        var rp = replayTarget(st, ctx.prevPattern), s2 = realize(st, rp), v2 = R._evalDay(s2, s2.shelf).paid;
        ctx.rec.replay.push([opt0, v2]);
      }
      var s = realize(st, tg);
      ctx.prevPattern = s.shelf.slice(0, s.spots).map(function (it) { return it ? [it.good, it.level] : null; });
      ctx.prevTarget = tg;
      return s;
    },
    evening: function (st) {
      if (st.offer) {
        var n = plan.notes[noteIdx++];
        if (n) st = pickNote(st, n[0], n[1]);
      }
      if (st.day < T.days) {
        var due = BIDS.filter(function (b) { return plan.build[b] && plan.build[b] <= st.day && !st.built[b]; })
          .sort(function (a, b) { return plan.build[a] - plan.build[b] || T.cost[a] - T.cost[b]; });
        for (var i = 0; i < due.length; i++) {
          var b = due[i];
          if (opt.noKuh && b === 'kuh') continue;
          if (st.cash >= T.cost[b] && (b !== 'kuh' || st.kuhOffered)) st = A(st, { t: 'build', id: b });
        }
      }
      return st;
    }
  };
}
function replayTarget(st, pat) {
  var avail = []; for (var i = 0; i < st.spots; i++) if (st.shelf[i]) avail.push(st.shelf[i]);
  avail = avail.concat(st.basket);
  var used = {}, t = [];
  for (var j = 0; j < st.spots; j++) {
    var p = pat && pat[j], it = null;
    if (p) for (var k = 0; k < avail.length; k++) if (!used[avail[k].uid] && avail[k].good === p[0]) { it = avail[k]; break; }
    if (it) { used[it.uid] = 1; t.push({ uid: it.uid, level: p[1] }); } else t.push(null);
  }
  return t;
}
function clonePlan(p) { return { build: Object.assign({}, p.build), notes: p.notes.map(function (n) { return n ? n.slice() : null; }), lam: p.lam, lamPre: p.lamPre, mu: p.mu }; }
function evalPlan(seed, plan, opt) { return runSummer(seed, polPlan(seed, plan, opt)); }
function mutate(plan, r, wide) {
  var p = clonePlan(plan), x = r();
  if (x < 0.5) {
    var b = BIDS[Math.floor(r() * BIDS.length)], d = p.build[b] || 0, y = r();
    if (y < 0.25) p.build[b] = 0;
    else if (y < 0.6 || !d) p.build[b] = 1 + Math.floor(r() * (T.days - 1));
    else p.build[b] = Math.max(1, Math.min(T.days - 1, d + (r() < 0.5 ? -1 : 1) * (1 + Math.floor(r() * 2))));
  } else if (x < 0.85 || !wide) {
    var i = Math.floor(r() * 5);
    var z = r();
    p.notes[i] = z < 0.1 ? null : [Math.floor(r() * 2), Math.floor(r() * 3)];
  } else if (x < 0.9) p.lam = [0, 0.3, 0.5, 0.7, 0.9][Math.floor(r() * 5)];
  else if (x < 0.95) p.lamPre = [null, 0.5, 0.7, 0.85, 1.0, 1.1][Math.floor(r() * 6)];
  else p.mu = [0, 1, 2, 3, 4, 6][Math.floor(r() * 6)];
  return p;
}
function search(seed, start, budget, wide, opt, kicks) {
  var r = R._rng(seed, wide ? 'ils' : 'climb'), cur = start, curRec = evalPlan(seed, cur, opt), best = cur, bestRec = curRec, used = 1;
  var stall = 0;
  while (used < budget) {
    var cand = mutate(cur, r, wide);
    if (kicks && stall > 12) { cand = mutate(mutate(mutate(best, r, wide), r, wide), r, wide); stall = 0; }
    var rec = evalPlan(seed, cand, opt); used++;
    if (rec.total >= curRec.total) { if (rec.total > curRec.total) stall = 0; else stall++; cur = cand; curRec = rec; } else stall++;
    if (curRec.total > bestRec.total) { best = cur; bestRec = curRec; }
    if (kicks && stall === 0 && curRec.total < bestRec.total) { cur = best; curRec = bestRec; }
  }
  return { plan: best, rec: bestRec };
}

// ------------------------------------------------------------------ one seed, all models
function runSeed(seed, models) {
  var out = { seed: seed };
  if (has(models, 'random')) out.random = runSummer(seed, polRandom(R._rng(seed, 'rand')));
  if (has(models, 'lazy')) out.lazy = runSummer(seed, polLazy);
  if (has(models, 'cue')) out.cue = runSummer(seed, polCue);
  var g = null;
  if (has(models, 'greedy') || has(models, 'climb') || has(models, 'best')) {
    var pg = polGreedy(seed); out.greedy = runSummer(seed, pg); g = pg.plan;
    while (g.notes.length < 5) g.notes.push(null);
  }
  var cl = null;
  if (has(models, 'climb') || has(models, 'best')) {
    cl = search(seed, g, Math.round(CFG.climb / 2), false, {}, false);
    var gk = clonePlan(g); gk.build.kuh = 1;                     // also try: order Wanda as soon as she is offered
    var cl2 = search(seed, gk, Math.round(CFG.climb / 2), false, {}, false);
    if (cl2.rec.total > cl.rec.total) cl = cl2;
    out.climb = cl.rec;
  }
  if (has(models, 'best')) {
    var st0 = clonePlan(cl.plan); st0.lam = 0.5; st0.lamPre = 0.85; st0.mu = 3;
    var b1 = search(seed, st0, Math.round(CFG.best / 3), true, {}, true);
    var st1 = clonePlan(st0); st1.build.kuh = 1;                 // second start: order Wanda as soon as she is offered
    var b2 = search(seed, st1, Math.round(CFG.best / 3), true, {}, true);
    if (b2.rec.total > b1.rec.total) b1 = b2;
    var st2 = clonePlan(st0); BIDS.forEach(function (b) { st2.build[b] = b === 'kuh' ? 1 : (st2.build[b] ? Math.max(st2.build[b], 8) : 0); });
    var b3 = search(seed, st2, Math.round(CFG.best / 3), true, {}, true);   // third start: save for Wanda, build after
    if (b3.rec.total > b1.rec.total) b1 = b3;
    var b0 = cl.rec.total > b1.rec.total ? cl : b1;
    out.best = evalPlan(seed, b0.plan, { replay: true });
    out.bestPlan = b0.plan;
    var sub = Math.max(10, Math.round(CFG.best / 4));
    // gate 5: never buying Wanda vs buying her by day 8
    var pn = clonePlan(b0.plan); pn.build.kuh = 0;
    out.bestNoKuh = search(seed, pn, sub, true, { noKuh: true }, false).rec.total;
    if (b0.rec.builds.kuh && b0.rec.builds.kuh <= 8) out.bestKuh8 = b0.rec.total;
    else { var pk = clonePlan(b0.plan); pk.build.kuh = 1; var rk = search(seed, pk, sub, true, {}, false).rec; out.bestKuh8 = rk.builds.kuh && rk.builds.kuh <= 8 ? rk.total : null; }
    // gate 10: forced zero drawings
    if (b0.rec.builds.brett && b0.rec.drawingsBy5 >= 2) out.bestNoKids = search(seed, clonePlan(b0.plan), sub, true, { noKids: true }, false).rec.total;
  }
  return out;
}

// ------------------------------------------------------------------ workers
if (wt.isMainThread && require.main !== module) {   // required as a library (debug scripts)
  module.exports = { runSeed: runSeed, runSummer: runSummer, polPlan: polPlan, polCue: polCue, polLazy: polLazy, polGreedy: polGreedy, optDay: optDay, realize: realize, CFG: CFG, setTune: setTune };
  return;
}
if (!wt.isMainThread) {
  var res = wt.workerData.seeds.map(function (s) { return runSeed(s, CFG.models); });
  wt.parentPort.postMessage(res);
  return;
}

function quant(a, q) { var b = a.slice().sort(function (x, y) { return x - y; }); if (!b.length) return NaN; return b[Math.min(b.length - 1, Math.max(0, Math.floor(q * (b.length - 1) + 1e-9)))]; }
function med(a) { var b = a.slice().sort(function (x, y) { return x - y; }); var n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : NaN; }
function pct(x) { return Math.round(x * 100) + '%'; }

var seeds = []; for (var i = 0; i < CFG.seeds; i++) seeds.push(CFG.seed0 + i);
var W = Math.max(1, Math.min(CFG.workers, seeds.length)), chunks = [];
for (i = 0; i < W; i++) chunks.push([]);
seeds.forEach(function (s, k) { chunks[k % W].push(s); });
var t0 = Date.now();
Promise.all(chunks.map(function (c) {
  return new Promise(function (res, rej) {
    var w = new wt.Worker(__filename, { workerData: { seeds: c, cfg: CFG } });
    w.on('message', res); w.on('error', rej);
  });
})).then(function (parts) {
  var rows = [].concat.apply([], parts).sort(function (a, b) { return a.seed - b.seed; });
  report(rows, (Date.now() - t0) / 1000);
}).catch(function (e) { console.error(e); process.exit(2); });

function report(rows, secs) {
  var par = T.par, gates = [], ms = CFG.models;
  function tot(m) { return rows.map(function (r) { return r[m].total; }); }
  function passRate(m) { return rows.filter(function (r) { return r[m].total > par; }).length / rows.length; }
  console.log('Kässeli balance  seeds ' + rows.length + '  par ' + par + '  (' + secs.toFixed(0) + ' s)');
  ms.forEach(function (m) {
    var t = tot(m), days = [];
    rows.forEach(function (r) { r[m].days.forEach(function (d, k) { (days[k] = days[k] || []).push(d); }); });
    var kuh = rows.filter(function (r) { return r[m].builds.kuh; }).length / rows.length;
    console.log('  ' + (m + '      ').slice(0, 7) + ' med ' + med(t) + '  p90 ' + quant(t, .9) + '  best ' + Math.max.apply(null, t) +
      '  | pass ' + pct(passRate(m)) + '  med/par ' + (med(t) / par).toFixed(2) + '  wanda ' + pct(kuh) +
      '  day-med ' + days.map(function (d) { return med(d); }).join(' '));
    console.log('          builds ' + BIDS.map(function (b) { return b + ' ' + pct(rows.filter(function (r) { return r[m].builds[b]; }).length / rows.length); }).join(' ') +
      '  drawings med ' + med(rows.map(function (r) { return r[m].drawings; })));
  });
  if (has(ms, 'climb')) {
    var ct = tot('climb');
    console.log('  climb p10/p15/p25/p40 ' + [.1, .15, .25, .4].map(function (q) { return quant(ct, q); }).join('/') +
      '   suggested par round10(climb p40) ' + Math.round(quant(ct, .4) / 10) * 10 + ', round10(climb p12) ' + Math.round(quant(ct, .12) / 10) * 10);
  }
  // first summer (authored)
  var fl = runSummer(T.firstSeed, polLazy, true).total, fc = runSummer(T.firstSeed, polCue, true).total;
  console.log('  first summer (seed ' + T.firstSeed + '): lazy ' + fl + '  cue ' + fc);

  function G(name, okv, txt) { gates.push([name, okv, txt]); }
  if (has(ms, 'random') && has(ms, 'lazy')) {
    var rm = med(tot('random')) / par, lm = med(tot('lazy')) / par, lp = passRate('lazy');
    G('1 naive lose', rm < .45 && lp <= .05 && lm >= .5 && lm <= .75, 'random med ' + rm.toFixed(2) + ' par; lazy pass ' + pct(lp) + ', med ' + lm.toFixed(2) + ' par');
  }
  if (has(ms, 'cue')) { var cp = passRate('cue'); G('2 first summer', cp >= .25 && cp <= .55 && fl <= par && fc > par, 'cue pass ' + pct(cp) + '; authored lazy ' + fl + ' cue ' + fc); }
  if (has(ms, 'climb')) { var gp = passRate('greedy'), clp = passRate('climb'); G('3 competent', gp >= .6 && clp >= .85, 'greedy ' + pct(gp) + ', climb ' + pct(clp)); }
  if (has(ms, 'best')) {
    var bt = tot('best'), bm = med(bt) / par, bmax = Math.max.apply(null, bt) / par;
    G('4 experts bounded', bm >= 1.6 && bm <= 3.0 && bmax <= 5, 'best med ' + bm.toFixed(2) + ' par, max ' + bmax.toFixed(2));
    function kuhRate(m) { return rows.filter(function (r) { return r[m].builds.kuh; }).length / rows.length; }
    var kd = rows.filter(function (r) { return r.best.builds.kuh; }).map(function (r) { return r.best.builds.kuh + 1; });
    var pairs = rows.filter(function (r) { return r.bestKuh8 != null; });
    var gain = med(pairs.map(function (r) { return r.bestKuh8 / r.bestNoKuh - 1; }));
    G('5 wanda earned', kuhRate('lazy') === 0 && kuhRate('cue') <= .3 && kuhRate('climb') >= .5 && kuhRate('climb') <= .9 && kuhRate('best') >= .85 && med(kd) >= 5 && med(kd) <= 10 && gain >= .08   /* delivery bound [5,10]: Director decision, work/progress.md */,
      'lazy ' + pct(kuhRate('lazy')) + ' cue ' + pct(kuhRate('cue')) + ' climb ' + pct(kuhRate('climb')) + ' best ' + pct(kuhRate('best')) + '; delivery med day ' + med(kd) + '; by-8 vs never +' + pct(gain) + ' (n ' + pairs.length + ')');
    var rp = []; rows.forEach(function (r) { r.best.replay.forEach(function (x) { if (x[0] > 0) rp.push(1 - x[1] / x[0]); }); });
    G('6 days bite', med(rp) >= .2, 'replay loss med ' + pct(med(rp)) + ' (n ' + rp.length + ')');
    var sOff = {}, sCh = {};
    rows.forEach(function (r) {
      var off = {}, ch = {};
      r.best.offers.forEach(function (o, k) { o.forEach(function (s) { off[s] = 1; }); if (r.best.signs[k]) ch[r.best.signs[k]] = 1; });
      for (var s in off) { sOff[s] = (sOff[s] || 0) + 1; if (ch[s]) sCh[s] = (sCh[s] || 0) + 1; }
    });
    var srates = R.SIGN_IDS.map(function (s) { return [s, (sCh[s] || 0) / (sOff[s] || 1)]; });
    G('7 no dominant sign', srates.every(function (x) { return x[1] <= .7 && x[1] >= .15; }), srates.map(function (x) { return x[0] + ' ' + pct(x[1]); }).join(', '));
    var brates = BIDS.map(function (b) { return [b, rows.filter(function (r) { return r.best.builds[b]; }).length / rows.length]; });
    // brett is a core build, exempt from gate 8: Director decision, work/progress.md
    G('8 no mandatory build', brates.every(function (x) { return x[0] === 'brett' || (x[1] >= .15 && x[1] <= .95); }), brates.map(function (x) { return x[0] + ' ' + pct(x[1]); }).join(', '));
    var late = rows.filter(function (r) { var d = r.best.days.map(function (v, k) { return [v, k + 1]; }).sort(function (a, b) { return b[0] - a[0]; }); return d[0][1] >= 7 && d[1][1] >= 7; }).length / rows.length;
    var chil = med(rows.map(function (r) { return r.best.days[6]; })), dm = med(rows.map(function (r) { return med(r.best.days); }));
    G('9 climax late', late >= .8 && chil >= 2 * dm, 'top-2 days >= 7 in ' + pct(late) + '; chilbi med ' + chil + ' vs day med ' + dm);
    var kp = rows.filter(function (r) { return r.bestNoKids != null; });
    var kg = med(kp.map(function (r) { return r.best.total / r.bestNoKids - 1; }));
    G('10 kids pay', kp.length > 0 && kg >= .05, 'drawings vs none +' + pct(kg) + ' (n ' + kp.length + ')');
    var win = bt.filter(function (v) { return v >= 1.2 * par; }).length / bt.length;
    var bad = rows.some(function (r) { return ms.some(function (m) { return !Number.isFinite(r[m].total) || r[m].total < 0; }); });
    G('11 every seed winnable', win >= .99 && !bad, 'best >= 1.2 par on ' + pct(win) + (bad ? '; NaN/negative!' : '; no NaN/negative'));
    // variety: top contributor build / sign
    var topSign = {}; rows.forEach(function (r) { r.best.signs.forEach(function (s) { if (s) topSign[s] = (topSign[s] || 0) + 1; }); });
    console.log('  best signs hung: ' + JSON.stringify(topSign));
    var lam = {}, mu = {}, lp = {}; rows.forEach(function (r) { lam[r.bestPlan.lam] = (lam[r.bestPlan.lam] || 0) + 1; mu[r.bestPlan.mu] = (mu[r.bestPlan.mu] || 0) + 1; lp[r.bestPlan.lamPre] = (lp[r.bestPlan.lamPre] || 0) + 1; });
    console.log('  best lam ' + JSON.stringify(lam) + '  lamPre ' + JSON.stringify(lp) + '  mu ' + JSON.stringify(mu));
  }
  console.log('');
  var fail = false;
  gates.forEach(function (g) { console.log((g[1] ? 'PASS ' : 'FAIL ') + (g[0] + '                      ').slice(0, 24) + g[2]); if (!g[1]) fail = true; });
  process.exit(fail ? 1 : 0);
}
