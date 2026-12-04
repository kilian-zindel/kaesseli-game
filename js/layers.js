/* Kässeli client: js/layers.js
 * Owns: pre-rendered landscape layers (far, Lenzerhorn, ridge, hill+barn, gravel+hut), build sprites, door, Kässeli box, coins, note cards, rain, title.
 * Exports (shared classic-script scope): ensureLayers blitLayer cached drawBuild dashedCow drawDoor drawBox drawCoins noteCard drawRain drawTitle drawNightWash drawDawnTint (+ ?mtn=b|d..g horns, ?mstyle=1..4 renderings of the default horn)
 * Consumes events: none (pure drawing)
 */
'use strict';
// ---------------------------------------------------------------- static layers (pre-rendered, grain baked)
let layers = {}, grainCv = null, bcache = {};
function grainPat(g) { if (!grainCv) grainCv = A.grainTile(); if (g.__grain) return g.__grain; return (g.__grain = g.createPattern(grainCv, 'repeat')); }
// first painted row of a layer (logical px), found once on a small copy, so blits skip the empty sky
function layerTop(c, h0) {
  const w = 64, h = Math.max(1, Math.ceil(c.height / 8)), t = document.createElement('canvas'); t.width = w; t.height = h;
  const g = t.getContext('2d'); g.drawImage(c, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3]) return Math.max(0, Math.floor((y - 2) * 8 / RES * RES) / RES);
  return c.height / RES;
}
function mkLayer(key, h0, h1, draw) {
  const k = key + (portrait ? 'P' : 'L') + RES;
  if (layers[k]) return layers[k];
  const c = document.createElement('canvas'); c.width = Math.ceil(LW * RES); c.height = Math.ceil((h1 - h0) * RES);
  const g = c.getContext('2d'); g.scale(RES, RES); g.translate(0, -h0);
  const save = ctxSwap(g); try { draw(g); } finally { ctxSwap(save); }
  // grain multiply, kept inside the painted shapes
  const m = document.createElement('canvas'); m.width = c.width; m.height = c.height; m.getContext('2d').drawImage(c, 0, 0);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'multiply'; g.globalAlpha = .07; g.fillStyle = grainPat(g); g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in'; g.globalAlpha = 1; g.drawImage(m, 0, 0);
  const top = Math.floor(layerTop(c, h0) * RES) / RES;
  return (layers[k] = { cv: c, h0, h1, top, sy: Math.round(top * RES) });
}
let ctxStack = null;
function ctxSwap(g) { const old = curCtx; curCtx = g; return old; }
let curCtx = null; // drawing helpers below use `X()` to target the current context
function X() { return curCtx || ctx; }
function blitLayer(Lr, dy) { blitLayerTo(ctx, Lr, dy); }
function blitLayerTo(g, Lr, dy) {
  const sy = Lr.sy || 0; if (sy >= Lr.cv.height) return;
  if (Lr.h0 + Lr.top + dy > LH + offY / scale) return; // entirely below the screen
  g.drawImage(Lr.cv, 0, sy, Lr.cv.width, Lr.cv.height - sy, 0, Lr.h0 + Lr.top + dy, LW, (Lr.h1 - Lr.h0) - Lr.top);
}
// small cached drawings (builds, hut parts) at current resolution
function cached(key, w, h, draw) {
  const k = key + '|' + RES; let c = bcache[k];
  if (!c) { c = document.createElement('canvas'); c.width = Math.ceil((w + 16) * RES); c.height = Math.ceil((h + 16) * RES); const g = c.getContext('2d'); g.scale(RES, RES); g.translate(8, 8); const s = ctxSwap(g); try { draw(g); } finally { ctxSwap(s); } bcache[k] = c; }
  return c;
}
function blitCached(key, x, y, w, h, draw, alpha) { const c = cached(key, w, h, draw); ctx.save(); if (alpha != null) ctx.globalAlpha *= alpha; ctx.drawImage(c, x - 8, y - 8, w + 16, h + 16); ctx.restore(); }

// ---- the view
function drawFar(g) {
  const L = lay(), y = L.farY, c1 = mix(PAL.stone, PAL.paper, .62), c2 = mix(PAL.stone, PAL.paper, .5);
  if (!portrait) {
    gfill(g, [[-20, y + 40], [60, y - 10], [120, y - 40], [170, y - 30], [230, y - 64], [300, y - 30], [360, y + 10], [400, y + 60], [-20, y + 300]], c1, 11, { amp: 2.2 });
    gfill(g, [[760, y + 60], [820, y - 4], [900, y - 40], [960, y - 52], [1010, y - 30], [1090, y - 70], [1150, y - 40], [1240, y - 46], [1330, y - 10], [1420, y - 30], [1520, y - 4], [1620, y + 10], [1620, y + 300], [760, y + 300]], c1, 12, { amp: 2.2 });
    gfill(g, [[900, y + 70], [1000, y + 20], [1080, y + 26], [1180, y - 4], [1300, y + 30], [1450, y + 30], [1620, y + 50], [1620, y + 300], [900, y + 300]], c2, 13, { amp: 2 });
  } else {
    gfill(g, [[-20, y + 30], [60, y - 30], [130, y - 50], [200, y - 20], [280, y + 10], [330, y + 60], [-20, y + 80]], c1, 11, { amp: 2 });
    gfill(g, [[680, y + 50], [740, y - 20], [800, y - 30], [860, y - 60], [920, y - 30], [920, y + 90], [680, y + 90]], c1, 12, { amp: 2 });
  }
}
// Lenzerhorn: hand-authored pyramid, three ridges, crumbly teeth on the NE (right) ridge
const HORN = [[-1, 1], [-.86, .9], [-.7, .78], [-.58, .66], [-.47, .56], [-.37, .44], [-.28, .35], [-.19, .24], [-.11, .13], [-.05, .05], [0, 0],
  [.03, .025], [.07, .09], [.1, .08], [.135, .15], [.18, .2], [.22, .19], [.26, .27], [.34, .38], [.44, .47], [.56, .58], [.7, .7], [.84, .8], [1, .92], [1.1, 1.8], [-1.1, 1.8]];
function drawHorn(g) {
  if (ART_MTN === 'b') return drawHornB(g);
  if (ART_MTN === 'd') return drawHornD(g);
  if (ART_MTN === 'e') return drawHornE(g);
  if (ART_MTN === 'f') return drawHornF(g);
  if (ART_MTN === 'g') return drawHornG(g);
  if (ART_MTN !== 'old') return ART_MSTYLE ? drawHornStyle(g, ART_MSTYLE) : drawHornC(g); // default: mstyle 5
  const L = lay(), h = L.horn, P = HORN.map(p => [h.x + p[0] * h.w, h.y + p[1] * h.h]);
  const rock = mix(PAL.stone, PAL.paper, .18), face = mix(PAL.stone, PAL.ink, .14);
  gfill(g, P, rock, 21, { amp: 1.6, blobs: 10 });
  // the one shadow plane: the east face, from the summit down the south rib
  A.plane(g, P, [[h.x, h.y], [h.x + h.w * .03, h.y + h.h * .025], [h.x + h.w * 1.2, h.y + h.h * 1.0], [h.x + h.w * .2, h.y + h.h * 1.3], [h.x + h.w * .1, h.y + h.h * .5]], face, 22);
  // late snow in the gullies, paper colour, lumpy lower edges
  g.save(); A.pathOf(g, A.lumpyPts(P, 21, 1.6, true), true); g.clip();
  const snow = [[-.04, .06, .05, .1], [-.2, .3, .05, .16], [.14, .22, .04, .14], [-.38, .52, .06, .12], [.3, .42, .05, .1], [-.1, .2, .03, .1]];
  snow.forEach((s, i) => { const x = h.x + s[0] * h.w, y = h.y + s[1] * h.h; gfill(g, [[x - s[2] * h.w, y], [x + s[2] * h.w * .6, y - 6], [x + s[2] * h.w * .3, y + s[3] * h.h], [x - s[2] * h.w * .4, y + s[3] * h.h * .8]], PAL.paper, 30 + i, { amp: 1.4, mottle: false }); });
  g.restore();
  // summit cross, two ink strokes
  A.stroke(g, [[h.x, h.y - 2], [h.x, h.y - 16]], PAL.ink, 1.6, 41); A.stroke(g, [[h.x - 5, h.y - 11], [h.x + 5, h.y - 11]], PAL.ink, 1.4, 42);
}
// ?mtn=b (v5 comparison): a softer, curvier Lenzerhorn. Smooth ridge through hand-placed points, snow in 4 flat patches on the ridge.
const ART_MTN = (() => { try { return new URLSearchParams(location.search).get('mtn'); } catch (e) { return null; } })();
const HORN_B = [[-1.15, 1.0], [-.84, .8], [-.56, .55], [-.33, .31], [-.16, .13], [-.06, .03], [0, 0], [.06, .015], [.16, .1], [.28, .19], [.4, .235],
  [.5, .215], [.6, .175], [.68, .185], [.78, .26], [.92, .44], [1.06, .68], [1.2, .94]];
