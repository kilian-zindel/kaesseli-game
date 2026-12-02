/* Kässeli client: js/day.js
 * Owns: the tip (the meaningful moment, v7: automatic) with the Heu line, the evening on the alp (buy), the night and the dawn on the alp (v7), the helicopter cow (in and out), the Alpabzug tally with stars, restart.
 * Exports (shared classic-script scope): tip buy nextDay heliSeq heliLeaveSeq drawHeli summerSeq drawEnd restart drawWashes
 * Consumes events: orderPaid tipped heu bought dawn aged cured ready heli cowLeft dry can order orderMissed orderGone end
 */
'use strict';
function addCoin(kind, k) {
  const v = S.vis, L = lay(), [px, py] = L.pile;
  const ang = hsh(k, 3, 17) * Math.PI * 2, rr = 4 + hsh(k, 4, 17) * 26;
  v.coins.push({ kind, t: gnow, x1: px + Math.cos(ang) * rr * 1.3, y1: py + Math.sin(ang) * rr * .45 - Math.floor(v.coins.length / 6) * 3, k });
}
async function tip() {
  if (S.phase !== 'dusk' || S.busy || S.view !== 'hut') return false;
  S.vis.boxWait = false;
  const c0 = S.st.cash, res = E.act(S.st, { t: 'tip' }); if (!res.ok) return false;
  const v = S.vis; S.busy = true; S.boost = 1; S.lastInput = gnow;
  v.tipping = true; v.cashShown = c0; S.st = res.state; v.heu = null;
  const he = res.events.find(e => e.type === 'heu'), gross = S.st.cash + (he ? he.paid : 0);
  await ordersPaid(res.events);
  const amt = res.events.find(e => e.type === 'tipped').amount;
  au('sfx', 'tip');
  await tween(320, t => { v.tipA = t; }, easeOut);
  await sleep(200);
  const n = amt > 0 ? Math.min(16, Math.max(1, Math.ceil(amt / 3))) : 0;
  for (let i = 0; i < n; i++) { addCoin('nickel', i); au('coin', i, 'exact'); await sleep(Math.max(55, 110 - i * 5)); }
  au('dayTotal', amt, amt);
  await sleep(500);
  v.coinsToTin = gnow;
  await tween(700, t => { v.cashShown = Math.round(lerp(c0, gross, t)); });
  v.coins = []; v.coinsToTin = 0;
  await tween(260, t => { v.tipA = 1 - t; });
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
  S.phase = 'evening';
  // v7: the evening is on the alp: the view slides back up by itself
  await sleep(400);
  if (S.view === 'hut') { au('sfx', 'wagon'); await slide('alp'); }
  v.eveT = gnow;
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
      else if (id === 'schild') S.vis.builtT['schild' + e.level] = gnow;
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
  await sleep(700);
  // tonight's leavers stay on the meadow (drawn from S.ground) until their own helicopter takes them; the herd closes up after the last one
  const leavers = res.events.filter(e => e.type === 'cowLeft');
  S.ground = {};
  for (const e of leavers) { const c = cows.find(k => k.name === e.name); if (c) S.ground[e.name] = Object.assign({}, c); }
  S.hideCows = new Set(res.events.filter(e => e.type === 'heli').map(e => e.name));
  S.hideCans = new Set(res.events.filter(e => e.type === 'can' || e.type === 'ready' || e.type === 'cured').map(e => e.uid));
  S.st = res.state;
  if (leavers.length) cows = cows.filter(c => !S.ground[c.name]); else syncCows();
  v.cross = {}; v.gaps = []; v.log = {}; v.take = null; v.paid = []; v.alpQ = []; v.msg = null; v.heu = null; v.dry = {}; v.hungry = {}; v.hayShown = null; v.leftNote = null;
  S.dusk = 0; S.sign = 0; S.dawnTint = 1;
  const ordEv = [];
  for (const e of res.events) {
    if (e.type === 'dawn') S.dayInfo = { kind: e.kind };
    else if (e.type === 'order' || e.type === 'orderMissed' || e.type === 'orderGone') ordEv.push(e);
    else if (e.type === 'aged' || e.type === 'cured' || e.type === 'ready' || e.type === 'heli' || e.type === 'can' || e.type === 'dry' || e.type === 'hungry' || e.type === 'cowLeft') v.alpQ.push(e);
    else if (e.type === 'ate') { /* eaten in view above */ }
    else unrendered(e);
  }
  await tween(1100, t => { S.wash = .7 * (1 - t); });
  S.wash = 0;
  await morning(ordEv);
  return true;
}
function drawWashes() {
  if (S.dawnTint > 0 && typeof drawDawnTint === 'function') drawDawnTint(ctx, S.dawnTint);
  if (S.wash > 0) { if (typeof drawNightWash === 'function') drawNightWash(ctx, S.wash); else { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = S.wash; ctx.fillStyle = '#2B2F3A'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.restore(); } }
}

