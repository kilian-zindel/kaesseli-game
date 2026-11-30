/* Kässeli client: js/core.js
 * Owns: audio guard au(), URL params, fonts, canvas + resize, small utils and pencil lines, the game clock (sleep/tween), state S, layout lay(), camera offsets.
 * Exports (shared classic-script scope): E A PF PAL Q S au fHand fMono txt pline strike arrowTo sleep tween stepClock lay camOff AY GY clamp lerp ease* money
 * Consumes events: none
 */
'use strict';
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
// hand lettering with a capital umlaut: the pen font has no Ä, so it is an A with two pencil dots
function txtA(str, x, y, size, color, o) {
  o = o || {}; const i = str.indexOf('Ä'); if (i < 0) return txt(str, x, y, fHand(size), color, o);
  const s2 = str.replace('Ä', 'A'), f = fHand(size), w = measure(s2, f), x0 = o.align === 'right' ? x - w : o.align === 'center' ? x - w / 2 : x;
  txt(s2, x0, y, f, color, Object.assign({}, o, { align: 'left' }));
  if (o.upto == null || o.upto > 0) { const ax = x0 + measure(s2.slice(0, i), f), aw = measure('A', f); A.dot(ctx, ax + aw * .36, y - size * .74, size * .05, color); A.dot(ctx, ax + aw * .68, y - size * .74, size * .05, color); }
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
    cashShown: S.st ? S.st.cash : 0, ahops: [], madeT: {}, orderT: {}, foldT: {}, missT: {}, tickT: {}, paid: [], tipping: false, take: null, builtT: {}, flash: {}, wig: {}, msg: null, note1: 0, note2: 0 };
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
