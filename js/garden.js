/* Kässeli client: js/garden.js
 * Owns: the v8 garden on the alp (bible-v8 §B, §D, §F, §J, §L, §M): the Backofen (owned, built pop, three dots, tonight's bake tag, the learner's red-pencil note),
 *   its night (ingredients hop into the mouth, the furnace) and dawn (the bake hops onto the wagon); the old apple tree with its hanging apples, the ground apples,
 *   the nest and eggs, the hens (static stand-ins until their life lands), rot fades, the day slip on the alp.
 * Exports (shared classic-script scope): drawAlpBuilds drawYard drawOvenLabels drawGardenNight drawDaySlip ovenTargets ovenDropRect ovenTap ovenDotTap ovenDrop gardenNight gardenDawn gardenFresh
 * Consumes events: ovenIn ovenOut baked sour(where oven) rot egg grew henArrives (bought ofen / huhn via day.js buy)
 */
'use strict';
const G8 = () => A.G8;
const OVEN_SLOTS = ['milch', 'ei', 'apfel'];
const HEN_SPOTS = [[262, 740, 1], [346, 728, -1], [414, 748, 1]]; // where each hen stands (half 1: static; their walk comes with their life)
const gardenPhase = () => S.phase === 'make' || S.phase === 'evening';
function gardenCan() { return gardenPhase() && !S.busy && !S.sliding && S.view === 'alp' && S.st && S.st.lv.ofen; }
function gardenFresh() { const v = S.vis; v.ovenT = {}; v.ovenGone = {}; v.ovenHop = null; v.lit = null; v.rots = []; v.ovenNote = null; v.treeShown = null; v.eggsShown = null; v.wagonHide = new Set(); v.henT = {}; }
function gv() { const v = S.vis; if (!v.rots) gardenFresh(); return v; }
// ---------------------------------------------------------------- positions (alp space)
function ovenB() { return lay().builds.ofen; }
function ovenDot(slot) { const B = ovenB(); return G8().ovenDotPos(B.x, B.y, OVEN_SLOTS.indexOf(slot)); }
function ovenDropRect() { return { x: 450, y: 520, w: 140, h: 130 }; } // bible-v8 §D: drags of a can / the wagon milk; a tap loads (§J)
function nestEggPos(i) { const N = lay().alp.nest; return [N.x + [-9, 0, 9][Math.min(2, i)], N.y + 3]; }
function shownTree() { const v = gv(); return v.treeShown != null ? v.treeShown : S.st.tree; }
function shownEggs() { const v = gv(); return v.eggsShown != null ? v.eggsShown : S.st.eggs.length; }
function hensHere() { const st = S.st; return (st.hens || []).filter(h => h.born <= st.day); }
// ---------------------------------------------------------------- drawing: builds layer (before the Kessi: it sits on top of the crown, §M)
function drawAlpBuilds() {
  const st = S.st, v = gv(), dy = AY(), B = ovenB(), Al = lay().alp, G = G8(); if (!G) return;
  if (st.lv.ofen) {
    const t = v.builtT.ofen, p = t ? clamp((gnow - t) / 700, 0, 1) : 1, k = p < 1 ? easeBack(p) : 1;
    const wt = v.wig.oven, wig = wt && gnow - wt < 300 ? Math.sin((gnow - wt) / 30) * 3 : 0;
    ctx.save(); ctx.translate(B.x + wig, B.y + dy); ctx.scale(1 + (1 - k) * .1, Math.max(.05, k)); G.drawOven(ctx, 0, 0); ctx.restore();
  }
  const T0 = Al.tree;
  G.drawTree(ctx, T0.x, T0.y + dy, {});
  G.drawTreeApples(ctx, T0.x, T0.y + dy, shownTree());
  G.drawGroundApples(ctx, Math.min(8, st.apples.length), dy);
  drawRots('back');
}
// the yard (after the cans): the nest with its eggs, the hens; at night they roost by the nest
function drawYard() {
  const st = S.st, v = gv(), dy = AY(), N = lay().alp.nest, G = G8(), hens = hensHere(); if (!G) return;
  if (st.hens.length || st.eggs.length) {
    const n = shownEggs(), pe = v.eggT ? clamp((gnow - v.eggT) / 400, 0, 1) : 1;
    G.drawNest(ctx, N.x, N.y + dy, pe < 1 ? Math.max(0, n - 1) : n);
    if (pe < 1 && n > 0) { const [x, y] = nestEggPos(n - 1); G.drawEgg(ctx, x, y + dy - Math.sin(pe * Math.PI) * 10, { seed: 871 + n - 1, scale: easeBack(pe) }); }
  }
  if (S.phase === 'night') { roostHens(1); drawRots('yard'); return; } // and once more after the wash, pale (drawGardenNight)
  hens.forEach((h, i) => {
    const p = HEN_SPOTS[i % 3], t = v.henT[h.name], up = t ? clamp((gnow - t) / 520, 0, 1) : 1;
    const x = up < 1 ? lerp(160, p[0], up) : p[0], y = (up < 1 ? lerp(800, p[1], up) - Math.sin(up * Math.PI) * 50 : p[1]) + dy; // a new hen hops off the wagon deck
    G.drawHen(ctx, x, y, { look: h.name, pose: 'stand', facing: p[2] });
  });
  drawRots('yard');
}
// after the yard and the cans: the dots, tonight's bake tag, the learner's note (bible-v8 §J draw order)
function drawOvenLabels() {
  const st = S.st; if (!st.lv.ofen) return;
  const v = gv(), dy = AY(), B = ovenB(), G = G8(), wt = v.wig.oven, wig = wt && gnow - wt < 300 ? Math.sin((gnow - wt) / 30) * 3 : 0;
  const on = {}; OVEN_SLOTS.forEach(sl => { on[sl] = !!st.oven[sl] && !v.ovenGone[sl] && !(v.ovenT[sl] > gnow); });
  G.drawOvenDots(ctx, B.x + wig, B.y + dy, on);
  const rec = E.ovenRecipe(st);
  if (rec && gardenPhase() && on.milch && on.ei) {
    const [tx, ty] = G.ovenTagXY(B.x, B.y + dy), [px, py] = G.drawBakeTag(ctx, tx, ty, rec);
    txt(money(E.TUNE.fixed[rec]), px, py - 5, fHand(22), PAL.red, { align: 'center', rot: -.02 });
  }
  const n = v.ovenNote; if (n && gnow - n.t < 3200 && gardenPhase()) {
    const a = clamp((3200 - (gnow - n.t)) / 400, 0, 1);
    n.lines.forEach((s2, i) => txtA(s2, B.x + 4 + i * 6, B.y + dy + 66 + i * 30, 28, PAL.red, { align: 'center', rot: -.02, alpha: a, upto: clamp((gnow - n.t) / 400, 0, 1) }));
  }
}
// what fades away (event 'rot', the milk soured in the oven): sprite, alp position, start
function drawRots(layer) {
  const v = gv(), dy = AY();
  for (let i = v.rots.length - 1; i >= 0; i--) {
    const r = v.rots[i]; if (r.layer !== layer) continue; const p = (gnow - r.t) / 900; if (p < 0) continue; if (p >= 1) { v.rots.splice(i, 1); continue; }
    A.drawSprite(ctx, r.sprite, r.x + (r.dx || 0) * p, r.y + dy + 8 * p, { seed: 5, scale: r.s || 1, variant: r.variant || 1, alpha: 1 - p, rot: (r.rot || 0) * p });
  }
}
// after the night wash: the roosting hens (pale), the furnace light and the fire, an ingredient on its way into the mouth (all lit)
function drawGardenNight() {
  const st = S.st, v = S.vis; if (!st || !v || !v.rots || S.cam >= 1 || S.phase === 'title') return;
  const G = G8(), B = ovenB(), dy = AY();
  ctx.save(); ctx.setTransform(DPR * scale, 0, 0, DPR * scale, DPR * offX, DPR * offY);
  if (S.phase === 'night' && S.wash > 0) roostHens(.42 * clamp(S.wash / .7, 0, 1));
  if (v.lit && S.wash > 0) { const k = G.fireFrame(gnow); G.drawOvenLight(ctx, B.x, B.y + dy, k); G.drawOvenFire(ctx, B.x, B.y + dy, k); }
  drawRots('night');
  const h = v.ovenHop; if (h) {
    const p = clamp((gnow - h.t) / 560, 0, 1), d = ovenDot(h.slot), x = lerp(d[0] + 14, B.x, p), y = lerp(d[1] + 6, B.y - 6, p) - Math.sin(p * Math.PI) * 62;
    if (p < 1) { ctx.save(); ctx.globalAlpha *= p > .8 ? (1 - p) / .2 : 1; hopSprite(h.slot, x, y + dy, p * 2); ctx.restore(); }
  }
  ctx.restore();
}
// the hens asleep in a tight cluster by the nest (bible-v8 §D roost spots), Fini on the nest
function roostHens(alpha) {
  const R = lay().alp.roost, dy = AY(), G = G8();
  hensHere().forEach((h, i) => { const p = R[i % 3]; ctx.save(); ctx.globalAlpha *= alpha; G.drawHen(ctx, p[0], p[1] + dy, { look: h.name, pose: 'roost', facing: i === 2 ? -1 : 1 }); ctx.restore(); });
}
function hopSprite(slot, x, y, rot) {
  const G = G8();
  if (slot === 'milch') A.drawSprite(ctx, 'kanne', x, y, { seed: 5, scale: .45 });
  else if (slot === 'ei') G.drawEgg(ctx, x, y, { rot });
  else G.drawApple(ctx, x, y, { seed: 851, rot });
}
// v8 §L: the day on the alp, a small paper slip (alp space), the hut board's pinned slip in miniature
function drawDaySlip() {
  const st = S.st; if (!st || S.phase === 'title' || S.phase === 'end' || S.phase === 'boot') return;
  const r = lay().alp.daySlip, dy = AY(), y = r.y + dy, s = T('tag') + ' ' + Math.min(st.day, E.TUNE.days) + '/' + E.TUNE.days;
  ctx.save(); ctx.globalAlpha = .45; ctx.fillStyle = PAL.shade; lumpy(ctx, rectPts(r.x + 4, y + 4, r.w, r.h), 3791, 1); ctx.fill(); ctx.restore();
  gfill(ctx, rectPts(r.x, y, r.w, r.h), PAL.paper, 3792, { amp: 1, blobs: 3 });
  A.dot(ctx, r.x + r.w / 2, y + 6, 3, mix(PAL.stone, PAL.paper, .1));
  txt(s, r.x + r.w / 2, y + 30, fMono(fitFont(s, fMono, 18, r.w - 20)), PAL.ink, { align: 'center', rot: -.01 });
}
// ---------------------------------------------------------------- hit targets (alp, make | evening, owned): a filled dot = take it out, the oven = load all
function ovenTargets() {
  const st = S.st, out = []; if (!st.lv.ofen || !gardenPhase()) return out;
  const dy = AY(), B = ovenB();
  OVEN_SLOTS.forEach(sl => { if (st.oven[sl]) { const d = ovenDot(sl); out.push({ id: 'ovendot-' + sl, kind: 'ovendot', slot: sl, cx: d[0], cy: d[1] + dy, r: 12 }); } });
  const r = ovenDropRect(); out.push({ id: 'oven', kind: 'oven', x: r.x, y: r.y + dy, w: r.w, h: r.h });
  return out;
}
// ---------------------------------------------------------------- actions
function ovenWiggle(slot) { const v = gv(); v.wig.oven = gnow; au('sfx', 'refuse'); }
function missingLines(miss) {
  const en = LANG() === 'en', out = [];
  if (miss.indexOf('milch') >= 0) out.push(T('oNoMilk'));
  if (miss.indexOf('ei') >= 0) out.push(T('oNoEgg'));
  if (miss.indexOf('apfel') >= 0) { if (S.st.tree > 0) T('oNoApple').forEach(l => out.push(l)); else out.push(T('oNoAppleYet')); }
  return out.slice(0, 3);
}
// one ingredient flies in: from where it was to its dot; the dot fills when it lands
function ovenInFx(e, pre, k) {
  const v = gv(), d = ovenDot(e.slot), to = [d[0], d[1] - 2], dl = k * 140; let from = null, sprite = 'kanne', variant = 1, sc = .8;
  if (e.from === 'can') { const rc = v.rec[e.uid]; from = rc ? [rc.x, rc.y] : canPos(0); delete v.rec[e.uid]; }
  else if (e.from === 'wagon') { const si = Math.max(0, stacksOf(pre).findIndex(s => s.good === 'milch')), p = stackPos(si); from = [p[0], p[1] - AY()]; landOnWagon('milch', 0); }
  else if (e.from === 'nest') { from = nestEggPos(0); sprite = 'egg'; sc = 1; }
  else { from = G8().groundApplePos(0); sprite = 'apple'; variant = 2; sc = 1.2; }
  ahop(e.uid, sprite, from, to, sc, 60, variant, dl);
  v.ovenT[e.slot] = gnow + dl + 520;
  sleep(dl + 480).then(() => au('sfx', 'ovenTock'));
}
function ovenEvents(r, pre) { let k = 0; for (const e of r.events) if (e.type === 'ovenIn') ovenInFx(e, pre, k++); else unrendered(e); }
// tap the oven (§J): every free slot takes what is there; what is missing gets a short red-pencil note
function ovenTap() {
  if (!gardenCan()) return false;
  const v = gv(), pre = S.st, r = apply({ t: 'ovenLoad' });
  if (!r.ok) { ovenWiggle(); if (r.why === 'nothing' && r.missing) v.ovenNote = { lines: missingLines(r.missing), t: gnow }; return false; }
  ovenEvents(r, pre);
  v.ovenNote = r.missing && r.missing.length ? { lines: missingLines(r.missing), t: gnow } : null;
  return true;
}
// a drag onto the oven (§F): a can (make) or one wagon milk
function ovenDrop(from, i) {
  if (!gardenCan()) return false;
  const pre = S.st, r = apply({ t: 'ovenIn', from, i });
  if (!r.ok) { ovenWiggle(); return false; }
  ovenEvents(r, pre); gv().ovenNote = null; return true;
}
function ovenWagonMilk() { const w = S.st.wagon; for (let i = w.length - 1; i >= 0; i--) if (w[i].good === 'milch') return i; return -1; }
// tap a filled dot: that one comes back out (milk to the cans in the morning only; in the evening it stays: a wiggle)
function ovenDotTap(slot) {
  if (!gardenCan()) return false;
  const v = gv(), r = apply({ t: 'ovenOut', slot });
  if (!r.ok) { ovenWiggle(slot); return false; }
  for (const e of r.events) {
    if (e.type !== 'ovenOut') { unrendered(e); continue; }
    const d = ovenDot(e.slot);
    if (e.to === 'cans') { v.spawn[e.uid] = [d[0], d[1] - 10]; delete v.rec[e.uid]; au('sfx', 'can'); }
    else if (e.to === 'nest') { ahop(e.uid, 'egg', d, nestEggPos(Math.max(0, S.st.eggs.length - 1)), 1, 50); v.eggsShown = S.st.eggs.length - 1; sleep(520).then(() => { v.eggsShown = null; }); au('sfx', 'ovenTock'); }
    else { ahop(e.uid, 'apple', d, G8().groundApplePos(S.st.apples.length - 1), 1.2, 50, 2); au('sfx', 'ovenTock'); }
  }
  return true;
}
// ---------------------------------------------------------------- the night (nextDay), in the order econ gives: baked | sour(oven), then rot, then the dawn
async function gardenNight(pre, evs) {
  const v = gv(), baked = evs.find(e => e.type === 'baked'), sour = evs.find(e => e.type === 'sour' && e.where === 'oven');
  if (baked) {
    for (const sl of pre.oven.order.length ? pre.oven.order : OVEN_SLOTS) {
      if (!pre.oven[sl]) continue;
      v.ovenHop = { slot: sl, t: gnow }; v.ovenGone[sl] = 1; au('sfx', 'ovenTock'); await sleep(560);
    }
    v.ovenHop = null; v.lit = { uid: baked.uid, good: baked.good }; au('loop', 'fire', true);
    await sleep(500);
  } else if (sour) {
    const d = ovenDot('milch'); v.ovenGone.milch = 1;
    v.rots.push({ layer: 'night', sprite: 'kanne', x: d[0], y: d[1] - 4, dx: -40, s: .6, t: gnow }); // drawn after the wash: it reads at night au('sfx', 'spoil'); await sleep(500);
  }
}
// the dawn: rot fades (nest, ground, oven), the fire goes out and the bake hops onto the wagon, an egg, an apple on the tree, a new hen
async function gardenDawn(pre, evs) {
  const v = gv(), G = G8(), B = ovenB();
  const idx = { nest: 0, ground: 0 };
  for (const e of evs) if (e.type === 'rot') {
    if (e.where === 'oven') { const d = ovenDot(e.slot || (e.good === 'ei' ? 'ei' : 'apfel')); v.rots.push({ layer: 'yard', sprite: e.good === 'ei' ? 'egg' : 'apple', variant: 2, x: d[0], y: d[1], t: gnow }); }
    else if (e.where === 'nest') { const p = nestEggPos(idx.nest++); v.rots.push({ layer: 'yard', sprite: 'egg', x: p[0], y: p[1], t: gnow }); }
    else { const p = G.groundApplePos(idx.ground++); v.rots.push({ layer: 'back', sprite: 'apple', variant: 2, x: p[0], y: p[1], t: gnow, rot: .6 }); }
  }
  if (evs.some(e => e.type === 'rot')) au('sfx', 'spoil');
  const baked = evs.find(e => e.type === 'baked');
  if (baked) {
    await sleep(300);
    v.lit = null; au('loop', 'fire', false);
    const sp = goodSprite(baked.good), si = stacksOf(S.st).findIndex(s => s.good === baked.good), to = stackPos(si >= 0 ? si : wagonStacks().length);
    whop(sp[0], sp[1], [B.x, B.y - 10 + AY()], to, { s: .85, dur: 520, arc: 70 });
    sleep(500).then(() => { v.wagonHide.delete(baked.uid); landOnWagon(baked.good, 0); au('sfx', 'bakeOut'); });
    await sleep(620);
  }
  v.ovenGone = {};
  const egg = evs.find(e => e.type === 'egg'), grew = evs.find(e => e.type === 'grew'), hens = evs.filter(e => e.type === 'henArrives');
  for (const h of hens) { v.henT[h.name] = gnow; au('sfx', 'cluck'); await sleep(560); }
  if (grew) { v.treeShown = null; await sleep(200); }
  if (egg) { v.eggsShown = null; v.eggT = gnow; au('sfx', 'eggSong'); await sleep(400); }
  v.treeShown = null; v.eggsShown = null;
}
