/* Kässeli client: js/scene.js
 * Owns: models of what is visible (shelf, alp cellar, cans, ready Mutschli), the herd, alp drawing (fence, cellar rack, two Kessi, gauges, choices, cans, ready row, down arrow).
 * Exports (shared classic-script scope): wheelVar wheelSprite modelShelf modelRack shelfModel rackModel ageMarks spotPos canPos canStep readyPos readyStep alpRackPos cowSlot fenceEnd
 *   syncCows updateCows drawCows tapCow drawFence drawAlpRack drawKettles drawGauges drawChoice drawReady drawCans drawRec drawAlpHops ahop kettleIn drawDownArrow
 * Consumes events: none (reads S.st and S.vis)
 */
'use strict';
// ---------------------------------------------------------------- models (what the player sees, from the engine state)
const wheelVar = w => w && w.berg ? 4 : (t => t === 'jung' ? 1 : t === 'halbhart' ? 2 : 3)(E.tierOf(w ? w.age : 0));
const wheelSprite = w => w && w.berg ? 'berg' : 'laib';
const ITEM_SPRITE = { milch: 'kanne', mutschli: 'mutschli' };
function modelItem(st, it) {
  if (it.good === 'wheel') { const w = st.cellar.find(c => c.uid === it.uid); return { uid: it.uid, sprite: wheelSprite(w), variant: wheelVar(w), age: w ? w.age : 0, berg: !!(w && w.berg), good: w ? E.wheelGood(w) : 'jung', wheel: true }; }
  return { uid: it.uid, sprite: ITEM_SPRITE[it.good], good: it.good, old: it.good === 'mutschli' && it.made < st.day };
}
function modelShelf(st) { return st.shelf.map(it => modelItem(st, it)); }
function modelRack(st) { return st.cellar.filter(w => w.at === 'cellar' && !w.pending && !S.hideCans.has(w.uid)).map(w => ({ uid: w.uid, slot: w.slot, variant: wheelVar(w), sprite: wheelSprite(w), age: w.age, berg: !!w.berg, good: E.wheelGood(w) })); }
const shelfModel = () => S.vis.frozen ? S.vis.frozen.shelf : modelShelf(S.st);
const rackModel = () => modelRack(S.st);
// a wheel's age as Gion's pencil ticks on the rind, one per day (up to 5, Bergkäse up to 6); 'alt' / 'Berg' / 'reift' on the top face
function ageMarks(x, y, age, s, berg) {
  const n = Math.min(berg ? 6 : 5, age | 0);
  for (let k = 0; k < n; k++) { const tx = x + (k - (n - 1) / 2) * 6 * s; pline([[tx - .5, y - 12 * s], [tx + .5, y - 4 * s]], PAL.red, 1.7, 3280 + k); }
  if (berg) txt(age >= E.TUNE.bergAge ? T('b_berg') : T('reift'), x, y - 19 * s, fHand(18 * s), PAL.paper, { align: 'center' });
  else if (E.tierOf(age) === 'alt') txt(T('alt'), x, y - 19 * s, fHand(18 * s), PAL.paper, { align: 'center' });
}
function spotPos(i) { const s = lay().shelf[i]; return [s.x + s.w / 2, s.y + s.h - 4]; }
// the can row under the barn: two rows, squeezed when the herd is big
function canStep() { const C = lay().alp.cans, n = Math.max(1, S.st.cans.length), per = Math.max(8, Math.ceil(n / 2)); return { per, dx: Math.min(C.dx, C.w / (per - 1)) }; }
function canPos(i) { const C = lay().alp.cans, cs = canStep(); return [C.x + (i % cs.per) * cs.dx, C.y + Math.floor(i / cs.per) * C.dy]; }
// ready Mutschli (and tonight's batch, dashed) stand in a row below the kettles
function readyStep() { const R0 = lay().alp.ready, n = S.st.ready.length + S.st.overnight.length; return Math.min(56, R0.w / Math.max(1, n)); }
function readyPos(i) { const R0 = lay().alp.ready; return [R0.x + 28 + i * readyStep(), R0.y]; }
function alpRackRows(st) { return Math.ceil(E.cellarCap(st) / 2); }
function alpRackPos(slot) { const r = lay().alp.rack; return [r.x + 40 + (slot % 2) * 70, r.y + 38 + Math.floor(slot / 2) * 36]; }
function cowSlot(i) { const s = lay().alp.slots[i] || [1100 + i * 40, 700]; return { x: s[0], y: s[1], s: .7 + (s[1] - 600) / 260 * .22 }; }
function fenceEnd(lv) { return lay().alp.fence.ends[Math.max(0, Math.min(2, lv - 1))]; }
function kettleIn(k) { const K = lay().alp.kettles[k | 0]; return [K.x, K.y - 80]; }

