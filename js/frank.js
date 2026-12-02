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
const fHide = { barn: { x: 478, y: 648, keep: 1 }, wall: { x: 742, y: 786, keep: -1 } }; // keep 1 = visible right of x, -1 = visible left of x
function hayEdge() { const H = lay().alp.hay, b = (A.BALES && A.BALES.w) || 44; return S.st && S.st.hay > 0 ? { x: H.x - 2 * b * H.s + 6, y: H.y + 4, keep: -1 } : null; }
function frankAllowed() {
  const st = S.st; if (!st || S.sliding) return false;
  if (S.tut && st.day === 1) return false; // never on the tutorial's first day
  return S.phase === 'make' || S.phase === 'evening' || S.phase === 'dawn' || S.phase === 'day' || S.phase === 'dusk';
}
// Ätti near the alp lane (x 430..860, below y 600) or walking to such a spot: the alp acts wait
function attiInLane() {
  const a = typeof ATTI_S !== 'undefined' && ATTI_S.alp; if (!a || !attiOn()) return false;
  const near = (x, y) => x > 430 && x < 860 && y > 600;
  return near(a.x, a.y) || a.path.some(p => near(p[0], p[1]));
}
// one act = a list of steps: walk to a point, hold a pose for a time, or a scripted bit (the mouse)
function frankStart(kind) {
  const r = k => hsh(FRANK_S.n, k, 7700 + (S.seed || 1) % 997);
  FRANK_S.n++;
  const view = S.view;
  if (!kind) {
    if (view === 'hut') kind = r(1) < .65 ? 'sitHut' : 'strollHut';
    else kind = r(1) < .25 ? 'hunt' : 'stroll';
  }
  if ((kind === 'stroll' || kind === 'hunt') && (view !== 'alp' || attiInLane() || S.phase === 'evening')) return false; // the evening price tags stand in his lane
  if ((kind === 'sitHut' || kind === 'strollHut') && view !== 'hut') return false;
  const B = fHide.barn, Wl = fHide.wall, he = hayEdge();
  let steps, x, y, hide;
  if (kind === 'stroll') {
    const mx = 600 + r(2) * 70, out = he && r(3) < .6 ? he : B;
    x = B.x - 30; y = B.y; hide = [B, out];
    steps = [{ to: [B.x + 40, B.y + 30] }, { to: [mx, 738] }, { pose: 'sit', ms: 1200 }, { pose: 'lick', ms: 3200 + r(4) * 1500 }, { pose: 'sit', ms: 900 },
      { to: out === B ? [B.x + 40, B.y + 30] : [out.x - 30, out.y + 20] }, { to: out === B ? [B.x - 40, B.y] : [out.x + 40, out.y] }];
  } else if (kind === 'hunt') {
    const from = he || { x: 830, y: 742 };
    x = B.x - 30; y = B.y; hide = [B, he || B];
    steps = [{ to: [B.x + 40, B.y + 30] }, { to: [600, 738] }, { pose: 'sit', ms: 1300, mouse: { from: [from.x - 4, Math.max(from.y + 20, 700)], to: [690, 742] } }, { pose: 'sit', ms: 900, face: 1 },
      { pose: 'crouch', ms: 1500 }, { pounce: [684, 742], ms: 480 }, { pose: 'crouch', ms: 500, caught: true }, { pose: 'sit', ms: 1400, tail: 1 },
      { to: [B.x + 40, B.y + 30], tail: 1 }, { to: [B.x - 40, B.y], tail: 1 }];
  } else if (kind === 'sitHut') {
    x = Wl.x + 150; y = Wl.y; hide = [Wl, Wl];
    steps = [{ to: [650, Wl.y + 6] }, { pose: 'sit', ms: 7000 + r(5) * 6000, curl: 1 }, { pose: 'lick', ms: 3000 }, { pose: 'sit', ms: 5000 + r(6) * 5000, curl: 1 }, { to: [Wl.x + 160, Wl.y] }];
  } else if (kind === 'strollHut') {
    x = Wl.x + 150; y = Wl.y; hide = [Wl, Wl];
    steps = [{ to: [560 + r(7) * 60, 800] }, { pose: 'sit', ms: 1000 }, { pose: 'lick', ms: 3500 }, { pose: 'sit', ms: 1500, curl: 1 }, { to: [Wl.x + 160, Wl.y] }];
  } else return false;
  FRANK_S.act = { kind, view, x, y, face: kind.endsWith('Hut') ? -1 : 1, steps, i: 0, t: gnow, walkT: 0, hide, mouse: null, pause: 0 };
  return true;
}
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
  if (!s) { FRANK_S.act = null; FRANK_S.nextT = gnow + 60000 + hsh(FRANK_S.n, 2, 7720) * 120000; return; } // gone for 1 to 3 minutes
  if (s.to) {
    // he pauses while Ätti crosses close in front of him (alp), then carries on
    if (a.view === 'alp' && typeof ATTI_S !== 'undefined' && ATTI_S.alp && attiOn() && Math.abs(ATTI_S.alp.x - a.x) < 70 && Math.abs(ATTI_S.alp.y - a.y) < 50 && a.pause < 4000) { a.pause += dt * 1000; return; }
    const dx = s.to[0] - a.x, dy = s.to[1] - a.y, d = Math.hypot(dx, dy), v = (a.view === 'hut' ? 120 : 46) * dt * (s.tail ? 1.25 : 1);
    a.walkT += dt * 1000; if (Math.abs(dx) > 1) a.face = dx > 0 ? 1 : -1;
    if (d <= v) { a.x = s.to[0]; a.y = s.to[1]; a.i++; a.t = gnow; a.pause = 0; } else { a.x += dx / d * v; a.y += dy / d * v; }
    return;
  }
  if (s.mouse && !a.mouse) { a.mouse = { x: s.mouse.from[0], y: s.mouse.from[1], to: s.mouse.to, t: gnow, f: 0 }; }
  if (a.mouse && !a.mouse.gone) {
    const m = a.mouse, dx = m.to[0] - m.x, dy = m.to[1] - m.y, d = Math.hypot(dx, dy), v = 70 * dt;
    if (d > v) { m.x += dx / d * v; m.y += dy / d * v; m.f += dt * 6; } else { m.x = m.to[0]; m.y = m.to[1]; m.f += dt * 1.5; }
  }
  if (s.face) a.face = s.face;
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
function frankCur() {
  const a = FRANK_S.act; if (!a) return null;
  const s = a.steps[a.i] || {};
  let pose = 'sit', frame = 0, tail = 0;
  if (gnow - FRANK_S.tapT < 1800) pose = 'look';
  else if (s.to) { pose = 'walk'; frame = Math.floor(a.walkT / (a.view === 'hut' ? 150 : 170)) & 3; tail = s.tail ? 1 : 0; }
  else if (s.pounce) pose = 'pounce';
  else if (s.pose) { pose = s.pose; if (pose === 'crouch') frame = (gnow - a.t) / 160; if (s.curl) tail = .5 + .5 * Math.sin((gnow - a.t) / 900); if (s.tail) tail = 1; }
  const blink = pose === 'look' ? clamp(1 - Math.abs((gnow - FRANK_S.tapT) - 900) / 350, 0, 1) : (pose === 'sit' && ((gnow / 3700) % 1) < .05 ? 1 : 0);
  return { pose, frame, tail, blink };
}
function frankOffset(a) { return a.view === 'alp' ? AY() : GY(); }
function frankRect() {
  const a = FRANK_S.act; if (!a) return null;
  const sc = FRANK_SC[a.view], h = (A.FRANK && A.FRANK.hit) || { x: -40, y: -76, w: 80, h: 78 }, oy = frankOffset(a) - (a.hop || 0) * sc;
  return { x: a.x + h.x * sc, y: a.y + oy + h.y * sc, w: h.w * sc, h: h.h * sc };
}
// drawn in the view pass, in screen space; clipped at the edge he hides behind (the barn, the hut wall, the hay)
function drawFrank(view) {
  const a = FRANK_S.act; if (!a || a.view !== view || !A.drawFrank) return;
  const oy = frankOffset(a), sc = FRANK_SC[a.view], c = frankCur();
  ctx.save();
  const hz = (a.i === 0 ? a.hide[0] : a.i >= a.steps.length - 2 ? a.hide[1] : null);
  if (hz) { ctx.beginPath(); if (hz.keep > 0) ctx.rect(hz.x, -2000, 4000, 6000); else ctx.rect(-2000, -2000, hz.x + 2000, 6000); ctx.clip(); }
  if (a.mouse && !a.mouse.gone && A.drawMouse) A.drawMouse(ctx, a.mouse.x, a.mouse.y + oy, sc * 1.5, { frame: a.mouse.f, facing: a.mouse.to[0] < a.mouse.x ? -1 : 1 });
  A.drawFrank(ctx, a.x, a.y + oy - (a.hop || 0) * sc, sc, { pose: c.pose, frame: c.frame, facing: a.face, tail: c.tail, blink: c.blink, seed: 7001 });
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
