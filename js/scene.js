/* Kässeli client: js/scene.js
 * Owns: models of what is visible (shelf, cellar, cans, ready Mutschli), the herd, alp drawing (fence, rack, Kessi, cans, cart), hut drawing (board, shelf, bench), HUD tin and slip.
 * Exports (shared classic-script scope): modelShelf modelRack syncCows drawCows tapCow drawFence drawAlpRack drawKettle drawReady drawCans drawBoard drawShelf drawRackBench drawTin drawSlipHud ahop logAdd
 * Consumes events: none (reads S.st and S.vis)
 */
'use strict';
// ---------------------------------------------------------------- models (what the player sees, from the engine state)
const wheelVar = age => { const t = E.tierOf(age); return t === 'jung' ? 1 : t === 'halbhart' ? 2 : 3; };
function modelShelf(st) {
  return st.shelf.map(it => {
    if (it.good === 'wheel') { const w = st.cellar.find(c => c.uid === it.uid); return { uid: it.uid, sprite: 'laib', variant: wheelVar(w ? w.age : 0), age: w ? w.age : 0, good: 'wheel' }; }
    return { uid: it.uid, sprite: it.good === 'milch' ? 'kanne' : 'mutschli', good: it.good, old: it.good === 'mutschli' && it.made < st.day };
  });
}
function modelRack(st) { return st.cellar.filter(w => !w.shelved && !w.pending && !S.hideCans.has(w.uid)).map(w => ({ uid: w.uid, slot: w.slot, variant: wheelVar(w.age), age: w.age })); }
const shelfModel = () => S.vis.frozen ? S.vis.frozen.shelf : modelShelf(S.st);
const rackModel = () => S.vis.frozen ? S.vis.frozen.rack : modelRack(S.st);
// a wheel's age as Gion's pencil ticks on the rind, one per day (up to 5); 'alt' written on the top face
function ageMarks(x, y, age, s) {
  const n = Math.min(5, age | 0);
  for (let k = 0; k < n; k++) { const tx = x + (k - (n - 1) / 2) * 6 * s; pline([[tx - .5, y - 12 * s], [tx + .5, y - 4 * s]], PAL.red, 1.7, 3280 + k); }
  if (wheelVar(age) === 3) txt('alt', x, y - 19 * s, fHand(18 * s), PAL.paper, { align: 'center' });
}
function spotPos(i) { const s = lay().shelf[i]; return [s.x + s.w / 2, s.y + s.h - 4]; }
function rackPos(slot) { const r = lay().rack[slot]; return [r.x + r.w / 2, r.y + r.h - 6]; }
function canPos(i) { const c = lay().alp.cans; return [c.x + (i % 8) * c.dx, c.y + Math.floor(i / 8) * c.dy]; }
// ready Mutschli (and tonight's batch, dashed) stand in a row beside the Kessi
function readyStep() { const n = S.st.ready.length + S.st.overnight.length; return Math.min(50, 300 / Math.max(1, n)); }
function readyPos(i) { const R0 = lay().alp.ready; return [R0.x + i * readyStep(), R0.y]; }
function alpRackRows(st) { return Math.ceil(E.cellarCap(st) / 2); }
function alpRackPos(slot) { const r = lay().alp.rack; return [r.x + 40 + (slot % 2) * 70, r.y + 38 + Math.floor(slot / 2) * 36]; }
function cowSlot(i) { const s = lay().alp.slots[i] || [800 + i * 40, 700]; return { x: s[0], y: s[1], s: .7 + (s[1] - 600) / 260 * .22 }; }
function fenceEnd(lv) { return lay().alp.fence.ends[Math.max(0, Math.min(2, lv - 1))]; }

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

