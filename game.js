/* Kässeli: game.js. The client (loop 2 vibe slice). Plays back Econ events with timing; never decides an outcome.
 * Hooks: window.__GAME {S, phase, act(), targets(), devState(st), unrendered, speed}. URL: ?seed=N ?fresh ?speed=1..8
 */
'use strict';
(function () {
const E = window.Econ, A = window.KAssets, PF = window.KProfile;
const PAL = A.PAL, hsh = A.hsh, mix = A.mix, gfill = A.gfill, lumpy = A.lumpy, ell = A.ellipsePts, pathOf = A.pathOf;
// ---------------------------------------------------------------- audio, guarded
function au(fn, ...a) { try { const K = window.KAudio; if (K && typeof K[fn] === 'function') return K[fn](...a); } catch (e) { console.warn('audio', fn, e); } }

// ---------------------------------------------------------------- params
const QS = new URLSearchParams(location.search);
const Q = {
  seed: /^\d+$/.test(QS.get('seed') || '') ? (+QS.get('seed')) >>> 0 : null,
  fresh: QS.has('fresh'), dev: QS.has('dev'),
  speed: Math.max(1, Math.min(8, +(QS.get('speed') || 1) || 1)),
  day: /^\d+$/.test(QS.get('day') || '') ? Math.max(1, Math.min(12, +QS.get('day'))) : null
};
if (Q.fresh && PF) { try { PF.setMemoryOnly(true); PF.reset(); } catch (e) { } }

// ---------------------------------------------------------------- fonts
const HANDF = "'Nanum Pen Script', cursive", MONOF = "'IBM Plex Mono', monospace";
const fHand = s => `${s}px ${HANDF}`, fMono = s => `500 ${s}px ${MONOF}`;

// ---------------------------------------------------------------- canvas
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
let W, H, DPR, LW, LH, portrait, scale, offX, offY, RES = 2;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR); cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const p = W / H < 1.1;
  if (p !== portrait) { portrait = p; LY = null; }
  LW = portrait ? 900 : 1600; LH = portrait ? 1600 : 900;
  scale = Math.min(W / LW, H / LH); offX = (W - LW * scale) / 2; offY = (H - LH * scale) / 2;
  RES = scale * DPR; A.setRes(RES); layers = {}; bcache = {};
}
const toLogical = (px, py) => [(px - offX) / scale, (py - offY) / scale];

