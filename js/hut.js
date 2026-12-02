/* Kässeli client: js/hut.js
 * Owns: hut drawing (chalk ladder board, the one shelf of 5, the GESCHLOSSEN / OFFEN sign), the alp builds (v7: Kühlschrank, Hofladen sign, Wegweiser), chalk take, the log, the up arrow, HUD tin and slip.
 * Exports (shared classic-script scope): drawBoard drawShelf drawAlpBuilds drawSign signHit drawChalkTake drawLog logAdd drawUpArrow drawTin drawSlipHud drawHeuSlip KINDW
 * Consumes events: none (reads S.st and S.vis)
 */
'use strict';
const KINDW = () => ({ sunday: T('sunday'), rain: T('rain'), normal: '' });
function boardCols(st) { return ['milch', 'mutschli', 'jung', 'halbhart', 'alt'].concat(E.bergOk(st) ? ['berg'] : []); }
function drawBoard() {
  const B = lay().board, st = S.st, v = S.vis;
  A.drawSprite(ctx, 'tafel', B.x, B.y, { seed: 41 });
  A.dot(ctx, B.x + B.w / 2, B.y + 8, 3.4, mix(PAL.stone, PAL.paper, .1));
  const Ld = E.ladders(st, st.day), cols = boardCols(st), cw = (B.w - 20) / cols.length;
  const most = Math.max(...cols.map(g => Ld[g].length)), rh = Math.min(36, (B.h - 120) / Math.max(1, most));
  cols.forEach((g, ci) => {
    const cx = B.x + 10 + cw * ci + cw / 2, name = BOARDN(g);
    if (ci < 2) txt(name, cx, B.y + 52, fHand(fitFont(name, fHand, 32, cw - 6)), PAL.paper, { align: 'center' });
    else { A.drawSprite(ctx, g === 'berg' ? 'berg' : 'laib', cx, B.y + 40, { seed: 50 + ci, scale: .9, variant: g === 'berg' ? 4 : ci - 1 }); txt(name, cx, B.y + 66, fHand(fitFont(name, fHand, 24, cw - 4)), PAL.paper, { align: 'center', alpha: .85 }); }
    const crossed = v.cross[g] || [];
    Ld[g].forEach((p, r) => {
      const y = B.y + 108 + r * rh;
      txt(String(p), cx, y, fHand(Math.min(34, rh + 2)), PAL.paper, { align: 'center' });
      if (r < crossed.length) strike(cx - 16, y - 10, 32, 3700 + ci * 20 + r, clamp((gnow - crossed[r]) / 220, 0, 1));
    });
    if (!Ld[g].length) txt('-', cx, B.y + 108, fHand(34), PAL.paper, { align: 'center', alpha: .5 });
  });
  // the day slip pinned on the board's corner
  const sx = B.x + 12, sy = B.y - 46, kind = E.kindOf(st, st.day), tm = st.day < E.TUNE.days ? E.kindOf(st, st.day + 1) : null;
  gfill(ctx, rectPts(sx, sy, 230, 58), PAL.paper, 3790, { amp: 1, blobs: 3 });
  A.dot(ctx, sx + 115, sy + 7, 3, mix(PAL.stone, PAL.paper, .1));
  txt(T('tag') + ' ' + st.day + '/' + E.TUNE.days + (kind !== 'normal' ? ' ' + KINDW()[kind] : ''), sx + 10, sy + 26, fMono(16), PAL.ink);
  txt(tm ? T('tomorrow') + ' ' + (KINDW()[tm] || T('normal')) : T('lastDay'), sx + 10, sy + 48, fMono(14), PAL.ink, { alpha: .75 });
}
function drawShelf() {
  const v = S.vis, sh = shelfModel(), L = lay(), st = S.st;
  // v7: the five spots as faint pencil footprints while empty, so the shelf reads as a shelf
  L.shelf.forEach((_, i) => { if (sh[i] || v.gaps.some(g => g.i === i)) return; const s = L.shelf[i], x = s.x + s.w / 2, y = s.y + s.h - 10; pline(ell(x, y, 34, 9, 16).concat([[x + 34, y]]), PAL.paper, 1.5, 3840 + i, 1, .38, [5, 5]); });
  for (const g of v.gaps) {
    const s = L.shelf[g.i], M = A.MANIFEST[g.sprite], w = M.box[0], h = M.box[1], x = s.x + s.w / 2 - w / 2, y = s.y + s.h - 4 - h, up = clamp((gnow - g.t) / 300, 0, 1);
    pline([[x, y + h], [x, y + h * .2], [x + w * .2, y], [x + w * .8, y], [x + w, y + h * .2], [x + w, y + h]], PAL.paper, 1.8, 3810 + g.i, up, .8, [6, 6]);
  }
  sh.forEach(it => {
    if (!it || (drag && drag.uid === it.uid && drag.moved)) return;
    const r = v.rec[it.uid]; if (!r) return;
    drawRec(r, it.sprite, it.variant, 0, 0);
    if (it.wheel) ageMarks(r.x, r.y, it.age, 1, it.berg);
    if (it.old) txt(T('gestern'), r.x, r.y - 64, fHand(24), PAL.red, { align: 'center' });
    if (S.frost && S.frost.day === st.day && S.frost.uids.has(it.uid)) drawFrost(r.x, r.y, A.strSeed(it.uid));
  });
}
// v7.1: a small frost mark on a good the Kühlschrank kept overnight: pale blue-white flat flecks on its upper edge
const FROST = ['#EEF3F4', '#CFDCE4'];
function drawFrost(x, y, seed) {
  for (let k = 0; k < 11; k++) {
    const fx = x - 24 + hsh(seed, k, 91) * 48, fy = y - 36 + hsh(seed, k, 92) * 12, r = 2.6 + hsh(seed, k, 93) * 3;
    ctx.fillStyle = FROST[k % 2]; lumpy(ctx, ell(fx, fy, r, r * .75, 7), seed + k, .5); ctx.fill();
  }
  const sx = x + 14, sy = y - 30; // one small six-point fleck
  for (let a = 0; a < 3; a++) { const an = a * Math.PI / 3 + .2; pline([[sx - Math.cos(an) * 8, sy - Math.sin(an) * 8], [sx + Math.cos(an) * 8, sy + Math.sin(an) * 8]], FROST[0], 2, seed + 20 + a); }
}
// v7: the builds stand on the alp (alp space, moved by AY)
function drawAlpBuilds() {
  const st = S.st, B = lay().builds, v = S.vis;
  ctx.save(); ctx.translate(0, AY());
  const pop = id => { const t = v.builtT[id]; const p = t ? clamp((gnow - t) / 700, 0, 1) : 1; return p < 1 ? easeBack(p) : 1; };
  if (st.lv.schild >= 3) {
    const r = B.wegweiser2, p = pop('schild3');
    ctx.save(); ctx.translate(r.x, r.y); ctx.scale(1, Math.max(.05, p)); ctx.translate(-r.x, -r.y);
    if (A.drawWegweiser2) A.drawWegweiser2(ctx, r.x, r.y, r.s); else gfill(ctx, rectPts(r.x - 6, r.y - 140, 12, 140), PAL.stone, 3820, { amp: .5, mottle: false });
    ctx.restore();
  }
  else if (st.lv.schild >= 2) drawBuilt('wegweiser', B.schild, pop('schild2')); // L3 replaces the board with the Wegweiser
  if (st.lv.kuehl) {
    const r = B.kuehl, p = pop('kuehl');
    ctx.save(); ctx.translate(r.x, r.y); ctx.scale(1 + (1 - p) * .1, Math.max(.05, p)); ctx.translate(-r.x, -r.y);
    if (A.drawKuehl) A.drawKuehl(ctx, r.x, r.y, r.s); else gfill(ctx, rectPts(r.x - 45, r.y - 117, 90, 117), mix(PAL.barn, PAL.ink, .3), 3821, { amp: .6, mottle: false });
    // v7.1: the door swings open at night and at dawn (flat planes: the dark inside, the door turned out to the left)
    const F = v.fridge, d = F ? F.door : 0;
    if (d > .02) {
      const k = r.s, x0 = r.x - 50 * k, y0 = r.y - 130 * k, dx = 16 * k, dy = 32 * k, dw = 52 * k, dh = 72 * k;
      gfill(ctx, rectPts(x0 + dx, y0 + dy, dw, dh), mix(PAL.ink, PAL.barn, .35), 3822, { amp: .4, mottle: false, brush: false });
      gfill(ctx, rectPts(x0 + dx + 4, y0 + dy + dh * .45, dw - 8, 3), mix(PAL.nickel, PAL.ink, .4), 3824, { amp: .2, mottle: false, brush: false }); // a shelf inside
      const out = dw * Math.sin(d * Math.PI * .45) * .55;
      gfill(ctx, [[x0 + dx, y0 + dy], [x0 + dx - out, y0 + dy + 6], [x0 + dx - out, y0 + dy + dh - 6], [x0 + dx, y0 + dy + dh]], mix(PAL.barn, PAL.paper, .14), 3823, { amp: .4, mottle: false, brush: false });
    }
    ctx.restore();
  }
  ctx.restore();
}
function drawBuilt(id, r, p) {
  ctx.save(); ctx.translate(r.x + r.w / 2, r.y + r.h); ctx.scale(1 + (1 - p) * .1, Math.max(.05, p)); ctx.translate(-r.w / 2, -r.h);
  const c = cached('build-' + id, r.w, r.h, g => drawBuild(g, id, r.w, r.h));
  ctx.drawImage(c, -8, -8, r.w + 16, r.h + 16); ctx.restore();
}
// v7: the sign says GESCHLOSSEN in the morning; tapped it turns on its strings to OFFEN, the free spots fill and the day plays
function signHit() { const s = lay().sign, h = (A.OFFEN && A.OFFEN.hit) || { x: -72, y: 30, w: 144, h: 94 }; return { x: s.x + h.x, y: s.y + h.y, w: h.w, h: h.h }; }
function drawSign() {
  const s = lay().sign, v = S.vis;
  let swing = 0;
  const ws = v.wig.sign; if (ws && gnow - ws < 700) swing = Math.sin((gnow - ws) / 70) * .06 * (1 - (gnow - ws) / 700);
  // an idle nudge when the shelf is stocked and nothing happens: the sign wants a tap
  if (S.phase === 'make' && S.view === 'hut' && !S.busy && (S.st.shelf.length || S.st.wagon.length) && gnow - S.lastInput > 6000) { const p = ((gnow - S.lastInput - 6000) % 2400) / 2400; if (p < .3) swing = Math.sin(p / .3 * Math.PI * 3) * .05; }
  if (A.drawOffen) A.drawOffen(ctx, s.x, s.y, 1, S.sign, swing, LANG() === 'en');
  else { const h = signHit(); gfill(ctx, rectPts(h.x, h.y, h.w, h.h), mix(PAL.barn, PAL.paper, .6), 3830, { amp: .8, mottle: false }); txt(S.sign > .5 ? T('signOpen') : T('signClosed'), s.x, h.y + 56, fHand(S.sign > .5 ? 40 : 26), S.sign > .5 ? PAL.ink : PAL.red, { align: 'center' }); }
}
function drawChalkTake() {
  const c = lay().chalk, t = S.vis.take; if (!t) return;
  const up = clamp((gnow - t.t) / 700, 0, 1);
  txt(T('tag') + ' ' + S.st.day, c.x + c.w / 2, c.y + 52, fHand(32), PAL.red, { align: 'center', upto: up * 2 });
  txt(money(t.amount), c.x + c.w / 2, c.y + 104, fHand(fitFont(money(t.amount), fHand, 34, c.w - 10)), PAL.red, { align: 'center', upto: up * 2 - 1 });
}
function drawLog() {
  const v = S.vis, keys = Object.keys(v.log); if (!keys.length) return;
  let y = lay().logXY[1] + 30; const x = lay().logXY[0];
  for (const k of keys) { const e = v.log[k], s = e.n + ' ' + T(k)[e.n > 1 ? 1 : 0]; txt(s, x, y, fHand(34), PAL.red, { upto: clamp((gnow - e.t) / 400, 0, 1), rot: -.01 }); y += 36; }
}
function logAdd(k, n) { const v = S.vis; v.log[k] = v.log[k] || { n: 0, t: gnow }; v.log[k].n += n || 1; }
function drawUpArrow() {
  if (S.cam <= 0 || S.phase !== 'make') return; // v8: fades with the camera during a slide (was: cut on / off)
  const U = lay().upArrow, cx = U.x + 44;
  ctx.save(); ctx.globalAlpha *= S.cam;
  arrowTo(cx, U.y + U.h - 10, cx + 4, U.y + 10, 3950, 1);
  txt(T('toAlp'), cx + 22, U.y + 70, fHand(38), PAL.red);
  ctx.restore();
}

