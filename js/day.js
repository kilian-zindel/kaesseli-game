/* Kässeli client: js/day.js
 * Owns: the tip (the meaningful moment, v7: automatic) with the Heu line, the evening on the alp (buy), the night and the dawn on the alp (v7), the helicopter cow (in and out), the Alpabzug tally with stars, restart.
 * Exports (shared classic-script scope): tip buy nextDay heliSeq heliLeaveSeq drawHeli summerSeq drawEnd restart drawWashes
 * v8: the oven's night and dawn (garden.js gardenNight / gardenDawn); the helicopter delivery flies on its own clock, never locking input (§L).
 * Consumes events: orderPaid tipped heu bought dawn aged cured ready heli cowLeft dry can order orderMissed orderGone end baked sour rot henArrives egg grew
 */
'use strict';
function addCoin(kind, k) {
  const v = S.vis, L = lay(), [px, py] = L.pile;
  const ang = hsh(k, 3, 17) * Math.PI * 2, rr = 4 + hsh(k, 4, 17) * 26;
  v.coins.push({ kind, t: gnow, x1: px + Math.cos(ang) * rr * 1.3, y1: py + Math.sin(ang) * rr * .45 - Math.floor(v.coins.length / 6) * 3, k });
}
// v8.2: money the econ has already put in the cash while its coin (an order's pay, Ätti's tip) is still on its way: the money display holds it back,
// then counts it in over dur ms from t (calm, linear); cashHeld() is what the display still owes
function cashIn(amt, delay, dur) { const v = S.vis; (v.cashIns = v.cashIns || []).push({ amt, t: gnow + (delay || 0), dur: dur || 600 }); }
function cashHeld() {
  const v = S.vis; if (!v || !v.cashIns || !v.cashIns.length) return 0;
  v.cashIns = v.cashIns.filter(c => gnow < c.t + c.dur); let h = 0;
  for (const c of v.cashIns) { h += c.amt * (1 - clamp((gnow - c.t) / c.dur, 0, 1)); if (gnow >= c.t && !c.hop) { c.hop = 1; v.tinHop = gnow; } }
  return Math.round(h);
}
async function tip() {
  if (S.phase !== 'dusk' || S.busy || S.view !== 'hut') return false;
  S.vis.boxWait = false;
  const c0 = S.st.cash - cashHeld(), res = E.act(S.st, { t: 'tip' }); if (!res.ok) return false;
  const v = S.vis; S.busy = true; S.boost = 1; S.lastInput = gnow;
  v.tipping = true; v.cashShown = c0; S.st = res.state; v.heu = null;
  const he = res.events.find(e => e.type === 'heu'), gross = S.st.cash + (he ? he.paid : 0);
  await ordersPaid(res.events); // v8.2: orders pay on filling; only an older econ still pays them here
  const amt = res.events.find(e => e.type === 'tipped').amount;
  if (amt > 0) { // v8.2: an empty box (nothing sold) is not shaken out: the evening just goes on
    au('sfx', 'tip');
    await tween(320, t => { v.tipA = t; }, easeOut);
    await sleep(200);
    const n = Math.min(16, Math.max(1, Math.ceil(amt / 3)));
    for (let i = 0; i < n; i++) { addCoin('nickel', i); au('coin', i, 'exact'); await sleep(Math.max(55, 110 - i * 5)); }
    au('dayTotal', amt, amt);
    await sleep(500);
    v.coinsToTin = gnow;
  }
  if (gross !== c0) await tween(amt > 0 ? 700 : 500, t => { v.cashShown = Math.round(lerp(c0, gross, t)); });
  v.coins = []; v.coinsToTin = 0;
  if (amt > 0) await tween(260, t => { v.tipA = 1 - t; });
  // the Heu: one pencil line on the slip, then the tin counts down (short: the tin empties and a cow will leave)
  if (he) {
    v.heu = { e: he, t: gnow }; au('sfx', 'chalk');
    await sleep(500);
    await tween(he.short ? 900 : 500, t => { v.cashShown = Math.round(lerp(gross, S.st.cash, t)); });
    if (he.leaves) { au('sfx', 'cowLeave'); au('sfx', 'refuse'); await sleep(700); }
  }
  v.tipping = false; v.cashShown = S.st.cash;
  for (const e of res.events) if (e.type !== 'tipped' && e.type !== 'orderPaid' && e.type !== 'heu') unrendered(e);
  await sleep(200);
  v.evePending = true; // v8: the evening slips (Gute Nacht, hay) wait until the view has slid up to the alp, then write in once
  S.phase = 'evening';
  // v7: the evening is on the alp: the view slides back up by itself
  await sleep(400);
  if (S.view === 'hut') { au('sfx', 'wagon'); await slide('alp'); }
  v.eveT = gnow; v.evePending = false;
  S.busy = false; S.lastInput = gnow; return true;
}