// ---------------------------------------------------------------- small utils
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = t => 1 - Math.pow(1 - t, 3);
const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeBack = t => { const c = 1.70158 * .35, c3 = c + 1; return 1 + c3 * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
const inRect = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
const money = n => n + '.-';

function measure(str, font) { ctx.save(); ctx.font = font; const w = ctx.measureText(str).width; ctx.restore(); return w; }
function txt(str, x, y, font, color, o) {
  o = o || {}; ctx.save(); ctx.translate(x, y); if (o.rot) ctx.rotate(o.rot);
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = o.align || 'left'; ctx.textBaseline = o.base || 'alphabetic';
  if (o.alpha != null) ctx.globalAlpha *= o.alpha;
  if (o.upto != null && o.upto < 1) {
    const w = ctx.measureText(str).width, x0 = o.align === 'center' ? -w / 2 : o.align === 'right' ? -w : 0;
    ctx.beginPath(); ctx.rect(x0 - 4, -200, (w + 8) * Math.max(0, o.upto), 400); ctx.clip();
  }
  ctx.fillText(str, 0, 0); ctx.restore();
}
function fitFont(str, maker, size, maxW) { const w = measure(str, maker(size)); return w > maxW ? Math.max(8, Math.floor(size * maxW / w)) : size; }
function wrap(str, font, maxW) {
  const words = String(str).split(' '), lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (measure(t, font) > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur); return lines;
}
// pencil line, written on (upto 0..1)
function pline(pts, color, w, seed, upto, alpha, dash) {
  if (upto != null && upto <= 0) return;
  let lp = A.lumpyPts(pts, seed | 0, .55, false, 6);
  if (upto != null && upto < 1) {
    let L = 0; const seg = [0]; for (let i = 1; i < lp.length; i++) { L += Math.hypot(lp[i][0] - lp[i - 1][0], lp[i][1] - lp[i - 1][1]); seg.push(L); }
    const lim = L * upto, out = [];
    for (let i = 0; i < lp.length; i++) { if (seg[i] <= lim) out.push(lp[i]); else { const a = lp[i - 1], b = lp[i], f = (lim - seg[i - 1]) / ((seg[i] - seg[i - 1]) || 1); out.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f)]); break; } }
    lp = out;
  }
  if (lp.length < 2) return;
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = ctx.lineJoin = 'round';
  if (alpha != null) ctx.globalAlpha *= alpha; if (dash) ctx.setLineDash(dash);
  pathOf(ctx, lp, false); ctx.stroke(); ctx.restore();
}
function sline(x1, y1, x2, y2) { const n = Math.max(2, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 8)); const p = []; for (let i = 0; i <= n; i++) p.push([lerp(x1, x2, i / n), lerp(y1, y2, i / n)]); return p; }
function rectPts(x, y, w, h) { return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; }
function strike(x, y, w, seed, upto) { pline(sline(x - 4, y + 2, x + w + 4, y - 3), PAL.red, 2.4, seed, upto); }
function arrowTo(x1, y1, x2, y2, seed, upto) {
  const pts = []; const mx = (x1 + x2) / 2 + (y2 - y1) * .12, my = (y1 + y2) / 2 - (x2 - x1) * .12;
  for (let i = 0; i <= 16; i++) { const t = i / 16; pts.push([(1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2, (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2]); }
  pline(pts, PAL.red, 2, seed, upto);
  if (upto == null || upto >= 1) {
    const a = Math.atan2(y2 - my, x2 - mx);
    pline([[x2 - Math.cos(a - .45) * 16, y2 - Math.sin(a - .45) * 16], [x2, y2], [x2 - Math.cos(a + .45) * 16, y2 - Math.sin(a + .45) * 16]], PAL.red, 2, seed + 5);
  }
}

// ---------------------------------------------------------------- game clock, sequencer
let now = 0, gnow = 0, last = 0;
const waits = [], tws = [];
function eff() { return S.speed * (S.boost || 1); }
function sleep(ms) { return new Promise(r => waits.push({ until: gnow + ms, r })); }
function tween(ms, fn, ease) { return new Promise(r => { tws.push({ t0: gnow, dur: Math.max(1, ms), fn, ease: ease || (t => t), r }); fn(0); }); }
function stepClock() {
  for (let i = tws.length - 1; i >= 0; i--) { const w = tws[i], p = Math.min(1, (gnow - w.t0) / w.dur); try { w.fn(w.ease(p)); } catch (e) { console.error(e); } if (p >= 1) { tws.splice(i, 1); w.r(); } }
  for (let i = waits.length - 1; i >= 0; i--) if (gnow >= waits[i].until) { const w = waits.splice(i, 1)[0]; w.r(); }
}

// ---------------------------------------------------------------- state
const S = {
  phase: 'boot', st: null, seed: 0, speed: Q.speed, boost: 1, busy: false, cam: 0, view: 'alp', sliding: false,
  profile: null, vis: null, dayInfo: null, door: 1, dusk: 0, unrendered: [], lastInput: 0,
  heli: null, heliCow: null, hideCows: new Set(), hideCans: new Set(), summer: null, endWalk: null
};
function loadProfile() { try { return PF ? PF.load() : null; } catch (e) { return null; } }
function saveProfile() { try { if (PF && S.profile) PF.save(S.profile); } catch (e) { } }
S.profile = loadProfile() || { best: 0, summers: 0, mute: false };

function freshVis() {
  return { rec: {}, spawn: {}, frozen: null, cross: {}, gaps: [], coins: [], hops: [], log: {}, tipA: 0, bhop: 0,
    cashShown: S.st ? S.st.cash : 0, ahops: [], madeT: {}, tipping: false, take: null, builtT: {}, flash: {}, wig: {}, msg: null, note1: 0, note2: 0 };
}

// ---------------------------------------------------------------- layout (one source of truth)
let LY = null;
function lay() {
  if (LY) return LY;
  if (!portrait) {
    const spots = []; for (let i = 0; i < 4; i++) spots.push({ x: 960 + 130 * (i % 4), y: 430, w: 130, h: 120 });
    LY = {
      D: 760, horn: { x: 560, y: 150, w: 430, h: 250 }, farY: 300, midY: 392, hillTop: 388, lai: [640, 830, 394],
      barn: { x: 300, y: 488, s: 1 }, roadY: 712,
      hut: { x: 738, y: 250, w: 784, roofY: 250, fasciaY: 334, openX: 960, openW: 520, openY: 425, openH: 310, floorY: 742, wallX: 740 },
      spots, latch: { x: 903, y: 425, w: 57, h: 310 },
      nails: [{ x: 968, y: 339, w: 160, h: 82 }, { x: 1140, y: 339, w: 160, h: 82 }, { x: 1312, y: 339, w: 160, h: 82 }],
      box: { x: 1536, y: 566, r: 70 }, chalk: { x: 1500, y: 334, w: 96, h: 140 }, pile: [1556, 858]
    };
  } else {
    const spots = []; for (let i = 0; i < 4; i++) spots.push({ x: 90 + 180 * (i % 4), y: 765, w: 180, h: 150 });
    LY = {
      D: 1050, horn: { x: 590, y: 160, w: 380, h: 210 }, farY: 300, midY: 372, hillTop: 380, lai: [620, 800, 376],
      barn: { x: 310, y: 470, s: .82 }, roadY: 560,
      hut: { x: 28, y: 576, w: 844, roofY: 576, fasciaY: 652, openX: 90, openW: 720, openY: 755, openH: 535, floorY: 1292, wallX: 30 },
      spots, latch: { x: 30, y: 755, w: 62, h: 535 },
      nails: [{ x: 82, y: 657, w: 238, h: 92 }, { x: 331, y: 657, w: 238, h: 92 }, { x: 580, y: 657, w: 238, h: 92 }],
      box: { x: 800, y: 470, r: 72 }, chalk: { x: 712, y: 232, w: 176, h: 112 }, pile: [820, 548]
    };
  }
  const L = LY, o = L.hut;
  // hut view: 12 shelf spots (2 planks x 6), the cellar bench under the hut, the chalk ladder board left of it
  L.shelf = []; const sw = o.openW / 6;
  for (let i = 0; i < 12; i++) L.shelf.push({ x: o.openX + sw * (i % 6), y: i < 6 ? o.openY + 5 : o.openY + 175, w: sw, h: 120 });
  L.open = { x: o.openX, y: o.openY, w: o.openW, h: o.openH };
  L.rack = []; for (let i = 0; i < 10; i++) L.rack.push({ x: 932 + 58 * i, y: 738, w: 58, h: 70 });
  L.rackR = { x: 926, y: 750, w: 588, h: 96 };
  L.board = { x: 450, y: 300, w: 440, h: 430 };
  L.upArrow = { x: 20, y: 20, w: 130, h: 120 };
  L.tin = { x: 1500, y: 14, w: 84, h: 92 };
  L.slipH = { x: 1262, y: 14, w: 224, h: 96 };
  L.logXY = [180, 44];
  L.builds = { baenkli: { x: 590, y: 772, w: 136, h: 70 }, wegweiser: { x: 290, y: 690, w: 100, h: 130 } };
  // alp view (= the title framing, cam 0). Everything here moves with the hill layer.
  L.alp = {
    door: [300, 600], cans: { x: 196, y: 724, dx: 46, dy: 66 },
    kettle: { x: 604, y: 652 }, kettleDrop: { x: 500, y: 470, w: 210, h: 200 },
    choice: [{ id: 'mutschli', x: 452, y: 372, w: 150, h: 78 }, { id: 'laib', x: 612, y: 372, w: 150, h: 78 }],
    gauge: { x: 604, y: 690 },
    rack: { x: 14, y: 530, w: 150 },
    cart: { x: 650, y: 770, w: 210, h: 126 },
    fence: { y: 584, x0: 790, ends: [1130, 1370, 1590] },
    ready: { x: 548, y: 758 },
    slots: [[880, 650], [1050, 720], [940, 830], [1220, 640], [1280, 800], [1440, 640], [1530, 760], [1420, 850]],
    note: [750, 470]
  };
  return LY;
}
const PARA = { far: .07, horn: .12, mid: .16, hill: .2, ground: 1 };
const camOff = f => (1 - S.cam) * lay().D * f;
const AY = () => camOff(PARA.hill) - lay().D * PARA.hill; // alp-space -> screen
const GY = () => camOff(1);                               // hut-space -> screen

// ---------------------------------------------------------------- static layers (pre-rendered, grain baked)
let layers = {}, grainCv = null, bcache = {};
function grainPat(g) { if (!grainCv) grainCv = A.grainTile(); return g.createPattern(grainCv, 'repeat'); }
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
  return (layers[k] = { cv: c, h0, h1 });
}
let ctxStack = null;
function ctxSwap(g) { const old = curCtx; curCtx = g; return old; }
let curCtx = null; // drawing helpers below use `X()` to target the current context
function X() { return curCtx || ctx; }
function blitLayer(Lr, dy) { ctx.drawImage(Lr.cv, 0, Lr.h0 + dy, LW, Lr.h1 - Lr.h0); }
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
  A.shadow(g, 10, 2, 150, 12, 71);
  const tim = PAL.barn, base = mix(PAL.stone, PAL.paper, .3), roof = mix(PAL.stone, PAL.ink, .2);
  // stone base
  gfill(g, rectPts(-120, -40, 240, 42), base, 72, { amp: 1.4 });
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
  // nails on the fascia
  L.nails.forEach((n, k) => A.dot(g, n.x + n.w / 2, n.y + 4, 3, mix(PAL.stone, PAL.paper, .2)));
  // Kässeli bracket
  const b = L.box; gfill(g, rectPts(b.x - 66, b.y - 2, 132, 12), plank, 119, { amp: .6, mottle: false });
  if (!portrait) gfill(g, [[b.x - 50, b.y + 8], [b.x - 40, b.y + 8], [b.x - 60, b.y + 40]], plank, 121, { amp: .4, mottle: false });
  else gfill(g, rectPts(b.x - 8, b.y + 8, 16, 100), plank, 121, { amp: .6, mottle: false });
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
  } else if (id === 'brett') {
    gfill(g, rectPts(0, h - 12, w, 12), mix(PAL.barn, PAL.ink, .12), 241, { amp: .8, mottle: false });
    gfill(g, rectPts(6, h - 2, 10, 4), mix(PAL.barn, PAL.ink, .3), 242, { amp: .3, mottle: false });
  }
}
function txtOn(g, s, x, y, font, color) { g.save(); g.font = font; g.fillStyle = color; g.fillText(s, x, y); g.restore(); }
function dashedCow(x, y, s) {
  const pts = [[-60, -40], [-20, -52], [30, -50], [52, -64], [70, -60], [76, -44], [62, -34], [56, -20], [50, -4], [44, -4], [40, -20], [-30, -18], [-36, -2], [-44, -2], [-50, -22], [-62, -30]];
  pline(pts.map(p => [x + p[0] * s, y + p[1] * s]).concat([[x - 60 * s, y - 40 * s]]), PAL.ink, 1.6, 333, 1, 1, [7, 6]);
}

