/* Kässeli client: js/input.js
 * Owns: hit targets (one source of truth), pointer input and drags (cans, Mutschli, cellar wheels, shelf items, wagon stacks), the frame loop with backup clock, update() springs, draw() order.
 * Exports (shared classic-script scope): targets hitTarget activate frame tick update draw drawHops drawDragged
 * Consumes events: none (calls flow actions)
 */
'use strict';
// ---------------------------------------------------------------- targets (one source of truth for hit-testing, logical screen px; first match wins)
// v6: DE · EN on every view; during the tutorial only the highlighted target (and Überspringen, DE · EN) answers
function targets() {
  const all = rawTargets(); if (!S.tut) return all;
  return all.filter(t => t.kind === 'lang' || t.kind === 'skip' || t.kind === 'popup' || t.kind === 'tutnote' || tutAllows(t));
}
function rawTargets() {
  const out = [], st = S.st, ph = S.phase; if (!st || S.sliding) return out;
  // v7: the morning popup takes the whole screen; one tap dismisses it and does nothing else
  if (S.vis && S.vis.popup && !S.vis.popup.outT) { out.push({ id: 'popup', kind: 'popup', x: -offX / scale, y: -offY / scale, w: W / scale, h: H / scale }); return out; }
  if (ph !== 'boot') out.push(Object.assign({ id: 'lang', kind: 'lang' }, langRect()));
  if (S.tut && ph !== 'title' && ph !== 'end') out.push(Object.assign({ id: 'skip', kind: 'skip' }, tutSkipRect()));
  { const s = S.tut && tutStep(), nr = s && s.info && tutNoteRect(); if (nr) out.push(Object.assign({ id: 'tutnote', kind: 'tutnote' }, nr)); } // v7.2: an info note waits for a tap on it, even mid-animation
  if (ph === 'title') { out.push(Object.assign({ id: 'anleitung', kind: 'anleitung' }, anleitungRect())); out.push({ id: 'start', kind: 'start', x: 0, y: 0, w: LW, h: LH }); return out; }
  if (ph === 'end') { if (S.summer && S.summer.doneT) out.push(Object.assign({ id: 'restart', kind: 'restart' }, lay().slipH)); return out; }
  if (S.busy || ph === 'day' || ph === 'heli' || ph === 'night') return out;
  const L = lay(), dyA = AY(), mv = r => ({ x: r.x, y: r.y + dyA, w: r.w, h: r.h });
  // the wagon rides on both views (screen space)
  if (ph === 'make') wagonStacks().slice(0, 6).forEach((s, i) => out.push(Object.assign({ id: 'stack-' + s.good, kind: 'stack', i, good: s.good }, stackRect(i))));
  // the wagon body (stacks above win): tap = go to the other view, like the arrow
  if (ph === 'make') out.push(Object.assign({ id: 'wagon', kind: 'wagon' }, wagonRect()));
  // Ätti, wherever he strolls (non-essential; after the game targets so he never blocks one)
  const at = attiTarget(); if (at) out.push(at);
  const ft = frankTarget(); if (ft) out.push(ft); // v7.1: Frank the cat, also hit last
  if (ph === 'evening') out.push(Object.assign({ id: 'next', kind: 'next' }, L.slipH));
  if (S.view === 'alp') {
    if (ph === 'make' || ph === 'evening') bakeTargets().forEach(t => out.push(t)); // v8.1 §N: the oven's tags, like the Kessi's, before what they hang over
    if (ph === 'make') {
      if (st.kettles[0].pending) for (const c of choicesFor(st)) out.push(Object.assign({ id: 'make-' + c.id, kind: 'make', make: c.id, k: 0 }, mv(c)));
      st.cans.forEach((c, i) => { if (S.hideCans.has(c.uid)) return; const [x, y] = canPos(i), w = canStep().dx; out.push({ id: 'can' + i, kind: 'can', i, uid: c.uid, x: x - w / 2, y: y + dyA - 66, w, h: 70 }); });
      st.ready.forEach((m, i) => { if (S.hideCans.has(m.uid)) return; const [x, y] = readyPos(i), w = Math.max(44, readyStep()); out.push({ id: 'ready' + i, kind: 'ready', i, uid: m.uid, x: x - w / 2, y: y + dyA - 56, w, h: 60 }); });
      for (const w of rackModel()) { const [x, y] = alpRackPos(w.slot); out.push({ id: 'wheel' + w.slot, kind: 'wheel', slot: w.slot, uid: w.uid, x: x - 34, y: y + dyA - 36, w: 68, h: 36 }); }
      out.push(Object.assign({ id: 'kettle', kind: 'kettle', k: 0 }, mv(L.alp.kettles[0].drop)));
    }
    if (ph === 'make' || ph === 'evening') ovenTargets().forEach(t => out.push(t)); // v8: a filled dot = out, the oven = load all
    // v7.1: the mini notes on the alp only wiggle; every ghost and its paper price tag buy
    if (ph === 'make' || ph === 'evening') rowShown().forEach(o => { const r = noteRectOf(o.id); if (r && o.status === 'open') out.push(Object.assign({ id: 'mini-' + o.id, kind: 'mini', order: o.id }, r)); });
    if (ph === 'evening') for (const g of ghosts('alp')) { out.push(Object.assign({ id: 'buy-' + g.id, kind: 'buy', bid: g.id }, mv(g.hit))); out.push(Object.assign({ id: 'buy-' + g.id + '-tag', kind: 'buy', bid: g.id }, mv(ghostLabel(g).rect))); }
    if (ph === 'make') out.push(Object.assign({ id: 'down', kind: 'down' }, mv(L.alp.downArrow)));
    cows.forEach((c, i) => { if (!S.hideCows.has(c.name)) out.push({ id: 'cow' + i, kind: 'cow', i, cx: c.x, cy: c.y + dyA - 50 * c.s, r: Math.max(44, 64 * c.s) }); });
    if (ph === 'make' || ph === 'evening') gardenTargets().forEach(t => out.push(t)); // v8 §F: apples, nest, tree, then the hens (hit last, before Frank / Ätti)
  } else {
    if (ph === 'make') {
      hutShown().slice().reverse().forEach(o => { const r = noteRectOf(o.id); if (r && o.status === 'open') out.push(Object.assign({ id: 'order-' + o.id, kind: 'order', order: o.id }, r)); }); // v7.2: full notes left of the board, newest on top
      if (ph === 'make') {
        shelfModel().forEach((it, i) => { if (it) out.push(Object.assign({ id: 'shelf' + i, kind: 'shelf', i, uid: it.uid }, L.shelf[i])); });
        out.push(Object.assign({ id: 'sign', kind: 'sign' }, signHit()));
      }
    }
    if (ph === 'dusk' && S.vis.boxWait) out.push({ id: 'box', kind: 'box', cx: L.box.x, cy: L.box.y - 55, r: L.box.r }); // the tutorial's one hand-counted box
    if (ph === 'make') out.push(Object.assign({ id: 'up', kind: 'up' }, L.upArrow));
  }
  return out;
}
function hitTarget(x, y) {
  const ts = targets();
  for (const k of ['atti', 'frank']) { const i = ts.findIndex(t => t.kind === k); if (i >= 0) ts.push(ts.splice(i, 1)[0]); } // Ätti and Frank never block a game target
  for (const t of ts) {
    if (t.hit) { if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h && t.hit(x, y)) return t; } // v8.1: a shape test inside its box (the tree)
    else if (t.r != null) { if (Math.hypot(x - t.cx, y - t.cy) <= t.r) return t; }
    else if (x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h) return t;
  }
  return null;
}