// ---------------------------------------------------------------- the alp: fence, cellar rack, kettle, cans, cart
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
function drawAlpRack() {
  const st = S.st, r = lay().alp.rack, dy = AY(), rows = alpRackRows(st), h = rows * 36 + 22;
  const k = clamp((gnow - (S.vis.builtT.keller || -1e9)) / 600, 0, 1), grow = k < 1 ? easeBack(k) : 1;
  gfill(ctx, rectPts(r.x, r.y + dy, r.w, h * grow), mix(PAL.stone, PAL.ink, .45), 3201 + rows, { amp: 1.2, blobs: 5 });
  for (let i = 0; i < rows; i++) gfill(ctx, rectPts(r.x + 6, r.y + dy + 40 + i * 36, r.w - 12, 4), mix(PAL.barn, PAL.paper, .2), 3210 + i, { amp: .4, mottle: false, brush: false });
  txt('Keller', r.x + 4, r.y + dy - 8, fHand(30), PAL.red);
  const cap = E.cellarCap(st), used = {};
  for (const w of st.cellar) used[w.slot] = w;
  for (let s = 0; s < cap; s++) {
    const [x, y] = alpRackPos(s), w = used[s];
    if (w && (w.pending || S.hideCans.has(w.uid))) { pline(ell(x, y + dy - 14, 26, 11, 14).concat([[x + 26, y + dy - 14]]), PAL.paper, 1.6, 3260 + s, 1, .9, [5, 4]); txt('morgen', x, y + dy - 8, fHand(20), PAL.paper, { align: 'center' }); }
    else if (w) { const f = v => clamp((gnow - (S.vis.flash[w.uid] || -1e9)) / 500, 0, 1); const sq = f() < 1 ? Math.sin(f() * Math.PI) * .12 : 0; A.drawSprite(ctx, 'laib', x, y + dy, { seed: A.strSeed(w.uid), scale: .9, variant: wheelVar(w.age), squash: sq, alpha: w.shelved ? .35 : 1 }); ageMarks(x, y + dy, w.age, .9); }
    else pline(ell(x, y + dy - 14, 26, 11, 14).concat([[x + 26, y + dy - 14]]), PAL.paper, 1.4, 3230 + s, 1, .5, [5, 5]);
  }
  // cellar door(s) in the barn's stone base
  const L = lay(), bx = L.barn.x, by = L.barn.y + 152 + dy;
  for (let k2 = 0; k2 < st.lv.keller; k2++) {
    const x = bx + 74 - k2 * 52;
    gfill(ctx, [[x, by], [x, by - 26], [x + 8, by - 36], [x + 22, by - 36], [x + 30, by - 26], [x + 30, by]], mix(PAL.stone, PAL.ink, .5), 3240 + k2, { amp: .6, mottle: false });
  }
}
function drawKettle() {
  const st = S.st, K = lay().alp.kettle, dy = AY(), lv = st.lv.kessi, y = K.y + dy;
  const tim = PAL.barn, dark = mix(PAL.barn, PAL.ink, .3);
  // lean-to: two posts and a roof against the barn
  gfill(ctx, rectPts(K.x - 96, y - 132, 8, 132), tim, 3301, { amp: .6, mottle: false });
  gfill(ctx, rectPts(K.x + 86, y - 120, 8, 120), tim, 3302, { amp: .6, mottle: false });
  gfill(ctx, [[K.x - 120, y - 150], [K.x + 104, y - 128], [K.x + 104, y - 118], [K.x - 120, y - 138]], dark, 3303, { amp: .8, mottle: false });
  if (lv >= 2) { const k = clamp((gnow - (S.vis.builtT.kessi2 || -1e9)) / 600, 0, 1); gfill(ctx, rectPts(K.x + 58, y - 128 - 70 * easeBack(k), 14, 70 * easeBack(k) + 6), mix(PAL.stone, PAL.ink, .35), 3304, { amp: .5, mottle: false }); }
  if (lv >= 3) for (let i = 0; i < 3; i++) gfill(ctx, rectPts(K.x - 86, y - 16 - i * 14, 46, 12), mix(PAL.barn, PAL.paper, .3 + i * .05), 3310 + i, { amp: .5, mottle: false });
  // hearth stones and the kettle on its crane
  gfill(ctx, rectPts(K.x - 50, y - 18, 100, 18), mix(PAL.stone, PAL.paper, .3), 3320, { amp: 1, mottle: false });
  const sc = lv >= 3 ? 1.12 : 1, fill = st.kettleUsed ? Math.min(1, (st.kettlePending + .2) / E.kettleCap(st)) : 0;
  const wig = gnow - (S.vis.wig.kettle || -1e9) < 300 ? Math.sin((gnow - S.vis.wig.kettle) / 30) * 3 : 0;
  const pour = clamp((gnow - (S.vis.pourT || -1e9)) / 500, 0, 1), sq = pour < 1 ? Math.sin(pour * Math.PI) * .05 : 0;
  A.drawSprite(ctx, 'kessi', K.x + wig, y - 14, { seed: 31, scale: sc, squash: sq, pose: { lid: st.kettlePending ? fill : 0 } });
  pline([[K.x - 76, y - 14], [K.x - 76, y - 124], [K.x, y - 124], [K.x, y - 108 * sc]], dark, 3, 3330);
}
function drawGauge() {
  // the kettle's daily capacity: one ring per can it takes today, filled when poured
  const st = S.st, G = lay().alp.gauge, dy = AY(), cap = E.kettleCap(st), dx = 22, x0 = G.x - (cap - 1) * dx / 2;
  for (let i = 0; i < cap; i++) {
    const x = x0 + i * dx, y = G.y + dy;
    if (i < st.kettleUsed) { ctx.fillStyle = PAL.ochre; lumpy(ctx, ell(x, y, 8, 8, 12), 3400 + i, .5); ctx.fill(); }
    else pline(ell(x, y, 8, 8, 12).concat([[x + 8, y]]), PAL.ink, 1.6, 3410 + i, 1, .8);
  }
  if (gnow - (S.vis.msgT || -1e9) < 1800 && S.vis.msg) txt(S.vis.msg.text, S.vis.msg.x, S.vis.msg.y + dy, fHand(34), PAL.red, { align: 'center', upto: clamp((gnow - S.vis.msgT) / 300, 0, 1) });
}
function drawChoice() {
  const st = S.st; if (S.phase !== 'make' || !st.kettlePending) return;
  const dy = AY(), app = clamp((gnow - (S.vis.choiceT || -1e9)) / 300, 0, 1);
  for (const c of lay().alp.choice) {
    const ok = c.id === 'mutschli' ? st.shelf.length < E.TUNE.shelfCap : st.kettlePending >= 2 && E.freeSlot(st) >= 0;
    gfill(ctx, rectPts(c.x, c.y + dy, c.w, c.h), mix(PAL.stone, PAL.ink, .42), 3500 + (c.id === 'laib' ? 1 : 0), { amp: 1, mottle: false });
    const a = ok ? 1 : .4;
    txt(c.id === 'mutschli' ? 'Mutschli' : 'Laib', c.x + c.w / 2, c.y + dy + 38, fHand(38), PAL.paper, { align: 'center', alpha: a, upto: app });
    txt(c.id === 'mutschli' ? '1 Kanne' : '2 Kannen', c.x + c.w / 2, c.y + dy + 66, fHand(26), PAL.paper, { align: 'center', alpha: a * .8, upto: app });
    if (c.id === 'laib' && E.freeSlot(st) < 0) { txt('Keller voll', c.x + c.w / 2, c.y + dy - 10, fHand(34), PAL.red, { align: 'center' }); strike(c.x + 30, c.y + dy + 28, c.w - 60, 3510, 1); }
  }
}
function drawReady() {
  const st = S.st, v = S.vis, dy = AY();
  st.ready.forEach((m, i) => { if (S.hideCans.has(m.uid) || (drag && drag.uid === m.uid && drag.moved)) return; const r = v.rec[m.uid]; if (r) drawRec(r, 'mutschli', 1, 0, dy, .8); });
  const n0 = st.ready.length;
  st.overnight.forEach((m, k) => {
    const [x, y] = readyPos(n0 + k), w = 56, h = 40, up = clamp((gnow - (v.madeT[m.uid] || -1e9)) / 300, 0, 1);
    pline([[x - w / 2, y + dy], [x - w / 2, y + dy - h * .7], [x - w * .3, y + dy - h], [x + w * .3, y + dy - h], [x + w / 2, y + dy - h * .7], [x + w / 2, y + dy]], PAL.ink, 1.5, 3450 + k, up, .7, [5, 4]);
  });
  if (st.overnight.length) { const [x, y] = readyPos(n0 + st.overnight.length - 1); txt('morgen', x + 34, y + dy - 14, fHand(26), PAL.red); }
}
function drawAlpHops() {
  const v = S.vis, dy = AY();
  for (let i = v.ahops.length - 1; i >= 0; i--) {
    const h = v.ahops[i], p = (gnow - h.t) / h.dur; if (p >= 1) { v.ahops.splice(i, 1); continue; }
    const x = lerp(h.x0, h.x1, easeInOut(p)), y = lerp(h.y0, h.y1, easeInOut(p)) - Math.sin(p * Math.PI) * h.arc;
    A.drawSprite(ctx, h.sprite, x, y + dy, { seed: A.strSeed(h.uid || 'h'), scale: h.s * (1 - p * .25) });
  }
}
function ahop(uid, sprite, from, to, s, arc) { S.vis.ahops.push({ uid, sprite, x0: from[0], y0: from[1], x1: to[0], y1: to[1], t: gnow, dur: 520, s: s || 1, arc: arc == null ? 70 : arc }); }
function cartPos() { const C = lay().alp.cart; return [C.x + 80, C.y + 54]; }
function kettleIn() { const K = lay().alp.kettle; return [K.x, K.y - 80]; }
function drawCans() {
  const st = S.st, v = S.vis, dy = AY();
  st.cans.forEach((c, i) => {
    if (S.hideCans.has(c.uid) || (drag && drag.uid === c.uid && drag.moved)) return;
    const r = v.rec[c.uid]; if (!r) return;
    drawRec(r, 'kanne', 1, 0, dy);
  });
}
function drawRec(r, sprite, variant, dx, dy, sc) {
  const land = clamp((gnow - r.landT) / 500, 0, 1), sq = land < 1 ? Math.sin(land * Math.PI) * .06 * (1 - land) * 2 : 0;
  const wig = gnow - r.wig < 300 ? Math.sin((gnow - r.wig) / 30) * 4 : 0;
  const rot = (hsh(A.strSeed(r.uid), 1, 3) - .5) * 2 * Math.PI / 180;
  A.drawSprite(ctx, sprite, r.x + wig + dx, r.y + dy, { seed: A.strSeed(r.uid), scale: sc || 1, squash: sq, rot, shadow: true, shadowW: .9, variant });
}
function drawCart() {
  const C = lay().alp.cart, dy = AY(), x = C.x, y = C.y + dy;
  const tim = mix(PAL.barn, PAL.paper, .15);
  // a handcart on the path down, and Gion's arrow
  gfill(ctx, rectPts(x + 20, y + 52, 120, 16), tim, 3601, { amp: .8, mottle: false });
  gfill(ctx, [[x + 140, y + 56], [x + 196, y + 34], [x + 198, y + 40], [x + 142, y + 66]], tim, 3602, { amp: .5, mottle: false });
  for (const wx of [x + 44, x + 116]) { ctx.fillStyle = mix(PAL.barn, PAL.ink, .3); lumpy(ctx, ell(wx, y + 78, 16, 16, 14), 3603 + wx, .6); ctx.fill(); A.dot(ctx, wx, y + 78, 3, mix(PAL.stone, PAL.paper, .2)); }
  const hot = drag && drag.uid && drag.moved && (drag.kind === 'can' || drag.kind === 'mutschli') && inRect(drag.x, drag.y, { x: C.x, y: C.y + dy, w: C.w, h: C.h });
  arrowTo(x + 150, y + 4, x + 196, y + 112, 3610, 1);
  txt('zur Hütte', x + 4, y + 30, fHand(34), PAL.red, { alpha: hot ? 1 : .9 });
  if (hot) pline([[x, y], [x + C.w, y], [x + C.w, y + C.h], [x, y + C.h], [x, y]], PAL.red, 1.6, 3620, 1, .7, [7, 6]);
}

