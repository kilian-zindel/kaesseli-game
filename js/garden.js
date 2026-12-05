/* Kässeli client: js/garden.js
 * Owns: the v8 garden on the alp (bible-v8 §B, §D, §F, §J, §L, §M): the Backofen (owned, built pop, three dots, tonight's bake tag, the learner's red-pencil note),
 *   its night (ingredients hop into the mouth, the furnace) and dawn (the bake hops onto the wagon); the old apple tree with its hanging apples, the ground apples,
 *   the nest and eggs, the hens (static stand-ins until their life lands), rot fades, the day slip on the alp.
 *   v8 half 2: the shake (tree tap: two-frame sway, apples fall and bounce), ground apples by uid, tap/drag apples and eggs into the oven, an apple to a cow, Ätti's garden hints.
 * Exports (shared classic-script scope): drawAlpBuilds drawYard drawOvenLabels drawGardenNight drawDaySlip ovenTargets ovenDropRect ovenTap ovenDotTap ovenDrop gardenNight gardenDawn gardenFresh
 *   gardenTargets treeTap applesTap nestTap appleDropAt eggDropAt feedCow cowMouth gardenHints drawGardenHint groundPosOf
 * Consumes events: ovenIn ovenOut ovenChosen baked sour(where oven) rot egg nestFull grew henArrives shaken fed basket attiAte (bought ofen / huhn via day.js buy)
 */