// ---------------------------------------------------------------- input
let drag = null;
function onDown(ev) {
  const [x, y] = toLogical(ev.clientX, ev.clientY);
  try { cv.setPointerCapture(ev.pointerId); } catch (e) { }
  au('init'); S.lastInput = gnow;
  const lt = hitTarget(x, y);
  if (lt && (lt.kind === 'lang' || lt.kind === 'skip' || lt.kind === 'popup' || lt.kind === 'tutnote')) { activate(lt); return; } // always reachable, even mid-animation
  if (S.phase === 'day') { S.boost = 6; return; } // tap to skip the reveal
  if (S.busy && S.phase !== 'title') { S.boost = 4; return; }
  const t = lt; if (!t) { tutMiss(x, y); return; }
  let kind = { can: 'can', ready: 'mutschli', shelf: 'shelf', stack: 'stack', wheel: 'wheel', apples: 'apple', nest: 'egg' }[t.kind] || null;
  if (kind === 'egg' && nestFull()) kind = 'basket'; // v8.1: a full basket is carried whole (onto the wagon), or gives one egg to the oven
  const g8 = kind === 'apple' ? S.st.apples[0] : kind === 'egg' || kind === 'basket' ? S.st.eggs[0] : null; if ((kind === 'apple' || kind === 'egg') && !g8) { activate(t); return; } // v8: the oldest apple / egg
  drag = { t, x0: x, y0: y, x, y, moved: false, uid: kind ? (g8 ? kind + ':' + g8.uid : t.uid || 'stack-' + t.good) : null, auid: g8 && g8.uid, kind, good: t.good, all: t.kind === 'stack', hay: t.kind === 'buy' && t.bid === 'heu' };
}
function onMove(ev) {
  if (!drag) return; const [x, y] = toLogical(ev.clientX, ev.clientY); drag.x = x; drag.y = y;
  if (!drag.moved && drag.uid && Math.hypot(x - drag.x0, y - drag.y0) > 9) { drag.moved = true; au('sfx', 'pick'); if (drag.kind !== 'apple') attiStepAside(x, y); } // v8.1: an apple may be for him: he stays
  if (!drag.moved && drag.hay && Math.hypot(x - drag.x0, y - drag.y0) > 9) drag.moved = true;
}
function onUp(ev) {
  const d = drag; drag = null; if (!d) return;
  const [x, y] = toLogical(ev.clientX, ev.clientY);
  if (d.uid && d.moved) { dropItem(d, x, y); return; }
  if (d.hay && d.moved) { buyHayTonight(); return; } // v7: a drag on the hay buys enough for tonight
  activate(d.t);
}
const onWagon = (x, y) => { const W0 = lay().wagon; return x >= W0.x && x <= W0.x + 480 * W0.s && y >= W0.y - 150 * W0.s && y <= W0.y + 10; };
function dropItem(d, x, y) {
  const L = lay(), dyA = AY(), mv = r => ({ x: r.x, y: r.y + dyA, w: r.w, h: r.h });
  const r = S.vis.rec[d.uid]; if (r) r.landT = gnow;
  const onOven = S.view === 'alp' && S.st.lv.ofen && !S.tut && inRect(x, y, mv(ovenDropRect()));
  if (d.kind === 'apple') { appleDropAt(d.auid, x, y); return; } // v8 §F: onto the oven, onto a cow, else it rolls back
  if (d.kind === 'egg') { eggDropAt(x, y); return; }
  if (d.kind === 'basket') { const dy = AY(); if (onWagon(x, y)) basketTap([x, y - dy]); else if (onOven) ovenDrop('nest', 0, [x, y - dy]); else { gv().wig.nest = gnow; au('sfx', 'drop'); } return; }
  if (d.kind === 'stack') { S.stackT = now; if (onOven && d.good === 'milch') { ovenDrop('wagon', ovenWagonMilk()); return; } dragStack(d.t.i, x, y); return; } // v8: the wagon milk onto the oven: one can
  if (d.kind === 'can') {
    const i = S.st.cans.findIndex(c => c.uid === d.uid); if (i < 0) return;
    if (onOven) ovenDrop('can', i);
    else if (inRect(x, y, mv(L.alp.kettles[0].drop)) && tutDropOk('kettle')) toKettle(i, 0); else if (onWagon(x, y) && tutDropOk('wagon')) loadCan(i); else au('sfx', 'can');
  } else if (d.kind === 'mutschli') {
    const i = S.st.ready.findIndex(m => m.uid === d.uid);
    if (i >= 0 && onWagon(x, y)) loadReady(i);
  } else if (d.kind === 'wheel') {
    if (onWagon(x, y)) loadWheel(d.t.slot); else au('sfx', 'wheel');
  } else if (d.kind === 'shelf') {
    const o = orderAt(x, y), i = S.st.shelf.findIndex(it => it.uid === d.uid);
    if (i < 0) return;
    if (o) fillOrder(o.id, 'shelf', i); else if (onWagon(x, y)) unstock(i); else au('sfx', 'drop');
  }
}
function activate(t) {
  S.lastAct = t.id; // test hook: the last activated target
  switch (t.kind) {
    case 'start': begin(); break;
    case 'anleitung': begin(true); break;
    case 'lang': setLang(LANG() === 'en' ? 'de' : 'en'); au('sfx', 'pick'); break;
    case 'skip': tutSkip(); break;
    case 'tutnote': tutAck(); break;
    case 'popup': dismissPopup(); break;
    case 'wagon': if (now - (S.stackT || -1e9) < 400) break; wagonGo(); break; // v7.1: a wagon tap right after a stack tap is a miss, not travel
    case 'atti': attiTap(); break;
    case 'frank': frankTap(); break;
    case 'can': loadCan(t.i); break;                 // tap a can: onto the wagon
    case 'kettle': kettleTap(); break;                // v7.1: tap the Kessi: one can in
    case 'ready': loadReady(t.i); break;              // tap a ready Mutschli: onto the wagon
    case 'wheel': loadWheel(t.slot); break;           // tap a cellar wheel: onto the wagon
    case 'stack': S.stackT = now; tapStack(t.i); break;               // tap a stack: one item home (alp) or onto the shelf (hut)
    case 'shelf': unstock(t.i); break;                // tap a shelf item: back onto the wagon
    case 'make': make(t.make); break;                 // v7.1: one batch per tap
    case 'mini': miniTap(t.order); break;             // v7.1: an alp note only wiggles
    case 'down': goDown(); break;
    case 'up': goUp(); break;
    case 'order': pullForOrder(t.order); break;       // v7.1: one fitting item per tap
    case 'sign': closeDay(); break;
    case 'box': tip(); break;
    case 'buy': buy(t.bid); break;
    case 'next': nextDay(); break;
    case 'cow': tapCow(t.i); break;
    case 'oven': ovenTap(); break;                    // v8 §J: one tap loads every free slot
    case 'ovendot': ovenDotTap(t.slot); break;        // v8 §J: a filled dot: that one comes back out
    case 'bake': ovenBakeTap(t.good); break;          // v8.1 §N: a bake tag = tonight's bake, like a Kessi tag
    case 'tree': treeTap(); break;                    // v8 §F: shake: every hanging apple falls
    case 'apples': applesTap(); break;                // v8 §F: the oldest ground apple into the oven
    case 'nest': nestTap(); break;                    // v8 §F: the oldest egg into the oven
    case 'hen': henTap(t.i); break;                   // v8 §D: she flaps and clucks
    case 'restart': restart(); break;
  }
}
cv.addEventListener('pointerdown', onDown);
cv.addEventListener('pointermove', onMove);
cv.addEventListener('pointerup', onUp);
cv.addEventListener('pointercancel', () => { drag = null; });
addEventListener('keydown', e => { if (e.key === 'm' || e.key === 'M') { const m = au('toggleMute'); S.profile.mute = !!m; saveProfile(); } });
addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => { if (!document.hidden) au('init'); });

