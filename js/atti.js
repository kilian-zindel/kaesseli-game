/* Kässeli client: js/atti.js
 * Owns: Ätti on the farm after the tutorial (bible v6 §E): a slow stroll between a few spots on the current view, stops and looks (cows on the alp,
 *   the shelf at the hut), never on the chalk board, steps aside when you drag near him. Tap him: he tips his hat and says one line (4 s):
 *   a nudge about the current state if there is one, else a tip from the pool. Non-essential: he never blocks a game target (hit last).
 * Exports (shared classic-script scope): ATTI_S updateAtti drawAtti attiTarget attiTap attiStepAside attiLine
 * Consumes events: none (reads S.st)
 */
'use strict';
// spots in view space (alp: moves with the hill; hut: with the ground); look = facing while he stands there
const ATTI_SPOTS = {
  alp: [{ x: 890, y: 690, look: 1 }, { x: 975, y: 625, look: 1 }, { x: 1010, y: 735, look: 1 }, { x: 1575, y: 705, look: -1 }],
  hut: [{ x: 585, y: 872, look: 1 }, { x: 760, y: 860, look: 1 }, { x: 1010, y: 874, look: 1 }, { x: 1270, y: 866, look: -1 }]
};
const ATTI_SCALE = { alp: .72, hut: .8 };
const ATTI_S = { alp: null, hut: null, tipT: -1e9, line: null, lineT: -1e9, pool: 0 };
function attiOn() { return !S.tut && S.st && S.phase !== 'title' && S.phase !== 'end' && S.phase !== 'boot' && S.phase !== 'night'; }
function attiInit(view) {
  const sp = ATTI_SPOTS[view], k = Math.floor(hsh(S.seed || 1, view === 'alp' ? 1 : 2, 71) * sp.length);
  return { x: sp[k].x, y: sp[k].y, spot: k, to: null, face: sp[k].look, wait: 2500 + hsh(S.seed || 1, 3, 71) * 3000, walkT: 0 };
}
function attiPick(a, view, avoid) {
  const sp = ATTI_SPOTS[view]; let k = a.spot;
  if (avoid) { let best = -1; sp.forEach((s, i) => { const d = Math.hypot(s.x - avoid[0], s.y - avoid[1]); if (d > best) { best = d; k = i; } }); }
  else for (let g = 0; g < 6 && k === a.spot; g++) k = Math.floor(Math.random() * sp.length);
  a.to = k; a.face = sp[k].x >= a.x ? 1 : -1;
}
function updateAtti(dt) {
  if (!attiOn()) return;
  for (const view of ['alp', 'hut']) {
    const a = ATTI_S[view] || (ATTI_S[view] = attiInit(view));
    if (gnow - ATTI_S.tipT < 900 && view === S.view) continue; // he stands still while tipping his hat
    if (a.to == null) { a.wait -= dt * 1000; if (a.wait <= 0) attiPick(a, view); continue; }
    const t = ATTI_SPOTS[view][a.to], dx = t.x - a.x, dy = t.y - a.y, d = Math.hypot(dx, dy), v = (a.fast ? 120 : 40) * dt;
    a.walkT += dt * 1000;
    if (d <= v) { a.x = t.x; a.y = t.y; a.spot = a.to; a.to = null; a.fast = false; a.face = t.look; a.wait = 3000 + Math.random() * 4000; }
    else { a.x += dx / d * v; a.y += dy / d * v; }
  }
}
function attiScreen(view) { const a = ATTI_S[view]; if (!a) return null; return { x: a.x, y: a.y + (view === 'alp' ? AY() : GY()), s: ATTI_SCALE[view] }; }
// drawn inside the view pass: alp in screen space (we add AY), hut inside translate(0, GY)
function drawAtti(view) {
  if (!attiOn() || S.view !== view && !S.sliding) return;
  const a = ATTI_S[view]; if (!a) return;
  const y = a.y + (view === 'alp' ? AY() : 0), s = ATTI_SCALE[view], tp = (gnow - ATTI_S.tipT) / 900;
  let pose = 'stand', frame = 0;
  if (view === S.view && tp >= 0 && tp < 1) { pose = 'tip'; frame = [0, 1, 2, 3, 3, 2, 1, 0][Math.min(7, Math.floor(tp * 8))]; }
  else if (a.to != null) { pose = 'walk'; frame = Math.floor(a.walkT / 140) & 3; }
  if (A.drawAtti) A.drawAtti(ctx, a.x, y, s, { pose, frame, facing: a.face });
  else gfill(ctx, rectPts(a.x - 20 * s, y - 150 * s, 40 * s, 150 * s), mix(PAL.barn, PAL.ink, .3), 6200, { amp: .6, mottle: false });
  // his line: a small pencil note over his head for 4 s
  if (ATTI_S.line && view === S.view && now - ATTI_S.lineT < 4000) { // 4 s of real time, whatever the game speed
    const ln = ATTI_S.line, f = fHand(30), w = Math.min(560, measure(ln.replace('Ä', 'A'), f) + 36), nx = clamp(a.x - w / 2, 10, LW - w - 10), ny = y - 160 * s - 64;
    const fade = clamp((4000 - (now - ATTI_S.lineT)) / 400, 0, 1);
    ctx.save(); ctx.globalAlpha *= fade;
    noteCard(nx, ny, w, 52, 6300, -.01, PAL.paper);
    txtA(ln, nx + w / 2, ny + 36, fitFont(ln.replace('Ä', 'A'), fHand, 30, w - 24), PAL.ink, { align: 'center', upto: clamp((now - ATTI_S.lineT) / 500, 0, 1) });
    ctx.restore(); ctx.restore();
  }
}
function attiTarget() {
  if (!attiOn() || S.busy || S.sliding) return null;
  const p = attiScreen(S.view); if (!p) return null;
  const h = (A.ATTI && A.ATTI.hit) || { x: -34, y: -160, w: 68, h: 160 };
  return { id: 'atti', kind: 'atti', x: p.x + h.x * p.s, y: p.y + h.y * p.s, w: h.w * p.s, h: h.h * p.s };
}
// the line: a nudge about now, else the next tip from the pool
function attiLine() {
  const st = S.st, ph = S.phase, open = E.openOrders(st).filter(o => o.due - st.day <= 1).sort((a, b) => a.due - b.due)[0];
  if (open && (ph === 'dawn' || ph === 'make')) {
    const miss = open.items.find(it => !it.uid);
    if (miss) return T('a_due', open.buyer, GOODN(miss.good)) + ' ' + (open.due === st.day ? T('a_dueToday') : T('a_dueTomorrow'));
  }
  if (ph === 'make' && S.view === 'alp') {
    if (st.cans.length && st.kettles[0].used < E.kettleCap(st, 0)) return T('a_kessi');
    if (E.freeSlot(st) < 0) return T('a_kellerFull');
    if (st.cans.length) return T('a_cans');
  }
  if (ph === 'make' && S.view === 'hut' && !st.shelf.length && st.wagon.length) return T('a_shelf');
  const heu = E.heuPer(st.day) * st.cows.length;
  if ((ph === 'make' || ph === 'dawn') && st.cash < heu * 2) return T('a_heu', money(heu));
  const pool = T('a_tips'); return pool[(ATTI_S.pool++) % pool.length];
}
function attiTap() {
  if (!attiOn()) return false;
  if (gnow - ATTI_S.tipT < 900) return true;
  ATTI_S.tipT = gnow; ATTI_S.line = attiLine(); ATTI_S.lineT = now + 300;
  const a = ATTI_S[S.view]; if (a) { a.to = null; a.wait = 5000; }
  au('sfx', 'attiHum');
  return true;
}
// a drag starts near him: he steps aside, a little quicker
function attiStepAside(x, y) {
  if (!attiOn()) return;
  const a = ATTI_S[S.view], p = attiScreen(S.view); if (!a || !p) return;
  if (Math.hypot(x - p.x, y - (p.y - 70 * p.s)) < 220) { attiPick(a, S.view, [x, y - (S.view === 'alp' ? AY() : GY())]); a.fast = true; }
}