function smoothRidge(P, n) {
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(j => .5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3))); }
  }
  out.push(P[P.length - 1]); return out;
}
function drawHornB(g) {
  const L = lay(), h = L.horn, at = p => [h.x + p[0] * h.w, h.y + p[1] * h.h];
  const ridge = smoothRidge(HORN_B, 8).map(at), P = ridge.concat([at([1.3, 1.8]), at([-1.25, 1.8])]);
  const rock = mix(PAL.stone, PAL.paper, .18), face = mix(PAL.stone, PAL.ink, .14);
  gfill(g, P, rock, 21, { amp: 1.2, blobs: 10 });
  // the one shadow plane: the east face, from the summit down a soft rib
  A.plane(g, P, [[h.x, h.y], [h.x + h.w * .06, h.y + h.h * .015], [h.x + h.w * 1.35, h.y + h.h * 1.1], [h.x + h.w * .3, h.y + h.h * 1.4], [h.x + h.w * .12, h.y + h.h * .55]], face, 22);
  // snow lying on the ridge: 4 flat patches, thickest mid-patch, lumpy lower edge
  g.save(); A.pathOf(g, A.lumpyPts(P, 21, 1.2, true), true); g.clip();
  // [from, to (x in horn widths), body px, rock rim px, gully tails [centre 0..1, length px]]
  const patches = [[-.22, .05, 18, 9, [[.38, 22], [.74, 12]]], [-.56, -.38, 14, 10, [[.55, 16]]], [.22, .44, 16, 9, [[.3, 10], [.7, 20]]], [.55, .73, 13, 8, [[.48, 12]]]];
  const snow = mix(PAL.paper, PAL.stone, .07);
  patches.forEach(([a, b, th, rim, tails], i) => {
    const x0 = h.x + a * h.w, x1 = h.x + b * h.w, top = ridge.filter(p => p[0] >= x0 && p[0] <= x1);
    if (top.length < 2) return;
    const dense = []; for (let k = 0; k < top.length - 1; k++) for (let j = 0; j < 4; j++) dense.push([lerp(top[k][0], top[k + 1][0], j / 4), lerp(top[k][1], top[k + 1][1], j / 4)]);
    dense.push(top[top.length - 1]);
    const sOf = p => (p[0] - x0) / (x1 - x0), env = p => Math.pow(Math.sin(sOf(p) * Math.PI), .6);
    const bot = dense.map(p => { const s = sOf(p); let d = th * env(p); tails.forEach(([c, L]) => { d += L * Math.exp(-Math.pow((s - c) / .17, 2)); }); return [p[0], p[1] + rim + d * (1 + .2 * A.jit(37 + i, 1, s * 3))]; }).reverse();
    gfill(g, dense.map(p => [p[0], p[1] + rim * (.7 + .3 * env(p))]).concat(bot), snow, 30 + i, { amp: 1.2, mottle: false });
  });
  g.restore();
  A.stroke(g, [[h.x, h.y - 2], [h.x, h.y - 16]], PAL.ink, 1.6, 41); A.stroke(g, [[h.x - 5, h.y - 11], [h.x + 5, h.y - 11]], PAL.ink, 1.4, 42);
}
// v6.1 default: a broad rocky massif, summit left of centre, steep left face, long stepped shoulder to the right.
// Snow lies in the gullies (flat streaks down the fall lines) and on the ledges of the shoulder. ?mtn=old = the v1 horn.
const HORN_C = [[-.8, 1.02], [-.66, .84], [-.53, .64], [-.41, .45], [-.3, .3], [-.2, .17], [-.11, .07], [-.045, .015], [0, 0], [.05, .012],
  [.12, .055], [.19, .106], [.225, .112], [.24, .158], [.27, .14], [.34, .145], [.37, .168], [.405, .162], [.43, .2], [.48, .245], [.55, .258],
  [.585, .246], [.6, .29], [.66, .29], [.7, .315], [.76, .36], [.8, .35], [.82, .39], [.88, .385], [.97, .435], [1.1, .57], [1.27, .78], [1.48, 1.02]];
