/* Kässeli client: js/day.js
 * Owns: the tip (the meaningful moment), the evening (buy), the night (wash, Gute Nacht) and the dawn at the hut, the helicopter cow, the Alpabzug and restart.
 * Exports (shared classic-script scope): tip buy nextDay heliSeq drawHeli summerSeq drawEnd restart drawWashes
 * Consumes events: orderPaid tipped bought dawn aged cured ready heli can order orderMissed orderGone end
 */
'use strict';
function addCoin(kind, k) {
  const v = S.vis, L = lay(), [px, py] = L.pile;
  const ang = hsh(k, 3, 17) * Math.PI * 2, rr = 4 + hsh(k, 4, 17) * 26;
  v.coins.push({ kind, t: gnow, x1: px + Math.cos(ang) * rr * 1.3, y1: py + Math.sin(ang) * rr * .45 - Math.floor(v.coins.length / 6) * 3, k });
}
async function tip() {
  if (S.phase !== 'dusk' || S.busy || S.view !== 'hut') return false;
  const c0 = S.st.cash, res = E.act(S.st, { t: 'tip' }); if (!res.ok) return false;
  const v = S.vis; S.busy = true; S.boost = 1; S.lastInput = gnow;
  v.tipping = true; v.cashShown = c0; S.st = res.state;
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
  await tween(700, t => { v.cashShown = Math.round(lerp(c0, S.st.cash, t)); });
  v.coins = []; v.coinsToTin = 0; v.tipping = false; v.cashShown = S.st.cash;
  await tween(260, t => { v.tipA = 1 - t; });
  for (const e of res.events) if (e.type !== 'tipped' && e.type !== 'orderPaid') unrendered(e);
  await sleep(200);
  S.phase = 'evening'; v.eveT = gnow;
  S.busy = false; S.lastInput = gnow; return true;
}

// ---------------------------------------------------------------- evening: buy where it belongs
function buy(id) {
  if (S.phase !== 'evening' || S.busy || S.sliding) return false;
  const r = apply({ t: 'buy', id });
  if (!r.ok) { S.vis.wig['g' + id] = gnow; au('sfx', 'refuse'); return false; }
  for (const e of r.events) {
    if (e.type === 'bought') {
      au('sfx', 'build');
      if (id === 'kessi') S.vis.builtT[e.level === 2 ? 'kessi2' : 'kessi3'] = gnow;
      else if (id === 'schild') S.vis.builtT['schild' + e.level] = gnow;
      else if (id === 'kessi2') S.vis.builtT.kessi2b = gnow;
      else S.vis.builtT[id] = gnow;
    } else unrendered(e);
  }
  return true;
}

