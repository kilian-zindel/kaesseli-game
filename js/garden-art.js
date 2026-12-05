/* Kässeli client: js/garden-art.js (v8 art, bible-v8 §D + §J). Pure drawing, no state.
 * Every new thing is cut from the same paper as the barn: flat matte gouache (gfill), mottle on, no outlines,
 * exactly one shadow plane (lower right), one flat ground shadow. Nothing bobs. The one written exception (§J): the lit oven's
 * furnace light at night, built from flat hard-edged stepped shapes at falling alpha (no blur, no gradient).
 * Registers sprites in KAssets.MANIFEST: tree (variant 1 = A, 2 = B, 3..6 = options 1..4), apple, egg, hen (variant = 1 + look + pose*3), zopf, waehe, ofen, baketag (1 zopf, 2 waehe).
 * Exports on KAssets.G8: TREE drawTree treeCrownRect treeApplePos drawTreeApples drawGroundApples drawHen HEN_LOOKS HEN_POSES drawNest drawEgg
 *   OVEN drawOven drawOvenGhost ovenDotPos drawOvenDots drawBakeTag ovenTagXY drawOvenFire fireFrame drawOvenLight drawZopf drawWaehe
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
    apple: PAL.red, appleD: mix(PAL.red, PAL.ink, .28), cheek: mix(PAL.red, PAL.barn, .3), stalk: PAL.barn,
    straw: mix(PAL.ochre, PAL.paper, .25), strawT: mix(PAL.ochre, PAL.barn, .1),
    egg: PAL.paper, eggD: mix(PAL.paper, PAL.stone, .2),
    beak: mix(PAL.ochre, PAL.paper, .3), comb: mix(PAL.red, PAL.barn, .3), leg: mix(PAL.ochre, PAL.barn, .4),
    stone: mix(PAL.stone, PAL.paper, .3), stoneD: mix(PAL.stone, PAL.ink, .15), slab: mix(PAL.stone, PAL.ink, .2), mouth: mix(PAL.barn, PAL.ink, .5),
    log: mix(PAL.barn, PAL.ink, .55), fireB: PAL.red, fireM: mix(PAL.ochre, PAL.paper, .2), fireF: mix(PAL.ochre, PAL.paper, .75),
    ember: mix(PAL.red, PAL.barn, .45), warm: mix(PAL.ochre, PAL.red, .3), glowM: mix(PAL.red, PAL.ochre, .72), glowC: mix(PAL.ochre, PAL.paper, .55),
    crust: mix(PAL.ochre, PAL.barn, .3), braid: mix(PAL.ochre, PAL.paper, .25), crustD: mix(PAL.ochre, PAL.barn, .5),
    rim: mix(PAL.ochre, PAL.barn, .35), custard: mix(PAL.ochre, PAL.paper, .35), slice: mix(PAL.ochre, PAL.paper, .1)
  };

  // ------------------------------------------------------------ the old apple tree (ONE). Local coords: trunk base = (0, 0) = alp (880, 652)
  // crown: three ellipses (abs (850,535) (808,556) (918,548) around the trunk base (880,652)), one fill, flat-ish wavy underside.
  // §L: the ORIGINAL mock v2 crown (variant A = 1.35x §D's crown about its main ellipse, lifted 48 px). Bare: no branches, leaves or detail.
  // Options '1'..'4' (the mock's &tree=N; round 2: '3' is the default, 'A' = mock v2): the same tree scaled uniformly by s (crown, trunk width and fork) about the main ellipse,
  // its underside lifted `up` px above v2's (the top rises by up + the growth: 1 ~ +24, 2 ~ +44, 3 ~ +63, 4 ~ +83 px),
  // so it still hangs a little over the Kessi lean-to and the fence's left end (a bigger lift floats it off them: a lollipop). B = the old .78 §D study.
  const TREE = { base: [880, 652], box: [460, 440], org: [240, 420], ell: [[-30, -117, 72, 50], [-72, -96, 40, 32], [38, -104, 46, 38]], clipY: -64,
    opt: { A: [1, 0], 1: [1.1, 10], 2: [1.2, 16], 3: [1.3, 32], 4: [1.4, 28] }, // build half 1: option 3 nudged 10 px higher (was 22)
    // the five apple spots (fill order 1..5) as x in v2's local coords: along the flat underside, clear of the trunk and the fork
    spots: [[-112, .5], [-80, .6], [26, .55], [62, .62], [96, .5]],
    // options 1..4: apple 1 moves right of the Kessi beam's end, apple 2 between the limbs (the left lobe now sits on the beam: no room under it)
    spotsO: [[-84, .5], [-31, .6], [26, .55], [62, .62], [96, .5]],
    // §L round 3: the Kessi lean-to beam's top edge in tree-local coords (alp (540,502) -> (764,524), trunk base (880,652)); options 1..4 keep
    // their crown's lower-left edge BEAM_GAP px above it (the Kessi is drawn on top of the tree, so the crown must not reach under it)
    beam: [-340, -150, -116, -128], beamGap: 4 };
  // the lowest the crown may reach at local x (options only): above the beam, easing back to free a little past the beam's end
  function beamLimit(x) {
    const b = TREE.beam, top = b[1] + (Math.min(x, b[2]) - b[0]) * (b[3] - b[1]) / (b[2] - b[0]) - TREE.beamGap;
    return x <= b[2] ? top : top + (x - b[2]) * 2;
  }
  const tVar = v => v === 'B' ? 'B' : TREE.opt[v] ? String(v) : '3'; // §L round 2: option 3 is the default ('A' = mock v2)
  // k: crown scale vs §D, s: uniform scale vs v2, lift: px the crown is raised (scaling is about the main ellipse, so the underside stays put + up)
  function tParam(v) {
    v = tVar(v); if (v === 'B') return { k: .78, s: 1, lift: 0, tk: 1, lk: .78 };
    const o = TREE.opt[v], s = o[0], k = 1.35 * s; return { k, s, lift: 48 + 53 * (k - 1.35) + o[1], tk: 1.55 * s, lk: 1.35 };
  }
  // a point of the authored (§D) crown, moved to the variant's crown
  function tPt(p, v) { const E1 = TREE.ell[0], P = tParam(v); return [E1[0] + (p[0] - E1[0]) * P.k, E1[1] + (p[1] - E1[1]) * P.k - P.lift]; }
  const geomMemo = {};
  function crownGeom(v) {
    v = tVar(v); if (geomMemo[v]) return geomMemo[v];
    const P = tParam(v), k = P.k, es = TREE.ell.map(e => tPt(e, v).concat([e[2] * k, e[3] * k]));
    const clipY = tPt([0, TREE.clipY], v)[1], cx = tPt([-25, 0], v)[0], cy = es[0][1] + 8 * k, pts = [], N = 96;
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a); let best = 0;
      for (const e of es) {
        const ox = (cx - e[0]) / e[2], oy = (cy - e[1]) / e[3], ux = dx / e[2], uy = dy / e[3];
        const qa = ux * ux + uy * uy, qb = 2 * (ox * ux + oy * uy), qc = ox * ox + oy * oy - 1, D = qb * qb - 4 * qa * qc;
        if (D >= 0) best = Math.max(best, (-qb + Math.sqrt(D)) / (2 * qa));
      }
      let x = cx + dx * best, y = cy + dy * best;
      const wave = clipY + Math.sin(x / 11) * 2 + A.jit(911, 1, x / 34) * 5; // apple crowns spread, flat underneath
      if (y > wave) y = wave;
      pts.push([x, y]);
    }
    const seed = 803 + (v === 'B' ? 7 : 0), amp = 5 * k, step = 14 * k, beam = v !== 'A' && v !== 'B';
    // options: the left lobe tucks up above the Kessi beam: the base outline is held a lump's depth higher, then the painted (lumpy) edge is
    // clamped as a safety, so the edge stays lumpy and never dips onto the beam
    if (beam) pts.forEach(p => { p[1] = Math.min(p[1], beamLimit(p[0]) - amp * .6); });
    let lp = A.lumpyPts(pts, seed, amp, true, step);
    if (beam) lp = lp.map(p => [p[0], Math.min(p[1], beamLimit(p[0]))]);
    // the outline gfill will actually paint (drawn with amp 0 from lp): the apples tuck under its real edge
    return (geomMemo[v] = { pts, clipY, k, s: P.s, tk: P.tk, lk: P.lk, seed, amp, step, lp });
  }
  function drawTreeBody(g, v) {
    const G = crownGeom(v), tk = G.tk, s = G.s, X = p => p.map(q => [q[0] * tk, q[1] * (q[2] ? 1 : s)]);
    shadow(g, -6 * s, 4, 74 * tk * 1.15, 10 * s, 801);
    // the crown, then the trunk and its fork over it: the limbs show inside the crown's lower edge (what makes it an apple tree).
    // Points flagged [x, y, 1] are crown-relative (not scaled again in y).
    const top = G.clipY - 32 * s, tr = X([[-9, 2], [9, 2], [3, -50], [0, -64], [-6, -64], [-12, -50]]);
    const main = X([[-6, -60], [0, -62], [4, top + 4, 1], [1, top - 2, 1], [-4, top + 2, 1]]);
    const lx = -22 * G.lk, limb = X([[-11, -54], [-6, -60], [lx + 4, top + 3, 1], [lx - 1, top - 1, 1], [lx - 3, top + 4, 1]]);
    const trunk = () => {
      gfill(g, limb, C.trunk, 811, { amp: .6, mottle: false });
      plane(g, limb, X([[-9, -52], [-4, -62], [lx + 4, top - 4, 1], [lx + 8, top - 4, 1]]), C.trunkD, 812);
      gfill(g, main, C.trunk, 813, { amp: .6, mottle: false });
      plane(g, main, X([[-1, -54], [2, -66], [6, top, 1], [1.6, top, 1]]), C.trunkD, 814);
      gfill(g, tr, C.trunk, 815, { amp: .8, blobs: 3 });
      plane(g, tr, X([[3, 6], [12, 6], [4, -66], [-1, -66]]), C.trunkD, 816);
    };
    const cp = gfill(g, G.lp, C.crown, G.seed, { amp: 0, step: G.step, blobs: 11 }); // G.lp: the lumpy outline, precomputed (amp 0 adds none)
    // the one plane: lower right of the crown
    const py = G.clipY - 28 * G.k, kx = x => -30 + (x + 30) * G.k;
    g.save(); A.pathOf(g, cp, true); g.clip();
    g.fillStyle = C.crownD; A.lumpy(g, [[kx(-35), G.clipY + 12], [kx(-36), py + 22 * G.k], [kx(-26), py + 6], [kx(-4), py], [kx(30), py - 4 * G.k], [kx(70), py - 2], [kx(110), py + 6], [kx(110), G.clipY + 12]], 806, 2.4 * G.k, 10); g.fill();
    g.restore();
    trunk();
  }
  // v8.1 (§N): the tree's painted shape for hit tests, local coords (trunk base = 0,0): the crown's lumpy outline + trunk, main limb, side limb
  const shapeMemo = {};
  function treeShape(v) {
    v = tVar(v); if (shapeMemo[v]) return shapeMemo[v];
    const G = crownGeom(v), tk = G.tk, s = G.s, X = p => p.map(q => [q[0] * tk, q[1] * (q[2] ? 1 : s)]), top = G.clipY - 32 * s, lx = -22 * G.lk;
    const parts = [X([[-9, 2], [9, 2], [3, -50], [0, -64], [-6, -64], [-12, -50]]), X([[-6, -60], [0, -62], [4, top + 4, 1], [1, top - 2, 1], [-4, top + 2, 1]]),
      X([[-11, -54], [-6, -60], [lx + 4, top + 3, 1], [lx - 1, top - 1, 1], [lx - 3, top + 4, 1]])];
    return (shapeMemo[v] = { crown: G.lp, parts });
  }
  function inPoly(P, x, y) { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
  // (px, py) relative to the trunk base: on the painted crown, the trunk or a limb (pad: px of slack outward for the trunk parts, which are thin)
  function treeHit(px, py, v, pad) {
    const S0 = treeShape(v); if (inPoly(S0.crown, px, py)) return true;
    pad = pad || 0; return S0.parts.some(P => inPoly(P, px, py) || (pad && (inPoly(P, px - pad, py) || inPoly(P, px + pad, py))));
  }
  // sprite variant: 1 = A (v2), 2 = B, 3..6 = options 1..4
  const TV = { A: 1, B: 2, 1: 3, 2: 4, 3: 5, 4: 6 }, VT = ['A', 'A', 'B', '1', '2', '3', '4'];
  add('tree', TREE.box, [TREE.org[0] / TREE.box[0], TREE.org[1] / TREE.box[1]], (g, s, p, v) => { g.save(); g.translate(TREE.org[0], TREE.org[1]); drawTreeBody(g, VT[v] || 'A'); g.restore(); });
  // (x, y) = trunk base; o: {variant 'A'|'B'|'1'..'4', sway: -1..1 (the shake: 2 frames, a small lean of the whole tree)}
  function drawTree(g, x, y, o) { o = o || {}; return A.drawSprite(g, 'tree', x, y, { res: RK, seed: 800, variant: TV[tVar(o.variant)], rot: (o.sway || 0) * .02 }); }
  // the crown's box in alp space, (x, y) = trunk base (label checks)
  function treeCrownRect(x, y, v) { const P = crownGeom(v).lp, xs = P.map(p => p[0]), ys = P.map(p => p[1]); return { x: x + Math.min(...xs), y: y + Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; }
  // the lowest point of the painted crown edge at local x
  function crownEdgeY(x, v) {
    const P = crownGeom(v).lp; let best = -1e9;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) best = Math.max(best, a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]));
    }
    return best;
  }
  const APPLE_H = 11, TREE_APPLE_SC = 1.15;
  // §K: apples hang under the crown, only on green, each half to two-thirds hidden by the crown's lumpy edge: the spot's anchor (bottom centre)
  function treeApplePos(i, variant) {
    const v = tVar(variant), sp = (v === 'A' || v === 'B' ? TREE.spots : TREE.spotsO)[i], x = v === 'B' ? sp[0] * .6 : -30 + (sp[0] + 30) * tParam(v).s;
    return [x, crownEdgeY(x, v) + APPLE_H * TREE_APPLE_SC * (1 - sp[1])];
  }
  // the apples first, then the tree once more, clipped to a small box round each apple: the crown's own lumpy edge (with its plane
  // and mottle, exactly as painted) covers the top of each apple, so it peeks out from under the green. sway: as drawTree's.
  // pop (optional, v8 half 2: a new apple at dawn): {i, k} = apple i drawn at scale k (0..1, about its hanging point)
  function drawTreeApples(g, x, y, n, variant, sway, pop) {
    n = Math.min(5, n | 0); if (!n) return;
    const v = tVar(variant), ps = [];
    g.save(); g.translate(x, y); if (sway) g.rotate(sway * .02);
    for (let i = 0; i < n; i++) { const p = treeApplePos(i, v); ps.push(p); const pk = pop && pop.i === i ? Math.max(0, pop.k) : 1; if (pk > 0) drawApple(g, p[0], p[1] - APPLE_H * TREE_APPLE_SC * (1 - pk) * .5, { seed: 820 + i, rot: (hsh(i, 3, 821) - .5) * .4, scale: TREE_APPLE_SC * pk, tree: true }); }
    g.beginPath(); ps.forEach(p => g.rect(p[0] - 11, p[1] - 24, 22, 26)); g.clip();
    drawTree(g, 0, 0, { variant: v });
    g.restore();
  }

  // ------------------------------------------------------------ apple (box 12 x 11, anchor .5, 1)
  // §J: Swiss-flag red (PAL.red, as the flag) with one small darker plane lower right. §K: a second look, the §D old apple
  // ('mix': yellow-orange with a flat red cheek on its right ~40%), picked by setApple ('mix' default per §L | 'red'; the mock reads &apple=).
  // No stalk while on the tree (§K); the stalk stays on the ground and in hands. Sprite variant = 1 + (mix ? 1 : 0) + (no stalk ? 2 : 0).
  let APPLE_LOOK = 'mix'; // §L: half red is the default
  const AL = { mixBase: mix(PAL.ochre, PAL.sage, .14), mixD: mix(mix(PAL.ochre, PAL.sage, .14), PAL.barn, .3) };
  function drawAppleBody(g, seed, variant) {
    const vv = (variant || 1) - 1, isMix = vv % 2 === 1, stalk = vv < 2;
    const body = [[6, 2.2], [8.6, 1.4], [11, 3], [11.8, 6.4], [10.4, 9.6], [6.4, 10.8], [2.2, 10], [.4, 6.6], [1.2, 3], [3.6, 1.4]];
    const bp = gfill(g, body, isMix ? AL.mixBase : C.apple, seed, { amp: .3, step: 3, mottle: false, brush: false });
    g.save(); A.pathOf(g, bp, true); g.clip();
    if (isMix) { g.fillStyle = C.cheek; A.lumpy(g, ell(11.2, 5.6, 5, 6.6, 12), seed + 3, .5, 3); g.fill(); } // the sun side: right ~40%, top to bottom, so it still shows under the crown
    g.fillStyle = isMix ? AL.mixD : C.appleD; A.lumpy(g, [[13, 4.6], [13, 13], [3.6, 13], [5.4, 10.2], [9.4, 8.6]], seed + 1, .4, 3);
    if (isMix) g.globalAlpha = .55; g.fill(); g.restore();
    if (stalk) gfill(g, [[5.6, -1.6], [7.4, -1.8], [7.2, 2.4], [5.8, 2.4]], C.stalk, seed + 2, { amp: .15, mottle: false, brush: false });
  }
  add('apple', [12, 11], [.5, 1], (g, s, p, v) => drawAppleBody(g, s, v));
  const appleVariant = tree => 1 + (APPLE_LOOK === 'mix' ? 1 : 0) + (tree ? 2 : 0);
  function drawApple(g, x, y, o) { o = o || {}; if (o.ground) shadow(g, x + 1, y, 6.5, 1.8, (o.seed | 0) + 5); return A.drawSprite(g, 'apple', x, y, { res: RK, seed: o.seed || 830, rot: o.rot || 0, scale: o.scale || 1, variant: appleVariant(o.tree) }); }
  // apples on the grass under the tree: seeded spots in the zone x 806..900, y 660..680, each rotated 20..80 degrees
  function groundApplePos(i) { return [806 + 10 + hsh(i, 1, 840) * 74, 662 + hsh(i, 2, 840) * 16]; }
  function drawGroundApples(g, n, dy, o) {
    o = o || {};
    for (let i = 0; i < n; i++) { const p = o.pos ? o.pos(i) : groundApplePos(i), r = (20 + hsh(i, 3, 840) * 60) * Math.PI / 180 * (hsh(i, 4, 840) < .5 ? -1 : 1); drawApple(g, p[0], p[1] + (dy || 0), { ground: true, seed: 850 + i, rot: r }); }
  }

  // ------------------------------------------------------------ hens (box 36 x 30, anchor .5, 1, facing right), 3 looks x stand / peck (2 frames) / run / roost
  const HEN_LOOKS = { Rosa: 0, Fini: 1, Gret: 2 }, HEN_POSES = { stand: 0, peck1: 1, peck2: 2, run: 3, roost: 4, step: 5 }; // step (v8 half 2): the walk's second frame, legs apart, body as stand
  const HEN_COL = [mix(PAL.barn, PAL.ochre, .45), mix(PAL.paper, PAL.stone, .06), mix(PAL.stone, PAL.paper, .5)];
  const HEN_BODY = [[3, 6], [9, 14], [16, 12], [24, 8], [27, 3], [31, 6], [30, 11], [33, 17], [28, 24], [16, 25], [8, 20]];
  function drawHenBody(g, seed, look, pose) {
    const col = HEN_COL[look] || HEN_COL[0], wing = mix(col, PAL.ink, .15), sd = 860 + look * 20;
    if (pose === 4) { // roost: a sitting hen, legs hidden, head tucked down against the breast: tail wedge up, comb bumps on top, eye shut
      const body = [[2, 11], [8, 18.5], [14, 16.5], [21, 15], [25, 12], [28.5, 10.4], [32, 12], [33.6, 16.5], [32.6, 21], [33.4, 25.6], [29, 29.6], [16, 30.4], [7, 29], [3.6, 24.5], [5, 19.5]];
      const lp = gfill(g, body, col, sd, { amp: .4, step: 4, blobs: 3 });
      if (look === 2) flecks(g, lp, sd, 4);
      plane(g, body, [[10, 21], [17, 19.2], [24, 20.5], [28, 25], [27, 31], [10, 31]], wing, sd + 2); // the folded wing, the one plane
      gfill(g, [[25.6, 11.6], [26.2, 9.4], [27.4, 8.4], [28.4, 9.6], [29.4, 8.2], [30.6, 9.4], [31.4, 11.4]], C.comb, sd + 4, { amp: .12, mottle: false, brush: false });
      gfill(g, [[32.4, 15.6], [34.6, 16.6], [32.6, 17.6]], C.beak, sd + 6, { amp: .05, mottle: false, brush: false });
      g.save(); g.strokeStyle = PAL.ink; g.lineWidth = 1; g.lineCap = 'round'; g.beginPath(); g.moveTo(28.4, 13.6); g.quadraticCurveTo(29.6, 14.6, 30.8, 13.6); g.stroke(); g.restore();
      return;
    }
    let P = HEN_BODY.map(p => p.slice()), hx = 0, hy = 0, rot = 0;
    if (pose === 1 || pose === 2) { hx = pose === 1 ? 1 : 2; hy = pose === 1 ? 3 : 5; [4, 5, 6].forEach(i => { P[i][0] += hx; P[i][1] += hy; }); P[3][0] += hx * .5; P[3][1] += hy * .5; }
    // legs (behind the body): two 2 px quads; run = apart
    const legs = pose === 3 ? [[17, 24, 12, 30], [22, 24, 27, 30]] : pose === 5 ? [[17, 24, 14, 30], [22, 24, 25, 30]] : [[17, 24, 17, 30], [22, 24, 22, 30]];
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

  // ------------------------------------------------------------ the Backofen (base centre (518, 644)); local coords: base centre = (0, 0), authored at §D size.
  // v8 §J: drawn at OVEN.s = .7 (body ~76 x 50 + slab + chimney). Every alp-space number below is already scaled.
  const OVEN = { s: .7, box: [136, 116], org: [64, 110], mouth: [0, -6], drop: { x: 470, y: 560, w: 100, h: 92 },
    dots: { dy: 26, dx: 22, r: 8 }, tag: { dx: -8, y: -170, sc: .74 } };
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
  function drawOven(g, x, y) { return A.drawSprite(g, 'ofen', x, y, { res: RK, seed: 890, scale: OVEN.s }); }
  // before purchase: the whole oven as a dashed pencil outline
  function drawOvenGhost(g, x, y, alpha) {
    const k = OVEN.s, t = p => p.map(q => [x + q[0] * k, y + q[1] * k]);
    dashed(g, t([[-54, 0], [-54, -68], [-58, -68], [-58, -78], [30, -78], [30, -106], [44, -106], [44, -78], [58, -78], [58, -68], [54, -68], [54, 0], [-54, 0]]), PAL.ink, 1.6, 4071, alpha);
    dashed(g, t(OV.mouth), PAL.ink, 1.4, 4072, alpha, [5, 5]);
  }
  // the three dots under the oven (milk, egg, apple), the Kessi gauge's style: an ink ring while empty, a flat ochre disc once loaded.
  // A tiny pencil glyph inside says which is which (a can, an egg, an apple): faint while empty, dark on the disc.
  function ovenDotPos(x, y, i) { const D = OVEN.dots; return [x + (i - 1) * D.dx, y + D.dy]; }
  function drawOvenDots(g, x, y, s) {
    s = s || {}; const D = OVEN.dots;
    ['milch', 'ei', 'apfel'].forEach((k, i) => {
      const [cx, cy] = ovenDotPos(x, y, i), on = !!s[k];
      if (on) { g.fillStyle = PAL.ochre; A.lumpy(g, ell(cx, cy, D.r, D.r, 12), 3400 + i, .5); g.fill(); }
      else { const lp = A.lumpyPts(ell(cx, cy, D.r, D.r, 12).concat([[cx + D.r, cy]]), 3410 + i, .55, false, 6); g.save(); g.strokeStyle = PAL.ink; g.globalAlpha *= .8; g.lineWidth = 1.6; g.lineJoin = 'round'; A.pathOf(g, lp, false); g.stroke(); g.restore(); }
      g.save(); g.strokeStyle = g.fillStyle = on ? mix(PAL.ochre, PAL.barn, .6) : PAL.ink; g.globalAlpha *= on ? .9 : .4; g.lineWidth = 1.2; g.lineJoin = g.lineCap = 'round';
      g.beginPath();
      if (k === 'milch') { g.moveTo(cx - 2.6, cy + 4); g.lineTo(cx - 2.6, cy - 1); g.lineTo(cx - 1.2, cy - 3.2); g.lineTo(cx - 1.2, cy - 4.4); g.lineTo(cx + 1.2, cy - 4.4); g.lineTo(cx + 1.2, cy - 3.2); g.lineTo(cx + 2.6, cy - 1); g.lineTo(cx + 2.6, cy + 4); g.closePath(); }
      else if (k === 'ei') g.ellipse(cx, cy + .4, 2.7, 3.7, 0, 0, Math.PI * 2);
      else { g.ellipse(cx, cy + 1, 3.3, 3, 0, 0, Math.PI * 2); g.moveTo(cx, cy - 2); g.lineTo(cx + .8, cy - 4.4); }
      g.stroke(); g.restore();
    });
  }
  // tonight's bake as a picture tag, the Kessi tags' card (A.drawTagBase): the bake on it, its price written below by the client (fonts)
  add('baketag', [100, 100], [.5, .04], (g, s, p, v) => {
    A.drawTagBase(g, s);
    g.save();
    if (v === 2) { g.translate(14, 24); drawWaeheBody(g, 985); } else { g.translate(14, 34); drawZopfBody(g, 975); }
    g.restore();
  });
  // (x, y) = the hole (top centre); returns where the price goes
  function drawBakeTag(g, x, y, good, sc) { sc = sc || OVEN.tag.sc; A.drawSprite(g, 'baketag', x, y, { res: RK, seed: 6640, scale: sc, variant: good === 'waehe' ? 2 : 1 }); return [x, y + 88 * sc]; }
  function ovenTagXY(x, y) { return [x + OVEN.tag.dx, y + OVEN.tag.y]; }

  // ---- the fire (night). Local coords at §D size, drawn at OVEN.s.
  function tear(cx, base, h, w, lean) { return [[cx - w / 2, base], [cx - w * .55, base - h * .3], [cx - w * .3, base - h * .62], [cx + lean, base - h], [cx + w * .28, base - h * .58], [cx + w * .55, base - h * .28], [cx + w / 2, base]]; }
  const insetArch = (d) => OV.mouth.map(p => [p[0] === 0 ? 0 : p[0] - Math.sign(p[0]) * d, p[1] === -6 ? -6 : p[1] + d * (p[1] < -30 ? 1 : .6)]);
  const outArch = (d) => OV.mouth.map(p => [p[0] + Math.sign(p[0]) * d, p[1] === -6 ? 2 : p[1] - d]);
  // a lit furnace: a bright mouth (deep ember rim, orange, a pale core low down), 2 log stubs, three flat tongues swapped every ~200 ms (line boil)
  function drawOvenFire(g, x, y, k) {
    k = k | 0; const j = i => (hsh(k, i, 920) - .5), b = -10;
    g.save(); g.translate(x, y); g.scale(OVEN.s, OVEN.s);
    gfill(g, OV.mouth, C.ember, 903, { amp: .7, mottle: false, brush: false });
    gfill(g, insetArch(4), C.glowM, 904 + k, { amp: .8, mottle: false, brush: false });
    gfill(g, [[-15, -6], [-14, -14], [-8, -19 - j(11) * 3], [0, -21], [8, -19 + j(12) * 3], [14, -14], [15, -6]], C.glowC, 912 + k, { amp: .8, mottle: false, brush: false });
    gfill(g, tear(-2 + j(1) * 3, b + 1, 30 + j(2) * 4, 30, 3 + j(3) * 6), C.fireB, 930 + k, { amp: .9, mottle: false, brush: false });
    gfill(g, tear(2 + j(4) * 3, b + 1.5, 23 + j(5) * 3, 20, -3 + j(6) * 6), C.fireM, 940 + k, { amp: .7, mottle: false, brush: false });
    gfill(g, tear(-1 + j(7) * 2, b + 2, 13 + j(8) * 2, 11, 2 + j(9) * 4), C.fireF, 950 + k, { amp: .4, mottle: false, brush: false });
    gfill(g, [[-19, -4], [-17, -10], [-1, -8], [-2, -3]], C.log, 921, { amp: .3, mottle: false, brush: false });
    gfill(g, [[1, -3], [2, -9], [18, -11], [19, -5]], C.log, 922, { amp: .3, mottle: false, brush: false });
    g.restore();
  }
  function fireFrame(t) { const n = Math.floor(t / 200); return Math.floor(hsh(n, 1, 960) * 3 + n) % 3; } // 180..220 ms: the next variant, never the same twice
  // the furnace's light (after the night wash): paper-cut light, flat hard-edged stepped shapes in ochre at falling alpha. No blur, no gradient.
  // 1) a pool on the grass in front of the mouth (3 steps), 2) a lit apron on the oven face around the mouth (3 steps, clipped to the block),
  // 3) the slab's front lip and the chimney foot catch a little. Each step's edge and alpha move with the flame variant k (a gentle flicker).
  function drawOvenLight(g, x, y, k) {
    k = k | 0; const f = i => (hsh(k, i, 970) - .5);
    g.save(); g.fillStyle = PAL.ochre;
    [[176, 30, .1], [126, 21, .15], [84, 14, .2], [46, 8, .28]].forEach((p, i) => {
      g.save(); g.fillStyle = i < 2 ? C.warm : PAL.ochre; g.globalAlpha *= p[2] + f(i) * .03; A.lumpy(g, ell(x + 3, y + 8, p[0] + f(i + 4) * 5, p[1] + f(i + 7) * 1.4, 26), 965 + i * 3 + k, 1.4, 6); g.fill(); g.restore();
    });
    // the barn's stone corner just left of the oven catches it: two flat stepped quads on its base wall (alp space, oven at 518,644)
    [[[x - 40, y - 44], [x - 40, y], [x - 84, y], [x - 84, y - 30]], [[x - 40, y - 44], [x - 40, y], [x - 62, y], [x - 62, y - 38]]].forEach((q, i) => {
      g.save(); g.fillStyle = PAL.ochre; g.globalAlpha *= [.13, .16][i] + f(i + 20) * .02; A.lumpy(g, q, 985 + i + k, .8, 6); g.fill(); g.restore();
    });
    g.save(); g.translate(x, y); g.scale(OVEN.s, OVEN.s);
    A.pathOf(g, A.lumpyPts(OV.block, 891, 1.2, true, 6), true); g.clip();
    [[40, .24], [26, .34], [13, .46]].forEach((p, i) => { g.save(); g.globalAlpha *= p[1] + f(i + 10) * .03; A.lumpy(g, outArch(p[0] + f(i + 13) * 2.5), 975 + i * 3 + k, 1.2, 6); g.fill(); g.restore(); });
    g.restore();
    g.restore();
  }

  // ------------------------------------------------------------ Zopf (box 72 x 36) and Apfelwähe (box 74 x 36), anchor .5, 1. v8 §J: cuter, chunkier, true to life
  // Zopf: a Swiss Butterzopf seen from the side: a plump loaf of fat lobes in two offset rows (the plaits crossing), diagonal creases between them
  // (the dark under-colour showing through), tucked tapered ends; deep golden egg-washed crust, a flat pale sheen on the top lobes, the lower row is the one plane.
  // v8.1 (§N): the egg basket. (x, y) = its bottom centre; n eggs (0..4) sit in it; sc scales it. Wicker brown (barn + ochre), one plane lower right,
  // a lighter rim, a few weave ticks, the handle a flat bent strip behind the eggs. Used in the nest (filling) and as the good 'eier' (full).
  const BASKET = { eggs: [[-9.5, -13, -.18], [-3.2, -14.2, -.05], [3.4, -14, .08], [9.6, -12.8, .2]] };
  function drawBasketBody(g, n, seed) {
    const wick = mix(PAL.barn, PAL.ochre, .42), wickD = mix(PAL.barn, PAL.ink, .12), rimC = mix(PAL.ochre, PAL.barn, .3), tick = mix(PAL.barn, PAL.ink, .3);
    g.save(); g.globalAlpha *= .35; g.fillStyle = PAL.shade; A.lumpy(g, ell(2, 0, 19, 2.6, 14), seed + 1, .3); g.fill(); g.restore();
    // the handle: an arch strip, behind the eggs
    const hp = []; for (let i = 0; i <= 12; i++) { const a = Math.PI + i / 12 * Math.PI; hp.push([Math.cos(a) * 16, -15 + Math.sin(a) * 17]); }
    const hi = hp.slice().reverse().map(p => [p[0] * .84, -15 + (p[1] + 15) * .84]);
    gfill(g, hp.concat(hi), wickD, seed + 2, { amp: .2, mottle: false, brush: false });
    // the inside (dark) above the rim line, the eggs, then the front wall over their feet
    gfill(g, ell(0, -14, 18, 4, 18), mix(PAL.barn, PAL.ink, .35), seed + 3, { amp: .2, mottle: false, brush: false });
    for (let i = 0; i < Math.min(4, n | 0); i++) { const e = BASKET.eggs[i]; drawEgg(g, e[0], e[1] + 2, { seed: seed + 10 + i, rot: e[2] }); }
    const body = [[-19, -14], [-17, -6], [-13.5, -1], [-8, .3], [8, .3], [13.5, -1], [17, -6], [19, -14], [10, -11.2], [0, -10.4], [-10, -11.2]];
    gfill(g, body, wick, seed + 4, { amp: .3, step: 3, mottle: true });
    plane(g, body, [[6, -9], [20, -12], [20, 2], [4, 2]], wickD, seed + 5);
    // weave: two rows of short slanted ticks
    g.save(); g.strokeStyle = tick; g.globalAlpha *= .55; g.lineWidth = .9; g.lineCap = 'round';
    for (let r = 0; r < 2; r++) for (let i = 0; i < 7; i++) { const x = -13 + i * 4.4 + r * 2, y = -7.5 + r * 4.4, w = 1 - Math.abs(x) / 22; if (w <= .2) continue; g.beginPath(); g.moveTo(x - 1.2, y - 1.4); g.lineTo(x + 1.2, y + 1.4); g.stroke(); }
    g.restore();
    gfill(g, [[-19.5, -15], [-10, -12], [0, -11.2], [10, -12], [19.5, -15], [19, -12.4], [10, -9.6], [0, -8.8], [-10, -9.6], [-19, -12.4]], rimC, seed + 6, { amp: .15, mottle: false, brush: false });
  }
  // the basket sprite: variant 1..5 = 0..4 eggs (box 48 x 42 at 1x, anchor bottom centre)
  add('basket', [48, 42], [.5, .95], (g, s, p, v) => { g.save(); g.translate(24, 40); drawBasketBody(g, (v || 1) - 1, s || 990); g.restore(); });
  function drawBasket(g, x, y, n, o) { o = o || {}; return A.drawSprite(g, 'basket', x, y, { res: RK, seed: o.seed || 990, scale: o.scale || 1, variant: 1 + Math.max(0, Math.min(4, n | 0)), rot: o.rot || 0, alpha: o.alpha }); }
  // the egg i's spot in a basket at (x, y) (bottom centre), sc
  function basketEggPos(x, y, i, sc) { sc = sc || 1; const e = BASKET.eggs[Math.max(0, Math.min(3, i))]; return [x + e[0] * sc, y + (e[1] + 2) * sc]; }
  // the good 'eier' on the wagon / shelf: a full basket, 1.5x (box 72 x 63)
  add('eier', [72, 63], [.5, .95], (g, s) => { g.save(); g.translate(36, 60); g.scale(1.5, 1.5); drawBasketBody(g, 4, s || 995); g.restore(); });
  const ZOPF = [[3, 33], [1.5, 27], [4, 21], [9, 16], [16, 11], [26, 8], [36, 7], [46, 8], [56, 11], [63, 16], [68, 21], [70.5, 27], [69, 33]];
  const ZLOBE = { top: [[17, 15.6, 8.4, 6.6, -.58], [29.5, 12.4, 9.2, 7, -.55], [42.5, 12.2, 9.2, 7, -.55], [55, 14.8, 8.4, 6.6, -.55]],
    low: [[8.6, 25, 6.6, 5.6, .6], [21.5, 25.2, 8.6, 6.8, .6], [35, 25.8, 8.8, 7, .6], [48.5, 25.6, 8.6, 6.8, .6], [61.4, 24.8, 6.8, 5.6, .6]] };
  function drawZopfBody(g, seed) {
    const crust = mix(PAL.ochre, PAL.barn, .3), low = mix(PAL.ochre, PAL.barn, .46), crease = mix(PAL.ochre, PAL.barn, .7), sheen = mix(PAL.ochre, PAL.paper, .32);
    g.save(); g.globalAlpha *= .35; g.fillStyle = PAL.shade; A.lumpy(g, ell(37, 34, 34, 2.6, 16), seed + 40, .3); g.fill(); g.restore();
    // one loaf: the union of every plait lobe and a core, filled once (no seams), flat underneath
    const lobePts = (b, sd) => A.lumpyPts(ell(0, 0, b[2], b[3], 16), sd, .35, true, 3).map(p => { const c = Math.cos(b[4]), s2 = Math.sin(b[4]); return [b[0] + p[0] * c - p[1] * s2, b[1] + p[0] * s2 + p[1] * c]; });
    const all = ZLOBE.low.map((b, i) => lobePts(b, seed + 2 + i)).concat(ZLOBE.top.map((b, i) => lobePts(b, seed + 10 + i)), [A.lumpyPts(ell(36, 21, 27, 9.5, 20), seed, .5, true, 4)]);
    const path = () => { g.beginPath(); all.forEach(P => { P.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); }); };
    g.save(); g.beginPath(); g.rect(-4, -4, 80, 35.4); g.clip();
    path(); g.fillStyle = crust; g.fill('nonzero'); path(); g.clip('nonzero');
    // the one plane: the lower row of plaits, its top edge following the lobes
    g.fillStyle = low; ZLOBE.low.forEach((b, i) => { g.beginPath(); const P = lobePts(b, seed + 2 + i); P.forEach((q, j) => j ? g.lineTo(q[0], q[1] + 1.2) : g.moveTo(q[0], q[1] + 1.2)); g.closePath(); g.fill(); });
    ZLOBE.top.forEach((b, i) => { g.fillStyle = crust; g.beginPath(); lobePts(b, seed + 10 + i).forEach((q, j) => j ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fill(); });
    // creases: the grooves where the plaits cross, '\' between the top plaits, '/' between the lower ones: a chevron braid
    g.strokeStyle = crease; g.lineWidth = 1.5; g.lineCap = 'round';
    for (let i = 0; i < ZLOBE.top.length - 1; i++) { const a2 = ZLOBE.top[i], b2 = ZLOBE.top[i + 1], xm = (a2[0] + b2[0]) / 2 + 1, ym = (a2[1] + b2[1]) / 2; g.beginPath(); g.moveTo(xm - 2.6, ym - 6.5); g.quadraticCurveTo(xm + 1.4, ym - 1, xm + 1.2, ym + 5.4); g.stroke(); }
    for (let i = 0; i < ZLOBE.low.length - 1; i++) { const a2 = ZLOBE.low[i], b2 = ZLOBE.low[i + 1], xm = (a2[0] + b2[0]) / 2, ym = (a2[1] + b2[1]) / 2; g.beginPath(); g.moveTo(xm + 1.4, ym - 4.6); g.quadraticCurveTo(xm - 1.2, ym + 1, xm - 2, ym + 6); g.stroke(); }
    // the flat egg-wash sheen: a small leaf on the upper left of each top plait
    ZLOBE.top.forEach((b, i) => {
      g.save(); g.translate(b[0], b[1]); g.rotate(b[4]); g.fillStyle = sheen;
      A.lumpy(g, [[-b[2] * .5, -b[3] * .3], [-b[2] * .2, -b[3] * .64], [b[2] * .3, -b[3] * .6], [b[2] * .05, -b[3] * .36]], seed + 20 + i, .2, 2); g.fill(); g.restore();
    });
    g.restore();
  }
  // Apfelwähe: round and low, seen from 3/4: a golden crimped rim, a short side wall (the plane), pale custard, apple slices fanned in two
  // concentric rings, each with a red skin edge on its outer side, overlapping like scales.
  const WAE = { cx: 37, cy: 14, rx: 34, q: .4, wall: 7.5 };
  function drawWaeheBody(g, seed) {
    const W = WAE, ry = W.rx * W.q, rim = mix(PAL.ochre, PAL.barn, .26), wall = mix(PAL.ochre, PAL.barn, .5), notch = mix(PAL.ochre, PAL.barn, .62);
    const custard = mix(PAL.ochre, PAL.paper, .12), flesh = mix(PAL.ochre, PAL.paper, .78), skin = PAL.red;
    g.save(); g.globalAlpha *= .35; g.fillStyle = PAL.shade; A.lumpy(g, ell(W.cx + 2, W.cy + ry + W.wall - 1, W.rx, 3, 18), seed + 40, .3); g.fill(); g.restore();
    // the side wall: the front half of the ellipse dropped by `wall`
    const front = []; for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI; front.push([W.cx + Math.cos(a) * W.rx, W.cy + Math.sin(a) * ry]); }
    gfill(g, front.map(p => [p[0], p[1] + W.wall]).concat(front.slice().reverse()), wall, seed, { amp: .4, step: 4, mottle: false });
    // crimp: short creases down the wall
    for (let i = 1; i < 12; i++) { const a = i / 12 * Math.PI, x = W.cx + Math.cos(a) * W.rx, y = W.cy + Math.sin(a) * ry; gfill(g, [[x - .7, y + .6], [x + .7, y + .6], [x + .5, y + W.wall - .4], [x - .5, y + W.wall - .4]], notch, seed + 50 + i, { amp: .05, mottle: false, brush: false }); }
    gfill(g, ell(W.cx, W.cy, W.rx, ry, 32), rim, seed + 1, { amp: .4, step: 4, blobs: 2 });
    // crimp bumps on the rim top: small darker ticks all round
    for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2, r1 = .9, r2 = 1; g.save(); g.strokeStyle = notch; g.lineWidth = 1; g.globalAlpha *= .8; g.beginPath(); g.moveTo(W.cx + Math.cos(a) * W.rx * r1, W.cy + Math.sin(a) * ry * r1); g.lineTo(W.cx + Math.cos(a) * W.rx * r2 * .98, W.cy + Math.sin(a) * ry * r2 * .98); g.stroke(); g.restore(); }
    const ip = gfill(g, ell(W.cx, W.cy + .3, W.rx - 5, ry - 2.6, 30), custard, seed + 2, { amp: .3, step: 4, mottle: false });
    // slices: drawn top-down (a circle) and squashed to the 3/4 view; back of the ring first, so the front slices overlap
    g.save(); A.pathOf(g, ip, true); g.clip();
    g.translate(W.cx, W.cy + .3); g.scale(1, W.q);
    // each slice is a crescent, tilted ~40 degrees off the ring (fanned, like scales), its skin a thin red line on the outer edge
    const ring = (R, n, len, th, a0, sd, fan) => {
      const order = []; for (let i = 0; i < n; i++) order.push(a0 + i / n * Math.PI * 2);
      order.sort((a, b) => Math.sin(a) - Math.sin(b)).forEach((a, i) => {
        g.save(); g.rotate(a); g.translate(R, 0); g.rotate(fan); // local: x = outward, y = along the ring
        const sl = [[th * .5, -len / 2], [th * .95, 0], [th * .5, len / 2], [-th * .35, len * .3], [-th * .5, 0], [-th * .35, -len * .3]];
        gfill(g, sl, flesh, sd + i, { amp: .1, step: 2, mottle: false, brush: false });
        if (i % 2 === 0) gfill(g, [[th * .5, -len / 2], [th * .95, 0], [th * .5, len / 2], [th * .4, len * .42], [th * .72, 0], [th * .4, -len * .42]], skin, sd + 20 + i, { amp: .05, step: 2, mottle: false, brush: false });
        g.restore();
      });
    };
    ring(21, 15, 14, 6.4, .1, seed + 60, -.32);
    ring(11, 9, 10.5, 5.6, .3, seed + 100, -.32);
    g.fillStyle = flesh; A.lumpy(g, ell(0, 0, 3.4, 3.4, 10), seed + 140, .2); g.fill();
    g.restore();
  }
  add('zopf', [72, 36], [.5, 1], (g, s) => drawZopfBody(g, s || 975));
  add('waehe', [74, 36], [.5, 1], (g, s) => drawWaeheBody(g, s || 985));
  function drawZopf(g, x, y, sc, seed) { return A.drawSprite(g, 'zopf', x, y, { res: RK, seed: seed || 975, scale: sc || 1 }); }
  function drawWaehe(g, x, y, sc, seed) { return A.drawSprite(g, 'waehe', x, y, { res: RK, seed: seed || 985, scale: sc || 1 }); }

  // a hen not bought yet: her outline in dashed pencil, (x, y) = feet
  function drawHenGhost(g, x, y, alpha, facing) { const f = facing < 0 ? -1 : 1; dashed(g, HEN_BODY.map(p => [x + (p[0] - 18) * f, y + p[1] - 30]), PAL.ink, 1.4, 4073, alpha, [4, 4], true); dashed(g, [[x - 1 * f, y - 5], [x - 1 * f, y]], PAL.ink, 1.4, 4074, alpha, [2, 2]); dashed(g, [[x + 4 * f, y - 5], [x + 4 * f, y]], PAL.ink, 1.4, 4075, alpha, [2, 2]); }
  A.G8 = { setRes: k => { RK = k || 1; }, setApple: k => { APPLE_LOOK = k === 'red' ? 'red' : 'mix'; }, C, TREE, HEN_BODY, drawHenGhost, drawTree, treeCrownRect, treeApplePos, drawTreeApples, drawApple, groundApplePos, drawGroundApples, HEN_LOOKS, HEN_POSES, drawHen, drawNest, drawEgg,
    OVEN, drawOven, drawOvenGhost, ovenDotPos, drawOvenDots, drawBakeTag, ovenTagXY, drawOvenFire, fireFrame, drawOvenLight, drawZopf, drawWaehe, dashed, treeShape, treeHit, drawBasket, basketEggPos };
})(typeof window !== 'undefined' ? window : globalThis);
