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
  // the hanging board alone (no strings), box 160x130, face 1 = OFFEN?, 2 = GESCHLOSSEN
  function drawOffenFace(ctx, seed, pose, variant) {
    var b = [[10, 36], [150, 34], [151, 120], [9, 122]];
    gfill(ctx, b, BOARD, seed + 1, { amp: 1, blobs: 4 });
    plane(ctx, b, [[0, 110], [160, 108], [160, 130], [0, 130]], mix(BOARD, PAL.barn, 0.16), seed + 2);
    dot(ctx, 26, 44, 2.2, mix(PAL.barn, PAL.ink, 0.3)); dot(ctx, 134, 43, 2.2, mix(PAL.barn, PAL.ink, 0.3));
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    if (variant === 2) { fitText(ctx, 'GESCHLOSSEN', hand, 40, 126); ctx.fillStyle = PAL.ink; ctx.fillText('GESCHLOSSEN', 80, 92); }
    else { fitText(ctx, 'OFFEN?', hand, 62, 126); ctx.fillStyle = PAL.red; ctx.translate(80, 98); ctx.rotate(-0.03); ctx.fillText('OFFEN?', 0, 0); }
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
  function drawOffen(g, x, y, scale, t, swing) {
    var sc = scale || 1; t = Math.max(0, Math.min(1, t || 0));
    var cx = Math.cos(t * Math.PI), sx = Math.max(0.05, Math.abs(cx)), face = cx >= 0 ? 1 : 2;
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

  var API = {
    PAL: PAL, MANIFEST: MANIFEST, HELI_HOOK: HELI_HOOK, drawSprite: drawSprite, load: load, setRes: setRes,
    hsh: hsh, jit: jit, strSeed: strSeed, mix: mix, lumpyPts: lumpyPts, lumpy: lumpy, pathOf: pathOf, gfill: gfill, plane: plane,
    ellipsePts: ellipsePts, shadow: shadow, stroke: stroke, dot: dot, grainTile: grainTile,
    OFFEN: OFFEN, WAGON: WAGON, drawOffen: drawOffen, drawWagon: drawWagon, drawBrett: drawBrett, drawKuehl: drawKuehl, drawWegweiser2: drawWegweiser2
  };
  if (root) root.KAssets = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