// ---------------------------------------------------------------- HUD: tin (always the true cash), day slip
function drawTin() {
  const t = lay().tin, v = S.vis;
  gfill(ctx, [[t.x + 4, t.y + 10], [t.x + t.w - 4, t.y + 10], [t.x + t.w - 2, t.y + t.h], [t.x + 2, t.y + t.h]], PAL.nickel, 1101, { amp: .8 });
  A.plane(ctx, [[t.x + 4, t.y + 10], [t.x + t.w - 4, t.y + 10], [t.x + t.w - 2, t.y + t.h], [t.x + 2, t.y + t.h]], rectPts(t.x + t.w * .66, t.y, t.w, t.h + 4), mix(PAL.nickel, PAL.ink, .2), 1102);
  gfill(ctx, rectPts(t.x, t.y + 2, t.w, 12), mix(PAL.nickel, PAL.ink, .12), 1103, { amp: .6, mottle: false });
  gfill(ctx, rectPts(t.x + 6, t.y + t.h * .36, t.w - 12, t.h * .44), PAL.paper, 1104, { amp: .6, mottle: false, brush: false });
  const s = money(v.cashShown), fs = fitFont(s, fHand, 34, t.w - 16);
  txt(s, t.x + t.w / 2, t.y + t.h * .36 + t.h * .44 * .78, fHand(fs), PAL.ink, { align: 'center' });
}
function drawSlipHud() {
  if (S.phase === 'title' || S.phase === 'boot') return;
  const s = lay().slipH, st = S.st, ev = S.phase === 'evening', end = S.phase === 'end';
  if (end && !(S.summer && S.summer.doneT)) return;
  if (ev && S.vis.evePending) return; // v8: not at the hut before the slide up (it used to show, vanish and write in again)
  if (!ev && !end) return; // during the day the board's slip says the day; the HUD slip is the evening button
  ctx.save(); ctx.globalAlpha = .5; ctx.fillStyle = PAL.shade; lumpy(ctx, rectPts(s.x + 5, s.y + 6, s.w, s.h), 1010, 1); ctx.fill(); ctx.restore();
  gfill(ctx, rectPts(s.x, s.y, s.w, s.h), PAL.paper, 1011, { amp: 1.2, blobs: 4 });
  const label = end ? T('again') : st.day >= E.TUNE.days ? T('alpabzug') : T('night');
  txt(label, s.x + s.w / 2, s.y + 52, fMono(fitFont(label, fMono, 28, s.w - 20)), PAL.ink, { align: 'center', upto: clamp((gnow - (S.vis.eveT || 0)) / 400, 0, 1) });
  if (!end) txt(T('dayDone', st.day), s.x + s.w / 2, s.y + s.h - 14, fMono(13), PAL.ink, { align: 'center', alpha: .7 });
}
// the hay line on the evening slip (v6.1 §C): 'Heu: 3 Ballen übrig', red when it won't feed every cow tonight
function drawHeuSlip() {
  if (S.phase !== 'evening' || S.vis.evePending || !S.st) return; // v8: a HUD slip: steady through any slide, shown once the evening is on the alp
  const st = S.st, s = lay().slipH, x = s.x, y = s.y + s.h + 12, w = 224, h = 50, short = st.hay < st.cows.length;
  noteCard(x, y, w, h, 4400, -.008, PAL.paper);
  const ln = T('heuLeft', st.hay);
  txt(ln, x + w / 2, y + 36, fHand(fitFont(ln, fHand, 32, w - 20)), short ? PAL.red : PAL.ink, { align: 'center', upto: clamp((gnow - (S.vis.eveT || 0)) / 500, 0, 1) });
  ctx.restore();
}