// ---------------------------------------------------------------- models (what the player sees, from the engine state)
const wheelVar = age => { const t = E.tierOf(age); return t === 'jung' ? 1 : t === 'halbhart' ? 2 : 3; };
function modelShelf(st) {
  return st.shelf.map(it => {
    if (it.good === 'wheel') { const w = st.cellar.find(c => c.uid === it.uid); return { uid: it.uid, sprite: 'laib', variant: wheelVar(w ? w.age : 0), good: 'wheel' }; }
    return { uid: it.uid, sprite: it.good === 'milch' ? 'kanne' : 'mutschli', good: it.good, old: it.good === 'mutschli' && it.made < st.day };
  });
}
function modelRack(st) { return st.cellar.filter(w => !w.shelved && !w.pending && !S.hideCans.has(w.uid)).map(w => ({ uid: w.uid, slot: w.slot, variant: wheelVar(w.age), age: w.age })); }
const shelfModel = () => S.vis.frozen ? S.vis.frozen.shelf : modelShelf(S.st);
const rackModel = () => S.vis.frozen ? S.vis.frozen.rack : modelRack(S.st);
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
function tapCow(i) { const c = cows[i]; if (!c) return false; c.look = gnow; c.earT = gnow; c.tailT = gnow + 200; au('bell', i); return true; }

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
    else if (w) { const f = v => clamp((gnow - (S.vis.flash[w.uid] || -1e9)) / 500, 0, 1); const sq = f() < 1 ? Math.sin(f() * Math.PI) * .12 : 0; A.drawSprite(ctx, 'laib', x, y + dy, { seed: A.strSeed(w.uid), scale: .9, variant: wheelVar(w.age), squash: sq, alpha: w.shelved ? .35 : 1 }); if (wheelVar(w.age) === 3) txt('alt', x, y + dy - 8, fHand(22), PAL.paper, { align: 'center' }); }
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
    if (w.variant === 3) txt('alt', r.x, r.y - 10, fHand(22), PAL.paper, { align: 'center' });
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
  if (kind !== 'normal') txt(KINDW[kind], s.x + 14, s.y + 64, fMono(16), PAL.ink);
  const tm = st.day < E.TUNE.days ? E.kindOf(st, st.day + 1) : null;
  if (tm && tm !== 'normal') txt('MORGEN ' + KINDW[tm], s.x + 14, s.y + 86, fMono(13), PAL.ink, { alpha: .75 });
}

// ---------------------------------------------------------------- ghosts (evening, alp): dashed pencil with chalk prices
function ghosts() {
  const st = S.st, out = [], L = lay().alp; if (S.phase !== 'evening' || st.day > E.TUNE.days) return out;
  const add = (id, label, hit, px, py) => { const c = E.cost(st, id); if (c == null) return; out.push({ id, label, cost: c, chk: E.canBuy(st, id), hit, px, py }); };
  const K = L.kettle; add('kessi', st.lv.kessi === 1 ? 'Kamin' : 'Holz, Kessi gross', { x: K.x + 40, y: K.y - 240, w: 180, h: 130 }, K.x + 150, K.y - 140);
  const rows = alpRackRows(st), r = L.rack; add('keller', 'Keller', { x: r.x, y: r.y + rows * 36 + 22, w: r.w, h: 100 }, r.x + r.w / 2, r.y + rows * 36 + 110);
  const x0 = fenceEnd(st.lv.weide), x1 = fenceEnd(st.lv.weide + 1); add('weide', 'Weide', { x: x0 + 4, y: L.fence.y - 120, w: Math.max(96, x1 - x0 - 8), h: 150 }, (x0 + x1) / 2, L.fence.y - 44);
  add('huette', st.lv.huette === 1 ? 'Bänkli' : 'Wegweiser', { x: 250, y: 700, w: 180, h: 190 }, 340, 796);
  const n = E.cowsTotal(st);
  if (n < 8 && st.cowQueue.length) { const p = cowSlot(n); add('kuh', st.cowQueue[0], { x: p.x - 80, y: p.y - 170, w: 160, h: 180 }, p.x, p.y - 80 * p.s); }
  return out;
}
function drawGhosts() {
  const dy = AY(), st = S.st;
  // cows ordered today arrive tomorrow
  st.cowsPending.forEach((c, k) => { const p = cowSlot(st.cows.length + k); ctx.save(); ctx.globalAlpha = .5; dashedCow(p.x, p.y + dy, p.s); ctx.restore(); txt(c.name + ', morgen', p.x, p.y + dy - 100 * p.s, fHand(28), PAL.red, { align: 'center' }); });
  for (const g of ghosts()) {
    const ok = g.chk.ok, a = ok ? .8 : .4, wv = S.vis.wig['g' + g.id], wig = wv && gnow - wv < 300 ? Math.sin((gnow - wv) / 30) * 4 : 0;
    ctx.save(); ctx.translate(wig, dy);
    if (g.id === 'kessi') { const K = lay().alp.kettle; if (st.lv.kessi === 1) pline([[K.x + 58, K.y - 128], [K.x + 58, K.y - 200], [K.x + 72, K.y - 200], [K.x + 72, K.y - 128]], PAL.ink, 1.6, 4001, 1, a, [7, 6]); else for (let i = 0; i < 3; i++) pline(rectPts(K.x - 86, K.y - 16 - i * 14, 46, 12).concat([[K.x - 86, K.y - 16 - i * 14]]), PAL.ink, 1.4, 4002 + i, 1, a, [5, 5]); }
    if (g.id === 'keller') { const r = lay().alp.rack, rows = alpRackRows(st), nr = Math.ceil(E.TUNE.cellar[st.lv.keller] / 2); pline(rectPts(r.x, r.y + rows * 36 + 22, r.w, (nr - rows) * 36).concat([[r.x, r.y + rows * 36 + 22]]), PAL.ink, 1.6, 4010, 1, a, [7, 6]); }
    if (g.id === 'weide') { ctx.restore(); ctx.save(); ctx.translate(wig, 0); drawFence(st.lv.weide + 1, a); ctx.translate(0, dy); }
    if (g.id === 'huette') ghostBench(276, 820, st.lv.huette, a);
    if (g.id === 'kuh') { const p = cowSlot(E.cowsTotal(st)); ctx.save(); ctx.globalAlpha = a * .8; dashedCow(p.x, p.y, p.s); ctx.restore(); }
    const full = g.id === 'kuh' && g.chk.why === 'weide voll';
    const ps = full ? 'Weide voll' : money(g.cost), w2 = Math.max(measure(ps, fHand(38)), measure(g.label, fHand(28))) + 26;
    gfill(ctx, rectPts(g.px - w2 / 2, g.py - 74, w2, 80), PAL.paper, 4050 + g.id.length, { amp: .8, mottle: false, brush: false });
    txt(g.label, g.px, g.py - 46, fHand(28), PAL.ink, { align: 'center', alpha: ok ? .9 : .6 });
    txt(ps, g.px, g.py - 8, fHand(38), PAL.red, { align: 'center', alpha: ok || full ? 1 : .55 });
    ctx.restore();
  }
}
function ghostBench(x, y, lv, a) {
  if (lv === 1) { pline([[x, y + 20], [x + 130, y + 20]], PAL.ink, 1.6, 4060, 1, a, [7, 6]); pline([[x + 14, y + 20], [x + 14, y + 56]], PAL.ink, 1.6, 4061, 1, a, [6, 5]); pline([[x + 116, y + 20], [x + 116, y + 56]], PAL.ink, 1.6, 4062, 1, a, [6, 5]); pline([[x + 4, y], [x + 126, y]], PAL.ink, 1.6, 4063, 1, a, [7, 6]); }
  else { pline([[x + 50, y - 20], [x + 50, y + 60]], PAL.ink, 1.6, 4064, 1, a, [7, 6]); pline([[x, y - 14], [x + 100, y - 14], [x + 116, y + 2], [x + 100, y + 18], [x, y + 18], [x, y - 14]], PAL.ink, 1.6, 4065, 1, a, [7, 6]); }
}

// ---------------------------------------------------------------- Gion's pencil (two notes only)
function drawNotes() {
  const v = S.vis, st = S.st; if (!st || st.day !== 1 || S.profile.summers > 0 && !Q.fresh) return;
  if (S.phase === 'make' && S.view === 'alp' && !S.sliding && !S.busy && !(v.note1Done && gnow - v.note1Done > 2600)) {
    if (!v.note1) v.note1 = gnow;
    const [x, y] = lay().alp.note, dy = AY(), up = clamp((gnow - v.note1) / 900, 0, 1);
    const lines = ['Milch in den Kessi', 'oder runter zur Hütte.'];
    lines.forEach((ln, i) => { txt(ln, x, y + dy + i * 36, fHand(38), PAL.red, { upto: clamp(up * 2 - i, 0, 1), rot: -.012 }); if (v.note1Done) strike(x, y + dy + i * 36 - 10, measure(ln, fHand(38)), 4100 + i, clamp((gnow - v.note1Done) / 260, 0, 1)); });
    if (up >= 1 && !v.note1Done) { arrowTo(x - 10, y + dy + 10, 676, 560 + dy, 4110, clamp((gnow - v.note1 - 900) / 400, 0, 1)); arrowTo(x + 200, y + dy + 50, 760, 790 + dy, 4111, clamp((gnow - v.note1 - 1100) / 400, 0, 1)); }
  }
  if (S.phase === 'make' && S.view === 'hut' && !S.sliding && !v.note2Done) {
    if (!v.note2) v.note2 = gnow;
    const up = clamp((gnow - v.note2) / 900, 0, 1), x = 440, y = 800;
    txt('Riegel zu: der Tag läuft.', x, y, fHand(38), PAL.red, { upto: up, rot: -.012 });
    if (up >= 1) arrowTo(x + 340, y - 20, 920, 700, 4120, clamp((gnow - v.note2 - 900) / 400, 0, 1));
  }
}