// ---------------------------------------------------------------- a cow, per Helikopter (played when you first go up that morning)
async function heliSeq(e) {
  const prev = S.phase; S.phase = 'heli';
  au('setMode', 'heli'); au('heli', 'approach');
  const w = cowSlot(e.cow), name = e.name;
  const H = S.heli = { x: LW + 300, y: 120, rope: 200, ang: 0, t0: gnow, rotor: 0, net: 1, typed: 0, name, grey: name === 'Albula', s: w.s, tag: 'CH 120.4471.' + String(83 + e.cow * 7).padStart(4, '0') + '  ' + name.toUpperCase() };
  const tx = w.x + (A.HELI_HOOK[0] - .5) * 360, hookY = w.y - 105 * w.s - H.rope;
  const sway = t => 6 * Math.PI / 180 * Math.exp(-t / 2600) * Math.sin(t / 3000 * Math.PI * 2);
  const yEnd = hookY - (A.HELI_HOOK[1] - .15) * 150 + 10;
  await tween(3200, t => { H.x = lerp(LW + 300, tx, easeOut(t)); H.y = lerp(100, yEnd, easeInOut(t)); H.ang = sway(gnow - H.t0); H.typed = clamp(t * 1.4, 0, 1); });
  au('heli', 'hover');
  await tween(1400, t => { H.ang = sway(gnow - H.t0) * (1 - t); });
  au('heli', 'set');
  S.hideCows.delete(name); H.net = 0; H.ang = 0;
  const wc = cows.find(c => c.name === name); if (wc) { wc.ht = 0; wc.look = gnow; wc.earT = gnow; }
  await sleep(500); au('bell', e.cow, true); au('sting', 'cow');
  await sleep(600);
  au('heli', 'leave');
  const x1 = H.x, y1 = H.y;
  await tween(2400, t => { H.x = lerp(x1, -420, easeInOut(t)); H.y = lerp(y1, -60, easeInOut(t)); });
  S.heli = null; S.phase = prev; au('setMode', 'morning');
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
  const n = S.vis && S.vis.leftNote; if (!n || S.view !== 'alp' || gnow - n.t > 12000) return;
  const x = 640, y = 140, up = clamp((gnow - n.t) / 900, 0, 1); // v7: in the open sky, clear of the helicopter's path
  txtA(T('cowGone1', n.name), x, y + dy, 36, PAL.red, { upto: up * 2, rot: -.012 });
  txtA(T('cowGone2'), x, y + dy + 38, 36, PAL.red, { upto: up * 2 - 1, rot: -.012 });
}
function drawHeli() {
  const H = S.heli; if (!H) return;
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
  txt(H.tag.slice(0, n), 520, 870, fMono(24), PAL.ink);
}