// ---------------------------------------------------------------- cows (a herd that grows)
let cows = [];
function syncCows() {
  const st = S.st; if (!st) return;
  const keep = [];
  st.cows.forEach((c, i) => {
    let o = cows.find(k => k.name === c.name);
    if (!o) o = { name: c.name, grey: c.name === 'Albula', seed: A.strSeed(c.name), head: hsh(i, 1, 9) < .5 ? 1 : 0, ht: 1, tail: 0, ear: 0, next: 0, tailT: -1e9, earT: -1e9, look: -1e9 };
    const p = cowSlot(i); o.i = i; o.x = p.x; o.y = p.y; o.s = p.s; o.flip = i % 3 === 1; o.tag = c.name === 'Wanda';
    keep.push(o);
  });
  cows = keep;
}
function updateCows(dt) {
  for (const c of cows) {
    if (gnow > c.next) {
      const k = Math.floor(gnow / 1000) + c.i * 31, r = hsh(c.seed, k, 3);
      if (r < .45) c.ht = c.ht > .5 ? 0 : 1; else if (r < .8) c.tailT = gnow; else c.earT = gnow;
      c.next = gnow + 3000 + hsh(c.seed, k, 4) * 6000;
    }
    if (gnow - c.look < 1600) c.ht = 0;
    c.head += (c.ht - c.head) * Math.min(1, dt * 2.2);
    const tp = (gnow - c.tailT) / 900; c.tail = tp < 1 ? Math.sin(tp * Math.PI * 2) * (1 - tp) : 0;
    const ep = (gnow - c.earT) / 400; c.ear = ep < 1 ? Math.sin(ep * Math.PI) : 0;
  }
}
function drawCows() {
  if (S.endWalk) return;
  const dy = AY(), list = cows.filter(c => !S.hideCows.has(c.name)).sort((a, b) => a.y - b.y);
  for (const c of list) A.drawSprite(ctx, c.grey ? 'cow-grey' : 'cow', c.x, c.y + dy, { seed: c.seed, scale: c.s, flip: c.flip, shadow: true, pose: { head: c.head, tail: c.tail, ear: c.ear, tag: c.tag } });
}
function tapCow(i) { const c = cows[i]; if (!c) return false; c.look = gnow; c.earT = gnow; c.tailT = gnow + 200; au('sfx', 'cowTap', i); return true; }