// ---------------------------------------------------------------- runs
function startRun(seed) {
  S.seed = seed >>> 0; S.st = E.newRun(S.seed); S.vis = freshVis();
  S.dayInfo = { kind: E.kindOf(S.st, 1) }; S.door = 1; S.dusk = 0; S.summer = null; S.endWalk = null;
  S.hideCows = new Set(); S.hideCans = new Set(S.st.cans.map(c => c.uid));
  syncCows();
}
function boot() {
  resize();
  const seed = Q.seed != null ? Q.seed : (Math.floor(hsh(S.profile.summers + 1, 77, 5) * 900000) + 100);
  startRun(seed); S.phase = 'title'; S.cam = 0; S.view = 'alp';
  requestAnimationFrame(frame);
}
async function morningCans(evs) {
  const v = S.vis, D = lay().alp.door, rung = {};
  for (const e of evs) {
    v.spawn[e.uid] = [D[0] + (hsh(e.idx, 1, 5) - .5) * 30, D[1] - 20]; delete v.rec[e.uid];
    S.hideCans.delete(e.uid); au('sfx', 'can');
    if (!rung[e.cow]) { rung[e.cow] = 1; au('bell', e.cow); if (cows[e.cow]) cows[e.cow].look = gnow; }
    await sleep(170);
  }
  await sleep(250);
}
async function begin() {
  if (S.phase !== 'title' || S.busy) return false;
  S.busy = true; au('init'); au('setMode', 'title'); S.lastInput = gnow;
  S.phase = 'make'; S.titleOutT = gnow;
  await sleep(500);
  const evs = S.st.cans.map((c, i) => ({ type: 'can', uid: c.uid, cow: c.cow, idx: i }));
  await morningCans(evs);
  au('setMode', 'morning');
  S.busy = false; S.lastInput = gnow; return true;
}
async function slide(to) {
  if (S.sliding || S.view === to) return false;
  S.sliding = true; au('sfx', 'slip');
  const c0 = S.cam, c1 = to === 'hut' ? 1 : 0;
  await tween(1200, t => { S.cam = lerp(c0, c1, t); }, easeInOut);
  S.view = to; S.sliding = false; S.lastInput = gnow; return true;
}

// ---------------------------------------------------------------- make actions (same path for input and hooks)
function canMake() { return S.phase === 'make' && !S.busy && !S.sliding; }
function say(text, x, y) { S.vis.msg = { text, x, y }; S.vis.msgT = gnow; }
function apply(a) { const r = E.act(S.st, a); if (r.ok) { S.st = r.state; S.lastInput = gnow; } return r; }
function toKettle(i) {
  if (!canMake() || S.view !== 'alp') return false;
  const c = S.st.cans[i]; if (!c) return false;
  const r = apply({ t: 'toKettle', can: i });
  if (!r.ok) { S.vis.wig.kettle = gnow; if (S.vis.rec[c.uid]) S.vis.rec[c.uid].wig = gnow; au('sfx', 'refuse'); const K = lay().alp.kettle; say(r.why === 'kettle full' ? 'Kessi voll für heute' : r.why, K.x, K.y + 70); return false; }
  for (const e of r.events) if (e.type === 'pour') { const rc = S.vis.rec[e.uid]; if (rc) ahop(e.uid, 'kanne', [rc.x, rc.y], kettleIn(), 1, 60); delete S.vis.rec[e.uid]; S.vis.pourT = gnow; S.vis.choiceT = S.vis.choiceT > gnow - 300 ? S.vis.choiceT : gnow; au('sfx', 'pour'); } else unrendered(e);
  S.vis.note1Done = S.vis.note1Done || gnow;
  return true;
}
function toHut(i) {
  if (!canMake() || S.view !== 'alp') return false;
  const c = S.st.cans[i]; if (!c) return false;
  const r = apply({ t: 'toHut', can: i });
  if (!r.ok) { if (S.vis.rec[c.uid]) S.vis.rec[c.uid].wig = gnow; au('sfx', 'refuse'); const C = lay().alp.cart; say('Gestell voll', C.x + 100, C.y - 10); return false; }
  for (const e of r.events) if (e.type === 'sent') { const rc = S.vis.rec[e.uid]; if (rc) ahop(e.uid, 'kanne', [rc.x, rc.y], cartPos(), 1, 90); delete S.vis.rec[e.uid]; au('sfx', 'can'); } else unrendered(e);
  S.vis.note1Done = S.vis.note1Done || gnow;
  return true;
}
function sendMutschli(i) {
  if (!canMake() || S.view !== 'alp') return false;
  const m = S.st.ready[i]; if (!m) return false;
  const r = apply({ t: 'sendMutschli', i });
  if (!r.ok) { if (S.vis.rec[m.uid]) S.vis.rec[m.uid].wig = gnow; au('sfx', 'refuse'); const C = lay().alp.cart; say('Gestell voll', C.x + 100, C.y - 10); return false; }
  for (const e of r.events) if (e.type === 'sent') { const rc = S.vis.rec[e.uid]; if (rc) ahop(e.uid, 'mutschli', [rc.x, rc.y], cartPos(), .8, 90); delete S.vis.rec[e.uid]; au('sfx', 'drop'); } else unrendered(e);
  return true;
}
function pullCan() { const n = S.st.cans.length; if (!n) { S.vis.wig.kettle = gnow; au('sfx', 'refuse'); return false; } return toKettle(n - 1); }
function make(kind) {
  if (!canMake() || S.view !== 'alp') return false;
  const r = apply({ t: 'make', kind });
  if (!r.ok) { au('sfx', 'refuse'); const c = lay().alp.choice[kind === 'laib' ? 1 : 0]; say(r.why === 'need 2' ? '2 Kannen' : r.why === 'keller voll' ? 'Keller voll' : r.why === 'shelf full' ? 'Gestell voll' : r.why, c.x + c.w / 2, c.y - 50); return false; }
  for (const e of r.events) {
    if (e.type === 'made') {
      S.vis.madeT[e.uid] = gnow; au('sfx', 'press');
      S.vis.pourT = gnow;
    } else unrendered(e);
  }
  return true;
}
function shelveWheel(slot) {
  if (!canMake() || S.view !== 'hut') return false;
  const r = apply({ t: 'shelveWheel', slot });
  if (!r.ok) { au('sfx', 'refuse'); return false; }
  for (const e of r.events) if (e.type === 'shelved') { const rc = S.vis.rec[e.uid]; if (rc) rc.landT = gnow + 250; au('sfx', 'wheel'); } else unrendered(e);
  return true;
}
function unshelve(i) {
  if (!canMake() || S.view !== 'hut') return false;
  const r = apply({ t: 'unshelve', i });
  if (!r.ok) { au('sfx', 'refuse'); return false; }
  for (const e of r.events) if (e.type === 'unshelved') { const rc = S.vis.rec[e.uid]; if (rc) rc.landT = gnow + 250; au('sfx', 'wheel'); } else unrendered(e);
  return true;
}
function unrendered(e) { if (S.unrendered.indexOf(e.type) < 0) S.unrendered.push(e.type); console.warn('unrendered event', e.type); }

