/* Kässeli client: js/atti.js
 * Owns: Ätti on the farm after the tutorial (bible v6 §E): a slow stroll between a few spots on the current view, stops and looks (cows on the alp,
 *   the shelf at the hut), never on the chalk board, steps aside when you drag near him. Tap him: he tips his hat and says one line (4 s):
 *   a nudge about the current state if there is one, else a tip from the pool. Non-essential: he never blocks a game target (hit last).
 * Exports (shared classic-script scope): ATTI_S updateAtti drawAtti attiTarget attiTap attiStepAside attiLine attiOverlapsCow (v6.1: alp only, routes around cows)
 * Consumes events: none (reads S.st)
 */
'use strict';
// v6.1: Ätti walks on the alp only. He picks free spots in a meadow box and never overlaps a cow: his destination avoids every cow slot,
// and every frame his next step is checked against every cow and every cow slot (cows arrive, leave and re-lay): blocked = pause, then a detour or a new spot.
// He keeps off the Kessi menu, the cans, the Keller rack, the ready row, the hay and the wagon (all left of x 980 or below y 880).
const ATTI_BOX = { x0: 960, x1: 1585, y0: 612, y1: 880 }; // right of the hay stack (x <= 935)
const ATTI_SCALE = { alp: .72, hut: .8 };
const ATTI_S = { alp: null, hut: null, tipT: -1e9, line: null, lineT: -1e9, pool: 0 };
const attiRect = (x, y, s) => ({ x: x - 30 * s, y: y - 156 * s, w: 60 * s, h: 156 * s });
function cowRect(x, y, s) { return { x: x - 74 * s, y: y - 100 * s, w: 148 * s, h: 100 * s }; }
const rHit = (a, b, m) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
// the cows that are really there now (and the slots a cow could fill, for destinations)
// the cows there now, plus the slots where a cow arrives next (bought tonight, or the next one to buy)
function cowBoxes(all) {
  const out = []; if (!S.st) return out;
  const n = S.st.cows.length, upto = Math.min(5, E.cowsTotal(S.st) + (all ? 1 : 0));
  for (let i = n; i < upto; i++) { const p = cowSlot(i); out.push(cowRect(p.x, p.y, p.s)); }
  for (const c of cows) out.push(cowRect(c.x, c.y, c.s)); // hidden ones too: a cow still in the helicopter net lands there
  for (const nm in (S.ground || {})) { const g = S.ground[nm]; out.push(cowRect(g.x, g.y, g.s)); } // leaving cows still on the meadow
  return out;
}
// v7: he also keeps off the order post, the Kühlschrank and the Wegweiser (all left of his meadow box; checked anyway)
function keepOff() { const L = lay(), B = L.builds, P = L.post; return [P, { x: B.kuehl.x - 50, y: B.kuehl.y - 120, w: 100, h: 122 }, { x: B.schild.x - 10, y: B.schild.y - 30, w: 130, h: B.schild.h + 40 }]; }
function attiClear(x, y, all) {
  if (x < ATTI_BOX.x0 || x > ATTI_BOX.x1 || y < ATTI_BOX.y0 || y > ATTI_BOX.y1) return false;
  if (x < 990 && y > 728) return false; // the ready row
  const r = attiRect(x, y, ATTI_SCALE.alp); if (keepOff().some(k => rHit(r, k, 10))) return false;
  return !cowBoxes(all).some(c => rHit(r, c, 6));
}
// the herd re-laid (a cow left, one arrived): if he now stands in a cow, he is put on a free spot before the next frame
function attiResolve() { const a = ATTI_S.alp; if (!a || attiClear(a.x, a.y, true)) return; const [x, y] = freeSpot((S.seed || 1) * 13 + (a.k++)); a.x = x; a.y = y; a.path = []; }
function attiOverlapsCow() { const a = ATTI_S.alp; if (!a || !attiOn()) return false; const r = attiRect(a.x, a.y, ATTI_SCALE.alp); return cowBoxes(false).some(c => rHit(r, c, 0)); }
function pathClear(x0, y0, x1, y1) { const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 12)); for (let i = 1; i <= n; i++) if (!attiClear(lerp(x0, x1, i / n), lerp(y0, y1, i / n), true)) return false; return true; }
function attiOn() { return !S.tut && S.st && S.phase !== 'title' && S.phase !== 'end' && S.phase !== 'boot' && S.phase !== 'night'; }
function freeSpot(seedK) {
  for (let g = 0; g < 40; g++) { const x = lerp(ATTI_BOX.x0 + 20, ATTI_BOX.x1 - 10, hsh(seedK, g, 81)), y = lerp(ATTI_BOX.y0 + 10, ATTI_BOX.y1 - 10, hsh(seedK, g, 82)); if (attiClear(x, y, true)) return [x, y]; }
  return [1560, 700];
}
function attiInit() { const [x, y] = freeSpot((S.seed || 1) + 7); return { x, y, path: [], face: -1, wait: 2500, walkT: 0, k: 0 }; }
// a route to a free spot: straight if clear, else through one waypoint that clears both legs
function attiRoute(a, avoid) {
  for (let g = 0; g < 24; g++) {
    const sk = (S.seed || 1) * 31 + (a.k++);
    let [x, y] = freeSpot(sk);
    if (avoid && Math.hypot(x - avoid[0], y - avoid[1]) < 260) continue;
    if (pathClear(a.x, a.y, x, y)) { a.path = [[x, y]]; return true; }
    for (let w = 0; w < 12; w++) { const wx = lerp(ATTI_BOX.x0, ATTI_BOX.x1, hsh(sk, w, 83)), wy = lerp(ATTI_BOX.y0, ATTI_BOX.y1, hsh(sk, w, 84)); if (attiClear(wx, wy, true) && pathClear(a.x, a.y, wx, wy) && pathClear(wx, wy, x, y)) { a.path = [[wx, wy], [x, y]]; return true; } }
  }
  a.path = []; return false;
}
function updateAtti(dt) {
  if (!attiOn()) return;
  const a = ATTI_S.alp || (ATTI_S.alp = attiInit());
  if (gnow - ATTI_S.tipT < 900) return; // he stands still while tipping his hat
  // a cow came to where he stands (helicopter): step out of the way at once
  if (!attiClear(a.x, a.y, true)) { const [x, y] = freeSpot((S.seed || 1) * 7 + (a.k++)); a.x = x; a.y = y; a.path = []; return; }
  if (!a.path.length) { a.wait -= dt * 1000; if (a.wait <= 0) { attiRoute(a); a.wait = 3000 + hsh(a.k, 1, 85) * 4000; } return; }
  const t = a.path[0], dx = t[0] - a.x, dy = t[1] - a.y, d = Math.hypot(dx, dy), v = (a.fast ? 120 : 40) * dt;
  a.walkT += dt * 1000; a.face = dx >= 0 ? 1 : -1;
  if (d <= v) { a.x = t[0]; a.y = t[1]; a.path.shift(); if (!a.path.length) { a.fast = false; a.face = a.x > 1300 ? -1 : 1; } return; }
  const nx = a.x + dx / d * v, ny = a.y + dy / d * v;
  if (attiClear(nx, ny, true)) { a.x = nx; a.y = ny; a.blockT = 0; }
  else { a.blockT = (a.blockT || 0) + dt * 1000; if (a.blockT > 600) { a.blockT = 0; attiRoute(a); } } // blocked: pause, then a detour
}
function attiScreen() { const a = ATTI_S.alp; if (!a) return null; return { x: a.x, y: a.y + AY(), s: ATTI_SCALE.alp }; }
// drawn inside the view pass: alp in screen space (we add AY), hut inside translate(0, GY)
function drawAtti(view) {
  if (view !== 'alp' || !attiOn() || S.view !== 'alp' && !S.sliding) return;
  const a = ATTI_S[view]; if (!a) return;
  const y = a.y + (view === 'alp' ? AY() : 0), s = ATTI_SCALE[view], tp = (gnow - ATTI_S.tipT) / 900;
  let pose = 'stand', frame = 0;
  if (view === S.view && tp >= 0 && tp < 1) { pose = 'tip'; frame = [0, 1, 2, 3, 3, 2, 1, 0][Math.min(7, Math.floor(tp * 8))]; }
  else if (a.path.length && !a.blockT) { pose = 'walk'; frame = Math.floor(a.walkT / 140) & 3; }
  if (A.drawAtti) A.drawAtti(ctx, a.x, y, s, { pose, frame, facing: a.face, variant: 'young', hat: true, fade: .18 });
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
  if (!attiOn() || S.busy || S.sliding || S.view !== 'alp') return null;
  const p = attiScreen(); if (!p) return null;
  const h = (A.ATTI && A.ATTI.hit) || { x: -34, y: -160, w: 68, h: 160 };
  return { id: 'atti', kind: 'atti', x: p.x + h.x * p.s, y: p.y + h.y * p.s, w: h.w * p.s, h: h.h * p.s };
}
// the line: a nudge about now, else the next tip from the pool
function attiLine() {
  const st = S.st, ph = S.phase, open = E.openOrders(st).filter(o => o.due - st.day <= 1).sort((a, b) => a.due - b.due)[0];
  const sug = k => { ATTI_S.sugg = { k, t: gnow, order: open && open.id }; };
  ATTI_S.sugg = null;
  if (open && (ph === 'dawn' || ph === 'make')) {
    const miss = open.items.find(it => !it.uid);
    if (miss) { sug('due'); return T('a_due', open.buyer, GOODN(miss.good)) + ' ' + (open.due === st.day ? T('a_dueToday') : T('a_dueTomorrow')); }
  }
  if (ph === 'make' && S.view === 'alp') {
    if (st.cans.length && st.kettles[0].used < E.kettleCap(st, 0)) { sug('kessi'); return T('a_kessi'); }
    if (E.freeSlot(st) < 0) { sug('wheel'); return T('a_kellerFull'); }
    if (st.cans.length) { sug('cans'); return T('a_cans'); }
  }
  if (ph === 'make' && S.view === 'hut' && !st.shelf.length && st.wagon.length) { sug('shelf'); return T('a_shelf'); }
  const hung = st.cows.find(c => c.hungry); if (hung) { sug('hay'); return T('a_hungry', hung.name); }
  if ((ph === 'make' || ph === 'evening') && st.hay < st.cows.length) { sug('hay'); return T('a_hay', st.cows.length - st.hay); }
  const pool = T('a_tips'); return pool[(ATTI_S.pool++) % pool.length];
}
function attiTap() {
  if (!attiOn()) return false;
  if (gnow - ATTI_S.tipT < 900) return true;
  ATTI_S.tipT = gnow; ATTI_S.line = attiLine(); ATTI_S.lineT = now + 300;
  const a = ATTI_S.alp; if (a) { a.path = []; a.wait = 5000; a.face = a.x > 1300 ? -1 : 1; }
  au('sfx', 'attiHum');
  return true;
}
// v7: the player just did what Ätti suggested (within 2 minutes of game time): the organ sting may play (audio.js decides cooldown and odds)
function attiDid(k, orderId) {
  const g = ATTI_S.sugg; if (!g || g.k !== k || gnow - g.t > 120000) return false;
  if (k === 'due' && orderId && g.order && orderId !== g.order) return false;
  ATTI_S.sugg = null; au('sting', 'atti'); return true;
}
// a drag starts near him: he steps aside, a little quicker
function attiStepAside(x, y) {
  if (!attiOn() || S.view !== 'alp') return;
  const a = ATTI_S.alp, p = attiScreen(); if (!a || !p) return;
  if (Math.hypot(x - p.x, y - (p.y - 70 * p.s)) < 220) { attiRoute(a, [x, y - AY()]); a.fast = true; }
}