// ---------------------------------------------------------------- Alpabzug: Einkommen, Hof, Ruf, the stars, two small stats
async function summerSeq(e) {
  S.phase = 'end';
  const p = S.profile, prev = p.best || 0, ta = e.tally;
  p.summers = (p.summers || 0) + 1; if (e.score > prev) p.best = e.score; p.bestStars = Math.max(p.bestStars || 0, ta.stars);
  saveProfile();
  S.summer = { t: gnow, e, ta, prevBest: prev, best: p.best, shown: 0, starT: [] };
  au('setMode', 'end'); au('summer', e.score >= prev);
  S.endWalk = { t: gnow };
  await sleep(900);
  await tween(1500, t => { S.summer.shown = Math.round(e.score * easeOut(t)); });
  for (let k = 0; k < 3; k++) { await sleep(350); S.summer.starT[k] = gnow; if (k < ta.stars) au('sfx', 'starTick', k); }
  if (ta.stars === 3) au('sfx', 'starBell');
  await sleep(300);
  S.summer.doneT = gnow; S.vis.eveT = gnow;
}
function endCard() { return { x: 540, y: 50, w: 520, h: 560 }; }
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
  const C = endCard(), x = C.x, y = C.y, cw = C.w, ta = E0.ta;
  noteCard(x, y, cw, C.h, 2200, -.006, PAL.paper); ctx.restore();
  txt(T('alpabzugT'), x + 30, y + 58, fHand(50), PAL.red);
  const rows = [[T('einkommen'), ta.einkommen], [T('hof'), ta.hof], [T('ruf', ta.ruf), ta.rufBonus]];
  rows.forEach((r, i) => { txt(r[0], x + 30, y + 110 + i * 40, fHand(36), PAL.ink); txt(money(r[1]), x + cw - 30, y + 110 + i * 40, fHand(36), PAL.ink, { align: 'right' }); });
  pline(sline(x + 30, y + 214, x + cw - 30, y + 214), PAL.ink, 1.2, 2210, 1, .6);
  txt(T('sommer'), x + 30, y + 258, fHand(44), PAL.red); txt(money(E0.shown), x + cw - 30, y + 258, fHand(44), PAL.red, { align: 'right' });
  // three stars, revealed one by one: ochre when earned, empty pencil when not
  for (let k = 0; k < 3; k++) {
    const st = E0.starT[k]; if (st == null) continue;
    const sx = x + cw / 2 + (k - 1) * 96, sy = y + 330, p = clamp((gnow - st) / 260, 0, 1), sc = k < ta.stars ? 1 + Math.sin(p * Math.PI) * .15 : 1;
    ctx.save(); ctx.globalAlpha *= p;
    if (A.drawStar) A.drawStar(ctx, sx, sy, 70 * sc, k < ta.stars, 7310 + k);
    else pline(ell(sx, sy, 32, 32, 5).concat([[sx + 32, sy]]), PAL.red, 2, 7310 + k);
    ctx.restore();
  }
  if (E0.doneT) {
    const up = clamp((gnow - E0.doneT) / 500, 0, 1);
    const verdict = ta.stars ? T('star' + ta.stars) : E0.e.score < E.TUNE.shake ? T('shake') : T('close1');
    txtA(verdict, x + cw / 2, y + 410, 34, PAL.red, { align: 'center', upto: up });
    txt(T('ordersFilled', ta.filled, ta.posted), x + 30, y + 466, fMono(15), PAL.ink, { alpha: .8 * up });
    txt(T('kessiRate', ta.kessi), x + 30, y + 492, fMono(15), PAL.ink, { alpha: .8 * up });
    txt(T('best', money(E0.best)), x + cw - 30, y + 492, fHand(28), PAL.red, { align: 'right', upto: up });
  }
}
function restart() {
  if (S.phase !== 'end' || !S.summer || !S.summer.doneT) return false;
  const seed = (Math.floor(hsh(S.seed, S.profile.summers, 91) * 900000) + 100) >>> 0;
  startRun(seed); S.cam = 0; S.view = 'alp'; S.phase = 'title'; S.busy = false;
  return begin();
}