// ---------------------------------------------------------------- the day: latch, sales reveal (<= 6 s, tap to skip)
function hopOut(uid, to) {
  const v = S.vis, fr = v.frozen; let it = null;
  if (fr) { const i = fr.shelf.findIndex(x => x && x.uid === uid); if (i >= 0) { it = fr.shelf[i]; fr.shelf[i] = null; } }
  const r = v.rec[uid]; if (!r || !it) return;
  const x1 = to === 'pigs' ? -80 : 300, y1 = to === 'pigs' ? 700 : 340;
  v.hops.push({ sprite: it.sprite, variant: it.variant, x0: r.x, y0: r.y, x1, y1, t: gnow, dur: 900, s: 1 });
  delete v.rec[uid];
}
async function closeDay() {
  if (!canMake() || S.view !== 'hut') return false;
  const pre = S.st, res = E.act(pre, { t: 'close' }); if (!res.ok) return false;
  // the reveal can never hang the game: a real-time watchdog speeds it up, then finishes it from the events
  const tok = { done: false, res };
  setTimeout(() => { if (!tok.done) S.boost = 40; }, 9000);
  setTimeout(() => { if (!tok.done) { console.warn('reveal watchdog: finishing the day'); finishReveal(tok); } }, 15000);
  try { await revealRun(pre, res, tok); }
  catch (e) { if (e !== STOP) console.error(e); }
  finally { if (!tok.done) finishReveal(tok); }
  return true;
}
const STOP = { stop: 1 };
async function revealRun(pre, res, tok) {
  const W = async ms => { await sleep(ms); if (tok.done) throw STOP; };
  const v = S.vis;
  S.busy = true; S.boost = 1; S.lastInput = gnow; v.note2Done = gnow;
  v.frozen = { shelf: modelShelf(pre), rack: modelRack(pre) }; v.cross = {}; v.gaps = []; v.log = {}; v.take = null;
  S.st = res.state; S.phase = 'day';
  au('sfx', 'latch'); au('setMode', 'day');
  await W(300);
  const sales = res.events.filter(e => e.type === 'sale'), per = clamp(4200 / Math.max(1, sales.length), 170, 600);
  let k = 0;
  for (const e of res.events) {
    switch (e.type) {
      case 'shut': S.dayInfo = { kind: e.kind }; break;
      case 'sale': {
        const it = v.frozen.shelf[e.shelfIdx];
        if (it) { v.gaps.push({ i: e.shelfIdx, sprite: it.sprite, t: gnow }); const r = v.rec[it.uid]; if (r) v.hops.push({ sprite: it.sprite, variant: it.variant, x0: r.x, y0: r.y, x1: r.x + 20, y1: r.y - 120, t: gnow, dur: 380, s: 1, fade: 1 }); delete v.rec[it.uid]; v.frozen.shelf[e.shelfIdx] = null; }
        (v.cross[e.good] = v.cross[e.good] || []).push(gnow + 120);
        v.bhop = gnow; S.dusk = clamp(++k / sales.length, 0, 1) * .55;
        au('sfx', 'gravel'); au('sfx', 'clinkMuffled', 1); setTimeoutG(120, () => au('sfx', 'chalk'));
        await W(per); break;
      }
      case 'unsold': { const it = v.frozen.shelf[e.shelfIdx]; if (it && v.rec[it.uid]) v.rec[it.uid].wig = gnow; logAdd('unsold'); await W(140); break; }
      case 'sour': hopOut(e.uid, 'pigs'); logAdd('sour'); au('sfx', 'spoil'); await W(220); break;
      case 'kitchen': if (e.from !== 'kessi') hopOut(e.uid, 'barn'); logAdd('kitchen'); au('sfx', 'spoil'); await W(220); break;
      case 'back': {
        const fr = v.frozen, i = fr.shelf.findIndex(x => x && x.uid === e.uid), it = i >= 0 ? fr.shelf[i] : null;
        if (i >= 0) fr.shelf[i] = null;
        fr.rack.push({ uid: e.uid, slot: e.slot, variant: it ? it.variant : 1 }); logAdd('back'); au('sfx', 'wheel'); await W(260); break;
      }
      case 'spilled': logAdd('spilled', e.n || 1); await W(60); break;
      case 'dusk': v.take = { amount: e.box, t: gnow }; break;
      default: unrendered(e);
    }
  }
  if (v.log.unsold) delete v.log.unsold; // the consequences say it better
  au('setMode', 'dusk');
  await tween(700, t => { S.dusk = lerp(.55, 1, t); });
  if (tok.done) throw STOP;
  finishReveal(tok);
}
function finishReveal(tok) {
  if (tok.done) return; tok.done = true;
  const v = S.vis, res = tok.res;
  // make sure every event of the day is on the board, even if the animation was cut short
  const cross = {}; for (const e of res.events) if (e.type === 'sale') (cross[e.good] = cross[e.good] || []).push(-1e9);
  for (const g in cross) if (!v.cross[g] || v.cross[g].length < cross[g].length) v.cross[g] = cross[g];
  const d = res.events.find(e => e.type === 'dusk'); if (d && !v.take) v.take = { amount: d.box, t: gnow };
  v.frozen = null; v.hops = []; v.gaps.forEach(g => g.keep = 1);
  S.dusk = 1; S.door = 1; S.phase = 'dusk'; S.busy = false; S.boost = 1; S.lastInput = gnow;
  au('setMode', 'dusk');
}
function setTimeoutG(ms, fn) { sleep(ms).then(fn); }

// ---------------------------------------------------------------- the tip (the meaningful moment)
function addCoin(kind, k) {
  const v = S.vis, L = lay(), [px, py] = L.pile;
  const ang = hsh(k, 3, 17) * Math.PI * 2, rr = 4 + hsh(k, 4, 17) * 26;
  v.coins.push({ kind, t: gnow, x1: px + Math.cos(ang) * rr * 1.3, y1: py + Math.sin(ang) * rr * .45 - Math.floor(v.coins.length / 6) * 3, k });
}
async function tip() {
  if (S.phase !== 'dusk' || S.busy || S.view !== 'hut') return false;
  const c0 = S.st.cash, res = E.act(S.st, { t: 'tip' }); if (!res.ok) return false;
  const v = S.vis; S.busy = true; S.boost = 1; S.lastInput = gnow;
  v.tipping = true; v.cashShown = c0; S.st = res.state;
  const amt = res.events[0].amount;
  au('sfx', 'tip');
  await tween(320, t => { v.tipA = t; }, easeOut);
  await sleep(200);
  const n = amt > 0 ? Math.min(16, Math.max(1, Math.ceil(amt / 3))) : 0;
  for (let i = 0; i < n; i++) { addCoin('nickel', i); au('coin', i, 'exact'); await sleep(Math.max(55, 110 - i * 5)); }
  au('dayTotal', amt, amt);
  await sleep(500);
  v.coinsToTin = gnow;
  await tween(700, t => { v.cashShown = Math.round(lerp(c0, S.st.cash, t)); });
  v.coins = []; v.coinsToTin = 0; v.tipping = false; v.cashShown = S.st.cash;
  await tween(260, t => { v.tipA = 1 - t; });
  for (const e of res.events) if (e.type !== 'tipped') unrendered(e);
  await sleep(300);
  S.phase = 'evening'; v.eveT = gnow;
  await slide('alp');
  S.busy = false; S.lastInput = gnow; return true;
}

// ---------------------------------------------------------------- evening: buy, then the next morning
function buy(id) {
  if (S.phase !== 'evening' || S.busy || S.sliding) return false;
  const r = apply({ t: 'buy', id });
  if (!r.ok) { S.vis.wig['g' + id] = gnow; au('sfx', 'refuse'); return false; }
  for (const e of r.events) {
    if (e.type === 'bought') {
      au('sfx', 'build');
      if (id === 'huette') S.vis.builtT[e.level === 2 ? 'baenkli' : 'wegweiser'] = gnow;
      else if (id === 'kessi') S.vis.builtT[e.level === 2 ? 'kessi2' : 'kessi3'] = gnow;
      else S.vis.builtT[id] = gnow;
    } else unrendered(e);
  }
  return true;
}
async function nextDay() {
  if (S.phase !== 'evening' || S.busy || S.sliding) return false;
  const res = E.act(S.st, { t: 'nextDay' }); if (!res.ok) return false;
  S.busy = true; S.boost = 1; S.lastInput = gnow;
  const v = S.vis;
  if (S.view !== 'alp') await slide('alp');
  S.hideCows = new Set(res.events.filter(e => e.type === 'heli').map(e => e.name));
  S.hideCans = new Set(res.events.filter(e => e.type === 'can' || e.type === 'ready' || e.type === 'cured').map(e => e.uid));
  S.st = res.state; syncCows();
  v.cross = {}; v.gaps = []; v.log = {}; v.take = null;
  const cans = [];
  for (const e of res.events) {
    switch (e.type) {
      case 'dawn': S.dayInfo = { kind: e.kind }; au('setMode', 'morning'); au('sfx', 'slip'); await tween(900, t => { S.dusk = 1 - t; }); break;
      case 'aged': v.flash[e.uid] = gnow; au('sfx', 'wheel'); await sleep(260); break;
      case 'cured': S.hideCans.delete(e.uid); v.flash[e.uid] = gnow; au('sfx', 'wheel'); await sleep(260); break;
      case 'ready': S.hideCans.delete(e.uid); v.spawn[e.uid] = kettleIn(); delete v.rec[e.uid]; au('sfx', 'drop'); await sleep(200); break;
      case 'heli': await heliSeq(e); break;
      case 'can': cans.push(e); break;
      case 'end': await summerSeq(e); break;
      default: unrendered(e);
    }
  }
  if (cans.length) await morningCans(cans);
  if (S.phase !== 'end') S.phase = 'make';
  S.busy = false; S.lastInput = gnow; return true;
}

