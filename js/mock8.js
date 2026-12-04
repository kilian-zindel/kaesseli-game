/* Kässeli client: js/mock8.js
 * Owns: ?mock=v8 (bible-v8 §I + §J): the v8 art mockup as static, hand-placed scenes. No econ changes: the garden (tree, hens, nest, oven) is mock state in S.vis.g8.
 *   scene 1 alp day (oven loaded milk + egg + apple: 3 dots, Apfelwähe tag, Kessi tags beside it), 3 alp night (furnace), 4 alp evening (ghost labels),
 *   5 hut open (bakes on the shelf, HOFLADEN board), 6 sprite sheet at 3x, 7 alp day: milk + egg loaded, "No apples: shake the tree". (2 = tree B, dropped by §J.)
 *   &apple=mix|red (§K, §L): the half-red apple (default) or the flag-red one. &tree=1..4 (§L): the v2 tree scaled 1.1..1.4 and lifted (3 = default; 0 = v2).
 *   &mstyle=1..4 (§L, read by layers.js): four renderings of the default Lenzerhorn.
 *   Inert in normal play: every hook is behind MOCK8 (core.js).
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
  Al.roost = [[160, 724], [192, 719], [224, 726]]; // v8 mock pass 2: a tight cluster, Fini on the nest
  L.builds.ofen = { x: 518, y: 644 };
}
const mockEN = () => LANG() === 'en';
// the evening: the oven and a hen as buys (they replace the fridge), the hay label below the stack
function mockGhosts(out) {
  const g8 = S.vis && S.vis.g8; if (!g8) return;
  if (!g8.oven.owned) out.push({ id: 'ofen', label: mockEN() ? 'Milk + egg: Zopf' : 'Milch + Ei: Zopf', ps: (mockEN() ? 'Oven ' : 'Ofen ') + '40.-', cost: 40, chk: { ok: true }, hit: { x: 470, y: 560, w: 100, h: 92 }, px: 512, py: 558, w: 140 });
  if (g8.hens.length < 3) { const nm = ['Rosa', 'Fini', 'Gret'][g8.hens.length]; out.push({ id: 'huhn', label: mockEN() ? 'Hen' : 'Huhn', ps: nm + ' 8.-', cost: 8, chk: { ok: true }, hit: { x: 260, y: 642, w: 150, h: 120 }, px: 335, py: 706 }); }
  const h = out.find(g => g.id === 'heu'); if (h) h.py = 886;
  // v8 mock: the Kessi tag sits up over the lean-to roof, left of the tree crown; the sign upgrade is gone (§J)
  const k = out.find(g => g.id === 'kessi'); if (k) { k.px = 650; k.py = 474; }
  for (let i = out.length - 1; i >= 0; i--) if (out[i].id === 'schild') out.splice(i, 1);
}
function mockState(sc) {
  const st = E.newRun(Q.seed != null ? Q.seed : 11);
  st.day = 10; st.phase = sc === 4 ? 'evening' : 'make'; st.cash = 214;
  Object.assign(st.lv, { kessi: 2, keller: 2, weide: 2 }); st.lv.kuehl = 0; if ('schild' in st.lv) st.lv.schild = 1; // §J: no sign on the alp
  const names = ['Bella', 'Nora'].concat(st.cowQueue.splice(0, 3)); st.cows = names.map(n => ({ name: n, paid: 0 }));
  st.hay = 9; st.kettles = [{ used: sc === 1 ? 2 : 0, pending: sc === 1 ? 2 : 0 }]; // scene 1: milk in the Kessi, so its tags show beside the oven's
  st.cans = sc === 1 || sc === 7 ? [0, 1, 2, 3].map(i => ({ uid: 'mc' + i, cow: i, made: 10 })) : [];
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
  const sc = MOCK8.scene; A.G8.setApple(QS.get('apple')); // §L: &apple=mix (default) | red, the two apple looks side by side
  if (sc === 6) return;
  devState(mockState(sc));
  const tq = QS.get('tree'), tree = MOCK8.tree || (/^[1-4]$/.test(tq || '') ? tq : tq === '0' ? 'A' : sc === 2 ? 'B' : '3'); // §L round 2: option 3 by default, &tree=0 = mock v2
  const day = sc === 1 || sc === 2 || sc === 7;
  S.vis.g8 = {
    tree, apples: sc === 4 ? 3 : 4, ground: sc === 4 || sc === 7 ? 0 : sc === 1 ? 1 : 2, eggs: sc === 3 ? 1 : sc === 4 ? 0 : sc === 7 ? 1 : 2,
    hens: sc === 4 ? [] : sc === 3
      ? [{ look: 'Gret', pose: 'roost', x: 160, y: 724, f: 1 }, { look: 'Fini', pose: 'roost', x: 192, y: 719, f: 1 }, { look: 'Rosa', pose: 'roost', x: 224, y: 726, f: -1 }]
      : [{ look: 'Rosa', pose: 'peck', frame: 1, x: 262, y: 740, f: 1 }, { look: 'Fini', pose: 'run', x: 346, y: 726, f: -1 }, { look: 'Gret', pose: 'stand', x: 414, y: 748, f: 1 }],
    oven: sc === 4 ? { owned: false } : sc === 3 ? { owned: true, lit: true, hop: { from: 1, p: .42 } }
      : sc === 7 ? { owned: true, milch: true, ei: true, recipe: 'zopf', missing: 'apfel' } : { owned: true, milch: true, ei: true, apfel: true, recipe: 'waehe' }
  };
  if (day) S.vis.mockWagon = [{ good: 'zopf', uids: ['bz1', 'bz2'], n: 2 }, { good: 'waehe', uids: ['bw1'], n: 1 }];
  if (sc === 3) { S.phase = 'night'; S.wash = .7; S.dusk = 0; }
  if (sc === 4) { S.vis.eveT = -1e9; }
  if (sc === 5) { S.view = 'hut'; S.cam = 1; S.sign = 1; S.door = 1; }
  if (sc === 1) S.vis.choiceT0 = -1e9;
  FRANK_S.nextT = 1e15; FRANK_S.act = null;
  if (day && sc !== 7) FRANK_S.act = { kind: 'stareHens', view: 'alp', x: 468, y: 752, face: -1, steps: [{ pose: 'stare', ms: 1e12, tilt: .16 }], i: 0, t: 0, walkT: 0, hide: [null, null], mouse: null, pause: 0 };
  ATTI_S.alp = sc === 3 || sc === 5 ? null : { x: 940, y: 668, spot: 'tree', path: [], face: -1, wait: 1e12, walkT: 0, k: 0 };
}
const BAKE_PRICE = { zopf: '12.-', waehe: '22.-' };
function mockDraw(layer) {
  const g8 = S.vis && S.vis.g8; if (!g8) return;
  if (layer === 'hut') { mockHofladen(); return; }
  if (S.cam >= 1) return;
  const G = A.G8, L = lay(), Al = L.alp, dy = AY(), B = L.builds.ofen, ov = g8.oven, shown = S.phase === 'make' || S.phase === 'evening';
  if (layer === 'builds') {
    if (ov.owned) G.drawOven(ctx, B.x, B.y + dy);
    else if (S.phase === 'evening') {
      G.drawOvenGhost(ctx, B.x, B.y + dy, .8);
      if (g8.hens.length < 3) G.drawHenGhost(ctx, 335, 748 + dy, .8, 1);
    }
  }
  // the tree in the builds layer (§L round 2): BEHIND the Kessi (beam, posts, chimney, smoke, cauldron, tags, gauge dots), in front of the fence
  if (layer === 'builds') {
    const T0 = Al.tree;
    G.drawTree(ctx, T0.x, T0.y + dy, { variant: g8.tree });
    G.drawTreeApples(ctx, T0.x, T0.y + dy, g8.apples, g8.tree);
    G.drawGroundApples(ctx, g8.ground, dy);
  }
  if (layer === 'yard') {
    const N = Al.nest; if (g8.hens.length || g8.eggs) G.drawNest(ctx, N.x, N.y + dy, g8.eggs);
    g8.hens.slice().sort((a, b) => a.y - b.y).forEach(h => G.drawHen(ctx, h.x, h.y + dy, { look: h.look, pose: h.pose, frame: h.frame, facing: h.f }));
  }
  // after the tree, the yard and the cans: the oven's dots, its picture tag and the learner's red-pencil note (§J draw order)
  if (layer === 'labels' && ov.owned) {
    G.drawOvenDots(ctx, B.x, B.y + dy, { milch: ov.milch, ei: ov.ei, apfel: ov.apfel });
    if (ov.recipe && shown) {
      const [tx, ty] = G.ovenTagXY(B.x, B.y + dy), [px, py] = G.drawBakeTag(ctx, tx, ty, ov.recipe);
      txt(BAKE_PRICE[ov.recipe], px, py - 5, fHand(22), PAL.red, { align: 'center', rot: -.02 });
    }
    if (ov.missing && shown) {
      const en = mockEN(), x = B.x + 4, y = B.y + dy + 66, apples = g8.apples > 0;
      const l = ov.missing === 'apfel' ? (en ? (apples ? ['No apples:', 'shake the tree'] : ['No apples yet']) : (apples ? ['Keine Äpfel:', 'schüttel den Baum'] : ['Noch keine Äpfel']))
        : ov.missing === 'ei' ? [en ? 'No eggs yet' : 'Keine Eier'] : [en ? 'No milk' : 'Keine Milch'];
      l.forEach((s2, i) => txtA(s2, x + i * 10, y + i * 30, 28, PAL.red, { align: 'center', rot: -.02 }));
    }
  }
  if (layer === 'fire' && ov.owned && ov.lit) {
    // after the night wash: the furnace light, then the mouth and its flames (the only full-colour things at night)
    ctx.save(); ctx.setTransform(DPR * scale, 0, 0, DPR * scale, DPR * offX, DPR * offY);
    const k = G.fireFrame(gnow);
    g8.hens.filter(h => h.pose === 'roost').sort((a, b) => a.y - b.y).forEach(h => { ctx.save(); ctx.globalAlpha *= .42; G.drawHen(ctx, h.x, h.y + dy, { look: h.look, pose: 'roost', facing: h.f }); ctx.restore(); });
    G.drawOvenLight(ctx, B.x, B.y + dy, k);
    G.drawOvenFire(ctx, B.x, B.y + dy, k);
    if (ov.hop) { // one ingredient on its way from its dot up into the mouth (560 ms; frozen mid-hop), lit by the fire
      const p = ov.hop.p, d = G.ovenDotPos(B.x, B.y, ov.hop.from), x = lerp(d[0] + 14, B.x, p), y = lerp(d[1] + 6, B.y - 6, p) - Math.sin(p * Math.PI) * 62;
      G.drawEgg(ctx, x, y + dy, { rot: p * 2 });
    }
    ctx.restore();
  }
}
// §J: a small painted name board on the hut's fascia (decor, not an upgrade): right of the OPEN sign, clear of it and of the order notes
function mockHofladen() {
  const o = lay().hut; if (o.wallX < 100) return; // landscape layout only
  const x = 1170, y = o.fasciaY + 18, w = 232, h = 50, wood = mix(PAL.barn, PAL.paper, .2);
  A.shadow(ctx, x + w / 2 + 4, y + h + 4, w * .5, 3, 4301);
  gfill(ctx, rectPts(x, y, w, h), wood, 4302, { amp: .8, mottle: true });
  A.plane(ctx, rectPts(x, y, w, h), rectPts(x - 4, y + h - 8, w + 8, 12), mix(wood, PAL.ink, .2), 4303);
  A.dot(ctx, x + 10, y + 10, 2, mix(PAL.barn, PAL.ink, .3)); A.dot(ctx, x + w - 10, y + 10, 2, mix(PAL.barn, PAL.ink, .3));
  txt('HOFLADEN', x + w / 2, y + 37, fHand(fitFont('HOFLADEN', fHand, 36, w - 36)), mix(PAL.paper, PAL.ochre, .12), { align: 'center', rot: -.01, alpha: .92 });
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
  G.drawApple(ctx, x0 + 90, 140, { seed: 830, scale: K, tree: true }); cap('apple (tree)', x0 + 90, 162);
  A.shadow(ctx, x0 + 190, 140, 19, 5, 7); G.drawApple(ctx, x0 + 190, 140, { seed: 851, scale: K, rot: .9 }); cap('apple (ground)', x0 + 190, 162);
  ctx.save(); ctx.translate(x0 + 360, 120); ctx.scale(K, K); G.drawNest(ctx, 0, 0, 3); ctx.restore(); cap('nest, 3 eggs', x0 + 360, 162);
  ctx.save(); ctx.translate(x0 + 560, 120); ctx.scale(K, K); G.drawNest(ctx, 0, 0, 0); ctx.restore(); cap('nest, empty', x0 + 560, 162);
  A.drawSprite(ctx, 'zopf', x0 + 100, 330, { seed: 975, scale: K }); cap('Zopf', x0 + 100, 352);
  A.drawSprite(ctx, 'waehe', x0 + 360, 330, { seed: 985, scale: K }); cap('Apfelwaehe', x0 + 360, 352);
  // the same two at 1x (the shelf) and .85 (the wagon), on the shelf plank colour
  A.gfill(ctx, [[x0 + 470, 262], [x0 + 680, 262], [x0 + 680, 344], [x0 + 470, 344]], mix(PAL.barn, PAL.paper, .26), 4091, { amp: 1, blobs: 3 });
  A.drawSprite(ctx, 'zopf', x0 + 520, 300, { seed: 975 }); A.drawSprite(ctx, 'waehe', x0 + 600, 300, { seed: 985 });
  A.drawSprite(ctx, 'zopf', x0 + 520, 334, { seed: 975, scale: .85 }); A.drawSprite(ctx, 'waehe', x0 + 600, 334, { seed: 985, scale: .85 });
  cap('1x / .85x', x0 + 575, 360);
  // the oven at 3x: owned and loaded (3 dots, Apfelwaehe tag), ghost, lit (after a night swatch: light, mouth, flames)
  const oy = 800;
  [['owned, all loaded', 0], ['ghost', 1], ['lit', 2]].forEach(([nm, k], i) => {
    const x = 230 + i * 450;
    ctx.save(); ctx.translate(x, oy); ctx.scale(K, K);
    if (k === 1) G.drawOvenGhost(ctx, 0, 0, .8);
    else if (k === 2) {
      ctx.save(); ctx.beginPath(); ctx.rect(-70, -128, 140, 152); ctx.clip(); A.gfill(ctx, rectPts(-80, 4, 160, 30), PAL.sage, 4092, { amp: 1 }); G.drawOven(ctx, 0, 0); G.drawOvenDots(ctx, 0, 0, {});
      ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .7; ctx.fillStyle = '#232E58'; ctx.fillRect(-70, -128, 140, 152); ctx.restore();
      ctx.save(); ctx.beginPath(); ctx.rect(-70, -128, 140, 152); ctx.clip(); G.drawOvenLight(ctx, 0, 0, G.fireFrame(gnow)); ctx.restore(); G.drawOvenFire(ctx, 0, 0, G.fireFrame(gnow));
    } else {
      G.drawOven(ctx, 0, 0); G.drawOvenDots(ctx, 0, 0, { milch: 1, ei: 1, apfel: 1 });
      const [px, py] = G.drawBakeTag(ctx, 92, -80, 'waehe'); txt('22.-', px, py - 5, fHand(22), PAL.red, { align: 'center', rot: -.02 });
    }
    ctx.restore(); cap('oven ' + nm, x, oy + 104);
  });
  // fire variants (line boil): mouth + flames, 3x
  [0, 1, 2].forEach(k => { const x = 1420 + k * 110; ctx.save(); ctx.translate(x, oy - 20); ctx.scale(K, K); G.drawOvenFire(ctx, 0, 0, k); ctx.restore(); cap('fire ' + (k + 1), x, oy + 34); });
  // the tree (A, towering), 5 apples, at 2x (it is big)
  const ty = 1480;
  { const x = 500; ctx.save(); ctx.translate(x, ty); ctx.scale(2, 2); G.drawTree(ctx, 0, 0, { variant: 'A' }); G.drawTreeApples(ctx, 0, 0, 5, 'A'); ctx.restore(); cap('tree, 5 apples (2x)', x, ty + 34); }
  // Frank's new poses at 3x his alp size
  A.G8.setRes(1);
  const fs = FRANK_SC.alp * K;
  [['stare', { tilt: .16, tail: 1 }], ['wiggle', { frame: 1.3 }], ['roll', {}], ['loaf', {}]].forEach(([p, o], i) => {
    const x = 1060 + (i % 2) * 380, fy2 = i < 2 ? 1380 : 1640; A.drawFrank(ctx, x, fy2, fs, Object.assign({ pose: p, facing: i === 0 ? -1 : 1, seed: 7001 }, o)); cap('Frank ' + p, x, fy2 + 24);
  });
}
