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
// the policy stocks the dearest next sale first (a test player's choice, not the game's)
function dearestStack(st) {
  const L = E.ladders(st), on = {};
  st.shelf.forEach((it, i) => { const g = E.goodOf(st, 'shelf', i).good; on[g] = (on[g] || 0) + 1; });
  let best = null, bp = 0;
  for (const z of stacksOf(st)) { const p = (L[z.good] || [])[on[z.good] || 0] || 0; if (p > bp) { bp = p; best = z.good; } }
  return best;
}
// a simple player for tests and the Director's scripts: one step per call
const ACT_BUY = ['kuh', 'ofen', 'huhn', 'kessi', 'keller', 'weide']; // v8: the test player wants its oven early (the planner's median is day 10)
function act() {
  const st = S.st, ph = S.phase;
  if (S.vis && S.vis.popup && !S.vis.popup.outT) { dismissPopup(); return 'popup'; }
  if (S.busy || S.sliding) { S.boost = 4; return 'wait'; }
  if (ph === 'title') { begin(); return 'begin'; }
  if (S.tut) return tutAct(); // the tutorial: do what the highlighted target asks
  if (ph === 'make') {
    if (S.view === 'alp') {
      // v8: a bake whenever an egg waits: milk + egg (+ an apple) into the oven by one tap, before the Kessi takes the cans
      if (st.lv.ofen && st.tree >= 3 && treeTap()) return 'shake'; // v8 §C: the planner shakes at 3 or more hanging
      const ov = st.oven, egg = ov && (ov.ei || st.eggs.length), milk = ov && (ov.milch || st.cans.length || st.wagon.some(it => it.good === 'milch'));
      if (st.lv.ofen && egg && milk && (!ov.milch || !ov.ei || (!ov.apfel && st.apples.length)) && ovenTap()) return 'oven';
      { const op = st.lv.ofen ? E.ovenOptions(st) : []; if (op.length && !ov.bake && ovenBakeTap(op[op.length - 1])) return 'bake'; } // v8.1: pick a tag (the tart when it can)
      if (st.lv.ofen && nestFull() && basketTap()) return 'basket'; // v8.1: a full basket goes to the wagon
      const P = st.kettles[0].pending;
      if (st.cans.length && st.kettles[0].used < E.kettleCap(st, 0)) { kettleTap(); return 'pour'; }
      if (P) {
        if (P >= 3 && E.bergOk(st) && E.freeSlot(st) >= 0 && st.day <= E.TUNE.days - 5) { make('berg'); return 'berg'; }
        if (P >= 2 && E.freeSlot(st) >= 0 && st.day <= E.TUNE.days - 2) { make('laib'); return 'laib'; }
        make('mutschli'); return 'mutschli';
      }
      const w = st.cellar.find(c => c.at === 'cellar' && !c.pending && E.wheelGood(c) !== 'reift' && (c.age >= 4 || (E.freeSlot(st) < 0 && c.age >= 2) || st.day >= E.TUNE.days));
      if (w && st.wagon.length < 10) { loadWheel(w.slot); return 'wheel'; }
      // an order wants a wheel of an age that waits in the cellar and is not on the wagon yet: one onto the wagon
      const have = {}; stacksOf(st).forEach(z => { have[z.good] = (have[z.good] || 0) + z.n; });
      for (const o of E.openOrders(st)) for (const it of o.items) { if (it.uid) continue; if (have[it.good] > 0) { have[it.good]--; continue; }
        const cw = st.cellar.find(c => c.at === 'cellar' && !c.pending && E.wheelGood(c) === it.good); if (cw) { loadWheel(cw.slot); return 'wheel'; } }
      if (st.ready.length) { loadReady(0); return 'load'; }
      if (st.cans.length) { loadCan(st.cans.length - 1); return 'load'; }
      wagonGo(); return 'down';
    }
    for (const o of E.openOrders(st)) if (pickFill(o.id)) { pullForOrder(o.id); return 'fill'; }
    if (st.shelf.length < E.shelfCap(st)) { const g = dearestStack(st); if (g) { const i = stackIndexOf(g); if (i >= 0 && tapStack(i)) return 'stock'; } }
    closeDay(); return 'close';
  }
  if (ph === 'dusk') { tip(); return 'tip'; }
  if (ph === 'evening' && !window.__noHay && st.hay < st.cows.length && E.canBuy(st, 'heu').ok) { buyHayTonight(); return 'hay'; }
  if (ph === 'evening') { for (const id of ACT_BUY) if (E.canBuy(st, id).ok && st.cash - E.cost(st, id) >= E.heuPer(st.day) * (st.cows.length + 1) * 2) { buy(id); return 'buy'; } nextDay(); return 'next'; }
  if (ph === 'end') { if (S.summer && S.summer.doneT) { restart(); return 'restart'; } return 'wait'; }
  return 'wait';
}
window.__GAME = {
  v: 8,
  get S() { return S; }, get phase() { return S.phase; }, get st() { return S.st; }, get view() { return S.view; },
  act, targets, devState, get unrendered() { return S.unrendered; },
  get speed() { return S.speed; }, set speed(x) { S.speed = clamp(+x || 1, .25, 16); },
  get seed() { return S.seed; }, get busy() { return S.busy || S.sliding; },
  get tut() { return S.tut ? { step: S.tut.i, id: tutStep() && tutStep().id, target: tutTarget(), targets: tutTargets(), info: !!(tutStep() && tutStep().info), text: !!(tutStep() && tutStep().text), drawn: !!S.tut.drawn, note: tutNoteRect() } : null; },
  tutSkip: () => tutSkip(), attiTap: () => attiTap(), atti: () => ATTI_S, frank: () => FRANK_S, frankStart: (k, f) => frankStart(k, f), frankTap: () => frankTap(), attiOverlap: () => attiOverlapsCow(), attiFeetIn: () => attiFeetIn(),
  oven: () => S.st && S.st.oven ? Object.assign(JSON.parse(JSON.stringify(S.st.oven)), { recipe: E.ovenRecipe(S.st), needs: E.ovenNeeds(S.st), options: E.ovenOptions(S.st), bake: S.st.oven.bake || null, lit: !!(S.vis && S.vis.lit) }) : null,
  ovenBake: g => ovenBakeTap(g), basketTap: () => basketTap(), feedAtti: () => feedAtti(), treeHitAt: (x, y) => treeHitAt(x, y), bakeTags: () => bakeTags(),
  garden: () => S.st ? { tree: S.st.tree, eggs: S.st.eggs.length, apples: S.st.apples.length, hens: (S.st.hens || []).map(h => h.name), falls: S.vis && S.vis.falls ? S.vis.falls.length : 0 } : null,
  hens: () => Object.values(HENS.by).filter(h => h.here).map(h => ({ name: h.name, x: Math.round(h.x), y: Math.round(h.y), roost: h.roost, walk: !!h.walk, pecks: h.pecks })),
  treeTap: () => treeTap(), applesTap: () => applesTap(), nestTap: () => nestTap(), feedCow: (i, at) => feedCow(i, at), henTap: i => henTap(i), hints: () => HINTS.shown,
  ovenTap: () => ovenTap(), ovenDotTap: s => ovenDotTap(s), ovenDrop: (f, i) => ovenDrop(f, i), heli: () => S.heli, heliN: () => S.heliN || 0,
  begin, goUp, goDown, toKettle, pullCan, make, kettleTap, wagonGo, miniTap, pickFill, buyHayTonight, dismissPopup, loadCan, loadReady, loadWheel, tapStack, dragStack, unstock, fillOrder, pullForOrder, closeDay, tip, buy, nextDay, slide, restart, setLang,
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
