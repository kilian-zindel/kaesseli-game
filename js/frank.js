/* Kässeli client: js/frank.js
 * Owns: Frank the black cat (bible v7.1 §E), decorative only: he comes from behind the barn (alp) or the hut, does one thing, goes behind it again,
 *   and is gone for 1 to 3 minutes. Acts: a stroll with a paw lick, sitting beside the store (hut, tail curling), rarely a mouse hunt (alp). Tap: he looks, slow blink, 'mrrp'.
 * Exports (shared classic-script scope): FRANK_S updateFrank drawFrank frankTarget frankTap frankRect frankStart (test hook)
 * Consumes events: none (reads S.view, S.phase, Ätti's position; never blocks a hit target: hit last)
 */
'use strict';
// world coords: alp space on the alp (+ AY() on screen), hut space at the hut (+ GY()); scale .6 on the alp, 1.6 at the hut (the hut view is zoomed in)
const FRANK_SC = { alp: .6, hut: 1.6 }; // v7.1: 1.6x the old 1.0 at the hut (~130 px sitting on screen)
const FRANK_S = { act: null, nextT: null, tapT: -1e9, n: 0 };
// v7.2 (bible §B): he only vanishes behind a real vertical edge that covers him down to his feet, with his feet just above that object's ground line,
// or at a screen edge. keep 1 = visible right of x, -1 = visible left of x.
//   alp: the barn's right corner (ground y 634; only without the oven, which stands in front of that corner), the hay stack's left side
//   (only with 9+ bales, three rows tall at the left column, ground y 660), else the right screen edge along the lane behind the fence (y 576).
//   hut: the right screen edge along the bottom lane (in front of the cash box bench); he sits in front of the store, clear of the chalkboard.
const fHide = { barn: { x: 477, y: 630, keep: 1 }, fenceR: { x: 1600, y: 576, keep: -1 }, hutR: { x: 1600, y: 884, keep: -1 } };
function hayEdge() { const H = lay().alp.hay, b = (A.BALES && A.BALES.w) || 44; return S.st && S.st.hay >= 9 ? { x: H.x - 2 * b * H.s + 4, y: H.y - 4, keep: -1 } : null; }
// the alp side he comes from: the barn corner unless the oven stands in front of it, then the fence lane from the right screen edge
function alpEnter() { return S.st && S.st.lv.ofen ? fHide.fenceR : fHide.barn; }
// the way in / out for an alp edge: [hidden start, first visible point]
function alpWay(e) {
  if (e === fHide.barn) return [[e.x - 40, e.y], [e.x + 36, e.y + 2]];
  if (e === fHide.fenceR) return [[e.x + 50, e.y], [1400, e.y], [958, e.y], [958, 690]]; // along behind the fence, then down left of it and right of the hay
  return [[e.x + 44, e.y], [e.x - 34, e.y]]; // the hay: behind its left side
}
function frankAllowed() {
  const st = S.st; if (!st || S.sliding) return false;
  if (S.tut && st.day === 1) return false; // never on the tutorial's first day
  return S.phase === 'make' || S.phase === 'evening' || S.phase === 'dawn' || S.phase === 'day' || S.phase === 'dusk';
}
// Ätti where Frank sits, or walking there: the alp acts wait
function attiInLane() {
  const a = typeof ATTI_S !== 'undefined' && ATTI_S.alp; if (!a || !attiOn()) return false;
  // v7.2: only where he sits (in front of the Kessi) or the walk-down beside the hay; on the way he just pauses at Ätti's feet
  const near = (x, y) => (x > 520 && x < 760 && y > 680 && y < 800) || (x > 900 && x < 1010 && y > 600 && y < 720);
  return near(a.x, a.y) || a.path.some(p => near(p[0], p[1]));
}
// one act = a list of steps: walk to a point, hold a pose for a time, or a scripted bit (the mouse)
function frankStart(kind, force) { // force (test hook): { out: 'hay' | 'in' }
  const r = k => hsh(FRANK_S.n, k, 7700 + (S.seed || 1) % 997);
  FRANK_S.n++;
  const view = S.view, asked = kind;
  if (!kind) {
    if (view === 'hut') kind = r(1) < .65 ? 'sitHut' : 'strollHut';
    else kind = typeof hensHere === 'function' && hensHere().length && r(9) < .35 ? 'stareHens' : r(1) < .25 ? 'hunt' : 'stroll'; // v8 §E: with hens, 35% he stares at them
  }
  if (kind === 'stareHens' && (view !== 'alp' || !hensHere().length || attiInLane() || S.phase === 'evening' || S.phase === 'night')) kind = asked ? null : r(1) < .25 ? 'hunt' : 'stroll';
  if (!kind) return false;
  if ((kind === 'stroll' || kind === 'hunt') && (view !== 'alp' || attiInLane() || S.phase === 'evening')) return false; // the evening price tags stand in his lane
  if ((kind === 'sitHut' || kind === 'strollHut') && view !== 'hut') return false;
  const he = hayEdge(), Hr = fHide.hutR;
  let steps, x, y, hide;
  if (kind === 'stroll' || kind === 'hunt' || kind === 'stareHens') {
    const inE = alpEnter(), outE = force && force.out ? (force.out === 'hay' && he ? he : inE) : he && r(3) < .6 ? he : inE, wIn = alpWay(inE), wOut = alpWay(outE).slice().reverse();
    x = wIn[0][0]; y = wIn[0][1]; hide = [inE, outE];
    const walkIn = wIn.slice(1).map(p => ({ to: p })), walkOut = wOut.map((p, i) => i === wOut.length - 1 ? { to: p, out: 1 } : { to: p });
    if (kind === 'stareHens') { // v8 §E: he sits at the yard's edge facing left, his head follows the nearest hen, the tail tip flicks; one crouch-wiggle; never a pounce
      const ms = 6000 + r(8) * 4000;
      steps = walkIn.concat([{ to: [468, 752] }, { pose: 'stare', ms: ms * .5, face: -1 }, { pose: 'wiggle', ms: 600, face: -1 }, { pose: 'stare', ms: ms * .5, face: -1 }, { pose: 'sit', ms: 700, face: -1 }], walkOut);
    } else if (kind === 'stroll') {
      const mx = 600 + r(2) * 70;
      steps = walkIn.concat([{ to: [mx, 738] }, { pose: 'sit', ms: 1200 }, { pose: 'lick', ms: 3200 + r(4) * 1500 }, { pose: 'sit', ms: 900 }], walkOut);
    } else {
      const from = he || { x: 830, y: 742 };
      steps = walkIn.concat([{ to: [600, 738] }, { pose: 'sit', ms: 1300, mouse: { from: [from.x - 4, Math.max(from.y + 20, 700)], to: [690, 742] } }, { pose: 'sit', ms: 900, face: 1 },
        { pose: 'crouch', ms: 1500 }, { pounce: [684, 742], ms: 480 }, { pose: 'crouch', ms: 500, caught: true }, { pose: 'sit', ms: 1400, tail: 1 }], walkOut.map(s => Object.assign({ tail: 1 }, s)));
    }
  } else if (kind === 'sitHut') {
    x = Hr.x + 90; y = Hr.y; hide = [Hr, Hr];
    steps = [{ to: [1330, Hr.y] }, { to: [1186, 814] }, { pose: 'sit', ms: 7000 + r(5) * 6000, curl: 1 }, { pose: 'lick', ms: 3000 }, { pose: 'sit', ms: 5000 + r(6) * 5000, curl: 1 }, { to: [1330, Hr.y] }, { to: [Hr.x + 90, Hr.y], out: 1 }];
  } else if (kind === 'strollHut') {
    x = Hr.x + 90; y = Hr.y; hide = [Hr, Hr];
    steps = [{ to: [1330, Hr.y] }, { to: [1030 + r(7) * 90, 830] }, { pose: 'sit', ms: 1000 }, { pose: 'lick', ms: 3500 }, { pose: 'sit', ms: 1500, curl: 1 }, { to: [1330, Hr.y] }, { to: [Hr.x + 90, Hr.y], out: 1 }];
  } else return false;
  FRANK_S.act = { kind, view, x, y, face: x > 800 ? -1 : 1, steps, i: 0, t: gnow, walkT: 0, hide, mouse: null, pause: 0 };
  return true;
}
// v8: he is gone the moment his last step lands behind the edge, in the same update. (Before, the act lived one more frame with its step index
// past the end: frankHide() found no step, so the clip was dropped and he was drawn whole at the hidden point for one frame: the 'Frank flash'.)
function frankGone() { FRANK_S.act = null; FRANK_S.nextT = gnow + 60000 + hsh(FRANK_S.n, 2, 7720) * 120000; } // gone for 1 to 3 minutes
function frankPos() { const a = FRANK_S.act; return a ? [a.x, a.y] : null; }
function updateFrank(dt) {
  if (!S.st) return;
  if (FRANK_S.nextT == null) FRANK_S.nextT = gnow + 25000 + hsh(S.seed || 1, 1, 7710) * 25000;
  let a = FRANK_S.act;
  if (!a) {
    if (gnow < FRANK_S.nextT || !frankAllowed()) return;
    if (!frankStart()) { FRANK_S.nextT = gnow + 8000; return; }
    a = FRANK_S.act;
  }
  if (gnow - FRANK_S.tapT < 1800) return; // he looks at you a moment
  const s = a.steps[a.i];
  if (!s) { frankGone(); return; }
  if (s.to) {
    // he pauses while Ätti crosses close in front of him (alp), then carries on
    if (a.view === 'alp' && typeof ATTI_S !== 'undefined' && ATTI_S.alp && attiOn() && Math.abs(ATTI_S.alp.x - a.x) < 70 && Math.abs(ATTI_S.alp.y - a.y) < 50 && a.pause < 4000) { a.pause += dt * 1000; return; }
    const dx = s.to[0] - a.x, dy = s.to[1] - a.y, d = Math.hypot(dx, dy), v = (a.view === 'hut' ? 120 : 46) * dt * (s.tail ? 1.25 : 1);
    a.walkT += dt * 1000; if (Math.abs(dx) > 1) a.face = dx > 0 ? 1 : -1;
    if (d <= v) { a.x = s.to[0]; a.y = s.to[1]; a.i++; a.t = gnow; a.pause = 0; if (s.out || !a.steps[a.i]) frankGone(); } else { a.x += dx / d * v; a.y += dy / d * v; }
    return;
  }
  if (s.mouse && !a.mouse) { a.mouse = { x: s.mouse.from[0], y: s.mouse.from[1], to: s.mouse.to, t: gnow, f: 0 }; }
  if (a.mouse && !a.mouse.gone) {
    const m = a.mouse, dx = m.to[0] - m.x, dy = m.to[1] - m.y, d = Math.hypot(dx, dy), v = 70 * dt;
    if (d > v) { m.x += dx / d * v; m.y += dy / d * v; m.f += dt * 6; } else { m.x = m.to[0]; m.y = m.to[1]; m.f += dt * 1.5; }
  }
  if (s.face) a.face = s.face;
  if (s.pose === 'stare' || s.pose === 'wiggle') frankWatch(a);
  if (s.pounce) {
    if (!a.p0) a.p0 = [a.x, a.y];
    const p = clamp((gnow - a.t) / s.ms, 0, 1);
    a.x = lerp(a.p0[0], s.pounce[0], p); a.y = lerp(a.p0[1], s.pounce[1], p); a.hop = Math.sin(p * Math.PI) * 26;
    if (p >= 1) { a.hop = 0; if (a.mouse) a.mouse.gone = true; a.i++; a.t = gnow; au('sfx', 'pick'); }
    return;
  }
  if (s.caught && a.mouse) a.mouse.gone = true;
  if (gnow - a.t >= s.ms) { a.i++; a.t = gnow; }
}
// v8 §E: staring: the tail tip flicks every 1.5 to 3 s (seeded); his head turns toward the nearest hen (smoothed; + = down)
function frankWatch(a) {
  if (!a.flickNext || gnow >= a.flickNext) { if (a.flickNext) a.flickT = gnow; a.flicks = (a.flicks || 0) + 1; a.flickNext = gnow + 1500 + hsh(FRANK_S.n, a.flicks, 7730) * 1500; }
  let best = null, bd = 1e9; if (typeof HENS !== 'undefined') for (const k in HENS.by) { const h = HENS.by[k]; if (!h.here) continue; const d = Math.hypot(h.x - a.x, h.y - a.y); if (d < bd) { bd = d; best = h; } }
  const sc = FRANK_SC.alp, hx = a.x - 13 * sc, hy = a.y - 58 * sc, want = best ? clamp(Math.atan2(best.y - 16 - hy, Math.max(20, Math.abs(best.x - hx))), -.3, .4) : .1;
  a.tilt = (a.tilt || 0) + (want - (a.tilt || 0)) * .08;
}
function frankCur() {
  const a = FRANK_S.act; if (!a) return null;
  const s = a.steps[a.i] || {};
  let pose = 'sit', frame = 0, tail = 0;
  if (gnow - FRANK_S.tapT < 1800) pose = 'look';
  else if (s.to) { pose = 'walk'; frame = Math.floor(a.walkT / (a.view === 'hut' ? 150 : 170)) & 3; tail = s.tail ? 1 : 0; }
  else if (s.pounce) pose = 'pounce';
  else if (s.pose) { pose = s.pose; if (pose === 'crouch' || pose === 'wiggle') frame = (gnow - a.t) / 160; if (pose === 'stare') { const ft = gnow - (a.flickT || -1e9); tail = ft < 260 ? Math.sin(ft / 260 * Math.PI) : 0; } if (s.curl) tail = .5 + .5 * Math.sin((gnow - a.t) / 900); if (s.tail) tail = 1; }
  const blink = pose === 'look' ? clamp(1 - Math.abs((gnow - FRANK_S.tapT) - 900) / 350, 0, 1) : (pose === 'sit' && ((gnow / 3700) % 1) < .05 ? 1 : 0);
  return { pose, frame, tail, blink, tilt: pose === 'stare' || pose === 'wiggle' ? a.tilt || 0 : s.tilt };
}
function frankOffset(a) { return a.view === 'alp' ? AY() : GY(); }
function frankRect() {
  const a = FRANK_S.act; if (!a) return null;
  const sc = FRANK_SC[a.view], h = (A.FRANK && A.FRANK.hit) || { x: -40, y: -76, w: 80, h: 78 }, oy = frankOffset(a) - (a.hop || 0) * sc;
  return { x: a.x + h.x * sc, y: a.y + oy + h.y * sc, w: h.w * sc, h: h.h * sc };
}
// v7.2: the alp is drawn back to front; Frank goes in the layer of his feet: 0 behind the fence (y < 584), 1 behind the builds (< 642),
// 2 behind the Kessi (< 652), 3 behind the hay (< 660), 4 in front of all of them. The hut: one layer.
const FRANK_GROUND = [584, 642, 652, 660];
function frankLayer(y) { let k = 0; while (k < FRANK_GROUND.length && y >= FRANK_GROUND[k]) k++; return k; }
// the edge he hides behind right now: the first step (walking out of hiding) and the last two (walking back in)
function frankHide(a) { const s = a.steps[a.i]; return a.i === 0 ? a.hide[0] : s && (s.out || (a.steps[a.i + 1] && a.steps[a.i + 1].out)) ? a.hide[1] : null; }
// drawn in the view pass, in screen space; clipped at the edge he hides behind (the barn corner, the hay, a screen edge)
function drawFrank(view, layer) {
  const a = FRANK_S.act; if (!a || a.view !== view || !A.drawFrank || !a.steps[a.i]) return; // v8: never drawn past his last step (unclipped)
  if (view === 'alp' && layer != null && frankLayer(a.y) !== layer) return;
  const oy = frankOffset(a), sc = FRANK_SC[a.view], c = frankCur();
  ctx.save();
  const hz = frankHide(a);
  if (hz) { ctx.beginPath(); if (hz.keep > 0) ctx.rect(hz.x, -2000, 6000, 6000); else ctx.rect(-2000, -2000, hz.x + 2000, 6000); ctx.clip(); }
  if (a.mouse && !a.mouse.gone && A.drawMouse) A.drawMouse(ctx, a.mouse.x, a.mouse.y + oy, sc * 1.5, { frame: a.mouse.f, facing: a.mouse.to[0] < a.mouse.x ? -1 : 1 });
  A.drawFrank(ctx, a.x, a.y + oy - (a.hop || 0) * sc, sc, { pose: c.pose, frame: c.frame, facing: a.face, tail: c.tail, blink: c.blink, tilt: c.tilt, seed: 7001 });
  ctx.restore();
}
function frankTarget() {
  const a = FRANK_S.act; if (!a || a.view !== S.view || S.sliding) return null;
  const r = frankRect(); return r ? Object.assign({ id: 'frank', kind: 'frank' }, r) : null;
}
function frankTap() {
  const a = FRANK_S.act; if (!a) return false;
  if (gnow - FRANK_S.tapT < 1800) return true;
  FRANK_S.tapT = gnow; au('sfx', 'mrrp');
  return true;
}
