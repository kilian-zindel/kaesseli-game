/* Kässeli client: js/flow.js
 * Owns: evening ghosts (v7: all on the alp), Gion's notes, run start and boot, the title extras (Ätti's mark, DE · EN), the slides, the alp actions (kettles, make), the OFFEN sign and the sales reveal.
 * Exports (shared classic-script scope): ghosts ghostLabel drawGhosts drawNotes drawTitleV5 langRect startRun boot begin slide goUp goDown playAlpQ morningCans say apply unrendered canMake toKettle pullCan kettleTap make wagonGo closeDay finishReveal STOP
 * Consumes events: can pour made shut sale unsold kept sour kitchen back spilled dusk (go via goUp)
 */
'use strict';
// ---------------------------------------------------------------- ghosts (evening): dashed pencil with chalk prices, on the view where they belong
function ghosts(view) {
  const st = S.st, out = [], L = lay(), Al = L.alp; if (S.phase !== 'evening' || st.day > E.TUNE.days) return out;
  view = view || S.view;
  const add = (id, label, hit, px, py) => { const c = E.cost(st, id); if (c == null) return; out.push({ id, label, cost: c, chk: E.canBuy(st, id), hit, px, py }); };
  if (view === 'alp') {
    const K = Al.kettles[0];
    add('kessi', st.lv.kessi === 1 ? T('up_kessi2') : T('up_kessi3'), { x: K.x + 40, y: K.y - 240, w: 180, h: 130 }, K.x + 150, K.y - 140);
    const r = Al.rack, rows = alpRackRows(st); add('keller', T('up_keller'), { x: r.x, y: r.y - 110, w: r.w, h: rows * 36 + 132 }, r.x + r.w / 2, r.y - 44); // above the 'Keller' label
    const x0 = fenceEnd(st.lv.weide), x1 = fenceEnd(st.lv.weide + 1); add('weide', T('up_weide'), { x: x0 + 4, y: Al.fence.y - 120, w: Math.max(96, x1 - x0 - 8), h: 150 }, (x0 + x1) / 2, Al.fence.y - 76);
    const n = E.cowsTotal(st);
    { const H = Al.hay, chk = E.canBuy(st, 'heu'); out.push({ id: 'heu', label: T('up_heu'), cost: E.cost(st, 'heu'), chk, hit: { x: H.x - 80, y: H.y - 110, w: 160, h: 122 }, px: H.x + 10, py: H.y + 84, heu: true }); }
    if (n < Math.max(...E.TUNE.meadow) && st.cowQueue.length) /* v7.2: up to the biggest pasture (was a hardcoded 5); at cowCap the ghost says 'pasture full' */ { const p = cowSlot(n); add('kuh', st.cowQueue[0], { x: p.x - 80, y: p.y - 170, w: 160, h: 180 }, p.x, p.y - 80 * p.s); }
    // v7: the Kühlschrank beside the barn and the sign / Wegweiser on the path are bought on the alp too
    const B = L.builds;
    if (!MOCK8) add('kuehl', T('up_kuehl'), { x: B.kuehl.x - 46, y: B.kuehl.y - 118, w: 92, h: 120 }, B.kuehl.x, B.kuehl.y - 128);
    if (MOCK8) { /* v8 §J: the sign upgrade is gone */ }
    else if (st.lv.schild === 1) add('schild', T('up_schild2'), { x: B.schild.x - 4, y: B.schild.y - 6, w: B.schild.w + 8, h: B.schild.h + 8 }, 566, 800);
    else if (!MOCK8) add('schild', T('up_schild3'), { x: B.wegweiser2.x - 52, y: B.wegweiser2.y - 126, w: 104, h: 128 }, 566, 800);
    if (MOCK8) mockGhosts(out);
  }
  return out;
}
// the paper price tag under a ghost (alp space); v7.1: it is a buy target too (bible §C)
function ghostLabel(g) {
  const full = (g.id === 'kuh' && g.chk.why === 'weide voll') || (g.id === 'heu' && g.chk.why === 'max');
  const ps = full ? (g.id === 'heu' ? T('heuFull') : T('weideFull')) : g.ps || money(g.cost), w2 = g.w || Math.max(measure(ps, fHand(38)), measure(g.label, fHand(28))) + 26, px = clamp(g.px, w2 / 2 + 6, LW - w2 / 2 - 6);
  return { full, ps, w2, px, rect: { x: px - w2 / 2, y: g.py - 74, w: w2, h: 80 } };
}
// v8: the '<name>, tomorrow' line of a cow bought tonight (alp space): above her dashed outline unless that crosses a cow, a dashed cow or a
// price tag; then below her, then beside her (the first clear spot). Was always above her, and could sit on the cow standing behind.
function tomorrowLabel(k) {
  const st = S.st, p = cowSlot(st.cows.length + k), text = T('cowTomorrow', st.cowsPending[k].name), w = measure(text, fHand(28)), h = 26;
  const boxes = cows.map(c => cowRect(c.x, c.y, c.s));
  st.cowsPending.forEach((_, j) => { if (j !== k) { const q = cowSlot(st.cows.length + j); boxes.push(cowRect(q.x, q.y, q.s)); } });
  for (const g of ghosts('alp')) { boxes.push(ghostLabel(g).rect); if (g.id === 'kuh') { const q = cowSlot(E.cowsTotal(st)); boxes.push(cowRect(q.x, q.y, q.s)); } }
  const F = lay().alp.fence, fx = fenceEnd(st.lv.weide); boxes.push({ x: fx - 12, y: F.y - 50, w: 24, h: LH }); // the fence's end post
  const at = (x, y) => ({ text, x, y, rect: { x: x - w / 2, y: y - h + 4, w, h } });
  const cand = [at(p.x, p.y - 100 * p.s), at(Math.min(p.x, fx - 14 - w / 2), p.y - 100 * p.s), at(p.x, p.y + 30), at(p.x - 74 * p.s - w / 2 - 8, p.y - 40 * p.s), at(p.x + 74 * p.s + w / 2 + 8, p.y - 40 * p.s), at(p.x, p.y - 100 * p.s - 34)];
  const ok = c => c.rect.x >= 6 && c.rect.x + c.rect.w <= LW - 6 && c.rect.y + c.rect.h <= LH - 4 && !boxes.some(b => rHit(c.rect, b, 2));
  return cand.find(ok) || cand[0];
}
function drawGhosts() {
  const dy = AY(), st = S.st, L = lay();
  st.cowsPending.forEach((c, k) => { const p = cowSlot(st.cows.length + k), lb = tomorrowLabel(k); ctx.save(); ctx.globalAlpha = .5; dashedCow(p.x, p.y + dy, p.s); ctx.restore(); txt(lb.text, lb.x, lb.y + dy, fHand(28), PAL.red, { align: 'center' }); });
  for (const g of ghosts('alp')) {
    const ok = g.chk.ok, a = ok ? .8 : .4, wv = S.vis.wig['g' + g.id], wig = wv && gnow - wv < 300 ? Math.sin((gnow - wv) / 30) * 4 : 0;
    ctx.save(); ctx.translate(wig, dy);
    if (g.id === 'kessi') { const K = L.alp.kettles[0]; if (st.lv.kessi === 1) pline([[K.x + 58, K.y - 128], [K.x + 58, K.y - 200], [K.x + 72, K.y - 200], [K.x + 72, K.y - 128]], PAL.ink, 1.6, 4001, 1, a, [7, 6]); else for (let i = 0; i < 3; i++) pline(rectPts(K.x - 86, K.y - 16 - i * 14, 46, 12).concat([[K.x - 86, K.y - 16 - i * 14]]), PAL.ink, 1.4, 4002 + i, 1, a, [5, 5]); }
    if (g.id === 'keller') { const r = L.alp.rack, rows = alpRackRows(st), nr = Math.ceil(E.TUNE.cellar[st.lv.keller] / 2); pline(rectPts(r.x, r.y + rows * 36 + 22, r.w, (nr - rows) * 36).concat([[r.x, r.y + rows * 36 + 22]]), PAL.ink, 1.6, 4010, 1, a, [7, 6]); }
    if (g.id === 'weide') { ctx.restore(); ctx.save(); ctx.translate(wig, 0); drawFence(st.lv.weide + 1, a); ctx.translate(0, dy); }
    if (g.id === 'heu' && st.hay < E.TUNE.hayMax) { const [hx, hy] = hayPos(st.hay), H = L.alp.hay, bw = 44 * H.s, bh = 28 * H.s; pline(rectPts(hx - bw / 2, hy - bh, bw, bh).concat([[hx - bw / 2, hy - bh]]), PAL.ink, 1.4, 4030, 1, a, [5, 4]); }
    if (g.id === 'kuh') { const p = cowSlot(E.cowsTotal(st)); ctx.save(); ctx.globalAlpha = a * .8; dashedCow(p.x, p.y, p.s); ctx.restore(); }
    if (g.id === 'kuehl') { const r = L.builds.kuehl, w = 100 * r.s, h = 130 * r.s; pline(rectPts(r.x - w / 2, r.y - h, w, h).concat([[r.x - w / 2, r.y - h]]), PAL.ink, 1.6, 4021, 1, a, [7, 6]); }
    if (g.id === 'schild') {
      if (st.lv.schild === 1) { const r = L.builds.schild; pline([[r.x + 40, r.y + r.h], [r.x + 40, r.y + 10]], PAL.ink, 1.6, 4022, 1, a, [7, 6]); pline(rectPts(r.x, r.y + 14, r.w, 32).concat([[r.x, r.y + 14]]), PAL.ink, 1.6, 4023, 1, a, [7, 6]); }
      else { const r = L.builds.wegweiser2, k = r.s / .72; pline([[r.x, r.y], [r.x, r.y - 140 * k]], PAL.ink, 1.6, 4024, 1, a, [7, 6]); pline([[r.x - 60 * k, r.y - 120 * k], [r.x + 50 * k, r.y - 120 * k], [r.x + 62 * k, r.y - 108 * k], [r.x + 50 * k, r.y - 96 * k], [r.x - 60 * k, r.y - 96 * k], [r.x - 60 * k, r.y - 120 * k]], PAL.ink, 1.6, 4025, 1, a, [7, 6]); }
    }
    const { full, ps, w2, px } = ghostLabel(g);
    gfill(ctx, rectPts(px - w2 / 2, g.py - 74, w2, 80), PAL.paper, 4050 + g.id.length, { amp: .8, mottle: false, brush: false });
    txt(g.label, px, g.py - 46, fHand(fitFont(g.label, fHand, 28, w2 - 10)), PAL.ink, { align: 'center', alpha: ok ? .9 : .6 });
    txt(ps, px, g.py - 8, fHand(38), PAL.red, { align: 'center', alpha: ok || full ? 1 : .55 });
    ctx.restore();
  }
}