function drawHornC(g) {
  const L = lay(), h = L.horn, at = p => [h.x + p[0] * h.w, h.y + p[1] * h.h];
  const ridge = smoothRidge(HORN_C, 8).map(at), P = ridge.concat([at([1.6, 1.8]), at([-.9, 1.8])]);
  const rock = mix(PAL.stone, PAL.paper, .18), face = mix(PAL.stone, PAL.ink, .14);
  gfill(g, P, rock, 21, { amp: 1.2, blobs: 10 });
  // the one shadow plane: the east flank under the summit rib and the shoulder
  A.plane(g, P, [[h.x, h.y], [h.x + h.w * .05, h.y + h.h * .02], [h.x + h.w * .3, h.y + h.h * .33], [h.x + h.w * .62, h.y + h.h * .5], [h.x + h.w * 1.7, h.y + h.h * 1.1],
    [h.x + h.w * 1.7, h.y + h.h * 1.9], [h.x + h.w * .12, h.y + h.h * 1.9], [h.x + h.w * .06, h.y + h.h * .6]], face, 22);
  const ridgeY = ridgeYOf(ridge);
  // [x (horn widths), drop below the ridge px, top width px, length px, lean (dx per dy), gap [from, to] (0..1) or null]
  hornFieldsC(g, h, P, ridgeY, [[-.04, 8, 30, 96, -.14, [.56, .66]], [-.22, 12, 18, 58, -.34, null], [.15, 9, 26, 84, .18, [.6, .7]], [.42, 8, 16, 44, .28, null],
    [.66, 6, 18, 34, .34, null], [.3, 3, 34, 8, .03, null], [.74, 3, 26, 7, .04, null], [.012, 2, 12, 5, 0, null]], [0, 1, 2, 3, 4, 5, 6, 7]);
  hornCross(g, h.x, h.y);
}
function ridgeYOf(ridge) { return x => { for (let i = 1; i < ridge.length; i++) if (ridge[i][0] >= x) { const a = ridge[i - 1], b = ridge[i]; return lerp(a[1], b[1], (x - a[0]) / ((b[0] - a[0]) || 1)); } return ridge[ridge.length - 1][1]; }; }
function hornCross(g, x, y) { A.stroke(g, [[x, y - 2], [x, y - 16]], PAL.ink, 1.6, 41); A.stroke(g, [[x - 5, y - 11], [x + 5, y - 11]], PAL.ink, 1.4, 42); }
// the v6.1 snowfields (gully streaks + ledge patches); ids keep each field's seed so subsets look the same as in the full set
function hornFieldsC(g, h, P, ridgeY, fields, ids) {
  g.save(); A.pathOf(g, A.lumpyPts(P, 21, 1.2, true), true); g.clip();
  // late-summer snowfields: lying in the gullies, wide at the top, tapering irregularly downhill; some broken in two;
  // a few flat patches on the ledges. Paper-white with a slightly grey shaded east side.
  const snow = mix(PAL.paper, PAL.stone, .05), snowSh = mix(PAL.paper, PAL.stone, .3);
  fields.forEach(([gx, drop, tw, len, lean, gap], n) => {
    const i = ids[n], x0 = h.x + gx * h.w, y0 = ridgeY(x0) + drop, N = 9, sd = 300 + i * 13;
    const edge = (f0, f1) => {
      const L = [], R = [];
      for (let k = 0; k <= N; k++) { const f = f0 + (f1 - f0) * k / N, flat = len < 12;
        const wd = flat ? tw * (.35 + .65 * Math.sin(k / N * Math.PI)) * (.85 + .3 * (A.jit(sd, 1, k * .5) + .5))
          : tw * (1 - f * .68) * (.78 + .44 * (A.jit(sd, 1, f * 2.6) + .5)) * (k === 0 || k === N ? .82 : 1) + 2;
        const cx = x0 + lean * len * f + A.jit(sd, 2, f * 1.6) * 6, yy = y0 + len * f + (flat ? A.jit(sd, 4, k * .4) * 3 : (k === 0 ? -2 : 0));
        L.push([cx - wd * (.5 + .12 * (A.jit(sd, 3, f * 2) + .5)), yy]); R.push([cx + wd * .5, yy + (flat ? 2 : 1)]); }
      return L.concat(R.reverse());
    };
    const parts = gap ? [edge(0, gap[0]), edge(gap[1], 1)] : [edge(0, 1)];
    parts.forEach((pts, j) => {
      const lp = gfill(g, pts, snow, sd + j, { amp: .9, mottle: false });
      // the shaded side: the east third of the field
      g.save(); A.pathOf(g, lp, true); g.clip();
      const sh = pts.map(p => [p[0] + Math.max(4, tw * .45), p[1] + 1]); gfill(g, sh, snowSh, sd + 7 + j, { amp: .6, mottle: false, brush: false });
      g.restore();
    });
  });
  g.restore();
}
// ---- v8 comparison variants (?mtn=d|e|f|g). Same palette, flat and matte, summit cross kept.
// Shared: rock tones, a horn-relative mapper, and two-tone snow (paper white, a grey version inside the shadow plane).
const MTN_ROCK = () => ({ lit: mix(PAL.stone, PAL.paper, .3), rock: mix(PAL.stone, PAL.paper, .18), face: mix(PAL.stone, PAL.ink, .14),
  snow: mix(PAL.paper, PAL.stone, .05), snowSh: mix(PAL.paper, PAL.stone, .3) });
function hornAt(h) { return p => [h.x + p[0] * h.w, h.y + p[1] * h.h]; }
// pieces: horn-relative polygons; shade: horn-relative shadow polygon (or null); amp: edge wobble;
// rim: px of bare rock kept above the snow along the skyline, so a snow cap never melts into the paper sky
function hornClip(g, P, rim) { A.pathOf(g, A.lumpyPts(P, 21, 1.2, true), true); g.clip(); A.pathOf(g, P.map(p => [p[0], p[1] + rim]), true); g.clip(); }
function hornSnow(g, P, at, pieces, shade, amp, seed, rim) {
  const C = MTN_ROCK();
  g.save(); hornClip(g, P, rim || 0);
  pieces.forEach((pc, i) => gfill(g, pc.map(at), C.snow, seed + i, { amp, mottle: false }));
  if (shade) {
    A.lumpy(g, shade.map(at), seed + 50, 1.4); g.clip();
    pieces.forEach((pc, i) => gfill(g, pc.map(at), C.snowSh, seed + i, { amp, mottle: false, brush: false }));
  }
  g.restore();
}
// ?mtn=d: a tall, slender single horn, steeper and higher than the default; snow as three big calm fields.
const HORN_D = [[-.62, 1.02], [-.5, .84], [-.4, .64], [-.31, .45], [-.23, .28], [-.15, .13], [-.08, .01], [-.035, -.08], [0, -.13], [.035, -.11],
  [.08, -.03], [.125, .08], [.16, .17], [.2, .22], [.245, .25], [.29, .32], [.37, .46], [.48, .64], [.62, .84], [.8, 1.04]];
function drawHornD(g) {
  const h = lay().horn, at = hornAt(h), C = MTN_ROCK();
  const P = smoothRidge(HORN_D, 6).map(at).concat([at([.95, 1.8]), at([-.75, 1.8])]);
  gfill(g, P, C.rock, 21, { amp: 1.1, blobs: 8 });
  // the east face: one shadow plane from the summit down the south rib
  const shade = [[0, -.13], [.04, -.1], [.09, .2], [.11, .5], [.07, 1.9], [1.2, 1.9], [1.2, -.3]];
  A.plane(g, P, shade.map(at), C.face, 22);
  hornSnow(g, P, at, [
    // the summit cap, draped further down the west side
    [[-.3, -.4], [.3, -.4], [.1, .0], [.03, .06], [-.07, .08], [-.17, .14]],
    // a broad ledge field across the west face, sloping down to the left
    [[-.3, .5], [-.17, .42], [-.04, .37], [.09, .35], [.11, .4], [-.01, .44], [-.14, .5], [-.26, .58]],
    // a lower field on the east face
    [[.12, .68], [.22, .62], [.34, .6], [.42, .68], [.32, .72], [.2, .75]]
  ], shade, .8, 400, 6);
  hornCross(g, h.x, h.y - .13 * h.h);
}
// ?mtn=e: a broad low massif, rounded summit, one snow cap: a calm backdrop.
const HORN_E = [[-1.05, 1.02], [-.85, .76], [-.64, .5], [-.44, .3], [-.26, .16], [-.12, .09], [0, .07], [.14, .09], [.3, .15], [.46, .22],
  [.62, .27], [.8, .33], [1.0, .47], [1.22, .72], [1.45, 1.02]];
function drawHornE(g) {
  const h = lay().horn, at = hornAt(h), C = MTN_ROCK();
  const ridge = smoothRidge(HORN_E, 8).map(at), P = ridge.concat([at([1.6, 1.8]), at([-1.2, 1.8])]);
  gfill(g, P, C.rock, 21, { amp: 1, blobs: 8 });
  const shade = [[0, .07], [.06, .08], [.16, .4], [.3, .8], [.36, 1.9], [1.8, 1.9], [1.8, .0]];
  A.plane(g, P, shade.map(at), C.face, 22);
  // one snow cap: follows the ridge, thickest at the summit, a soft two-lobed lower edge
  const ry = ridgeYOf(ridge), x0 = -.44, x1 = .56, top = [], bot = [];
  for (let k = 0; k <= 24; k++) {
    const f = k / 24, xr = lerp(x0, x1, f), x = h.x + xr * h.w, y = ry(x), env = Math.pow(Math.sin(f * Math.PI), .7);
    top.push([xr, (y - 8 - h.y) / h.h]);
    const d = 2 + env * (28 + 14 * Math.exp(-Math.pow((f - .32) / .1, 2)) + 9 * Math.exp(-Math.pow((f - .64) / .08, 2)));
    bot.push([xr, (y + d - h.y) / h.h]);
  }
  hornSnow(g, P, at, [top.concat(bot.reverse())], shade, .7, 410, 6);
  hornCross(g, h.x, ry(h.x));
}
// ?mtn=f: two peaks joined by a saddle; rock as three flat paper-cut tones (lit west faces, mid, shadowed east faces).
const HORN_F = [[-.78, 1.02], [-.6, .74], [-.44, .5], [-.3, .3], [-.17, .14], [-.07, .04], [0, 0], [.07, .05], [.16, .15], [.26, .25], [.36, .31],
  [.45, .32], [.53, .27], [.6, .2], [.67, .14], [.73, .17], [.82, .27], [.98, .46], [1.18, .72], [1.42, 1.02]];
