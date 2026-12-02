/* Kässeli client: js/mock8.js
 * Owns: ?mock=v8 (bible-v8 §I): the v8 art mockup as static, hand-placed scenes. No econ changes: the garden (tree, hens, nest, oven) is mock state in S.vis.g8.
 *   scene 1 alp day (tree A), 2 = 1 with tree B, 3 alp night (oven lit), 4 alp evening (ghost labels), 5 hut open (bakes on the shelf), 6 sprite sheet at 3x.
 *   &tree=b forces tree B in any scene. Inert in normal play: every hook is behind MOCK8 (core.js).
 * Exports (shared classic-script scope): mockLayout mockGhosts mockStart mockDraw mockSheet
 * Consumes events: none
 */
'use strict';
// v8 layout (bible-v8 §D), applied to lay() only in the mockup
function mockLayout(L) {
  const Al = L.alp;
  Al.hay = { x: 880, y: 806, s: .85, bw: 37, bh: 24, per: 4 };
  Al.ready = { x: 596, y: 800, w: 186 };
  Al.cans = Object.assign({}, Al.cans, { x: 230, w: 234 });
  Al.tree = { x: 880, y: 652 };
  Al.nest = { x: 190, y: 716 };
  Al.yard = { x0: 210, x1: 450, y0: 714, y1: 752 };
  Al.roost = [[204, 730], [228, 736], [252, 731]];
  L.builds.ofen = { x: 518, y: 644 };
}
const mockEN = () => LANG() === 'en';
// the evening: the oven and a hen as buys (they replace the fridge), the hay label below the stack
function mockGhosts(out) {
  const g8 = S.vis && S.vis.g8; if (!g8) return;
  if (!g8.oven.owned) out.push({ id: 'ofen', label: mockEN() ? 'Milk + egg: Zopf' : 'Milch + Ei: Zopf', ps: (mockEN() ? 'Oven ' : 'Ofen ') + '40.-', cost: 40, chk: { ok: true }, hit: { x: 450, y: 520, w: 140, h: 130 }, px: 518, py: 540, w: 140 });
  if (g8.hens.length < 3) { const nm = ['Rosa', 'Fini', 'Gret'][g8.hens.length]; out.push({ id: 'huhn', label: mockEN() ? 'Hen' : 'Huhn', ps: nm + ' 8.-', cost: 8, chk: { ok: true }, hit: { x: 260, y: 642, w: 150, h: 120 }, px: 335, py: 706 }); }
  const h = out.find(g => g.id === 'heu'); if (h) h.py = 886;
  // v8 mock: the Kessi tag moves up off the tree crown; the sign tag left, clear of the ready row (x 596+)
  const k = out.find(g => g.id === 'kessi'); if (k) { k.px = 704; k.py = 474; }
  const sg = out.find(g => g.id === 'schild'); if (sg) sg.px = 536;
}
function mockState(sc) {
  const st = E.newRun(Q.seed != null ? Q.seed : 11);
  st.day = 10; st.phase = sc === 4 ? 'evening' : 'make'; st.cash = 214;
  Object.assign(st.lv, { kessi: 2, keller: 2, weide: 2, schild: 2 }); st.lv.kuehl = 0;
  const names = ['Bella', 'Nora'].concat(st.cowQueue.splice(0, 3)); st.cows = names.map(n => ({ name: n, paid: 0 }));
  st.hay = 9; st.kettles = [{ used: 0, pending: 0 }];
  st.cans = sc === 1 || sc === 2 ? [0, 1, 2, 3].map(i => ({ uid: 'mc' + i, cow: i, made: 10 })) : [];
  st.ready = sc === 3 || sc === 5 ? [] : [0, 1, 2].map(i => ({ uid: 'mm' + i, made: 9 }));
  st.overnight = []; st.wagon = []; st.lastSales = [];
  st.cellar = [{ uid: 'mw1', age: 1, slot: 0, at: 'cellar' }, { uid: 'mw2', age: 3, slot: 1, at: 'cellar' }, { uid: 'mw3', age: 5, slot: 2, at: 'cellar' }];
  st.orders = [
    { id: 'mo1', buyer: st.buyers[0], items: [{ good: 'mutschli', uid: null, ret: null }, { good: 'jung', uid: null, ret: null }], pinned: 9, due: 12, pay: 35, trust: 0, status: 'open' },
    { id: 'mo2', buyer: st.buyers[1], items: [{ good: 'halbhart', uid: null, ret: null }, { good: 'mutschli', uid: null, ret: null }, { good: 'milch', uid: null, ret: null }], pinned: 10, due: 13, pay: 45, trust: 0, status: 'open' }
  ];
  if (sc === 5) {
    st.cellar.push({ uid: 'mw4', age: 1, slot: -1, at: 'shelf' }, { uid: 'mw5', age: 3, slot: -1, at: 'shelf' });
    st.shelf = [{ uid: 'sz', good: 'zopf', made: 10 }, { uid: 'sw', good: 'waehe', made: 10 }, { uid: 'sm', good: 'mutschli', made: 10 }, { uid: 'mw4', good: 'wheel', made: 9 }, { uid: 'mw5', good: 'wheel', made: 7 }];
  }
  return st;
}
function mockStart() {
  const sc = MOCK8.scene; if (sc === 6) return;
  devState(mockState(sc));
  const tree = MOCK8.tree || (sc === 2 ? 'B' : 'A');
  const day = sc === 1 || sc === 2;
  S.vis.g8 = {
    tree, apples: sc === 4 ? 3 : 4, ground: sc === 4 ? 0 : 2, eggs: sc === 3 ? 1 : sc === 4 ? 0 : 2,
    hens: sc === 4 ? [] : sc === 3
      ? [{ look: 'Gret', pose: 'roost', x: 204, y: 730, f: 1 }, { look: 'Fini', pose: 'roost', x: 228, y: 736, f: 1 }, { look: 'Rosa', pose: 'roost', x: 252, y: 731, f: 1 }]
      : [{ look: 'Rosa', pose: 'peck', frame: 1, x: 262, y: 740, f: 1 }, { look: 'Fini', pose: 'run', x: 346, y: 726, f: -1 }, { look: 'Gret', pose: 'stand', x: 414, y: 748, f: 1 }],
    oven: sc === 4 ? { owned: false } : sc === 3 ? { owned: true, lit: true, hop: { good: 'ei', p: .55 } } : { owned: true, milch: true, ei: true, recipe: 'zopf' }
  };
  if (day) S.vis.mockWagon = [{ good: 'zopf', uids: ['bz1', 'bz2'], n: 2 }, { good: 'waehe', uids: ['bw1'], n: 1 }];
  if (sc === 3) { S.phase = 'night'; S.wash = .7; S.dusk = 0; }
  if (sc === 4) { S.vis.eveT = -1e9; }
  if (sc === 5) { S.view = 'hut'; S.cam = 1; S.sign = 1; S.door = 1; }
  FRANK_S.nextT = 1e15; FRANK_S.act = null;
  if (day) FRANK_S.act = { kind: 'stareHens', view: 'alp', x: 468, y: 752, face: -1, steps: [{ pose: 'stare', ms: 1e12, tilt: .16 }], i: 0, t: 0, walkT: 0, hide: [null, null], mouse: null, pause: 0 };
  ATTI_S.alp = sc === 3 || sc === 5 ? null : { x: 940, y: 668, spot: 'tree', path: [], face: -1, wait: 1e12, walkT: 0, k: 0 };
}
function mockDraw(layer) {
  const g8 = S.vis && S.vis.g8; if (!g8 || S.cam >= 1) return;
  const G = A.G8, L = lay(), Al = L.alp, dy = AY(), B = L.builds.ofen, ov = g8.oven;
  if (layer === 'builds') {
    if (ov.owned) {
      G.drawOven(ctx, B.x, B.y + dy);
      const shown = S.phase === 'make' || S.phase === 'evening';
      G.drawOvenSlots(ctx, B.x, B.y + dy, { milch: ov.milch, ei: ov.ei, apfel: ov.apfel }, { empty: shown });
      if (ov.recipe && shown) {
        G.drawBakeOutline(ctx, ov.recipe, B.x, B.y + dy - 9, ov.recipe === 'zopf' ? .52 : .55, PAL.paper, .9);
        const s = ov.recipe === 'zopf' ? 'Zopf 12.-' : (mockEN() ? 'Apple tart 22.-' : 'Apfelwähe 22.-');
        txt(s, B.x + 30, B.y + dy - 150, fHand(30), PAL.red, { align: 'center', rot: -.02 });
      } else if (ov.milch && !ov.ei && shown) txt(mockEN() ? 'needs an egg' : 'fehlt: Ei', B.x + 30, B.y + dy - 150, fHand(28), PAL.red, { align: 'center', rot: -.02 });
      if (ov.hop) { // one ingredient on its way from the slab into the mouth (560 ms; frozen mid-hop in the mockup)
        const p = ov.hop.p, s0 = G.OVEN.slots[1], x = lerp(B.x + s0[0], B.x, p), y = lerp(B.y + s0[1], B.y - 14, p) - Math.sin(p * Math.PI) * 40;
        G.drawEgg(ctx, x, y + dy, { rot: p * 2 });
      }
    } else if (S.phase === 'evening') {
      G.drawOvenGhost(ctx, B.x, B.y + dy, .8);
      if (g8.hens.length < 3) G.drawHenGhost(ctx, 335, 748 + dy, .8, 1);
    }
  }
  if (layer === 'tree') {
    const T0 = Al.tree;
    G.drawTree(ctx, T0.x, T0.y + dy, { variant: g8.tree });
    G.drawTreeApples(ctx, T0.x, T0.y + dy, g8.apples, g8.tree);
    G.drawGroundApples(ctx, g8.ground, dy);
  }
  if (layer === 'yard') {
    const N = Al.nest; if (g8.hens.length || g8.eggs) G.drawNest(ctx, N.x, N.y + dy, g8.eggs);
    g8.hens.slice().sort((a, b) => a.y - b.y).forEach(h => G.drawHen(ctx, h.x, h.y + dy, { look: h.look, pose: h.pose, frame: h.frame, facing: h.f }));
  }
  if (layer === 'fire' && ov.owned && ov.lit) {
    // after the night wash: the only full-colour thing at night
    ctx.save(); ctx.setTransform(DPR * scale, 0, 0, DPR * scale, DPR * offX, DPR * offY);
    if (QS.has('patch')) G.drawOvenGlowPatch(ctx, B.x, B.y + dy);
    G.drawOvenFire(ctx, B.x, B.y + dy, G.fireFrame(gnow));
    ctx.restore();
  }
}
// scene 6: every new sprite at 3x on paper, with small mono captions
function mockSheet() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); A.setRes(DPR);
  ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .06; ctx.fillStyle = grainPat(ctx); ctx.fillRect(0, 0, W, H); ctx.restore();
  A.G8.setRes(3);
  const G = A.G8, cap = (s, x, y) => txt(s, x, y, fMono(13), PAL.ink, { align: 'center', alpha: .75 }), K = 3;
  const looks = ['Rosa', 'Fini', 'Gret'], poses = [['stand'], ['peck', 0], ['peck', 1], ['run'], ['roost']];
  looks.forEach((lk, r) => poses.forEach((p, c) => {
    const x = 90 + c * 128, y = 130 + r * 128;
    A.drawSprite(ctx, 'hen', x, y, { seed: 860 + r, scale: K, variant: 1 + r + (p[0] === 'peck' ? (p[1] ? 2 : 1) : G.HEN_POSES[p[0]]) * 3, shadow: true, shadowW: p[0] === 'roost' ? 1.1 : .9 });
    cap(lk + ' ' + p[0] + (p[0] === 'peck' ? ' ' + (p[1] + 1) : ''), x, y + 22);
  }));
  // small goods
  let x0 = 760;
  A.gfill(ctx, [[x0 - 40, 70], [x0 + 660, 66], [x0 + 664, 176], [x0 - 44, 180]], PAL.sage, 4090, { amp: 1.5, blobs: 5 });
  A.drawSprite(ctx, 'egg', x0, 140, { seed: 870, scale: K }); cap('egg', x0, 162);
  A.drawSprite(ctx, 'apple', x0 + 90, 140, { seed: 830, scale: K }); cap('apple (tree)', x0 + 90, 162);
  A.shadow(ctx, x0 + 190, 140, 19, 5, 7); A.drawSprite(ctx, 'apple', x0 + 190, 140, { seed: 851, scale: K, rot: .9 }); cap('apple (ground)', x0 + 190, 162);
  ctx.save(); ctx.translate(x0 + 360, 120); ctx.scale(K, K); G.drawNest(ctx, 0, 0, 3); ctx.restore(); cap('nest, 3 eggs', x0 + 360, 162);
  ctx.save(); ctx.translate(x0 + 560, 120); ctx.scale(K, K); G.drawNest(ctx, 0, 0, 0); ctx.restore(); cap('nest, empty', x0 + 560, 162);
  A.drawSprite(ctx, 'zopf', x0 + 130, 330, { seed: 975, scale: K }); cap('Zopf', x0 + 130, 352);
  A.drawSprite(ctx, 'waehe', x0 + 400, 330, { seed: 985, scale: K }); cap('Apfelwaehe', x0 + 400, 352);
  ctx.save(); ctx.translate(x0 + 640, 330); ctx.scale(2, 2); G.drawBakeOutline(ctx, 'zopf', 0, -14, 1, PAL.ink, .8); G.drawBakeOutline(ctx, 'waehe', 0, 0, 1, PAL.ink, .8); ctx.restore(); cap('planned (dashed)', x0 + 640, 352);
  // the oven: owned (with milk + egg and the recipe), ghost, lit (fire after a night swatch)
  const oy = 800;
  [['owned, milk + egg', 0], ['ghost', 1], ['lit', 2]].forEach(([nm, k], i) => {
    const x = 230 + i * 450;
    ctx.save(); ctx.translate(x, oy); ctx.scale(K, K);
    if (k === 2) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .7; ctx.fillStyle = '#232E58'; ctx.fillRect(-72, -122, 144, 130); ctx.restore(); }
    if (k === 1) G.drawOvenGhost(ctx, 0, 0, .8);
    else {
      if (k === 2) { ctx.save(); ctx.beginPath(); ctx.rect(-72, -122, 144, 130); ctx.clip(); G.drawOven(ctx, 0, 0); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .7; ctx.fillStyle = '#232E58'; ctx.fillRect(-72, -122, 144, 130); ctx.restore(); G.drawOvenFire(ctx, 0, 0, G.fireFrame(gnow)); }
      else { G.drawOven(ctx, 0, 0); G.drawOvenSlots(ctx, 0, 0, { milch: 1, ei: 1 }); G.drawBakeOutline(ctx, 'zopf', 0, -9, .52, PAL.paper, .9); }
    }
    ctx.restore(); cap('oven ' + nm, x, oy + 34);
  });
  // fire variants (line boil), small
  [0, 1, 2].forEach(k => { const x = 1420 + k * 110; ctx.save(); ctx.translate(x, oy - 20); ctx.scale(K, K); ctx.fillStyle = G.C.mouth; A.lumpy(ctx, [[-22, -6], [-22, -26], [-18, -36], [-10, -42], [0, -44], [10, -42], [18, -36], [22, -26], [22, -6]], 903, .7); ctx.fill(); G.drawOvenFire(ctx, 0, 0, k); ctx.restore(); cap('fire ' + (k + 1), x, oy + 34); });
  // the tree, A and B, with 5 apples hanging
  const ty = 1460;
  ['A', 'B'].forEach((v, i) => { const x = 450 + i * 820; ctx.save(); ctx.translate(x, ty); ctx.scale(K, K); G.drawTree(ctx, 0, 0, { variant: v }); G.drawTreeApples(ctx, 0, 0, 5, v); ctx.restore(); cap('tree ' + v + ', 5 apples', x, ty + 44); });
  // Frank's new poses at 3x his alp size
  A.G8.setRes(1);
  const fy = 1700, fs = FRANK_SC.alp * K;
  [['stare', { tilt: .16, tail: 1 }], ['wiggle', { frame: 1.3 }], ['roll', {}], ['loaf', {}]].forEach(([p, o], i) => {
    const x = 200 + i * 400; A.drawFrank(ctx, x, fy, fs, Object.assign({ pose: p, facing: i === 0 ? -1 : 1, seed: 7001 }, o)); cap('Frank ' + p, x, fy + 24);
  });
}
