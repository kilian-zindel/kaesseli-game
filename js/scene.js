/* Kässeli client: js/scene.js
 * Owns: models of what is visible (shelf, alp cellar, cans, ready Mutschli), the herd (dry-cow marks), alp drawing (fence, cellar rack, the one Kessi, gauge, choices, cans, ready row, down arrow).
 * Exports (shared classic-script scope): wheelVar wheelSprite modelShelf modelRack shelfModel rackModel ageMarks spotPos canPos canStep readyPos readyStep alpRackPos cowSlot fenceEnd
 *   syncCows updateCows drawCows tapCow drawFence drawAlpRack drawKettles drawGauges drawChoice drawReady drawCans drawRec drawAlpHops ahop kettleIn drawDownArrow
 * Consumes events: none (reads S.st and S.vis)
 */
'use strict';
// ---------------------------------------------------------------- models (what the player sees, from the engine state)
const wheelVar = w => w && w.berg ? 4 : (t => t === 'jung' ? 1 : t === 'halbhart' ? 2 : 3)(E.tierOf(w ? w.age : 0));
const wheelSprite = w => w && w.berg ? 'berg' : 'laib';
const ITEM_SPRITE = { milch: 'kanne', mutschli: 'mutschli', zopf: 'zopf', waehe: 'waehe', eier: 'eier' };
function modelItem(st, it) {
  if (it.good === 'wheel') { const w = st.cellar.find(c => c.uid === it.uid); return { uid: it.uid, sprite: wheelSprite(w), variant: wheelVar(w), age: w ? w.age : 0, berg: !!(w && w.berg), good: w ? E.wheelGood(w) : 'jung', wheel: true }; }
  return { uid: it.uid, sprite: ITEM_SPRITE[it.good], good: it.good, old: (it.good === 'mutschli' || E.FIXED.indexOf(it.good) >= 0) && it.made < st.day }; // v8: a bake from yesterday says so too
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
    const p = cowSlot(i);
    // v7: when the herd closes up (a cow left), the others walk to their new spot instead of jumping
    if (o.x != null && (o.x !== p.x || o.y !== p.y)) { const [dx, dy] = cowOff(o); o.ox = o.x + dx - p.x; o.oy = o.y + dy - p.y; o.mT = gnow; }
    o.i = i; o.x = p.x; o.y = p.y; o.s = p.s; o.flip = i % 3 === 1; o.tag = c.name === 'Wanda';
    keep.push(o);
  });
  cows = keep;
  if (typeof attiResolve === 'function') attiResolve(); // Ätti never stands where a cow now is
}
const COW_WALK = 1600;
function cowOff(c) { if (!c.mT) return [0, 0]; const p = clamp((gnow - c.mT) / COW_WALK, 0, 1); if (p >= 1) return [0, 0]; const k = 1 - easeInOut(p); return [c.ox * k, c.oy * k]; }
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
  for (const c of list) { const [ox, oy] = cowOff(c), walking = ox || oy; A.drawSprite(ctx, c.grey ? 'cow-grey' : 'cow', c.x + ox, c.y + oy + dy, { seed: c.seed, scale: c.s, flip: c.flip, shadow: true, pose: { head: c.head, tail: c.tail, ear: c.ear, tag: c.tag, step: walking ? gnow / 900 : undefined } }); }
  // a cow that gave no milk this morning: '0' in pencil over her back, for the morning (event 'dry')
  const dry = S.vis && S.vis.dry;
  const hun = S.vis && S.vis.hungry;
  if (hun && (S.phase === 'make' || S.phase === 'heli')) for (const c of list) { const t = hun[c.name]; if (t != null && gnow > t) txt(T('hungry'), c.x - 78 * c.s, c.y + dy - 46 * c.s, fHand(30), PAL.red, { align: 'right', upto: clamp((gnow - t) / 400, 0, 1) }); }
  if (dry && S.phase === 'make') for (const c of list) { const t = dry[c.name]; if (t != null && gnow > t) txt(T('noMilk'), c.x - 78 * c.s, c.y + dy - 46 * c.s, fHand(26), PAL.red, { align: 'right', upto: clamp((gnow - t) / 400, 0, 1), alpha: .85 }); }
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
  for (const w of st.cellar) if (w.at === 'cellar') used[w.slot] = w; // a wheel out on the wagon or shelf holds no slot (v6)
  for (let s = 0; s < cap; s++) {
    const [x, y] = alpRackPos(s), w = used[s];
    if (w && (w.pending || S.hideCans.has(w.uid))) { pline(ell(x, y + dy - 14, 26, 11, 14).concat([[x + 26, y + dy - 14]]), PAL.paper, 1.6, 3260 + s, 1, .9, [5, 4]); txt(T('morgen'), x, y + dy - 8, fHand(20), PAL.paper, { align: 'center' }); }
    else if (w) {
      if (drag && drag.uid === w.uid && drag.moved) continue;
      const f = clamp((gnow - (S.vis.flash[w.uid] || -1e9)) / 500, 0, 1), sq = f < 1 ? Math.sin(f * Math.PI) * .12 : 0;
      A.drawSprite(ctx, wheelSprite(w), x, y + dy, { seed: A.strSeed(w.uid), scale: .9, variant: wheelVar(w), squash: sq }); ageMarks(x, y + dy, w.age, .9, w.berg);
    } else dashedOval(x, y + dy, 3230 + s, .5);
  }
  // cellar door(s) in the barn's stone base
  const L = lay(), bx = L.barn.x, by = L.barn.y + 152 + dy;
  for (let k2 = 0; k2 < st.lv.keller; k2++) {
    const x = bx + 74 - k2 * 52;
    gfill(ctx, [[x, by], [x, by - 26], [x + 8, by - 36], [x + 22, by - 36], [x + 30, by - 26], [x + 30, by]], mix(PAL.stone, PAL.ink, .5), 3240 + k2, { amp: .6, mottle: false });
  }
}
// the lean-to against the barn over the one Kessi (v6: the second kettle is cut)
function drawKettles() {
  const st = S.st, K = lay().alp.kettles[0], dy = AY(), lv = st.lv.kessi;
  const tim = PAL.barn, dark = mix(PAL.barn, PAL.ink, .3), y = K.y + dy, xr = K.x + 104;
  gfill(ctx, rectPts(K.x - 96, y - 132, 8, 132), tim, 3301, { amp: .6, mottle: false });
  gfill(ctx, rectPts(xr - 18, y - 120, 8, 120), tim, 3302, { amp: .6, mottle: false });
  gfill(ctx, [[K.x - 120, y - 150], [xr, y - 128], [xr, y - 118], [K.x - 120, y - 138]], dark, 3303, { amp: .8, mottle: false });
  drawKessiChimney(); // v8 §M: the whole Kessi (frame, chimney, pot) sits on top of the apple tree's crown
  if (lv >= 3) for (let i = 0; i < 3; i++) gfill(ctx, rectPts(K.x - 86, y - 16 - i * 14, 46, 12), mix(PAL.barn, PAL.paper, .3 + i * .05), 3310 + i, { amp: .5, mottle: false });
  const cap = E.kettleCap(st, 0), Kst = st.kettles[0];
  gfill(ctx, rectPts(K.x - 50, y - 18, 100, 18), mix(PAL.stone, PAL.paper, .3), 3320, { amp: 1, mottle: false });
  const sc = lv >= 3 ? 1.12 : 1, fill = Kst.pending ? Math.min(1, (Kst.pending + .2) / cap) : 0;
  const wt = S.vis.wig.kettle0, wig = wt && gnow - wt < 300 ? Math.sin((gnow - wt) / 30) * 3 : 0;
  const pour = clamp((gnow - (S.vis.pourT0 || -1e9)) / 500, 0, 1), sq = pour < 1 ? Math.sin(pour * Math.PI) * .05 : 0;
  A.drawSprite(ctx, 'kessi', K.x + wig, y - 14, { seed: 31, scale: sc, squash: sq, pose: { lid: Kst.pending ? fill : 0 } });
  pline([[K.x - 76, y - 14], [K.x - 76, y - 124], [K.x, y - 124], [K.x, y - 108 * sc]], dark, 3, 3330);
}
// the Kessi's stone chimney (Kessi L2+), through the lean-to roof
function drawKessiChimney() {
  const st = S.st, K = lay().alp.kettles[0], y = K.y + AY(); if (st.lv.kessi < 2) return;
  const k = clamp((gnow - (S.vis.builtT.kessi2 || -1e9)) / 600, 0, 1); gfill(ctx, rectPts(K.x + 58, y - 128 - 70 * easeBack(k), 14, 70 * easeBack(k) + 6), mix(PAL.stone, PAL.ink, .35), 3304, { amp: .5, mottle: false });
}
function drawGauges() {
  // the Kessi's daily capacity: one ring per can it takes today, filled when poured
  const st = S.st, dy = AY(), K = lay().alp.kettles[0], cap = E.kettleCap(st, 0);
  const G = K.gauge, dx = 22, x0 = G.x - (cap - 1) * dx / 2;
  for (let i = 0; i < cap; i++) {
    const x = x0 + i * dx, y = G.y + dy;
    if (i < st.kettles[0].used) { ctx.fillStyle = PAL.ochre; lumpy(ctx, ell(x, y, 8, 8, 12), 3400 + i, .5); ctx.fill(); }
    else pline(ell(x, y, 8, 8, 12).concat([[x + 8, y]]), PAL.ink, 1.6, 3410 + i, 1, .8);
  }
  if (gnow - (S.vis.msgT || -1e9) < 1800 && S.vis.msg) txt(S.vis.msg.text, S.vis.msg.x, S.vis.msg.y + dy, fHand(34), PAL.red, { align: 'center', upto: clamp((gnow - S.vis.msgT) / 300, 0, 1) });
}
function choiceOk(st, id) {
  const P = st.kettles[0].pending;
  return id === 'mutschli' ? P >= 1 : id === 'laib' ? P >= 2 && E.freeSlot(st) >= 0 : E.bergOk(st) && P >= 3 && E.freeSlot(st) >= 0;
}
// v8 (human call): with only two options (no Bergkäse yet) the two tags are centred over the Kessi. Draw and hit both read this.
function choicesFor(st) {
  const cs = lay().alp.kettles[0].choice.filter(c => c.id !== 'berg' || E.bergOk(st));
  return cs.length === 2 ? cs.map(c => Object.assign({}, c, { x: c.x + 60, hx: c.hx + 60 })) : cs;
}
// v6.1: picture tags (the good's sprite and its can cost as pencil cans), faded when it can't be made now
const TAG_SPRITE = { mutschli: ['mutschli', 1, .9], laib: ['laib', 1, .95], berg: ['berg', 4, .95] };
function drawChoice() {
  const st = S.st; if (S.phase !== 'make' || !st.kettles[0].pending) return;
  const dy = AY(), app = clamp((gnow - (S.vis.choiceT0 || -1e9)) / 300, 0, 1);
  choicesFor(st).forEach((c, k) => {
    const ok = choiceOk(st, c.id), need = c.id === 'mutschli' ? 1 : c.id === 'laib' ? 2 : 3, a = (ok ? 1 : .38) * app, y = c.y + dy + (1 - easeBack(app)) * 14;
    ctx.save(); ctx.globalAlpha *= a;
    if (A.drawKessiTag) A.drawKessiTag(ctx, c.hx, y - 4, 1, { good: c.id, cans: need, state: ok ? 'ok' : 'poor' });
    else {
      noteCard(c.x + 6, y + 6, c.w - 12, c.h - 12, 5600 + k * 3, (k - 1) * .02, PAL.paper);
      const sp = TAG_SPRITE[c.id]; A.drawSprite(ctx, sp[0], c.x + c.w / 2, y + 66, { seed: 5610 + k, scale: sp[2], variant: sp[1] });
      for (let n = 0; n < need; n++) { const cx = c.x + c.w / 2 + (n - (need - 1) / 2) * 20, cy = y + 88; pline([[cx - 5, cy + 6], [cx - 5, cy - 4], [cx - 2, cy - 8], [cx + 2, cy - 8], [cx + 5, cy - 4], [cx + 5, cy + 6], [cx - 5, cy + 6]], PAL.ink, 1.6, 5620 + n + k * 5); }
      ctx.restore();
    }
    ctx.restore();
  });
  if (E.freeSlot(st) < 0 && st.kettles[0].pending >= 2) { const cs = choicesFor(st), c = cs[cs.length > 2 ? 1 : 0]; txt(T('kellerFull'), c.x + c.w / 2, c.y + c.h + dy + 24, fHand(30), PAL.red, { align: 'center' }); }
}
// v6.1: while a batch is made, a wooden paddle stirs in the kettle and a few flat steam puffs rise (~1 s); a faint puff while milk waits
function drawStir() {
  const v = S.vis, K = lay().alp.kettles[0], dy = AY(), st = S.st; if (S.phase === 'title') return;
  const sc = st.lv.kessi >= 3 ? 1.12 : 1, p = (gnow - (v.stirT || -1e9)) / 1200, x = K.x, y = K.y + dy - 14 - 76 * sc;
  if (p >= 0 && p < 1) {
    const ang = Math.sin(p * Math.PI * 4) * .35;
    if (A.drawPaddle) A.drawPaddle(ctx, x, y, sc, p);
    else { ctx.save(); ctx.translate(x, y); ctx.rotate(ang); gfill(ctx, rectPts(-4, -70, 8, 70), mix(PAL.barn, PAL.paper, .25), 5650, { amp: .4, mottle: false }); gfill(ctx, rectPts(-10, -6, 20, 16), mix(PAL.barn, PAL.paper, .25), 5651, { amp: .4, mottle: false }); ctx.restore(); }
  }
  const puffs = p >= 0 && p < 1.4 ? 3 : st.kettles[0].pending ? 1 : 0;
  if (A.drawSteam && puffs) { ctx.save(); ctx.globalAlpha *= puffs > 1 ? 1 : .5; A.drawSteam(ctx, x, y - 8, sc, (gnow / 2000) % 1); ctx.restore(); return; }
  for (let i = 0; i < puffs; i++) {
    const q = ((gnow / 1400) + i / 3) % 1, px = x - 20 + i * 20 + Math.sin(q * 5 + i) * 6, py = y - 70 - q * 70, a = Math.sin(q * Math.PI) * (puffs > 1 ? .8 : .45);
    if (A.drawSteam) A.drawSteam(ctx, px, py, 1 + q * .6, a, 5660 + i);
    else { ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = PAL.paper; lumpy(ctx, ell(px, py, 14 + q * 10, 8 + q * 6, 12), 5660 + i, 1); ctx.fill(); ctx.restore(); }
  }
}
// v6.1: the hay stack beside the barn, one bale per bale (up to 12); during the night bales vanish one by one (S.vis.hayShown)
function hayPos(i) { const H = lay().alp.hay; if (A.BALES && A.BALES.slot) { const p = A.BALES.slot(i, H.s); return [H.x + p[0], H.y + p[1]]; } const r = Math.floor(i / H.per), c = i % H.per; return [H.x + (c - (H.per - 1) / 2) * H.bw, H.y - r * H.bh]; }
function drawHay() {
  const st = S.st, v = S.vis, dy = AY(), n = v.hayShown != null ? v.hayShown : st.hay;
  const H = lay().alp.hay, pops = Object.keys(v.hayT || {}).filter(i => gnow - v.hayT[i] < 350 && +i < n).map(Number);
  if (A.drawBaleStack && !pops.length) A.drawBaleStack(ctx, H.x, H.y + dy, H.s, Math.min(E.TUNE.hayMax, n));
  else for (let i = 0; i < Math.min(E.TUNE.hayMax, n); i++) {
    const [x, y] = hayPos(i), pop = clamp((gnow - ((v.hayT || {})[i] || -1e9)) / 350, 0, 1), sc = pop < 1 ? easeBack(pop) : 1;
    if (A.drawBale) A.drawBale(ctx, x, y + dy, sc * H.s, 6700 + (i % 5));
    else { ctx.save(); ctx.translate(x, y + dy); ctx.scale(sc, sc); gfill(ctx, rectPts(-17, -21, 34, 21), mix(PAL.ochre, PAL.paper, .25), 5700 + i, { amp: .6, mottle: false }); pline([[-17, -11], [17, -11]], mix(PAL.ochre, PAL.barn, .4), 1.2, 5720 + i); ctx.restore(); }
  }
  const go = v.hayGone || []; // bales eaten tonight: fade out where they stood
  for (const g of go) { const p = clamp((gnow - g.t) / 400, 0, 1); if (p >= 1) continue; const [x, y] = hayPos(g.i); ctx.save(); ctx.globalAlpha *= 1 - p; ctx.translate(x, y + dy - p * 12); if (A.drawBale) A.drawBale(ctx, 0, 0, H.s, 6700 + (g.i % 5)); else gfill(ctx, rectPts(-17, -21, 34, 21), mix(PAL.ochre, PAL.paper, .25), 5700 + g.i, { amp: .6, mottle: false }); ctx.restore(); }
}
function drawReady() {
  const st = S.st, v = S.vis, dy = AY();
  st.ready.forEach(m => { if (S.hideCans.has(m.uid) || (drag && drag.uid === m.uid && drag.moved)) return; const r = v.rec[m.uid]; if (r) drawRec(r, 'mutschli', 1, 0, dy, .8); });
  const n0 = st.ready.length;
  st.overnight.forEach((m, k) => {
    const [x, y] = readyPos(n0 + k), w = 56, h = 40, up = clamp((gnow - (v.madeT[m.uid] || -1e9)) / 300, 0, 1);
    pline([[x - w / 2, y + dy], [x - w / 2, y + dy - h * .7], [x - w * .3, y + dy - h], [x + w * .3, y + dy - h], [x + w / 2, y + dy - h * .7], [x + w / 2, y + dy]], PAL.ink, 1.5, 3450 + k, up, .7, [5, 4]);
  });
  // v8: the row ends left of the hay now: 'tomorrow' goes over tonight's dashed batch (beside it, it would sit on the bales)
  if (st.overnight.length) { const [x0] = readyPos(n0), [x1, y] = readyPos(n0 + st.overnight.length - 1); txt(T('morgen'), (x0 + x1) / 2, y + dy - 50, fHand(26), PAL.red, { align: 'center' }); }
}
function drawAlpHops() {
  const v = S.vis, dy = AY();
  for (let i = v.ahops.length - 1; i >= 0; i--) {
    const h = v.ahops[i], p = Math.max(0, (gnow - h.t) / h.dur); if (p >= 1) { v.ahops.splice(i, 1); continue; }
    const x = lerp(h.x0, h.x1, easeInOut(p)), y = lerp(h.y0, h.y1, easeInOut(p)) - Math.sin(p * Math.PI) * h.arc;
    A.drawSprite(ctx, h.sprite, x, y + dy, { seed: A.strSeed(h.uid || 'h'), scale: h.s * (1 - p * .25), variant: h.variant });
  }
}
function ahop(uid, sprite, from, to, s, arc, variant, delay) { S.vis.ahops.push({ uid, sprite, variant, x0: from[0], y0: from[1], x1: to[0], y1: to[1], t: gnow + (delay || 0), dur: 520, s: s || 1, arc: arc == null ? 70 : arc }); }
function drawCans() {
  const st = S.st, v = S.vis, dy = AY();
  st.cans.forEach(c => {
    if (S.hideCans.has(c.uid) || (drag && drag.uid === c.uid && drag.moved)) return;
    const r = v.rec[c.uid]; if (r) { const sc = st.cans.length > 16 ? .82 : 1; drawRec(r, 'kanne', 1, 0, dy, sc);
      if (v.appleCans && v.appleCans.has(c.uid)) A.G8.drawApple(ctx, r.x + 13 * sc, r.y + dy - 50 * sc, { seed: 852, scale: 1.15, rot: .3 }); } // v8.1: the apple's extra can wears a tiny apple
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
  if (S.cam >= 1 || S.phase !== 'make') return; // v8: fades with the camera during a slide (was: cut on / off)
  const U = lay().alp.downArrow, cx = U.x + 44;
  ctx.save(); ctx.globalAlpha *= 1 - S.cam;
  arrowTo(cx, U.y + 10, cx + 4, U.y + U.h - 10, 3960, 1);
  txtA(T('toHut'), cx + 22, U.y + 70, 38, PAL.red);
  ctx.restore();
}