function drawHornF(g) {
  const h = lay().horn, at = hornAt(h), C = MTN_ROCK();
  const P = HORN_F.map(at).concat([at([1.6, 1.8]), at([-.9, 1.8])]);
  gfill(g, P, C.rock, 21, { amp: .7, blobs: 6 });
  // lit west faces of both peaks: straight cuts down the ribs
  A.plane(g, P, [[0, 0], [-.04, .3], [-.14, .7], [-.22, 1.9], [-1.2, 1.9], [-1.2, -.2]].map(at), C.lit, 23);
  A.plane(g, P, [[.67, .14], [.62, .42], [.54, .74], [.5, 1.9], [.4, 1.9], [.42, .6], [.45, .33]].map(at), C.lit, 24);
  // shadowed east faces: a narrow wedge under the main summit, and the neighbour's whole east side
  const shA = [[0, 0], [.07, .05], [.2, .4], [.28, .8], [.3, 1.9], [.08, 1.9], [.04, .5]];
  const shB = [[.67, .14], [1.8, .14], [1.8, 1.9], [.72, 1.9], [.7, .7], [.7, .38]];
  A.plane(g, P, shA.map(at), C.face, 25); A.plane(g, P, shB.map(at), C.face, 26);
  const cap = [[-.3, -.3], [.3, -.3], [.14, .14], [.07, .11], [.02, .16], [-.06, .12], [-.12, .17]];
  const cap2 = [[.5, -.2], [.9, -.2], [.77, .24], [.72, .22], [.68, .27], [.62, .23], [.57, .27]];
  const sad = [[.33, .3], [.45, .31], [.53, .27], [.52, .33], [.45, .37], [.37, .35]];
  hornSnow(g, P, at, [cap, cap2, sad], null, .5, 420, 5);
  // the snow on the shadowed faces in the grey snow tone
  g.save(); hornClip(g, P, 5);
  [shA, shB].forEach((sh, j) => { g.save(); A.lumpy(g, sh.map(at), 25 + j + 3, 1.4); g.clip();
    [cap, cap2, sad].forEach((pc, i) => gfill(g, pc.map(at), C.snowSh, 420 + i, { amp: .5, mottle: false, brush: false })); g.restore(); });
  g.restore();
  hornCross(g, h.x, h.y);
}
// ?mtn=g: the v6.1 default simplified: same silhouette, two big rock planes, half the snow pieces.
function drawHornG(g) {
  const h = lay().horn, at = hornAt(h), C = MTN_ROCK();
  const ridge = smoothRidge(HORN_C, 8).map(at), P = ridge.concat([at([1.6, 1.8]), at([-.9, 1.8])]);
  gfill(g, P, C.rock, 21, { amp: 1.2, blobs: 8 });
  // the lit west face, down the left rib
  A.plane(g, P, [[0, 0], [-.06, .4], [-.2, .8], [-.3, 1.9], [-1.2, 1.9], [-1.2, -.2]].map(at), C.lit, 23);
  // the shadowed east flank (as the default)
  A.plane(g, P, [[0, 0], [.05, .02], [.3, .33], [.62, .5], [1.7, 1.1], [1.7, 1.9], [.12, 1.9], [.06, .6]].map(at), C.face, 22);
  hornFieldsC(g, h, P, ridgeYOf(ridge), [[-.04, 8, 30, 96, -.14, null], [.15, 9, 26, 84, .18, null], [.3, 3, 34, 8, .03, null], [.66, 6, 18, 34, .34, null]], [0, 2, 5, 4]);
  hornCross(g, h.x, h.y);
}
// ---- v8 §L style options for the DEFAULT silhouette (?mstyle=1..4): same HORN_C shape and shadow plane, only the rendering changes.
// 1 soft fields: a few larger flat snow fields with rounded paper-cut edges, no shard streaks.
// 2 bare: a thin cap on the summit only; the rock in two calm flat tones (no mottle).
// 3 backdrop: rock and snow pulled toward the paper (low contrast, warm off-white snow), so the horn sits back.
// 4 ridge bands: snow lying along the ridges as a few broad bands, the rock with the barn's flat stone patches (paper mottle).
// Round 2 (human liked 1, and 3's lower contrast): 5 = 1 with the summit field up to the skyline, contrast between 1 and 3; 6 = 5 a touch
// more contrast; 7 = one big summit cap flowing down in soft tongues + 2 shoulder fields; 8 = ?mtn=b's rounded ridge caps, calm unmottled rock.
const ART_MSTYLE = (() => { try { const v = new URLSearchParams(location.search).get('mstyle'); return /^[0-8]$/.test(v || '') ? +v : 5; } catch (e) { return 5; } })(); // §L round 3: 5 is the default; &mstyle=0 = the v6.1 streaks
const HORN_C_SHADE = [[0, 0], [.05, .02], [.3, .33], [.62, .5], [1.7, 1.1], [1.7, 1.9], [.12, 1.9], [.06, .6]];
// a snow field draped from the skyline between x0..x1 (horn widths): rock kept above it = rim px: a number, or [mean, spread, seed, min]: a bare
// rock crest of uneven width, never thinner than min (so it reads as rock, not as an outline; below min the snow runs up to the skyline).
// Lower edge = depth(f) px under the crest.
function drapeField(h, ry, x0, x1, rim, depth, n) {
  const top = [], bot = [], R = typeof rim === 'number' ? () => rim : f => { const r = rim[0] + rim[1] * A.jit(rim[2], 7, f * 3); return r >= rim[3] ? r : -3; }; // -3: tucked over the skyline (clipped)
  for (let k = 0; k <= n; k++) { const f = k / n, x = h.x + lerp(x0, x1, f) * h.w, y = ry(x), r = R(f); top.push([x, y + r]); bot.push([x, y + Math.max(r, 0) + Math.max(1.5, depth(f))]); }
  return top.concat(bot.reverse());
}
// a rounded lower edge: an envelope closing both ends (pinch .5: rounded elliptic ends, no points), plus soft lobes [centre 0..1, px, width]
const lobes = (base, L, pinch) => f => { let d = base * Math.pow(Math.sin(f * Math.PI), pinch || .5); L.forEach(([c, a, w]) => { d += a * Math.exp(-Math.pow((f - c) / (w || .12), 2)) * Math.sin(f * Math.PI); }); return d; };
// the snow pieces (absolute coords), then again in the shaded snow tone inside the shadow plane
function hornSnowAbs(g, P, pieces, shade, col, colSh, o) {
  g.save(); A.pathOf(g, A.lumpyPts(P, 21, 1.2, true), true); g.clip();
  pieces.forEach((pc, i) => gfill(g, pc, col, o.seed + i, { amp: o.amp, step: o.step, mottle: false }));
  A.lumpy(g, shade, o.seed + 50, 1.4); g.clip();
  pieces.forEach((pc, i) => gfill(g, pc, colSh, o.seed + i, { amp: o.amp, step: o.step, mottle: false, brush: false }));
  g.restore();
}
function drawHornStyle(g, st) {
  const h = lay().horn, at = hornAt(h), ridge = smoothRidge(HORN_C, 8).map(at), P = ridge.concat([at([1.6, 1.8]), at([-.9, 1.8])]), ry = ridgeYOf(ridge);
  const shade = HORN_C_SHADE.map(at);
  // tones (PAL mixes): 1/2/4 full contrast, 3 pulled to the paper; 5..8 (§L round 2) in between. Where a field runs up to the skyline the snow
  // is a cool stone-grey white (.18..2 stone), clearly apart from the warm paper sky, so the summit keeps its edge without an outline.
  const CS = {
    3: [mix(PAL.stone, PAL.paper, .42), mix(PAL.stone, PAL.paper, .24), mix(PAL.paper, PAL.stone, .16), mix(PAL.paper, PAL.stone, .34)],
    5: [mix(PAL.stone, PAL.paper, .3), mix(PAL.stone, PAL.paper, .06), mix(PAL.paper, PAL.stone, .2), mix(PAL.paper, PAL.stone, .35)],
    6: [mix(PAL.stone, PAL.paper, .24), mix(PAL.stone, PAL.ink, .05), mix(PAL.paper, PAL.stone, .18), mix(PAL.paper, PAL.stone, .32)],
    7: [mix(PAL.stone, PAL.paper, .3), mix(PAL.stone, PAL.paper, .06), mix(PAL.paper, PAL.stone, .2), mix(PAL.paper, PAL.stone, .35)],
    8: [mix(PAL.stone, PAL.paper, .27), mix(PAL.stone, PAL.paper, .02), mix(PAL.paper, PAL.stone, .2), mix(PAL.paper, PAL.stone, .35)]
  }[st] || [mix(PAL.stone, PAL.paper, .18), mix(PAL.stone, PAL.ink, .14), mix(PAL.paper, PAL.stone, .1), mix(PAL.paper, PAL.stone, .3)]; // snow a touch greyer than the paper sky
  const C = { rock: CS[0], face: CS[1], snow: CS[2], snowSh: CS[3] };
  gfill(g, P, C.rock, 21, st === 2 || st === 3 || st === 8 ? { amp: 1.2, mottle: false } : { amp: 1.2, blobs: st >= 5 ? 7 : 10 });
  // a flat stone slab (the oven's patches, bigger): a parallelogram leaning down the slope, (c) centre, w x h px
  const slab = (c, w, hh, i) => { const sk = (c[0] < h.x ? -.5 : .55) * hh, j = (hsh(i, 1, 530) - .5) * 10; return [[c[0] - w / 2 + sk, c[1] - hh / 2 + j], [c[0] + w / 2 + sk, c[1] - hh / 2 - j], [c[0] + w / 2 - sk, c[1] + hh / 2], [c[0] - w / 2 - sk, c[1] + hh / 2]]; };
  if (st === 4) { // the barn's paper mottle: a few big flat stone patches, +-5% value, matte
    g.save(); A.pathOf(g, A.lumpyPts(P, 21, 1.2, true), true); g.clip();
    [[-.42, .62, 70, 30], [-.12, .4, 56, 34], [.1, .78, 80, 26], [-.62, .9, 60, 22], [.36, .5, 64, 22], [.7, .66, 70, 24], [1.0, .8, 60, 20], [-.25, .95, 70, 20]].forEach((p, i) => {
      g.fillStyle = i % 2 ? mix(C.rock, PAL.paper, .08) : mix(C.rock, PAL.ink, .07); const c = at([p[0], p[1]]);
      A.lumpy(g, slab(c, p[2], p[3], i), 520 + i, 2.4, 12); g.fill();
    });
    g.restore();
  }
  A.plane(g, P, shade, C.face, 22);
  if (st === 4) { // the same patches carry on, darker, inside the shadow plane
    g.save(); A.pathOf(g, A.lumpyPts(P, 21, 1.2, true), true); g.clip(); A.lumpy(g, shade, 25, 1.4); g.clip();
    [[.22, .52, 60, 26], [.5, .78, 76, 24], [.9, .95, 70, 22], [.14, .9, 50, 30]].forEach((p, i) => {
      g.fillStyle = i % 2 ? mix(C.face, PAL.paper, .07) : mix(C.face, PAL.ink, .08); const c = at([p[0], p[1]]);
      A.lumpy(g, slab(c, p[2], p[3], i + 9), 540 + i, 2.4, 12); g.fill();
    });
    g.restore();
  }
  let pieces = [];
  if (st === 1) pieces = [
    drapeField(h, ry, -.2, .16, [10, 12, 601, 5], lobes(34, [[.4, 20, .14], [.72, 12, .1]]), 28), // the summit snowfield, two soft lobes
    drapeField(h, ry, -.47, -.28, [10, 12, 602, 5], lobes(18, [[.5, 6]]), 16),                     // a west-shoulder field
    drapeField(h, ry, .25, .45, [10, 12, 603, 5], lobes(20, [[.45, 8]]), 16),                       // the shoulder ledges
    drapeField(h, ry, .58, .8, [10, 12, 604, 5], lobes(16, [[.55, 6]]), 16)
  ];
  else if (st === 2) pieces = [drapeField(h, ry, -.09, .1, [-3, 0, 611, 0], lobes(12, [[.42, 6, .2]]), 18)];
  else if (st === 3) pieces = [
    drapeField(h, ry, -.2, .16, [-3, 0, 601, 0], lobes(30, [[.4, 16, .14], [.72, 10, .1]]), 28),
    drapeField(h, ry, .25, .45, [-3, 0, 603, 0], lobes(16, [[.45, 6]]), 16),
    drapeField(h, ry, .58, .8, [-3, 0, 604, 0], lobes(13, [[.55, 5]]), 16)
  ];
  else if (st === 5 || st === 6) pieces = [ // style 1, the summit field running right up to the skyline
    drapeField(h, ry, -.2, .16, [-3, 0, 601, 0], lobes(34, [[.4, 20, .14], [.72, 12, .1]]), 28),
    drapeField(h, ry, -.47, -.28, [10, 12, 602, 5], lobes(18, [[.5, 6]]), 16),
    drapeField(h, ry, .25, .45, [10, 12, 603, 5], lobes(20, [[.45, 8]]), 16),
    drapeField(h, ry, .58, .8, [10, 12, 604, 5], lobes(16, [[.55, 6]]), 16)
  ];
  else if (st === 7) pieces = [ // one big summit cap, its lower edge flowing down in three soft tongues, and two shoulder fields
    drapeField(h, ry, -.27, .23, [-3, 0, 701, 0], lobes(30, [[.27, 30, .08], [.55, 38, .09], [.8, 22, .07]]), 40),
    drapeField(h, ry, .28, .45, [10, 12, 703, 5], lobes(18, [[.45, 7]]), 16),
    drapeField(h, ry, .6, .79, [10, 12, 704, 5], lobes(14, [[.55, 5]]), 16)
  ];
  else if (st === 8) pieces = [ // ?mtn=b's calm rounded caps: snow lying ON the ridge (to the skyline), thickest mid-patch, short gully tails
    drapeField(h, ry, -.22, .13, [-3, 0, 801, 0], lobes(22, [[.36, 20, .1], [.74, 12, .08]], .6), 28),
    drapeField(h, ry, -.55, -.37, [-3, 0, 802, 0], lobes(13, [[.55, 12, .1]], .6), 16),
    drapeField(h, ry, .23, .44, [-3, 0, 803, 0], lobes(14, [[.3, 8, .1], [.7, 14, .1]], .6), 18),
    drapeField(h, ry, .57, .76, [-3, 0, 804, 0], lobes(12, [[.48, 10, .1]], .6), 16)
  ];
  else pieces = [ // broad bands lying along the ridges, broken at the notches
    drapeField(h, ry, -.52, -.03, [9, 10, 621, 6], lobes(34, [[.3, 8, .1], [.72, 12, .1]], .45), 32),
    drapeField(h, ry, -.01, .215, [9, 10, 622, 6], lobes(32, [[.35, 12, .14]], .45), 24),
    drapeField(h, ry, .275, .57, [9, 10, 623, 6], lobes(24, [[.5, 8, .14]], .45), 26),
    drapeField(h, ry, .61, .88, [9, 10, 624, 6], lobes(20, [[.4, 6, .14]], .45), 22)
  ];
  hornSnowAbs(g, P, pieces, shade, C.snow, C.snowSh, { seed: 600 + st * 20, amp: st === 4 ? 1.4 : 1.8, step: 10 });
  hornCross(g, h.x, h.y);
}
function drawMid(g) {
  const L = lay(), y = L.midY, c = mix(PAL.sage, PAL.paper, .45), c2 = mix(PAL.sage, PAL.paper, .25);
  const pts = [[-20, y - 14]]; for (let x = 0; x <= LW + 40; x += 80) pts.push([x, y - 18 + Math.sin(x / 170) * 10 + (hsh(x, 3, 3) - .5) * 8]);
  pts.push([LW + 40, y + 600], [-20, y + 600]);
  gfill(g, pts, c, 51, { amp: 2 });
  // forest band, darker, along the ridge
  const fp = [[-20, y + 6]]; for (let x = 0; x <= LW + 40; x += 60) fp.push([x, y + 2 + Math.sin(x / 120 + 1) * 6]);
  fp.push([LW + 40, y + 600], [-20, y + 600]); gfill(g, fp, c2, 52, { amp: 2.6 });
  // Il Lai: a sliver of lake, stone tint
  const [a, b, ly] = L.lai; gfill(g, [[a, ly + 4], [lerp(a, b, .3), ly - 2], [b, ly], [b - 20, ly + 8], [a + 30, ly + 10]], mix(PAL.stone, PAL.paper, .45), 53, { amp: 1 });
}
function drawHill(g) {
  const L = lay(), y = L.hillTop;
  const pts = portrait
    ? [[-20, y + 10], [90, y - 4], [200, y - 8], [330, y + 6], [520, y + 34], [700, y + 62], [920, y + 90], [920, 1700], [-20, 1700]]
    : [[-20, y + 14], [120, y - 2], [260, y - 6], [420, y + 14], [600, y + 50], [800, y + 96], [1000, y + 140], [1300, y + 170], [1620, y + 190], [1620, 1300], [-20, 1300]];
  gfill(g, pts, PAL.sage, 61, { amp: 2.6, blobs: 14 });
  // grass tufts: tiny darker strokes, seeded
  for (let i = 0; i < (portrait ? 40 : 70); i++) {
    const x = hsh(i, 1, 61) * LW, yy = y + 40 + hsh(i, 2, 61) * (portrait ? 200 : 320);
    g.save(); g.globalAlpha = .35; A.stroke(g, [[x, yy], [x + 2, yy - 6]], PAL.shade, 1.4, 600 + i); A.stroke(g, [[x + 4, yy], [x + 5, yy - 5]], PAL.shade, 1.2, 700 + i); g.restore();
  }
  drawBarn(g, L.barn.x, L.barn.y, L.barn.s);
}
function drawBarn(g, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s);
  // v6.1: the ground shadow follows the whole footprint, the base and its side face
  A.shadow(g, 30, 1, 168, 10, 71);
  const tim = PAL.barn, base = mix(PAL.stone, PAL.paper, .3), roof = mix(PAL.stone, PAL.ink, .2);
  // stone base and its side face (the right side, at the timber side's angle, a darker stone)
  gfill(g, rectPts(-120, -40, 240, 42), base, 72, { amp: 1.4 });
  gfill(g, [[118, -40], [176, -40], [176, -6], [118, 2]], mix(PAL.stone, PAL.ink, .32), 70, { amp: 1.1 });
  // timber body with gable front
  const body = [[-116, -40], [-116, -132], [0, -196], [116, -132], [116, -40]];
  gfill(g, body, tim, 73, { amp: 1.4 });
  // side wall (one shadow plane): the right part of the barn, seen slightly
  gfill(g, [[116, -40], [116, -132], [176, -120], [176, -40]], mix(PAL.barn, PAL.ink, .3), 74, { amp: 1.2 });
  // roof edges
  gfill(g, [[-130, -126], [0, -206], [8, -194], [-122, -118]], roof, 75, { amp: 1 });
  gfill(g, [[0, -206], [130, -126], [186, -116], [60, -198]], roof, 76, { amp: 1 });
  // planks: faint vertical lines
  g.save(); g.globalAlpha = .22; for (let i = -100; i <= 100; i += 18) A.stroke(g, [[i, -44], [i, -130 + Math.abs(i) * .0]], mix(PAL.barn, PAL.paper, .3), 1, 80 + i); g.restore();
  // big doors
  gfill(g, rectPts(-46, -112, 92, 72), mix(PAL.barn, PAL.ink, .35), 77, { amp: 1 });
  g.save(); g.globalAlpha = .4; A.stroke(g, [[0, -110], [0, -42]], mix(PAL.barn, PAL.paper, .3), 1.2, 78); A.stroke(g, [[-44, -110], [44, -44]], mix(PAL.barn, PAL.paper, .25), 1.2, 79); g.restore();
  // the flag, square, over the doors: the only flag in the game
  gfill(g, rectPts(-17, -152, 34, 34), PAL.red, 90, { amp: .7, mottle: false });
  g.fillStyle = PAL.paper; g.fillRect(-3.4, -147, 6.8, 24); g.fillRect(-12, -138.4, 24, 6.8);
  // small hay window
  gfill(g, rectPts(-10, -182, 20, 16), mix(PAL.barn, PAL.ink, .4), 91, { amp: .6, mottle: false });
  g.restore();
}
function drawGround(g) {
  const L = lay(), y = L.roadY, gravel = mix(PAL.stone, PAL.paper, .6);
  const pts = portrait
    ? [[-20, y - 6], [300, y - 14], [600, y - 4], [920, y - 18], [920, 1700], [-20, 1700]]
    : [[-20, y + 40], [200, y + 30], [420, y + 6], [640, y - 6], [900, y - 4], [1200, y + 10], [1620, y + 4], [1620, 1000], [-20, 1000]];
  gfill(g, pts, gravel, 101, { amp: 2, blobs: 12 });
  for (let i = 0; i < 160; i++) { const x = hsh(i, 1, 101) * LW, yy = y + 10 + hsh(i, 2, 101) * (portrait ? 1040 : 190); A.dot(g, x, yy, .9 + hsh(i, 3, 101) * 1.4, mix(PAL.stone, PAL.paper, .48)); }
  drawHutStatic(g);
}
function drawHutStatic(g) {
  const L = lay(), h = L.hut, o = h, tim = PAL.barn, inner = mix(PAL.barn, PAL.paper, .26), plank = mix(PAL.barn, PAL.ink, .12);
  A.shadow(g, o.x + o.w / 2 + 20, o.floorY + 8, o.w * .55, 18, 111);
  // body
  gfill(g, rectPts(o.wallX, o.fasciaY, (o.openX + o.openW + 22) - o.wallX, o.floorY - o.fasciaY + 6), tim, 112, { amp: 1.2 });
  // interior back wall
  gfill(g, rectPts(o.openX, o.openY, o.openW, o.openH), inner, 113, { amp: 1, blobs: 9 });
  // interior shadow plane: under the eave
  A.plane(g, rectPts(o.openX, o.openY, o.openW, o.openH), rectPts(o.openX - 10, o.openY - 10, o.openW + 20, 26), mix(PAL.barn, PAL.paper, .16), 114);
  // top shelf plank
  const s0 = L.spots[0], s4 = L.spots[4];
  gfill(g, rectPts(o.openX - 4, s0.y + s0.h - 2, o.openW + 8, 12), plank, 115, { amp: .8, mottle: false });
  // floor sill
  gfill(g, rectPts(o.openX - 8, o.openY + o.openH - 2, o.openW + 16, 14), plank, 116, { amp: .8, mottle: false });
  // board lines on the outer wall
  g.save(); g.globalAlpha = .2; for (let x = o.wallX + 14; x < o.openX - 6; x += 26) A.stroke(g, [[x, o.fasciaY + 6], [x, o.floorY]], mix(PAL.barn, PAL.paper, .35), 1, 120 + x); g.restore();
  // roof
  const rx0 = o.wallX - 26, rx1 = o.openX + o.openW + 48;
  gfill(g, [[rx0, o.fasciaY + 4], [rx0 + 30, o.roofY], [rx1 - 30, o.roofY - 6], [rx1, o.fasciaY - 2], [rx1 - 4, o.fasciaY + 10], [rx0 + 4, o.fasciaY + 14]], mix(PAL.barn, PAL.ink, .28), 117, { amp: 1.4 });
  gfill(g, [[rx0 + 30, o.roofY], [rx1 - 30, o.roofY - 6], [rx1 - 26, o.roofY + 10], [rx0 + 34, o.roofY + 14]], mix(PAL.barn, PAL.paper, .12), 118, { amp: 1, mottle: false });
  // Kässeli bracket
  // v7: the Kässeli box stands on a low bench on the gravel in front of the hut
  const b = L.box; gfill(g, rectPts(b.x - 70, b.y - 2, 140, 12), plank, 119, { amp: .6, mottle: false });
  gfill(g, rectPts(b.x - 58, b.y + 8, 10, 26), plank, 121, { amp: .4, mottle: false }); gfill(g, rectPts(b.x + 48, b.y + 8, 10, 26), plank, 123, { amp: .4, mottle: false });
  A.shadow(g, b.x, b.y + 34, 80, 6, 124);
  // chalk board (pale weathered plank) for the day total
  const c = L.chalk; gfill(g, rectPts(c.x, c.y, c.w, c.h), mix(PAL.barn, PAL.paper, .72), 122, { amp: 1.2 });
}
function ensureLayers() {
  const L = lay();
  return {
    far: mkLayer('far', 0, LH, drawFar), horn: mkLayer('horn', 0, LH, drawHorn), mid: mkLayer('mid', 0, LH, drawMid),
    hill: mkLayer('hill', 0, LH, drawHill), ground: mkLayer('ground', 0, LH, drawGround)
  };
}

