/* Kässeli client: js/garden-art.js (v8 art, bible-v8 §D). Pure drawing, no state.
 * Every new thing is cut from the same paper as the barn: flat matte gouache (gfill), mottle on, no outlines,
 * exactly one shadow plane (lower right), one flat ground shadow. Nothing bobs, nothing glows.
 * Registers sprites in KAssets.MANIFEST: tree (variant 1 = A, 2 = B), apple, egg, hen (variant = 1 + look + pose*3), zopf, waehe, ofen.
 * Exports on KAssets.G8: TREE drawTree treeApplePos drawTreeApples drawGroundApples drawHen HEN_LOOKS HEN_POSES drawNest drawEgg
 *   OVEN drawOven drawOvenGhost drawOvenSlots drawOvenFire drawOvenGlowPatch drawZopf drawWaehe drawBakeOutline
 */
(function (root) {
  'use strict';
  const A = root.KAssets, PAL = A.PAL, mix = A.mix, gfill = A.gfill, plane = A.plane, shadow = A.shadow, ell = A.ellipsePts, hsh = A.hsh, dot = A.dot;
  let RK = 1; // cache resolution boost for every sprite drawn here (the 3x sheet scales the context)
  const add = (id, box, anchor, draw) => { A.MANIFEST[id] = { id, box, anchor, src: null, img: null, draw }; };
  const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  // a dashed pencil line (the planned / not-yet-bought look of the game), on any context
  function dashed(g, pts, color, w, seed, alpha, dash, closed) {
    const lp = A.lumpyPts(closed ? pts.concat([pts[0]]) : pts, seed | 0, .55, false, 6);
    g.save(); g.strokeStyle = color; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; if (alpha != null) g.globalAlpha *= alpha; g.setLineDash(dash || [7, 6]);
    A.pathOf(g, lp, false); g.stroke(); g.restore();
  }

  // ------------------------------------------------------------ colours (PAL mixes only)
  const C = {
    trunk: mix(PAL.barn, PAL.stone, .25), trunkD: mix(PAL.barn, PAL.ink, .25),
    crown: mix(PAL.sage, PAL.ink, .32), crownD: mix(PAL.sage, PAL.ink, .46),
    apple: mix(PAL.ochre, PAL.sage, .3), cheek: mix(PAL.red, PAL.barn, .3), stalk: PAL.barn,
    straw: mix(PAL.ochre, PAL.paper, .25), strawT: mix(PAL.ochre, PAL.barn, .1),
    egg: PAL.paper, eggD: mix(PAL.paper, PAL.stone, .2),
    beak: mix(PAL.ochre, PAL.paper, .3), comb: mix(PAL.red, PAL.barn, .3), leg: mix(PAL.ochre, PAL.barn, .4),
    stone: mix(PAL.stone, PAL.paper, .3), stoneD: mix(PAL.stone, PAL.ink, .15), slab: mix(PAL.stone, PAL.ink, .2), mouth: mix(PAL.barn, PAL.ink, .5),
    log: mix(PAL.barn, PAL.ink, .4), fireB: mix(PAL.red, PAL.barn, .2), fireM: PAL.ochre, fireF: mix(PAL.ochre, PAL.paper, .45),
    crust: mix(PAL.ochre, PAL.barn, .3), braid: mix(PAL.ochre, PAL.paper, .25), crustD: mix(PAL.ochre, PAL.barn, .5),
    rim: mix(PAL.ochre, PAL.barn, .35), custard: mix(PAL.ochre, PAL.paper, .35), slice: mix(PAL.ochre, PAL.paper, .1)
  };

  // ------------------------------------------------------------ the old apple tree (ONE). Local coords: trunk base = (0, 0), alp-space offsets from §D
  // crown: three ellipses (abs (850,535) (808,556) (918,548) around the trunk base (880,652)), one fill, flat-ish wavy underside
  const TREE = { base: [880, 652], box: [256, 190], org: [134, 180], ell: [[-30, -117, 72, 50], [-72, -96, 40, 32], [38, -104, 46, 38]], clipY: -64, k: { A: 1, B: .78 },
    spots: [[-62, -70], [-30, -60], [6, -76], [40, -66], [68, -82]] };
  function crownGeom(v) {
    const k = TREE.k[v] || 1, E1 = TREE.ell[0], es = TREE.ell.map(e => [e[0], e[1], e[2] * k, e[3] * k]);
    const clipY = E1[1] + (TREE.clipY - E1[1]) * k, cx = -25, cy = E1[1] + 8 * k, pts = [], N = 84;
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a); let best = 0;
      for (const e of es) {
        const ox = (cx - e[0]) / e[2], oy = (cy - e[1]) / e[3], ux = dx / e[2], uy = dy / e[3];
        const qa = ux * ux + uy * uy, qb = 2 * (ox * ux + oy * uy), qc = ox * ox + oy * oy - 1, D = qb * qb - 4 * qa * qc;
        if (D >= 0) best = Math.max(best, (-qb + Math.sqrt(D)) / (2 * qa));
      }
      let x = cx + dx * best, y = cy + dy * best;
      const wave = clipY + Math.sin(x / 9) * 1.6 + A.jit(911, 1, x / 30) * 4; // apple crowns spread, flat underneath
      if (y > wave) y = wave;
      pts.push([x, y]);
    }
    return { pts, clipY, k };
  }
  function drawTreeBody(g, v) {
    const G = crownGeom(v);
    shadow(g, -8, 4, 74, 9, 801);
    const cp = gfill(g, G.pts, C.crown, 803 + (v === 'B' ? 7 : 0), { amp: 5, step: 14, blobs: 9 });
    // the one plane: lower right of the crown
    const py = G.clipY - 28 * G.k;
    g.save(); A.pathOf(g, cp, true); g.clip();
    g.fillStyle = C.crownD; A.lumpy(g, [[-35, G.clipY + 10], [-36, py + 22 * G.k], [-26, py + 6], [-4, py], [30, py - 4 * G.k], [70, py - 2], [110, py + 6], [110, G.clipY + 10]], 806, 2.4, 10); g.fill();
    g.restore();
    // trunk: tapered, leaning 6 px left; ONE fork; both limbs run 18 to 24 px up into the crown (drawn over it)
    const top = G.clipY - 21, tr = [[-9, 2], [9, 2], [3, -46], [0, -58], [-6, -58], [-12, -46]];
    const main = [[-6, -54], [0, -56], [4, top + 4], [1, top - 2], [-4, top + 2]];
    const limb = [[-11, -50], [-6, -54], [-25, top + 3], [-30, top - 1], [-31, top + 4]];
    gfill(g, limb, C.trunk, 811, { amp: .6, mottle: false });
    plane(g, limb, [[-9, -48], [-4, -56], [-25, top - 4], [-21, top - 4]], C.trunkD, 812);
    gfill(g, main, C.trunk, 813, { amp: .6, mottle: false });
    plane(g, main, [[-1, -50], [2, -60], [6, top], [1.6, top]], C.trunkD, 814);
    gfill(g, tr, C.trunk, 815, { amp: .8, blobs: 3 });
    plane(g, tr, [[3, 6], [12, 6], [4, -60], [-1, -60]], C.trunkD, 816);
  }
  add('tree', TREE.box, [TREE.org[0] / TREE.box[0], TREE.org[1] / TREE.box[1]], (g, s, p, v) => { g.save(); g.translate(TREE.org[0], TREE.org[1]); drawTreeBody(g, v === 2 ? 'B' : 'A'); g.restore(); });
  // (x, y) = trunk base; o: {variant 'A'|'B', sway: -1..1 (the shake: 2 frames, a small lean of the whole tree)}
  function drawTree(g, x, y, o) { o = o || {}; return A.drawSprite(g, 'tree', x, y, { res: RK, seed: 800, variant: o.variant === 'B' ? 2 : 1, rot: (o.sway || 0) * .02 }); }
  function treeApplePos(i, variant) {
    const s = TREE.spots[i], k = TREE.k[variant] || 1, c = TREE.ell[0];
    return [c[0] + (s[0] - c[0]) * k, c[1] + (s[1] - c[1]) * k + 5]; // hung half over the crown edge
  }
  function drawTreeApples(g, x, y, n, variant) { for (let i = 0; i < Math.min(5, n); i++) { const p = treeApplePos(i, variant); drawApple(g, x + p[0], y + p[1], { seed: 820 + i, rot: (hsh(i, 3, 821) - .5) * .5 }); } }

  // ------------------------------------------------------------ apple (box 12 x 11, anchor .5, 1): an old Gravensteiner, yellow green with one flat cheek
  function drawAppleBody(g, seed) {
    const body = [[6, 2.2], [8.6, 1.4], [11, 3], [11.8, 6.4], [10.4, 9.6], [6.4, 10.8], [2.2, 10], [.4, 6.6], [1.2, 3], [3.6, 1.4]];
    const bp = gfill(g, body, C.apple, seed, { amp: .3, step: 3, mottle: false, brush: false });
    g.save(); A.pathOf(g, bp, true); g.clip(); g.fillStyle = C.cheek; A.lumpy(g, [[5.4, 0], [13, 0], [13, 7.6], [9.6, 7.2], [6.6, 4.6]], seed + 1, .4, 3); g.fill(); g.restore();
    gfill(g, [[5.6, -1.6], [7.4, -1.8], [7.2, 2.4], [5.8, 2.4]], C.stalk, seed + 2, { amp: .15, mottle: false, brush: false });
  }
  add('apple', [12, 11], [.5, 1], (g, s) => drawAppleBody(g, s));
  function drawApple(g, x, y, o) { o = o || {}; if (o.ground) shadow(g, x + 1, y, 6.5, 1.8, (o.seed | 0) + 5); return A.drawSprite(g, 'apple', x, y, { res: RK, seed: o.seed || 830, rot: o.rot || 0, scale: o.scale || 1 }); }
  // apples on the grass under the tree: seeded spots in the zone x 806..900, y 660..680, each rotated 20..80 degrees
  function groundApplePos(i) { return [806 + 10 + hsh(i, 1, 840) * 74, 662 + hsh(i, 2, 840) * 16]; }
  function drawGroundApples(g, n, dy, o) {
    o = o || {};
    for (let i = 0; i < n; i++) { const p = o.pos ? o.pos(i) : groundApplePos(i), r = (20 + hsh(i, 3, 840) * 60) * Math.PI / 180 * (hsh(i, 4, 840) < .5 ? -1 : 1); drawApple(g, p[0], p[1] + (dy || 0), { ground: true, seed: 850 + i, rot: r }); }
  }

  // ------------------------------------------------------------ hens (box 36 x 30, anchor .5, 1, facing right), 3 looks x stand / peck (2 frames) / run / roost
  const HEN_LOOKS = { Rosa: 0, Fini: 1, Gret: 2 }, HEN_POSES = { stand: 0, peck1: 1, peck2: 2, run: 3, roost: 4 };
  const HEN_COL = [mix(PAL.barn, PAL.ochre, .45), mix(PAL.paper, PAL.stone, .06), mix(PAL.stone, PAL.paper, .5)];
  const HEN_BODY = [[3, 6], [9, 14], [16, 12], [24, 8], [27, 3], [31, 6], [30, 11], [33, 17], [28, 24], [16, 25], [8, 20]];
  function drawHenBody(g, seed, look, pose) {
    const col = HEN_COL[look] || HEN_COL[0], wing = mix(col, PAL.ink, .15), sd = 860 + look * 20;
    if (pose === 4) { // roost: legs hidden, sunk 6 px, head tucked in: a lump with a stub tail and a speck of comb
      const lump = [[4, 18], [9, 21], [16, 18.5], [22, 16.5], [26, 15], [29.5, 16.5], [31.5, 20], [32, 24.5], [28, 29.5], [16, 30.5], [7, 28.5], [3.5, 24]];
      const lp = gfill(g, lump, col, sd, { amp: .5, step: 4, blobs: 3 });
      if (look === 2) flecks(g, lp, sd, 4);
      plane(g, lump, [[12, 22], [20, 20.5], [27, 23.5], [30, 31], [14, 31]], wing, sd + 2);
      gfill(g, [[24.6, 15.6], [25.4, 14], [26.6, 13.4], [27.6, 14.4], [28.6, 13.8], [29.4, 15.4]], C.comb, sd + 4, { amp: .15, mottle: false, brush: false });
      return;
    }
    let P = HEN_BODY.map(p => p.slice()), hx = 0, hy = 0, rot = 0;
    if (pose === 1 || pose === 2) { hx = pose === 1 ? 1 : 2; hy = pose === 1 ? 3 : 5; [4, 5, 6].forEach(i => { P[i][0] += hx; P[i][1] += hy; }); P[3][0] += hx * .5; P[3][1] += hy * .5; }
    // legs (behind the body): two 2 px quads; run = apart
    const legs = pose === 3 ? [[17, 24, 12, 30], [22, 24, 27, 30]] : [[17, 24, 17, 30], [22, 24, 22, 30]];
    legs.forEach((l, i) => gfill(g, [[l[0] - 1, l[1]], [l[0] + 1, l[1]], [l[2] + 1, l[3]], [l[2] - 1, l[3]]], C.leg, sd + 10 + i, { amp: .1, mottle: false, brush: false }));
    g.save();
    if (pose === 3) { rot = 8 * Math.PI / 180; g.translate(19, 25); g.rotate(rot); g.translate(-19, -25); }
    const lp = gfill(g, P, col, sd, { amp: .5, step: 4, blobs: 3 });
    if (look === 2) flecks(g, lp, sd, 5);
    plane(g, P, [[12, 15], [17, 13.5], [22, 15.5], [24, 20], [18, 20.8], [14, 18.6]], wing, sd + 2); // the one wing plane
    gfill(g, [[25 + hx, 4 + hy], [25.3 + hx, 2 + hy], [26.4 + hx, 1 + hy], [27.4 + hx, 2.4 + hy], [28.3 + hx, 1 + hy], [29.4 + hx, 2.2 + hy], [30 + hx, 4.4 + hy]], C.comb, sd + 4, { amp: .15, mottle: false, brush: false });
    gfill(g, [[30.6 + hx, 8.4 + hy], [32.4 + hx, 8.4 + hy], [32.2 + hx, 11.4 + hy], [30.8 + hx, 11.2 + hy]], C.comb, sd + 5, { amp: .1, mottle: false, brush: false });
    gfill(g, [[30.4 + hx, 5.8 + hy], [35 + hx, 7 + hy], [30.6 + hx, 8.2 + hy]], C.beak, sd + 6, { amp: .08, mottle: false, brush: false });
    dot(g, 28 + hx, 6 + hy, 1.1, PAL.ink);
    g.restore();
  }
  function flecks(g, lp, sd, n) {
    g.save(); A.pathOf(g, lp, true); g.clip(); g.fillStyle = mix(PAL.stone, PAL.ink, .2);
    for (let i = 0; i < n; i++) { const x = 8 + hsh(i, 1, sd) * 20, y = 12 + hsh(i, 2, sd) * 10; A.lumpy(g, ell(x, y, 1.3, .9, 7), sd + 30 + i, .2, 2); g.fill(); }
    g.restore();
  }
  add('hen', [36, 30], [.5, 1], (g, s, p, v) => { const k = (v || 1) - 1; drawHenBody(g, s, k % 3, (k / 3) | 0); });
  // (x, y) = feet; o: {look 'Rosa'|'Fini'|'Gret', pose 'stand'|'peck'|'run'|'roost', frame 0|1 (peck), facing 1|-1, flap 0..1 (tap)}
  function drawHen(g, x, y, o) {
    o = o || {}; const look = HEN_LOOKS[o.look] != null ? HEN_LOOKS[o.look] : (o.look | 0);
    const pi = o.pose === 'peck' ? (o.frame ? 2 : 1) : HEN_POSES[o.pose] || 0;
    return A.drawSprite(g, 'hen', x, y, { res: RK, seed: 860 + look, variant: 1 + look + pi * 3, flip: o.facing < 0, shadow: true, shadowW: pi === 4 ? 1.1 : .9 });
  }

  // ------------------------------------------------------------ nest + eggs
  function drawEggBody(g, seed) {
    const e = [[5, .3], [7.4, 1.4], [9.2, 4.8], [9.8, 8.6], [8.6, 11.8], [5, 12.9], [1.4, 11.8], [.2, 8.6], [.8, 4.8], [2.6, 1.4]];
    gfill(g, e, C.egg, seed, { amp: .15, step: 2, mottle: false, brush: false });
    plane(g, e, [[6.4, 5], [11, 4], [11, 14], [3, 14], [6.8, 10]], C.eggD, seed + 1);
  }
  add('egg', [10, 13], [.5, 1], (g, s) => drawEggBody(g, s));
  function drawEgg(g, x, y, o) { o = o || {}; return A.drawSprite(g, 'egg', x, y, { res: RK, seed: o.seed || 870, rot: o.rot || 0, scale: o.scale || 1 }); }
  // (x, y) = the nest centre (190, 716); up to 3 eggs at dx -9, 0, +9
  function drawNest(g, x, y, eggs, o) {
    o = o || {};
    shadow(g, x + 3, y + 3, 27, 4, 879);
    gfill(g, ell(x, y, 24, 7, 18), C.straw, 880, { amp: .8, blobs: 3 });
    for (let i = 0; i < Math.min(3, eggs | 0); i++) drawEgg(g, x + [-9, 0, 9][i], y + 3 - (i === 1 ? 1 : 0), { seed: 871 + i, rot: (hsh(i, 1, 872) - .5) * .3 });
    // the front lip of straw over the eggs' feet, and 5 straw ticks on the rim
    gfill(g, [[x - 24, y + 1], [x - 12, y + 4.4], [x + 12, y + 4.4], [x + 24, y + 1], [x + 20, y + 6], [x, y + 7.6], [x - 20, y + 6]], C.straw, 881, { amp: .5, mottle: false });
    [[-21, -1, -.5], [-12, 5, -.2], [3, 6, .15], [14, 4.5, .4], [22, -2, .7]].forEach((t, i) => {
      g.save(); g.translate(x + t[0], y + t[1]); g.rotate(t[2]); gfill(g, rect(-.75, -3, 1.5, 6), C.strawT, 883 + i, { amp: .1, mottle: false, brush: false }); g.restore();
    });
  }

  // ------------------------------------------------------------ the Backofen (base centre (518, 644)); local coords: base centre = (0, 0)
  const OVEN = { box: [136, 116], org: [64, 110], slots: [[-42, -78], [-16, -78], [10, -78]], mouth: [0, -6], drop: { x: 450, y: 520, w: 140, h: 130 } };
  const OV = { block: rect(-54, -70, 108, 70), slab: [[-58, -78], [58, -78], [58, -68], [-58, -68]], chim: rect(30, -106, 14, 28),
    mouth: [[-22, -6], [-22, -26], [-18, -36], [-10, -42], [0, -44], [10, -42], [18, -36], [22, -26], [22, -6]] };
  function drawOvenBody(g) {
    shadow(g, 8, 1, 64, 6, 890);
    const bp = gfill(g, OV.block, C.stone, 891, { amp: 1.2, blobs: 6 });
    // 5 flat stone patches, +-6% value
    g.save(); A.pathOf(g, bp, true); g.clip();
    [[-44, -60, 18, 11], [-14, -66, 22, 9], [-48, -30, 14, 16], [28, -52, 16, 12], [26, -22, 14, 14]].forEach((s, i) => {
      g.fillStyle = i % 2 ? mix(C.stone, PAL.paper, .06) : mix(C.stone, PAL.ink, .06); A.lumpy(g, rect(s[0], s[1], s[2], s[3]), 893 + i, 1.4, 5); g.fill();
    });
    g.restore();
    plane(g, OV.block, rect(40, -76, 24, 84), C.stoneD, 899); // the one plane: the right side
    gfill(g, OV.chim, C.slab, 901, { amp: .6, mottle: false });
    gfill(g, OV.slab, C.slab, 902, { amp: .7, mottle: false });
    gfill(g, OV.mouth, C.mouth, 903, { amp: .7, mottle: false, brush: false });
  }
  add('ofen', OVEN.box, [OVEN.org[0] / OVEN.box[0], OVEN.org[1] / OVEN.box[1]], g => { g.save(); g.translate(OVEN.org[0], OVEN.org[1]); drawOvenBody(g); g.restore(); });
  function drawOven(g, x, y) { return A.drawSprite(g, 'ofen', x, y, { res: RK, seed: 890 }); }
  // before purchase: the whole oven as a dashed pencil outline
  function drawOvenGhost(g, x, y, alpha) {
    const t = p => p.map(q => [x + q[0], y + q[1]]);
    dashed(g, t([[-54, 0], [-54, -68], [-58, -68], [-58, -78], [30, -78], [30, -106], [44, -106], [44, -78], [58, -78], [58, -68], [54, -68], [54, 0], [-54, 0]]), PAL.ink, 1.6, 4071, alpha);
    dashed(g, t(OV.mouth), PAL.ink, 1.4, 4072, alpha, [5, 5]);
  }
  // the three slab spots (milk, egg, apple), feet on the slab top: dashed outlines while empty (owned, make | evening), the goods when loaded
  // s: {milch, ei, apfel} truthy = loaded; o.empty = draw the empty outlines
  function drawOvenSlots(g, x, y, s, o) {
    o = o || {}; s = s || {};
    const sp = OVEN.slots.map(p => [x + p[0], y + p[1]]);
    if (s.milch) A.drawSprite(g, 'kanne', sp[0][0], sp[0][1], { res: RK, seed: 905, scale: .45 });
    else if (o.empty !== false) { const [cx, cy] = sp[0]; dashed(g, [[cx - 7, cy], [cx - 7, cy - 14], [cx - 4, cy - 19], [cx + 4, cy - 19], [cx + 7, cy - 14], [cx + 7, cy], [cx - 7, cy]], PAL.ink, 1.2, 906, .6, [3, 3]); }
    if (s.ei) drawEgg(g, sp[1][0], sp[1][1], { seed: 907 });
    else if (o.empty !== false) { const [cx, cy] = sp[1]; dashed(g, ell(cx, cy - 6.5, 4.8, 6.4, 12), PAL.ink, 1.2, 908, .6, [3, 3], true); }
    if (s.apfel) drawApple(g, sp[2][0], sp[2][1], { seed: 909 });
    else if (o.empty !== false) { const [cx, cy] = sp[2]; dashed(g, ell(cx, cy - 5.5, 6, 5.2, 12), PAL.ink, 1.2, 910, .6, [3, 3], true); }
  }
  // the fire: 2 log stubs and three flat tongues (back, middle, front); k = 0..2, a seeded variant swapped every ~200 ms (line boil)
  function tear(cx, base, h, w, lean) { return [[cx - w / 2, base], [cx - w * .55, base - h * .3], [cx - w * .3, base - h * .62], [cx + lean, base - h], [cx + w * .28, base - h * .58], [cx + w * .55, base - h * .28], [cx + w / 2, base]]; }
  function drawOvenFire(g, x, y, k) {
    k = k | 0; const b = y - 10, j = i => (hsh(k, i, 920) - .5);
    g.save(); g.translate(x, 0);
    gfill(g, [[-17, b + 2], [-15, b - 3], [-1, b - 1], [-2, b + 3]], C.log, 921, { amp: .3, mottle: false, brush: false });
    gfill(g, [[1, b + 2], [2, b - 2], [16, b - 4], [17, b + 1]], C.log, 922, { amp: .3, mottle: false, brush: false });
    gfill(g, tear(-2 + j(1) * 3, b, 26 + j(2) * 3, 26, 3 + j(3) * 6), C.fireB, 930 + k, { amp: .9, mottle: false, brush: false });
    gfill(g, tear(1 + j(4) * 3, b + .5, 20 + j(5) * 2, 18, -3 + j(6) * 6), C.fireM, 940 + k, { amp: .7, mottle: false, brush: false });
    gfill(g, tear(-1 + j(7) * 2, b + 1, 11 + j(8) * 2, 10, 2 + j(9) * 4), C.fireF, 950 + k, { amp: .4, mottle: false, brush: false });
    g.restore();
  }
  function fireFrame(t) { const n = Math.floor(t / 200); return Math.floor(hsh(n, 1, 960) * 3 + n) % 3; } // 180..220 ms: the next variant, never the same twice
  // optional: one flat hard-edged ochre patch on the ground in front of the mouth (after the wash). Not a glow: flat, alpha .22, hard edge.
  function drawOvenGlowPatch(g, x, y) { g.save(); g.globalAlpha *= .22; g.fillStyle = PAL.ochre; A.lumpy(g, ell(x, y + 8, 34, 6, 18), 965, .6, 6); g.fill(); g.restore(); }

  // ------------------------------------------------------------ Zopf (box 70 x 30) and Apfelwähe (box 72 x 24), anchor .5, 1
  const ZOPF = [[2, 26], [6, 16], [14, 9], [26, 5], [44, 5], [56, 9], [64, 16], [68, 26], [65, 28.6], [5, 28.6]];
  function drawZopfBody(g, seed) {
    const lp = gfill(g, ZOPF, C.crust, seed, { amp: .7, step: 5, blobs: 4 });
    [[18, 14.5, 7.6, 4.6, .44], [29.5, 11.5, 8, 4.8, -.44], [41.5, 11.5, 8, 4.8, .44], [53, 14.5, 7.6, 4.6, -.44]].forEach((b, i) => {
      g.save(); g.translate(b[0], b[1]); g.rotate(b[4]); gfill(g, ell(0, 0, b[2], b[3], 14), C.braid, seed + 2 + i, { amp: .5, step: 4, mottle: false }); g.restore();
    });
    g.save(); A.pathOf(g, lp, true); g.clip(); g.fillStyle = C.crustD; A.lumpy(g, [[0, 25], [20, 24.2], [50, 24.6], [72, 24.2], [72, 32], [0, 32]], seed + 9, .6, 6); g.fill(); g.restore();
  }
  function drawWaeheBody(g, seed) {
    const top = ell(36, 10, 34, 7.5, 28), front = [], N = 14;
    for (let i = 0; i <= N; i++) { const a = Math.PI - i / N * Math.PI; front.push([36 + Math.cos(a) * 34, 10 + Math.sin(a) * 7.5]); }
    const band = front.concat(front.slice().reverse().map(p => [p[0], p[1] + 6]));
    gfill(g, band, C.rim, seed, { amp: .5, step: 4, mottle: false });
    // 6 crimp notches along the band
    for (let i = 0; i < 6; i++) { const a = Math.PI * (.12 + i * .152), cx = 36 - Math.cos(a) * 33, cy = 10 + Math.sin(a) * 7.5; gfill(g, [[cx - 1, cy + 1], [cx + 1, cy + 1], [cx + .6, cy + 5.5], [cx - .6, cy + 5.5]], mix(C.rim, PAL.ink, .2), seed + 20 + i, { amp: .1, mottle: false, brush: false }); }
    const tp = gfill(g, top, C.custard, seed + 1, { amp: .5, step: 4, blobs: 3 });
    // 7 thin apple slices: 4 on the outer arc, 3 inside; every second one with a thin red cheek on its outer edge
    g.save(); A.pathOf(g, tp, true); g.clip();
    const sl = [[.68, 3.5], [.68, 2.3], [.68, 1.1], [.68, -.1], [.3, 3.0], [.3, 1.6], [.3, .2]];
    sl.forEach((s, i) => {
      const a = s[1], r = s[0], cx = 36 + Math.cos(a) * 34 * r, cy = 10 + Math.sin(a) * 7.5 * r, tg = Math.atan2(Math.cos(a) * 7.5, -Math.sin(a) * 34);
      g.save(); g.translate(cx, cy); g.rotate(tg); g.scale(1, .75);
      gfill(g, [[-7, 0], [-3.6, -2.6], [3.6, -2.6], [7, 0], [3.4, -1], [-3.4, -1]], C.slice, seed + 3 + i, { amp: .15, step: 2, mottle: false, brush: false });
      if (i % 2 === 1) gfill(g, [[-6, -.6], [-3.4, -3], [3.4, -3], [6, -.6], [3.4, -2.2], [-3.4, -2.2]], C.cheek, seed + 12 + i, { amp: .1, step: 2, mottle: false, brush: false });
      g.restore();
    });
    g.restore();
  }
  add('zopf', [70, 30], [.5, 1], (g, s) => drawZopfBody(g, s || 975));
  add('waehe', [72, 24], [.5, 1], (g, s) => drawWaeheBody(g, s || 985));
  function drawZopf(g, x, y, sc, seed) { return A.drawSprite(g, 'zopf', x, y, { res: RK, seed: seed || 975, scale: sc || 1 }); }
  function drawWaehe(g, x, y, sc, seed) { return A.drawSprite(g, 'waehe', x, y, { res: RK, seed: seed || 985, scale: sc || 1 }); }
  // tonight's bake, planned: a dashed outline of the Zopf or the Wähe (in the oven's mouth), (x, y) = bottom centre
  function drawBakeOutline(g, good, x, y, sc, color, alpha) {
    const s = sc || 1, t = p => p.map(q => [x + (q[0] - (good === 'zopf' ? 35 : 36)) * s, y + (q[1] - (good === 'zopf' ? 30 : 24)) * s]);
    if (good === 'zopf') dashed(g, t(ZOPF.slice(0, 8)).concat(t([[66, 29], [4, 29], [2, 26]])), color || PAL.paper, 1.4, 990, alpha, [4, 4]);
    else { const top = ell(36, 10, 34, 7.5, 24), lo = []; for (let i = 0; i <= 12; i++) { const a = Math.PI - i / 12 * Math.PI; lo.push([36 + Math.cos(a) * 34, 16 + Math.sin(a) * 7.5]); }
      dashed(g, t(top), color || PAL.paper, 1.4, 991, alpha, [4, 4], true); dashed(g, t([[2, 10]].concat(lo, [[70, 10]])), color || PAL.paper, 1.4, 992, alpha, [4, 4]); }
  }

  // a hen not bought yet: her outline in dashed pencil, (x, y) = feet
  function drawHenGhost(g, x, y, alpha, facing) { const f = facing < 0 ? -1 : 1; dashed(g, HEN_BODY.map(p => [x + (p[0] - 18) * f, y + p[1] - 30]), PAL.ink, 1.4, 4073, alpha, [4, 4], true); dashed(g, [[x - 1 * f, y - 5], [x - 1 * f, y]], PAL.ink, 1.4, 4074, alpha, [2, 2]); dashed(g, [[x + 4 * f, y - 5], [x + 4 * f, y]], PAL.ink, 1.4, 4075, alpha, [2, 2]); }
  A.G8 = { setRes: k => { RK = k || 1; }, C, TREE, HEN_BODY, drawHenGhost, drawTree, treeApplePos, drawTreeApples, drawApple, groundApplePos, drawGroundApples, HEN_LOOKS, HEN_POSES, drawHen, drawNest, drawEgg,
    OVEN, drawOven, drawOvenGhost, drawOvenSlots, drawOvenFire, fireFrame, drawOvenGlowPatch, drawZopf, drawWaehe, drawBakeOutline, dashed };
})(typeof window !== 'undefined' ? window : globalThis);