// ---------------------------------------------------------------- Gion's pencil (first summer, day 1)
function noteLines(lines, x, y, t0, size) { const up = clamp((gnow - t0) / 900, 0, 1); lines.forEach((ln, i) => txtA(ln, x, y + i * (size || 38), size || 38, PAL.red, { upto: clamp(up * lines.length - i, 0, 1), rot: -.012 })); return up; }
function drawNotes() {
  const v = S.vis, st = S.st; if (!st || S.tut || st.day !== 1 || (S.profile.summers > 0 && !Q.fresh)) return;
  // v8: each note starts once its view rests, then belongs to that view: it slides with it (AY / GY) and fades with the camera, never cut
  // on / off by a slide or by the busy wait after the way up (they used to blink out for the slide and pop back after it)
  const rest = !S.sliding && !S.busy, aA = 1 - S.cam, aH = S.cam, dyA = AY(), dyH = GY();
  if (S.phase === 'make' && S.view === 'alp' && rest && gnow > S.settleT) {
    if (!v.noteA) v.noteA = gnow;
    if (!v.note1 && !(v.note1Done)) v.note1 = gnow;
  }
  if (S.phase === 'make' && S.view === 'hut' && rest && !v.note2Done && !v.note2) v.note2 = gnow;
  if (S.phase !== 'make') return;
  if (v.noteA && aA > 0) { ctx.save(); ctx.globalAlpha *= aA; noteLines([T('attiMark', money(st.target)), T('atti2')], 470, 140 + dyA, v.noteA, 40); ctx.restore(); }
  if (v.note1 && aA > 0 && !(v.note1Done && gnow - v.note1Done > 2600)) {
    ctx.save(); ctx.globalAlpha *= aA;
    const [x, y] = lay().alp.note, dy = dyA, up = noteLines([T('noteAlp1'), T('noteAlp2')], x, y + dy, v.note1);
    if (v.note1Done) [T('noteAlp1'), T('noteAlp2')].forEach((ln, i) => strike(x, y + dy + i * 38 - 10, measure(ln, fHand(38)), 4100 + i, clamp((gnow - v.note1Done) / 260, 0, 1)));
    else if (up >= 1) { arrowTo(x - 10, y + dy + 10, 676, 560 + dy, 4110, clamp((gnow - v.note1 - 900) / 400, 0, 1)); arrowTo(x + 40, y + dy + 52, 420, 770 + dy, 4111, clamp((gnow - v.note1 - 1100) / 400, 0, 1)); }
    ctx.restore();
  }
  if (v.note2 && aH > 0 && !v.note2Done) {
    ctx.save(); ctx.globalAlpha *= aH;
    const up = noteLines([T('noteHut1'), T('noteHut2')], 560, 800 + dyH, v.note2);
    if (up >= 1) arrowTo(940, 790 + dyH, 930, 560 + dyH, 4120, clamp((gnow - v.note2 - 900) / 400, 0, 1));
    ctx.restore();
  }
}
// ---------------------------------------------------------------- title extras: Ätti's mark, the Allegra line, a tip, Anleitung (DE · EN is drawn on every view: drawLang)
function anleitungRect() { const f = portrait ? 30 : 24; return { x: LW / 2 - 110, y: LH - 86 - (portrait ? 20 : 0), w: 220, h: f + 34 }; }
function drawTitleV5() {
  const fs = portrait ? 28 : 20, p = S.profile;
  txt(T('titleMark', money(E.TUNE.stars[0]), p.best ? money(p.best) : null), 40, LH - 40 - fs * 1.6, fMono(fs * .85), PAL.ink, { alpha: .7, v5: 1 });
  // one random pencil tip per load, under the title word
  const tip = T('tips')[S.tipIdx % T('tips').length];
  txtA(tip, portrait ? LW / 2 : 730, portrait ? 1240 : 742, portrait ? 40 : 34, PAL.red, { align: 'center', rot: -.015, upto: clamp((gnow - (S.titleT || 0)) / 900, 0, 1) }); // on the meadow, off the mountain
  const r = anleitungRect(), lab = T('anleitung');
  txt(lab, r.x + r.w / 2, r.y + r.h - 14, fHand(portrait ? 44 : 38), PAL.red, { align: 'center' });
  pline(sline(r.x + 30, r.y + r.h - 6, r.x + r.w - 30, r.y + r.h - 8), PAL.red, 1.8, 4150, 1, .8);
}
function drawLang() {
  if (S.phase === 'boot') return;
  const r = langRect(), fs = portrait ? 24 : 18, cx = r.x + r.w / 2, y = r.y + 30, en = LANG() === 'en';
  txt('DE · EN', cx, y, fMono(fs), PAL.ink, { align: 'center', alpha: .75 });
  const w = measure('DE', fMono(fs)), half = measure('DE · EN', fMono(fs)) / 2, ux = en ? cx + half - w : cx - half;
  pline(sline(ux - 2, y + 7, ux + w + 2, y + 6), PAL.red, 2, 4140 + (en ? 1 : 0));
}

