/* Kässeli: assets.js. Sprites as flat matte gouache on cream paper.
 *
 * window.KAssets (also module.exports under node, minus canvas work):
 *   PAL                         palette tokens (bible §5), one job each
 *   MANIFEST                    {id: {id, box:[w,h], anchor:[ax,ay], src, draw(ctx, seed, pose, variant)}}
 *   drawSprite(ctx, id, x, y, {seed, scale, rot, squash, flip, pose, variant, shadow})
 *   load({id: 'art/cow.png', ...})   PNG override; on error the procedural sprite stays
 *   setRes(r)                   device pixels per logical px (cache resolution)
 *   helpers for game.js: hsh, jit, strSeed, mix, lumpy, gfill, ellipsePts, shadow, grainTile
 *
 * Procedural sprites draw inside their box [0,w]x[0,h], facing right, ground on the bottom guide.
 * Code owns shadow, tilt, squash and flip, so a PNG and its fallback sit on the ground identically.
 */
(function (root) {
  'use strict';

  var PAL = {
    paper: '#E3DEC5', sage: '#9FAE86', stone: '#6E7681', barn: '#4B3428', ochre: '#C9983F',
    nickel: '#A9A79B', red: '#B5432E', blush: '#E6AAA9', ink: '#2B2626', shade: '#7C8A69'
  };

  // ------------------------------------------------------------ seeded noise
  function hsh(a, b, c) {
    var h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul((c | 0) + 7, 0x9e3779b1)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function jit(seed, v, t) { var i = Math.floor(t), f = t - i, u = f * f * (3 - 2 * f); return hsh(seed, i, v) * (1 - u) + hsh(seed, i + 1, v) * u - 0.5; }
  function strSeed(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h | 0; }

  // ------------------------------------------------------------ colour
  function hex2(c) { c = c.replace('#', ''); return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]; }
  function rgb2hex(r) { return '#' + r.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  var mixCache = {};
  function mix(a, b, k) {
    var key = a + b + k; if (mixCache[key]) return mixCache[key];
    var x = hex2(a), y = hex2(b);
    return (mixCache[key] = rgb2hex([x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k]));
  }

  // ------------------------------------------------------------ gouache shapes
  // Resample a polygon (corners) every ~step px and push each point along its normal by
  // low-frequency seeded noise: gouache edges undulate, they do not jitter.
  function lumpyPts(pts, seed, amp, closed, step) {
    amp = amp == null ? 2 : amp; step = step || 9;
    var dense = [], n = pts.length, segs = closed ? n : n - 1, i, k;
    for (i = 0; i < segs; i++) {
      var a = pts[i], b = pts[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.ceil(L / step));
      for (k = 0; k < m; k++) dense.push([a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]);
    }
    if (!closed) dense.push(pts[n - 1]);
    var out = [], d = 0, N = dense.length;
    for (i = 0; i < N; i++) {
      var p0 = dense[(i - 1 + N) % N], p1 = dense[(i + 1) % N];
      if (!closed) { p0 = dense[Math.max(0, i - 1)]; p1 = dense[Math.min(N - 1, i + 1)]; }
      var nx = p0[1] - p1[1], ny = p1[0] - p0[0], l = Math.hypot(nx, ny) || 1;
      if (i) d += Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]);
      var o = (jit(seed, 1, d / 38) * 2 + jit(seed, 2, d / 11) * 0.45) * amp;
      out.push([dense[i][0] + nx / l * o, dense[i][1] + ny / l * o]);
    }
    return out;
  }
  function pathOf(ctx, pts, closed) {
    ctx.beginPath();
    for (var i = 0; i < pts.length; i++) i ? ctx.lineTo(pts[i][0], pts[i][1]) : ctx.moveTo(pts[i][0], pts[i][1]);
    if (closed !== false) ctx.closePath();
  }
  function lumpy(ctx, pts, seed, amp, step) { pathOf(ctx, lumpyPts(pts, seed, amp, true, step), true); }
  function ellipsePts(cx, cy, rx, ry, n, a0, a1) {
    n = n || Math.max(10, Math.ceil((rx + ry) / 4)); a0 = a0 || 0; a1 = a1 == null ? Math.PI * 2 : a1;
    var p = [], full = Math.abs(a1 - a0) >= Math.PI * 2 - 1e-6;
    for (var i = 0; i < (full ? n : n + 1); i++) { var a = a0 + (a1 - a0) * i / n; p.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]); }
    return p;
  }
  // Fill one matte shape: lumpy edge, dragged brush edge, faint mottling. No outlines.
  function gfill(ctx, pts, color, seed, o) {
    o = o || {};
    var lp = lumpyPts(pts, seed, o.amp == null ? 1.6 : o.amp, true, o.step);
    ctx.save();
    ctx.fillStyle = color; pathOf(ctx, lp, true); ctx.fill();
    if (o.brush !== false) {
      ctx.globalAlpha = 0.22; ctx.fillStyle = mix(color, PAL.ink, 0.18);
      ctx.translate(0.7, 0.5); pathOf(ctx, lp, true); ctx.fill(); ctx.translate(-0.7, -0.5);
      ctx.globalAlpha = 1; ctx.fillStyle = color; ctx.translate(-0.3, -0.2); pathOf(ctx, lp, true); ctx.fill(); ctx.translate(0.3, 0.2);
    }
    if (o.mottle !== false) {
      pathOf(ctx, lp, true); ctx.clip();
      var minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9;
      lp.forEach(function (p) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]); });
      var w = maxx - minx, h = maxy - miny, nb = o.blobs || 7;
      for (var i = 0; i < nb; i++) {
        var bx = minx + hsh(seed, i, 11) * w, by = miny + hsh(seed, i, 12) * h, br = (0.15 + 0.3 * hsh(seed, i, 13)) * Math.max(w, h) * 0.6;
        ctx.globalAlpha = 0.035 + 0.03 * hsh(seed, i, 14);
        ctx.fillStyle = hsh(seed, i, 15) < 0.5 ? PAL.paper : mix(color, PAL.ink, 0.3);
        lumpy(ctx, ellipsePts(bx, by, br, br * (0.6 + 0.4 * hsh(seed, i, 16)), 14), seed + i * 7, br * 0.12, 12); ctx.fill();
      }
    }
    ctx.restore();
    return lp;
  }
  // The one shadow plane of an object: clip to the shape, fill a darker flat region.
  function plane(ctx, shapePts, planePts, color, seed) {
    ctx.save();
    pathOf(ctx, lumpyPts(shapePts, seed, 1.6, true), true); ctx.clip();
    ctx.fillStyle = color; lumpy(ctx, planePts, seed + 3, 1.4); ctx.fill();
    ctx.restore();
  }
  // Flat ground shadow: an ellipse in the shade colour, no blur.
  function shadow(ctx, x, y, rx, ry, seed) {
    ctx.save(); ctx.fillStyle = PAL.shade; ctx.globalAlpha = 0.55;
    lumpy(ctx, ellipsePts(x, y, rx, ry, 18), seed || 7, Math.min(2, ry * 0.15)); ctx.fill(); ctx.restore();
  }
  function dot(ctx, x, y, r, c) { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
  function stroke(ctx, pts, c, w, seed) {
    ctx.save(); ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = ctx.lineJoin = 'round';
    pathOf(ctx, lumpyPts(pts, seed, 0.6, false, 5), false); ctx.stroke(); ctx.restore();
  }

  // ------------------------------------------------------------ sprites (local box coords)
  var BRAUN = mix(PAL.barn, PAL.paper, 0.35);

  function drawCow(ctx, seed, pose, w, h, grey) {
    pose = pose || {};
    var head = pose.head || 0, tail = pose.tail || 0, step = pose.step || 0, ear = pose.ear || 0;
    var k = grey ? 0 : (hsh(seed, 1, 1) - 0.5) * 0.12;
    var body = grey ? mix(PAL.stone, PAL.paper, 0.32) : mix(PAL.barn, PAL.paper, 0.35 + k);
    var dark = grey ? mix(PAL.stone, PAL.ink, 0.25) : mix(PAL.barn, PAL.paper, 0.12 + k);
    var pale = grey ? mix(PAL.stone, PAL.paper, 0.62) : mix(PAL.barn, PAL.paper, 0.62);
    var sx = w / 160, sy = h / 110;
    ctx.save(); ctx.scale(sx, sy);
    // legs (far pair a touch darker, near pair body colour)
    var legs = [[34, 1], [104, 1], [46, 0], [114, 0]];
    legs.forEach(function (L, i) {
      var sw = Math.sin(step * Math.PI * 2 + i * 1.7) * (step ? 5 : 0);
      var x = L[0] + sw;
      gfill(ctx, [[x - 6, 66], [x + 6, 66], [x + 6 + sw * .2, 101], [x - 6 + sw * .2, 101]], L[1] ? dark : body, seed + 20 + i, { amp: 0.8, mottle: false });
      ctx.fillStyle = mix(PAL.ink, body, 0.3); lumpy(ctx, [[x - 6 + sw * .2, 98], [x + 6 + sw * .2, 98], [x + 6 + sw * .2, 104], [x - 6 + sw * .2, 104]], seed + 30 + i, 0.5); ctx.fill();
    });
    // tail
    var ta = 0.25 + tail * 0.35;
    stroke(ctx, [[22, 36], [16 - Math.sin(ta) * 6, 52], [14 - Math.sin(ta) * 12, 74]], dark, 3.2, seed + 5);
    gfill(ctx, ellipsePts(13 - Math.sin(ta) * 12, 78, 4.5, 7, 10), dark, seed + 6, { amp: 0.8, mottle: false, brush: false });
    // body
    var bodyPts = [[20, 34], [40, 26], [80, 28], [118, 24], [130, 34], [132, 56], [124, 72], [84, 74], [44, 76], [22, 66], [16, 50]];
    gfill(ctx, bodyPts, body, seed + 1, { amp: 2.2 });
    // the one shadow plane: belly
    plane(ctx, bodyPts, [[10, 60], [140, 58], [140, 90], [10, 90]], dark, seed + 2);
    // udder hint
    if (!grey) gfill(ctx, ellipsePts(92, 76, 9, 5, 10), pale, seed + 8, { amp: 0.6, mottle: false });
    // head
    var hy = 20 + head * 36, hx = 124 + head * 6;
    gfill(ctx, [[118, 30], [128, hy - 4], [hx + 14, hy - 2], [138, 42 + head * 10]], body, seed + 9, { amp: 1.2, mottle: false }); // neck
    var headPts = [[hx, hy], [hx + 18, hy - 4], [hx + 30, hy + 10], [hx + 32, hy + 26], [hx + 24, hy + 34], [hx + 10, hy + 30], [hx - 2, hy + 14]];
    gfill(ctx, headPts, body, seed + 10, { amp: 1.2, mottle: false });
    gfill(ctx, ellipsePts(hx + 26, hy + 27, 8.5, 7, 12), pale, seed + 11, { amp: 0.7, mottle: false, brush: false }); // muzzle
    // ear
    var ea = -0.4 + ear * 0.5;
    ctx.save(); ctx.translate(hx + 3, hy + 6); ctx.rotate(ea);
    gfill(ctx, [[0, 0], [-16, -4], [-14, 5]], dark, seed + 12, { amp: 0.6, mottle: false, brush: false }); ctx.restore();
    // horns
    var hornC = mix(PAL.paper, PAL.stone, 0.18);
    if (grey) {
      stroke(ctx, [[hx + 9, hy + 1], [hx + 4, hy - 9], [hx + 12, hy - 15]], hornC, 4, seed + 13);
      stroke(ctx, [[hx + 12, hy - 15], [hx + 14, hy - 16]], PAL.ink, 3, seed + 14);
    } else {
      stroke(ctx, [[hx + 9, hy + 1], [hx + 8, hy - 7], [hx + 13, hy - 10]], hornC, 3.6, seed + 13);
    }
    // eye: a dot
    dot(ctx, hx + 17, hy + 10, 2.1, PAL.ink);
    // bell on a strap
    var bx = hx - 2 + head * 2, by = hy + 36 - head * 6;
    stroke(ctx, [[hx + 2, hy + 24], [bx, by]], mix(PAL.barn, PAL.ink, 0.3), 3, seed + 15);
    gfill(ctx, [[bx - 6, by - 2], [bx + 6, by - 2], [bx + 8, by + 11], [bx - 8, by + 11]], mix(PAL.stone, PAL.paper, 0.15), seed + 16, { amp: 0.6, mottle: false });
    // ear tag (Wanda)
    if (pose.tag) gfill(ctx, [[hx - 6, hy + 8], [hx - 1, hy + 8], [hx - 1, hy + 15], [hx - 6, hy + 15]], mix(PAL.paper, PAL.ochre, 0.0), seed + 17, { amp: 0.3, mottle: false, brush: false });
    // flower on the head (summer end, Bella)
    if (pose.flower) {
      for (var i = 0; i < 5; i++) { var a = i / 5 * Math.PI * 2; gfill(ctx, ellipsePts(hx + 12 + Math.cos(a) * 4, hy - 6 + Math.sin(a) * 4, 3.4, 3.4, 8), PAL.blush, seed + 40 + i, { amp: 0.3, mottle: false, brush: false }); }
      dot(ctx, hx + 12, hy - 6, 2, PAL.ochre);
    }
    ctx.restore();
  }

  function goodsBox(w, h, ref) { return [w / ref[0], h / ref[1]]; }

  function drawEier(ctx, seed, pose, w, h) {
    var s = goodsBox(w, h, [80, 44]); ctx.save(); ctx.scale(s[0], s[1]);
    var lid = mix(PAL.ochre, PAL.paper, 0.35), box = PAL.ochre;
    // lid ajar behind
    gfill(ctx, [[8, 18], [70, 4], [74, 12], [10, 26]], lid, seed + 1, { amp: 0.8 });
    // eggs peeking
    for (var i = 0; i < 3; i++) gfill(ctx, ellipsePts(20 + i * 20, 22, 8.5, 9.5, 14), mix(PAL.paper, PAL.ochre, 0.12 + 0.1 * hsh(seed, i, 2)), seed + 5 + i, { amp: 0.6, mottle: false });
    var bp = [[4, 24], [76, 24], [72, 44], [8, 44]];
    gfill(ctx, bp, box, seed + 2, { amp: 1 });
    plane(ctx, bp, [[0, 36], [80, 36], [80, 50], [0, 50]], mix(PAL.ochre, PAL.barn, 0.28), seed + 3);
    ctx.restore();
  }
  function drawMutschli(ctx, seed, pose, w, h) {
    var s = goodsBox(w, h, [70, 50]); ctx.save(); ctx.scale(s[0], s[1]);
    var top = ellipsePts(35, 18, 31, 11, 20);
    var side = [[4, 18], [66, 18], [65, 42], [56, 49], [14, 49], [5, 42]];
    gfill(ctx, side, mix(PAL.ochre, PAL.paper, 0.45), seed + 1, { amp: 1 });
    plane(ctx, side, [[40, 10], [80, 10], [80, 60], [44, 60]], mix(PAL.ochre, PAL.paper, 0.2), seed + 2);
    gfill(ctx, top, mix(PAL.ochre, PAL.paper, 0.6), seed + 3, { amp: 1 });
    ctx.restore();
  }
  function drawSalsiz(ctx, seed, pose, w, h) {
    var s = goodsBox(w, h, [90, 44]); ctx.save(); ctx.scale(s[0], s[1]);
    var c = mix(PAL.ochre, PAL.barn, 0.62);
    stroke(ctx, [[20, 8], [45, 2], [70, 8]], mix(PAL.paper, PAL.ochre, 0.2), 1.6, seed + 9);
    for (var i = 0; i < 2; i++) {
      var x = 22 + i * 44, p = [[x - 12, 10], [x + 10, 8], [x + 13, 40], [x - 11, 43]];
      gfill(ctx, p, mix(c, PAL.paper, i * 0.08), seed + i * 3, { amp: 1.2 });
      plane(ctx, p, [[x + 3, 0], [x + 20, 0], [x + 20, 50], [x + 3, 50]], mix(c, PAL.ink, 0.25), seed + i * 3 + 1);
      for (var k = 0; k < 4; k++) dot(ctx, x - 6 + hsh(seed, i * 9 + k, 3) * 12, 16 + hsh(seed, i * 9 + k, 4) * 22, 1.3, mix(PAL.paper, PAL.ochre, 0.3));
    }
    ctx.restore();
  }
  function drawBirnbrot(ctx, seed, pose, w, h) {
    var s = goodsBox(w, h, [96, 44]); ctx.save(); ctx.scale(s[0], s[1]);
    var c = mix(PAL.ochre, PAL.barn, 0.72);
    var p = [[6, 26], [20, 10], [60, 6], [86, 12], [94, 30], [88, 43], [10, 43]];
    gfill(ctx, p, c, seed + 1, { amp: 1.6 });
    plane(ctx, p, [[0, 34], [100, 32], [100, 50], [0, 50]], mix(c, PAL.ink, 0.25), seed + 2);
    for (var k = 0; k < 6; k++) gfill(ctx, ellipsePts(18 + k * 12 + hsh(seed, k, 5) * 6, 18 + hsh(seed, k, 6) * 12, 3, 2.2, 8), mix(PAL.ochre, PAL.paper, 0.1), seed + 10 + k, { amp: 0.3, mottle: false, brush: false });
    ctx.restore();
  }
  function drawKaese(ctx, seed, pose, w, h) {
    var s = goodsBox(w, h, [80, 56]); ctx.save(); ctx.scale(s[0], s[1]);
    var face = [[4, 54], [6, 30], [74, 4], [76, 54]];
    gfill(ctx, face, mix(PAL.ochre, PAL.paper, 0.52), seed + 1, { amp: 1 });
    // rind along the top edge and the back
    gfill(ctx, [[4, 32], [74, 5], [77, 8], [77, 13], [8, 38]], PAL.ochre, seed + 2, { amp: 0.6, mottle: false });
    gfill(ctx, [[70, 8], [77, 6], [78, 54], [70, 54]], PAL.ochre, seed + 3, { amp: 0.6, mottle: false });
    plane(ctx, face, [[0, 46], [80, 46], [80, 60], [0, 60]], mix(PAL.ochre, PAL.paper, 0.32), seed + 4);
    for (var k = 0; k < 3; k++) gfill(ctx, ellipsePts(24 + k * 14, 40 - k * 5, 2.8, 2.2, 8), mix(PAL.ochre, PAL.paper, 0.35), seed + 6 + k, { amp: 0.3, mottle: false, brush: false });
    ctx.restore();
  }
  function jar(ctx, seed, w, h, ref, fill, lid) {
    var s = goodsBox(w, h, ref); ctx.save(); ctx.scale(s[0], s[1]);
    var W = ref[0], H = ref[1];
    var body = [[W * .12, H * .3], [W * .88, H * .3], [W * .94, H * .55], [W * .9, H * .97], [W * .1, H * .97], [W * .06, H * .55]];
    gfill(ctx, body, fill, seed + 1, { amp: 1 });
    plane(ctx, body, [[W * .62, 0], [W, 0], [W, H], [W * .62, H]], mix(fill, PAL.barn, 0.25), seed + 2);
    gfill(ctx, [[W * .18, H * .2], [W * .82, H * .2], [W * .84, H * .32], [W * .16, H * .32]], mix(PAL.paper, PAL.ochre, 0.15), seed + 3, { amp: .6, mottle: false });
    gfill(ctx, [[W * .06, H * .08], [W * .94, H * .1], [W * .98, H * .26], [W * .86, H * .3], [W * .5, H * .24], [W * .14, H * .3], [W * .02, H * .24]], lid, seed + 4, { amp: 1.2 });
    // paper label
    gfill(ctx, [[W * .24, H * .52], [W * .72, H * .52], [W * .72, H * .74], [W * .24, H * .74]], mix(PAL.paper, PAL.ochre, 0.1), seed + 5, { amp: .5, mottle: false, brush: false });
    ctx.restore();
  }
  function drawHonig(ctx, seed, pose, w, h) { jar(ctx, seed, w, h, [60, 72], PAL.ochre, mix(PAL.paper, PAL.ochre, 0.25)); }
  function drawKonfi(ctx, seed, pose, w, h) { jar(ctx, seed, w, h, [56, 64], mix(PAL.ochre, PAL.barn, 0.42), mix(PAL.paper, PAL.ochre, 0.3)); }

  function drawKaesseli(ctx, seed, pose, w, h) {
    var s = goodsBox(w, h, [120, 110]); ctx.save(); ctx.scale(s[0], s[1]);
    var wood = mix(PAL.barn, PAL.paper, 0.3), dark = mix(PAL.barn, PAL.ink, 0.15);
    var lidOpen = pose && pose.lid ? pose.lid : 0;
    var front = [[10, 34], [110, 34], [108, 108], [12, 108]];
    gfill(ctx, front, wood, seed + 1, { amp: 1.2 });
    plane(ctx, front, [[80, 20], [130, 20], [130, 120], [80, 120]], mix(PAL.barn, PAL.paper, 0.18), seed + 2);
    // planks
    ctx.save(); ctx.globalAlpha = 0.35; stroke(ctx, [[14, 72], [106, 71]], dark, 1.4, seed + 3); ctx.restore();
    // lid (hinged at back)
    ctx.save(); ctx.translate(60, 34); ctx.rotate(-lidOpen * 0.5); ctx.translate(-60, -34);
    gfill(ctx, [[4, 20], [116, 20], [118, 36], [2, 36]], mix(PAL.barn, PAL.paper, 0.22), seed + 4, { amp: 1 });
    gfill(ctx, [[42, 25], [78, 25], [78, 30], [42, 30]], PAL.ink, seed + 5, { amp: 0.4, mottle: false, brush: false }); // coin slot
    ctx.restore();
    // two nail heads
    dot(ctx, 22, 46, 2, dark); dot(ctx, 98, 46, 2, dark);
    ctx.restore();
  }

  function drawDrawing(ctx, seed, pose, w, h, variant) {
    var s = goodsBox(w, h, [110, 80]); ctx.save(); ctx.scale(s[0], s[1]);
    variant = variant || 1;
    var sheet = [[3, 2], [107, 4], [106, 78], [4, 77]];
    gfill(ctx, sheet, PAL.blush, seed + 1, { amp: 0.8, blobs: 4 });
    function cr(pts, c, wd, sd) { ctx.save(); ctx.globalAlpha = .9; stroke(ctx, pts, c, wd || 2.4, sd); ctx.restore(); }
    var sg = mix(PAL.sage, PAL.ink, 0.15), br = mix(PAL.barn, PAL.paper, 0.2);
    cr([[6, 62], [30, 58], [60, 63], [104, 58]], sg, 2.6, seed + 2); // crayon ground
    if (variant === 1) { // cows
      [[30, 46], [70, 44]].forEach(function (c, i) {
        cr(ellipsePts(c[0], c[1], 13, 7, 12).concat([ellipsePts(c[0], c[1], 13, 7, 12)[0]]), br, 2.2, seed + 10 + i);
        cr([[c[0] + 12, c[1] - 4], [c[0] + 19, c[1] - 7], [c[0] + 20, c[1] - 1]], br, 2, seed + 12 + i);
        for (var l = 0; l < 4; l++) cr([[c[0] - 9 + l * 6, c[1] + 6], [c[0] - 9 + l * 6, c[1] + 13]], br, 2, seed + 20 + l + i * 4);
        dot(ctx, c[0] + 17, c[1] - 4, 1.3, PAL.ink);
      });
    } else if (variant === 2) { // the barn with its flag
      cr([[30, 58], [30, 32], [55, 18], [80, 32], [80, 58]], br, 2.6, seed + 3);
      cr([[48, 58], [48, 42], [62, 42], [62, 58]], br, 2, seed + 4);
      ctx.fillStyle = PAL.ink; ctx.globalAlpha = .8; ctx.fillRect(52, 27, 7, 7); ctx.globalAlpha = 1;
      cr([[14, 22], [20, 14], [26, 22]], mix(PAL.stone, PAL.ink, 0.2), 2, seed + 5);
    } else if (variant === 3) { // a person (the only people in the game)
      cr(ellipsePts(54, 22, 8, 8, 10).concat([[62, 22]]), PAL.ink, 2.2, seed + 3);
      cr([[54, 30], [54, 50]], PAL.ink, 2.2, seed + 4);
      cr([[40, 36], [54, 38], [70, 33]], PAL.ink, 2.2, seed + 5);
      cr([[54, 50], [46, 62]], PAL.ink, 2.2, seed + 6); cr([[54, 50], [62, 62]], PAL.ink, 2.2, seed + 7);
      cr([[70, 33], [78, 24], [84, 30], [80, 36], [72, 34]], mix(PAL.sage, PAL.ink, 0.1), 2, seed + 8); // a flower
    } else { // the mountain and a cow
      cr([[8, 58], [40, 14], [56, 30], [66, 22], [102, 58]], mix(PAL.stone, PAL.ink, 0.2), 2.4, seed + 3);
      cr([[33, 24], [40, 14], [47, 23]], PAL.ink, 1.6, seed + 4);
      cr(ellipsePts(74, 52, 10, 5, 10).concat([[84, 52]]), br, 2, seed + 5);
    }
    ctx.restore();
  }

  function drawHeli(ctx, seed, pose, w, h) {
    var s = goodsBox(w, h, [360, 150]); ctx.save(); ctx.scale(s[0], s[1]);
    var c = PAL.stone, d = mix(PAL.stone, PAL.ink, 0.3), glass = mix(PAL.paper, PAL.stone, 0.25);
    var blur = pose && pose.rotor != null ? pose.rotor : 0;
    // tail boom and fin
    gfill(ctx, [[40, 54], [190, 62], [190, 76], [40, 66]], c, seed + 1, { amp: 0.8 });
    gfill(ctx, [[22, 30], [44, 34], [50, 66], [34, 70]], c, seed + 2, { amp: 0.8 });
    // tail rotor disc as two short strokes
    stroke(ctx, [[36, 36 + Math.sin(blur) * 10], [36, 64 - Math.sin(blur) * 10]], d, 2, seed + 3);
    // cabin
    var cab = [[176, 48], [236, 30], [300, 34], [330, 58], [332, 92], [306, 108], [196, 108], [172, 86]];
    gfill(ctx, cab, c, seed + 4, { amp: 1.4 });
    plane(ctx, cab, [[160, 90], [340, 88], [340, 120], [160, 120]], d, seed + 5);
    gfill(ctx, [[262, 40], [298, 40], [322, 62], [322, 76], [262, 76]], glass, seed + 6, { amp: .8, mottle: false }); // windscreen
    gfill(ctx, [[214, 44], [252, 40], [252, 76], [214, 76]], glass, seed + 7, { amp: .8, mottle: false });
    // mast
    gfill(ctx, [[236, 20], [256, 20], [258, 32], [234, 32]], d, seed + 8, { amp: .5, mottle: false });
    // main rotor: a thin ink line, length breathing with blur phase
    var L = 150 + Math.cos(blur) * 24;
    stroke(ctx, [[246 - L, 18], [246 + L * 0.85, 16]], PAL.ink, 2.2, seed + 9);
    // skids
    stroke(ctx, [[196, 108], [190, 124]], d, 3, seed + 10); stroke(ctx, [[296, 108], [300, 124]], d, 3, seed + 11);
    stroke(ctx, [[172, 126], [318, 126], [326, 120]], d, 3.4, seed + 12);
    // hook
    stroke(ctx, [[248, 108], [248, 134]], PAL.ink, 1.6, seed + 13);
    ctx.restore();
  }


  // ---- loop 2: milk can, copper kettle, cheese wheel (3 rind tints), chalk slab
  function drawKanne(ctx, seed, pose, w, h) {
    var s = goodsBox(w, h, [40, 58]); ctx.save(); ctx.scale(s[0], s[1]);
    var tin = mix(PAL.paper, PAL.stone, 0.22), dark = mix(PAL.paper, PAL.stone, 0.48);
    var body = [[6, 20], [34, 20], [36, 56], [4, 56]];
    gfill(ctx, [[12, 6], [28, 6], [30, 14], [34, 20], [6, 20], [10, 14]], tin, seed + 1, { amp: 0.6, mottle: false }); // shoulder
    gfill(ctx, body, tin, seed + 2, { amp: 0.8 });
    plane(ctx, body, [[25, 0], [44, 0], [44, 60], [25, 60]], dark, seed + 3);
    gfill(ctx, [[5, 32], [35, 32], [35, 40], [5, 40]], PAL.ochre, seed + 4, { amp: 0.5, mottle: false, brush: false }); // the goods band
    gfill(ctx, [[11, 1], [29, 1], [29, 7], [11, 7]], dark, seed + 5, { amp: 0.4, mottle: false, brush: false }); // lid
    ctx.restore();
  }
  function drawKessi(ctx, seed, pose, w, h) {
    var s = goodsBox(w, h, [120, 96]); ctx.save(); ctx.scale(s[0], s[1]);
    var cu = mix(PAL.barn, PAL.ochre, 0.38), dark = mix(PAL.barn, PAL.ink, 0.2);
    var body = [[10, 24], [110, 24], [104, 70], [86, 90], [34, 90], [16, 70]];
    gfill(ctx, body, cu, seed + 1, { amp: 1.2 });
    plane(ctx, body, [[0, 64], [120, 58], [120, 100], [0, 100]], dark, seed + 2);
    gfill(ctx, [[4, 18], [116, 18], [114, 28], [6, 28]], PAL.ochre, seed + 3, { amp: 0.6, mottle: false }); // the rim
    var fill = pose && pose.lid ? pose.lid : 0; // milk level 0..1, seen over the rim
    if (fill > 0) gfill(ctx, ellipsePts(60, 20, 48, 4 + fill * 3, 18), PAL.paper, seed + 4, { amp: 0.5, mottle: false, brush: false });
    ctx.restore();
  }
  // variant 4 = Bergkäse: the darkest barn rind
  var RIND = [PAL.ochre, mix(PAL.ochre, PAL.barn, 0.3), mix(PAL.ochre, PAL.barn, 0.6), mix(PAL.ochre, PAL.barn, 0.86)];
  function drawLaib(ctx, seed, pose, w, h, variant) {
    var s = goodsBox(w, h, [64, 34]); ctx.save(); ctx.scale(s[0], s[1]);
    var r = RIND[Math.max(0, Math.min(3, (variant || 1) - 1))];
    var side = [[2, 10], [62, 10], [62, 28], [56, 33], [8, 33], [2, 28]];
    gfill(ctx, side, r, seed + 1, { amp: 0.8 });
    plane(ctx, side, [[0, 24], [64, 24], [64, 40], [0, 40]], mix(r, PAL.ink, 0.2), seed + 2);
    gfill(ctx, ellipsePts(32, 10, 30, 7, 18), mix(r, PAL.paper, 0.25), seed + 3, { amp: 0.6, mottle: false });
    if (variant === 4) { // the paper casein mark: a small cross on the side
      ctx.fillStyle = mix(PAL.paper, r, 0.08);
      lumpy(ctx, [[20, 19.6], [28, 19.4], [28, 22.2], [20, 22.4]], seed + 4, 0.25); ctx.fill();
      lumpy(ctx, [[22.6, 17], [25.4, 17], [25.4, 25], [22.6, 25]], seed + 5, 0.25); ctx.fill();
    }
    ctx.restore();
  }

  // ---- v5: OFFEN sign, wagon, bottom shelf, cool box, road sign
  var HANDF = "'Nanum Pen Script', cursive", MONOF = "'IBM Plex Mono', monospace";
  function fontsReady() { try { return typeof document === 'undefined' || !document.fonts || (document.fonts.check('40px ' + HANDF) && document.fonts.check('500 14px ' + MONOF)); } catch (e) { return true; } }
  function fitText(ctx, str, font, size, maxW) { ctx.font = font(size); var w = ctx.measureText(str).width; if (w > maxW) { size = Math.max(8, Math.floor(size * maxW / w)); ctx.font = font(size); } return size; }
  function rectPts(x, y, w, h) { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; }
  var hand = function (s) { return s + 'px ' + HANDF; }, mono = function (s) { return '500 ' + s + 'px ' + MONOF; };
  var BOARD = mix(PAL.paper, PAL.barn, 0.06);
  // the hanging board alone (no strings), box 160x130; v7.1: face 1 = GESCHLOSSEN (red pencil, the morning), 2 = OFFEN (ink, after the tap); 3 / 4 = CLOSED / OPEN (EN)
  function drawOffenFace(ctx, seed, pose, variant) {
    var b = [[10, 36], [150, 34], [151, 120], [9, 122]];
    gfill(ctx, b, BOARD, seed + 1, { amp: 1, blobs: 4 });
    plane(ctx, b, [[0, 110], [160, 108], [160, 130], [0, 130]], mix(BOARD, PAL.barn, 0.16), seed + 2);
    dot(ctx, 26, 44, 2.2, mix(PAL.barn, PAL.ink, 0.3)); dot(ctx, 134, 43, 2.2, mix(PAL.barn, PAL.ink, 0.3));
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    var closed = variant === 1 || variant === 3 || !variant, word = variant === 3 ? 'CLOSED' : variant === 4 ? 'OPEN' : closed ? 'GESCHLOSSEN' : 'OFFEN';
    if (closed) { var cs = fitText(ctx, word, hand, word === 'CLOSED' ? 56 : 40, 126); ctx.fillStyle = PAL.red; ctx.translate(80, 92 + (cs > 44 ? 4 : 0)); ctx.rotate(-0.025); ctx.fillText(word, 0, 0); }
    else { fitText(ctx, word, hand, 66, 126); ctx.fillStyle = PAL.ink; ctx.translate(80, 100); ctx.rotate(-0.03); ctx.fillText(word, 0, 0); }
    ctx.restore();
  }
  var WAGON = { box: [480, 140], deck: { x: 36, y: 0, w: 428, h: 78 }, standY: 78 };
  function drawWagonBody(ctx, seed) {
    var tim = mix(PAL.barn, PAL.paper, 0.15), dark = mix(PAL.barn, PAL.ink, 0.3), hub = mix(PAL.stone, PAL.paper, 0.2);
    shadow(ctx, 246, 138, 220, 6, seed + 1);
    // draw bar and its T handle, left
    gfill(ctx, [[40, 88], [44, 94], [6, 110], [2, 104]], dark, seed + 2, { amp: 0.4, mottle: false });
    gfill(ctx, [[0, 96], [7, 95], [9, 116], [2, 117]], dark, seed + 3, { amp: 0.3, mottle: false });
    // under-frame beams over the axles
    gfill(ctx, rectPts(80, 90, 48, 12), dark, seed + 4, { amp: 0.4, mottle: false });
    gfill(ctx, rectPts(364, 90, 48, 12), dark, seed + 5, { amp: 0.4, mottle: false });
    // end stakes
    gfill(ctx, rectPts(24, 40, 8, 42), tim, seed + 6, { amp: 0.4, mottle: false });
    gfill(ctx, rectPts(468, 40, 8, 42), tim, seed + 7, { amp: 0.4, mottle: false });
    // the deck: one long plank, its front edge the shadow plane
    var deck = rectPts(20, 76, 460, 18);
    gfill(ctx, deck, tim, seed + 8, { amp: 0.8, blobs: 6 });
    plane(ctx, deck, rectPts(10, 87, 480, 12), mix(tim, PAL.ink, 0.22), seed + 9);
    ctx.save(); ctx.globalAlpha = 0.3; for (var i = 1; i < 5; i++) stroke(ctx, [[20 + i * 92, 78], [20 + i * 92, 86]], dark, 1.1, seed + 20 + i); ctx.restore();
    // wheels: the cart's wheels, a size up
    [104, 388].forEach(function (wx, i) {
      ctx.fillStyle = dark; lumpy(ctx, ellipsePts(wx, 112, 28, 28, 18), seed + 30 + i, 0.7); ctx.fill();
      ctx.save(); ctx.globalAlpha = 0.35; stroke(ctx, [[wx - 18, 112], [wx + 18, 112]], mix(PAL.barn, PAL.paper, 0.2), 1.4, seed + 34 + i); stroke(ctx, [[wx, 94], [wx, 130]], mix(PAL.barn, PAL.paper, 0.2), 1.4, seed + 36 + i); ctx.restore();
      dot(ctx, wx, 112, 4, hub);
    });
  }
  function drawKuehlBox(ctx, seed) {
    var body = mix(PAL.barn, PAL.ink, 0.12), lid = mix(PAL.barn, PAL.ink, 0.3), door = mix(PAL.barn, PAL.paper, 0.08);
    shadow(ctx, 52, 127, 50, 5, seed + 1);
    [[16, 112], [78, 112]].forEach(function (p, i) { gfill(ctx, rectPts(p[0], p[1], 8, 15), lid, seed + 2 + i, { amp: 0.3, mottle: false }); });
    var bp = rectPts(8, 20, 84, 94);
    gfill(ctx, bp, body, seed + 4, { amp: 1 });
    plane(ctx, bp, [[70, 10], [100, 10], [100, 120], [70, 120]], mix(body, PAL.ink, 0.25), seed + 5);
    gfill(ctx, [[4, 12], [96, 12], [97, 24], [3, 24]], lid, seed + 6, { amp: 0.6, mottle: false });
    gfill(ctx, rectPts(16, 32, 52, 72), door, seed + 7, { amp: 0.6, mottle: false });
    ctx.save(); ctx.globalAlpha = 0.25; stroke(ctx, [[19, 68], [65, 68]], mix(PAL.barn, PAL.paper, 0.35), 1, seed + 8); ctx.restore();
    gfill(ctx, rectPts(58, 52, 6, 30), PAL.ochre, seed + 9, { amp: 0.3, mottle: false, brush: false });
  }
  function drawWegweiser2Body(ctx, seed) {
    var pole = mix(PAL.stone, PAL.paper, 0.3), edge = mix(PAL.ochre, PAL.barn, 0.25);
    shadow(ctx, 85, 198, 22, 4, seed + 1);
    gfill(ctx, rectPts(80, 10, 10, 190), pole, seed + 2, { amp: 0.5, mottle: false });
    gfill(ctx, rectPts(78, 4, 14, 8), mix(pole, PAL.ink, 0.2), seed + 3, { amp: 0.3, mottle: false });
    // finger 1 points right: HOFLADEN
    var f1 = [[10, 30], [146, 30], [166, 48], [146, 66], [10, 66]];
    gfill(ctx, f1, PAL.ochre, seed + 4, { amp: 0.7, mottle: false });
    plane(ctx, f1, rectPts(0, 60, 170, 10), edge, seed + 5);
    // finger 2 points left: LANTSCH
    var f2 = [[24, 78], [160, 78], [160, 114], [24, 114], [4, 96]];
    gfill(ctx, f2, PAL.ochre, seed + 6, { amp: 0.7, mottle: false });
    plane(ctx, f2, rectPts(0, 108, 170, 10), edge, seed + 7);
    ctx.save(); ctx.fillStyle = PAL.ink; ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left'; fitText(ctx, 'HOFLADEN', mono, 15, 86); ctx.fillText('HOFLADEN', 18, 54);
    ctx.textAlign = 'right'; ctx.font = mono(11); ctx.fillText('5 MIN', 142, 54);
    ctx.textAlign = 'left'; fitText(ctx, 'LANTSCH', mono, 15, 86); ctx.fillText('LANTSCH', 30, 102);
    ctx.textAlign = 'right'; ctx.font = mono(11); ctx.fillText('1 H', 152, 102);
    ctx.restore();
  }
  function drawTafel(ctx, seed, pose, w, h) {
    var s = goodsBox(w, h, [440, 430]); ctx.save(); ctx.scale(s[0], s[1]);
    var slab = [[4, 6], [436, 2], [438, 426], [2, 428]];
    gfill(ctx, slab, mix(PAL.stone, PAL.ink, 0.42), seed + 1, { amp: 1.6, blobs: 10 });
    ctx.restore();
  }

  // ---- v6: Ätti, the farmer (an older Kilian). Flat matte side profile, facing right.
  var SKIN = mix(PAL.blush, PAL.ochre, 0.35), SKIN_D = mix(SKIN, PAL.barn, 0.22), CHEEK = mix(SKIN, PAL.red, 0.22);
  var HAIR = mix(PAL.ink, PAL.stone, 0.36), GREY = mix(PAL.paper, PAL.stone, 0.38), GREY_D = mix(PAL.stone, PAL.paper, 0.25), BROW = mix(PAL.ink, PAL.stone, 0.4);
  var HAT = mix(PAL.ink, PAL.barn, 0.32), HATBAND = mix(PAL.ink, PAL.barn, 0.08);
  // the dark chocolate fine-knit sweater (barn browns): ribbed cuffs and hem a shade darker, a placket and a grid of tiny buttons
  // v6.1: the hut's timber brown and the barn's stone greys, full strength
  var KNIT = PAL.barn, KNIT_D = mix(PAL.barn, PAL.ink, 0.32), RIB = mix(PAL.barn, PAL.ink, 0.24), ARM = mix(PAL.barn, PAL.paper, 0.09), BTN = mix(PAL.barn, PAL.paper, 0.4);
  var TROUS = mix(PAL.stone, PAL.ink, 0.3), TROUS_D = mix(PAL.stone, PAL.ink, 0.5), BOOT = mix(PAL.ink, PAL.barn, 0.25);
  // placket + 3x4 button grid; (x, y) = the top of the placket, u = unit size
  function knitButtons(ctx, x, y, u, seed) {
    sfill(ctx, [[x - 1.4 * u, y], [x + 1.4 * u, y], [x + 1.4 * u, y + 15 * u], [x - 1.4 * u, y + 15 * u]], KNIT_D, seed, { mottle: false, brush: false, amp: 0.2, per: 2 });
    for (var r = 0; r < 4; r++) {
      dot(ctx, x, y + (2 + r * 3.6) * u, 0.75 * u, BTN);
      for (var c = 1; c < 3; c++) dot(ctx, x - c * 3.4 * u, y + (1.6 + r * 3.6) * u, 0.75 * u, BTN);
    }
  }
  // closed Catmull-Rom through the control points: soft gouache curves, no corners
  function soft(pts, per) {
    per = per || 5; var n = pts.length, out = [];
    for (var i = 0; i < n; i++) {
      var p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      for (var k = 0; k < per; k++) {
        var t = k / per, t2 = t * t, t3 = t2 * t;
        out.push([0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
      }
    }
    return out;
  }
  function sfill(ctx, pts, color, seed, o) { o = o || {}; if (o.amp == null) o.amp = 0.5; o.step = o.step || 4; return gfill(ctx, soft(pts, o.per), color, seed, o); }
  // hat transform (head-box coords): the hat pivots on its brim centre (58, 44)
  function hatXf(o, p) {
    var lift = o.hatLift || 0, r = o.hatRot || 0, dx = p[0] - 58, dy = p[1] - 44;
    return [58 + dx * Math.cos(r) - dy * Math.sin(r), 44 - lift + dx * Math.sin(r) + dy * Math.cos(r)];
  }
  // the head in its own 120x130 box, neck point (58, 118). o: {hatLift, hatRot, nod}
  function attiHead(ctx, seed, o) {
    o = o || {};
    ctx.save();
    if (o.nod) { ctx.translate(58, 118); ctx.rotate(o.nod); ctx.translate(-58, -118); }
    // the face: a long soft oval, flat even skin, one clean straight triangle of a nose (tip doubled = sharp)
    var face = [[52, 30], [76, 32], [85, 42], [87, 54], [89, 61], [110, 78], [112, 81], [110, 83], [98, 86], [94, 89],
      [94, 97], [91, 108], [82, 120], [66, 127], [50, 124], [36, 114], [27, 98], [22, 76], [24, 48]];
    sfill(ctx, face, SKIN, seed + 2, { blobs: 3, amp: 0.35 });
    // swept-back greying hair under and behind the brim: a dark mass with flat grey streaks
    var hair = [[17, 46], [52, 45], [46, 51], [38, 55], [33, 64], [31, 76], [28, 88], [22, 92], [17, 80], [15, 62]];
    sfill(ctx, hair, HAIR, seed + 1, { mottle: false });
    ctx.save(); pathOf(ctx, lumpyPts(soft(hair), seed + 1, 0.5, true, 4), true); ctx.clip();
    var STREAK = mix(HAIR, GREY, 0.6);
    sfill(ctx, [[17, 54], [30, 49], [47, 48], [34, 55], [20, 62]], STREAK, seed + 4, { mottle: false, brush: false, per: 3 });
    sfill(ctx, [[17, 74], [26, 66], [33, 65], [27, 73], [20, 82]], STREAK, seed + 5, { mottle: false, brush: false, per: 3 });
    ctx.restore();
    // greying hair on top, only seen when he lifts his hat: swept back, dark with grey streaks
    if (o.hatLift) {
      sfill(ctx, [[20, 50], [24, 34], [40, 26], [60, 23], [78, 27], [88, 36], [88, 46], [76, 40], [60, 39], [44, 44], [32, 50]], HAIR, seed + 21, { mottle: false });
      sfill(ctx, [[34, 34], [56, 27], [76, 30], [82, 36], [62, 33], [46, 36]], mix(HAIR, GREY, 0.6), seed + 22, { mottle: false, brush: false });
    }
    // a small flat ear, the grey sideburn in front of it
    sfill(ctx, [[36, 66], [42, 65], [44, 73], [41, 80], [36, 79]], SKIN_D, seed + 6, { mottle: false, brush: false, per: 3 });
    sfill(ctx, [[45, 47], [51, 47], [51, 60], [48, 67], [45, 60]], GREY, seed + 7, { mottle: false, brush: false, per: 3 });
    // one dark dot of an eye, one thin short brow
    dot(ctx, 79, 63, 2.4, PAL.ink);
    stroke(ctx, [[72, 55], [79, 54], [86, 54.5]], BROW, 2.4, seed + 10);
    // a neat small grey moustache bar under the nose, a small red-pencil smile under it
    sfill(ctx, [[83, 90], [92, 88.5], [99, 89], [99, 93], [91, 94], [83, 94]], GREY, seed + 14, { mottle: false, brush: false, amp: 0.25, per: 3 });
    stroke(ctx, [[86, 98.5], [90, 100.5], [95, 99]], PAL.red, 1.8, seed + 15);
    attiHat(ctx, seed, o);
    ctx.restore();
  }
  // the dark felt hat: soft pinched crown, a band, a gentle brim (head-box coords; lifts and tilts with o.hatLift / o.hatRot)
  function attiHat(ctx, seed, o) {
    ctx.save();
    var lift = o.hatLift || 0;
    ctx.translate(58, 44 - lift); ctx.rotate(o.hatRot || 0); ctx.translate(-58, -44);
    var crown = [[28, 46], [29, 30], [34, 16], [46, 10], [58, 15], [72, 10], [84, 16], [88, 30], [88, 46]];
    sfill(ctx, crown, HAT, seed + 16, { blobs: 4 });
    sfill(ctx, [[29, 36], [88, 35], [88, 43], [29, 44]], HATBAND, seed + 17, { mottle: false, brush: false });
    sfill(ctx, [[10, 46], [30, 43], [58, 44], [90, 43], [106, 41], [109, 45], [98, 49], [58, 50], [24, 50], [10, 50]], HAT, seed + 18, { mottle: false });
    ctx.restore();
  }
  // portrait: the head on sweater shoulders, 120x150 box
  // ---- the young variant (?atti=young): the reference man at his real age, no hat, dark swept-back hair
  var YHAIR = mix(PAL.ink, PAL.barn, 0.3), YHAIR2 = mix(PAL.barn, PAL.ink, 0.18), YMOUS = mix(PAL.ink, PAL.paper, 0.35);
  function attiHeadYoung(ctx, seed, o) {
    o = o || {};
    ctx.save();
    if (o.nod) { ctx.translate(58, 118); ctx.rotate(o.nod); ctx.translate(-58, -118); }
    // face: the same long soft oval, flat skin, a long triangle nose with a soft rounded tip
    var face = [[50, 22], [76, 24], [85, 36], [87, 52], [89, 61], [106, 75], [111, 78.5], [113, 82], [111, 86], [105, 87.5], [97, 87], [94, 90],
      [94, 97], [91, 108], [82, 120], [66, 127], [50, 124], [36, 114], [27, 98], [22, 76], [24, 40]];
    sfill(ctx, face, SKIN, seed + 2, { blobs: 3, amp: 0.35 });
    // the swept-back hair mass: over the top, down the back, a soft quiff at the front
    // full rounded back, a soft wave lifted over the forehead that curls a little forward; ear free below
    var hair = [[24, 78], [16, 62], [15, 42], [23, 25], [37, 13], [56, 7], [74, 8], [88, 12], [95, 18], [96, 24], [91, 24], [86, 22],
      [81, 25], [74, 29], [63, 30], [53, 35], [47, 45], [47, 57], [43, 61], [40, 56], [35, 61], [29, 70]];
    var under = o.hat && !o.hatLift; // hat on: only the hair below the brim shows
    if (under) { ctx.save(); ctx.beginPath(); ctx.rect(0, 46, 130, 90); ctx.clip(); }
    sfill(ctx, hair, YHAIR, seed + 1, { mottle: false });
    ctx.save(); pathOf(ctx, lumpyPts(soft(hair), seed + 1, 0.5, true, 4), true); ctx.clip();
    // flat tonal layers: a lighter brown sweep over the wave and round the back, a deeper shade at the nape
    sfill(ctx, [[30, 22], [48, 12], [70, 10], [86, 14], [92, 20], [80, 18], [62, 18], [44, 23], [34, 32]], YHAIR2, seed + 3, { mottle: false, brush: false, per: 3 });
    sfill(ctx, [[19, 48], [24, 32], [34, 22], [30, 36], [25, 54]], YHAIR2, seed + 4, { mottle: false, brush: false, per: 3 });
    sfill(ctx, [[18, 62], [26, 56], [34, 58], [28, 70], [22, 74]], mix(YHAIR, PAL.ink, 0.5), seed + 5, { mottle: false, brush: false, per: 3 });
    ctx.restore();
    if (under) ctx.restore();
    // a small flat ear at the front edge of the hair
    sfill(ctx, [[37, 64], [43, 63], [45, 71], [42, 79], [37, 78]], SKIN_D, seed + 6, { mottle: false, brush: false, per: 3 });
    dot(ctx, 79, 62, 2.4, PAL.ink);
    stroke(ctx, [[72, 54], [79, 53], [86, 53.5]], YHAIR, 2.4, seed + 10);
    // a wide soft bar from under the nose forward to above the lip corner, ends drooping a little
    sfill(ctx, [[79, 93.5], [84, 89], [93, 88], [100, 88.5], [103, 91.5], [102, 94.5], [94, 94.5], [86, 94.8], [81, 96]], YMOUS, seed + 14, { mottle: false, brush: false, amp: 0.25, per: 3 });
    stroke(ctx, [[86, 98.5], [90, 100.5], [95, 99]], PAL.red, 1.8, seed + 15);
    if (o.hat) attiHat(ctx, seed, o);
    ctx.restore();
  }
  function attiBust(ctx, seed, young, hat) {
    var sh = [[16, 150], [20, 134], [32, 121], [50, 115], [72, 116], [90, 124], [100, 138], [102, 150]];
    sfill(ctx, sh, KNIT, seed + 40, { blobs: 2 });
    sfill(ctx, [[42, 104], [70, 104], [72, 118], [42, 120]], SKIN_D, seed + 41, { mottle: false, brush: false });
    sfill(ctx, [[50, 117], [62, 114], [75, 116], [77, 121], [62, 119], [52, 121]], RIB, seed + 42, { mottle: false, brush: false, per: 3 });
    knitButtons(ctx, 78, 122, 1.8, seed + 43);
    (young ? attiHeadYoung : attiHead)(ctx, seed, { hat: hat });
  }
  // full figure in a 100x180 box, feet on y 176. pose 0 stand, 1 walk, 2 tip; frame 0..3
  var ATTI_POSES = ['stand', 'walk', 'tip'];
  function limb(ctx, x, y, ang, len, w0, w1, color, seed) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    sfill(ctx, [[-w0 / 2, -w0 * 0.3], [w0 / 2, -w0 * 0.3], [w1 / 2, len], [-w1 / 2, len]], color, seed, { mottle: false, per: 3 });
    ctx.restore();
    return [x - Math.sin(ang) * len, y + Math.cos(ang) * len];
  }
  function seg(ctx, a, b, w0, w1, color, seed) { return limb(ctx, a[0], a[1], Math.atan2(-(b[0] - a[0]), b[1] - a[1]), Math.hypot(b[0] - a[0], b[1] - a[1]), w0, w1, color, seed); }
  function boot(ctx, p, color, seed) {
    sfill(ctx, [[p[0] - 7, p[1] - 8], [p[0] + 5, p[1] - 8], [p[0] + 9, p[1] - 3], [p[0] + 15, p[1] - 1], [p[0] + 15, p[1] + 4], [p[0] - 8, p[1] + 4]], color, seed, { mottle: false, per: 3 });
  }
  // ribbed cuff: a darker band just above the hand, along the forearm direction
  function cuff(ctx, from, to, w, color, seed) {
    var dx = to[0] - from[0], dy = to[1] - from[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
    var a = [to[0] - ux * 6, to[1] - uy * 6], c = [to[0] - ux * 1, to[1] - uy * 1], nx = -uy * w / 2, ny = ux * w / 2;
    gfill(ctx, [[a[0] + nx, a[1] + ny], [c[0] + nx, c[1] + ny], [c[0] - nx, c[1] - ny], [a[0] - nx, a[1] - ny]], color, seed, { amp: 0.2, mottle: false, brush: false });
  }
  function attiHand(ctx, p, seed, c) { gfill(ctx, ellipsePts(p[0], p[1], 4.2, 4.6, 12), c || SKIN, seed, { amp: 0.3, mottle: false, brush: false }); }
  // two-bone arm: elbow bends toward `side` (1 = forward)
  function arm(ctx, sh, hd, L1, L2, side, color, seed) {
    var dx = hd[0] - sh[0], dy = hd[1] - sh[1], d = Math.min(Math.hypot(dx, dy), L1 + L2 - 0.01);
    var a = (L1 * L1 - L2 * L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)), ux = dx / (Math.hypot(dx, dy) || 1), uy = dy / (Math.hypot(dx, dy) || 1);
    var el = [sh[0] + ux * a - uy * h * side, sh[1] + uy * a + ux * h * side];
    seg(ctx, sh, el, 12, 11, color, seed); seg(ctx, el, hd, 11, 9, color, seed + 1); cuff(ctx, el, hd, 9, RIB, seed + 2);
  }
  function drawAttiBody(ctx, seed, poseIdx, frame, young, hat) {
    frame = frame & 3; if (!young) hat = true;
    var walk = poseIdx === 1, wave = poseIdx === 2 && !hat, tip = poseIdx === 2 && hat;
    var sw = walk ? [0.36, 0.03, -0.36, -0.03][frame] : 0;
    var bob = walk ? [1.6, -0.8, 1.6, -0.8][frame] : 0;
    var hipX = 50, hipY = 122 + bob, legL = 48, hs = 0.46;
    var hop = tip ? [{ hatLift: 0 }, { hatLift: 9, hatRot: -0.1, nod: 0.03 }, { hatLift: 22, hatRot: -0.22, nod: 0.07 }, { hatLift: 28, hatRot: -0.3, nod: 0.1 }][frame] : {};
    var neck = [55, 76 + bob];
    function hp(p) { // head-box point to body coords (nod included)
      var n = hop.nod || 0, dx = p[0] - 58, dy = p[1] - 118;
      return [neck[0] + (dx * Math.cos(n) - dy * Math.sin(n)) * hs, neck[1] + (dx * Math.sin(n) + dy * Math.cos(n)) * hs];
    }
    // far leg and far arm
    var fFoot = limb(ctx, hipX - 3, hipY - 4, -sw, legL, 15, 12, TROUS_D, seed + 1);
    boot(ctx, [fFoot[0], Math.min(170, fFoot[1])], BOOT, seed + 2);
    var fSh = [44, 84 + bob];
    if (!tip) { var fh = limb(ctx, fSh[0], fSh[1], sw * 0.8 + 0.06, 38, 11, 9, KNIT_D, seed + 3); cuff(ctx, fSh, fh, 9, RIB, seed + 5); attiHand(ctx, fh, seed + 4, SKIN_D); }
    // near leg
    var nFoot = limb(ctx, hipX + 3, hipY - 4, sw, legL, 16, 13, TROUS, seed + 5);
    boot(ctx, [nFoot[0], Math.min(170, nFoot[1])], mix(BOOT, PAL.barn, 0.2), seed + 6);
    // sweater: rounded old shoulders, a small stoop, a gentle belly; ribbed hem
    var b = bob, body = [[30, 92 + b], [36, 80 + b], [48, 74 + b], [60, 76 + b], [66, 88 + b], [70, 104 + b], [70, 120 + b], [64, 128 + b], [36, 128 + b], [31, 112 + b]];
    sfill(ctx, body, KNIT, seed + 7, { amp: 0.8, blobs: 2 });
    plane(ctx, soft(body), [[20, 120 + b], [80, 119 + b], [80, 140], [20, 140]], RIB, seed + 8);
    // neck and the crewneck rib
    sfill(ctx, [[48, 66 + b], [60, 66 + b], [62, 78 + b], [48, 78 + b]], SKIN_D, seed + 9, { mottle: false, brush: false });
    sfill(ctx, [[47, 75 + b], [56, 73 + b], [63, 76 + b], [62, 80 + b], [55, 78 + b], [48, 79 + b]], RIB, seed + 10, { mottle: false, brush: false, per: 3 });
    knitButtons(ctx, 64, 80 + b, 1.15, seed + 30);
    // tip: the far arm goes up behind the head, the hand on the front of the brim
    if (tip) { var tH = hp(hatXf(hop, [96, 58])); arm(ctx, fSh, tH, 24, 22, 1, KNIT_D, seed + 3); }
    // young: a small friendly wave instead of the hat-tip (frame 0 hand rising, 1..3 waving)
    var wv = wave ? [[74, 84, 0.1], [71, 33, -0.3], [74, 32, 0.3], [71, 33, -0.3]][frame] : null; // hand up by the head, palm out, not forward
    if (wave) arm(ctx, fSh, [wv[0] - Math.sin(wv[2]) * 6, wv[1] + 7], frame ? 27 : 24, frame ? 26 : 22, 1, KNIT_D, seed + 3);
    // head
    ctx.save(); ctx.translate(neck[0], neck[1]); ctx.scale(hs, hs); ctx.translate(-58, -118);
    hop.hat = hat;
    (young ? attiHeadYoung : attiHead)(ctx, seed + 20, hop); ctx.restore();
    if (wave) { // open palm, four short fingers, a thumb
      ctx.save(); ctx.translate(wv[0], wv[1]); ctx.rotate(wv[2]);
      gfill(ctx, [[-4.2, 5], [4.2, 5], [4, 9], [-4, 9]], RIB, seed + 24, { amp: 0.2, mottle: false, brush: false });
      sfill(ctx, [[-3.8, -1.5], [3.8, -1.5], [3.6, 3], [2.4, 5.4], [-2.6, 5.4], [-3.8, 3]], SKIN, seed + 25, { mottle: false, brush: false, amp: 0.12, per: 3 });
      for (var fi = 0; fi < 4; fi++) { var fx = -2.8 + fi * 1.9, fl = [3.8, 4.8, 4.6, 3.6][fi]; sfill(ctx, [[fx - 0.85, -1], [fx + 0.85, -1], [fx + 0.8, -1 - fl], [fx - 0.8, -1 - fl]], SKIN, seed + 30 + fi, { mottle: false, brush: false, amp: 0.05, per: 2 }); }
      sfill(ctx, [[3, 2.5], [6.4, -1], [7, 0.4], [4, 4]], SKIN, seed + 35, { mottle: false, brush: false, amp: 0.05, per: 2 });
      ctx.restore();
    }
    if (tip) { // a small hand holding the brim: sleeve cuff, palm under the brim, fingers curled over it
      var gp = hp(hatXf(hop, [96, 46])), ga = (hop.hatRot || 0) + (hop.nod || 0);
      ctx.save(); ctx.translate(gp[0], gp[1]); ctx.rotate(ga);
      gfill(ctx, [[-4.5, 4], [3.5, 4], [3.5, 8], [-4.5, 8]], RIB, seed + 24, { amp: 0.2, mottle: false, brush: false });
      sfill(ctx, [[-3.6, -1], [2.6, -1.4], [3.2, 2], [2.6, 4.6], [-3.6, 4.6]], SKIN, seed + 25, { mottle: false, brush: false, amp: 0.15, per: 3 });
      sfill(ctx, [[-3.2, -3.4], [3, -3.8], [3.6, -1.6], [-3, -0.8]], SKIN, seed + 26, { mottle: false, brush: false, amp: 0.15, per: 3 });
      sfill(ctx, [[3, -1.6], [5.4, -0.2], [4.2, 1.6], [2.6, 1]], SKIN_D, seed + 27, { mottle: false, brush: false, amp: 0.1, per: 2 });
      ctx.restore();
    }
    // near arm, a touch lighter than the jacket so it reads against it
    var nh = limb(ctx, 50, 84 + bob, -sw * 0.8 - 0.1, 37, 11, 9, ARM, seed + 11);
    cuff(ctx, [50, 84 + bob], nh, 9, RIB, seed + 12);
    attiHand(ctx, nh, seed + 13);
  }
  var ATTI = { box: [100, 180], feet: [50, 176], hit: { x: -34, y: -160, w: 68, h: 160 } };
  // ---- v6: red-pencil marks (stars on the tally, the tutorial ring)
  function pencilPath(g, pts, color, w, seed, upto, amp) {
    var lp = lumpyPts(pts, seed, amp == null ? 0.55 : amp, false, 6);
    if (upto != null && upto < 1) {
      if (upto <= 0) return;
      var L = 0, seg = [0], i; for (i = 1; i < lp.length; i++) { L += Math.hypot(lp[i][0] - lp[i - 1][0], lp[i][1] - lp[i - 1][1]); seg.push(L); }
      var lim = L * upto, out = [];
      for (i = 0; i < lp.length; i++) { if (seg[i] <= lim) out.push(lp[i]); else { var a = lp[i - 1], b = lp[i], f = (lim - seg[i - 1]) / ((seg[i] - seg[i - 1]) || 1); out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); break; } }
      lp = out;
    }
    if (lp.length < 2) return;
    g.save(); g.strokeStyle = color; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.globalAlpha *= 0.92;
    pathOf(g, lp, false); g.stroke(); g.restore();
  }
  function starPts(cx, cy, R, rot, wob, seed) {
    var p = [];
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + rot + i * Math.PI / 5, r = (i % 2 ? R * 0.44 : R) * (1 + (hsh(seed, i, 61) - 0.5) * wob);
      p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return p;
  }
  // size = the star's width; seed: keep fixed per star
  function drawStar(g, x, y, size, earned, seed) {
    var R = size / 2, sd = seed == null ? 7300 + Math.round(size) : seed | 0, rot = (hsh(sd, 1, 62) - 0.5) * 0.18;
    if (earned) gfill(g, starPts(x + R * 0.04, y + R * 0.05, R * 0.94, rot, 0.08, sd), PAL.ochre, sd + 1, { amp: R * 0.03, mottle: false });
    var p = starPts(x, y, R, rot, 0.1, sd);
    // the pencil overshoots where it closes
    var q = p.concat([p[0], [p[0][0] + (p[1][0] - p[0][0]) * 0.22, p[0][1] + (p[1][1] - p[0][1]) * 0.22]]);
    pencilPath(g, q, PAL.red, Math.max(1.6, size * 0.04), sd + 2, 1, Math.max(0.3, size * 0.008));
  }
  // red-pencil ring around a target rect, written on over t 0..1, starting top-left, ending past its start
  function drawHighlight(g, x, y, w, h, t, seed) {
    t = Math.max(0, Math.min(1, t == null ? 1 : t));
    if (t <= 0) return;
    var sd = seed == null ? 7400 : seed | 0, cx = x + w / 2, cy = y + h / 2;
    var rx = w / 2 + 14 + Math.min(w, h) * 0.08, ry = h / 2 + 12 + Math.min(w, h) * 0.06, n = 40, p = [];
    var a0 = -Math.PI * 0.8, turns = 1.12;
    for (var i = 0; i <= n; i++) {
      var f = i / n, a = a0 + f * turns * Math.PI * 2, k = 1 + 0.05 * f + (hsh(sd, (i / 6) | 0, 63) - 0.5) * 0.03;
      p.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
    }
    pencilPath(g, p, PAL.red, 2.6, sd + 1, t, 0.9);
  }

  // ---- v6.1: Kessi picture tags, the stirring paddle, steam, hay bales
  var GOODS_IDX = { mutschli: 0, laib: 1, berg: 2 }, TAGC = mix(PAL.paper, PAL.barn, 0.07);
  // v8: the bare tag (string loop, card, hole) is shared with the oven's bake tag (js/garden-art.js)
  function drawTagBase(ctx, seed) {
    // short string loop over the hole
    stroke(ctx, [[44, 14], [47, 2], [53, 2], [56, 14]], mix(PAL.barn, PAL.paper, 0.35), 1.3, seed + 1);
    var tag = [[28, 10], [72, 10], [92, 28], [92, 96], [8, 96], [8, 28]];
    ctx.save(); ctx.globalAlpha = 0.45; ctx.fillStyle = PAL.shade; lumpy(ctx, tag.map(function (p) { return [p[0] + 3, p[1] + 3]; }), seed + 2, 0.8); ctx.fill(); ctx.restore();
    gfill(ctx, tag, TAGC, seed + 3, { amp: 0.8, blobs: 3 });
    dot(ctx, 50, 18, 4.6, mix(PAL.paper, PAL.barn, 0.3)); dot(ctx, 50, 18, 2.4, mix(PAL.paper, PAL.stone, 0.15));
  }
  function drawKessiTagBody(ctx, seed, gi, cans, st) {
    drawTagBase(ctx, seed);
    // the good itself, standing on an invisible line at y 68
    ctx.save();
    if (st === 2) ctx.globalAlpha = 0.45;
    if (gi === 0) { ctx.translate(22, 26); drawMutschli(ctx, seed + 10, null, 56, 40); }
    else { ctx.translate(18, 36); drawLaib(ctx, seed + 10, null, 64, 33, gi === 2 ? 4 : 1); }
    ctx.restore();
    // its cost: n tiny cans
    var n = Math.max(0, Math.min(6, cans | 0)), w = 13, gap = 3, x0 = 50 - (n * w + (n - 1) * gap) / 2;
    for (var i = 0; i < n; i++) { ctx.save(); ctx.translate(x0 + i * (w + gap), 73); drawKanne(ctx, seed + 20 + i, null, w, 19); ctx.restore(); }
  }
  var KESSITAG = { box: [100, 100], hole: [50, 4], hit: { x: -50, y: 4, w: 100, h: 96 } };
  function drawPaddle(g, x, y, scale, t) {
    var sc = scale || 1, a = ((t || 0) % 1) * Math.PI * 2, px = Math.sin(a) * 22, dz = Math.cos(a);
    var wood = mix(PAL.barn, PAL.paper, 0.32 + 0.06 * dz), gx = px * 0.35 + 16, gy = -92;
    g.save(); g.translate(x, y); g.scale(sc, sc);
    // the shaft out of the milk, a rounded grip on top
    var ux = gx - px, uy = gy - 2, l = Math.hypot(ux, uy), nx = -uy / l * 2.6, ny = ux / l * 2.6;
    g.fillStyle = wood; pathOf(g, [[px - nx, 2 - ny], [px + nx, 2 + ny], [gx + nx * 0.8, gy + ny * 0.8], [gx - nx * 0.8, gy - ny * 0.8]], true); g.fill();
    g.fillStyle = mix(wood, PAL.ink, 0.15); lumpy(g, ellipsePts(gx + ux / l * 4, gy + uy / l * 4, 4.6, 6, 12), 6301, 0.3); g.fill();
    // a small ring of milk where it enters
    g.fillStyle = PAL.paper; lumpy(g, ellipsePts(px, 3, 9, 2.6, 14), 6302, 0.3); g.fill();
    g.restore();
  }
  var STEAM = mix(PAL.paper, '#FFFFFF', 0.55);
  function drawSteam(g, x, y, scale, t) {
    var sc = scale || 1; t = (t || 0) % 1;
    g.save(); g.translate(x, y); g.scale(sc, sc); g.fillStyle = STEAM;
    for (var i = 0; i < 3; i++) {
      var p = (t + i / 3) % 1, r = 7 + p * 13, px = (i - 1) * 14 + Math.sin(p * 3.2 + i * 2) * 8, py = -8 - p * 92;
      var al = Math.sin(Math.min(1, p * 1.25) * Math.PI); if (al <= 0.02) continue;
      g.globalAlpha = 0.85 * al;
      g.beginPath();
      [[0, 0, 1], [-0.7, 0.25, 0.7], [0.65, 0.3, 0.65]].forEach(function (b, k) {
        var pts = lumpyPts(ellipsePts(px + b[0] * r, py + b[1] * r, r * b[2], r * b[2] * 0.82, 14), 6400 + i * 3 + k, r * 0.06, true, 6);
        for (var j = 0; j < pts.length; j++) j ? g.lineTo(pts[j][0], pts[j][1]) : g.moveTo(pts[j][0], pts[j][1]);
        g.closePath();
      });
      g.fill('nonzero');
    }
    g.restore();
  }
  var STRAW = mix(PAL.sage, PAL.ochre, 0.55);
  function drawBaleBody(ctx, seed) {
    var top = mix(STRAW, PAL.paper, 0.22), side = mix(STRAW, PAL.barn, 0.28), tw = mix(PAL.barn, PAL.paper, 0.15);
    var front = [[2, 9], [36, 9], [36, 28], [2, 28]];
    gfill(ctx, front, STRAW, seed + 1, { amp: 0.7, blobs: 3 });
    gfill(ctx, [[36, 9], [42, 4], [42, 23], [36, 28]], side, seed + 2, { amp: 0.4, mottle: false });
    gfill(ctx, [[2, 9], [8, 4], [42, 4], [36, 9]], top, seed + 3, { amp: 0.4, mottle: false });
    [12, 26].forEach(function (bx, i) { stroke(ctx, [[bx + 3, 4], [bx, 9], [bx, 28]], tw, 1.4, seed + 4 + i); });
    ctx.save(); ctx.globalAlpha = 0.3; for (var k = 0; k < 4; k++) stroke(ctx, [[4 + hsh(seed, k, 5) * 28, 14 + k * 3.5], [8 + hsh(seed, k, 6) * 26, 14 + k * 3.5]], side, 0.9, seed + 10 + k); ctx.restore();
  }
  var BALES = { box: [176, 130], rows: [4, 4, 4, 2], w: 44, h: 26, // v7.1: up to 14 bales
    slot: function (i, sc) {
      sc = sc || 1; var r = 0, k = i; while (r < BALES.rows.length - 1 && k >= BALES.rows[r]) { k -= BALES.rows[r]; r++; }
      var n = BALES.rows[r], dx = (k - (n - 1) / 2) * BALES.w + (hsh(i, 7, 6500) - 0.5) * 2 + (r === 1 ? 2 : 0);
      return [dx * sc, -r * BALES.h * sc];
    } };

  var MANIFEST = {};
  function add(id, box, anchor, draw) { MANIFEST[id] = { id: id, box: box, anchor: anchor, src: null, img: null, draw: draw }; }
  add('cow', [160, 110], [0.5, 0.95], function (c, s, p) { drawCow(c, s, p, 160, 110, false); });
  add('cow-grey', [140, 100], [0.5, 0.95], function (c, s, p) { drawCow(c, s, p, 140, 100, true); });
  add('eier', [80, 44], [0.5, 1], function (c, s, p) { drawEier(c, s, p, 80, 44); });
  add('mutschli', [70, 50], [0.5, 1], function (c, s, p) { drawMutschli(c, s, p, 70, 50); });
  add('salsiz', [90, 44], [0.5, 1], function (c, s, p) { drawSalsiz(c, s, p, 90, 44); });
  add('birnbrot', [96, 44], [0.5, 1], function (c, s, p) { drawBirnbrot(c, s, p, 96, 44); });
  add('kaese', [80, 56], [0.5, 1], function (c, s, p) { drawKaese(c, s, p, 80, 56); });
  add('honig', [60, 72], [0.5, 1], function (c, s, p) { drawHonig(c, s, p, 60, 72); });
  add('konfi', [56, 64], [0.5, 1], function (c, s, p) { drawKonfi(c, s, p, 56, 64); });
  add('kaesseli', [120, 110], [0.5, 1], function (c, s, p) { drawKaesseli(c, s, p, 120, 110); });
  add('drawing', [110, 80], [0.5, 0], function (c, s, p, v) { drawDrawing(c, s, p, 110, 80, v); });
  // Anchor [.5,.15] per bible: the rotor mast. The game hangs the net from the hook at (.69,.9) of the box.
  add('heli', [360, 150], [0.5, 0.15], function (c, s, p) { drawHeli(c, s, p, 360, 150); });
  var HELI_HOOK = [248 / 360, 134 / 150];
  add('kanne', [40, 58], [0.5, 1], function (c, s, p) { drawKanne(c, s, p, 40, 58); });
  add('kessi', [120, 96], [0.5, 1], function (c, s, p) { drawKessi(c, s, p, 120, 96); });
  // variant 1..3 = jung, halbhart, alt rind
  add('laib', [64, 34], [0.5, 1], function (c, s, p, v) { drawLaib(c, s, p, 64, 34, v); });
  add('tafel', [440, 430], [0, 0], function (c, s, p) { drawTafel(c, s, p, 440, 430); });
  // v5
  add('berg', [64, 34], [0.5, 1], function (c, s, p) { drawLaib(c, s, p, 64, 34, 4); });
  add('offen', [160, 130], [0.5, 4 / 130], function (c, s, p, v) { drawOffenFace(c, s, p, v); });
  add('wagen', [480, 140], [0, 1], function (c, s) { drawWagonBody(c, s); });
  add('kuehl', [100, 130], [0.5, 1], function (c, s) { drawKuehlBox(c, s); });
  add('wegweiser2', [170, 200], [0.5, 1], function (c, s) { drawWegweiser2Body(c, s); });
  // v6: variant = 1 + pose * 4 + frame (pose 0 stand, 1 walk, 2 tip)
  // variant = 1 + young * 12 + pose * 4 + frame
  // v6.1: tag variant = 1 + good + cans*4 + state*32 (state 0 ok, 1 poor, 2 locked)
  add('kessitag', [100, 100], [0.5, 0.04], function (c, s, p, v) {
    var k = (v || 1) - 1, st = (k / 32) | 0; drawKessiTagBody(c, s, k % 4, ((k / 4) | 0) % 8, st);
    fadeBox(c, 100, 100, st === 2 ? 0.5 : st === 1 ? 0.38 : 0);
    if (st === 2) { // locked: a small red-pencil padlock over the corner of the sprite
      var lx = 70, ly = 44;
      stroke(c, [[lx - 5, ly - 2], [lx - 5, ly - 8], [lx - 3, ly - 12], [lx + 3, ly - 12], [lx + 5, ly - 8], [lx + 5, ly - 2]], PAL.red, 1.8, s + 50);
      stroke(c, [[lx - 9, ly - 2], [lx + 9, ly - 2.5], [lx + 9, ly + 10], [lx - 9, ly + 10.5], [lx - 9, ly - 2]], PAL.red, 1.8, s + 51);
      dot(c, lx, ly + 3.5, 1.6, PAL.red);
    }
  });
  add('bale', [44, 28], [0.5, 1], function (c, s) { drawBaleBody(c, s); });
  // figure variant = 1 + frame + pose*4 + young*12 + hat*24 + fadeStep*48 (fade = step / 20)
  add('atti', [100, 180], [0.5, 176 / 180], function (c, s, p, v) {
    var k = (v || 1) - 1, f = ((k / 48) | 0) / 20;
    warmSkin(f, function () { drawAttiBody(c, s, ((k / 4) | 0) % 3, k % 4, ((k / 12) | 0) % 2 === 1, ((k / 24) | 0) % 2 === 1); });
  });
  // head variant = 1 + young + hat*2 + fadeStep*4
  add('atti-head', [120, 150], [0.5, 0.5], function (c, s, p, v) { var k = (v || 1) - 1, f = ((k / 4) | 0) / 20; warmSkin(f, function () { attiBust(c, s, k % 2 === 1, ((k / 2) | 0) % 2 === 1); }); });

  // ------------------------------------------------------------ cache + drawSprite
  var RES = 2, cache = {}, cacheN = 0;
  function setRes(r) { r = Math.max(1, Math.min(4, Math.round(r * 4) / 4)); if (r !== RES) { RES = r; cache = {}; cacheN = 0; } }
  function poseKey(p) {
    if (!p) return '';
    return [p.head ? Math.round(p.head * 4) : 0, p.tail ? Math.round(p.tail * 3) : 0, p.ear ? Math.round(p.ear * 2) : 0,
      p.step ? Math.round((p.step % 1) * 8) : 0, p.tag ? 1 : 0, p.flower ? 1 : 0, p.lid ? Math.round(p.lid * 6) : 0,
      p.rotor != null ? Math.round(((p.rotor % 6.283) + 6.283) % 6.283 * 3) : ''].join(',');
  }
  function quantPose(p) {
    if (!p) return p;
    var q = {}; for (var k in p) q[k] = p[k];
    if (q.head) q.head = Math.round(q.head * 4) / 4; if (q.tail) q.tail = Math.round(q.tail * 3) / 3; if (q.ear) q.ear = Math.round(q.ear * 2) / 2;
    if (q.step) q.step = Math.round((q.step % 1) * 8) / 8; if (q.lid) q.lid = Math.round(q.lid * 6) / 6;
    if (q.rotor != null) q.rotor = Math.round(((q.rotor % 6.283) + 6.283) % 6.283 * 3) / 3;
    return q;
  }
  function cached(id, seed, pose, variant, scale) {
    var M = MANIFEST[id], sc = Math.max(0.25, Math.round(scale * 8) / 8);
    var key = id + '|' + seed + '|' + (variant || 0) + '|' + poseKey(pose) + '|' + sc;
    var c = cache[key]; if (c) return c;
    if (typeof document === 'undefined') return null;
    if (cacheN > 900) { cache = {}; cacheN = 0; }
    var pad = 6, w = M.box[0], h = M.box[1], k = RES * sc;
    var cv = document.createElement('canvas');
    cv.width = Math.ceil((w + pad * 2) * k); cv.height = Math.ceil((h + pad * 2) * k);
    var g = cv.getContext('2d'); g.scale(k, k); g.translate(pad, pad);
    M.draw(g, seed | 0, quantPose(pose), variant);
    c = { cv: cv, pad: pad, k: k }; cache[key] = c; cacheN++;
    return c;
  }
  function imgFor(M, pose, variant) {
    if (variant && M.vimg && M.vimg[variant]) return M.vimg[variant];
    if (pose && pose.head > 0.5 && M.grazeImg) return M.grazeImg;
    return M.img;
  }
  function drawSprite(ctx, id, x, y, o) {
    var M = MANIFEST[id]; if (!M) return false;
    o = o || {};
    var sc = o.scale || 1, w = M.box[0], h = M.box[1], ax = M.anchor[0] * w, ay = M.anchor[1] * h;
    if (o.shadow) shadow(ctx, x, y - 1, w * 0.36 * sc * (o.shadowW || 1), Math.max(3, h * 0.07 * sc), (o.seed | 0) + 99);
    ctx.save();
    ctx.translate(x, y);
    if (o.rot) ctx.rotate(o.rot);
    if (o.squash) { var sq = o.squash; ctx.scale(1 + sq * 0.5, 1 - sq); }
    if (o.flip) ctx.scale(-1, 1);
    ctx.scale(sc, sc);
    if (o.alpha != null) ctx.globalAlpha *= o.alpha;
    var img = imgFor(M, o.pose, o.variant);
    if (img) ctx.drawImage(img, -ax, -ay, w, h);
    else {
      var c = cached(id, o.seed | 0, o.pose, o.variant, sc * (o.res || 1));
      if (c) ctx.drawImage(c.cv, -ax - c.pad, -ay - c.pad, c.cv.width / c.k, c.cv.height / c.k);
      else { ctx.translate(-ax, -ay); M.draw(ctx, o.seed | 0, o.pose, o.variant); }
    }
    ctx.restore();
    return true;
  }

  // ---- v5 wrappers: pure draw calls, (x, y) = the sprite's anchor, cached unless the fonts are still loading
  function spr(g, id, x, y, sc, variant, seed) {
    if (fontsReady()) return drawSprite(g, id, x, y, { seed: seed, scale: sc, variant: variant });
    var M = MANIFEST[id]; g.save(); g.translate(x, y); g.scale(sc, sc); g.translate(-M.anchor[0] * M.box[0], -M.anchor[1] * M.box[1]); M.draw(g, seed, null, variant); g.restore(); return true;
  }
  var OFFEN = { box: [160, 130], nail: [80, 4], hit: { x: -72, y: 30, w: 144, h: 94 } };
  function drawOffen(g, x, y, scale, t, swing, en) {
    var sc = scale || 1; t = Math.max(0, Math.min(1, t || 0));
    var cx = Math.cos(t * Math.PI), sx = Math.max(0.05, Math.abs(cx)), face = (cx >= 0 ? 1 : 2) + (en ? 2 : 0);
    g.save(); g.translate(x, y); if (swing) g.rotate(swing); g.scale(sc, sc);
    stroke(g, [[-54 * sx, 41], [0, 0], [54 * sx, 40]], mix(PAL.ink, PAL.barn, 0.3), 1.4, 5101);
    g.save(); g.scale(sx, 1);
    if (sx < 0.2) gfill(g, rectPts(-70, 34, 140, 88), mix(BOARD, PAL.barn, 0.3), 5102, { amp: 0.4, mottle: false, brush: false });
    else spr(g, 'offen', 0, 0, 1, face, 5100 + face);
    g.restore();
    dot(g, 0, 0, 3, mix(PAL.stone, PAL.paper, 0.2));
    g.restore();
  }
  function drawWagon(g, x, y, scale) { return spr(g, 'wagen', x, y, scale || 1, 0, 5200); }
  function drawKuehl(g, x, y, scale) { return spr(g, 'kuehl', x, y, scale || 1, 0, 5300); }
  function drawWegweiser2(g, x, y, scale) { return spr(g, 'wegweiser2', x, y, scale || 1, 0, 5400); }
  // the v1 bottom shelf: a plank with two small brackets under it; (x, y) = plank top-left
  function drawBrett(g, x, y, w) {
    var plank = mix(PAL.barn, PAL.ink, 0.12), br = mix(PAL.barn, PAL.ink, 0.3);
    gfill(g, rectPts(x, y, w, 12), plank, 241, { amp: 0.8, mottle: false });
    [x + 22, x + w - 34].forEach(function (bx, i) { gfill(g, [[bx, y + 11], [bx + 12, y + 11], [bx + 12, y + 34]], br, 242 + i, { amp: 0.3, mottle: false }); });
  }

  // Kilian (code name atti). o: {pose:'stand'|'walk'|'tip', frame:0..3, facing:1|-1, variant:'young'|'old', hat, fade}; (x, y) = his feet
  // v6.1 fade (the human's call): clothes, hair and hat keep their full hut browns and barn greys; only the skin is
  // softened, by half the fade (~9% at the default 0.18), with a touch more warmth
  function warmSkin(f, draw) {
    var s0 = SKIN, s1 = SKIN_D;
    if (f > 0) { SKIN = mix(mix(s0, PAL.ochre, 0.07), PAL.paper, f * 0.5); SKIN_D = mix(mix(s1, PAL.ochre, 0.07), PAL.paper, f * 0.5); }
    try { draw(); } finally { SKIN = s0; SKIN_D = s1; }
  }
  function fadeStep(f) { return Math.max(0, Math.min(8, Math.round((f == null ? 0.18 : f) * 20))); }
  function fadeBox(c, w, h, f) { // mix the whole sprite toward the paper, keeping its alpha
    if (!(f > 0)) return;
    c.save(); c.globalCompositeOperation = 'source-atop'; c.globalAlpha = f; c.fillStyle = PAL.paper; c.fillRect(-8, -8, w + 16, h + 16); c.restore();
  }
  function drawAtti(g, x, y, scale, o) {
    o = o || {}; var sc = scale || 1, pi = Math.max(0, ATTI_POSES.indexOf(o.pose || 'stand'));
    var fr = pi === 0 ? 0 : ((o.frame == null ? (pi === 2 ? 2 : 0) : o.frame) | 0) & 3;
    shadow(g, x + 2 * sc * (o.facing < 0 ? -1 : 1), y - 1, 30 * sc, Math.max(2, 4.5 * sc), 6199);
    var yg = (o.variant || API.ATTI_VARIANT) === 'young' ? 1 : 0, hat = o.hat == null ? !yg : !!o.hat;
    return drawSprite(g, 'atti', x, y, { seed: 6100, scale: sc, variant: 1 + fr + pi * 4 + yg * 12 + (hat ? 24 : 0) + fadeStep(o.fade) * 48, flip: o.facing < 0 });
  }
  function drawKessiTag(g, x, y, scale, o) {
    o = o || {}; var gi = GOODS_IDX[o.good] || 0, st = o.state === 'locked' ? 2 : o.state === 'poor' ? 1 : 0;
    var v = 1 + gi + Math.max(0, Math.min(7, o.cans | 0)) * 4 + st * 32;
    return drawSprite(g, 'kessitag', x, y, { seed: 6600 + gi * 10, scale: scale || 1, variant: v });
  }
  function drawBale(g, x, y, scale, seed) { return drawSprite(g, 'bale', x, y, { seed: seed == null ? 6700 : seed, scale: scale || 1 }); }
  function drawBaleStack(g, x, y, scale, n) {
    var sc = scale || 1; n = Math.max(0, Math.min(BALES.rows.reduce(function (a, b) { return a + b; }, 0), n | 0)); if (!n) return;
    var base = Math.min(4, n); shadow(g, x, y - 1, (base * 22 + 8) * sc, 5 * sc, 6799);
    for (var i = 0; i < n; i++) { var p = BALES.slot(i, sc); drawBale(g, x + p[0], y + p[1], sc, 6700 + (i % 5)); }
  }
  // drawAttiHead(g, x, y, scale, {facing, variant, hat, fade}); the v6 form (g, x, y, scale, facing, variant) still works
  function drawAttiHead(g, x, y, scale, facing, variant) {
    var o = typeof facing === 'object' && facing ? facing : { facing: facing, variant: variant };
    var yg = (o.variant || API.ATTI_VARIANT) === 'young' ? 1 : 0, hat = o.hat == null ? !yg : !!o.hat;
    return drawSprite(g, 'atti-head', x, y, { seed: 6100, scale: scale || 1, flip: o.facing < 0, variant: 1 + yg + (hat ? 2 : 0) + fadeStep(o.fade) * 4 });
  }

  // PNG override: srcMap {cow:'art/cow.png', 'cow-graze':'art/cow-graze.png', 'drawing-2':'art/drawing-2.png'}
  function load(srcMap, done) {
    var keys = Object.keys(srcMap || {}), left = keys.length;
    if (!left && done) done();
    keys.forEach(function (k) {
      var base = k.replace(/-graze$/, '').replace(/-(\d)$/, ''), M = MANIFEST[base];
      var fin = function () { if (--left === 0 && done) done(); };
      if (!M || typeof Image === 'undefined') { fin(); return; }
      var im = new Image();
      im.onload = function () {
        if (/-graze$/.test(k)) M.grazeImg = im;
        else if (/-(\d)$/.test(k) && base === 'drawing') { M.vimg = M.vimg || {}; M.vimg[+k.slice(-1)] = im; }
        else { M.img = im; M.src = srcMap[k]; }
        fin();
      };
      im.onerror = function () { fin(); }; // keep the procedural sprite
      im.src = srcMap[k];
    });
  }

  // Paper tooth tile: value noise, two octaves plus grain, for a 6% multiply.
  function grainTile() {
    if (typeof document === 'undefined') return null;
    var cv = document.createElement('canvas'); cv.width = cv.height = 256;
    var g = cv.getContext('2d'), im = g.createImageData(256, 256);
    function vn(x, y, c) {
      var m = 256 / c, xi = Math.floor(x / c), yi = Math.floor(y / c), fx = x / c - xi, fy = y / c - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      function h(a, b) { return hsh(((a % m) + m) % m, ((b % m) + m) % m, c); }
      var a = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * u, b = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * u;
      return a + (b - a) * v - 0.5;
    }
    for (var y = 0; y < 256; y++) for (var x = 0; x < 256; x++) {
      var n = vn(x, y, 4) * 0.9 + vn(x, y, 32) * 0.9 + (hsh(x, y, 5) - 0.5) * 1.1;
      var val = Math.max(0, Math.min(255, 200 + n * 80)), i = (y * 256 + x) * 4;
      im.data[i] = val; im.data[i + 1] = val * 0.985; im.data[i + 2] = val * 0.95; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return cv;
  }

  // ------------------------------------------------------------ v7.1 Frank, a black fluffy cat (decorative), and a mouse
  // drawFrank(g, x, y, scale, o): anchor = between his feet on the ground; at scale 1 he sits about 72 px tall (a wagon wheel), walks about 84 px long.
  //   o.pose 'walk' | 'sit' | 'lick' | 'crouch' | 'pounce' | 'look'; o.frame (walk 0..3, crouch wiggle); o.facing 1 right / -1 left;
  //   o.tail 0..1 (sit: the curl lifts; walk: tail up when 1); o.blink 0..1 (eyes close); o.seed.
  // No outlines: one ink-dark fur colour (never #000), a lighter flat fur shape for depth, amber eyes with a slit.
  var FRANK = { box: [110, 90], hit: { x: -40, y: -76, w: 80, h: 78 } };
  var FUR = mix(PAL.ink, PAL.barn, 0.16), FURD = mix(PAL.ink, PAL.barn, 0.02), FURL = mix(PAL.ink, PAL.stone, 0.26), EYE = mix(PAL.ochre, PAL.paper, 0.12);
  // a fluffy ellipse: scalloped edge (alternating radius), no outline
  function fluffPts(cx, cy, rx, ry, n, fl, rot) {
    var p = [], c = Math.cos(rot || 0), s = Math.sin(rot || 0), m = n * 4; n = Math.max(6, Math.round(n / 2));
    for (var i = 0; i < m; i++) { var a = i / m * Math.PI * 2, fr = (i / m * n) % 1, k = 1 + fl * Math.sin(Math.PI * fr), x = Math.cos(a) * rx * k, y = Math.sin(a) * ry * k; p.push([cx + x * c - y * s, cy + x * s + y * c]); }
    return p;
  }
  function fluff(g, cx, cy, rx, ry, color, seed, n, fl, rot) { return gfill(g, fluffPts(cx, cy, rx, ry, n || 20, fl == null ? 0.09 : fl, rot), color, seed, { amp: 0.5, mottle: false, brush: false, step: 4 }); }
  // the big tail: overlapping fluffy puffs along a quadratic curve
  function fTail(g, p0, p1, p2, r0, r1, seed, col) {
    for (var i = 0; i <= 10; i++) { var t = i / 10, u = 1 - t, x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], y = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1], r = r0 + (r1 - r0) * t + Math.sin(t * Math.PI) * 1.5; fluff(g, x, y, r, r, col || FUR, seed + i, 10, 0.1); }
  }
  function fEar(g, x, y, s, rot, seed) {
    g.save(); g.translate(x, y); g.rotate(rot || 0);
    gfill(g, [[-6 * s, 0], [1 * s, -13 * s], [6 * s, 1]], FUR, seed, { amp: 0.3, mottle: false, brush: false });
    gfill(g, [[-2.5 * s, -1], [0.8 * s, -8 * s], [3 * s, -1]], mix(PAL.blush, PAL.ink, 0.55), seed + 1, { amp: 0.2, mottle: false, brush: false });
    g.restore();
  }
  function fEye(g, x, y, blink, seed) {
    if (blink > 0.6) { stroke(g, [[x - 3.4, y], [x, y + 1.4], [x + 3.4, y]], FURL, 1.3, seed); return; }
    var ry = 2.9 * (1 - blink);
    g.fillStyle = EYE; lumpy(g, ellipsePts(x, y, 3.4, ry, 10), seed, 0.15, 2); g.fill();
    g.fillStyle = PAL.ink; lumpy(g, ellipsePts(x + 0.4, y, 0.9, Math.max(0.5, ry * 0.85), 8), seed + 1, 0.1, 2); g.fill();
  }
  // side head, facing right, centre (hx, hy)
  function fHead(g, hx, hy, blink, seed, tilt, earsBack, earsFwd) {
    g.save(); g.translate(hx, hy); g.rotate(tilt || 0);
    fEar(g, -5, -8, 1, earsBack ? -0.9 : earsFwd ? 0.05 : -0.25, seed + 1); fEar(g, 5, -9, 1, earsBack ? -0.5 : earsFwd ? 0.42 : 0.2, seed + 3);
    var hp = fluff(g, 0, 0, 13, 12, FUR, seed + 5, 18, 0.1);
    gfill(g, ellipsePts(6, 5, 7, 5, 10), FURL, seed + 6, { amp: 0.4, mottle: false, brush: false }); // cheek ruff
    fEye(g, 6, -1.5, blink, seed + 7);
    dot(g, 13, 2, 1.5, mix(PAL.blush, PAL.ink, 0.35)); // nose
    g.restore(); return hp;
  }
  // front head (looking at you)
  function fFace(g, hx, hy, blink, seed) {
    fEar(g, hx - 8, hy - 7, 1, -0.35, seed + 1); fEar(g, hx + 8, hy - 7, 1, 0.35, seed + 3);
    fluff(g, hx, hy, 14, 12.5, FUR, seed + 5, 18, 0.1);
    gfill(g, ellipsePts(hx, hy + 6, 8, 5, 10), FURL, seed + 6, { amp: 0.4, mottle: false, brush: false });
    fEye(g, hx - 5.5, hy - 1, blink, seed + 7); fEye(g, hx + 5.5, hy - 1, blink, seed + 8);
    dot(g, hx, hy + 4, 1.6, mix(PAL.blush, PAL.ink, 0.35));
  }
  function fLeg(g, x, y0, y1, w, col, seed, dx) { dx = dx || 0; gfill(g, [[x - w / 2, y0], [x + w / 2, y0], [x + w * 0.4 + dx, y1 - 3], [x + w * 0.55 + dx, y1], [x - w * 0.55 + dx, y1], [x - w * 0.4 + dx, y1 - 3]], col, seed, { amp: 0.3, mottle: false, brush: false }); }
  function drawFrank(g, x, y, scale, o) {
    o = o || {}; var s = scale || 1, pose = o.pose || 'sit', f = o.frame || 0, seed = o.seed || 7001, bl = o.blink || 0, tl = o.tail || 0;
    g.save(); g.translate(x, y); g.scale(s * (o.facing < 0 ? -1 : 1), s);
    if (pose !== 'pounce') shadow(g, pose === 'sit' || pose === 'lick' || pose === 'look' || pose === 'stare' ? 2 : 0, 0, pose === 'walk' || pose === 'roll' ? 34 : 26, 4.5, seed);
    if (pose === 'walk') {
      var ph = f * Math.PI / 2;
      fLeg(g, -16, -18, 0, 7, FURD, seed + 1, Math.sin(ph + Math.PI) * 4); fLeg(g, 14, -18, 0, 7, FURD, seed + 2, Math.sin(ph) * 4);
      if (tl > 0.5) fTail(g, [-26, -32], [-40, -54], [-30, -74], 7.5, 6, seed + 10); else fTail(g, [-26, -30], [-46, -34], [-52, -20 + Math.sin(ph) * 3], 7.5, 6, seed + 10);
      var bp = fluff(g, 0, -27 + Math.abs(Math.sin(ph)) * 1.2, 30, 15, FUR, seed + 3, 26, 0.08);
      plane(g, bp, [[-34, -36], [34, -38], [34, -46], [-34, -46]], FURL, seed + 4); // fur depth on the back
      fLeg(g, -10, -18, 0, 7.5, FUR, seed + 5, Math.sin(ph) * 5); fLeg(g, 20, -18, 0, 7.5, FUR, seed + 6, Math.sin(ph + Math.PI) * 5);
      gfill(g, ellipsePts(20, -22, 9, 8, 10), FURL, seed + 7, { amp: 0.4, mottle: false, brush: false }); // chest
      fHead(g, 30, -40 + Math.sin(ph * 2) * 0.8, bl, seed + 20);
    } else if (pose === 'sit' || pose === 'lick' || pose === 'look') {
      // tail curls round the feet; tl lifts the tip
      fTail(g, [-12, -5], [6, 2], [26, -4 - tl * 12], 6.5, 5.5, seed + 10);
      var hp2 = fluff(g, -4, -24, 20, 22, FUR, seed + 3, 24, 0.08); // haunch
      plane(g, hp2, [[-30, -36], [-12, -44], [-14, -16], [-30, -14]], FURL, seed + 4);
      fluff(g, 7, -36, 14, 19, FUR, seed + 5, 20, 0.08); // chest
      gfill(g, ellipsePts(11, -32, 7, 11, 10), FURL, seed + 6, { amp: 0.4, mottle: false, brush: false }); // chest ruff
      fLeg(g, 8, -18, 0, 7, FUR, seed + 7); 
      if (pose === 'lick') { fLeg(g, 16, -20, -38, 7, FUR, seed + 8, 4); fHead(g, 15, -52, 1, seed + 20, 0.35); dot(g, 24, -42, 1.8, mix(PAL.blush, PAL.red, 0.3)); }
      else { fLeg(g, 15, -18, 0, 7, FUR, seed + 8); if (pose === 'look') fFace(g, 9, -58, bl, seed + 20); else fHead(g, 12, -58, bl, seed + 20, -0.05); }
    } else if (pose === 'crouch') {
      var wg = Math.sin(f * 2.2) * 3;
      fTail(g, [-28, -12], [-46, -10], [-56, -14 + Math.sin(f * 3) * 4], 6, 5, seed + 10);
      fluff(g, -18 + wg, -15, 13, 12, FUR, seed + 2, 16, 0.1); // raised haunch, wiggling
      var cp = fluff(g, 0, -11, 28, 10, FUR, seed + 3, 24, 0.08);
      plane(g, cp, [[-30, -18], [30, -20], [30, -24], [-30, -24]], FURL, seed + 4);
      fLeg(g, 20, -6, 0, 7, FUR, seed + 5, 3);
      fHead(g, 28, -16, 0, seed + 20, 0.05, true);
    } else if (pose === 'stare') {
      // v8: sitting, ears forward, the head turned toward what he watches (o.tilt), the tail tip flicks (tl)
      fTail(g, [-12, -5], [6, 2], [26, -4 - tl * 9], 6.5, 5.5, seed + 10);
      var sp2 = fluff(g, -4, -24, 20, 22, FUR, seed + 3, 24, 0.08);
      plane(g, sp2, [[-30, -36], [-12, -44], [-14, -16], [-30, -14]], FURL, seed + 4);
      fluff(g, 7, -36, 14, 19, FUR, seed + 5, 20, 0.08);
      gfill(g, ellipsePts(11, -32, 7, 11, 10), FURL, seed + 6, { amp: 0.4, mottle: false, brush: false });
      fLeg(g, 8, -18, 0, 7, FUR, seed + 7); fLeg(g, 15, -18, 0, 7, FUR, seed + 8);
      fHead(g, 13, -58, bl, seed + 20, o.tilt == null ? 0.12 : o.tilt, false, true);
    } else if (pose === 'wiggle') {
      // v8: the crouch-wiggle before he decides not to: body low, rear raised 3 px and shifting, ears forward (f = time in 160 ms steps)
      var wr = Math.abs(Math.sin(f * 2.4)) * 3, wx = Math.sin(f * 4.8) * 1.5;
      fTail(g, [-28, -12], [-46, -12], [-58, -16 + Math.sin(f * 3) * 3], 6, 5, seed + 10);
      fluff(g, -18 + wx, -15 - wr, 13, 12, FUR, seed + 2, 16, 0.1);
      var wp = fluff(g, 0, -11, 28, 10, FUR, seed + 3, 24, 0.08);
      plane(g, wp, [[-30, -18], [30, -20], [30, -24], [-30, -24]], FURL, seed + 4);
      fLeg(g, 20, -6, 0, 7, FUR, seed + 5, 3);
      fHead(g, 28, -17, 0, seed + 20, 0.02, false, true);
    } else if (pose === 'roll') {
      // v8: on his side in the sun, belly up: paws loose in the air, head tipped back on the grass, tail out flat
      fTail(g, [-26, -8], [-44, -4], [-58, -6], 6, 5, seed + 10);
      fLeg(g, -14, -20, -33, 6, FURD, seed + 1, 5); fLeg(g, 13, -20, -32, 6, FURD, seed + 2, -5); // far paws, bent over the belly
      var rp = fluff(g, 0, -12, 30, 12, FUR, seed + 3, 26, 0.08);
      gfill(g, ellipsePts(-1, -19, 17, 4.4, 14), FURL, seed + 6, { amp: 0.4, mottle: false, brush: false }); // the pale belly, up
      fluff(g, -9, -31, 5.5, 4.5, FUR, seed + 5, 10, 0.1, 0.4); fluff(g, 19, -29, 5.5, 4.5, FUR, seed + 7, 10, 0.1, -0.4); // near paws, folded in
      fLeg(g, -11, -20, -29, 6.5, FUR, seed + 8, 2); fLeg(g, 17, -20, -27, 6.5, FUR, seed + 9, -2);
      fHead(g, 33, -15, 1, seed + 20, 1.75);
    } else if (pose === 'loaf') {
      // v8: paws tucked under, a black oval with ears, eyes half shut
      fTail(g, [-22, -3], [0, 3], [20, -2], 5.5, 5, seed + 10);
      var lp2 = fluff(g, -2, -16, 27, 16, FUR, seed + 3, 24, 0.08);
      plane(g, lp2, [[-30, -26], [10, -32], [10, -36], [-30, -34]], FURL, seed + 4);
      fHead(g, 20, -30, 0.55, seed + 20, -0.04);
    } else if (pose === 'pounce') {
      fTail(g, [-26, -30], [-46, -34], [-60, -28], 7, 5.5, seed + 10);
      fLeg(g, -22, -26, -10, 7, FURD, seed + 1, -10); fLeg(g, 26, -32, -18, 7, FUR, seed + 2, 12);
      var pp = fluff(g, 0, -32, 34, 12, FUR, seed + 3, 26, 0.08, -0.15);
      plane(g, pp, [[-36, -40], [36, -48], [36, -54], [-36, -50]], FURL, seed + 4);
      fLeg(g, 30, -36, -24, 7.5, FUR, seed + 5, 12);
      fHead(g, 34, -44, 0, seed + 20, 0.2, true);
    }
    g.restore();
  }
  // drawMouse(g, x, y, scale, o): a small grey field mouse, anchor = ground under its belly; o.frame wiggles the tail, o.facing
  function drawMouse(g, x, y, scale, o) {
    o = o || {}; var s = scale || 1, f = o.frame || 0, col = mix(PAL.stone, PAL.paper, 0.38), seed = o.seed || 7101;
    g.save(); g.translate(x, y); g.scale(s * (o.facing < 0 ? -1 : 1), s);
    shadow(g, 0, 0, 10, 2, seed);
    stroke(g, [[-8, -3], [-14, -2 + Math.sin(f * 4) * 2], [-20, -5 + Math.sin(f * 4 + 1) * 3]], mix(col, PAL.blush, 0.4), 1.1, seed + 1);
    gfill(g, [[-9, -1], [-6, -8], [2, -9], [9, -4], [10, -2], [3, 0]], col, seed + 2, { amp: 0.3, mottle: false, brush: false });
    dot(g, 1.5, -9, 2.8, mix(col, PAL.blush, 0.5)); dot(g, 6.5, -5.5, 0.9, PAL.ink); dot(g, 10, -2.6, 0.9, mix(PAL.blush, PAL.ink, 0.3));
    g.restore();
  }

  var API = {
    PAL: PAL, MANIFEST: MANIFEST, HELI_HOOK: HELI_HOOK, drawSprite: drawSprite, load: load, setRes: setRes,
    hsh: hsh, jit: jit, strSeed: strSeed, mix: mix, lumpyPts: lumpyPts, lumpy: lumpy, pathOf: pathOf, gfill: gfill, plane: plane,
    ellipsePts: ellipsePts, shadow: shadow, stroke: stroke, dot: dot, grainTile: grainTile,
    OFFEN: OFFEN, WAGON: WAGON, drawOffen: drawOffen, drawWagon: drawWagon, drawBrett: drawBrett, drawKuehl: drawKuehl, drawWegweiser2: drawWegweiser2,
    ATTI: ATTI, drawAtti: drawAtti, drawAttiHead: drawAttiHead,
    KESSITAG: KESSITAG, drawKessiTag: drawKessiTag, drawTagBase: drawTagBase, fadeBox: fadeBox, drawPaddle: drawPaddle, drawSteam: drawSteam, BALES: BALES, drawBale: drawBale, drawBaleStack: drawBaleStack, drawStar: drawStar, drawHighlight: drawHighlight,
    FRANK: FRANK, drawFrank: drawFrank, drawMouse: drawMouse
  };
  // ?atti=young picks the young Ätti everywhere (the client can also set A.ATTI_VARIANT)
  API.ATTI_VARIANT = (function () { try { return new URLSearchParams(location.search).get('atti') === 'young' ? 'young' : 'old'; } catch (e) { return 'old'; } })();
  if (root) root.KAssets = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