// ---------------------------------------------------------------- builds (drawn things on the view)
function drawBuild(g, id, w, h) {
  const tim = PAL.barn, pale = mix(PAL.barn, PAL.paper, .45), dark = mix(PAL.barn, PAL.ink, .3);
  if (id === 'huehner') {
    A.shadow(g, w / 2, h - 2, w * .45, 7, 201);
    gfill(g, [[10, h - 6], [10, h * .42], [w * .5, h * .14], [w - 12, h * .42], [w - 12, h - 6]], tim, 202, { amp: 1 });
    gfill(g, [[2, h * .44], [w * .5, h * .08], [w - 2, h * .44], [w - 8, h * .5], [w * .5, h * .18], [8, h * .5]], dark, 203, { amp: .8, mottle: false });
    gfill(g, rectPts(w * .38, h * .58, w * .2, h * .36), mix(PAL.barn, PAL.ink, .5), 204, { amp: .5, mottle: false });
    // two hens, paper white with a dot eye
    [[w * .16, h - 4], [w * .86, h - 2]].forEach((p, i) => { gfill(g, [[p[0] - 12, p[1] - 6], [p[0] - 4, p[1] - 20], [p[0] + 8, p[1] - 22], [p[0] + 12, p[1] - 12], [p[0] + 8, p[1]], [p[0] - 10, p[1]]], mix(PAL.paper, PAL.stone, .06), 205 + i, { amp: .6, mottle: false }); A.dot(g, p[0] + 6, p[1] - 17, 1.4, PAL.ink); });
  } else if (id === 'bienen') {
    A.shadow(g, w / 2, h - 2, w * .45, 6, 211);
    gfill(g, [[8, h - 4], [8, h * .3], [w - 8, h * .3], [w - 8, h - 4]], tim, 212, { amp: 1 });
    gfill(g, [[0, h * .34], [w * .1, h * .08], [w * .9, h * .08], [w, h * .34]], dark, 213, { amp: .8, mottle: false });
    for (let i = 0; i < 3; i++) gfill(g, rectPts(16 + i * (w - 32) / 3, h * .48, (w - 32) / 3 - 8, h * .3), mix(PAL.barn, PAL.paper, .55 + i * .08), 214 + i, { amp: .5, mottle: false });
  } else if (id === 'baenkli') {
    A.shadow(g, w / 2, h - 2, w * .46, 6, 221);
    gfill(g, rectPts(6, h * .36, w - 12, 12), tim, 222, { amp: .8 });
    gfill(g, rectPts(10, h * .1, w - 20, 10), tim, 223, { amp: .8 });
    [[18, h * .45], [w - 26, h * .45]].forEach((p, i) => gfill(g, rectPts(p[0], p[1], 8, h * .52), dark, 224 + i, { amp: .5, mottle: false }));
  } else if (id === 'wegweiser') {
    A.shadow(g, w * .4, h - 2, 16, 4, 231);
    gfill(g, rectPts(w * .36, 6, 10, h - 8), tim, 232, { amp: .6 });
    gfill(g, [[4, 14], [w - 18, 14], [w - 2, 30], [w - 18, 46], [4, 46]], mix(PAL.paper, PAL.barn, .06), 233, { amp: .8 });
    const s = curCtx; txtOn(g, 'HOFLADEN', 10, 36, fMono(13), PAL.ink);
  }
}
function txtOn(g, s, x, y, font, color) { g.save(); g.font = font; g.fillStyle = color; g.fillText(s, x, y); g.restore(); }
function dashedCow(x, y, s) {
  const pts = [[-60, -40], [-20, -52], [30, -50], [52, -64], [70, -60], [76, -44], [62, -34], [56, -20], [50, -4], [44, -4], [40, -20], [-30, -18], [-36, -2], [-44, -2], [-50, -22], [-62, -30]];
  pline(pts.map(p => [x + p[0] * s, y + p[1] * s]).concat([[x - 60 * s, y - 40 * s]]), PAL.ink, 1.6, 333, 1, 1, [7, 6]);
}


