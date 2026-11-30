/* Kässeli: game.js. The client. Plays back KRules events with timing; never decides an outcome.
 * Hooks: window.__GAME (see bottom). URL: ?seed=N ?fresh ?dev[&scene=id] ?speed=1..8 ?day=N
 */
'use strict';
(function () {
const R = window.KRules, A = window.KAssets, PF = window.KProfile;
const PAL = A.PAL, hsh = A.hsh, mix = A.mix, gfill = A.gfill, lumpy = A.lumpy, ell = A.ellipsePts, pathOf = A.pathOf;
const T = R.TUNE;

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
  phase: 'boot', st: null, seed: 0, speed: Q.speed, boost: 1, busy: false, cam: 0,
  profile: null, vis: null, dayInfo: null, door: 1, dusk: 0, notesT: {}, gloss: -1,
  unrendered: [], lastInput: 0
};
const VNAME = { wanderer: 'WANDERER', nonna: 'NONNA, LANTSCH', velo: 'VELO', zh: 'ZH', kinder: 'SCHULE', stranger: 'WECHSEL' };
const VSHORT = { wanderer: 'WANDERER', nonna: 'NONNA', velo: 'VELO', zh: 'ZH', kinder: 'SCHULE', stranger: 'BOX' };
const KINDW = { normal: '', rain: 'REGEN', race: 'VELORENNEN', chilbi: 'ÄLPLERCHILBI' };
const GNAME = g => (R.GOODS[g] ? R.GOODS[g].name : g).toUpperCase();

function loadProfile() { try { return PF ? PF.load() : null; } catch (e) { return null; } }
function saveProfile() { try { if (PF && S.profile) PF.save(S.profile); } catch (e) { } }
S.profile = loadProfile() || { best: 0, summers: 0, notesSeen: {}, bestBuilt: [], wanda: false, drawingsEver: 0 };

// visual model: what the player sees, updated by events, re-synced to the engine state between sequences
function freshVis(st) {
  const v = {
    shelf: Array(8).fill(null), basket: [], items: {}, gaps: [], arrows: [], traces: [], ticks: {}, slipMarks: {},
    receipt: null, coins: [], boxnotes: [], chalk: null, cash: st.cash, cashShown: st.cash, drawings: [], signs: st.nails.slice(),
    built: Object.assign({}, st.built), builtT: {}, hops: [], bhop: 0, tipA: 0, kuhSlipT: -1e9, offerT: -1e9, held: -1, hungT: {},
    overflowMsg: null, wanda: !!st.built.kuh && !st.kuhArriving, spots: st.spots
  };
  syncVis(v, st, true);
  for (let i = 0; i < Math.min(4, st.drawings); i++) v.drawings.push({ idx: i, variant: (i % 4) + 1, t: -1e9 });
  return v;
}
function itemRec(v, it) {
  let r = v.items[it.uid];
  if (!r) { r = v.items[it.uid] = { uid: it.uid, good: it.good, level: it.level, x: null, y: null, vx: 0, vy: 0, landT: -1e9, tagT: -1e9, prev: null, wig: -1e9, rot: 0 }; }
  r.good = it.good; r.level = it.level; return r;
}
function syncVis(v, st, snap) {
  v.shelf = st.shelf.map(it => it ? it.uid : null);
  v.basket = st.basket.map(it => it.uid);
  const keep = {};
  st.shelf.forEach(it => { if (it) { itemRec(v, it); keep[it.uid] = 1; } });
  st.basket.forEach(it => { itemRec(v, it); keep[it.uid] = 1; });
  for (const u in v.items) if (!keep[u]) delete v.items[u];
  v.signs = st.nails.slice(); v.spots = st.spots;
  v.cash = st.cash;
  if (snap) { v.cashShown = st.cash; for (const u in v.items) { const p = itemTarget(v, u); if (p) { v.items[u].x = p[0]; v.items[u].y = p[1]; } } }
}

// ---------------------------------------------------------------- layout (one source of truth)
let LY = null;
function lay() {
  if (LY) return LY;
  if (!portrait) {
    const spots = []; for (let i = 0; i < 8; i++) spots.push({ x: 960 + 130 * (i % 4), y: i < 4 ? 430 : 600, w: 130, h: 120 });
    const basket = []; for (let i = 0; i < 8; i++) basket.push({ x: 932 + 72 * i, y: 744, w: 72, h: 100 });
    LY = {
      D: 760, itemS: 1, basketW: 64,
      horn: { x: 560, y: 150, w: 430, h: 250 }, farY: 300, midY: 392, hillTop: 388, lai: [640, 830, 394],
      barn: { x: 300, y: 488, s: 1 }, roadY: 712,
      hut: { x: 738, y: 250, w: 784, roofY: 250, fasciaY: 334, openX: 960, openW: 520, openY: 425, openH: 310, floorY: 742, wallX: 740 },
      spots, basket, basketR: { x: 926, y: 734, w: 588, h: 116 },
      latch: { x: 903, y: 425, w: 57, h: 310 },
      slip: { x: 748, y: 344, w: 150, h: 204 },
      nails: [{ x: 968, y: 339, w: 160, h: 82 }, { x: 1140, y: 339, w: 160, h: 82 }, { x: 1312, y: 339, w: 160, h: 82 }],
      draw: [[796, 566, -.05], [858, 586, .06], [794, 654, .04], [856, 672, -.05]], drawS: .58,
      box: { x: 1536, y: 566, r: 70 }, chalk: { x: 1500, y: 334, w: 96, h: 140 }, tin: { x: 1508, y: 600, w: 82, h: 92 }, pile: [1556, 858],
      receipt: { x: 906, y: 14, w: 400, maxH: 400, fs: 17, lh: 25 },
      bnotes: { x: 1318, y: 14, w: 272, h: 230 },
      offer: [{ x: 30, y: 22, w: 400, h: 118 }, { x: 30, y: 150, w: 400, h: 118 }],
      gion: { x: 448, y: 12, w: 430, h: 120, fs: 36 },
      kuhSlip: { x: 30, y: 282, w: 262, h: 118 },
      cows: [{ name: 'Bella', x: 120, y: 600, s: .82, flip: false }, { name: 'Nora', x: 300, y: 650, s: .9, flip: true },
        { name: 'Wachtel', x: 610, y: 566, s: .72, flip: false }, { name: 'Albula', x: 690, y: 640, s: .86, flip: true, grey: true }],
      wanda: { x: 476, y: 684, s: .8, flip: false },
      builds: {
        huehner: { x: 104, y: 476, w: 120, h: 86, layer: 'hill' }, bienen: { x: 424, y: 500, w: 104, h: 80, layer: 'hill' },
        kuh: { x: 380, y: 530, w: 150, h: 100, layer: 'hill' }, baenkli: { x: 590, y: 772, w: 136, h: 70, layer: 'ground' },
        wegweiser: { x: 430, y: 690, w: 100, h: 130, layer: 'ground' }, brett: { x: 960, y: 600, w: 520, h: 124, layer: 'ground' }
      },
      traces: { x0: 40, x1: 900, y: 792, dy: 20 },
      tally: { x: 40, y: 150, colW: 200, rowH: 46, fs: 40 }
    };
  } else {
    const spots = []; for (let i = 0; i < 8; i++) spots.push({ x: 90 + 180 * (i % 4), y: i < 4 ? 765 : 1125, w: 180, h: 150 });
    const basket = []; for (let i = 0; i < 8; i++) basket.push({ x: 50 + 100 * i, y: 1322, w: 100, h: 150 });
    LY = {
      D: 1050, itemS: 1.34, basketW: 92,
      horn: { x: 590, y: 160, w: 380, h: 210 }, farY: 300, midY: 372, hillTop: 380, lai: [620, 800, 376],
      barn: { x: 310, y: 470, s: .82 }, roadY: 560,
      hut: { x: 28, y: 576, w: 844, roofY: 576, fasciaY: 652, openX: 90, openW: 720, openY: 755, openH: 535, floorY: 1292, wallX: 30 },
      spots, basket, basketR: { x: 40, y: 1310, w: 820, h: 170 },
      latch: { x: 30, y: 755, w: 62, h: 535 },
      slip: { x: 14, y: 1488, w: 300, h: 104, wide: true },
      nails: [{ x: 82, y: 657, w: 238, h: 92 }, { x: 331, y: 657, w: 238, h: 92 }, { x: 580, y: 657, w: 238, h: 92 }],
      draw: [[175, 930, -.05], [345, 934, .05], [515, 929, .03], [685, 935, -.04]], drawS: .9,
      box: { x: 800, y: 470, r: 72 }, chalk: { x: 712, y: 232, w: 176, h: 112 }, tin: { x: 640, y: 470, w: 80, h: 90 }, pile: [820, 548],
      receipt: { x: 110, y: 112, w: 590, maxH: 560, fs: 25, lh: 36 },
      bnotes: { x: 326, y: 1490, w: 560, h: 104 },
      offer: [{ x: 196, y: 108, w: 500, h: 124 }, { x: 196, y: 244, w: 500, h: 124 }],
      gion: { x: 20, y: 10, w: 860, h: 92, fs: 40 },
      kuhSlip: { x: 300, y: 360, w: 300, h: 128 },
      cows: [{ name: 'Bella', x: 120, y: 530, s: .74, flip: false }, { name: 'Nora', x: 420, y: 548, s: .8, flip: true },
        { name: 'Wachtel', x: 560, y: 470, s: .6, flip: false }, { name: 'Albula', x: 250, y: 556, s: .76, flip: true, grey: true }],
      wanda: { x: 600, y: 540, s: .76, flip: false },
      builds: {
        huehner: { x: 70, y: 428, w: 110, h: 78, layer: 'hill' }, bienen: { x: 440, y: 400, w: 96, h: 74, layer: 'hill' },
        kuh: { x: 528, y: 450, w: 140, h: 96, layer: 'hill' }, baenkli: { x: 24, y: 506, w: 130, h: 64, layer: 'ground' },
        wegweiser: { x: 560, y: 442, w: 92, h: 124, layer: 'ground' }, brett: { x: 90, y: 1125, w: 720, h: 154, layer: 'ground' }
      },
      traces: { x0: 20, x1: 700, y: 548, dy: 7 },
      tally: { x: 40, y: 130, colW: 240, rowH: 50, fs: 44 }
    };
  }
  return LY;
}
const PARA = { far: .07, horn: .12, mid: .16, hill: .2, ground: 1 };
const camOff = f => (1 - S.cam) * lay().D * f;
function itemTarget(v, uid) {
  const L = lay(); let i = v.shelf.indexOf(uid);
  if (i >= 0) { const r = L.spots[i]; return [r.x + r.w / 2, r.y + r.h - 2]; }
  i = v.basket.indexOf(uid);
  if (i >= 0) { const r = L.basket[i]; return [r.x + r.w / 2, r.y + r.h - 10]; }
  return null;
}
function itemScale(where, good) {
  const L = lay(), M = A.MANIFEST[good]; if (where === 'shelf') return L.itemS;
  return Math.min(portrait ? 1.15 : 1, L.basketW / M.box[0]);
}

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
function buildRect(id) { return lay().builds[id]; }
function buildDy(id) { return camOff(PARA[buildRect(id).layer]); }
function drawBuilt(id) {
  const r = buildRect(id), dy = buildDy(id), v = S.vis, t = v.builtT[id];
  const p = t ? clamp((gnow - t) / 700, 0, 1) : 1;
  if (id === 'kuh') return; // Wanda is a cow
  const sq = p < 1 ? (1 - easeBack(p)) : 0;
  ctx.save(); ctx.translate(r.x + r.w / 2, r.y + r.h + dy); ctx.scale(1 + sq * .1, Math.max(.05, easeBack(p))); ctx.translate(-r.w / 2, -r.h);
  const c = cached('build-' + id + (portrait ? 'P' : 'L'), r.w, r.h, g => drawBuild(g, id, r.w, r.h));
  ctx.drawImage(c, -8, -8, r.w + 16, r.h + 16); ctx.restore();
}
function ghostVisible(id) {
  const st = S.st, v = S.vis; if (!st || v.built[id]) return false;
  if (id === 'kuh') return !!st.kuhOffered && !st.kuhArriving && !st.built.kuh;
  return true;
}
function drawGhost(id) {
  const r = buildRect(id), dy = buildDy(id), st = S.st, cost = T.cost[id], afford = st.cash >= cost && st.day < T.days;
  const wig = S.vis.ghostWig && S.vis.ghostWig.id === id ? Math.sin((gnow - S.vis.ghostWig.t) / 30) * 4 * Math.max(0, 1 - (gnow - S.vis.ghostWig.t) / 300) : 0;
  ctx.save(); ctx.translate(wig, dy);
  const a = afford ? .75 : .38;
  if (id === 'kuh') {
    const w = lay().wanda; ctx.save(); ctx.globalAlpha = a * .7; dashedCow(w.x, w.y, w.s); ctx.restore();
  } else {
    const pts = ghostShape(id, r);
    pts.forEach((p, i) => pline(p, PAL.ink, 1.6, 300 + i, 1, a, [7, 6]));
  }
  // chalk price
  const fs = portrait ? 40 : 34, px = id === 'kuh' ? lay().wanda.x : r.x + r.w / 2, py = id === 'kuh' ? lay().wanda.y - 80 : (id === 'brett' ? r.y + r.h / 2 + 10 : r.y - 6);
  if (id === 'brett') { const w2 = measure(money(cost), fHand(fs)) + 24; gfill(ctx, rectPts(px - w2 / 2, py - fs * .85, w2, fs * 1.1), PAL.paper, 345, { amp: .8, mottle: false, brush: false }); }
  txt(money(cost), px, py, fHand(fs), PAL.red, { align: 'center', alpha: afford ? 1 : .55 });
  ctx.restore();
}
function ghostShape(id, r) {
  const x = r.x, y = r.y, w = r.w, h = r.h;
  if (id === 'huehner') return [[[x + 10, y + h - 6], [x + 10, y + h * .42], [x + w * .5, y + h * .14], [x + w - 12, y + h * .42], [x + w - 12, y + h - 6]]];
  if (id === 'bienen') return [[[x + 8, y + h - 4], [x + 8, y + h * .3], [x + w - 8, y + h * .3], [x + w - 8, y + h - 4]], [[x, y + h * .34], [x + w * .1, y + h * .08], [x + w * .9, y + h * .08], [x + w, y + h * .34]]];
  if (id === 'baenkli') return [[[x + 6, y + h * .4], [x + w - 6, y + h * .4]], [[x + 10, y + h * .15], [x + w - 10, y + h * .15]], [[x + 22, y + h * .45], [x + 22, y + h]], [[x + w - 22, y + h * .45], [x + w - 22, y + h]]];
  if (id === 'wegweiser') return [[[x + w * .4, y + 6], [x + w * .4, y + h]], [[x + 4, y + 14], [x + w - 18, y + 14], [x + w - 2, y + 30], [x + w - 18, y + 46], [x + 4, y + 46], [x + 4, y + 14]]];
  if (id === 'brett') return [[[x + 2, y + h - 10], [x + w - 2, y + h - 10]], [[x + 2, y + h], [x + w - 2, y + h]]];
  return [];
}
function dashedCow(x, y, s) {
  const pts = [[-60, -40], [-20, -52], [30, -50], [52, -64], [70, -60], [76, -44], [62, -34], [56, -20], [50, -4], [44, -4], [40, -20], [-30, -18], [-36, -2], [-44, -2], [-50, -22], [-62, -30]];
  pline(pts.map(p => [x + p[0] * s, y + p[1] * s]).concat([[x - 60 * s, y - 40 * s]]), PAL.ink, 1.6, 333, 1, 1, [7, 6]);
}

// ---------------------------------------------------------------- cows
let cows = [];
function initCows() {
  const L = lay(); cows = L.cows.map((c, i) => ({ i, name: c.name, grey: !!c.grey, seed: A.strSeed(c.name), head: hsh(i, 1, 9) < .5 ? 1 : 0, ht: 1, tail: 0, ear: 0, next: 0, tailT: -1e9, earT: -1e9, x: c.x, y: c.y, s: c.s, flip: c.flip, look: -1e9 }));
  const w = L.wanda; cows.push({ i: 4, name: 'Wanda', grey: false, wanda: true, seed: A.strSeed('Wanda'), head: 1, ht: 1, tail: 0, ear: 0, next: 0, tailT: -1e9, earT: -1e9, x: w.x, y: w.y, s: w.s, flip: w.flip, look: -1e9 });
}
function wandaShown() { return (S.phase === 'title' && S.profile.wanda) || (S.vis && S.vis.wanda); }
function updateCows(dt) {
  for (const c of cows) {
    if (gnow > c.next) { // seeded idle schedule, 3 to 9 s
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
function cowPos(c) { const dy = camOff(PARA.hill); return [c.x, c.y + dy]; }
function drawCows() {
  const list = cows.filter(c => !c.wanda || wandaShown()).filter(c => !(S.endWalk));
  list.sort((a, b) => a.y - b.y);
  for (const c of list) {
    if (c.wanda && S.heliCow) continue;
    const [x, y] = cowPos(c);
    A.drawSprite(ctx, c.grey ? 'cow-grey' : 'cow', x, y, { seed: c.seed, scale: c.s, flip: c.flip, shadow: true, pose: { head: c.head, tail: c.tail, ear: c.ear, tag: c.wanda } });
  }
}
function cowHit(c) { const [x, y] = cowPos(c); return { cx: x, cy: y - 50 * c.s, r: Math.max(44, 70 * c.s) }; }
function tapCow(i) {
  const c = cows.find(k => k.i === i); if (!c || (c.wanda && !wandaShown())) return false;
  c.look = gnow; c.earT = gnow; c.tailT = gnow + 200; au('sfx', 'cowTap', i); return true;
}

// ---------------------------------------------------------------- Gion's notes (§8)
const GN = {
  g1: 'Shut the door. Come back at dusk.', g2: 'The box. Tip it.', g3: 'Wanderers walk past the dear stuff.',
  g4: "Zürich doesn't trust cheap.", g5: 'Nonna came for the Birnbrot. Leave her one.', g6: 'Nonna tidies toward the door. Always.',
  g7: 'The Velo lot pay tomorrow. They always do.', g8: 'The school kids looked low. Nothing there.',
  g9: 'A drawing on the wall. Wanderers notice.', g10: "Eggs don't keep. The kitchen has them now.",
  g11: 'Ätti wanted a bench there. Since 1987.', g12: 'Strangers leave advice. Pick one for the nail.',
  heli: "That's how we buy cows here.", end: 'Ätti would have said nothing. High praise.'
};
const GLIVE = { g2: 1, heli: 1, end: 1 };
const NT = { q: [], cur: null };
function seen(id) { return !!(S.profile.notesSeen && S.profile.notesSeen[id]); }
function noteWant(id) {
  if (!GN[id] || (!GLIVE[id] && seen(id)) || (id === 'g2' && seen(id))) return;
  if (NT.cur && NT.cur.id === id) return; if (NT.q.some(q => q.id === id)) return;
  NT.q.push({ id });
}
function noteDone(id) {
  NT.q = NT.q.filter(q => q.id !== id);
  if (NT.cur && NT.cur.id === id && !NT.cur.struck) NT.cur.struck = gnow;
}
function updateNotes() {
  const ph = S.phase;
  if (NT.cur && NT.cur.struck && gnow - NT.cur.struck > 2600) NT.cur = null;
  if (NT.cur && !NT.cur.struck && GLIVE[NT.cur.id] && NT.cur.id !== 'g2' && NT.cur.id !== 'end' && gnow - NT.cur.t > 4500) NT.cur.struck = gnow;
  if (NT.cur && !NT.cur.struck && !GLIVE[NT.cur.id] && gnow - NT.cur.t > 6000 && NT.cur.id !== 'g1' && NT.cur.id !== 'g2' && NT.cur.id !== 'g11' && NT.cur.id !== 'g12') NT.cur.struck = gnow;
  if (NT.cur || !NT.q.length) return;
  const ok = ph === 'morning' || ph === 'dusk' || ph === 'evening' || ph === 'heli' || ph === 'end';
  if (!ok || S.busy && ph !== 'heli' && ph !== 'end') return;
  const q = NT.q[0], live = GLIVE[q.id];
  if (!live && gnow - S.lastInput < 1500) return;
  if (q.id === 'g1' && !(ph === 'morning' && S.st.day === 1)) { if (ph !== 'morning') NT.q.shift(); return; }
  if ((q.id === 'g11') && ph !== 'evening') return;
  if (q.id === 'g12' && !(ph === 'evening' && S.st.offer)) { if (ph === 'morning') NT.q.shift(); return; }
  NT.q.shift(); NT.cur = { id: q.id, t: gnow, struck: 0 };
  if (!GLIVE[q.id] || q.id === 'g2') { S.profile.notesSeen[q.id] = true; saveProfile(); }
  au('sfx', 'tag');
}
function noteAnchor(id) {
  const L = lay(), dyG = camOff(1);
  const sp = i => { const r = L.spots[i]; return [r.x + r.w / 2, r.y + 20 + dyG]; };
  switch (id) {
    case 'g1': return [L.latch.x + L.latch.w / 2, L.latch.y + 60];
    case 'g2': case 'g7': return [L.box.x - 30, L.box.y - 70];
    case 'g3': case 'g4': case 'g5': return portrait ? [L.slip.x + 150, L.slip.y] : [L.slip.x + L.slip.w / 2, L.slip.y + 10];
    case 'g6': return sp(0);
    case 'g8': return [L.spots[5].x + 40, L.spots[5].y + 60];
    case 'g9': { const d = L.draw[0]; return [d[0], d[1] + 10]; }
    case 'g10': { const b = L.basket[2]; return [b.x + b.w / 2, b.y + 20]; }
    case 'g11': { const bid = cheapestGhost() || 'baenkli'; const r = buildRect(bid); return [r.x + r.w / 2, r.y + buildDy(bid) + 10]; }
    case 'g12': { const o = L.offer[1]; return [o.x + o.w, o.y + o.h / 2]; }
    case 'heli': { const w = L.wanda; return [w.x, w.y - 70]; }
    default: return null;
  }
}
function drawGion() {
  const N = NT.cur; if (!N) return;
  const L = lay(), g = L.gion, fs = g.fs, font = fHand(fs), lines = wrap(GN[N.id], font, g.w - 20);
  const age = gnow - N.t, up = clamp(age / 900, 0, 1);
  let y = g.y + fs;
  lines.forEach((ln, i) => {
    const u = clamp(up * lines.length - i, 0, 1);
    txt(ln, g.x + 10, y, font, PAL.red, { upto: u, rot: -.012 });
    if (N.struck) strike(g.x + 10, y - fs * .3, measure(ln, font), 900 + i, clamp((gnow - N.struck) / 260, 0, 1));
    y += fs * .95;
  });
  const an = noteAnchor(N.id);
  if (an && up >= 1 && !N.struck) {
    const w0 = Math.min(g.w - 20, Math.max(...lines.map(l => measure(l, font))));
    const sx = clamp(an[0], g.x + 20, g.x + w0), sy = y - fs * .5;
    if (an[1] > sy + 30 && Math.hypot(an[0] - sx, an[1] - sy) < (portrait ? 560 : 700)) arrowTo(sx, sy, an[0], an[1] - 8, 950, clamp((age - 900) / 400, 0, 1));
  }
}
function cheapestGhost() {
  const st = S.st; let best = null;
  for (const id of R.BUILD_IDS) if (ghostVisible(id) && st.cash >= T.cost[id] && (!best || T.cost[id] < T.cost[best])) best = id;
  return best;
}

// ---------------------------------------------------------------- start / runs
function startRun(seed, first) {
  S.seed = seed >>> 0;
  S.st = R.newRun(S.seed, { first: !!first });
  S.vis = freshVis(S.st); S.vis.basket = []; // the basket fills with a little drop at dawn
  S.dayInfo = R.today(S.st); S.door = 1; S.dusk = 0; S.summer = null; S.endWalk = null; S.gloss = -1;
  initCows();
}
function boot() {
  resize(); initCows();
  const first = (S.profile.summers || 0) === 0;
  const seed = Q.seed != null ? Q.seed : first ? T.firstSeed : (Math.floor(hsh(S.profile.summers + 1, 77, 5) * 900000) + 100);
  startRun(seed, first);
  if (Q.day && Q.day > 1) { fastForward(Q.day); S.cam = 1; S.phase = 'morning'; S.vis = freshVis(S.st); }
  else { S.phase = 'title'; S.cam = 0; }
  requestAnimationFrame(frame);
}
// ?day=N: fast-forward with the naive cue policy (dev)
function cueMorning(st) {
  let s = st; const td = R.today(s);
  for (let guard = 0; guard < 20; guard++) {
    const free = []; for (let i = 0; i < s.spots; i++) if (!s.shelf[i]) free.push(i);
    if (!free.length || !s.basket.length) break;
    let bi = 0; if (td.slip.nonna) { const k = s.basket.findIndex(it => it.good === 'birnbrot'); if (k >= 0 && !s.shelf.some(it => it && it.good === 'birnbrot')) bi = k; }
    const r = R.apply(s, { t: 'place', from: { basket: bi }, to: { spot: free[0] } }, { quiet: true }); if (!r.ok) break; s = r.state;
  }
  if (td.slip.zh) { for (let i = s.spots - 1; i >= 0; i--) if (s.shelf[i]) { s = R.apply(s, { t: 'tag', spot: i, level: 2 }, { quiet: true }).state; break; } }
  return s;
}
function cueEvening(st) {
  let s = st;
  if (s.offer) { let k = s.nails.findIndex((n, i) => i < s.nailsOpen && !n); if (k < 0) k = 0; const r = R.apply(s, { t: 'note', pick: 0, nail: k }, { quiet: true }); if (r.ok) s = r.state; }
  const order = R.BUILD_IDS.slice().sort((a, b) => T.cost[a] - T.cost[b]);
  for (const id of order) { const r = R.apply(s, { t: 'build', id }, { quiet: true }); if (r.ok) { s = r.state; break; } }
  return s;
}
function fastForward(day) {
  let s = S.st;
  while (s.day < day && s.phase !== 'end') {
    s = cueMorning(s); s = R.apply(s, { t: 'close' }, { quiet: true }).state; s = cueEvening(s);
    s = R.apply(s, { t: 'next' }, { quiet: true }).state;
  }
  S.st = s; S.dayInfo = R.today(s);
}

// ---------------------------------------------------------------- morning actions (same path for input and hooks)
function canEdit() { return S.phase === 'morning' && !S.busy; }
function place(from, to) {
  if (!canEdit()) return false;
  const res = R.apply(S.st, { t: 'place', from, to });
  if (!res.ok) { refuse(from); return false; }
  S.st = res.state; S.lastInput = gnow;
  for (const e of res.events) playMorningEvent(e);
  syncVis(S.vis, S.st, false);
  if (S.st.day === 1 && S.st.shelf.some(Boolean)) noteWant('g1');
  return true;
}
function refuse(from) {
  const v = S.vis, uid = from.spot != null ? v.shelf[from.spot] : v.basket[from.basket];
  if (uid && v.items[uid]) v.items[uid].wig = gnow;
  au('sfx', 'refuse');
}
function tag(spot, level) {
  if (!canEdit()) return false;
  const it = S.st.shelf[spot]; if (!it) return false;
  if (level == null) level = it.level === 1 ? 2 : it.level === 2 ? 0 : 1;
  const res = R.apply(S.st, { t: 'tag', spot, level });
  if (!res.ok) { refuse({ spot }); return false; }
  S.st = res.state; S.lastInput = gnow;
  for (const e of res.events) playMorningEvent(e);
  syncVis(S.vis, S.st, false);
  // a cow looks up at the noise
  const c = cows[Math.floor(hsh(spot, Math.floor(gnow / 997), 5) * 4)]; if (c) c.look = gnow;
  return true;
}
function playMorningEvent(e) {
  const v = S.vis;
  if (e.type === 'placed') {
    const r = v.items[e.uid] || itemRec(v, { uid: e.uid, good: '?', level: 1 });
    r.landT = gnow; au('sfx', 'drop', r.good);
    if (e.to.spot != null && e.from.basket != null) { r.tagT = gnow; r.prev = null; }
    if (e.swappedUid && v.items[e.swappedUid]) v.items[e.swappedUid].landT = gnow + 60;
  } else if (e.type === 'tagged') {
    const r = v.items[e.uid]; if (r) { r.prev = e.before; r.tagT = gnow; r.landT = gnow; }
    au('sfx', 'tag');
  } else unrendered(e);
}
function unrendered(e) { if (S.unrendered.indexOf(e.type) < 0) S.unrendered.push(e.type); console.warn('unrendered event', e.type); }

// ---------------------------------------------------------------- the day
const beatState = { b: 550 };
async function close() {
  if (!canEdit()) return false;
  const res = R.apply(S.st, { t: 'close' });
  if (!res.ok) return false;
  S.busy = true; S.lastInput = gnow; noteDone('g1'); NT.q = NT.q.filter(q => q.id !== 'g1');
  const before = S.st; S.st = res.state; S.preBasket = before.basket.slice();
  const ev = res.events; let i = 0;
  S.phase = 'day'; S.boost = 1; S.gloss = -1;
  S.vis.slipMarks = {}; S.vis.traces = []; S.vis.gaps = []; S.vis.arrows = []; S.vis.ticks = {}; S.vis.receipt = null; S.vis.boxnotes = []; S.vis.chalk = null;
  S.vis.dayTakes = [];
  au('sfx', 'latch'); au('setMode', 'day');
  if (ev[0] && ev[0].type === 'shut') { au('sfx', 'doorShut'); await tween(600, t => { S.door = 1 - t; }, easeInOut); i = 1; }
  au('horn');
  let b = 550, tb = 400; const step = () => { b = Math.max(180, b * .93); tb = Math.max(180, tb * .93); };
  for (; i < ev.length; i++) {
    const e = ev[i]; if (e.type === 'dusk') break;
    await dayEvent(e, b, tb); if (e.type === 'arrive' || e.type === 'take') step();
  }
  // dusk
  const de = ev[i]; i++;
  au('setMode', 'dusk');
  await tween(900, t => { S.dusk = t; });
  au('sfx', 'doorOpen'); await tween(600, t => { S.door = t; }, easeInOut);
  S.phase = 'dusk'; S.vis.duskExpected = de ? de.expected : 0;
  // gaps draw on, tidy arrows
  for (const g of S.vis.gaps) { g.t = gnow; await sleep(140); }
  for (const a of S.vis.arrows) { a.t = gnow; }
  if (S.vis.arrows.length) { au('sfx', 'tidy'); await sleep(300); }
  // spoils hop off toward the kitchen
  const rest = [];
  for (; i < ev.length; i++) { const e = ev[i]; if (e.type === 'spoil') { spoilHop(e); await sleep(160); } else rest.push(e); }
  S.tipRest = rest; S.duskT = gnow; S.busy = false; S.boost = 1; S.lastInput = gnow;
  setTimeoutG(2500, () => { if (S.phase === 'dusk' && S.duskT && gnow - S.lastInput >= 2400) noteWant('g2'); });
  return true;
}
function setTimeoutG(ms, fn) { sleep(ms).then(fn); }
async function dayEvent(e, b, tb) {
  const v = S.vis;
  switch (e.type) {
    case 'arrive': {
      const sm = v.slipMarks[e.who] || (v.slipMarks[e.who] = { arr: [], skip: [] });
      sm.arr.push(gnow); sm.u = gnow;
      const T0 = { wanderer: 8.67, nonna: 10.25, velo: 12, zh: 14, kinder: 16.33 }[e.who] || 12;
      S.dusk = clamp((T0 - 8) / 12, 0, .7);
      au('sfx', { wanderer: 'gravel', nonna: 'stick', velo: 'bikebell', zh: 'cardoor', kinder: 'scuff' }[e.who] || 'gravel');
      await sleep(b); break;
    }
    case 'take': {
      const uid = v.shelf[e.spot] === e.uid ? e.uid : e.uid;
      const k = v.shelf.indexOf(uid); if (k >= 0) v.shelf[k] = null;
      v.gaps.push({ spot: e.spot, good: e.good, t: -1, who: e.who });
      v.dayTakes.push(e);
      await sleep(tb * .5); break;
    }
    case 'clinkM': {
      for (let c = 0; c < Math.min(6, e.coins); c++) { v.bhop = gnow; if (c === 0) au('sfx', 'clinkMuffled', e.coins); v.clinks = (v.clinks || 0) + 1; await sleep(Math.min(90, tb / Math.max(1, e.coins))); }
      await sleep(tb * .4); break;
    }
    case 'skip': {
      const sm = v.slipMarks[e.who] || (v.slipMarks[e.who] = { arr: [], skip: [] }); sm.skip.push(gnow);
      au('sfx', 'skip');
      if (e.who === 'wanderer' && e.reason === 'dear') noteWant('g3');
      if (e.who === 'zh') noteWant('g4');
      if (e.who === 'nonna' && S.preBasket && S.preBasket.some(it => it.good === 'birnbrot')) noteWant('g5');
      if (e.who === 'kinder' && e.reason === 'noshelf') noteWant('g8');
      await sleep(tb * .5); break;
    }
    case 'leave': {
      itemRec(v, e.item); v.shelf[e.spot] = e.item.uid; const p = itemTarget(v, e.item.uid); const r = v.items[e.item.uid]; r.x = p[0]; r.y = p[1] - 30; r.landT = gnow; r.left = true;
      au('sfx', 'clink'); await sleep(tb * .5); break;
    }
    case 'tidy': {
      for (const [f, t] of e.moves) { const u = v.shelf[f]; v.shelf[t] = u; v.shelf[f] = null; v.arrows.push({ from: f, to: t, t: -1 }); }
      if (e.moves.length) { au('sfx', 'tidy'); noteWant('g6'); }
      await sleep(tb * .5); break;
    }
    case 'trace': {
      v.traces.push({ who: e.who, n: e.n, kind: e.kind, t: gnow, k: v.traces.length });
      await sleep(tb * .5); break;
    }
    case 'drawing': {
      if (e.idx >= 0) { v.drawings = v.drawings.filter(d => d.idx !== e.idx); v.drawings.push({ idx: e.idx, variant: e.variant, t: gnow }); au('sfx', 'pin'); }
      else { v.drawer = (v.drawer || 0) + 1; v.drawerT = gnow; au('sfx', 'note'); }
      noteWant('g9'); await sleep(tb); break;
    }
    default: unrendered(e); await sleep(50);
  }
}
function spoilHop(e) {
  const v = S.vis, uid = e.uid; let p = null;
  if (v.items[uid]) { const r = v.items[uid]; p = [r.x, r.y]; }
  if (!p) { const L = lay(); p = e.where === 'shelf' ? [L.spots[e.spot].x + 65, L.spots[e.spot].y + 110] : [L.basket[0].x + 36, L.basket[0].y + 90]; }
  const k = v.shelf.indexOf(uid); if (k >= 0) v.shelf[k] = null;
  const kb = v.basket.indexOf(uid); if (kb >= 0) v.basket.splice(kb, 1);
  delete v.items[uid];
  const L = lay(); v.hops.push({ good: e.good, x0: p[0], y0: p[1], x1: L.barn.x + 30, y1: L.barn.y - 20, t: gnow, dur: 900, s: e.where === 'shelf' ? L.itemS : .8 });
  au('sfx', 'spoil'); noteWant('g10');
}

// ---------------------------------------------------------------- the tip (the meaningful moment)
async function tip() {
  if (S.phase !== 'dusk' || S.busy) return false;
  S.busy = true; S.lastInput = gnow; S.boost = 1; noteDone('g2');
  const v = S.vis, rest = S.tipRest || []; S.tipRest = [];
  au('sfx', 'tip');
  await tween(320, t => { v.tipA = t; }, easeOut);
  await sleep(200); // a breath
  v.receipt = { lines: [], t: gnow, foot: null, open: 1 };
  let beat = 260, step = 0;
  for (const e of rest) {
    switch (e.type) {
      case 'coin': {
        const kind = e.kind; v.receipt.lines.push(Object.assign({ t: gnow }, e));
        const kindly = kind === 'round' || kind === 'plus1' || kind === 'debt' || (kind === 'drawing' && e.amount > 0) || (kind === 'drawing' && e.amount === 0);
        const n = kind === 'short' ? Math.max(1, Math.min(3, R._coins(e.amount))) : kind === 'drawing' && e.amount === 0 ? 0 : Math.max(1, Math.min(4, R._coins(e.amount)));
        for (let c = 0; c < n; c++) addCoin(kindly && kind !== 'short' ? 'blush' : 'nickel', step * 7 + c);
        if (kind === 'drawing' && e.amount === 0) addCoin('drawing', step);
        au('coin', step, kind); if (kind === 'short') { au('sfx', 'refuse'); noteWant('g7'); }
        if (e.sign) v.ticks[e.sign] = gnow;
        v.cashShownTarget = e.cashAfter;
        step++; await sleep(beat); beat = Math.max(110, beat * .93); break;
      }
      case 'boxnote': {
        v.boxnotes.push({ from: e.from, text: e.text, t: gnow, k: v.boxnotes.length });
        au('sfx', 'note'); await sleep(Math.max(240, beat * 1.4)); break;
      }
      case 'daytotal': {
        await sleep(200);
        v.receipt.foot = { paid: e.paid, expected: e.expected, t: gnow };
        await sleep(300);
        v.chalk = { day: e.day, wd: S.dayInfo.weekday, paid: e.paid, t: gnow };
        au('dayTotal', e.paid, e.expected);
        await sleep(700);
        const c0 = v.cashShown; v.coinsToTin = gnow;
        await tween(700, t => { v.cashShown = Math.round(lerp(c0, e.cash, t)); });
        v.coins = []; v.cash = e.cash; v.cashShown = e.cash;
        await tween(260, t => { v.tipA = 1 - t; });
        break;
      }
      case 'offer': v.offerT = gnow; au('sfx', 'note'); noteWant('g12'); await sleep(300); break;
      case 'kuhoffer': v.kuhSlipT = gnow; au('sfx', 'slip'); await sleep(300); break;
      default: unrendered(e); await sleep(50);
    }
  }
  S.phase = 'evening'; S.busy = false; S.lastInput = gnow; S.eveningT = gnow;
  v.slipFlipT = gnow; au('sfx', 'slip');
  syncVis(v, S.st, false);
  if (cheapestGhost()) noteWant('g11');
  setTimeoutG(1400, () => { if (v.receipt && S.phase === 'evening') v.receipt.foldT = gnow; });
  return true;
}
function addCoin(kind, k) {
  const v = S.vis, L = lay(), [px, py] = L.pile;
  const ang = hsh(k, 3, 17) * Math.PI * 2, rr = 4 + hsh(k, 4, 17) * (portrait ? 30 : 26);
  v.coins.push({ kind, t: gnow, x1: px + Math.cos(ang) * rr * 1.3, y1: py + Math.sin(ang) * rr * .45 - Math.floor(v.coins.length / 6) * 3, k });
}

// ---------------------------------------------------------------- evening actions
function pickNote(i, nail) {
  if (S.phase !== 'evening' || S.busy || !S.st.offer) return false;
  if (nail == null) { nail = S.st.nails.findIndex((n, k) => k < S.st.nailsOpen && !n); if (nail < 0) { S.vis.held = i; S.lastInput = gnow; au('sfx', 'pick'); return 'held'; } }
  const res = R.apply(S.st, { t: 'note', pick: i, nail });
  if (!res.ok) { au('sfx', 'refuse'); return false; }
  S.st = res.state; S.lastInput = gnow; S.vis.held = -1;
  for (const e of res.events) {
    if (e.type === 'hung') { S.vis.signs[e.nail] = e.sign; S.vis.hungT[e.nail] = gnow; au('sfx', 'nail'); noteDone('g12'); }
    else unrendered(e);
  }
  S.vis.signs = S.st.nails.slice();
  return true;
}
function build(id) {
  if (S.phase !== 'evening' || S.busy) return false;
  const res = R.apply(S.st, { t: 'build', id });
  if (!res.ok) { S.vis.ghostWig = { id, t: gnow }; au('sfx', 'refuse'); return false; }
  S.st = res.state; S.lastInput = gnow;
  for (const e of res.events) {
    if (e.type === 'built') {
      if (e.id !== 'kuh') { S.vis.built[e.id] = true; S.vis.builtT[e.id] = gnow; }
      else S.vis.kuhOrdered = gnow;
      S.vis.cash = e.cashAfter; S.vis.cashShown = e.cashAfter; au('sfx', 'build'); noteDone('g11');
    } else unrendered(e);
  }
  return true;
}
async function next() {
  if (S.phase !== 'evening' || S.busy) return false;
  const res = R.apply(S.st, { t: 'next' });
  if (!res.ok) return false;
  S.busy = true; S.lastInput = gnow; S.boost = 1;
  const v = S.vis; S.st = res.state; v.held = -1;
  if (v.receipt) v.receipt.foldT = v.receipt.foldT || gnow;
  for (const e of res.events) {
    switch (e.type) {
      case 'heli': await heliSeq(e); break;
      case 'dawn': await dawn(e); break;
      case 'overflow': {
        const L = lay(), b = L.basket[7];
        for (let k = 0; k < e.n; k++) { v.hops.push({ good: e.good, x0: b.x + 36, y0: b.y + 80, x1: L.barn.x + 30, y1: L.barn.y - 20, t: gnow, dur: 900, s: .8 }); au('sfx', 'overflow'); await sleep(200); }
        v.overflowMsg = { t: gnow, good: e.good, n: e.n }; break;
      }
      case 'summer': await summerSeq(e); break;
      default: unrendered(e);
    }
  }
  if (S.phase !== 'end') { S.phase = 'morning'; syncVis(v, S.st, false); }
  S.busy = false; S.lastInput = gnow;
  return true;
}
async function dawn(e) {
  const v = S.vis;
  S.dayInfo = { day: e.day, weekday: e.weekday, kind: e.kind, slip: e.slip };
  v.slipTearT = gnow; au('sfx', 'slip'); au('setMode', 'morning');
  v.traces = []; v.gaps = []; v.arrows = []; v.ticks = {}; v.boxnotes = []; v.chalk = null; v.receipt = null; v.slipMarks = {}; v.overflowMsg = null;
  v.offerT = -1e9; v.kuhSlipT = -1e9; S.gloss = -1; if (NT.cur && GLIVE[NT.cur.id]) NT.cur = null;
  for (const u in v.items) v.items[u].prev = null, v.items[u].left = false;
  v.built = Object.assign({}, S.st.built); if (S.st.built.kuh) v.wanda = true;
  v.spots = S.st.spots;
  await tween(1000, t => { S.dusk = 1 - t; });
  // the basket refills, one good at a time
  for (const it of e.added) {
    itemRec(v, it); v.basket.push(it.uid); const p = itemTarget(v, it.uid), r = v.items[it.uid]; r.x = p[0]; r.y = p[1] - 160; r.vy = 0; r.landT = gnow + 200;
    au('sfx', 'drop', it.good); await sleep(110);
  }
  await sleep(200);
}

// ---------------------------------------------------------------- Wanda, per Helikopter
async function heliSeq(e) {
  S.phase = 'heli'; const L = lay(), w = L.wanda, v = S.vis;
  au('setMode', 'heli'); au('heli', 'approach');
  v.wanda = false;
  const H = S.heli = { x: LW + 300, y: portrait ? 150 : 120, rope: portrait ? 190 : 200, ang: 0, t0: gnow, rotor: 0, net: 1, tag: e.tag, typed: 0, cowShake: 0 };
  S.heliCow = true;
  const tx = w.x + (A.HELI_HOOK[0] - .5) * 360, hookY = w.y - 105 * w.s - H.rope;
  const sway = (t) => 6 * Math.PI / 180 * Math.exp(-t / 2600) * Math.sin(t / 3000 * Math.PI * 2);
  // approach: crosses in front of the Lenzerhorn
  await tween(3200, t => { H.x = lerp(LW + 300, tx, easeOut(t)); H.y = lerp(portrait ? 120 : 100, hookY - (A.HELI_HOOK[1] - .15) * 150 + 10, easeInOut(t)); H.ang = sway(gnow - H.t0); H.typed = clamp(t * 1.4, 0, 1); });
  au('heli', 'hover');
  const y0 = H.y; await tween(1800, t => { H.y = lerp(y0, hookY - (A.HELI_HOOK[1] - .15) * 150 + H.rope * 0 + 0, t); H.ang = sway(gnow - H.t0) * (1 - t); H.rope = lerp(H.rope, H.rope, t); });
  au('heli', 'set');
  // set down, unhook, she shakes her head once, her bell rings
  v.wanda = true; S.heliCow = false; H.net = 0; H.ang = 0;
  const wc = cows.find(c => c.wanda); if (wc) { wc.ht = 0; wc.look = gnow; wc.earT = gnow; }
  await sleep(500); au('bell', 4); if (wc) wc.earT = gnow;
  await sleep(700);
  noteWant('heli');
  au('heli', 'leave');
  const x1 = H.x, y1 = H.y;
  await tween(2400, t => { H.x = lerp(x1, -420, easeInOut(t)); H.y = lerp(y1, -60, easeInOut(t)); });
  S.heli = null; if (wc) wc.ht = 1;
}
function drawHeli() {
  const H = S.heli; if (!H) return;
  H.rotor += .9;
  const L = lay(), w = L.wanda;
  const hx = H.x - (A.HELI_HOOK[0] - .5) * 360, hy = H.y - .15 * 150 + A.HELI_HOOK[1] * 150;
  if (H.net) {
    // rope and net, Wanda below on a damped pendulum
    const len = H.rope, ex = hx + Math.sin(H.ang) * len, ey = hy + Math.cos(H.ang) * len;
    pline([[hx, hy], [ex, ey]], PAL.ink, 1.6, 501);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(-H.ang);
    A.drawSprite(ctx, 'cow', 0, 105 * w.s, { seed: A.strSeed('Wanda'), scale: w.s, pose: { head: .3, tag: true } });
    // the net: a few stone lines around her belly
    for (let k = -2; k <= 2; k++) pline([[0, 0], [k * 26 * w.s, 70 * w.s]], mix(PAL.stone, PAL.ink, .3), 1.2, 510 + k);
    pline([[-60 * w.s, 72 * w.s], [-20 * w.s, 84 * w.s], [30 * w.s, 84 * w.s], [64 * w.s, 70 * w.s]], mix(PAL.stone, PAL.ink, .3), 1.4, 520);
    ctx.restore();
  }
  A.drawSprite(ctx, 'heli', H.x, H.y, { seed: 77, flip: true, pose: { rotor: H.rotor } });
  // the ear tag number, typed out in mono
  const s = 'CH 120.4471.0083  WANDA', n = Math.floor(s.length * H.typed);
  const fs = portrait ? 30 : 24;
  txt(s.slice(0, n), portrait ? 40 : 60, portrait ? 640 + 0 : 860, fMono(fs), PAL.ink);
}

// ---------------------------------------------------------------- summer end
async function summerSeq(e) {
  S.phase = 'end'; S.summer = Object.assign({ t: gnow, shown: 0, tallyN: 0 }, e);
  const p = S.profile, beat = e.total >= e.par;
  const prevBest = p.best || 0;
  p.summers = (p.summers || 0) + 1;
  if (e.total >= prevBest) { p.best = e.total; p.bestBuilt = R.BUILD_IDS.filter(b => S.st.built[b] && b !== 'kuh'); }
  if (S.st.built.kuh) p.wanda = true;
  p.drawingsEver = (p.drawingsEver || 0) + (S.st.drawings || 0);
  saveProfile();
  S.summer.prevBest = prevBest; S.summer.best = p.best; S.summer.beat = beat;
  au('setMode', 'end'); au('summer', beat);
  S.endWalk = { t: gnow };
  for (let d = 0; d < 12; d++) { S.summer.tallyN = d + 1; au('coin', d, 'exact'); await sleep(300); }
  await sleep(300);
  await tween(1500, t => { S.summer.shown = Math.round(e.total * easeOut(t)); });
  S.summer.markT = gnow; await sleep(800);
  if (beat) noteWant('end');
  S.summer.doneT = gnow;
}
function restart() {
  if (S.phase !== 'end') return false;
  const seed = (Math.floor(hsh(S.seed, S.profile.summers, 91) * 900000) + 100) >>> 0;
  startRun(seed, false); S.phase = 'morning'; S.cam = 1; S.busy = true; NT.cur = null; NT.q = [];
  au('setMode', 'morning');
  const added = S.st.basket.slice(); S.vis.basket = [];
  dawn({ day: 1, weekday: S.dayInfo.weekday, kind: S.dayInfo.kind, slip: S.dayInfo.slip, added }).then(() => { S.busy = false; S.phase = 'morning'; });
  return true;
}

// ---------------------------------------------------------------- title -> hut
async function begin() {
  if (S.phase !== 'title' || S.busy) return false;
  S.busy = true; au('init'); au('setMode', 'morning'); au('sfx', 'slip');
  await tween(1200, t => { S.cam = t; }, easeInOut);
  S.phase = 'morning';
  const added = S.st.basket.slice(); S.vis.basket = [];
  await dawn({ day: S.st.day, weekday: S.dayInfo.weekday, kind: S.dayInfo.kind, slip: S.dayInfo.slip, added: added.filter(it => !S.vis.basket.includes(it.uid)) });
  syncVis(S.vis, S.st, false);
  S.busy = false; S.lastInput = gnow;
  return true;
}

// ---------------------------------------------------------------- targets (one source of truth for hit-testing)
function targets() {
  const L = lay(), st = S.st, v = S.vis, out = [], ph = S.phase;
  if (!st) return out;
  if (ph === 'title') { out.push({ id: 'start', kind: 'start', x: 0, y: 0, w: LW, h: LH }); return out; }
  if (ph === 'heli' || ph === 'day' || ph === 'boot') return out;
  if (ph === 'end') {
    if (S.summer && S.summer.doneT) out.push(Object.assign({ id: 'restart', kind: 'restart' }, slipRect()));
    return out;
  }
  const cowT = () => cows.filter(c => !c.wanda || wandaShown()).slice().sort((a, b) => b.y - a.y).forEach(c => out.push(Object.assign({ id: 'cow' + c.i, kind: 'cow', i: c.i }, cowHit(c))));
  if (ph === 'morning') {
    for (let i = 0; i < st.spots; i++) out.push(Object.assign({ id: 'spot' + i, kind: 'spot', i, item: st.shelf[i] ? st.shelf[i].uid : null }, L.spots[i]));
    for (let i = 0; i < 8; i++) out.push(Object.assign({ id: 'basket' + i, kind: 'basket', i, item: st.basket[i] ? st.basket[i].uid : null }, L.basket[i]));
    out.push(Object.assign({ id: 'latch', kind: 'latch' }, L.latch));
  }
  if (ph === 'evening') {
    if (st.offer && v.held >= 0) for (let k = 0; k < st.nailsOpen; k++) out.push(Object.assign({ id: 'nail' + k, kind: 'nail', k }, L.nails[k]));
    if (st.offer && offerShown()) [0, 1].forEach(i => out.push(Object.assign({ id: 'note' + i, kind: 'note', i }, L.offer[i])));
    if (st.kuhOffered && !st.built.kuh && !st.kuhArriving && st.day < T.days) out.push(Object.assign({ id: 'kuh', kind: 'build', bid: 'kuh' }, L.kuhSlip));
    out.push(Object.assign({ id: 'next', kind: 'next' }, slipRect()));
    out.push({ id: 'box', kind: 'box', cx: L.box.x, cy: L.box.y - 55, r: L.box.r });
    if (st.day < T.days) for (const id of R.BUILD_IDS) if (ghostVisible(id) && id !== 'kuh') {
      const r = buildRect(id), dy = buildDy(id), cx = r.x + r.w / 2, cy = r.y + r.h / 2 + dy, w = Math.max(96, r.w), h = Math.max(96, r.h);
      out.push({ id: 'build-' + id, kind: 'build', bid: id, x: cx - w / 2, y: cy - h / 2, w, h });
    }
  }
  if (ph === 'dusk') out.push({ id: 'box', kind: 'box', cx: L.box.x, cy: L.box.y - 55, r: L.box.r });
  if (ph === 'morning' || ph === 'evening' || ph === 'dusk') {
    for (let k = 0; k < 3; k++) if (st.nails[k] && !(ph === 'evening' && v.held >= 0)) out.push(Object.assign({ id: 'sign' + k, kind: 'sign', k }, L.nails[k]));
    cowT();
  }
  return out;
}
function slipRect() { const s = lay().slip; return { x: s.x, y: s.y, w: s.w, h: s.h }; }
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
  au('init');
  S.lastInput = gnow;
  if (S.phase === 'day' || S.busy && (S.phase === 'dusk' || S.phase === 'evening' || S.phase === 'morning')) { S.boost = 4; return; }
  const t = hitTarget(x, y);
  if (!t) return;
  if ((t.kind === 'spot' || t.kind === 'basket') && t.item) { drag = { t, x0: x, y0: y, x, y, moved: false, uid: t.item }; return; }
  drag = { t, x0: x, y0: y, x, y, moved: false, tap: true };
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
  const L = lay(), from = d.t.kind === 'spot' ? { spot: d.t.i } : { basket: d.t.i };
  let to = null;
  for (let i = 0; i < S.st.spots; i++) { const r = L.spots[i]; if (inRect(x, y, { x: r.x - 8, y: r.y - 10, w: r.w + 16, h: r.h + 20 })) { to = { spot: i }; break; } }
  if (!to && inRect(x, y, L.basketR)) to = { basket: true };
  if (!to || (to.spot != null && from.spot === to.spot) || (to.basket && from.basket != null)) { S.vis.items[d.uid] && (S.vis.items[d.uid].landT = gnow); au('sfx', 'drop'); return; }
  place(from, to);
}
function activate(t) {
  switch (t.kind) {
    case 'start': begin(); break;
    case 'spot': if (t.item) tag(t.i); break;
    case 'basket': if (t.item) { const free = S.st.shelf.findIndex((s, i) => i < S.st.spots && !s); if (free >= 0) place({ basket: t.i }, { spot: free }); else refuse({ basket: t.i }); } break;
    case 'latch': close(); break;
    case 'box': if (S.phase === 'dusk') tip(); else if (S.vis.receipt) { S.vis.receipt.foldT = S.vis.receipt.foldT ? 0 : gnow; } break;
    case 'sign': S.gloss = S.gloss === t.k ? -1 : t.k; au('sfx', 'note'); break;
    case 'cow': tapCow(t.i); break;
    case 'note': pickNote(t.i); break;
    case 'nail': if (S.vis.held >= 0) pickNote(S.vis.held, t.k); break;
    case 'build': build(t.bid); break;
    case 'next': next(); break;
    case 'restart': restart(); break;
  }
}
cv.addEventListener('pointerdown', onDown);
cv.addEventListener('pointermove', onMove);
cv.addEventListener('pointerup', onUp);
cv.addEventListener('pointercancel', () => { drag = null; });
addEventListener('keydown', e => { if (e.key === 'm' || e.key === 'M') au('toggleMute'); });
addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (!document.hidden) au('init'); });

// ---------------------------------------------------------------- update + draw
function frame(t) {
  const dt = Math.min(.05, (t - (last || t)) / 1000); last = t; now = t;
  gnow += dt * 1000 * eff();
  try { stepClock(); update(dt * eff()); draw(); }
  catch (e) { console.error(e); if (!frame.thrown) { frame.thrown = true; setTimeout(() => { throw e; }); } }
  requestAnimationFrame(frame);
}
function update(dt) {
  updateCows(dt); updateNotes();
  const v = S.vis; if (!v) return;
  // items spring to their slots (slight overshoot)
  for (const u in v.items) {
    const r = v.items[u], p = itemTarget(v, u); if (!p) continue;
    if (drag && drag.uid === u && drag.moved) { r.x = drag.x; r.y = drag.y + 30; r.vx = r.vy = 0; continue; }
    if (r.x == null) { r.x = p[0]; r.y = p[1]; }
    const k = 120, damp = 2 * Math.sqrt(k) * .62, n = Math.ceil(dt / .008), h = dt / n;
    for (let s = 0; s < n; s++) { r.vx += ((p[0] - r.x) * k - r.vx * damp) * h; r.vy += ((p[1] - r.y) * k - r.vy * damp) * h; r.x += r.vx * h; r.y += r.vy * h; }
    if (!isFinite(r.x) || !isFinite(r.y)) { r.x = p[0]; r.y = p[1]; r.vx = r.vy = 0; }
  }
  if (v.cashShownTarget != null && S.phase !== 'dusk') v.cashShownTarget = null;
}
function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(DPR * scale, 0, 0, DPR * scale, DPR * offX, DPR * offY);
  if (!S.st) return;
  const Ls = ensureLayers();
  // the page: paper and grain
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .06; ctx.fillStyle = grainPat(ctx); ctx.fillRect(-offX / scale, -offY / scale, W / scale, H / scale); ctx.restore();
  blitLayer(Ls.far, camOff(PARA.far)); blitLayer(Ls.horn, camOff(PARA.horn)); blitLayer(Ls.mid, camOff(PARA.mid)); blitLayer(Ls.hill, camOff(PARA.hill));
  const v = S.vis;
  // builds on the hill + ghosts
  for (const id of ['huehner', 'bienen']) if (v.built[id] || (S.phase === 'title' && S.profile.bestBuilt.includes(id))) drawBuilt(id);
  drawCows();
  drawHops('far');
  if (S.phase === 'title') { drawTitle(); return finishFrame(); }
  blitLayer(Ls.ground, camOff(1));
  const dyG = camOff(1);
  ctx.save(); ctx.translate(0, dyG);
  for (const id of ['baenkli', 'wegweiser']) if (v.built[id]) { ctx.save(); ctx.translate(0, -dyG); drawBuilt(id); ctx.restore(); }
  drawTraces();
  drawHutDynamic();
  ctx.restore();
  // evening: ghosts and stranger notes
  if (S.phase === 'evening') { for (const id of R.BUILD_IDS) if (ghostVisible(id) && S.st.day < T.days) drawGhost(id); drawKuhSlip(); }
  drawHops('near');
  drawHeli();
  drawRain();
  // time of day: one flat multiply over the scene
  if (S.dusk > 0) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .32 * S.dusk; ctx.fillStyle = '#E2BFA4'; ctx.fillRect(-offX / scale, -offY / scale, W / scale, H / scale); ctx.restore(); }
  // paper things over the light
  drawReceipt(); drawBoxNotes(); drawOffer(); drawGloss(); drawOverflowMsg();
  if (S.phase === 'end') drawEnd();
  drawGion();
  if (drag && drag.uid && drag.moved) drawDragged();
  finishFrame();
}
function finishFrame() {
  // letterbox margins are the page too (nothing to cover)
}