// ---------------------------------------------------------------- a cow, per Helikopter
async function heliSeq(e) {
  const prev = S.phase; S.phase = 'heli';
  au('setMode', 'heli'); au('heli', 'approach');
  const w = cowSlot(e.cow), name = e.name;
  const H = S.heli = { x: LW + 300, y: 120, rope: 200, ang: 0, t0: gnow, rotor: 0, net: 1, typed: 0, name, grey: name === 'Albula', s: w.s, tag: 'CH 120.4471.' + String(83 + e.cow * 7).padStart(4, '0') + '  ' + name.toUpperCase() };
  const tx = w.x + (A.HELI_HOOK[0] - .5) * 360, hookY = w.y - 105 * w.s - H.rope;
  const sway = t => 6 * Math.PI / 180 * Math.exp(-t / 2600) * Math.sin(t / 3000 * Math.PI * 2);
  const yEnd = hookY - (A.HELI_HOOK[1] - .15) * 150 + 10;
  await tween(3200, t => { H.x = lerp(LW + 300, tx, easeOut(t)); H.y = lerp(100, yEnd, easeInOut(t)); H.ang = sway(gnow - H.t0); H.typed = clamp(t * 1.4, 0, 1); });
  au('heli', 'hover');
  await tween(1400, t => { H.ang = sway(gnow - H.t0) * (1 - t); });
  au('heli', 'set');
  S.hideCows.delete(name); H.net = 0; H.ang = 0;
  const wc = cows.find(c => c.name === name); if (wc) { wc.ht = 0; wc.look = gnow; wc.earT = gnow; }
  await sleep(500); au('bell', e.cow, true);
  await sleep(600);
  au('heli', 'leave');
  const x1 = H.x, y1 = H.y;
  await tween(2400, t => { H.x = lerp(x1, -420, easeInOut(t)); H.y = lerp(y1, -60, easeInOut(t)); });
  S.heli = null; S.phase = prev;
}
function drawHeli() {
  const H = S.heli; if (!H) return;
  H.rotor += .9;
  const hx = H.x - (A.HELI_HOOK[0] - .5) * 360, hy = H.y - .15 * 150 + A.HELI_HOOK[1] * 150, s = H.s;
  if (H.net) {
    const len = H.rope, ex = hx + Math.sin(H.ang) * len, ey = hy + Math.cos(H.ang) * len;
    pline([[hx, hy], [ex, ey]], PAL.ink, 1.6, 501);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(-H.ang);
    A.drawSprite(ctx, H.grey ? 'cow-grey' : 'cow', 0, 105 * s, { seed: A.strSeed(H.name), scale: s, pose: { head: .3, tag: H.name === 'Wanda' } });
    for (let k = -2; k <= 2; k++) pline([[0, 0], [k * 26 * s, 70 * s]], mix(PAL.stone, PAL.ink, .3), 1.2, 510 + k);
    pline([[-60 * s, 72 * s], [-20 * s, 84 * s], [30 * s, 84 * s], [64 * s, 70 * s]], mix(PAL.stone, PAL.ink, .3), 1.4, 520);
    ctx.restore();
  }
  A.drawSprite(ctx, 'heli', H.x, H.y, { seed: 77, flip: true, pose: { rotor: H.rotor } });
  const n = Math.floor(H.tag.length * H.typed);
  txt(H.tag.slice(0, n), 60, 870, fMono(24), PAL.ink);
}

// ---------------------------------------------------------------- Alpabzug
async function summerSeq(e) {
  S.phase = 'end';
  const p = S.profile, prev = p.best || 0;
  p.summers = (p.summers || 0) + 1; if (e.score > prev) p.best = e.score; saveProfile();
  S.summer = { t: gnow, e, prevBest: prev, best: p.best, shown: 0 };
  au('setMode', 'end'); au('summer', e.score >= prev);
  S.endWalk = { t: gnow };
  await sleep(900);
  await tween(1500, t => { S.summer.shown = Math.round(e.score * easeOut(t)); });
  S.summer.doneT = gnow; S.vis.eveT = gnow;
}
function drawEnd() {
  const E0 = S.summer; if (!E0) return;
  const w = S.endWalk, dy = AY();
  if (w) {
    const el = gnow - w.t;
    cows.forEach((c, k) => {
      const x = -140 + el * .1 - k * 190; if (x < -200 || x > LW + 200) return;
      A.drawSprite(ctx, c.grey ? 'cow-grey' : 'cow', x, 850 + dy + (k % 2) * 8, { seed: c.seed, scale: .8, shadow: true, pose: { step: el / 900 + k * .3, head: .1, tag: c.tag, flower: true } });
    });
  }
  const x = 560, y = 120, cw = 480, ch = 300;
  noteCard(x, y, cw, ch, 2200, -.008, PAL.paper); ctx.restore();
  txt('Alpabzug', x + 30, y + 60, fHand(50), PAL.red);
  const e = E0.e, rows = [['Kasse', e.cash], ['Keller, ' + e.wheels + ' Laibe', e.cellar]];
  rows.forEach((r, i) => { txt(r[0], x + 30, y + 112 + i * 40, fHand(36), PAL.ink); txt(money(r[1]), x + cw - 30, y + 112 + i * 40, fHand(36), PAL.ink, { align: 'right' }); });
  pline(sline(x + 30, y + 178, x + cw - 30, y + 178), PAL.ink, 1.2, 2210, 1, .6);
  txt('Sommer', x + 30, y + 220, fHand(44), PAL.red); txt(money(E0.shown), x + cw - 30, y + 220, fHand(44), PAL.red, { align: 'right' });
  if (E0.doneT) txt('Best ' + money(E0.best), x + 30, y + 266, fHand(32), PAL.red, { upto: clamp((gnow - E0.doneT) / 500, 0, 1) });
}
function restart() {
  if (S.phase !== 'end' || !S.summer || !S.summer.doneT) return false;
  const seed = (Math.floor(hsh(S.seed, S.profile.summers, 91) * 900000) + 100) >>> 0;
  startRun(seed); S.cam = 0; S.view = 'alp'; S.phase = 'title'; S.busy = false;
  return begin();
}