function drawDoor() {
  const L = lay(), o = L.hut, open = S.door, th = open * 95 * Math.PI / 180, cw = Math.cos(th);
  const x0 = o.openX, x1 = o.openX + o.openW * cw, yt = o.openY - 4, yb = o.openY + o.openH + 2, sk = Math.sin(th) * 22;
  const inner = cw < 0, col = inner ? mix(PAL.barn, PAL.paper, .1) : mix(PAL.barn, PAL.ink, .06);
  if (Math.abs(x1 - x0) < 2) return;
  const pts = [[x0, yt], [x1, yt - sk * .5], [x1, yb + sk * .5], [x0, yb]];
  if (x1 < x0) pts.reverse();
  ctx.save(); gfill(ctx, pts, col, 401, { amp: 1, blobs: 5 });
  // planks and the latch
  const n = 6; ctx.globalAlpha = .25;
  for (let k = 1; k < n; k++) { const xx = lerp(x0, x1, k / n); pline([[xx, yt + 6], [xx, yb - 6]], mix(PAL.barn, PAL.paper, .3), 1.2, 410 + k); }
  ctx.globalAlpha = 1;
  const lx = lerp(x0, x1, .94), ly = o.openY + o.openH * .45;
  gfill(ctx, rectPts(lx - 6, ly - 14, 12, 28), mix(PAL.stone, PAL.paper, .2), 420, { amp: .4, mottle: false, brush: false });
  ctx.restore();
}
function drawBox() {
  const L = lay(), b = L.box, v = S.vis;
  const hop = clamp((gnow - (v.bhop || -1e9)) / 160, 0, 1), dy = hop < 1 ? -Math.sin(hop * Math.PI) * 3 : 0;
  let wig = 0;
  if (S.phase === 'dusk' && S.vis.boxWait && !S.busy && gnow - S.lastInput > 2500) { const p = ((gnow - S.lastInput - 2500) % 1800) / 1800; wig = p < .25 ? Math.sin(p / .25 * Math.PI * 4) * .05 : 0; }
  const tipA = v.tipA || 0;
  ctx.save(); ctx.translate(b.x + 58, b.y + dy); ctx.rotate(tipA * .55 + wig); ctx.translate(-(b.x + 58), -b.y);
  A.drawSprite(ctx, 'kaesseli', b.x, b.y, { seed: 7, pose: { lid: tipA } });
  ctx.restore();
}
function drawCoins() {
  const v = S.vis, L = lay(), b = L.box; if (!v.coins.length) return;
  const mouth = [b.x + 56, b.y - 40], toTin = v.coinsToTin ? clamp((gnow - v.coinsToTin) / 600, 0, 1) : 0;
  for (const c of v.coins) {
    const p = clamp((gnow - c.t) / 240, 0, 1);
    let x = lerp(mouth[0], c.x1, easeOut(p)), y = lerp(mouth[1], c.y1, p) - Math.sin(p * Math.PI) * 30;
    if (toTin) { x = lerp(x, L.tin.x + L.tin.w / 2, toTin); y = lerp(y, L.tin.y + 10, toTin); }
    if (c.kind === 'drawing') { A.drawSprite(ctx, 'drawing', x, y - 30, { seed: 640 + c.k, scale: .4, rot: .2, variant: (c.k % 4) + 1 }); continue; }
    ctx.fillStyle = c.kind === 'blush' ? PAL.blush : PAL.nickel; lumpy(ctx, ell(x, y, 11, 5.5, 12), 1200 + c.k, .6); ctx.fill();
    ctx.fillStyle = mix(c.kind === 'blush' ? PAL.blush : PAL.nickel, PAL.ink, .2); lumpy(ctx, ell(x, y + 3, 11, 3, 10), 1300 + c.k, .4); ctx.fill();
  }
}
// ---- v5 washes: flat multiply over the whole canvas, no blur, no glow
function washRect(g, color, a) {
  if (!(a > 0)) return;
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'multiply'; g.globalAlpha = Math.min(1, a);
  g.fillStyle = color; g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.restore();
}
// v7: an ink-blue night (flat multiply), then a faint flat moonlit blue laid over it (no gradient, no glow)
function drawNightWash(g, a) { a = Math.min(.7, a); washRect(g, '#232E58', a); if (a > 0) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'screen'; g.globalAlpha = a * .09; g.fillStyle = '#5A6E9A'; g.fillRect(0, 0, g.canvas.width, g.canvas.height); g.restore(); } } // a: 0..0.7
function drawDawnTint(g, a) { washRect(g, mix(PAL.blush, PAL.paper, .3), clamp(a, 0, 1) * .22); } // a: 0..1
function noteCard(x, y, w, h, seed, rot, color) {
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(rot); ctx.translate(-x - w / 2, -y - h / 2);
  ctx.save(); ctx.globalAlpha = .5; ctx.fillStyle = PAL.shade; lumpy(ctx, rectPts(x + 5, y + 5, w, h), seed + 1, 1); ctx.fill(); ctx.restore();
  gfill(ctx, rectPts(x, y, w, h), color || PAL.blush, seed, { amp: 1.2, blobs: 4 });
  A.dot(ctx, x + w / 2, y + 7, 3, PAL.ink);
}
function drawRain() {
  if (!S.dayInfo || S.dayInfo.kind !== 'rain' || S.phase !== 'day') return;
  ctx.save(); ctx.strokeStyle = mix(PAL.stone, PAL.paper, .3); ctx.lineWidth = 1.6; ctx.globalAlpha = .55;
  for (let i = 0; i < 90; i++) { const x = (hsh(i, 1, 44) * LW + gnow * .05) % LW, y = (hsh(i, 2, 44) * LH + gnow * .6) % LH; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 16); ctx.stroke(); }
  ctx.restore();
}

