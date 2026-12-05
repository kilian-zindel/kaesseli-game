/* Kässeli client: js/hens.js
 * Owns: the hens' life on the alp (bible-v8 §D, §E, §J): Rosa, Fini and Gret wander the yard in front of the barn (v8.2: they only ever walk, to a seeded point, then peck 1..3 times),
 *   keep apart, never stand in a can, hop aside for Ätti, flap and cluck on a tap, look back once at Frank when he stares; at night they walk to the roost by the nest
 *   and sit as pale lumps; at dawn they wake (before the egg pops); a new hen stands on the wagon deck a moment, then walks down into the yard.
 *   Every hen bought tonight waits dashed in her own spot with her own '<name>, tomorrow' (v8.2).
 * Exports (shared classic-script scope): HENS updateHens drawHens drawRoostPale henTargets henTap henPending henWake
 * Consumes events: none (garden.js plays henArrives via henArrive; reads S.st.hens, S.phase, ATTI_S, FRANK_S)
 */
'use strict';
const HENS = { by: {}, wake: false, n: 0 };
const HEN_START = [[262, 740, 1], [346, 728, -1], [414, 748, 1]];
const HEN_WALK = 60, HEN_ROOST = 70, HEN_GAP = 26; // v8.2: no dash, no sprint: one calm walking pace (the roost walk a touch brisker)
// tonight's bought hens: one dashed spot each, in a row to the right of the hen ghost (alp space feet)
const HEN_PEND = [[430, 744], [520, 744], [610, 744]];
const henPendXY = k => HEN_PEND[Math.min(k, HEN_PEND.length - 1)];
function henRnd(s, k) { return hsh((S.seed || 1) % 9973 + HENS.n * 7, k, 6100 + s.idx * 13); }
function henState(h, i) {
  let s = HENS.by[h.name];
  if (!s) { const p = HEN_START[i % 3]; s = HENS.by[h.name] = { name: h.name, idx: i, x: p[0], y: p[1], face: p[2], walk: null, pecks: 0, peckT: 0, nextT: gnow + 600 + i * 900, flapT: -1e9, lookT: -1e9, hopT: -1e9, arrive: null, roost: false }; }
  s.idx = i; return s;
}
function henPending() { const st = S.st; return st ? (st.hens || []).filter(h => h.born > st.day) : []; }
// where a hen may not stand (alp space feet): a can (+6), the dashed hen of the evening buy, Frank while he sits and stares
function henBlocked(x, y, self) {
  const st = S.st, Y = lay().alp.yard;
  if (x < Y.x0 || x > Y.x1 || y < Y.y0 || y > Y.y1) return true;
  const w = canStep().dx;
  for (let i = 0; i < st.cans.length; i++) { const [cx, cy] = canPos(i); if (x > cx - w / 2 - 6 && x < cx + w / 2 + 6 && y > cy - 72 && y < cy + 10) return true; }
  if (S.phase === 'evening' && ghosts('alp').some(g => g.id === 'huhn') && Math.hypot(x - 335, y - 748) < 34) return true;
  if (S.phase === 'evening') { const n = henPending().length; for (let k = 0; k < n; k++) { const p = henPendXY(k); if (Math.hypot(x - p[0], y - p[1]) < 34) return true; } }
  const f = FRANK_S.act; if (f && f.view === 'alp' && Math.hypot(x - f.x, y - f.y) < 50) return true;
  for (const k in HENS.by) { const o = HENS.by[k]; if (o === self || !o.here) continue; const ox = o.walk ? o.walk.x : o.x, oy = o.walk ? o.walk.y : o.y; if (Math.hypot(x - ox, y - oy) < HEN_GAP) return true; }
  return false;
}
// a seeded yard point (8 tries), optionally away from a point (Ätti)
function henPick(s, away) {
  const Y = lay().alp.yard;
  for (let k = 0; k < 8; k++) {
    HENS.n++;
    let x = lerp(Y.x0 + 6, Y.x1 - 6, henRnd(s, 1)), y = lerp(Y.y0 + 2, Y.y1 - 2, henRnd(s, 2));
    if (away && Math.hypot(x - away[0], y - away[1]) < 80) continue;
    if (!away && Math.hypot(x - s.x, y - s.y) < 30) continue;
    if (!henBlocked(x, y, s)) return [x, y];
  }
  return null;
}
function henGo(s, p, speed) { s.walk = { x: p[0], y: p[1], v: speed }; s.pecks = 0; if (Math.abs(p[0] - s.x) > 2) s.face = p[0] > s.x ? 1 : -1; }
function henWake() { HENS.wake = true; for (const k in HENS.by) HENS.by[k].nextT = gnow + 200 + HENS.by[k].idx * 260; }
// a new hen (dawn, henArrives): she stands on the wagon deck a moment, looks round, then walks calmly down into the yard (v8.2: no hop)
const HEN_DECK = [[150, 832], [196, 832], [242, 832]]; // on the wagon's deck planks (stacks stand at y 78 of the 140 px wagon box)
function henArrive(name) {
  const st = S.st, i = (st.hens || []).findIndex(h => h.name === name); if (i < 0) return;
  const s = henState(st.hens[i], i), d = HEN_DECK[i % 3]; s.x = d[0]; s.y = d[1]; s.face = 1; s.walk = null; s.pecks = 0; s.roost = false;
  s.arrive = { t: gnow, to: HEN_START[i % 3] }; s.nextT = gnow + 1e9;
}
function frankStaring() { const a = FRANK_S.act; if (!a || a.kind !== 'stareHens' || a.view !== 'alp') return null; const st = a.steps[a.i]; return st && st.pose === 'stare' ? a : null; }
function updateHens(dt) {
  const st = S.st; if (!st || !st.hens || S.phase === 'title' || S.phase === 'end') return;
  if (S.phase === 'evening') HENS.wake = false;
  const here = hensHere(), night = S.phase === 'night' && !HENS.wake, R = lay().alp.roost;
  for (const k in HENS.by) HENS.by[k].here = false;
  here.forEach((h, i) => { henState(h, i).here = true; });
  // Ätti close: the nearest idle hen hops aside (once per approach)
  const a = typeof ATTI_S !== 'undefined' && ATTI_S.alp && attiOn() ? ATTI_S.alp : null;
  let near = null, nd = 60;
  if (a && !night) here.forEach((h, i) => { const s = henState(h, i), d = Math.hypot(s.x - a.x, s.y - a.y); if (d < nd && !s.walk) { nd = d; near = s; } });
  // Frank stares: the nearest hen stops once and looks back at him
  const fr = frankStaring();
  if (fr && !fr.henLooked) {
    let best = null, bd = 1e9; here.forEach((h, i) => { const s = henState(h, i), d = Math.hypot(s.x - fr.x, s.y - fr.y); if (d < bd) { bd = d; best = s; } });
    if (best) { fr.henLooked = true; best.walk = null; best.pecks = 0; best.lookT = gnow; best.face = fr.x > best.x ? 1 : -1; best.nextT = gnow + 1800; }
  }
  here.forEach((h, i) => {
    const s = henState(h, i);
    if (s.arrive) { const w = gnow - s.arrive.t; if (w < 900) { s.face = w > 420 && w < 680 ? -1 : 1; return; } const to = s.arrive.to; s.arrive = null; henGo(s, to, HEN_WALK); return; } // she looks round, then sets off
    if (night) { // to the roost: walk there, then sit
      const p = R[i % 3];
      if (!s.roost) { const dx = p[0] - s.x, dy = p[1] - s.y, d = Math.hypot(dx, dy), v = HEN_ROOST * dt; s.walk = null; s.pecks = 0;
        if (Math.abs(dx) > 1) s.face = dx > 0 ? 1 : -1;
        if (d <= v) { s.x = p[0]; s.y = p[1]; s.roost = true; s.face = i === 2 ? -1 : 1; } else { s.x += dx / d * v; s.y += dy / d * v; s.going = true; } }
      return;
    }
    if (s.roost) { s.roost = false; s.going = false; const p = henPick(s); if (p) henGo(s, p, HEN_WALK); return; }
    s.going = false;
    if (gnow - s.lookT < 1500) return; // looking back at Frank
    if (s === near && gnow - s.hopT > 2500) { const p = henPick(s, [a.x, a.y]); if (p) { henGo(s, p, HEN_WALK); s.hopT = gnow; } }
    if (s.walk) {
      const dx = s.walk.x - s.x, dy = s.walk.y - s.y, d = Math.hypot(dx, dy), v = s.walk.v * dt;
      if (d <= v) { s.x = s.walk.x; s.y = s.walk.y; s.walk = null; s.pecks = 1 + Math.floor(henRnd(s, 3) * 3); s.peckT = gnow; }
      else { s.x += dx / d * v; s.y += dy / d * v; }
      return;
    }
    if (s.pecks > 0) { if (gnow - s.peckT >= 420) { s.pecks--; s.peckT = gnow; if (!s.pecks) s.nextT = gnow + 2000 + henRnd(s, 4) * 4000; } return; }
    // a can arrived where she stands: off she goes
    if (henBlocked(s.x, s.y, s) && gnow > s.nextT - 1800) { const p = henPick(s); if (p) henGo(s, p, HEN_WALK); return; }
    if (gnow >= s.nextT) { const p = henPick(s); if (p) henGo(s, p, HEN_WALK); else s.nextT = gnow + 1500; }
  });
}
function henPose(s) {
  if (s.roost) return { pose: 'roost', frame: 0 };
  if (gnow - s.flapT < 420) return { pose: 'run', frame: 0 };
  if (s.arrive) return { pose: 'stand', frame: 0 };
  // a walk: the body steady, only the legs change (stand / step every 170 ms)
  if (s.walk) return { pose: Math.floor(gnow / 170) % 2 ? 'step' : 'stand', frame: 0 };
  if (s.going) return { pose: Math.floor(gnow / 170) % 2 ? 'step' : 'stand', frame: 0 };
  if (s.pecks > 0) { const p = gnow - s.peckT; return p < 120 ? { pose: 'peck', frame: 0 } : p < 260 ? { pose: 'peck', frame: 1 } : { pose: 'stand', frame: 0 }; }
  return { pose: 'stand', frame: 0 };
}
function henXY(s) { // only a tap lifts her (the flap); walking never leaves the ground
  const fp = (gnow - s.flapT) / 420;
  return [s.x, s.y - (fp >= 0 && fp < 1 ? Math.sin(fp * Math.PI) * 10 : 0)];
}
// the yard pass (before the wash): every hen here, back to front; each hen bought tonight dashed in her own spot with her own 'Rosa, tomorrow'
function drawHens() {
  const st = S.st, G = A.G8, dy = AY(); if (!G || !st.hens) return;
  const list = hensHere().map((h, i) => henState(h, i)).sort((p, q) => p.y - q.y);
  for (const s of list) { const [x, y] = henXY(s), ps = henPose(s); G.drawHen(ctx, x, y + dy, { look: s.name, pose: ps.pose, frame: ps.frame, facing: s.face }); }
  const pend = henPending();
  if (pend.length && (S.phase === 'evening' || S.phase === 'night')) {
    const a = S.phase === 'night' ? .5 * (1 - clamp(S.wash / .7, 0, 1)) : .5;
    pend.forEach((h, k) => { const p = henPendXY(k); G.drawHenGhost(ctx, p[0], p[1] + dy, a, -1); });
    if (S.phase === 'evening') henTomorrowLabels().forEach(lb => txt(lb.text, lb.x, lb.y + dy, fHand(26), PAL.red, { align: 'left' }));
  }
}
// 'Fini, tomorrow' by her dashed outline, one per hen bought tonight (alp space, left-aligned baseline), placed in turn: each takes the first spot
// clear of Frank, Ätti, the cows, the price tags, every dashed hen and the labels already placed (v8.2: was one label, for the first hen only)
function henTomorrowLabels() {
  const st = S.st, pend = henPending(), boxes = [], out = [];
  const fr = typeof frankRect === 'function' && FRANK_S.act && FRANK_S.act.view === 'alp' ? frankRect() : null; if (fr) boxes.push({ x: fr.x, y: fr.y - AY(), w: fr.w, h: fr.h });
  const a = typeof ATTI_S !== 'undefined' && ATTI_S.alp && attiOn() ? ATTI_S.alp : null; if (a) boxes.push(attiRect(a.x, a.y, ATTI_SCALE.alp));
  cows.forEach(c => boxes.push(cowRect(c.x, c.y, c.s)));
  for (const g of ghosts('alp')) boxes.push(ghostLabel(g).rect);
  boxes.push({ x: 310, y: 714, w: 50, h: 40 }); // the hen ghost
  pend.forEach((h, k) => { const p = henPendXY(k); boxes.push({ x: p[0] - 25, y: p[1] - 34, w: 50, h: 40 }); }); // their dashed outlines
  // the wagon's stakes and deck (screen space = alp space at rest), the oven's three rings, the Kessi's gauge rings, the bake tags
  const W = lay().wagon; boxes.push({ x: W.x + 18 * W.s, y: W.y - 104 * W.s, w: 30 * W.s, h: 104 * W.s }, { x: W.x + 452 * W.s, y: W.y - 104 * W.s, w: 30 * W.s, h: 104 * W.s }, { x: W.x, y: W.y - 72 * W.s, w: 480 * W.s, h: 72 * W.s });
  if (st.lv.ofen && typeof ovenB === 'function') { const B = ovenB(), [ox, oy] = G8().ovenDotPos(B.x, B.y, 1); boxes.push({ x: ox - 44, y: oy - 14, w: 88, h: 28 }); }
  { const K = lay().alp.kettles[0], cap = E.kettleCap(st, 0); boxes.push({ x: K.gauge.x - (cap - 1) * 11 - 12, y: K.gauge.y - 12, w: (cap - 1) * 22 + 24, h: 24 }); }
  if (typeof bakeTargets === 'function') bakeTargets().forEach(t => boxes.push({ x: t.x, y: t.y - AY(), w: t.w, h: t.h }));
  // in turn: under her, a row lower (centred, then starting at her, then ending at her), above her, beside her
  pend.forEach((h, k) => {
    const text = T('cowTomorrow', h.name), w = measure(text, fHand(26)), [px, py] = henPendXY(k);
    const at = (x, y) => ({ text, x, y, rect: { x, y: y - 22, w, h: 28 } });
    const cand = [at(px - w / 2, py + 40), at(px - w / 2, py + 72), at(px - 24, py + 72), at(px + 24 - w, py + 72), at(px - w / 2, py - 42), at(px + 28, py + 8), at(px - 28 - w, py + 8)];
    const ok = c => c.rect.x >= 6 && c.rect.x + c.rect.w <= LW - 6 && !boxes.some(b => rHit(c.rect, b, 2));
    const lb = cand.find(ok) || cand[0];
    boxes.push(lb.rect); out.push(lb);
  });
  return out;
}
function henTomorrowLabel(name) { const k = henPending().findIndex(h => h.name === name); return henTomorrowLabels()[Math.max(0, k)]; }
// after the night wash: the roosting hens once more, pale lumps by the nest (Fini on it reads first)
function drawRoostPale(alpha) {
  const G = A.G8, dy = AY();
  hensHere().forEach((h, i) => { const s = henState(h, i); if (!s.roost) return; ctx.save(); ctx.globalAlpha *= alpha; G.drawHen(ctx, s.x, s.y + dy, { look: s.name, pose: 'roost', facing: s.face }); ctx.restore(); });
}
// hit targets (alp, make | evening): hen<i>, a circle round her body; hit after the cans, before Frank and Ätti
function henTargets() {
  const out = [], dy = AY();
  hensHere().forEach((h, i) => { const s = henState(h, i); if (s.arrive) return; const [x, y] = henXY(s); out.push({ id: 'hen' + i, kind: 'hen', i, cx: x, cy: y - 14 + dy, r: 20 }); });
  return out;
}
// a tap: she flaps and clucks, nothing else
function henTap(i) {
  const h = hensHere()[i]; if (!h) return false;
  const s = henState(h, i); if (gnow - s.flapT < 420) return true;
  s.flapT = gnow; s.walk = null; s.pecks = 0; s.nextT = gnow + 900; au('sfx', 'cluck');
  return true;
}