// ---------------------------------------------------------------- targets (one source of truth for hit-testing, logical screen px)
function targets() {
  const out = [], st = S.st, ph = S.phase; if (!st || S.sliding) return out;
  if (ph === 'title') { out.push({ id: 'start', kind: 'start', x: 0, y: 0, w: LW, h: LH }); return out; }
  if (ph === 'end') { if (S.summer && S.summer.doneT) out.push(Object.assign({ id: 'restart', kind: 'restart' }, lay().slipH)); return out; }
  if (S.busy || ph === 'day' || ph === 'heli') return out;
  const L = lay(), dyA = AY(), mv = r => ({ x: r.x, y: r.y + dyA, w: r.w, h: r.h });
  if (S.view === 'alp') {
    if (ph === 'make') {
      st.cans.forEach((c, i) => { if (S.hideCans.has(c.uid)) return; const [x, y] = canPos(i); out.push({ id: 'can' + i, kind: 'can', i, uid: c.uid, x: x - 23, y: y + dyA - 66, w: 46, h: 70 }); });
      if (st.kettlePending) for (const c of L.alp.choice) out.push(Object.assign({ id: 'make-' + c.id, kind: 'make', make: c.id }, mv(c)));
      st.ready.forEach((m, i) => { if (S.hideCans.has(m.uid)) return; const [x, y] = readyPos(i), w = Math.max(44, readyStep()); out.push({ id: 'ready' + i, kind: 'ready', i, uid: m.uid, x: x - w / 2, y: y + dyA - 56, w, h: 60 }); });
      out.push(Object.assign({ id: 'kettle', kind: 'kettle' }, mv(L.alp.kettleDrop)));
    }
    if (ph === 'evening') {
      out.push(Object.assign({ id: 'next', kind: 'next' }, L.slipH));
      for (const g of ghosts()) out.push(Object.assign({ id: 'buy-' + g.id, kind: 'buy', bid: g.id }, mv(g.hit)));
    }
    out.push(Object.assign({ id: 'down', kind: 'down' }, mv(L.alp.cart)));
    cows.forEach((c, i) => { if (!S.hideCows.has(c.name)) out.push({ id: 'cow' + i, kind: 'cow', i, cx: c.x, cy: c.y + dyA - 50 * c.s, r: Math.max(44, 64 * c.s) }); });
  } else {
    if (ph === 'make') {
      shelfModel().forEach((it, i) => { if (it && it.good === 'wheel') out.push(Object.assign({ id: 'shelf' + i, kind: 'shelfWheel', i, uid: it.uid }, L.shelf[i])); });
      for (const w of rackModel()) out.push(Object.assign({ id: 'rack' + w.slot, kind: 'rack', slot: w.slot, uid: w.uid }, L.rack[w.slot]));
      out.push(Object.assign({ id: 'latch', kind: 'latch' }, L.latch));
    }
    if (ph === 'dusk') out.push({ id: 'box', kind: 'box', cx: L.box.x, cy: L.box.y - 55, r: L.box.r });
    if (ph === 'evening') out.push(Object.assign({ id: 'next', kind: 'next' }, L.slipH));
    if (ph !== 'dusk') out.push(Object.assign({ id: 'up', kind: 'up' }, L.upArrow));
  }
  return out;
}
function hitTarget(x, y) {
  for (const t of targets()) {
    if (t.r != null) { if (Math.hypot(x - t.cx, y - t.cy) <= t.r) return t; }
    else if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) return t;
  }
  return null;
}

// ---------------------------------------------------------------- input
let drag = null;
function onDown(ev) {
  const [x, y] = toLogical(ev.clientX, ev.clientY);
  try { cv.setPointerCapture(ev.pointerId); } catch (e) { }
  au('init'); S.lastInput = gnow;
  if (S.phase === 'day') { S.boost = 6; return; } // tap to skip the reveal
  if (S.busy && S.phase !== 'title') { S.boost = 4; return; }
  const t = hitTarget(x, y); if (!t) return;
  const kind = t.kind === 'can' ? 'can' : t.kind === 'ready' ? 'mutschli' : (t.kind === 'rack' || t.kind === 'shelfWheel') ? 'wheel' : null;
  drag = { t, x0: x, y0: y, x, y, moved: false, uid: kind ? t.uid : null, kind };
}
function onMove(ev) {
  if (!drag) return; const [x, y] = toLogical(ev.clientX, ev.clientY); drag.x = x; drag.y = y;
  if (!drag.moved && drag.uid && Math.hypot(x - drag.x0, y - drag.y0) > 9) { drag.moved = true; au('sfx', 'pick'); }
}
function onUp(ev) {
  const d = drag; drag = null; if (!d) return;
  const [x, y] = toLogical(ev.clientX, ev.clientY);
  if (d.uid && d.moved) { dropItem(d, x, y); return; }
  activate(d.t);
}
function dropItem(d, x, y) {
  const L = lay(), dyA = AY(), mv = r => ({ x: r.x, y: r.y + dyA, w: r.w, h: r.h });
  const r = S.vis.rec[d.uid]; if (r) r.landT = gnow;
  if (d.kind === 'can') {
    const i = S.st.cans.findIndex(c => c.uid === d.uid); if (i < 0) return;
    if (inRect(x, y, mv(L.alp.kettleDrop))) toKettle(i);
    else if (inRect(x, y, mv(L.alp.cart))) toHut(i);
    else au('sfx', 'can');
  } else if (d.kind === 'mutschli') {
    const i = S.st.ready.findIndex(m => m.uid === d.uid);
    if (i >= 0 && inRect(x, y, mv(L.alp.cart))) sendMutschli(i);
  } else if (d.kind === 'wheel') {
    const onShelf = inRect(x, y, L.open);
    if (d.t.kind === 'rack' && onShelf) shelveWheel(d.t.slot);
    else if (d.t.kind === 'shelfWheel' && inRect(x, y, L.rackR)) unshelve(d.t.i);
    else au('sfx', 'wheel');
  }
}
function activate(t) {
  switch (t.kind) {
    case 'start': begin(); break;
    case 'can': toHut(t.i); break;          // tap: it rides to the wagon
    case 'kettle': pullCan(); break;       // tap the Kessi: it pulls in the next can
    case 'ready': sendMutschli(t.i); break; // tap a ready Mutschli: off to the wagon
    case 'make': make(t.make); break;
    case 'down': if (!S.busy && (S.phase === 'make' || S.phase === 'evening')) slide('hut'); break;
    case 'up': if (!S.busy) slide('alp'); break;
    case 'rack': shelveWheel(t.slot); break;
    case 'shelfWheel': unshelve(t.i); break;
    case 'latch': closeDay(); break;
    case 'box': tip(); break;
    case 'buy': buy(t.bid); break;
    case 'next': nextDay(); break;
    case 'cow': tapCow(t.i); break;
    case 'restart': restart(); break;
  }
}
cv.addEventListener('pointerdown', onDown);
cv.addEventListener('pointermove', onMove);
cv.addEventListener('pointerup', onUp);
cv.addEventListener('pointercancel', () => { drag = null; });
addEventListener('keydown', e => { if (e.key === 'm' || e.key === 'M') { const m = au('toggleMute'); S.profile.mute = !!m; saveProfile(); } });
addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (!document.hidden) au('init'); });