// ---------------------------------------------------------------- runs
function startRun(seed, tutorial) {
  S.seed = seed >>> 0; S.st = E.newRun(S.seed, { target: E.TUNE.stars[0], tutorial: !!tutorial }); S.seed = S.st.seed; S.vis = freshVis();
  S.dayInfo = { kind: E.kindOf(S.st, 1) }; S.dusk = 0; S.wash = 0; S.dawnTint = 0; S.sign = 0; S.summer = null; S.endWalk = null; S.ground = {}; S.frost = null;
  S.hideCows = new Set(); S.hideCans = new Set(S.st.cans.map(c => c.uid));
  S.vis.alpQ = S.st.cans.map((c, i) => ({ type: 'can', uid: c.uid, cow: c.cow, idx: i }));
  syncCows();
}
function boot() {
  resize();
  const seed = Q.seed != null ? Q.seed : (Math.floor(hsh(S.profile.summers + 1, 77, 5) * 900000) + 100);
  startRun(seed); S.phase = 'title'; S.cam = 0; S.view = 'alp';
  S.tipIdx = Math.floor(Math.random() * 1e6); S.titleT = 0;
  requestAnimationFrame(frame);
  if (Q.tut) setTimeout(() => begin(true), 300);
}
async function morningCans(evs) {
  const v = S.vis, D = lay().alp.door, rung = {};
  for (const e of evs) {
    if (!S.st.cans.some(c => c.uid === e.uid)) continue;
    v.spawn[e.uid] = [D[0] + (hsh(e.idx, 1, 5) - .5) * 30, D[1] - 20]; delete v.rec[e.uid];
    S.hideCans.delete(e.uid); au('sfx', 'can');
    if (!rung[e.cow]) { rung[e.cow] = 1; au('bell', e.cow); if (cows[e.cow]) cows[e.cow].look = gnow; }
    await sleep(170);
  }
  await sleep(250);
}
// v7: the title fades into the morning on the alp (no slide); the first summer (or 'Anleitung') runs the tutorial
async function begin(tutorial) {
  if (S.phase !== 'title' || S.busy) return false;
  if (tutorial == null) tutorial = !S.profile.tutDone && !Q.notut && Q.seed == null;
  if (tutorial) { startRun(0, true); tutStart(); } else S.tut = null;
  S.busy = true; au('init'); S.lastInput = gnow; S.titleOutT = gnow;
  S.phase = 'dawn'; S.dawnTint = 1; S.settleT = 1e12; // notes wait until the opening has settled (bible v7 §A)
  await sleep(700);
  await morning([]);
  return true;
}
// v7: the morning on the alp: the bell or the rooster, the dawn tint lifts, new orders pop up (one tap dismisses all), then the day starts ('go') and the alp plays the night
async function morning(ordEv) {
  S.phase = 'dawn'; au('setMode', 'morning'); au('morning');
  tween(2000, t => { S.dawnTint = 1 - t; });
  const v = S.vis, pop = [];
  for (const e of ordEv) {
    if (e.type === 'order') { pop.push(e.id); v.postT[e.id] = 1e12; }
    else if (e.type === 'orderMissed') { pop.push(e.order); v.missT[e.order] = gnow + 900; for (const b of e.back) if (b.to === 'cellar') v.flash[b.uid] = gnow; }
  }
  if (pop.length) {
    await sleep(500);
    v.popup = { ids: pop, t: gnow, outT: 0 };
    ordEv.forEach((e, k) => sleep(k * 220).then(() => au('sfx', e.type === 'orderMissed' ? 'refuse' : 'slip')));
    S.busy = false; S.lastInput = gnow;
    await new Promise(r => { v.popup.done = r; });
    S.busy = true;
  } else await sleep(300);
  const r = apply({ t: 'go' }); if (r.ok) S.phase = 'make';
  await playAlpQ();
  S.settleT = Math.min(S.settleT, gnow + 200);
  S.busy = false; S.lastInput = gnow;
}
// one tap anywhere: the notes fly up into the order row (bible v7.1 §B); the tap does nothing else
function dismissPopup() {
  const p = S.vis.popup; if (!p || p.outT) return false;
  p.outT = gnow; au('sfx', 'note'); S.lastInput = gnow;
  for (const id of p.ids) S.vis.postT[id] = gnow + 450;
  sleep(520).then(() => { if (S.vis.popup === p) S.vis.popup = null; });
  if (p.done) p.done();
  return true;
}
async function slide(to, ms) {
  if (S.sliding || S.view === to) return false;
  S.sliding = true; au('sfx', 'slip');
  const c0 = S.cam, c1 = to === 'hut' ? 1 : 0;
  await tween(ms || 1200, t => { S.cam = lerp(c0, c1, t); }, easeInOut);
  S.view = to; S.sliding = false; S.lastInput = gnow; return true;
}
// up from the hut (while stocking, or the evening after the cash box); down only while making
async function goUp() {
  if (S.busy || S.sliding || S.view !== 'hut') return false;
  if (S.phase !== 'make' && S.phase !== 'evening') return false;
  S.busy = true; au('sfx', 'wagon');
  await slide('alp');
  await playAlpQ();
  S.busy = false; S.lastInput = gnow; return true;
}
async function goDown() {
  if (S.busy || S.sliding || S.view !== 'alp' || S.phase !== 'make') return false;
  au('sfx', 'wagon'); return slide('hut');
}
// v7.1: the wagon tap only travels (bible §A: nothing is loaded by itself)
function wagonGo() { return S.view === 'alp' ? goDown() : goUp(); }
async function playAlpQ() {
  const v = S.vis, q = v.alpQ; v.alpQ = []; if (!q.length) { syncCows(); return; }
  const cans = []; let left = q.filter(e => e.type === 'cowLeft').length;
  q.sort((a, b) => (b.type === 'cowLeft') - (a.type === 'cowLeft')); // every leaving cow goes first, one helicopter each
  if (!left) syncCows();
  for (const e of q) {
    switch (e.type) {
      case 'aged': v.flash[e.uid] = gnow; au('sfx', 'wheel'); await sleep(260); break;
      case 'cured': S.hideCans.delete(e.uid); v.flash[e.uid] = gnow; au('sfx', 'wheel'); await sleep(260); break;
      case 'ready': S.hideCans.delete(e.uid); v.spawn[e.uid] = kettleIn(0); delete v.rec[e.uid]; au('sfx', 'drop'); await sleep(200); break;
      case 'heli': await heliSeq(e); break;
      case 'cowLeft': await heliLeaveSeq(e); if (--left === 0) syncCows(); break; // the herd closes up only after the last one has gone
      case 'dry': v.dry[e.name] = gnow + 600; break;
      case 'hungry': v.hungry[e.name] = gnow; { const ci = cows.findIndex(c => c.name === e.name); if (ci >= 0) cows[ci].look = gnow; } au('sfx', 'cowLeave'); await sleep(500); break;
      case 'ate': if (v.hayShown != null) { await hayNight(e); v.hayShown = null; } break;
      case 'can': cans.push(e); break;
    }
  }
  if (cans.length) await morningCans(cans);
  S.hideCans.clear(); syncCows();
}

