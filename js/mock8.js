/* Kässeli client: js/mock8.js
 * Owns: ?mock=v8: the v8 sprite sheet at 3x (bible-v8 §I scene 6). The mock scenes 1..7 are retired: normal play draws the v8 alp (garden.js).
 *   &apple=red shows the flag-red apple instead of the half-red default.
 * Exports (shared classic-script scope): mockSheet
 * Consumes events: none
 */
'use strict';
// scene 6: every new sprite at 3x on paper, with small mono captions
function mockSheet() {
  A.G8.setApple(QS.get('apple'));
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