// ---------------------------------------------------------------- evening: buy where it belongs
function buy(id) {
  if (S.phase !== 'evening' || S.busy || S.sliding) return false;
  const r = apply({ t: 'buy', id });
  if (!r.ok) { S.vis.wig['g' + id] = gnow; au('sfx', 'refuse'); return false; }
  for (const e of r.events) {
    if (e.type === 'bought' && e.id === 'heu') { S.vis.hayT[e.hay - 1] = gnow + (S.vis.hopDelay || 0); if (S.vis.hopDelay) sleep(S.vis.hopDelay).then(() => au('sfx', 'drop')); else au('sfx', 'drop'); if (S.st.hay >= S.st.cows.length) attiDid('hay'); }
    else if (e.type === 'bought') {
      au('sfx', 'build');
      if (id === 'kessi') S.vis.builtT[e.level === 2 ? 'kessi2' : 'kessi3'] = gnow;
      else if (id === 'huhn') { S.vis.builtT.huhn = gnow; au('sfx', 'cluck'); } // she comes tomorrow morning (henArrives)
      else S.vis.builtT[id] = gnow;
    } else unrendered(e);
  }
  return true;
}
// v7: a drag on the hay ghost buys enough bales for tonight (one per cow on the alp); already enough = one bale
function buyHayTonight() {
  if (S.phase !== 'evening' || S.busy || S.sliding) return false;
  const st0 = S.st, want = Math.max(1, st0.cows.length - st0.hay); let n = 0;
  for (let g = 0; g < want; g++) { S.vis.hopDelay = n * 140; if (!buy('heu')) break; n++; }
  S.vis.hopDelay = 0;
  return n > 0;
}