// ---------------------------------------------------------------- Gute Nacht: the night wash, then dawn at the hut with the Lantsch bell
async function nextDay() {
  if (S.phase !== 'evening' || S.busy || S.sliding) return false;
  const res = E.act(S.st, { t: 'nextDay' }); if (!res.ok) return false;
  S.busy = true; S.boost = 1; S.lastInput = gnow;
  const v = S.vis, end = res.events.find(e => e.type === 'end');
  if (end) {
    if (S.view !== 'alp') await slide('alp');
    S.st = res.state; syncCows();
    await summerSeq(end);
    S.busy = false; S.lastInput = gnow; return true;
  }
  if (S.view !== 'hut') await slide('hut');
  S.phase = 'night'; au('setMode', 'night');
  await tween(500, t => { S.wash = .45 * t; });
  await sleep(700);
  S.hideCows = new Set(res.events.filter(e => e.type === 'heli').map(e => e.name));
  S.hideCans = new Set(res.events.filter(e => e.type === 'can' || e.type === 'ready' || e.type === 'cured').map(e => e.uid));
  S.st = res.state; syncCows();
  v.cross = {}; v.gaps = []; v.log = {}; v.take = null; v.paid = []; v.alpQ = []; v.msg = null;
  S.dusk = 0; S.sign = 0; S.dawnTint = 1;
  const hutEv = [];
  for (const e of res.events) {
    if (e.type === 'dawn') S.dayInfo = { kind: e.kind };
    else if (e.type === 'order' || e.type === 'orderMissed' || e.type === 'orderGone') hutEv.push(e);
    else if (e.type === 'aged' || e.type === 'cured' || e.type === 'ready' || e.type === 'heli' || e.type === 'can') v.alpQ.push(e);
    else unrendered(e);
  }
  S.phase = 'dawn'; au('setMode', 'morning'); au('sfx', 'dawnBell');
  await tween(700, t => { S.wash = .45 * (1 - t); });
  tween(2000, t => { S.dawnTint = 1 - t; });
  for (const e of hutEv) await orderEvent(e);
  S.busy = false; S.lastInput = gnow; return true;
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
  await sleep(500); au('bell', e.cow, true);
  await sleep(600);
  au('heli', 'leave');
  const x1 = H.x, y1 = H.y;
  await tween(2400, t => { H.x = lerp(x1, -420, easeInOut(t)); H.y = lerp(y1, -60, easeInOut(t)); });
  S.heli = null; S.phase = prev; au('setMode', 'morning');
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

// ---------------------------------------------------------------- Alpabzug; a beaten mark becomes next summer's mark
async function summerSeq(e) {
  S.phase = 'end';
  const p = S.profile, prev = p.best || 0;
  p.summers = (p.summers || 0) + 1; if (e.score > prev) p.best = e.score;
  if (e.beaten) p.mark = Math.max(p.mark || 400, p.best);
  saveProfile();
  S.summer = { t: gnow, e, prevBest: prev, best: p.best, shown: 0 };
  au('setMode', 'end'); au('summer', e.score >= prev);
  S.endWalk = { t: gnow };
  await sleep(900);
  await tween(1500, t => { S.summer.shown = Math.round(e.score * easeOut(t)); });
  S.summer.doneT = gnow; S.vis.eveT = gnow;
}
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
  const x = 560, y = 120, cw = 480, ch = 350;
  noteCard(x, y, cw, ch, 2200, -.008, PAL.paper); ctx.restore();
  txt(T('alpabzugT'), x + 30, y + 60, fHand(50), PAL.red);
  const e = E0.e, rows = [[T('kasse'), e.cash], [T('kellerN', e.wheels), e.cellar]];
  rows.forEach((r, i) => { txt(r[0], x + 30, y + 112 + i * 40, fHand(36), PAL.ink); txt(money(r[1]), x + cw - 30, y + 112 + i * 40, fHand(36), PAL.ink, { align: 'right' }); });
  pline(sline(x + 30, y + 178, x + cw - 30, y + 178), PAL.ink, 1.2, 2210, 1, .6);
  txt(T('sommer'), x + 30, y + 220, fHand(44), PAL.red); txt(money(E0.shown), x + cw - 30, y + 220, fHand(44), PAL.red, { align: 'right' });
  if (E0.doneT) txt(T('best', money(E0.best)), x + 30, y + 266, fHand(32), PAL.red, { upto: clamp((gnow - E0.doneT) / 500, 0, 1) });
  if (E0.doneT) { // Ätti's mark: struck with the score above it when beaten, otherwise next summer
    const up = clamp((gnow - E0.doneT - 400) / 500, 0, 1), ms = T('attiM', money(e.target)), mx = x + cw - 30, my = y + 318, mw = measure(ms.replace('Ä', 'A'), fHand(32));
    txtA(ms, mx, my, 32, PAL.ink, { align: 'right', upto: up });
    if (e.beaten) { strike(mx - mw, my - 10, mw, 2220, clamp((gnow - E0.doneT - 900) / 300, 0, 1)); txt(money(e.score), mx, my - 30, fHand(30), PAL.red, { align: 'right', upto: clamp((gnow - E0.doneT - 1200) / 400, 0, 1) }); txt(T('newMark'), x + 30, my, fHand(30), PAL.red, { upto: clamp((gnow - E0.doneT - 1400) / 500, 0, 1) }); }
    else txt(T('nextSummer'), x + 30, my, fHand(30), PAL.red, { upto: clamp((gnow - E0.doneT - 900) / 500, 0, 1) });
  }
}
function restart() {
  if (S.phase !== 'end' || !S.summer || !S.summer.doneT) return false;
  const seed = (Math.floor(hsh(S.seed, S.profile.summers, 91) * 900000) + 100) >>> 0;
  startRun(seed); S.cam = 0; S.view = 'alp'; S.phase = 'title'; S.busy = false;
  return begin();
}