// ---------------------------------------------------------------- update + draw
function frame(t) {
  tick(performance.now(), true);
  requestAnimationFrame(frame);
}
// One clock for rAF and the backup timer: if rAF stalls (hidden tab, throttled headless), sleeps and tweens still finish.
let lastReal = 0, lastRAF = 0;
function tick(t, drawIt) {
  const dt = Math.min(.05, (t - (lastReal || t)) / 1000); lastReal = t; now = t;
  if (drawIt) lastRAF = t;
  gnow += dt * 1000 * eff(); hnow += dt * 1000 * S.speed; // the helicopter's clock ignores the tap boost (v8 §L)
  try { stepClock(); update(dt * eff()); if (drawIt) draw(); }
  catch (e) { console.error(e); if (!frame.thrown) { frame.thrown = true; setTimeout(() => { throw e; }); } }
}
setInterval(() => {
  const t = performance.now();
  if (t - lastRAF > 250 && lastRAF) tick(t, false);
}, 100);
function update(dt) {
  updateCows(dt); updateAtti(dt); updateFrank(dt); updateHens(dt); gardenHints();
  const v = S.vis, st = S.st; if (!v || !st) return;
  if (!v.tipping) v.cashShown = st.cash - cashHeld(); // the tin always shows the true cash (v8.2: less a pay or tip whose coin is still in the air, counted in as it lands)
  if (S.phase !== 'day' && S.boost > 1 && !S.busy) S.boost = 1;
  // targets for every visible good: cans and ready Mutschli (alp space), shelf (hut space)
  const tg = {};
  st.cans.forEach((c, i) => { if (!S.hideCans.has(c.uid)) tg[c.uid] = canPos(i); });
  st.ready.forEach((m, i) => { if (!S.hideCans.has(m.uid)) tg[m.uid] = readyPos(i); });
  shelfModel().forEach((it, i) => { if (it) tg[it.uid] = spotPos(i); });
  for (const u in v.rec) if (!tg[u]) delete v.rec[u];
  for (const u in tg) {
    const p = tg[u]; let r = v.rec[u];
    if (!r) { const sp = v.spawn[u]; delete v.spawn[u]; r = v.rec[u] = { uid: u, x: sp ? sp[0] : p[0], y: sp ? sp[1] : p[1] - (S.phase === 'title' ? 0 : 0), vx: 0, vy: sp ? -260 : 0, landT: gnow + (sp ? 260 : 0), wig: -1e9 }; }
    if (drag && drag.uid === u && drag.moved) continue;
    const k = 120, damp = 2 * Math.sqrt(k) * .62, n = Math.ceil(dt / .008), h = dt / Math.max(1, n);
    for (let s = 0; s < n; s++) { r.vx += ((p[0] - r.x) * k - r.vx * damp) * h; r.vy += ((p[1] - r.y) * k - r.vy * damp) * h; r.x += r.vx * h; r.y += r.vy * h; }
    if (!isFinite(r.x) || !isFinite(r.y)) { r.x = p[0]; r.y = p[1]; r.vx = r.vy = 0; }
  }
}
function draw() {
  if (MOCK8 && MOCK8.scene === 6) { mockSheet(); return; }
  if (!S.st) { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H); return; }
  const Ls = ensureLayers(), st = S.st;
  drawBackdrop(ctx, Ls);
  ctx.setTransform(DPR * scale, 0, 0, DPR * scale, DPR * offX, DPR * offY);
  if (S.phase === 'title') { drawFence(st.lv.weide); drawCows(); drawTitle(); drawTitleV5(); drawLang(); return; }
  const tOut = S.titleOutT ? clamp((gnow - S.titleOutT) / 700, 0, 1) : 1;
  // the alp (skipped when it is off screen)
  if (S.cam < 1) {
    // v7.2: Frank in the layer of his feet (frank.js frankLayer); the Kessi before the hay (they never overlap) so he can walk between them
    // v8 §M: the oven and the apple tree (drawAlpBuilds) BEFORE the Kessi, so the whole Kessi sits on top of the crown
    drawAtti('alp', 'back'); drawFrank('alp', 0); drawFence(st.lv.weide); drawAlpRack(); drawFrank('alp', 1); drawAlpBuilds(); drawFrank('alp', 2); drawKettles(); drawStir(); drawFrank('alp', 3); drawHay(); drawFrank('alp', 4); drawGauges();
    drawCows(); drawLeaving(); drawAtti('alp'); drawReady(); drawCans(); drawYard(); drawAlpHops(); drawOvenLabels(); drawDaySlip(); drawGardenHint();
    if (S.phase === 'evening') drawGhosts(); // v8: in the alp layer, they slide in with it (were cut in after the slide)
    if (S.view === 'alp' || S.sliding) drawChoice();
    if (S.phase === 'end') drawEnd();
  }
  // the hut
  const dyG = GY();
  if (S.cam > 0 && dyG < LH) {
    blitLayer(Ls.ground, dyG);
    ctx.save(); ctx.translate(0, dyG);
    drawBoard(); drawShelf(); drawSign(); drawHofladen(); drawBox(); drawHutOrders(); drawChalkTake(); drawCoins(); drawPaidSlips(); drawLog();
    drawHops();
    ctx.restore();
    drawFrank('hut');
  }
  drawHeli(); drawRain();
  if (S.dusk > 0) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .32 * S.dusk; ctx.fillStyle = '#E2BFA4'; ctx.fillRect(-offX / scale, -offY / scale, W / scale, H / scale); ctx.restore(); }
  if (S.phase !== 'end') drawWagon();
  drawUpArrow(); drawDownArrow(); drawNotes();
  drawWashes();
  drawGardenNight(); // v8: after the wash: the furnace (the only full-colour thing at night), the roosting hens, an ingredient hopping in
  ctx.setTransform(DPR * scale, 0, 0, DPR * scale, DPR * offX, DPR * offY);
  if (tOut < 1) { ctx.save(); ctx.globalAlpha = 1 - tOut; drawTitle(); ctx.restore(); }
  drawOrderRow(); drawTin(); drawPayCoins(); drawSlipHud(); drawHeuSlip(); drawLang();
  drawPopup();
  drawTutorial();
  if (drag && drag.uid && drag.moved) drawDragged();
}
// paper, grain and the four far layers: one cached full-screen image while the camera rests (perf, pixel-identical)
let bgCv = null, bgKey = '';
function paintBackdrop(g, Ls) {
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.fillStyle = PAL.paper; g.fillRect(0, 0, W, H);
  g.setTransform(DPR * scale, 0, 0, DPR * scale, DPR * offX, DPR * offY);
  g.save(); g.globalCompositeOperation = 'multiply'; g.globalAlpha = .06; g.fillStyle = grainPat(g); g.fillRect(-offX / scale, -offY / scale, W / scale, H / scale); g.restore();
  blitLayerTo(g, Ls.far, camOff(PARA.far)); blitLayerTo(g, Ls.horn, camOff(PARA.horn)); blitLayerTo(g, Ls.mid, camOff(PARA.mid)); blitLayerTo(g, Ls.hill, camOff(PARA.hill));
}
function drawBackdrop(g, Ls) {
  if (S.sliding || (S.cam !== 0 && S.cam !== 1)) { paintBackdrop(g, Ls); return; }
  const key = [S.cam, W, H, DPR, RES, portrait, Ls.hill.cv.width].join('|');
  if (key !== bgKey || !bgCv) {
    bgCv = bgCv || document.createElement('canvas'); bgCv.width = cv.width; bgCv.height = cv.height;
    const b = bgCv.getContext('2d'); b.__grain = null; paintBackdrop(b, Ls); bgKey = key;
  }
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bgCv, 0, 0);
}
function drawHops() {
  const v = S.vis;
  for (let i = v.hops.length - 1; i >= 0; i--) {
    const h = v.hops[i], p = (gnow - h.t) / h.dur; if (p >= 1) { v.hops.splice(i, 1); continue; }
    const x = lerp(h.x0, h.x1, p), y = lerp(h.y0, h.y1, p) - (h.fade ? 0 : Math.sin(p * Math.PI) * 140);
    A.drawSprite(ctx, h.sprite, x, y, { seed: 5, scale: h.s * (1 - p * .5), variant: h.variant, alpha: h.fade ? 1 - p : 1 });
  }
}
function drawDragged() {
  let sprite = 'laib', variant = 1;
  if (drag.kind === 'apple') { A.G8.drawApple(ctx, drag.x, drag.y + 10, { seed: 851, scale: 2, rot: .3 }); return; } // v8: a ground apple / an egg in hand
  if (drag.kind === 'egg') { A.G8.drawEgg(ctx, drag.x, drag.y + 12, { seed: 871, scale: 1.8, rot: .15 }); return; }
  if (drag.kind === 'basket') { const k = S.st.lv.ofen && inRect(drag.x, drag.y, (r => ({ x: r.x, y: r.y + AY(), w: r.w, h: r.h }))(ovenDropRect())); // over the oven: one egg
    if (k) A.G8.drawEgg(ctx, drag.x, drag.y + 12, { seed: 871, scale: 1.8, rot: .15 }); else A.G8.drawBasket(ctx, drag.x, drag.y + 24, 4, { scale: 1.6, rot: .04 }); return; }
  if (drag.kind === 'stack') { const sp = goodSprite(drag.good); sprite = sp[0]; variant = sp[1]; }
  else if (drag.kind === 'can') sprite = 'kanne';
  if (drag.kind === 'stack' && drag.good === 'milch' && S.view === 'alp' && S.st.lv.ofen && inRect(drag.x, drag.y, (r => ({ x: r.x, y: r.y + AY(), w: r.w, h: r.h }))(ovenDropRect()))) { A.drawSprite(ctx, 'kanne', drag.x, drag.y + 24, { seed: 5, scale: 1.08, rot: .04 }); return; } // over the oven: one can, not the stack
  else if (drag.kind === 'mutschli') sprite = 'mutschli';
  else if (drag.kind === 'shelf') { const m = shelfModel().find(z => z && z.uid === drag.uid); if (m) { sprite = m.sprite; variant = m.variant; } }
  else if (drag.kind === 'wheel') { const w = rackModel().find(z => z.uid === drag.uid); if (w) { sprite = w.sprite; variant = w.variant; } }
  A.drawSprite(ctx, sprite, drag.x, drag.y + 24, { seed: A.strSeed(drag.uid), scale: 1.08, rot: .04, variant });
  if (drag.kind === 'stack') { const s = wagonStacks().find(z => z.good === drag.good); if (s && s.n > 1) txt('×' + s.n, drag.x + 30, drag.y - 20, fHand(30), PAL.red, { align: 'center' }); }
}