// ---------------------------------------------------------------- the hut: board, shelf, cellar bench
const BCOLS = [['milch', 'Milch'], ['mutschli', 'Mutschli'], ['jung', 'jung'], ['halbhart', 'halb'], ['alt', 'alt']];
function drawBoard() {
  const B = lay().board, st = S.st, v = S.vis;
  A.drawSprite(ctx, 'tafel', B.x, B.y, { seed: 41 });
  A.dot(ctx, B.x + B.w / 2, B.y + 8, 3.4, mix(PAL.stone, PAL.paper, .1));
  const Ld = E.ladders(st, st.day), cw = (B.w - 20) / 5;
  BCOLS.forEach(([g, name], ci) => {
    const cx = B.x + 10 + cw * ci + cw / 2;
    if (ci < 2) txt(name, cx, B.y + 52, fHand(fitFont(name, fHand, 32, cw - 6)), PAL.paper, { align: 'center' });
    else { A.drawSprite(ctx, 'laib', cx, B.y + 40, { seed: 50 + ci, scale: .9, variant: ci - 1 }); txt(name, cx, B.y + 66, fHand(24), PAL.paper, { align: 'center', alpha: .85 }); }
    const crossed = v.cross[g] || [];
    Ld[g].forEach((p, r) => {
      const y = B.y + 108 + r * 36;
      txt(String(p), cx, y, fHand(34), PAL.paper, { align: 'center' });
      if (r < crossed.length) strike(cx - 16, y - 10, 32, 3700 + ci * 20 + r, clamp((gnow - crossed[r]) / 220, 0, 1));
    });
    if (!Ld[g].length) txt('-', cx, B.y + 108, fHand(34), PAL.paper, { align: 'center', alpha: .5 });
  });
  // the day slip pinned on the board's corner
  const sx = B.x + 12, sy = B.y - 46, kind = E.kindOf(st, st.day), tm = st.day < E.TUNE.days ? E.kindOf(st, st.day + 1) : null;
  gfill(ctx, rectPts(sx, sy, 210, 58), PAL.paper, 3790, { amp: 1, blobs: 3 });
  A.dot(ctx, sx + 105, sy + 7, 3, mix(PAL.stone, PAL.paper, .1));
  txt('TAG ' + st.day + '/' + E.TUNE.days + (kind !== 'normal' ? ' ' + KINDW[kind] : ''), sx + 10, sy + 26, fMono(16), PAL.ink);
  txt(tm ? 'MORGEN ' + (KINDW[tm] || 'NORMAL') : 'LETZTER TAG', sx + 10, sy + 48, fMono(14), PAL.ink, { alpha: .75 });
}
const KINDW = { sunday: 'SONNTAG +2', rain: 'REGEN -2', normal: '' };
function drawShelf() {
  const v = S.vis, sh = shelfModel(), L = lay();
  gfill(ctx, rectPts(L.open.x - 4, L.shelf[6].y + L.shelf[6].h - 6, L.open.w + 8, 12), mix(PAL.barn, PAL.ink, .12), 3801, { amp: .8, mottle: false });
  for (const g of v.gaps) {
    const s = L.shelf[g.i], M = A.MANIFEST[g.sprite], w = M.box[0], h = M.box[1], x = s.x + s.w / 2 - w / 2, y = s.y + s.h - 4 - h, up = clamp((gnow - g.t) / 300, 0, 1);
    pline([[x, y + h], [x, y + h * .2], [x + w * .2, y], [x + w * .8, y], [x + w, y + h * .2], [x + w, y + h]], PAL.paper, 1.8, 3810 + g.i, up, .8, [6, 6]);
  }
  sh.forEach((it, i) => {
    if (!it || (drag && drag.uid === it.uid && drag.moved)) return;
    const r = v.rec[it.uid]; if (!r) return;
    drawRec(r, it.sprite, it.variant, 0, 0);
    if (it.good === 'wheel') ageMarks(r.x, r.y, it.age, 1);
    if (it.old) txt('gestern', r.x, r.y - 56, fHand(24), PAL.red, { align: 'center' });
  });
}
function drawRackBench() {
  const L = lay(), R0 = L.rackR, v = S.vis, st = S.st;
  gfill(ctx, [[R0.x + 6, R0.y + 52], [R0.x + R0.w - 6, R0.y + 52], [R0.x + R0.w - 6, R0.y + 64], [R0.x + 6, R0.y + 64]], mix(PAL.barn, PAL.paper, .15), 3901, { amp: .8, mottle: false });
  for (const x of [R0.x + 30, R0.x + R0.w - 36]) gfill(ctx, rectPts(x, R0.y + 64, 8, 32), PAL.barn, 3902 + x, { amp: .4, mottle: false });
  txt('Keller', R0.x - 6, R0.y + 40, fHand(30), PAL.red, { align: 'right' });
  const cap = E.cellarCap(st);
  for (let s = 0; s < cap; s++) { const [x, y] = rackPos(s); pline(ell(x, y - 14, 24, 10, 14).concat([[x + 24, y - 14]]), PAL.ink, 1.2, 3910 + s, 1, .35, [5, 5]); }
  for (const w of rackModel()) {
    if (drag && drag.uid === w.uid && drag.moved) continue;
    const r = v.rec[w.uid]; if (!r) continue;
    drawRec(r, 'laib', w.variant, 0, 0, .86);
    ageMarks(r.x, r.y, w.age, .86);
  }
}
function drawHutBuilds() {
  const lv = S.st.lv.huette;
  if (lv >= 2) drawBuilt('baenkli'); if (lv >= 3) drawBuilt('wegweiser');
}
function drawBuilt(id) {
  const r = lay().builds[id], t = S.vis.builtT[id], p = t ? clamp((gnow - t) / 700, 0, 1) : 1, sq = p < 1 ? (1 - easeBack(p)) : 0;
  ctx.save(); ctx.translate(r.x + r.w / 2, r.y + r.h); ctx.scale(1 + sq * .1, Math.max(.05, easeBack(p))); ctx.translate(-r.w / 2, -r.h);
  const c = cached('build-' + id, r.w, r.h, g => drawBuild(g, id, r.w, r.h));
  ctx.drawImage(c, -8, -8, r.w + 16, r.h + 16); ctx.restore();
}
function drawChalkTake() {
  const c = lay().chalk, t = S.vis.take; if (!t) return;
  const up = clamp((gnow - t.t) / 700, 0, 1);
  txt('TAG ' + S.st.day, c.x + c.w / 2, c.y + 52, fHand(32), PAL.red, { align: 'center', upto: up * 2 });
  txt(money(t.amount), c.x + c.w / 2, c.y + 104, fHand(fitFont(money(t.amount), fHand, 34, c.w - 10)), PAL.red, { align: 'center', upto: up * 2 - 1 });
}
const LOGT = { sour: ['Milch sauer', 'Milch sauer'], back: ['Laib zurück in den Keller', 'Laibe zurück in den Keller'], kitchen: ['Mutschli in die Küche', 'Mutschli in die Küche'],
  spilled: ['Kanne verschüttet', 'Kannen verschüttet'], unsold: ['blieb liegen', 'blieben liegen'] };
