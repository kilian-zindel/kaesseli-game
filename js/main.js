/* Kässeli client: js/main.js
 * Owns: dev state and the test hooks window.__GAME, the policy act(), and boot after fonts.
 * Exports (shared classic-script scope): window.__GAME {S, phase, st, view, act, targets, devState, unrendered, speed, busy, actions..., toScreen, layout, _dbg}
 * Consumes events: none
 */
'use strict';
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
    for (const o of st.orders) { const f = o.status === 'open' && E.findFill(st, o.id); if (f) { fillOrder(o.id, f.from, f.ref); return 'fill'; } }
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
  begin, toKettle, toHut, sendMutschli, pullCan, make, fillOrder, pullForOrder, shelveWheel, unshelve, closeDay, tip, buy, nextDay, slide, restart,
  toScreen: (x, y) => [x * scale + offX, y * scale + offY], layout: () => lay(),
  _dbg: () => ({ waits: waits.length, tws: tws.length, gnow, phase: S.phase, busy: S.busy, sliding: S.sliding, boost: S.boost })
};

// ---------------------------------------------------------------- start after fonts
function start() { if (start.done) return; start.done = true; try { boot(); } catch (e) { console.error(e); setTimeout(() => { throw e; }); } }
try {
  Promise.race([
    Promise.all([document.fonts.load(fHand(40)), document.fonts.load(fMono(20))]).then(() => document.fonts.ready),
    new Promise(r => setTimeout(r, 2500))
  ]).then(start, start);
} catch (e) { start(); }