// ---------------------------------------------------------------- alp actions (same path for input and hooks)
function canMake() { return S.phase === 'make' && !S.busy && !S.sliding; }
function say(text, x, y) { S.vis.msg = { text, x, y }; S.vis.msgT = gnow; }
function apply(a) { const r = E.act(S.st, a); if (r.ok) { S.st = r.state; S.lastInput = gnow; } return r; }
function unrendered(e) { if (S.unrendered.indexOf(e.type) < 0) S.unrendered.push(e.type); console.warn('unrendered event', e.type); }
function toKettle(i, k) {
  if (!canMake() || S.view !== 'alp') return false;
  k = 0; const c = S.st.cans[i]; if (!c) return false;
  const r = apply({ t: 'toKettle', can: i, k });
  const K = lay().alp.kettles[k];
  if (!r.ok) { S.vis.wig['kettle' + k] = gnow; if (S.vis.rec[c.uid]) S.vis.rec[c.uid].wig = gnow; au('sfx', 'refuse'); say(r.why === 'kettle full' ? T('kessiFull') : r.why, K.x, K.y + 80); return false; }
  const dl = S.vis.hopDelay || 0;
  for (const e of r.events) if (e.type === 'pour') { const rc = S.vis.rec[e.uid]; if (rc) ahop(e.uid, 'kanne', [rc.x, rc.y], kettleIn(0), 1, 60, null, dl); delete S.vis.rec[e.uid]; S.vis.pourT0 = gnow + dl; if (!(S.vis.choiceT0 > gnow - 300)) S.vis.choiceT0 = gnow + dl; if (dl) sleep(dl).then(() => au('sfx', 'pour')); else au('sfx', 'pour'); } else unrendered(e);
  S.vis.note1Done = S.vis.note1Done || gnow;
  attiDid('kessi');
  return true;
}
// v7.1: a Kessi tap pours ONE can (bible §A); a full Kessi wiggles and says so
function kettleTap() { if (!canMake() || S.view !== 'alp') return false; return pullCan(); }
function pullCan() { const n = S.st.cans.length; if (!n) { S.vis.wig.kettle0 = gnow; au('sfx', 'refuse'); return false; } return toKettle(n - 1, 0); }
function make(kind, k) {
  if (!canMake() || S.view !== 'alp') return false;
  k = 0;
  const r = apply({ t: 'make', kind });
  if (!r.ok) { au('sfx', 'refuse'); const c = choicesFor(S.st).find(x => x.id === kind) || lay().alp.kettles[k].choice[0]; say(/^need/.test(r.why) ? T('nCans', +r.why.split(' ')[1]) : r.why === 'keller voll' ? T('kellerFull') : r.why === 'locked' ? T('locked') : r.why, c.x + c.w / 2, c.y - 40); return false; }
  const dl = S.vis.hopDelay || 0;
  for (const e of r.events) if (e.type === 'made') { S.vis.madeT[e.uid] = gnow + dl; if (dl) sleep(dl).then(() => au('sfx', 'press')); else au('sfx', 'press'); S.vis.pourT0 = gnow; S.vis.stirT = gnow; } else unrendered(e);
  return true;
}
// ---------------------------------------------------------------- the day: the OFFEN sign, the sales reveal (<= 6 s, tap to skip)
function hopOutWagon(uid, to) {
  const s = wagonDrop(uid); if (!s) return;
  const sp = STACK_SPRITE[s.good] || ['laib', 1], i = Math.max(0, S.vis.frozen.wagon.indexOf(s)), from = stackPos(i);
  S.vis.whops.push({ sprite: sp[0], variant: sp[1], x0: from[0], y0: from[1], x1: to === 'pigs' ? -80 : to === 'cellar' ? -60 : 300, y1: to === 'pigs' ? 820 : to === 'cellar' ? 300 : 340, t: gnow, dur: 900, s: 1 });
}
function hopOut(uid, to, where) {
  if (where === 'wagon') return hopOutWagon(uid, to);
  const v = S.vis, fr = v.frozen; let it = null;
  if (fr) { const i = fr.shelf.findIndex(x => x && x.uid === uid); if (i >= 0) { it = fr.shelf[i]; fr.shelf[i] = null; } }
  const r = v.rec[uid]; if (!r || !it) return;
  const x1 = to === 'pigs' ? -80 : to === 'cellar' ? -60 : 300, y1 = to === 'pigs' ? 700 : to === 'cellar' ? 300 : 340;
  v.hops.push({ sprite: it.sprite, variant: it.variant, x0: r.x, y0: r.y, x1, y1, t: gnow, dur: 900, s: 1 });
  delete v.rec[uid];
}
// v7.1: OFFEN sells only what the player put on the shelf (bible §A); then the day plays by itself:
// the sales, the dusk, the cash box counting itself, and the slide back up to the alp for the evening
async function closeDay() {
  if (!canMake() || S.view !== 'hut') return false;
  S.busy = true; S.lastInput = gnow; S.vis.note2Done = gnow;
  au('sfx', 'signFlip'); S.vis.wig.sign = gnow + 350;
  try { await tween(350, t => { S.sign = t; }); } finally { S.busy = false; }
  const pre = S.st, res = E.act(pre, { t: 'close' }); if (!res.ok) return false;
  // the reveal can never hang the game: a real-time watchdog speeds it up, then finishes it from the events
  const tok = { done: false, res };
  setTimeout(() => { if (!tok.done) S.boost = 40; }, 9000);
  setTimeout(() => { if (!tok.done) { console.warn('reveal watchdog: finishing the day'); finishReveal(tok); } }, 15000);
  try { await revealRun(pre, res, tok); }
  catch (e) { if (e !== STOP) console.error(e); }
  finally { if (!tok.done) finishReveal(tok); }
  // the tutorial's first day: the player taps the cash box once by hand ("Das ist die Kasse."); every other day it counts itself
  if (S.tut && S.st.day === 1 && S.phase === 'dusk') { S.vis.boxWait = true; return true; }
  await sleep(500);
  await tip();
  return true;
}
const STOP = { stop: 1 };
async function revealRun(pre, res, tok) {
  const W = async ms => { await sleep(ms); if (tok.done) throw STOP; };
  const v = S.vis;
  S.busy = true; S.boost = 1; S.lastInput = gnow; v.note2Done = gnow;
  v.frozen = { shelf: modelShelf(pre), wagon: wagonFreeze(pre) }; v.cross = {}; v.gaps = []; v.log = {}; v.take = null;
  S.st = res.state; S.phase = 'day'; S.sign = 1;
  au('setMode', 'day');
  await W(300);
  const sales = res.events.filter(e => e.type === 'sale'), per = clamp(4200 / Math.max(1, sales.length), 170, 600);
  let k = 0;
  for (const e of res.events) {
    switch (e.type) {
      case 'shut': S.dayInfo = { kind: e.kind }; break;
      case 'sale': {
        const it = v.frozen.shelf[e.shelfIdx];
        if (it) { v.gaps.push({ i: e.shelfIdx, sprite: it.sprite, t: gnow }); const r = v.rec[it.uid]; if (r) v.hops.push({ sprite: it.sprite, variant: it.variant, x0: r.x, y0: r.y, x1: r.x + 20, y1: r.y - 120, t: gnow, dur: 380, s: 1, fade: 1 }); delete v.rec[it.uid]; v.frozen.shelf[e.shelfIdx] = null; }
        (v.cross[e.good] = v.cross[e.good] || []).push(gnow + 120);
        v.bhop = gnow; S.dusk = clamp(++k / sales.length, 0, 1) * .55;
        au('sfx', 'gravel'); au('sfx', 'clinkMuffled', 1); sleep(120).then(() => au('sfx', 'chalk'));
        await W(per); break;
      }
      case 'unsold': { const it = v.frozen.shelf[e.shelfIdx]; if (it && v.rec[it.uid]) v.rec[it.uid].wig = gnow; logAdd('unsold'); await W(140); break; }
      case 'kept': logAdd('kept'); if (e.where === 'wagon') { const s = v.frozen.wagon.find(z => z.uids.indexOf(e.uid) >= 0); if (s) v.stackT[s.good] = gnow; } else if (v.rec[e.uid]) v.rec[e.uid].wig = gnow; await W(160); break;
      case 'sour': hopOut(e.uid, 'pigs', e.where); logAdd('sour'); au('sfx', 'spoil'); await W(220); break;
      case 'kitchen': if (e.from !== 'kessi') hopOut(e.uid, 'barn', e.where); logAdd('kitchen'); au('sfx', 'spoil'); await W(220); break;
      case 'back': if (e.to === 'wagon') { logAdd('kellerVoll'); if (e.where === 'shelf') { const it = v.frozen.shelf.find(x => x && x.uid === e.uid); if (it && v.rec[e.uid]) v.rec[e.uid].wig = gnow; } } else { hopOut(e.uid, 'cellar', e.where); logAdd('back'); } au('sfx', 'wheel'); await W(260); break;
      case 'spilled': logAdd('spilled', e.n || 1); await W(60); break;
      case 'dusk': v.take = { amount: e.box, t: gnow }; break;
      default: unrendered(e);
    }
  }
  if (v.log.unsold) delete v.log.unsold; // the consequences say it better
  au('setMode', 'dusk');
  await tween(700, t => { S.dusk = lerp(.55, 1, t); });
  if (tok.done) throw STOP;
  finishReveal(tok);
}
function finishReveal(tok) {
  if (tok.done) return; tok.done = true;
  const v = S.vis, res = tok.res;
  // make sure every event of the day is on the board, even if the animation was cut short
  const cross = {}; for (const e of res.events) if (e.type === 'sale') (cross[e.good] = cross[e.good] || []).push(-1e9);
  for (const g in cross) if (!v.cross[g] || v.cross[g].length < cross[g].length) v.cross[g] = cross[g];
  const d = res.events.find(e => e.type === 'dusk'); if (d && !v.take) v.take = { amount: d.box, t: gnow };
  v.frozen = null; v.hops = []; v.gaps.forEach(g => g.keep = 1);
  S.dusk = 1; S.sign = 1; S.phase = 'dusk'; S.busy = false; S.boost = 1; S.lastInput = gnow;
  au('setMode', 'dusk');
}