function drawLog() {
  const v = S.vis, keys = Object.keys(v.log); if (!keys.length) return;
  let y = lay().logXY[1] + 30; const x = lay().logXY[0];
  for (const k of keys) { const e = v.log[k], s = e.n + ' ' + LOGT[k][e.n > 1 ? 1 : 0]; txt(s, x, y, fHand(34), PAL.red, { upto: clamp((gnow - e.t) / 400, 0, 1), rot: -.01 }); y += 36; }
}
function drawUpArrow() {
  if (S.view !== 'hut' || S.sliding || S.phase === 'day' || S.phase === 'end') return;
  const U = lay().upArrow, cx = U.x + 44;
  arrowTo(cx, U.y + U.h - 10, cx + 4, U.y + 10, 3950, 1);
  txt('Alp', cx + 22, U.y + 70, fHand(38), PAL.red);
}
function logAdd(k, n) { const v = S.vis; v.log[k] = v.log[k] || { n: 0, t: gnow }; v.log[k].n += n || 1; }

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
  if (!ev && !end && S.view === 'hut' && !S.sliding) return;
  ctx.save(); ctx.globalAlpha = .5; ctx.fillStyle = PAL.shade; lumpy(ctx, rectPts(s.x + 5, s.y + 6, s.w, s.h), 1010, 1); ctx.fill(); ctx.restore();
  gfill(ctx, rectPts(s.x, s.y, s.w, s.h), PAL.paper, 1011, { amp: 1.2, blobs: 4 });
  if (ev || end) {
    const label = end ? 'NOCHMAL >' : st.day >= E.TUNE.days ? 'ALPABZUG >' : 'MORGEN >';
    txt(label, s.x + s.w / 2, s.y + 52, fMono(fitFont(label, fMono, 28, s.w - 20)), PAL.ink, { align: 'center', upto: clamp((gnow - (S.vis.eveT || 0)) / 400, 0, 1) });
    if (!end) txt('TAG ' + st.day + ' FERTIG', s.x + s.w / 2, s.y + s.h - 14, fMono(13), PAL.ink, { align: 'center', alpha: .7 });
    return;
  }
  const kind = E.kindOf(st, st.day);
  txt('TAG ' + st.day + '/' + E.TUNE.days, s.x + 14, s.y + 36, fMono(24), PAL.ink);
  // Gion's pencil under the slip: the mark to beat, and a new order at the hut
  txtA('Ätti: ' + money(E.TUNE.target), s.x + s.w - 8, s.y + s.h + 34, 30, PAL.red, { align: 'right' });
  if (S.vis.newOrder === st.day) txt('neue Bestellung an der Hütte', s.x + s.w - 8, s.y + s.h + 66, fHand(28), PAL.red, { align: 'right' });
  if (kind !== 'normal') txt(KINDW[kind], s.x + 14, s.y + 64, fMono(16), PAL.ink);
  const tm = st.day < E.TUNE.days ? E.kindOf(st, st.day + 1) : null;
  if (tm && tm !== 'normal') txt('MORGEN ' + KINDW[tm], s.x + 14, s.y + 86, fMono(13), PAL.ink, { alpha: .75 });
}