// ---------------------------------------------------------------- update + draw
function frame(t) {
  tick(performance.now(), true);
  requestAnimationFrame(frame);
}
// One clock for rAF and the backup timer: if rAF stalls (hidden tab, throttled headless), sleeps and tweens still finish.
let lastReal = 0, lastRAF = 0;
function tick(t, drawIt) {
  const dt = Math.min(.05, (t - (lastReal || t)) / 1000); lastReal = t; now = t;
  if (drawIt) lastRAF = t;
  gnow += dt * 1000 * eff();
  try { stepClock(); update(dt * eff()); if (drawIt) draw(); }
  catch (e) { console.error(e); if (!frame.thrown) { frame.thrown = true; setTimeout(() => { throw e; }); } }
}
setInterval(() => {
  const t = performance.now();
  if (t - lastRAF > 250 && lastRAF) tick(t, false);
}, 100);
function update(dt) {
  updateCows(dt);
  const v = S.vis, st = S.st; if (!v || !st) return;
  if (!v.tipping) v.cashShown = st.cash; // the tin always shows the true cash
  if (S.phase !== 'day' && S.boost > 1 && !S.busy) S.boost = 1;
  // targets for every visible good: cans (alp space), shelf and cellar bench (hut space)
  const tg = {};
  st.cans.forEach((c, i) => { if (!S.hideCans.has(c.uid)) tg[c.uid] = canPos(i); });
  st.ready.forEach((m, i) => { if (!S.hideCans.has(m.uid)) tg[m.uid] = readyPos(i); });
  shelfModel().forEach((it, i) => { if (it) tg[it.uid] = spotPos(i); });
  for (const w of rackModel()) tg[w.uid] = rackPos(w.slot);
  for (const u in v.rec) if (!tg[u]) delete v.rec[u];
  for (const u in tg) {
    const p = tg[u]; let r = v.rec[u];
    if (!r) { const sp = v.spawn[u]; delete v.spawn[u]; r = v.rec[u] = { uid: u, x: sp ? sp[0] : p[0], y: sp ? sp[1] : p[1] - (S.phase === 'title' ? 0 : 0), vx: 0, vy: sp ? -260 : 0, landT: gnow + (sp ? 260 : 0), wig: -1e9 }; }
    if (drag && drag.uid === u && drag.moved) continue;
    const k = 120, damp = 2 * Math.sqrt(k) * .62, n = Math.ceil(dt / .008), h = dt / Math.max(1, n);
    for (let s = 0; s < n; s++) { r.vx += ((p[0] - r.x) * k - r.vx * damp) * h; r.vy += ((p[1] - r.y) * k - r.vy * damp) * h; r.x += r.vx * h; r.y += r.vy * h; }
    if (!isFinite(r.x) || !isFinite(r.y)) { r.x = p[0]; r.y = p[1]; r.vx = r.vy = 0; }
  }
}
function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(DPR * scale, 0, 0, DPR * scale, DPR * offX, DPR * offY);
  if (!S.st) return;
  const Ls = ensureLayers(), st = S.st, v = S.vis;
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .06; ctx.fillStyle = grainPat(ctx); ctx.fillRect(-offX / scale, -offY / scale, W / scale, H / scale); ctx.restore();
  blitLayer(Ls.far, camOff(PARA.far)); blitLayer(Ls.horn, camOff(PARA.horn)); blitLayer(Ls.mid, camOff(PARA.mid)); blitLayer(Ls.hill, camOff(PARA.hill));
  if (S.phase === 'title') { drawFence(st.lv.weide); drawCows(); drawTitle(); return; }
  // the alp
  drawFence(st.lv.weide); drawAlpRack(); drawKettle(); drawGauge();
  drawCows(); drawReady(); drawCans(); if (S.phase !== 'end') drawCart(); drawAlpHops();
  if (S.phase === 'evening' && S.view === 'alp' && !S.sliding) drawGhosts();
  if (S.view === 'alp' || S.sliding) drawChoice();
  if (S.phase === 'end') drawEnd();
  // the hut
  const dyG = GY();
  if (dyG < LH) {
    blitLayer(Ls.ground, dyG);
    ctx.save(); ctx.translate(0, dyG);
    drawHutBuilds(); drawBoard(); drawShelf(); drawDoor(); drawRackBench(); drawBox(); drawChalkTake(); drawCoins(); drawLog();
    drawHops();
    ctx.restore();
  }
  drawHeli(); drawRain();
  if (S.dusk > 0) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .32 * S.dusk; ctx.fillStyle = '#E2BFA4'; ctx.fillRect(-offX / scale, -offY / scale, W / scale, H / scale); ctx.restore(); }
  drawUpArrow(); drawNotes(); drawTin(); drawSlipHud();
  if (drag && drag.uid && drag.moved) drawDragged();
}
function drawHops() {
  const v = S.vis;
  for (let i = v.hops.length - 1; i >= 0; i--) {
    const h = v.hops[i], p = (gnow - h.t) / h.dur; if (p >= 1) { v.hops.splice(i, 1); continue; }
    const x = lerp(h.x0, h.x1, p), y = lerp(h.y0, h.y1, p) - (h.fade ? 0 : Math.sin(p * Math.PI) * 140);
    A.drawSprite(ctx, h.sprite, x, y, { seed: 5, scale: h.s * (1 - p * .5), variant: h.variant, alpha: h.fade ? 1 - p : 1 });
  }
}
function drawDragged() {
  const sprite = drag.kind === 'can' ? 'kanne' : drag.kind === 'mutschli' ? 'mutschli' : 'laib', it = drag.kind === 'wheel' ? (rackModel().concat(shelfModel().filter(Boolean))).find(w => w.uid === drag.uid) : null;
  A.drawSprite(ctx, sprite, drag.x, drag.y + 24, { seed: A.strSeed(drag.uid), scale: 1.08, rot: .04, variant: it ? it.variant : 1 });
}

// ---------------------------------------------------------------- dev state + hooks
function devState(st) {
  S.st = JSON.parse(JSON.stringify(st)); S.seed = st.seed; S.busy = false; S.boost = 1; S.summer = null; S.endWalk = null; S.heli = null; S.sliding = false;
  S.vis = freshVis(); S.hideCows = new Set(); S.hideCans = new Set(); S.dayInfo = { kind: E.kindOf(S.st, S.st.day) };
  S.phase = st.phase; S.view = st.phase === 'dusk' ? 'hut' : 'alp'; S.cam = S.view === 'hut' ? 1 : 0;
  S.door = 1; S.dusk = st.phase === 'dusk' || st.phase === 'evening' ? 1 : 0;
  if (st.phase === 'dusk' || st.phase === 'evening') { const L = E.ladders(S.st); (S.st.lastSales || []).forEach(s => { (S.vis.cross[s.good] = S.vis.cross[s.good] || []).push(-1e9); }); void L; }
  syncCows();
  return true;
}
function act() {
  const st = S.st, ph = S.phase;
  if (S.busy || S.sliding) { S.boost = 4; return 'wait'; }
  if (ph === 'title') { begin(); return 'begin'; }
  if (ph === 'make') {
    if (S.view === 'alp') {
      if (st.kettlePending >= 2 && E.freeSlot(st) >= 0) { make('laib'); return 'laib'; }
      if (st.kettlePending >= 1 && (st.kettleUsed >= E.kettleCap(st) || !st.cans.length)) { make('mutschli'); return 'mutschli'; }
      if (st.kettlePending >= 1 && st.kettleUsed >= E.kettleCap(st)) { make('mutschli'); return 'mutschli'; }
      if (st.ready.length) { sendMutschli(0); return 'send'; }
      if (st.cans.length) { if (st.kettleUsed < E.kettleCap(st)) toKettle(0); else toHut(0); return 'can'; }
      slide('hut'); return 'down';
    }
    const w = st.cellar.find(c => !c.shelved && (c.age >= 8 || (E.freeSlot(st) < 0 && c.age >= 4)));
    if (w) { shelveWheel(w.slot); return 'wheel'; }
    closeDay(); return 'close';
  }
  if (ph === 'dusk') { tip(); return 'tip'; }
  if (ph === 'evening') { for (const id of ['kuh', 'kessi', 'keller', 'huette', 'weide']) if (E.canBuy(st, id).ok) { buy(id); return 'buy'; } nextDay(); return 'next'; }
  if (ph === 'end') { if (S.summer && S.summer.doneT) { restart(); return 'restart'; } return 'wait'; }
  return 'wait';
}
window.__GAME = {
  get S() { return S; }, get phase() { return S.phase; }, get st() { return S.st; }, get view() { return S.view; },
  act, targets, devState, get unrendered() { return S.unrendered; },
  get speed() { return S.speed; }, set speed(x) { S.speed = clamp(+x || 1, .25, 16); },
  get seed() { return S.seed; }, get busy() { return S.busy || S.sliding; },
  begin, toKettle, toHut, sendMutschli, pullCan, make, shelveWheel, unshelve, closeDay, tip, buy, nextDay, slide, restart,
  toScreen: (x, y) => [x * scale + offX, y * scale + offY], layout: () => lay(),
  _dbg: () => ({ waits: waits.length, tws: tws.length, gnow, phase: S.phase, busy: S.busy, sliding: S.sliding, boost: S.boost })
};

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
  if (S.phase === 'dusk' && !S.busy && gnow - S.lastInput > 2500) { const p = ((gnow - S.lastInput - 2500) % 1800) / 1800; wig = p < .25 ? Math.sin(p / .25 * Math.PI * 4) * .05 : 0; }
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
  txt('Allegra', LW - 40, LH - 40, fMono(fs), PAL.ink, { align: 'right' });
  if (S.profile.best) txt('BEST ' + money(S.profile.best), 40, LH - 40 - fs * 1.6, fMono(fs * .85), PAL.ink, { alpha: .7 });
}

// ---------------------------------------------------------------- start after fonts
function start() { if (start.done) return; start.done = true; try { boot(); } catch (e) { console.error(e); setTimeout(() => { throw e; }); } }
try {
  Promise.race([
    Promise.all([document.fonts.load(fHand(40)), document.fonts.load(fMono(20))]).then(() => document.fonts.ready),
    new Promise(r => setTimeout(r, 2500))
  ]).then(start, start);
} catch (e) { start(); }
})();