// ---------------------------------------------------------------- Gute Nacht (v7): the night falls on the alp, really dark; the cows eat their bales; then the morning
async function nextDay() {
  if (S.phase !== 'evening' || S.busy || S.sliding) return false;
  const res = E.act(S.st, { t: 'nextDay' }); if (!res.ok) return false;
  S.busy = true; S.boost = 1; S.lastInput = gnow;
  const v = S.vis, end = res.events.find(e => e.type === 'end');
  if (S.view !== 'alp') await slide('alp');
  if (end) {
    S.st = res.state; syncCows();
    await summerSeq(end);
    S.busy = false; S.lastInput = gnow; return true;
  }
  const ate = res.events.find(e => e.type === 'ate');
  S.phase = 'night'; au('setMode', 'night');
  await tween(900, t => { S.wash = .7 * t; S.dusk = 1 - t; });
  v.hayShown = S.st.hay;
  if (ate) { await sleep(300); await hayNight(ate); }
  // v8: the oven (econ night order: ate -> baked | sour(oven) -> rot -> dawn): the ingredients go in, the fire is lit for the night
  const pre = S.st;
  await gardenNight(pre, res.events);
  await sleep(700);
  // tonight's leavers stay on the meadow (drawn from S.ground) until their own helicopter takes them; the herd closes up after the last one
  const leavers = res.events.filter(e => e.type === 'cowLeft');
  S.ground = {};
  for (const e of leavers) { const c = cows.find(k => k.name === e.name); if (c) S.ground[e.name] = Object.assign({}, c); }
  S.hideCows = new Set(res.events.filter(e => e.type === 'heli').map(e => e.name));
  S.hideCans = new Set(res.events.filter(e => e.type === 'can' || e.type === 'ready' || e.type === 'cured').map(e => e.uid));
  S.st = res.state;
  { const gv0 = gv(), bk = res.events.find(e => e.type === 'baked'); if (bk) gv0.wagonHide.add(bk.uid); // the bake waits in the oven till dawn
    if (res.events.some(e => e.type === 'grew')) gv0.treeShown = pre.tree; if (res.events.some(e => e.type === 'egg')) gv0.eggsShown = Math.max(0, S.st.eggs.length - 1); }
  if (leavers.length) cows = cows.filter(c => !S.ground[c.name]); else syncCows();
  v.cross = {}; v.gaps = []; v.log = {}; v.take = null; v.paid = []; v.alpQ = []; v.msg = null; v.heu = null; v.dry = {}; v.hungry = {}; v.hayShown = null; v.leftNote = null;
  S.dusk = 0; S.sign = 0; S.dawnTint = 1;
  const ordEv = [];
  for (const e of res.events) {
    if (e.type === 'dawn') S.dayInfo = { kind: e.kind };
    else if (e.type === 'order' || e.type === 'orderMissed' || e.type === 'orderGone') ordEv.push(e);
    else if (e.type === 'aged' || e.type === 'cured' || e.type === 'ready' || e.type === 'heli' || e.type === 'can' || e.type === 'dry' || e.type === 'hungry' || e.type === 'cowLeft') v.alpQ.push(e);
    else if (e.type === 'ate') { /* eaten in view above */ }
    else if (e.type === 'baked' || e.type === 'rot' || e.type === 'egg' || e.type === 'nestFull' || e.type === 'grew' || e.type === 'henArrives' || (e.type === 'sour' && e.where === 'oven')) { /* garden.js: gardenNight / gardenDawn */ }
    else unrendered(e);
  }
  await tween(1100, t => { S.wash = .7 * (1 - t); });
  S.wash = 0;
  await gardenDawn(pre, res.events);
  await morning(ordEv);
  return true;
}
function drawWashes() {
  if (S.dawnTint > 0 && typeof drawDawnTint === 'function') drawDawnTint(ctx, S.dawnTint);
  if (S.wash > 0) { if (typeof drawNightWash === 'function') drawNightWash(ctx, S.wash); else { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = S.wash; ctx.fillStyle = '#2B2F3A'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.restore(); } }
}