'use strict';
const G8 = () => A.G8;
const OVEN_SLOTS = ['milch', 'ei', 'apfel'];
const gardenPhase = () => S.phase === 'make' || S.phase === 'evening';
function gardenCan() { return gardenPhase() && !S.busy && !S.sliding && S.view === 'alp' && S.st && S.st.lv.ofen; }
function gardenFresh() { const v = S.vis; v.ovenT = {}; v.ovenGone = {}; v.ovenHop = null; v.lit = null; v.rots = []; v.ovenNote = null; v.treeShown = null; v.eggsShown = null; v.wagonHide = new Set(); v.henT = {}; v.falls = []; v.appleHide = new Set(); v.munch = null; v.shakeT = -1e9; }
function gv() { const v = S.vis; if (!v.rots) gardenFresh(); return v; }
// ---------------------------------------------------------------- positions (alp space)
function ovenB() { return lay().builds.ofen; }
function ovenDot(slot) { const B = ovenB(); return G8().ovenDotPos(B.x, B.y, OVEN_SLOTS.indexOf(slot)); }
function ovenDropRect() { return { x: 450, y: 520, w: 140, h: 130 }; } // bible-v8 §D: drags of a can / the wagon milk; a tap loads (§J)
const BASKET_SC = 1.25, EGG_MAX = () => E.TUNE.eggMax || 4;
function basketXY() { const N = lay().alp.nest; return [N.x, N.y + 5]; } // v8.1 §N: the basket stands in the straw (bottom centre, alp space)
function nestEggPos(i) { const [x, y] = basketXY(); return G8().basketEggPos(x, y, i, BASKET_SC); }
function shownTree() { const v = gv(); return (v.treeShown != null ? v.treeShown : S.st.tree) + v.falls.filter(f => gnow < f.t).length; } // + apples still waiting to fall
// a ground apple's spot and tilt, by its uid (stable while older ones leave): the seeded zone x 806..900, y 660..680
function appleNo(uid) { const n = parseInt(String(uid).replace(/\D/g, ''), 10); return isFinite(n) ? n : A.strSeed(String(uid)) % 97; }
function groundPosOf(uid) { return G8().groundApplePos(appleNo(uid) % 61); }
function treeSway() { const k = gnow - gv().shakeT; return k < 0 || k >= 180 ? 0 : k < 90 ? 1 : -1; } // the shake: two frames, a lean each way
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
  const T0 = Al.tree, sw = treeSway();
  G.drawTree(ctx, T0.x, T0.y + dy, { sway: sw });
  const gp = v.growT != null ? clamp((gnow - v.growT) / 250, 0, 1) : 1; // a new apple at dawn pops in (scale 0 to 1, 250 ms, with a little overshoot)
  G.drawTreeApples(ctx, T0.x, T0.y + dy, shownTree(), undefined, sw, gp < 1 ? { i: v.growI, k: easeBack(gp) } : null);
  drawGroundApples();
  drawFalls();
  drawRots('back');
}
// the apples on the grass, each at its own spot (hidden while in flight, dragged, or falling); a refused action wiggles the pile
function drawGroundApples() {
  const st = S.st, v = gv(), dy = AY(), G = G8(), wt = v.wig.apples, wig = wt && gnow - wt < 300 ? Math.sin((gnow - wt) / 30) * 3 : 0;
  const dragged = drag && drag.moved && drag.kind === 'apple' ? drag.auid : null;
  st.apples.slice(0, 10).forEach(a => {
    if (v.appleHide.has(a.uid) || a.uid === dragged) return;
    const p = groundPosOf(a.uid), n = appleNo(a.uid), r = (20 + hsh(n, 3, 840) * 60) * Math.PI / 180 * (hsh(n, 4, 840) < .5 ? -1 : 1);
    G.drawApple(ctx, p[0] + wig, p[1] + dy, { ground: true, seed: 850 + n % 7, rot: r });
  });
}
// the shake: each apple drops from its spot under the crown (gravity), lands with a thud and one small bounce, staggered 90 ms
function drawFalls() {
  const v = gv(), dy = AY(), G = G8();
  for (let i = v.falls.length - 1; i >= 0; i--) {
    const f = v.falls[i], p = (gnow - f.t) / 420; if (p < 0) continue;
    let x = f.x1, y = f.y1, rot = f.rot;
    if (p < 1) { x = lerp(f.x0, f.x1, p); y = f.y0 + (f.y1 - f.y0) * p * p; rot = f.rot * p; }
    else {
      if (!f.landed) { f.landed = true; au('sfx', 'appleThud'); }
      const q = (gnow - f.t - 420) / 240; if (q >= 1) { v.falls.splice(i, 1); v.appleHide.delete(f.uid); continue; }
      y = f.y1 - Math.sin(q * Math.PI) * 7;
    }
    G.drawApple(ctx, x, y + dy, { ground: p >= 1, seed: 850 + appleNo(f.uid) % 7, rot });
  }
}
// the yard (after the cans): the nest with its eggs, the hens; at night they roost by the nest
function drawYard() {
  const st = S.st, v = gv(), dy = AY(), N = lay().alp.nest, G = G8(), hens = hensHere(); if (!G) return;
  if (st.hens.length || st.eggs.length) {
    const wt = v.wig.nest, wig = wt && gnow - wt < 300 ? Math.sin((gnow - wt) / 30) * 3 : 0;
    const carried = drag && drag.moved && (drag.kind === 'egg' || drag.kind === 'basket');
    const n = Math.min(EGG_MAX(), Math.max(0, shownEggs() - (carried && drag.kind === 'egg' ? 1 : 0))), pe = v.eggT ? clamp((gnow - v.eggT) / 400, 0, 1) : 1;
    G.drawNest(ctx, N.x + wig, N.y + dy, 0);
    // v8.1 §N: the basket in the nest fills to 4; carried off (drag / its hop to the wagon) a fresh empty one pops in
    const [bx, by] = basketXY(), bp = v.basketT ? clamp((gnow - v.basketT) / 350, 0, 1) : 1;
    if (!(carried && drag.kind === 'basket')) {
      const k = bp < 1 ? easeBack(bp) : 1;
      if (k > .02) G.drawBasket(ctx, bx + wig, by + dy, pe < 1 ? Math.max(0, n - 1) : n, { scale: BASKET_SC * k });
    } else G.drawBasket(ctx, bx, by + dy, 0, { scale: BASKET_SC, alpha: .5 });
    if (pe < 1 && n > 0) { const [x, y] = nestEggPos(n - 1); G.drawEgg(ctx, x + wig, y + dy - Math.sin(pe * Math.PI) * 10, { seed: 871 + n - 1, scale: easeBack(pe) }); }
    // a full basket: one quiet pencil word under it, no nag (the hens lay no more till it is sold or used)
    if (n >= EGG_MAX() && !carried && gardenPhase() && pe >= 1) txt(T('nestFull'), bx, by + dy + 24, fHand(20), PAL.ink, { align: 'center', alpha: .62, rot: -.02 });
  }
  drawHens(); // hens.js: their life; at night they roost by the nest (and once more after the wash, pale: drawGardenNight)
  drawRots('yard');
  drawMunch();
  drawAttiEat();
}
// a cow eats an apple (event 'fed'): it shrinks at her mouth in three bites
function drawMunch() {
  const m = gv().munch; if (!m) return; const p = (gnow - m.t) / 900; if (p >= 1) { gv().munch = null; return; }
  const c = cows.find(k => k.name === m.cow); if (!c) return; const [x, y] = cowMouth(c), k = 1 - Math.floor(p * 3) / 3;
  G8().drawApple(ctx, x, y + AY() + 4, { seed: 851, scale: 1.3 * k, rot: .4 });
}
// her muzzle (alp space): the cow sprite's head (box 160 x 110, anchor .5 .95), head up while she chews
function cowMouth(c) { const h = 0, f = c.flip ? -1 : 1; return [c.x + (148 + 6 * h - 80) * c.s * f, c.y + (50 + 36 * h - 104.5) * c.s]; }
// after the yard and the cans: the dots, tonight's bake tag, the learner's note (bible-v8 §J draw order)
function drawOvenLabels() {
  const st = S.st; if (!st.lv.ofen) return;
  const v = gv(), dy = AY(), B = ovenB(), G = G8(), wt = v.wig.oven, wig = wt && gnow - wt < 300 ? Math.sin((gnow - wt) / 30) * 3 : 0;
  const on = {}; OVEN_SLOTS.forEach(sl => { on[sl] = !!st.oven[sl] && !v.ovenGone[sl] && !(v.ovenT[sl] > gnow); });
  G.drawOvenDots(ctx, B.x + wig, B.y + dy, on);
  // v8.1 §N: like the Kessi: once milk + egg are in, a picture tag per bake (E.ovenOptions); the tapped one is tonight's bake (red pencil ring), the other dims
  if (gardenPhase() && on.milch && on.ei) {
    const chosen = E.ovenRecipe(st), app = clamp((gnow - (v.tagT || -1e9)) / 300, 0, 1);
    for (const t of bakeTags()) {
      const pk = v.bakePress && v.bakePress.good === t.good ? clamp((gnow - v.bakePress.t) / 260, 0, 1) : 1, press = pk < 1 ? Math.sin(pk * Math.PI) * 5 : 0;
      const y = t.hy + dy + (1 - easeBack(app)) * 12 + press, a = (chosen && chosen !== t.good ? .45 : 1) * app;
      ctx.save(); ctx.globalAlpha *= a;
      const [px, py] = G.drawBakeTag(ctx, t.hx, y, t.good);
      txt(money(E.TUNE.fixed[t.good]), px, py - 5, fHand(22), PAL.red, { align: 'center', rot: -.02 });
      ctx.restore();
      if (chosen === t.good) { // the chosen one: a hand-drawn red ring round the card, drawn in once
        const rp = clamp((gnow - (v.chosenT || -1e9)) / 320, 0, 1), cx = t.x + t.w / 2, cy = t.y + dy + t.h / 2 + 2 + press;
        pline(ell(cx, cy, t.w / 2 + 7, t.h / 2 + 7, 26).concat([[cx + t.w / 2 + 9, cy - 4]]), PAL.red, 2.4, 6650 + (t.good === 'waehe' ? 1 : 0), rp, .9);
      }
    }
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
  if (S.phase === 'night' && S.wash > 0) drawRoostPale(.42 * clamp(S.wash / .7, 0, 1));
  if (v.lit && S.wash > 0) { const k = G.fireFrame(gnow); G.drawOvenLight(ctx, B.x, B.y + dy, k); G.drawOvenFire(ctx, B.x, B.y + dy, k); }
  drawRots('night');
  const h = v.ovenHop; if (h) for (const sl of h.slots) { // v8.2: every used ingredient in one quick beat, side by side
    const p = clamp((gnow - h.t) / OVEN_HOP_MS, 0, 1), d = ovenDot(sl), x = lerp(d[0] + 14, B.x, p), y = lerp(d[1] + 6, B.y - 6, p) - Math.sin(p * Math.PI) * 40;
    if (p < 1) { ctx.save(); ctx.globalAlpha *= p > .8 ? (1 - p) / .2 : 1; hopSprite(sl, x, y + dy, p * 2); ctx.restore(); }
  }
  ctx.restore();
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
// v8.1 §N: the bake tags, from E.ovenOptions (alp space): one centred where the v8 tag hung, two side by side; hit = the Kessi tag's card (A.KESSITAG.hit) at the tag scale
function bakeTags() {
  const st = S.st, opts = E.ovenOptions(st), G = G8(), B = ovenB(), sc = G.OVEN.tag.sc, [cx, cy] = G.ovenTagXY(B.x, B.y), gap = 88;
  const H = (A.KESSITAG && A.KESSITAG.hit) || { x: -50, y: 4, w: 100, h: 96 };
  return opts.map((good, i) => { const hx = cx + (i - (opts.length - 1) / 2) * gap; return { good, hx, hy: cy, x: hx + H.x * sc, y: cy + (H.y + 6) * sc, w: H.w * sc, h: (H.h - 6) * sc }; });
}
// v8.1: the tags' targets, first on the alp (like the Kessi tags): they hang over the Kessi's drop box and the oven's
function bakeTargets() {
  const st = S.st; if (!st.lv.ofen || !gardenPhase() || !st.oven.milch || !st.oven.ei) return [];
  const dy = AY(); return bakeTags().map(t => ({ id: 'bake-' + t.good, kind: 'bake', good: t.good, x: t.x, y: t.y + dy, w: t.w, h: t.h }));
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
function ovenInFx(e, pre, k, at) {
  const v = gv(), d = ovenDot(e.slot), to = [d[0], d[1] - 2], dl = k * 140; let from = null, sprite = 'kanne', variant = 1, sc = .8;
  if (e.from === 'can') { const rc = v.rec[e.uid]; from = rc ? [rc.x, rc.y] : canPos(0); delete v.rec[e.uid]; }
  else if (e.from === 'wagon') { const si = Math.max(0, stacksOf(pre).findIndex(s => s.good === 'milch')), p = stackPos(si); from = [p[0], p[1] - AY()]; landOnWagon('milch', 0); }
  else if (e.from === 'nest') { from = at || nestEggPos(0); sprite = 'egg'; sc = 1; }
  else { // a ground apple; if it is still falling from the shake, it goes from where it is now
    const f = v.falls.findIndex(z => z.uid === e.uid); from = at || groundPosOf(e.uid);
    if (f >= 0) { const z = v.falls[f], p = clamp((gnow - z.t) / 420, 0, 1); if (!at) from = [lerp(z.x0, z.x1, p), z.y0 + (z.y1 - z.y0) * p * p]; v.falls.splice(f, 1); }
    v.appleHide.delete(e.uid); sprite = 'apple'; variant = 2; sc = 1.2; }
  ahop(e.uid, sprite, from, to, sc, 60, variant, dl);
  v.ovenT[e.slot] = gnow + dl + 520;
  sleep(dl + 480).then(() => au('sfx', 'ovenTock'));
}
function ovenEvents(r, pre, at) {
  let k = 0; for (const e of r.events) if (e.type === 'ovenIn') ovenInFx(e, pre, k++, at); else unrendered(e);
  const was = E.ovenOptions(pre).length, now0 = E.ovenOptions(S.st).length; if (now0 && now0 !== was) gv().tagT = gnow + k * 140 + 480; // the tags hang in once the ingredient lands
}
// v8.1 §N: tap a bake tag = tonight's bake (econ ovenBake), the Kessi tag's press; tapping the chosen one again only presses it
function ovenBakeTap(good) {
  if (!gardenCan()) return false;
  const v = gv(), r = apply({ t: 'ovenBake', good });
  v.bakePress = { good, t: gnow };
  if (!r.ok) { if (r.why !== 'chosen') ovenWiggle(); else au('sfx', 'pick'); return r.why === 'chosen'; }
  for (const e of r.events) { if (e.type === 'ovenChosen') { v.chosenT = gnow; au('sfx', 'press'); if (HINTS.cur && HINTS.cur.k === 'h_bake') HINTS.cur = null; } else unrendered(e); }
  return true;
}
// tap the oven (§J): every free slot takes what is there; what is missing gets a short red-pencil note
function ovenTap() {
  if (!gardenCan()) return false;
  if (HINTS.cur && (HINTS.cur.k === 'h_oven' || HINTS.cur.k === 'h_tart')) HINTS.cur = null; // he showed it; she did it
  const v = gv(), pre = S.st;
  // v8.1: no egg in the oven and none in the nest: the tap does not pour a can in to sour overnight; it loads only the apple (if any) and says what is missing
  if (!pre.oven.ei && !pre.eggs.length && !pre.oven.milch) {
    const miss = ['ei'].concat(pre.oven.apfel || pre.apples.length ? [] : ['apfel']);
    if (!pre.oven.apfel && pre.apples.length) { const ra = apply({ t: 'ovenIn', from: 'ground' }); if (ra.ok) { ovenEvents(ra, pre); v.ovenNote = { lines: missingLines(miss), t: gnow }; return true; } }
    ovenWiggle(); v.ovenNote = { lines: missingLines(miss), t: gnow }; return false;
  }
  const r = apply({ t: 'ovenLoad' });
  if (!r.ok) { ovenWiggle(); if (r.why === 'nothing' && r.missing) v.ovenNote = { lines: missingLines(r.missing), t: gnow }; return false; }
  ovenEvents(r, pre);
  v.ovenNote = r.missing && r.missing.length ? { lines: missingLines(r.missing), t: gnow } : null;
  return true;
}
// a drag onto the oven (§F): a can (make) or one wagon milk
function ovenDrop(from, i, at) {
  if (!gardenCan()) return false;
  const pre = S.st, r = apply({ t: 'ovenIn', from, i });
  if (!r.ok) { ovenWiggle(); return false; }
  ovenEvents(r, pre, at); gv().ovenNote = null; return true;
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
    else { appleHop(e.uid, d); au('sfx', 'ovenTock'); }
  }
  return true;
}
// ---------------------------------------------------------------- the night (nextDay), in the order econ gives: baked | sour(oven), then rot, then the dawn
const OVEN_HOP_MS = 300;
async function gardenNight(pre, evs) {
  const v = gv(), baked = evs.find(e => e.type === 'baked'), sour = evs.find(e => e.type === 'sour' && e.where === 'oven');
  if (baked) {
    // v8.2 (human call: the night was too slow): the used ingredients hop into the mouth together in one 300 ms beat, then the fire is lit
    // (was one hop of 560 ms each, then 500 ms: 1.62 s for milk + egg, 2.18 s with the apple; now 0.3 + 0.25 = 0.55 s)
    const slots = (pre.oven.order.length ? pre.oven.order : OVEN_SLOTS).filter(sl => pre.oven[sl] && baked.used[sl]); // v8.1: a Zopf leaves the apple in its slot
    if (slots.length) { v.ovenHop = { slots, t: gnow }; slots.forEach(sl => { v.ovenGone[sl] = 1; }); au('sfx', 'ovenTock'); await sleep(OVEN_HOP_MS); }
    v.ovenHop = null; v.lit = { uid: baked.uid, good: baked.good }; au('loop', 'fire', true);
    await sleep(250);
  } else if (sour) {
    const d = ovenDot('milch'); v.ovenGone.milch = 1;
    v.rots.push({ layer: 'night', sprite: 'kanne', x: d[0], y: d[1] - 4, dx: -40, s: .6, t: gnow }); // drawn after the wash: it reads at night
    au('sfx', 'spoil'); await sleep(500);
  }
}
// the dawn: rot fades (nest, ground, oven), the fire goes out and the bake hops onto the wagon, an egg, an apple on the tree, a new hen
async function gardenDawn(pre, evs) {
  const v = gv(), G = G8(), B = ovenB();
  const idx = { nest: 0, ground: 0 };
  for (const e of evs) if (e.type === 'rot') {
    if (e.where === 'oven') { const d = ovenDot(e.slot || (e.good === 'ei' ? 'ei' : 'apfel')); v.rots.push({ layer: 'yard', sprite: e.good === 'ei' ? 'egg' : 'apple', variant: 2, x: d[0], y: d[1], t: gnow }); }
    else if (e.where === 'nest') { const p = nestEggPos(idx.nest++); v.rots.push({ layer: 'yard', sprite: 'egg', x: p[0], y: p[1], t: gnow }); }
    else { const p = groundPosOf(e.uid); v.rots.push({ layer: 'back', sprite: 'apple', variant: 2, x: p[0], y: p[1], t: gnow, rot: .6 }); }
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
  henWake(); // the hens get up from the roost (Fini off the nest) before the egg shows
  for (const h of hens) { henArrive(h.name); au('sfx', 'cluck'); await sleep(560); }
  if (grew) { v.treeShown = null; v.growI = grew.tree - 1; v.growT = gnow; await sleep(260); }
  if (egg) { await sleep(hens.length ? 0 : 450); v.eggsShown = null; v.eggT = gnow; au('sfx', 'eggSong'); await sleep(400); }
  if (evs.some(e => e.type === 'nestFull')) { v.wig.nest = gnow; await sleep(300); } // v8.1: a full basket: the hen found no room; the basket gives a small shake
  v.treeShown = null; v.eggsShown = null;
}
// ---------------------------------------------------------------- the tree, the apples on the grass, the nest (bible-v8 §F): taps, drags, a cow's apple
const gardenOn = () => gardenPhase() && !S.busy && !S.sliding && S.view === 'alp' && S.st;
function treeRect() { const T0 = lay().alp.tree, r = G8().treeCrownRect(T0.x, T0.y); return { x: r.x, y: r.y, w: r.w, h: T0.y + 4 - r.y }; } // crown + trunk box, alp space (the hit is treeHitAt)
// v8.1 §N: only the painted tree answers: the crown's lumpy outline, the trunk and limbs (6 px slack), a hanging apple (r 10); (x, y) alp space
function treeHitAt(x, y) {
  const T0 = lay().alp.tree, G = G8(), px = x - T0.x, py = y - T0.y; if (G.treeHit(px, py, undefined, 6)) return true;
  for (let i = 0; i < Math.min(5, shownTree()); i++) { const p = G.treeApplePos(i); if (Math.hypot(px - p[0], py - (p[1] - 6)) <= 10) return true; }
  return false;
}
function applesRect() { return { x: 798, y: 644, w: 110, h: 44 }; }
function nestRect() { const N = lay().alp.nest; return { x: N.x - 28, y: N.y - 30, w: 56, h: 46 }; } // v8.1: the basket stands taller than the old nest
// alp, make | evening: apples (only when some lie there), the nest (once there are hens or eggs), the tree, then the hens (last, before Frank and Ätti)
function gardenTargets() {
  const st = S.st, out = [], dy = AY(), mv = (id, kind, r) => ({ id, kind, x: r.x, y: r.y + dy, w: r.w, h: r.h });
  if (st.apples.length) out.push(mv('apples', 'apples', applesRect()));
  if (st.hens.length || st.eggs.length) out.push(mv('nest', 'nest', nestRect()));
  { const t = mv('tree', 'tree', treeRect()); t.hit = (x, y) => treeHitAt(x, y - dy); out.push(t); }
  henTargets().forEach(t => out.push(t));
  return out;
}
// tap the tree: every hanging apple falls (econ shake); none left = the crown just sways (refused, no text)
function treeTap() {
  if (!gardenOn()) return false;
  const v = gv(), pre = S.st, n = pre.tree, r = apply({ t: 'shake' });
  v.shakeT = gnow;
  if (!r.ok) { au('sfx', 'refuse'); return false; }
  au('sfx', 'shake'); if (HINTS.cur && HINTS.cur.k === 'h_tree') HINTS.cur = null;
  const T0 = lay().alp.tree, G = G8();
  for (const e of r.events) {
    if (e.type !== 'shaken') { unrendered(e); continue; }
    e.uids.forEach((u, k) => {
      const tp = G.treeApplePos(Math.max(0, n - 1 - k)), to = groundPosOf(u);
      v.falls.push({ uid: u, x0: T0.x + tp[0], y0: T0.y + tp[1], x1: to[0], y1: to[1], t: gnow + 180 + k * 90, rot: (hsh(appleNo(u), 3, 840) - .5) * 2.4 });
      v.appleHide.add(u);
    });
  }
  return true;
}
// an apple goes back onto the grass (out of the oven, a refused drag): hidden on the pile till it lands
function appleHop(uid, from) { const v = gv(); v.appleHide.add(uid); ahop(uid, 'apple', from, groundPosOf(uid), 1.2, 40, 2); sleep(520).then(() => v.appleHide.delete(uid)); }
// tap the apples: the oldest into the oven; no oven (or its slot full) = the pile wiggles
function applesTap() {
  if (!gardenOn()) return false;
  if (!S.st.lv.ofen || !ovenDrop('ground', 0)) { gv().wig.apples = gnow; return false; }
  return true;
}
function nestFull() { return S.st.eggs.length >= EGG_MAX(); }
// v8.1 §N: a full basket goes onto the wagon as one good 'eier' (econ basket); a fresh empty basket pops into the nest
function basketTap(at) {
  if (!gardenOn()) return false;
  const v = gv(), r = apply({ t: 'basket' });
  if (!r.ok) { v.wig.nest = gnow; au('sfx', 'refuse'); return false; }
  for (const e of r.events) {
    if (e.type !== 'basket') { unrendered(e); continue; }
    const [bx, by] = at || basketXY(), si = stacksOf(S.st).findIndex(s => s.good === 'eier'), to = stackPos(si >= 0 ? si : wagonStacks().length);
    v.wagonHide.add(e.uid); v.basketT = gnow + 420;
    whop('eier', 1, [bx, by + AY()], to, { s: .8, dur: 520, arc: 80 });
    au('sfx', 'pick');
    sleep(500).then(() => { v.wagonHide.delete(e.uid); landOnWagon('eier', 0); });
  }
  return true;
}
function nestTap() {
  if (!gardenOn()) return false;
  if (nestFull()) return basketTap();
  if (!S.st.lv.ofen || !ovenDrop('nest', 0)) { gv().wig.nest = gnow; return false; }
  return true;
}
// a dragged apple let go at (x, y) screen: on the oven = in; on a cow = she eats it (secret); else it rolls back
function appleDropAt(uid, x, y) {
  const dy = AY(), at = [x, y - dy];
  if (S.st.lv.ofen && inRect(x, y, (r => ({ x: r.x, y: r.y + dy, w: r.w, h: r.h }))(ovenDropRect()))) { if (ovenDrop('ground', 0, at)) return true; appleHop(uid, at); return false; }
  const at0 = attiTarget(); if (at0 && x >= at0.x - 10 && x <= at0.x + at0.w + 10 && y >= at0.y && y <= at0.y + at0.h) return feedAtti(at, uid); // v8.1 §N
  const c = cows.find(k => !S.hideCows.has(k.name) && Math.hypot(x - k.x, y - (k.y + dy - 50 * k.s)) <= Math.max(44, 64 * k.s));
  if (c) return feedCow(c.i, at, uid);
  appleHop(uid, at); au('sfx', 'drop'); return false;
}
function eggDropAt(x, y) {
  const dy = AY(), at = [x, y - dy];
  if (S.st.lv.ofen && inRect(x, y, (r => ({ x: r.x, y: r.y + dy, w: r.w, h: r.h }))(ovenDropRect())) && ovenDrop('nest', 0, at)) return true;
  const v = gv(), n = S.st.eggs.length; ahop('egg-back', 'egg', at, nestEggPos(Math.max(0, n - 1)), 1, 40); v.eggsShown = Math.max(0, n - 1); sleep(520).then(() => { v.eggsShown = null; }); au('sfx', 'drop');
  return false;
}
// econ feed: the oldest ground apple to cow i, once a day; she lifts her head, the apple flies to her and she chews it (her bell rings from au munch)
function feedCow(i, at, uid) {
  const c = cows[i]; if (!gardenOn() || !c) return false;
  const r = apply({ t: 'feed', cow: i });
  if (!r.ok) { gv().wig.apples = gnow; c.earT = gnow; c.tailT = gnow + 100; au('sfx', 'refuse'); if (uid) appleHop(uid, at || groundPosOf(uid)); return false; }
  for (const e of r.events) {
    if (e.type !== 'fed') { unrendered(e); continue; }
    c.look = gnow; ahop(e.uid, 'apple', at || groundPosOf(e.uid), cowMouth(c), 1.3, 40, 2);
    sleep(500).then(() => { gv().munch = { cow: c.name, t: gnow }; c.look = gnow; c.earT = gnow; c.tailT = gnow + 300; au('sfx', 'munch', i); });
  }
  return true;
}
// v8.1 §N: an apple for Ätti (econ feedAtti): it flies to his hand, he eats it in three bites (munch, no bell), says one dry line, and leaves a tip:
// v8.2: the tip always goes straight into the cash: the coin flies from his hand to the money display, which counts it in during the flight
function attiHand() { const a = ATTI_S.alp, s = ATTI_SCALE.alp; return a ? [a.x + 26 * (a.face || 1) * s, a.y - 104 * s] : [940, 590]; } // in front of his chin
function feedAtti(at, uid) {
  if (!gardenOn() || !ATTI_S.alp) { if (uid) appleHop(uid, at || groundPosOf(uid)); return false; }
  const v = gv(), r = apply({ t: 'feedAtti' });
  if (!r.ok) { v.wig.apples = gnow; au('sfx', 'refuse'); if (uid) appleHop(uid, at || groundPosOf(uid)); return false; }
  const a = ATTI_S.alp; a.path = []; a.spot = ''; a.wait = Math.max(a.wait, 6000);
  for (const e of r.events) {
    if (e.type !== 'attiAte') { unrendered(e); continue; }
    ahop(e.uid, 'apple', at || groundPosOf(e.uid), attiHand(), 1.3, 40, 2);
    if (e.to === 'cash') cashIn(e.tip, 1450, 900); // counts up while the coin flies (it leaves his hand after the bites)
    sleep(500).then(() => {
      v.attiEat = { t: gnow, e }; au('sfx', 'munch');
      return sleep(950);
    }).then(() => {
      const ls = T('attiAte'); attiSay(ls[(e.n - 1) % ls.length]);
      v.attiCoin = { t: gnow, to: e.to, tip: e.tip, from: attiHand() }; au('coin', 0, 'exact');
    });
  }
  return true;
}
// his bites (the apple shrinks at his mouth), then the coin: alp space for the box (drops off toward the hut), screen space into the tin
function drawAttiEat() {
  const v = gv(), dy = AY(), m = v.attiEat;
  if (m) { const p = (gnow - m.t) / 900; if (p >= 1) v.attiEat = null; else { const [x, y] = attiHand(), k = 1 - Math.floor(p * 3) / 3; G8().drawApple(ctx, x, y + dy - 8 * (p > .1 ? 1 : p * 10), { seed: 851, scale: 1.3 * k, rot: .4 }); } }
  const c = v.attiCoin; if (!c) return; const p = (gnow - c.t) / 900; if (p >= 1.6) { v.attiCoin = null; return; }
  const [fx, fy] = c.from, q = clamp(p, 0, 1), tin = lay().tin;
  let x, y;
  if (c.to === 'cash') { x = lerp(fx, tin.x + tin.w / 2, easeInOut(q)); y = lerp(fy + dy, tin.y + 12, easeInOut(q)) - Math.sin(q * Math.PI) * 120; }
  else { x = lerp(fx, fx - 60, q); y = fy + dy - Math.sin(q * Math.PI) * 60 + q * q * 120; }
  if (q < 1) { ctx.save(); ctx.globalAlpha *= c.to === 'cash' ? 1 : 1 - q * q; ctx.fillStyle = PAL.nickel; lumpy(ctx, ell(x, y, 9, 4.5, 12), 1230, .5); ctx.fill(); ctx.fillStyle = mix(PAL.nickel, PAL.ink, .2); lumpy(ctx, ell(x, y + 2.5, 9, 2.5, 10), 1231, .4); ctx.fill(); ctx.restore(); }
  const la = clamp((1.6 - p) / .4, 0, 1), s = '+' + money(c.tip) + (c.to === 'cash' ? '' : ' ' + T('attiBox'));
  const ay = ATTI_S.alp ? ATTI_S.alp.y : fy + 80, ax = ATTI_S.alp ? ATTI_S.alp.x : fx; // on the grass at his feet (his line note is over his head)
  txt(s, ax, ay + dy + 30 - Math.min(1, p) * 8, fHand(26), PAL.red, { align: 'center', alpha: la, rot: -.02 });
}
// ---------------------------------------------------------------- Ätti's garden hints (bible-v8 §H, brief f): one short line, once a summer, at the moment it first matters,
// on a paper note beside the thing it is about (oven, hen yard, nest, tree), alp space, 4.5 s of real time; doing the thing (tapping the oven) clears it
const HINTS = { seed: null, shown: {}, t: -1e9, cur: null };
// where each note sits (alp space): [x, y, align] with align 'c' = centred on x, 'l' = left edge at x
const HINT_AT = { h_oven: [520, 708, 'c'], h_bake: [520, 708, 'c'], h_tart: [520, 708, 'c'], h_hens: [350, 536, 'c'], h_egg: [24, 742, 'l'], h_tree: [1064, 366, 'l'] };
function gardenHints() {
  const st = S.st; if (!st || S.tut || S.busy || S.sliding || S.view !== 'alp' || (S.profile.summers || 0) > 1) return;
  if (HINTS.seed !== S.seed) { HINTS.seed = S.seed; HINTS.shown = {}; HINTS.t = -1e9; HINTS.cur = null; }
  if (HINTS.cur && now - HINTS.cur.t < 4500) return;
  if (gnow - HINTS.t < 5000) return;
  const say = k => { HINTS.shown[k] = 1; HINTS.t = gnow; HINTS.cur = { k, t: now }; au('sfx', 'note'); };
  if (S.phase === 'evening' && st.lv.ofen && !st.hens.length && !HINTS.shown.h_hens) return say('h_hens');
  if (S.phase === 'evening' && st.lv.ofen && !HINTS.shown.h_bake && E.ovenOptions(st).length && !st.oven.bake) return say('h_bake');
  if (S.phase !== 'make') return;
  if (st.lv.ofen && !HINTS.shown.h_oven && (st.cans.length || st.eggs.length)) return say('h_oven');
  if (st.lv.ofen && !HINTS.shown.h_bake && E.ovenOptions(st).length && !st.oven.bake) return say('h_bake'); // v8.1: loading alone does not bake
  if (st.eggs.length && !HINTS.shown.h_egg && st.hens.length) return say('h_egg');
  if (st.lv.ofen && st.tree >= 3 && !st.apples.length && !HINTS.shown.h_tree) return say('h_tree');
  if (st.lv.ofen && st.apples.length && !HINTS.shown.h_tart) return say('h_tart');
}
function hintRect(k) {
  const ln = T(k), w = Math.min(520, measure(ln.replace('Ä', 'A'), fHand(30)) + 36), P = HINT_AT[k];
  const x = clamp(P[2] === 'c' ? P[0] - w / 2 : P[0], 10, LW - w - 10); return { x, y: P[1], w, h: 52, ln };
}
// drawn after the yard and the oven labels (the existing note style: paper card, ink hand)
function drawGardenHint() {
  const h = HINTS.cur; if (!h || !S.st || S.phase === 'title' || S.phase === 'end') return;
  const el = now - h.t; if (el >= 4500) { HINTS.cur = null; return; }
  if (h.k !== 'h_hens' && h.k !== 'h_bake' && S.phase !== 'make') return;
  const r = hintRect(h.k), y = r.y + AY(), fade = clamp((4500 - el) / 400, 0, 1);
  ctx.save(); ctx.globalAlpha *= fade;
  noteCard(r.x, y, r.w, r.h, 6350 + h.k.length, -.01, PAL.paper);
  txtA(r.ln, r.x + r.w / 2, y + 36, fitFont(r.ln.replace('Ä', 'A'), fHand, 30, r.w - 24), PAL.ink, { align: 'center', upto: clamp(el / 500, 0, 1) });
  ctx.restore(); ctx.restore();
}
