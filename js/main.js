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
  S.phase = st.phase; S.view = st.phase === 'day' || st.phase === 'dusk' ? 'hut' : 'alp'; S.cam = S.view === 'hut' ? 1 : 0; S.ground = {};
  S.sign = st.phase === 'dusk' || st.phase === 'evening' ? 1 : 0; S.wash = 0; S.dawnTint = 0;
  S.dusk = st.phase === 'dusk' || st.phase === 'evening' ? 1 : 0;
  if (st.phase === 'dusk' || st.phase === 'evening') (S.st.lastSales || []).forEach(s => { (S.vis.cross[s.good] = S.vis.cross[s.good] || []).push(-1e9); });
  syncCows();
  return true;
}
// a simple player for tests and the Director's scripts: one step per call
const ACT_BUY = ['kuh', 'kessi', 'keller', 'weide', 'schild', 'kuehl'];
function act() {
  const st = S.st, ph = S.phase;
  if (S.vis && S.vis.popup && !S.vis.popup.outT) { dismissPopup(); return 'popup'; }
  if (S.busy || S.sliding) { S.boost = 4; return 'wait'; }
  if (ph === 'title') { begin(); return 'begin'; }
  if (S.tut) return tutAct(); // the tutorial: do what the highlighted target asks
  if (ph === 'make') {
    if (S.view === 'alp') {
      const P = st.kettles[0].pending;
      if (st.cans.length && st.kettles[0].used < E.kettleCap(st, 0)) { kettleTap(); return 'pour'; }
      if (P) {
        if (P >= 3 && E.bergOk(st) && E.freeSlot(st) >= 0 && st.day <= E.TUNE.days - 5) { makeAll('berg'); return 'berg'; }
        if (P >= 2 && E.freeSlot(st) >= 0 && st.day <= E.TUNE.days - 2) { makeAll('laib'); return 'laib'; }
        makeAll('mutschli'); return 'mutschli';
      }
      const w = st.cellar.find(c => c.at === 'cellar' && !c.pending && E.wheelGood(c) !== 'reift' && (c.age >= 4 || (E.freeSlot(st) < 0 && c.age >= 2) || st.day >= E.TUNE.days));
      if (w && st.wagon.length < 10) { loadWheel(w.slot); return 'wheel'; }
      for (const o of postOpen()) { const need = o.items.filter(it => !it.uid).map(it => it.good), onW = stacksOf(st).reduce((a, z) => a + (need.indexOf(z.good) >= 0 ? z.n : 0), 0);
        const alp = need.some(g => (g === 'mutschli' && st.ready.length) || (g === 'milch' && st.cans.length) || st.cellar.some(c => c.at === 'cellar' && !c.pending && E.wheelGood(c) === g));
        if (alp && onW < need.length && !S.vis['pt' + o.id + st.day]) { S.vis['pt' + o.id + st.day] = 1; postTap(o.id); return 'post'; } }
      wagonGo(); return 'down';
    }
    for (const o of st.orders) { const f = o.status === 'open' && E.findFill(st, o.id); if (f && f.from !== 'cellar') { pullAllForOrder(o.id); return 'fill'; } }
    closeDay(); return 'close';
  }
  if (ph === 'dusk') { tip(); return 'tip'; }
  if (ph === 'evening' && !window.__noHay && st.hay < st.cows.length && E.canBuy(st, 'heu').ok) { buyHayTonight(); return 'hay'; }
  if (ph === 'evening') { for (const id of ACT_BUY) if (E.canBuy(st, id).ok && st.cash - E.cost(st, id) >= E.heuPer(st.day) * (st.cows.length + 1) * 2) { buy(id); return 'buy'; } nextDay(); return 'next'; }
  if (ph === 'end') { if (S.summer && S.summer.doneT) { restart(); return 'restart'; } return 'wait'; }
  return 'wait';
}
window.__GAME = {
  v: 7,
  get S() { return S; }, get phase() { return S.phase; }, get st() { return S.st; }, get view() { return S.view; },
  act, targets, devState, get unrendered() { return S.unrendered; },
  get speed() { return S.speed; }, set speed(x) { S.speed = clamp(+x || 1, .25, 16); },
  get seed() { return S.seed; }, get busy() { return S.busy || S.sliding; },
  get tut() { return S.tut ? { step: S.tut.i, id: tutStep() && tutStep().id, target: tutTarget() } : null; },
  tutSkip: () => tutSkip(), attiTap: () => attiTap(), atti: () => ATTI_S, attiOverlap: () => attiOverlapsCow(),
  begin, goUp, goDown, toKettle, pullCan, make, kettleTap, makeAll, wagonGo, postTap, pullAllForOrder, buyHayTonight, dismissPopup, loadCan, loadReady, loadWheel, tapStack, dragStack, unstock, fillOrder, pullForOrder, closeDay, tip, buy, nextDay, slide, restart, setLang,
  toScreen: (x, y) => [x * scale + offX, y * scale + offY], layout: () => lay(),
  _dbg: () => ({ waits: waits.length, tws: tws.length, gnow, phase: S.phase, busy: S.busy, sliding: S.sliding, boost: S.boost })
};

// ---------------------------------------------------------------- start after fonts
function start() { if (start.done) return; start.done = true; try { A.ATTI_VARIANT = 'young'; } catch (e) { } // v7: Ätti, the young look (v6.1)
  try { boot(); } catch (e) { console.error(e); setTimeout(() => { throw e; }); } }
try {
  Promise.race([
    Promise.all([document.fonts.load(fHand(40)), document.fonts.load(fMono(20))]).then(() => document.fonts.ready),
    new Promise(r => setTimeout(r, 2500))
  ]).then(start, start);
} catch (e) { start(); }