// ---------------------------------------------------------------- the alp: fence, cellar rack, kettles, cans
function drawFence(lv, dashed) {
  const F = lay().alp.fence, dy = AY(), x1 = fenceEnd(lv), x0 = dashed ? fenceEnd(lv - 1) : F.x0, y = F.y + dy;
  const post = mix(PAL.barn, PAL.paper, .1);
  if (dashed) {
    pline(sline(x0, y - 24, x1, y - 24), PAL.ink, 1.6, 3100 + lv, 1, dashed, [7, 6]); pline(sline(x0, y - 8, x1, y - 8), PAL.ink, 1.6, 3110 + lv, 1, dashed, [7, 6]);
    for (let x = x0 + 60; x <= x1; x += 60) pline([[x, y - 34], [x, y + 4]], PAL.ink, 1.6, 3120 + x, 1, dashed, [6, 5]);
    pline([[x1, y], [x1, y + 280]], PAL.ink, 1.6, 3130 + lv, 1, dashed, [7, 6]);
    return;
  }
  gfill(ctx, rectPts(x0, y - 28, x1 - x0, 5), post, 3001 + lv, { amp: .6, mottle: false });
  gfill(ctx, rectPts(x0, y - 12, x1 - x0, 5), post, 3002 + lv, { amp: .6, mottle: false });
  for (let x = x0; x <= x1 + 1; x += 60) gfill(ctx, rectPts(x - 3, y - 36, 6, 40), PAL.barn, 3010 + x, { amp: .5, mottle: false });
  // the far side: posts down the slope
  for (let k = 1; k < 5; k++) { const yy = y + k * 62; gfill(ctx, rectPts(x1 - 3, yy - 36, 6, 40), PAL.barn, 3050 + k + lv * 7, { amp: .5, mottle: false }); gfill(ctx, rectPts(x1 - 2, yy - 90, 4, 62), post, 3060 + k + lv * 7, { amp: .4, mottle: false }); }
}
const dashedOval = (x, y, seed, a) => pline(ell(x, y - 14, 26, 11, 14).concat([[x + 26, y - 14]]), PAL.paper, 1.4, seed, 1, a, [5, 5]);
function drawAlpRack() {
  const st = S.st, r = lay().alp.rack, dy = AY(), rows = alpRackRows(st), h = rows * 36 + 22;
  const k = clamp((gnow - (S.vis.builtT.keller || -1e9)) / 600, 0, 1), grow = k < 1 ? easeBack(k) : 1;
  gfill(ctx, rectPts(r.x, r.y + dy, r.w, h * grow), mix(PAL.stone, PAL.ink, .45), 3201 + rows, { amp: 1.2, blobs: 5 });
  for (let i = 0; i < rows; i++) gfill(ctx, rectPts(r.x + 6, r.y + dy + 40 + i * 36, r.w - 12, 4), mix(PAL.barn, PAL.paper, .2), 3210 + i, { amp: .4, mottle: false, brush: false });
  txt(T('keller'), r.x + 4, r.y + dy - 8, fHand(30), PAL.red);
  const cap = E.cellarCap(st), used = {};
  for (const w of st.cellar) used[w.slot] = w;
  for (let s = 0; s < cap; s++) {
    const [x, y] = alpRackPos(s), w = used[s];
    if (w && (w.pending || S.hideCans.has(w.uid))) { pline(ell(x, y + dy - 14, 26, 11, 14).concat([[x + 26, y + dy - 14]]), PAL.paper, 1.6, 3260 + s, 1, .9, [5, 4]); txt(T('morgen'), x, y + dy - 8, fHand(20), PAL.paper, { align: 'center' }); }
    else if (w && w.at === 'cellar') {
      if (drag && drag.uid === w.uid && drag.moved) continue;
      const f = clamp((gnow - (S.vis.flash[w.uid] || -1e9)) / 500, 0, 1), sq = f < 1 ? Math.sin(f * Math.PI) * .12 : 0;
      A.drawSprite(ctx, wheelSprite(w), x, y + dy, { seed: A.strSeed(w.uid), scale: .9, variant: wheelVar(w), squash: sq }); ageMarks(x, y + dy, w.age, .9, w.berg);
    } else if (w) { dashedOval(x, y + dy, 3230 + s, .35); } // out on the wagon or the shelf
    else dashedOval(x, y + dy, 3230 + s, .5);
  }
  // cellar door(s) in the barn's stone base
  const L = lay(), bx = L.barn.x, by = L.barn.y + 152 + dy;
  for (let k2 = 0; k2 < st.lv.keller; k2++) {
    const x = bx + 74 - k2 * 52;
    gfill(ctx, [[x, by], [x, by - 26], [x + 8, by - 36], [x + 22, by - 36], [x + 30, by - 26], [x + 30, by]], mix(PAL.stone, PAL.ink, .5), 3240 + k2, { amp: .6, mottle: false });
  }
}
// the lean-to against the barn; it grows to the right when the second Kessi comes
function drawKettles() {
  const st = S.st, Ks = lay().alp.kettles, dy = AY(), lv = st.lv.kessi, two = !!st.lv.kessi2;
  const tim = PAL.barn, dark = mix(PAL.barn, PAL.ink, .3), K = Ks[0], y = K.y + dy;
  const kb = clamp((gnow - (S.vis.builtT.kessi2b || -1e9)) / 700, 0, 1), xr = two ? lerp(K.x + 104, Ks[1].x + 104, kb < 1 ? easeBack(kb) : 1) : K.x + 104;
  gfill(ctx, rectPts(K.x - 96, y - 132, 8, 132), tim, 3301, { amp: .6, mottle: false });
  gfill(ctx, rectPts(xr - 18, y - 120, 8, 120), tim, 3302, { amp: .6, mottle: false });
  gfill(ctx, [[K.x - 120, y - 150], [xr, y - 128 + (two ? -8 : 0)], [xr, y - 118 + (two ? -8 : 0)], [K.x - 120, y - 138]], dark, 3303 + (two ? 1 : 0), { amp: .8, mottle: false });
  if (lv >= 2) { const k = clamp((gnow - (S.vis.builtT.kessi2 || -1e9)) / 600, 0, 1); gfill(ctx, rectPts(K.x + 58, y - 128 - 70 * easeBack(k), 14, 70 * easeBack(k) + 6), mix(PAL.stone, PAL.ink, .35), 3304, { amp: .5, mottle: false }); }
  if (lv >= 3) for (let i = 0; i < 3; i++) gfill(ctx, rectPts(K.x - 86, y - 16 - i * 14, 46, 12), mix(PAL.barn, PAL.paper, .3 + i * .05), 3310 + i, { amp: .5, mottle: false });
  for (let k = 0; k < (two ? 2 : 1); k++) {
    const Kk = Ks[k], yk = Kk.y + dy, cap = E.kettleCap(st, k), Kst = st.kettles[k];
    gfill(ctx, rectPts(Kk.x - 50, yk - 18, 100, 18), mix(PAL.stone, PAL.paper, .3), 3320 + k, { amp: 1, mottle: false });
    const sc = (k === 1 || lv >= 3) ? 1.12 : 1, fill = Kst.pending ? Math.min(1, (Kst.pending + .2) / cap) : 0;
    const wt = S.vis.wig['kettle' + k], wig = wt && gnow - wt < 300 ? Math.sin((gnow - wt) / 30) * 3 : 0;
    const pour = clamp((gnow - (S.vis['pourT' + k] || -1e9)) / 500, 0, 1), sq = pour < 1 ? Math.sin(pour * Math.PI) * .05 : 0;
    A.drawSprite(ctx, 'kessi', Kk.x + wig, yk - 14, { seed: k ? 32 : 31, scale: sc, squash: sq, pose: { lid: Kst.pending ? fill : 0 } });
    pline([[Kk.x - 76, yk - 14], [Kk.x - 76, yk - 124], [Kk.x, yk - 124], [Kk.x, yk - 108 * sc]], dark, 3, 3330 + k);
    if (two && S.vis.kSel === k && S.phase === 'make' && st.cans.length) pline([[Kk.x - 40, yk + 10], [Kk.x + 40, yk + 12]], PAL.red, 2, 3340 + k, 1, .8); // the chosen kettle: a pencil underline
  }
}
function drawGauges() {
  // each kettle's daily capacity: one ring per can it takes today, filled when poured
  const st = S.st, dy = AY();
  lay().alp.kettles.forEach((K, k) => {
    const cap = E.kettleCap(st, k); if (!cap) return;
    const G = K.gauge, dx = 22, x0 = G.x - (cap - 1) * dx / 2;
    for (let i = 0; i < cap; i++) {
      const x = x0 + i * dx, y = G.y + dy;
      if (i < st.kettles[k].used) { ctx.fillStyle = PAL.ochre; lumpy(ctx, ell(x, y, 8, 8, 12), 3400 + i + k * 10, .5); ctx.fill(); }
      else pline(ell(x, y, 8, 8, 12).concat([[x + 8, y]]), PAL.ink, 1.6, 3410 + i + k * 10, 1, .8);
    }
  });
  if (gnow - (S.vis.msgT || -1e9) < 1800 && S.vis.msg) txt(S.vis.msg.text, S.vis.msg.x, S.vis.msg.y + dy, fHand(34), PAL.red, { align: 'center', upto: clamp((gnow - S.vis.msgT) / 300, 0, 1) });
}
function choiceOk(st, k, id) {
  const P = st.kettles[k].pending;
  return id === 'mutschli' ? P >= 1 : id === 'laib' ? P >= 2 && E.freeSlot(st) >= 0 : E.bergOk(st) && P >= 3 && E.freeSlot(st) >= 0;
}
function choicesFor(st, k) { return lay().alp.kettles[k].choice.filter(c => c.id !== 'berg' || E.bergOk(st)); }
function drawChoice() {
  const st = S.st; if (S.phase !== 'make') return;
  const dy = AY();
  for (let k = 0; k < 2; k++) {
    if (!st.kettles[k].pending) continue;
    const app = clamp((gnow - (S.vis['choiceT' + k] || -1e9)) / 300, 0, 1);
    for (const c of choicesFor(st, k)) {
      const ok = choiceOk(st, k, c.id), need = c.id === 'mutschli' ? 1 : c.id === 'laib' ? 2 : 3;
      gfill(ctx, rectPts(c.x, c.y + dy, c.w, c.h), mix(PAL.stone, PAL.ink, .42), 3500 + k * 3 + (c.id === 'laib' ? 1 : c.id === 'berg' ? 2 : 0), { amp: 1, mottle: false });
      const a = ok ? 1 : .4, name = T(c.id);
      txt(name, c.x + c.w / 2, c.y + dy + 36, fHand(fitFont(name, fHand, 34, c.w - 12)), PAL.paper, { align: 'center', alpha: a, upto: app });
      txt(need === 1 ? T('oneCan') : T('nCans', need), c.x + c.w / 2, c.y + dy + 62, fHand(24), PAL.paper, { align: 'center', alpha: a * .8, upto: app });
    }
    if (E.freeSlot(st) < 0 && st.kettles[k].pending >= 2) { const c = lay().alp.kettles[k].choice[1]; txt(T('kellerFull'), c.x + c.w / 2, c.y + c.h + dy + 30, fHand(30), PAL.red, { align: 'center' }); }
  }
}
function drawReady() {
  const st = S.st, v = S.vis, dy = AY();
  st.ready.forEach(m => { if (S.hideCans.has(m.uid) || (drag && drag.uid === m.uid && drag.moved)) return; const r = v.rec[m.uid]; if (r) drawRec(r, 'mutschli', 1, 0, dy, .8); });
  const n0 = st.ready.length;
  st.overnight.forEach((m, k) => {
    const [x, y] = readyPos(n0 + k), w = 56, h = 40, up = clamp((gnow - (v.madeT[m.uid] || -1e9)) / 300, 0, 1);
    pline([[x - w / 2, y + dy], [x - w / 2, y + dy - h * .7], [x - w * .3, y + dy - h], [x + w * .3, y + dy - h], [x + w / 2, y + dy - h * .7], [x + w / 2, y + dy]], PAL.ink, 1.5, 3450 + k, up, .7, [5, 4]);
  });
  if (st.overnight.length) { const [x, y] = readyPos(n0 + st.overnight.length - 1); txt(T('morgen'), x + 34, y + dy - 14, fHand(26), PAL.red); }
}
function drawAlpHops() {
  const v = S.vis, dy = AY();
  for (let i = v.ahops.length - 1; i >= 0; i--) {
    const h = v.ahops[i], p = (gnow - h.t) / h.dur; if (p >= 1) { v.ahops.splice(i, 1); continue; }
    const x = lerp(h.x0, h.x1, easeInOut(p)), y = lerp(h.y0, h.y1, easeInOut(p)) - Math.sin(p * Math.PI) * h.arc;
    A.drawSprite(ctx, h.sprite, x, y + dy, { seed: A.strSeed(h.uid || 'h'), scale: h.s * (1 - p * .25), variant: h.variant });
  }
}
function ahop(uid, sprite, from, to, s, arc, variant) { S.vis.ahops.push({ uid, sprite, variant, x0: from[0], y0: from[1], x1: to[0], y1: to[1], t: gnow, dur: 520, s: s || 1, arc: arc == null ? 70 : arc }); }
function drawCans() {
  const st = S.st, v = S.vis, dy = AY();
  st.cans.forEach(c => {
    if (S.hideCans.has(c.uid) || (drag && drag.uid === c.uid && drag.moved)) return;
    const r = v.rec[c.uid]; if (r) drawRec(r, 'kanne', 1, 0, dy, st.cans.length > 16 ? .82 : 1);
  });
}
function drawRec(r, sprite, variant, dx, dy, sc) {
  const land = clamp((gnow - r.landT) / 500, 0, 1), sq = land < 1 ? Math.sin(land * Math.PI) * .06 * (1 - land) * 2 : 0;
  const wig = gnow - r.wig < 300 ? Math.sin((gnow - r.wig) / 30) * 4 : 0;
  const rot = (hsh(A.strSeed(r.uid), 1, 3) - .5) * 2 * Math.PI / 180;
  A.drawSprite(ctx, sprite, r.x + wig + dx, r.y + dy, { seed: A.strSeed(r.uid), scale: sc || 1, squash: sq, rot, shadow: true, shadowW: .9, variant });
}
// the way down: a red pencil arrow top-left, the mirror of the hut's 'Alp' arrow
function drawDownArrow() {
  if (S.view !== 'alp' || S.sliding || S.phase === 'title' || S.phase === 'end' || S.phase === 'heli' || S.phase === 'dawn') return;
  const U = lay().alp.downArrow, cx = U.x + 44;
  arrowTo(cx, U.y + 10, cx + 4, U.y + U.h - 10, 3960, 1);
  txtA(T('toHut'), cx + 22, U.y + 70, 38, PAL.red);
  if (S.phase === 'evening' && otherViewGhost('hut')) markOther(U);
}
function markOther(U) { pline(ell(U.x + U.w / 2 + 10, U.y + U.h / 2, U.w / 2 + 14, U.h / 2 + 6, 22).concat([[U.x + U.w + 24, U.y + U.h / 2]]), PAL.red, 1.8, 3970, 1, .9); txt(T('more'), U.x + U.w + 32, U.y + U.h / 2 + 10, fHand(30), PAL.red); }