// ---------------------------------------------------------------- a cow, per Helikopter (played when you first go up that morning)
// v8 §L: the delivery is out of the loop: no phase change, no input lock, its own clock (hnow: game speed, never the tap boost).
// Deliveries queue one after another (one helicopter); the morning, the cans and the player go on meanwhile.
let heliChain = Promise.resolve();
function heliStart(e) { S.heliN = (S.heliN || 0) + 1; heliChain = heliChain.then(() => heliSeq(e)).catch(err => console.error(err)).then(() => { S.heliN--; }); return heliChain; }
async function heliSeq(e) {
  if (!S.st || !S.st.cows.some(c => c.name === e.name)) return; // a new run started meanwhile
  au('setMode', 'heli'); au('heli', 'approach');
  const w = cowSlot(e.cow), name = e.name;
  const H = S.heli = { x: LW + 300, y: 120, rope: 200, ang: 0, t0: gnow, rotor: 0, net: 1, typed: 0, name, grey: name === 'Albula', s: w.s, tag: 'CH 120.4471.' + String(83 + e.cow * 7).padStart(4, '0') + '  ' + name.toUpperCase() };
  const tx = w.x + (A.HELI_HOOK[0] - .5) * 360, hookY = w.y - 105 * w.s - H.rope;
  const sway = t => 6 * Math.PI / 180 * Math.exp(-t / 2600) * Math.sin(t / 3000 * Math.PI * 2);
  const yEnd = hookY - (A.HELI_HOOK[1] - .15) * 150 + 10;
  H.t0 = hnow;
  await htween(3200, t => { H.x = lerp(LW + 300, tx, easeOut(t)); H.y = lerp(100, yEnd, easeInOut(t)); H.ang = sway(hnow - H.t0); H.typed = clamp(t * 1.4, 0, 1); });
  au('heli', 'hover');
  await htween(1400, t => { H.ang = sway(hnow - H.t0) * (1 - t); });
  au('heli', 'set');
  S.hideCows.delete(name); H.net = 0; H.ang = 0;
  const wc = cows.find(c => c.name === name); if (wc) { wc.ht = 0; wc.look = gnow; wc.earT = gnow; }
  await hsleep(500); au('bell', e.cow, true); au('sting', 'cow');
  await hsleep(600);
  au('heli', 'leave');
  const x1 = H.x, y1 = H.y;
  await htween(2400, t => { H.x = lerp(x1, -420, easeInOut(t)); H.y = lerp(y1, -60, easeInOut(t)); });
  if (S.heli === H) S.heli = null;
  if (S.phase === 'make' || S.phase === 'dawn') au('setMode', 'morning');
}
// the bales eaten tonight vanish one by one from the top of the stack (event 'ate')
async function hayNight(e) {
  const v = S.vis; let n = v.hayShown != null ? v.hayShown : e.left + e.fed;
  for (let k = 0; k < e.fed; k++) { n--; v.hayGone.push({ i: n, t: gnow }); v.hayShown = n; au('sfx', 'drop'); await sleep(260); }
  v.hayGone = v.hayGone.filter(g => gnow - g.t < 500);
}
// a cow without hay: the helicopter takes her away the next morning, with a pencil note and a low moo.
// v7: one trip per cowLeft event; each trip lifts exactly its own cow (S.ground[name]), however many leave the same night
async function heliLeaveSeq(e) {
  const prev = S.phase; S.phase = 'heli';
  const p0 = cowSlot(e.cow), c = S.ground[e.name] || { name: e.name, x: p0.x, y: p0.y, s: p0.s, seed: A.strSeed(e.name), grey: e.name === 'Albula' };
  S.vis.leftNote = { name: e.name, t: gnow };
  au('setMode', 'heli'); au('heli', 'approach');
  const H = S.heli = { x: LW + 300, y: 120, rope: 200, ang: 0, t0: gnow, rotor: 0, net: 0, typed: 0, name: e.name, grey: c.grey, s: c.s, tag: '' };
  const tx = c.x + (A.HELI_HOOK[0] - .5) * 360, hookY = c.y - 105 * c.s - H.rope, yEnd = hookY - (A.HELI_HOOK[1] - .15) * 150 + 10;
  await tween(2600, t => { H.x = lerp(LW + 300, tx, easeOut(t)); H.y = lerp(100, yEnd, easeInOut(t)); });
  au('heli', 'hover'); await sleep(500);
  au('sfx', 'cowLeave'); delete S.ground[e.name]; H.net = 1; au('heli', 'set');
  await sleep(600);
  au('heli', 'leave');
  const x1 = H.x, y1 = H.y;
  await tween(2600, t => { H.x = lerp(x1, LW + 400, easeInOut(t)); H.y = lerp(y1, -80, easeInOut(t)); H.ang = Math.sin(t * 6) * .05; });
  S.heli = null; S.phase = prev; au('setMode', 'morning');
}
function drawLeaving() {
  const dy = AY();
  for (const nm in S.ground) { const c = S.ground[nm]; A.drawSprite(ctx, c.grey ? 'cow-grey' : 'cow', c.x, c.y + dy, { seed: c.seed, scale: c.s, flip: c.flip, shadow: true, pose: { head: .2 } }); }
  const n = S.vis && S.vis.leftNote; if (!n || gnow - n.t > 12000) return; // v8: in the alp layer (slides with it), no view check that blinks it mid-slide
  const x = 640, y = 140, up = clamp((gnow - n.t) / 900, 0, 1); // v7: in the open sky, clear of the helicopter's path
  txtA(T('cowGone1', n.name), x, y + dy, 36, PAL.red, { upto: up * 2, rot: -.012 });
  txtA(T('cowGone2'), x, y + dy + 38, 36, PAL.red, { upto: up * 2 - 1, rot: -.012 });
}
function drawHeli() {
  const H = S.heli; if (!H || S.cam >= 1) return;
  ctx.save(); ctx.translate(0, AY()); drawHeliAt(H); ctx.restore(); // v8: alp space: the delivery may still be on when the view slides to the hut
}
function drawHeliAt(H) {
  H.rotor += .9;
  const hx = H.x - (A.HELI_HOOK[0] - .5) * 360, hy = H.y - .15 * 150 + A.HELI_HOOK[1] * 150, s = H.s;
  if (H.net) {
    const len = H.rope, ex = hx + Math.sin(H.ang) * len, ey = hy + Math.cos(H.ang) * len;
    pline([[hx, hy], [ex, ey]], PAL.ink, 1.6, 501);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(-H.ang);
    A.drawSprite(ctx, H.grey ? 'cow-grey' : 'cow', 0, 105 * s, { seed: A.strSeed(H.name), scale: s, pose: { head: .3, tag: H.name === 'Wanda' } });
    for (let k = -2; k <= 2; k++) pline([[0, 0], [k * 26 * s, 70 * s]], mix(PAL.stone, PAL.ink, .3), 1.2, 510 + k);
    pline([[-60 * s, 72 * s], [-20 * s, 84 * s], [30 * s, 84 * s], [64 * s, 70 * s]], mix(PAL.stone, PAL.ink, .3), 1.4, 520);
    ctx.restore();
  }
  A.drawSprite(ctx, 'heli', H.x, H.y, { seed: 77, flip: true, pose: { rotor: H.rotor } });
  const n = Math.floor(H.tag.length * H.typed);
  if (!n) return;
  const p = heliTagXY(H); txt(H.tag.slice(0, n), p[0], p[1], fMono(24), PAL.ink);
}
// v8: the ear-tag line goes at (520, 870) unless Ätti stands there (the wagon spot): then just right of him (or left of him near the edge).
// He stands still while the helicopter is there (atti.js), so one pick per flight holds; re-picked only if he is moved onto it (a cow set down where he stood).
function heliTagXY(H) {
  const a = typeof ATTI_S !== 'undefined' && attiOn() && ATTI_S.alp, w = measure(H.tag, fMono(24)), b = a ? attiRect(a.x, a.y, ATTI_SCALE.alp) : null; // alp space (drawHeli translates)
  const rect = x => ({ x, y: 848, w, h: 28 }), clear = x => !b || !rHit(rect(x), b, 10);
  if (H.tagXY && clear(H.tagXY[0])) return H.tagXY;
  let x = 520;
  if (!clear(x)) { const r = b.x + b.w + 16, l = b.x - 16 - w; x = r + w <= LW - 20 ? r : Math.max(20, l); }
  return (H.tagXY = [x, 870]);
}