// ---- title
const LETTERS = {
  K: [[[0, 0], [0, 1]], [[.62, 0], [.04, .55]], [[.2, .4], [.68, 1]]],
  A: [[[0, 1], [.34, 0], [.7, 1]], [[.14, .6], [.58, .62]]],
  S: [[[.6, .1], [.36, 0], [.06, .12], [.08, .38], [.52, .54], [.62, .82], [.34, 1], [0, .9]]],
  E: [[[.6, 0], [0, 0], [0, 1], [.62, 1]], [[0, .5], [.46, .5]]],
  L: [[[0, 0], [0, 1], [.56, 1]]],
  I: [[[0, 0], [0, 1]]]
};
function drawTitle() {
  const word = ['K', 'A', 'S', 'S', 'E', 'L', 'I'], L = lay();
  const hgt = portrait ? 150 : 130, sp = portrait ? 104 : 108;
  let x = LW / 2 - (word.length - 1) * sp / 2 - sp * .3, y0 = portrait ? 230 : 120;
  word.forEach((ch, i) => {
    const h = hgt * (1 + (hsh(i, 1, 66) - .5) * .18), lean = (hsh(i, 2, 66) - .5) * .12, by = y0 + Math.sin(i * .9) * 8;
    const w = h * .72;
    for (const stk of LETTERS[ch]) {
      const pts = stk.map(p => [x + p[0] * w + (1 - p[1]) * lean * h, by + p[1] * h]);
      const dense = []; for (let k = 0; k < pts.length - 1; k++) { const s = sline(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]); if (k) s.shift(); dense.push(...s); }
      pline(dense, PAL.ink, 2.4, 2000 + i * 9, 1); if (hsh(i, 3, 66) < .4) pline(dense.map(p => [p[0] + 2.4, p[1] + 1]), PAL.ink, 1.4, 2100 + i * 9, 1, .6);
    }
    if (ch === 'A') { A.dot(ctx, x + w * .22, by - 16, 3.6, PAL.ink); A.dot(ctx, x + w * .52, by - 18, 3.6, PAL.ink); }
    x += sp + (ch === 'I' ? -20 : 0);
  });
  const fs = portrait ? 28 : 20;
  txt('LANTSCH/LENZ', 40, LH - 40, fMono(fs), PAL.ink);
  txt('ALLEGRA', LW - 40, LH - 40, fMono(fs), PAL.ink, { align: 'right' });
}