// ---- hut, dynamic parts
function drawHutDynamic() {
  const L = lay(), v = S.vis, st = S.st, o = L.hut;
  // bottom shelf plank (brett)
  if (v.built.brett || v.spots > 4) drawBuilt('brett');
  // gaps: dashed outlines of what stood there (after the door opens)
  if (S.door > .5) for (const g of v.gaps) if (g.t > 0) drawGap(g);
  // items on the shelf
  for (let i = 0; i < 8; i++) { const u = v.shelf[i]; if (u && v.items[u] && !(drag && drag.uid === u && drag.moved)) drawItem(v.items[u], 'shelf', i); }
  // tidy arrows
  if (S.door > .5) for (const a of v.arrows) if (a.t > 0) { const f = L.spots[a.from], t2 = L.spots[a.to]; arrowDash(f.x + f.w / 2, f.y + 24, t2.x + t2.w / 2 + 14, t2.y + 24, clamp((gnow - a.t) / 300, 0, 1)); }
  // the door
  drawDoor();
  // drawings on the wall (pinned)
  for (const d of v.drawings) drawPinned(d);
  if (v.drawer) { const d = L.draw[3]; txt('+' + v.drawer, d[0] + 110 * L.drawS * .42, d[1] + 80 * L.drawS - 6, fMono(portrait ? 24 : 16), PAL.ink, { align: 'right', upto: clamp((gnow - (v.drawerT || 0)) / 500, 0, 1) }); }
  // signs on nails
  for (let k = 0; k < 3; k++) drawNail(k);
  // basket
  drawBasket();
  // slip
  drawSlip();
  // Kässeli, coins, tin, chalk
  drawBox(); drawTin(); drawChalk(); drawCoins();
}
function drawItem(r, where, i) {
  const L = lay(), sc = itemScale(where, r.good);
  const land = clamp((gnow - r.landT) / 500, 0, 1), sq = land < 1 ? Math.sin(land * Math.PI) * .06 * (1 - land) * 2 : 0;
  const wig = gnow - r.wig < 300 ? Math.sin((gnow - r.wig) / 30) * 4 : 0;
  const rot = (hsh(A.strSeed(r.uid), 1, 3) - .5) * 2 * Math.PI / 180;
  A.drawSprite(ctx, r.good, r.x + wig, r.y, { seed: A.strSeed(r.uid), scale: sc, squash: sq, rot, shadow: true, shadowW: .9 });
  if (where === 'shelf' && S.phase !== 'title') drawTag(r, i);
}
function drawTag(r, i) {
  const L = lay(), sp = L.spots[i], st = S.st;
  const honigNoTag = (S.vis.signs || []).includes('honig') && r.good === 'honig';
  const fs = portrait ? 44 : 36, tw = portrait ? 92 : 74, th = portrait ? 52 : 44;
  const x = sp.x + 8, y = sp.y + 6;
  // paper tag tied with a thread
  gfill(ctx, [[x, y + 6], [x + tw - 10, y], [x + tw, y + th / 2], [x + tw - 8, y + th], [x + 2, y + th - 2]], mix(PAL.paper, PAL.ochre, .06), A.strSeed(r.uid) + 5, { amp: .8, mottle: false, brush: false });
  if (honigNoTag) { txt('?', x + tw / 2, y + th * .78, fHand(fs), PAL.red, { align: 'center' }); return; }
  const price = R.price({ nails: S.vis.signs }, { good: r.good, level: r.level });
  const up = clamp((gnow - r.tagT) / 350, 0, 1);
  txt(money(price), x + tw / 2, y + th * .8, fHand(fs), PAL.red, { align: 'center', upto: up });
  if (r.prev != null && r.prev !== price) {
    const ps = money(r.prev), pf = fHand(portrait ? 36 : 30), pw = measure(ps, pf), px = x + tw + 6, py = y + th * .62;
    txt(ps, px, py, pf, PAL.red);
    pline(sline(px - 2, py - 5, px + pw + 2, py - 9), PAL.red, 1.6, A.strSeed(r.uid) + 9, up);
  }
}
function drawGap(g) {
  const L = lay(), sp = L.spots[g.spot], M = A.MANIFEST[g.good], s = L.itemS, w = M.box[0] * s, h = M.box[1] * s;
  const x = sp.x + sp.w / 2 - w / 2, y = sp.y + sp.h - 2 - h;
  const up = clamp((gnow - g.t) / 300, 0, 1);
  pline([[x, y + h], [x, y + h * .2], [x + w * .2, y], [x + w * .8, y], [x + w, y + h * .2], [x + w, y + h]], PAL.paper, 1.8, A.strSeed(g.good) + g.spot, up, .85, [6, 6]);
}
function arrowDash(x1, y1, x2, y2, up) {
  pline([[x1, y1], [(x1 + x2) / 2, y1 - 22], [x2, y2]], PAL.paper, 2, 777 + x1, up, .9, [7, 6]);
  if (up >= 1) pline([[x2 + 10, y2 - 10], [x2, y2], [x2 + 12, y2 + 4]], PAL.paper, 2, 778, 1, .9);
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
function drawPinned(d) {
  const L = lay(), p = L.draw[d.idx]; if (!p) return;
  const k = clamp((gnow - d.t) / 400, 0, 1), s = L.drawS * (0.6 + .4 * easeBack(k));
  A.drawSprite(ctx, 'drawing', p[0], p[1], { seed: 600 + d.idx, scale: s, rot: p[2], variant: d.variant });
  A.dot(ctx, p[0], p[1] + 5, 3, PAL.ink);
}
function drawNail(k) {
  const L = lay(), n = L.nails[k], st = S.st, v = S.vis, id = v.signs[k];
  const open = k < st.nailsOpen;
  if (!id) {
    if (!open) return;
    if (S.phase === 'evening' && st.offer) pline([[n.x + 10, n.y + 8], [n.x + n.w - 10, n.y + 8], [n.x + n.w - 10, n.y + n.h - 4], [n.x + 10, n.y + n.h - 4], [n.x + 10, n.y + 8]], PAL.paper, 1.6, 830 + k, 1, v.held >= 0 ? .9 : .45, [6, 6]);
    return;
  }
  const ht = v.hungT[k] || -1e9, sw = gnow - ht < 900 ? Math.sin((gnow - ht) / 900 * Math.PI * 3) * .06 * (1 - (gnow - ht) / 900) : 0;
  ctx.save(); ctx.translate(n.x + n.w / 2, n.y + 4); ctx.rotate(sw + (hsh(k, 2, 9) - .5) * .03); ctx.translate(-(n.x + n.w / 2), -(n.y + 4));
  const sg = R.SIGNS[id];
  if (sg.sticker) {
    const w = n.h * .9; gfill(ctx, rectPts(n.x + n.w / 2 - w / 2, n.y + 6, w, w * .82), PAL.ink, 840 + k, { amp: .5, mottle: false });
    txt('TWINT', n.x + n.w / 2, n.y + 6 + w * .5, fMono(portrait ? 22 : 18), PAL.paper, { align: 'center' });
  } else {
    gfill(ctx, rectPts(n.x + 4, n.y + 8, n.w - 8, n.h - 10), mix(PAL.barn, PAL.paper, .74), 850 + k, { amp: 1 });
    const fs = portrait ? 34 : 28, lines = wrap(sg.text, fHand(fs), n.w - 22);
    const fs2 = lines.length > 2 ? fs * .82 : fs, lines2 = lines.length > 2 ? wrap(sg.text, fHand(fs2), n.w - 22) : lines;
    lines2.forEach((ln, i) => txt(ln, n.x + n.w / 2, n.y + 8 + (n.h - 10) / 2 + (i - (lines2.length - 1) / 2) * fs2 * .9 + fs2 * .3, fHand(fs2), PAL.ink, { align: 'center' }));
  }
  A.dot(ctx, n.x + n.w / 2, n.y + 6, 3, mix(PAL.stone, PAL.paper, .1));
  ctx.restore();
  // a small red tick when the sign changed a payment today
  if (v.ticks[id]) { const tk = clamp((gnow - v.ticks[id]) / 250, 0, 1); pline([[n.x + n.w - 26, n.y + n.h - 20], [n.x + n.w - 18, n.y + n.h - 10], [n.x + n.w - 2, n.y + n.h - 34]], PAL.red, 3, 860 + k, tk); }
}
function drawBasket() {
  const L = lay(), v = S.vis, r = L.basketR;
  // the basket tray: woven timber, flat
  gfill(ctx, [[r.x + 6, r.y + r.h * .5], [r.x + r.w - 6, r.y + r.h * .5], [r.x + r.w - 16, r.y + r.h - 2], [r.x + 16, r.y + r.h - 2]], mix(PAL.barn, PAL.paper, .32), 870, { amp: 1.2 });
  ctx.save(); ctx.globalAlpha = .25; for (let k = 1; k < 4; k++) pline(sline(r.x + 12, r.y + r.h * .5 + k * r.h * .12, r.x + r.w - 12, r.y + r.h * .5 + k * r.h * .12), PAL.barn, 1.2, 871 + k); ctx.restore();
  for (let i = 0; i < v.basket.length; i++) { const u = v.basket[i]; if (v.items[u] && !(drag && drag.uid === u && drag.moved)) drawItem(v.items[u], 'basket', i); }
  // count, printed small: what the basket holds
  if (S.phase === 'morning' && v.basket.length >= T.basketCap) txt('VOLL ' + v.basket.length + '/' + T.basketCap, r.x + r.w - 8, r.y + 14, fMono(portrait ? 22 : 15), PAL.ink, { align: 'right' });
}
function drawDragged() {
  const r = S.vis.items[drag.uid]; if (!r) return;
  A.drawSprite(ctx, r.good, drag.x, drag.y + 30, { seed: A.strSeed(r.uid), scale: lay().itemS * 1.06, rot: .04, shadow: false });
}
function drawHops() { }
function drawHopsAll() {
  const v = S.vis; if (!v) return;
  for (let i = v.hops.length - 1; i >= 0; i--) {
    const h = v.hops[i], p = (gnow - h.t) / h.dur; if (p >= 1) { v.hops.splice(i, 1); continue; }
    const x = lerp(h.x0, h.x1, p), y = lerp(h.y0, h.y1, p) - Math.sin(p * Math.PI) * 140 - Math.abs(Math.sin(p * Math.PI * 3)) * 26;
    A.drawSprite(ctx, h.good, x, y, { seed: 5, scale: h.s * (1 - p * .6) });
  }
}

// ---- traces on the gravel
function drawTraces() {
  const v = S.vis, L = lay(), tr = L.traces, c = mix(PAL.stone, PAL.ink, .22);
  for (const t of v.traces) {
    const up = clamp((gnow - t.t) / 450, 0, 1), k = t.k, y = tr.y + ((k * 7) % 5) * tr.dy * .5 + (hsh(k, 2, 3) - .5) * tr.dy;
    const x0 = tr.x0 + hsh(k, 1, 3) * 60, x1 = tr.x1 - 20 - hsh(k, 3, 3) * 40;
    const span = x1 - x0;
    ctx.save(); ctx.fillStyle = c; ctx.strokeStyle = c;
    if (t.kind === 'boots' || t.kind === 'turnback') {
      const n = 12, back = t.kind === 'turnback';
      for (let i = 0; i < n * up; i++) {
        const f = i / n; let x = x0 + span * (back ? f * .55 : f), yy = y + (i % 2 ? 5 : -5);
        lumpy(ctx, ell(x, yy, 6, 3.4, 10), 900 + k * 31 + i, .8); ctx.fill();
      }
      if (back) for (let i = 0; i < 8 * up; i++) { const f = i / 8; const x = x0 + span * .55 * (1 - f), yy = y + 16 + (i % 2 ? 5 : -5); lumpy(ctx, ell(x, yy, 6, 3.4, 10), 950 + k * 31 + i, .8); ctx.fill(); }
    } else if (t.kind === 'stick') {
      for (let i = 0; i < 16 * up; i++) { const x = x0 + span * i / 16, yy = y - 4 + (i % 2 ? 4 : 0); A.dot(ctx, x, yy, i % 2 ? 2.2 : 4, c); }
    } else if (t.kind === 'tyre') {
      pline(sline(x0, y, x0 + span * up, y - 4), c, 2, 960 + k); pline(sline(x0 + 30, y + 6, x0 + 30 + (span - 30) * up, y + 2), c, 2, 961 + k);
    } else if (t.kind === 'car') {
      const cx = (x0 + x1) / 2, pts = []; for (let i = 0; i <= 20; i++) { const a = Math.PI * (1 + i / 20); pts.push([cx + Math.cos(a) * span * .45, y + 14 + Math.sin(a) * 28]); }
      ctx.restore(); pline(pts, c, 7, 970 + k, up, .9); pline(pts.map(p => [p[0] + 26, p[1] + 8]), c, 7, 971 + k, up, .9); continue;
    } else if (t.kind === 'scuff') {
      for (let i = 0; i < 6 * up; i++) { const x = x1 - 120 + i * 18 + hsh(k, i, 4) * 8, yy = y + (hsh(k, i, 5) - .5) * 14; pline([[x, yy], [x + 9, yy - 3]], c, 3, 980 + k * 7 + i); }
    }
    ctx.restore();
  }
}

// ---- slip on the post
const ICON = {
  boot: (x, y, s) => pline([[x - 6 * s, y - 10 * s], [x - 6 * s, y + 6 * s], [x + 9 * s, y + 6 * s], [x + 9 * s, y + 1 * s], [x + 1 * s, y - 2 * s], [x + 1 * s, y - 10 * s]], PAL.ink, 2, 1),
  stick: (x, y, s) => { pline([[x, y + 9 * s], [x, y - 7 * s], [x + 4 * s, y - 11 * s], [x + 8 * s, y - 7 * s]], PAL.ink, 2, 2); },
  wheel: (x, y, s) => { pline(ell(x, y, 9 * s, 9 * s, 14).concat([[x + 9 * s, y]]), PAL.ink, 2, 3); pline([[x - 7 * s, y], [x + 7 * s, y]], PAL.ink, 1.4, 4); pline([[x, y - 7 * s], [x, y + 7 * s]], PAL.ink, 1.4, 5); },
  plate: (x, y, s) => { pline([[x - 11 * s, y - 6 * s], [x + 11 * s, y - 6 * s], [x + 11 * s, y + 6 * s], [x - 11 * s, y + 6 * s], [x - 11 * s, y - 6 * s]], PAL.ink, 2, 6); A.dot(ctx, x - 6 * s, y, 1.6 * s, PAL.ink); },
  satchel: (x, y, s) => { pline([[x - 9 * s, y - 4 * s], [x + 9 * s, y - 4 * s], [x + 9 * s, y + 9 * s], [x - 9 * s, y + 9 * s], [x - 9 * s, y - 4 * s]], PAL.ink, 2, 7); pline([[x - 5 * s, y - 4 * s], [x - 5 * s, y - 9 * s], [x + 5 * s, y - 9 * s], [x + 5 * s, y - 4 * s]], PAL.ink, 1.6, 8); }
};
const VICON = { wanderer: 'boot', nonna: 'stick', velo: 'wheel', zh: 'plate', kinder: 'satchel' };
function drawSlip() {
  const L = lay(), s = L.slip, v = S.vis, D = S.dayInfo; if (!D) return;
  const tear = clamp((gnow - (v.slipTearT || -1e9)) / 400, 0, 1);
  const rot = portrait ? -.01 : .02;
  ctx.save(); ctx.translate(s.x + s.w / 2, s.y); ctx.rotate(rot); ctx.translate(-s.x - s.w / 2, -s.y);
  ctx.translate(0, (1 - easeBack(tear)) * -16);
  // shadow plane + paper
  ctx.save(); ctx.globalAlpha = .5; ctx.fillStyle = PAL.shade; lumpy(ctx, rectPts(s.x + 5, s.y + 6, s.w, s.h), 1010, 1); ctx.fill(); ctx.restore();
  gfill(ctx, rectPts(s.x, s.y, s.w, s.h), PAL.paper, 1011, { amp: 1.2, blobs: 4 });
  A.dot(ctx, s.x + s.w / 2, s.y + 9, 3.2, mix(PAL.stone, PAL.paper, .1));
  const evening = S.phase === 'evening', end = S.phase === 'end';
  if (evening || end) {
    const fl = clamp((gnow - (v.slipFlipT || -1e9)) / 300, 0, 1);
    const label = end ? 'NÄCHSTER SOMMER >' : (S.st.day >= T.days ? 'ENDE >' : 'MORGEN >');
    const fs = fitFont(label, fMono, portrait ? 34 : 24, s.w - 20);
    if (!end || (S.summer && S.summer.doneT)) txt(label, s.x + s.w / 2, s.y + s.h / 2 + fs * .35, fMono(fs), PAL.ink, { align: 'center', upto: end ? clamp((gnow - S.summer.doneT) / 400, 0, 1) : fl });
    const sub = end ? '' : D.weekday.toUpperCase() + ' ' + D.day + ' DONE';
    if (sub) txt(sub, s.x + s.w / 2, s.y + s.h - 12, fMono(portrait ? 20 : 13), PAL.ink, { align: 'center', alpha: .7 });
    ctx.restore(); return;
  }
  const wide = !!s.wide, fsH = portrait ? 30 : 24, fsR = portrait ? 24 : 15;
  txt(D.weekday.toUpperCase() + ' ' + D.day, s.x + 12, s.y + (wide ? 34 : 38), fMono(fsH), PAL.ink);
  const kw = KINDW[D.kind]; if (kw) { const fk = fitFont(kw, fMono, fsR, s.w - (wide ? 150 : 24)); txt(kw, wide ? s.x + 120 : s.x + 12, wide ? s.y + 34 : s.y + 58, fMono(fk), PAL.ink); }
  // rows
  const who = R.VISIT_ORDER.filter(w => D.slip[w] > 0);
  who.forEach((w, i) => {
    let x, y; if (wide) { x = s.x + 14 + (i % 3) * 96; y = s.y + 64 + Math.floor(i / 3) * 34; } else { x = s.x + 14; y = s.y + 80 + i * 26; }
    const sm = v.slipMarks[w];
    ICON[VICON[w]](x + 8, y - 6, wide ? 1.1 : .85);
    const label = wide ? 'x' + D.slip[w] : VSHORT[w] + ' x' + D.slip[w];
    const lf = fMono(fitFont(label, fMono, fsR, wide ? 70 : s.w - 44));
    txt(label, x + 24, y, lf, PAL.ink);
    if (sm && sm.arr.length) {
      const lw = measure(label, lf);
      pline(sline(x + 22, y + 4, x + 26 + lw, y + 3), PAL.red, 2, 1020 + i, clamp((gnow - sm.u) / 300, 0, 1));
      // one tick per arrival, crossed when they walked past
      sm.arr.forEach((ta, j) => { const tx = x + 30 + lw + j * 7; if (tx < s.x + s.w - 4 && !wide) pline([[tx, y - 10], [tx + 1, y + 2]], PAL.red, 1.6, 1030 + j); });
      if (!wide) sm.skip.forEach((ta, j) => { const tx = x + 30 + lw + j * 7; if (tx < s.x + s.w - 4) pline([[tx - 3, y - 2], [tx + 5, y - 8]], PAL.red, 1.6, 1040 + j); });
    }
  });
  // Chilbi circled on the calendar from day 1
  if (D.day < T.chilbiDay && !wide) {
    const cy = s.y + s.h - 14; txt('CHILBI SO ' + T.chilbiDay, s.x + s.w / 2, cy, fMono(13), PAL.ink, { align: 'center' });
    pline(ell(s.x + s.w / 2, cy - 5, 62, 13, 20).concat([[s.x + s.w / 2 + 64, cy - 8]]), PAL.red, 1.6, 1050);
  } else if (D.day < T.chilbiDay && wide) {
    const cx = s.x + s.w - 64, cy = s.y + 28; txt('CHILBI SO 7', cx, cy, fMono(17), PAL.ink, { align: 'center' }); pline(ell(cx, cy - 6, 66, 16, 20).concat([[cx + 68, cy - 10]]), PAL.red, 1.6, 1050);
  }
  ctx.restore();
}

// ---- Kässeli, tin, chalk, coins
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
function drawTin() {
  const L = lay(), t = L.tin, v = S.vis;
  gfill(ctx, [[t.x + 4, t.y + 10], [t.x + t.w - 4, t.y + 10], [t.x + t.w - 2, t.y + t.h], [t.x + 2, t.y + t.h]], PAL.nickel, 1101, { amp: .8 });
  A.plane(ctx, [[t.x + 4, t.y + 10], [t.x + t.w - 4, t.y + 10], [t.x + t.w - 2, t.y + t.h], [t.x + 2, t.y + t.h]], rectPts(t.x + t.w * .66, t.y, t.w, t.h + 4), mix(PAL.nickel, PAL.ink, .2), 1102);
  gfill(ctx, rectPts(t.x, t.y + 2, t.w, 12), mix(PAL.nickel, PAL.ink, .12), 1103, { amp: .6, mottle: false });
  gfill(ctx, rectPts(t.x + 6, t.y + t.h * .36, t.w - 12, t.h * .44), PAL.paper, 1104, { amp: .6, mottle: false, brush: false });
  const s = money(v.cashShown), fs = fitFont(s, fHand, portrait ? 40 : 34, t.w - 16);
  txt(s, t.x + t.w / 2, t.y + t.h * .36 + t.h * .44 * .78, fHand(fs), PAL.ink, { align: 'center' });
}
function drawChalk() {
  const L = lay(), c = L.chalk, ch = S.vis.chalk; if (!ch) return;
  const up = clamp((gnow - ch.t) / 700, 0, 1), fs = portrait ? 44 : 34;
  if (portrait) { txt(ch.wd.toUpperCase() + ' ' + money(ch.paid), c.x + c.w / 2, c.y + c.h / 2 + fs * .3, fHand(fs), PAL.red, { align: 'center', upto: up }); }
  else { txt(ch.wd.toUpperCase(), c.x + c.w / 2, c.y + 52, fHand(fs), PAL.red, { align: 'center', upto: up * 2 }); txt(money(ch.paid), c.x + c.w / 2, c.y + 104, fHand(fitFont(money(ch.paid), fHand, fs, c.w - 10)), PAL.red, { align: 'center', upto: up * 2 - 1 }); }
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

// ---- receipt (the box's lines), box notes, offer notes, kuh slip, gloss
function receiptGeom() {
  const L = lay(), r = L.receipt, v = S.vis, n = v.receipt ? v.receipt.lines.length + (v.receipt.foot ? 2 : 0) : 0;
  let lh = r.lh; const head = r.lh * 1.4, need = head + n * lh + 16;
  if (need > r.maxH) lh = Math.max(r.lh * .62, (r.maxH - head - 16) / Math.max(1, n));
  const fs = Math.min(r.fs, lh * .78);
  return { x: r.x, y: r.y, w: r.w, lh, fs, head, h: head + n * lh + 16 };
}
function drawReceipt() {
  const v = S.vis, R0 = v.receipt; if (!R0) return;
  const fold = R0.foldT ? clamp((gnow - R0.foldT) / 420, 0, 1) : 0; if (fold >= 1) return;
  const G = receiptGeom(), L = lay();
  ctx.save(); ctx.translate(G.x, G.y); ctx.scale(1, 1 - easeInOut(fold)); ctx.translate(-G.x, -G.y);
  ctx.save(); ctx.globalAlpha = .5; ctx.fillStyle = PAL.shade; lumpy(ctx, rectPts(G.x + 6, G.y + 6, G.w, G.h), 1401, 1); ctx.fill(); ctx.restore();
  gfill(ctx, rectPts(G.x, G.y, G.w, G.h), PAL.paper, 1402, { amp: 1.2, blobs: 5 });
  const D = S.dayInfo;
  txt('KÄSSELI  ' + D.weekday.toUpperCase() + ' ' + D.day, G.x + 14, G.y + G.head * .72, fMono(G.fs), PAL.ink);
  const col1 = G.x + 14, colR = G.x + G.w - 14;
  R0.lines.forEach((ln, i) => {
    const y = G.y + G.head + (i + 1) * G.lh - G.lh * .28, up = clamp((gnow - ln.t) / 200, 0, 1);
    const kindly = ln.kind === 'round' || ln.kind === 'plus1' || ln.kind === 'debt' || (ln.kind === 'drawing');
    const who = ln.kind === 'change' ? 'WECHSEL' : VSHORT[ln.who] || ln.who.toUpperCase();
    const good = ln.kind === 'debt' ? 'FROM YESTERDAY' : ln.kind === 'change' ? 'BACK IN THE TIN' : ln.good ? GNAME(ln.good) : '';
    let paid = ln.kind === 'drawing' && ln.amount === 0 ? 'A DRAWING' : (kindly && ln.kind !== 'debt' ? '+' : '') + money(ln.amount);
    if (kindly) { ctx.fillStyle = PAL.blush; lumpy(ctx, rectPts(colR - measure(paid, fMono(G.fs)) - 8, y - G.fs * .95, measure(paid, fMono(G.fs)) + 14, G.fs * 1.25), 1410 + i, .6); ctx.fill(); }
    txt(who, col1, y, fMono(G.fs), PAL.ink, { upto: up });
    txt(good, col1 + G.fs * 6.2, y, fMono(G.fs * .92), PAL.ink, { upto: up, alpha: ln.kind === 'change' ? .6 : 1 });
    txt(paid, colR, y, fMono(G.fs), PAL.ink, { align: 'right', upto: up, alpha: ln.kind === 'change' ? .6 : 1 });
    if (ln.kind === 'short') txt('fehlt ' + money(ln.missing), colR - measure(paid, fMono(G.fs)) - 14, y + 2, fHand(G.fs * 1.5), PAL.red, { align: 'right', upto: up });
    if (ln.sign) pline([[G.x + 4, y - G.fs * .3], [G.x + 8, y], [G.x + 13, y - G.fs * .8]], PAL.red, 2, 1420 + i, up);
    // a thin pencil line to its gap
    if (ln.spot != null && S.door > .5 && fold === 0) {
      const sp = L.spots[ln.spot], last = i === R0.lines.length - 1;
      pline([[colR + 4, y - 5], [sp.x + sp.w / 2, sp.y + sp.h * .55]], PAL.ink, 1.2, 1430 + i, clamp((gnow - ln.t) / 260, 0, 1), last ? .55 : .16);
    }
  });
  if (R0.foot) {
    const y = G.y + G.head + (R0.lines.length + 1.6) * G.lh, up = clamp((gnow - R0.foot.t) / 300, 0, 1);
    pline(sline(col1, y - G.lh * .9, colR, y - G.lh * .9), PAL.ink, 1, 1450, up, .5);
    txt('TAGS ' + money(R0.foot.expected), col1, y, fMono(G.fs), PAL.ink, { upto: up });
    txt('BOX ' + money(R0.foot.paid), colR, y, fMono(G.fs), PAL.ink, { align: 'right', upto: up });
  }
  ctx.restore();
}
function noteCard(x, y, w, h, seed, rot, color) {
  ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(rot); ctx.translate(-x - w / 2, -y - h / 2);
  ctx.save(); ctx.globalAlpha = .5; ctx.fillStyle = PAL.shade; lumpy(ctx, rectPts(x + 5, y + 5, w, h), seed + 1, 1); ctx.fill(); ctx.restore();
  gfill(ctx, rectPts(x, y, w, h), color || PAL.blush, seed, { amp: 1.2, blobs: 4 });
  A.dot(ctx, x + w / 2, y + 7, 3, PAL.ink);
}
function drawBoxNotes() {
  const v = S.vis; if (!v.boxnotes.length) return;
  const B = lay().bnotes, n = v.boxnotes.length;
  v.boxnotes.forEach((bn, i) => {
    const p = clamp((gnow - bn.t) / 420, 0, 1);
    let w, h, x, y;
    if (portrait) { const cols = Math.min(n, 2); w = (B.w - 10 * (cols - 1)) / cols; h = B.h; x = B.x + (i % 2) * (w + 10) + (i >= 2 ? 16 : 0); y = B.y + (i >= 2 ? -8 * (i - 1) : 0); }
    else { w = B.w; h = Math.min(72, (B.h - 6) / Math.max(1, n) + 18); x = B.x; y = B.y + i * Math.min(78, (B.h - h) / Math.max(1, n - 1) || 0); }
    const L = lay(), bx = L.box.x - 60, by = L.box.y - 40;
    const cx = lerp(bx, x, easeOut(p)), cy = lerp(by, y, easeOut(p)) - Math.sin(p * Math.PI) * 50;
    const rot = (hsh(i, 5, 7) - .5) * .08 + (1 - p) * .5;
    noteCard(cx, cy, w, h, 1500 + i * 7, rot);
    const fs = portrait ? 34 : 28, font = fHand(fitFont(bn.text, fHand, fs, w - 20));
    txt(bn.text, cx + w / 2, cy + h / 2 + fs * .3, font, PAL.ink, { align: 'center', alpha: p > .6 ? 1 : 0 });
    ctx.restore();
  });
}
function drawOffer() {
  const st = S.st, v = S.vis; if (S.phase !== 'evening' || !st.offer || !offerShown()) return;
  const L = lay(), p0 = clamp((gnow - Math.max(v.offerT, v.receipt && v.receipt.foldT ? v.receipt.foldT + 420 : 0)) / 500, 0, 1);
  st.offer.forEach((id, i) => {
    const o = L.offer[i], p = clamp(p0 * 1.4 - i * .3, 0, 1); if (p <= 0) return;
    const lift = v.held === i ? -8 : 0;
    noteCard(o.x, o.y + (1 - easeBack(p)) * -60 + lift, o.w, o.h, 1600 + i * 9, (i ? .012 : -.016) + (1 - p) * .3);
    const sg = R.SIGNS[id], fs = portrait ? 38 : 32, gfs = portrait ? 26 : 21;
    txt(sg.text, o.x + 16, o.y + fs + 6 + lift, fHand(fitFont(sg.text, fHand, fs, o.w - 32)), PAL.ink);
    const gl = wrap(sg.gloss, fHand(gfs), o.w - 32);
    gl.slice(0, 3).forEach((ln, k) => txt(ln, o.x + 16, o.y + fs + 14 + (k + 1) * gfs * .95 + lift, fHand(gfs), PAL.red));
    ctx.restore();
  });
  if (v.held >= 0) txt('which nail?', L.nails[0].x, L.nails[0].y - 8, fHand(portrait ? 34 : 28), PAL.red);
}
function offerShown() { const r = S.vis.receipt; return !r || (r.foldT && gnow - r.foldT > 420); }
function drawKuhSlip() {
  const st = S.st, v = S.vis; if (!(st.kuhOffered && !st.built.kuh && !st.kuhArriving)) return;
  if (st.day >= T.days) return;
  const L = lay(), k = L.kuhSlip, p = clamp((gnow - v.kuhSlipT) / 500, 0, 1), dy = camOff(PARA.hill);
  ctx.save(); ctx.translate(0, (1 - easeBack(p)) * -40);
  ctx.save(); ctx.globalAlpha = .5; ctx.fillStyle = PAL.shade; lumpy(ctx, rectPts(k.x + 5, k.y + 5, k.w, k.h), 1701, 1); ctx.fill(); ctx.restore();
  gfill(ctx, rectPts(k.x, k.y, k.w, k.h), PAL.paper, 1702, { amp: 1, blobs: 3 });
  const fs = portrait ? 19 : 15, lines = ['1 KUH, BRAUNVIEH, "WANDA".', 'LIEFERUNG PER HELIKOPTER.', 'MORGEN 07:30.', money(T.cost.kuh)];
  lines.forEach((ln, i) => txt(ln, k.x + 12, k.y + 24 + i * fs * 1.45, fMono(i === 3 ? fs * 1.3 : fs), PAL.ink));
  if (st.cash >= T.cost.kuh) txt('order', k.x + k.w - 14, k.y + k.h - 14, fHand(portrait ? 36 : 30), PAL.red, { align: 'right' });
  ctx.restore();
}
function drawGloss() {
  if (S.gloss < 0) return; const id = S.vis.signs[S.gloss]; if (!id) return;
  const L = lay(), n = L.nails[S.gloss], sg = R.SIGNS[id], fs = portrait ? 32 : 24, w = portrait ? 380 : 300;
  const lines = wrap(sg.gloss, fHand(fs), w - 24), h = lines.length * fs * .95 + 22;
  const x = clamp(n.x + n.w / 2 - w / 2, 10, LW - w - 10), y = n.y + n.h + 8;
  noteCard(x, y, w, h, 1800 + S.gloss, -.01, PAL.paper);
  lines.forEach((ln, i) => txt(ln, x + 12, y + 14 + (i + 1) * fs * .92, fHand(fs), PAL.red));
  ctx.restore();
}
function drawOverflowMsg() {
  const m = S.vis.overflowMsg; if (!m || S.phase !== 'morning' && S.phase !== 'evening') return;
  const r = lay().basketR; txt('basket full, ' + GNAME(m.good).toLowerCase() + ' to the kitchen', r.x + r.w, r.y - 6, fHand(portrait ? 34 : 26), PAL.red, { align: 'right', upto: clamp((gnow - m.t) / 500, 0, 1) });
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

// ---- summer end
function drawEnd() {
  const E = S.summer; if (!E) return;
  const L = lay(), tl = L.tally, fs = tl.fs, wd = T.weekdays;
  // the procession: cows walk down the road past the hut, single file
  const w = S.endWalk;
  if (w) {
    const herd = cows.filter(c => !c.wanda || S.vis.wanda), el = gnow - w.t, speed = portrait ? .07 : .1, roadY = portrait ? 590 : 880;
    herd.forEach((c, k) => {
      const x = -140 + el * speed - k * (portrait ? 150 : 190); if (x < -200 || x > LW + 200) return;
      A.drawSprite(ctx, c.grey ? 'cow-grey' : 'cow', x, roadY + (k % 2) * 6, { seed: c.seed, scale: (portrait ? .62 : .78), shadow: true, pose: { step: el / 900 + k * .3, head: .1, tag: c.wanda, flower: c.name === 'Bella' } });
    });
  }
  // 12 chalk totals
  const days = E.days || [];
  noteCard(tl.x - 16, tl.y - 16, tl.colW * 2 + 40, tl.rowH * 6 + 190, 2200, -.008, PAL.paper); ctx.restore();
  for (let d = 0; d < Math.min(E.tallyN, 12); d++) {
    const col = d < 6 ? 0 : 1, row = d % 6, x = tl.x + col * tl.colW, y = tl.y + 20 + (row + 1) * tl.rowH * .9;
    txt(wd[d].toUpperCase() + ' ' + money(days[d] || 0), x, y, fHand(fs * .8), PAL.red, { upto: 1 });
  }
  const yT = tl.y + 20 + 7 * tl.rowH * .9 + 6;
  if (E.shown || E.markT) txt('Sommer ' + money(E.shown), tl.x, yT, fHand(fs * 1.1), PAL.red);
  if (E.markT) {
    const up = clamp((gnow - E.markT) / 600, 0, 1);
    txt('Ätti, 1987: ' + money(E.par), tl.x, yT + fs * 1.0, fHand(fs * .8), PAL.red, { upto: up });
    txt('Best: ' + money(E.best), tl.x + tl.colW + 20, yT + fs * 1.0, fHand(fs * .8), PAL.red, { upto: up });
  }
  if (E.unpaidDebt > 0 && E.markT) {
    const x = tl.x + tl.colW * 2 + 50, y = tl.y + 30, w2 = portrait ? 280 : 260, h2 = portrait ? 120 : 104;
    noteCard(x, y, w2, h2, 2300, .04);
    txt('POSTKARTE', x + 14, y + 26, fMono(portrait ? 18 : 14), PAL.ink);
    txt('Rest folgt. Versprochen. R.', x + 14, y + 60, fHand(fitFont('Rest folgt. Versprochen. R.', fHand, portrait ? 32 : 28, w2 - 28)), PAL.ink);
    txt(money(E.unpaidDebt), x + w2 - 14, y + h2 - 14, fHand(portrait ? 32 : 28), PAL.ink, { align: 'right' });
    ctx.restore();
  }
}

// ---------------------------------------------------------------- hops are drawn after the hut
const _drawHutDynamic = drawHutDynamic;

// ---------------------------------------------------------------- dev state + hooks
function devState(st, opts) {
  opts = opts || {};
  S.st = st; S.seed = st.seed; S.busy = false; S.boost = 1; S.summer = null; S.endWalk = null; S.heli = null; S.heliCow = false; S.gloss = -1;
  NT.cur = null; NT.q = [];
  S.vis = freshVis(st); S.dayInfo = R.today(st); S.cam = 1;
  S.phase = st.phase === 'evening' ? 'evening' : st.phase === 'end' ? 'end' : 'morning';
  S.door = 1; S.dusk = S.phase === 'evening' ? 1 : 0;
  if (S.phase === 'evening') { S.vis.offerT = gnow - 1000; S.vis.kuhSlipT = gnow - 1000; }
  initCows();
  return true;
}
function act() {
  const st = S.st, ph = S.phase;
  if (S.busy) { S.boost = 4; return 'wait'; }
  if (ph === 'title') { begin(); return 'begin'; }
  if (ph === 'morning') {
    const ms = cueMorning(st);
    // replay the cue plan through the real action functions
    const td = R.today(st);
    for (let i = 0; i < st.spots; i++) if (!st.shelf[i] && st.basket.length) {
      let bi = 0; if (td.slip.nonna) { const k = S.st.basket.findIndex(it => it.good === 'birnbrot'); if (k >= 0 && !S.st.shelf.some(it => it && it.good === 'birnbrot')) bi = k; }
      if (S.st.basket.length) place({ basket: bi }, { spot: i });
    }
    if (td.slip.zh && !S.st.shelf.some(it => it && it.level === 2)) { for (let i = S.st.spots - 1; i >= 0; i--) if (S.st.shelf[i]) { tag(i, 2); break; } }
    close(); return 'close';
  }
  if (ph === 'dusk') { tip(); return 'tip'; }
  if (ph === 'evening') {
    if (st.offer) { let k = st.nails.findIndex((n, i) => i < st.nailsOpen && !n); if (k < 0) k = 0; pickNote(0, k); return 'note'; }
    const order = R.BUILD_IDS.slice().sort((a, b) => T.cost[a] - T.cost[b]);
    if (st.kuhOffered && !st.built.kuh && st.cash >= T.cost.kuh && st.day < T.days) { build('kuh'); return 'build'; }
    for (const id of order) if (id !== 'kuh' && !st.built[id] && st.cash >= T.cost[id] && st.day < T.days) { build(id); return 'build'; }
    next(); return 'next';
  }
  if (ph === 'end') { if (S.summer && S.summer.doneT) { restart(); return 'restart'; } return 'wait'; }
  return 'wait';
}
window.__GAME = {
  get S() { return S; }, get phase() { return S.phase; }, get st() { return S.st; },
  act, targets, devState, get unrendered() { return S.unrendered; },
  get speed() { return S.speed; }, set speed(v) { S.speed = clamp(+v || 1, .25, 16); },
  get seed() { return S.seed; },
  place, tag, close, tip, pickNote, build, next, tapCow, begin, restart,
  toScreen: (x, y) => [x * scale + offX, y * scale + offY], layout: () => lay(), get busy() { return S.busy; },
  notes: () => ({ cur: NT.cur && NT.cur.id, q: NT.q.map(q => q.id) }), noteWant
};

// hops (spoil, overflow) draw over everything in the hut
const _origDrawHops = drawHops;
drawHops = function (which) { if (which === 'near') drawHopsAll(); };

// ---------------------------------------------------------------- start after fonts
function start() { if (start.done) return; start.done = true; try { boot(); } catch (e) { console.error(e); setTimeout(() => { throw e; }); } }
try {
  Promise.race([
    Promise.all([document.fonts.load(fHand(40)), document.fonts.load(fMono(20))]).then(() => document.fonts.ready),
    new Promise(r => setTimeout(r, 2500))
  ]).then(start, start);
} catch (e) { start(); }
})();