// ---------------------------------------------------------------- Alpabzug: Einkommen, Hof, Ruf, the stars, two small stats
// v7.1: the tally as a paper receipt (econ tally: geld, hofItems, hofTotal, subtotal, fill, faktor, score, stars, next); the client never computes the score.
// Older tally fields (einkommen, hof, ruf) still render, so the card works before and after the econ change.
// EN labels are built from id + lv (and the cow count), never by translating econ's German label
const HOF_EN = { kessi: 'Kessi', keller: 'Keller', weide: 'Pasture', ofen: 'Oven' };
function hofLabel(it) {
  if (LANG() !== 'en') return it.label != null ? String(it.label) : it.id;
  if (it.id === 'kuh') return it.lv + (it.lv === 1 ? ' cow' : ' cows');
  if (it.id === 'huhn') return it.lv + (it.lv === 1 ? ' hen' : ' hens');
  const u = E.TUNE.ups && E.TUNE.ups[it.id], nm = HOF_EN[it.id] || (it.id.charAt(0).toUpperCase() + it.id.slice(1));
  return u && u.max > 1 && it.lv ? nm + ' level ' + it.lv : nm;
}
function tallyLines(ta) {
  const geld = ta.geld != null ? ta.geld : ta.einkommen, items = ta.hofItems || null, hofT = ta.hofTotal != null ? ta.hofTotal : ta.hof;
  const L = [{ l: T('geld'), r: money(geld) }];
  if (items && items.length) { L.push({ l: T('hof'), head: 1 }); items.forEach(it => L.push({ l: hofLabel(it), r: money(it.value), ind: 1 })); L.push({ l: T('hofTotal'), r: money(hofT) }); }
  else L.push({ l: T('hof'), r: money(hofT) });
  L.push({ rule: 1 });
  if (ta.subtotal != null) L.push({ l: T('zusammen'), r: money(ta.subtotal) });
  if (ta.fill) L.push({ l: T('fillLine', ta.fill.done, ta.fill.posted, ta.fill.pct), r: ta.faktor != null ? '×' + (+ta.faktor).toFixed(2) : '' });
  else L.push({ l: T('ruf', ta.ruf), r: money(ta.rufBonus) });
  L.push({ rule: 2 });
  L.push({ l: T('punkte'), r: 'SCORE', big: 1 });
  return L;
}
async function summerSeq(e) {
  S.phase = 'end';
  const p = S.profile, prev = p.best || 0, ta = e.tally;
  p.summers = (p.summers || 0) + 1; if (e.score > prev) p.best = e.score; p.bestStars = Math.max(p.bestStars || 0, ta.stars);
  saveProfile();
  S.summer = { t: gnow, e, ta, prevBest: prev, best: p.best, shown: 0, starT: [], lines: 0 };
  au('setMode', 'end'); au('summer', e.score >= prev);
  S.endWalk = { t: gnow };
  await sleep(900);
  // the receipt ticks in line by line, like the cash box
  const n = tallyLines(ta).length;
  for (let k = 1; k <= n; k++) { S.summer.lines = k; au('coin', k, 'exact'); await sleep(170); }
  await tween(1200, t => { S.summer.shown = Math.round(e.score * easeOut(t)); });
  for (let k = 0; k < 3; k++) { await sleep(350); S.summer.starT[k] = gnow; if (k < ta.stars) au('sfx', 'starTick', k); }
  if (ta.stars === 3) au('sfx', 'starBell');
  await sleep(300);
  S.summer.doneT = gnow; S.vis.eveT = gnow;
}
function endCard() { return { x: 520, y: 22, w: 560, h: 680 }; }
function drawEnd() {
  const E0 = S.summer; if (!E0) return;
  const w = S.endWalk, dy = AY();
  if (w) {
    const el = gnow - w.t;
    cows.forEach((c, k) => {
      const x = -140 + el * .1 - k * 190; if (x < -200 || x > LW + 200) return;
      A.drawSprite(ctx, c.grey ? 'cow-grey' : 'cow', x, 850 + dy + (k % 2) * 8, { seed: c.seed, scale: .8, shadow: true, pose: { step: el / 900 + k * .3, head: .1, tag: c.tag, flower: true } });
    });
  }
  const C = endCard(), x = C.x, y = C.y, cw = C.w, ta = E0.ta, lines = tallyLines(ta);
  const nTxt = lines.filter(l => !l.rule && !l.big).length, lh = clamp(Math.floor(300 / Math.max(1, nTxt)), 19, 28), fs = lh > 24 ? 19 : lh > 20 ? 17 : 16;
  noteCard(x, y, cw, C.h, 2200, -.004, PAL.paper); ctx.restore();
  txt(T('alpabzugT'), x + 30, y + 54, fHand(48), PAL.red);
  let yy = y + 84; // v7.1 receipt: mono lines, dashed rule under the items, double rule above the total
  lines.forEach((ln, i) => {
    if (i >= E0.lines) return;
    if (ln.rule) {
      const ry = yy + 6;
      if (ln.rule === 1) pline(sline(x + 30, ry, x + cw - 30, ry), PAL.ink, 1.2, 2210 + i, 1, .6, [6, 5]);
      else { pline(sline(x + 30, ry - 2, x + cw - 30, ry - 2), PAL.ink, 1.2, 2210 + i, 1, .7); pline(sline(x + 30, ry + 2, x + cw - 30, ry + 2), PAL.ink, 1.2, 2220 + i, 1, .7); }
      yy += 14; return;
    }
    if (ln.big) {
      txt(ln.l, x + 30, yy + 40, fHand(40), PAL.red); txt(String(E0.shown), x + cw - 30, yy + 40, fHand(44), PAL.red, { align: 'right' });
      yy += 52; return;
    }
    const lx = x + 30 + (ln.ind ? 24 : 0), f = fMono(fs);
    txt(ln.l, lx, yy + lh - 6, fMono(fitFont(ln.l, fMono, fs, cw - 200 - (ln.ind ? 24 : 0))), PAL.ink, { alpha: ln.ind ? .8 : 1 });
    if (ln.r) txt(ln.r, x + cw - 30, yy + lh - 6, f, PAL.ink, { align: 'right' });
    yy += lh;
  });
  // three stars, revealed one by one: ochre when earned, empty pencil when not
  const sy = Math.max(yy + 44, y + 470);
  for (let k = 0; k < 3; k++) {
    const st = E0.starT[k]; if (st == null) continue;
    const sx = x + cw / 2 + (k - 1) * 96, p = clamp((gnow - st) / 260, 0, 1), sc = k < ta.stars ? 1 + Math.sin(p * Math.PI) * .15 : 1;
    ctx.save(); ctx.globalAlpha *= p;
    if (A.drawStar) A.drawStar(ctx, sx, sy, 64 * sc, k < ta.stars, 7310 + k);
    else pline(ell(sx, sy, 32, 32, 5).concat([[sx + 32, sy]]), PAL.red, 2, 7310 + k);
    ctx.restore();
  }
  if (E0.doneT) {
    const up = clamp((gnow - E0.doneT) / 500, 0, 1);
    const verdict = ta.stars ? T('star' + ta.stars) : E0.e.score < E.TUNE.shake ? T('shake') : T('close1', E.TUNE.stars[0]);
    txtA(verdict, x + cw / 2, sy + 70, 32, PAL.red, { align: 'center', upto: up });
    if (ta.next && ta.next.need > 0 && ta.stars < 3) txt(T('nextStars', ta.next.need, ta.next.stars), x + cw / 2, sy + 108, fHand(30), PAL.ink, { align: 'center', upto: up });
    txt(T('best', money(E0.best)), x + cw - 30, y + C.h - 22, fHand(26), PAL.red, { align: 'right', upto: up });
  }
}
function restart() {
  if (S.phase !== 'end' || !S.summer || !S.summer.doneT) return false;
  const seed = Q.seed != null ? (Math.floor(hsh(S.seed, S.profile.summers, 91) * 900000) + 100) >>> 0 : freshSeed();
  startRun(seed); S.cam = 0; S.view = 'alp'; S.phase = 'title'; S.busy = false;
  return begin();
}
