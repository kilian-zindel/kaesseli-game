/* Kässeli client: js/input.js
 * Owns: hit targets (one source of truth), pointer input and drags, the frame loop with backup clock, update() springs, draw() order.
 * Exports (shared classic-script scope): targets hitTarget activate frame tick update draw drawHops drawDragged
 * Consumes events: none (calls flow actions)
 */
'use strict';
// ---------------------------------------------------------------- targets (one source of truth for hit-testing, logical screen px)
function targets() {
  const out = [], st = S.st, ph = S.phase; if (!st || S.sliding) return out;
  if (ph === 'title') { out.push({ id: 'start', kind: 'start', x: 0, y: 0, w: LW, h: LH }); return out; }
  if (ph === 'end') { if (S.summer && S.summer.doneT) out.push(Object.assign({ id: 'restart', kind: 'restart' }, lay().slipH)); return out; }
  if (S.busy || ph === 'day' || ph === 'heli') return out;
  const L = lay(), dyA = AY(), mv = r => ({ x: r.x, y: r.y + dyA, w: r.w, h: r.h });
  if (S.view === 'alp') {
    if (ph === 'make') {
      st.cans.forEach((c, i) => { if (S.hideCans.has(c.uid)) return; const [x, y] = canPos(i); out.push({ id: 'can' + i, kind: 'can', i, uid: c.uid, x: x - 23, y: y + dyA - 66, w: 46, h: 70 }); });
      if (st.kettlePending) for (const c of L.alp.choice) out.push(Object.assign({ id: 'make-' + c.id, kind: 'make', make: c.id }, mv(c)));
      st.ready.forEach((m, i) => { if (S.hideCans.has(m.uid)) return; const [x, y] = readyPos(i), w = Math.max(44, readyStep()); out.push({ id: 'ready' + i, kind: 'ready', i, uid: m.uid, x: x - w / 2, y: y + dyA - 56, w, h: 60 }); });
      out.push(Object.assign({ id: 'kettle', kind: 'kettle' }, mv(L.alp.kettleDrop)));
    }
    if (ph === 'evening') {
      out.push(Object.assign({ id: 'next', kind: 'next' }, L.slipH));
      for (const g of ghosts()) out.push(Object.assign({ id: 'buy-' + g.id, kind: 'buy', bid: g.id }, mv(g.hit)));
    }
    out.push(Object.assign({ id: 'down', kind: 'down' }, mv(L.alp.cart)));
    cows.forEach((c, i) => { if (!S.hideCows.has(c.name)) out.push({ id: 'cow' + i, kind: 'cow', i, cx: c.x, cy: c.y + dyA - 50 * c.s, r: Math.max(44, 64 * c.s) }); });
  } else {
    if (ph === 'make') {
      st.orders.forEach((o, i) => { if (o.status === 'open') out.push(Object.assign({ id: 'order-' + o.id, kind: 'order', order: o.id }, orderRect(i))); });
      shelfModel().forEach((it, i) => { if (it) out.push(Object.assign({ id: 'shelf' + i, kind: it.good === 'wheel' ? 'shelfWheel' : 'shelfItem', i, uid: it.uid }, L.shelf[i])); });
      for (const w of rackModel()) out.push(Object.assign({ id: 'rack' + w.slot, kind: 'rack', slot: w.slot, uid: w.uid }, L.rack[w.slot]));
      out.push(Object.assign({ id: 'latch', kind: 'latch' }, L.latch));
    }
    if (ph === 'dusk') out.push({ id: 'box', kind: 'box', cx: L.box.x, cy: L.box.y - 55, r: L.box.r });
    if (ph === 'evening') out.push(Object.assign({ id: 'next', kind: 'next' }, L.slipH));
    if (ph !== 'dusk') out.push(Object.assign({ id: 'up', kind: 'up' }, L.upArrow));
  }
  return out;
}
function hitTarget(x, y) {
  for (const t of targets()) {
    if (t.r != null) { if (Math.hypot(x - t.cx, y - t.cy) <= t.r) return t; }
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
  if (S.phase === 'day') { S.boost = 6; return; } // tap to skip the reveal
  if (S.busy && S.phase !== 'title') { S.boost = 4; return; }
  const t = hitTarget(x, y); if (!t) return;
  const kind = t.kind === 'can' ? 'can' : t.kind === 'ready' ? 'mutschli' : (t.kind === 'rack' || t.kind === 'shelfWheel') ? 'wheel' : t.kind === 'shelfItem' ? 'good' : null;
  drag = { t, x0: x, y0: y, x, y, moved: false, uid: kind ? t.uid : null, kind };
}
function onMove(ev) {
  if (!drag) return; const [x, y] = toLogical(ev.clientX, ev.clientY); drag.x = x; drag.y = y;
  if (!drag.moved && drag.uid && Math.hypot(x - drag.x0, y - drag.y0) > 9) { drag.moved = true; au('sfx', 'pick'); }
}
function onUp(ev) {
  const d = drag; drag = null; if (!d) return;
  const [x, y] = toLogical(ev.clientX, ev.clientY);
  if (d.uid && d.moved) { dropItem(d, x, y); return; }
  activate(d.t);
}
function dropItem(d, x, y) {
  const L = lay(), dyA = AY(), mv = r => ({ x: r.x, y: r.y + dyA, w: r.w, h: r.h });
  const r = S.vis.rec[d.uid]; if (r) r.landT = gnow;
  if (d.kind === 'can') {
    const i = S.st.cans.findIndex(c => c.uid === d.uid); if (i < 0) return;
    if (inRect(x, y, mv(L.alp.kettleDrop))) toKettle(i);
    else if (inRect(x, y, mv(L.alp.cart))) toHut(i);
    else au('sfx', 'can');
  } else if (d.kind === 'mutschli') {
    const i = S.st.ready.findIndex(m => m.uid === d.uid);
    if (i >= 0 && inRect(x, y, mv(L.alp.cart))) sendMutschli(i);
  } else if ((d.kind === 'wheel' || d.kind === 'good') && orderAt(x, y)) {
    const o = orderAt(x, y), i = S.st.shelf.findIndex(it => it.uid === d.uid);
    if (i >= 0) fillOrder(o.id, 'shelf', i); else if (d.t.kind === 'rack') fillOrder(o.id, 'cellar', d.t.slot);
  } else if (d.kind === 'good') { au('sfx', 'drop');
  } else if (d.kind === 'wheel') {
    const onShelf = inRect(x, y, L.open);
    if (d.t.kind === 'rack' && onShelf) shelveWheel(d.t.slot);
    else if (d.t.kind === 'shelfWheel' && inRect(x, y, L.rackR)) unshelve(d.t.i);
    else au('sfx', 'wheel');
  }
}
function activate(t) {
  switch (t.kind) {
    case 'start': begin(); break;
    case 'can': toHut(t.i); break;          // tap: it rides to the wagon
    case 'kettle': pullCan(); break;       // tap the Kessi: it pulls in the next can
    case 'ready': sendMutschli(t.i); break; // tap a ready Mutschli: off to the wagon
    case 'make': make(t.make); break;
    case 'down': if (!S.busy && (S.phase === 'make' || S.phase === 'evening')) slide('hut'); break;
    case 'up': if (!S.busy) slide('alp'); break;
    case 'rack': shelveWheel(t.slot); break;
    case 'shelfWheel': unshelve(t.i); break;
    case 'shelfItem': if (S.vis.rec[t.uid]) S.vis.rec[t.uid].wig = gnow; break; // drag it onto an order
    case 'order': pullForOrder(t.order); break;
    case 'latch': closeDay(); break;
    case 'box': tip(); break;
    case 'buy': buy(t.bid); break;
    case 'next': nextDay(); break;
    case 'cow': tapCow(t.i); break;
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
  gnow += dt * 1000 * eff();
  try { stepClock(); update(dt * eff()); if (drawIt) draw(); }
  catch (e) { console.error(e); if (!frame.thrown) { frame.thrown = true; setTimeout(() => { throw e; }); } }
}
setInterval(() => {
  const t = performance.now();
  if (t - lastRAF > 250 && lastRAF) tick(t, false);
}, 100);
function update(dt) {
  updateCows(dt);
  const v = S.vis, st = S.st; if (!v || !st) return;
  if (!v.tipping) v.cashShown = st.cash; // the tin always shows the true cash
  if (S.phase !== 'day' && S.boost > 1 && !S.busy) S.boost = 1;
  // targets for every visible good: cans (alp space), shelf and cellar bench (hut space)
  const tg = {};
  st.cans.forEach((c, i) => { if (!S.hideCans.has(c.uid)) tg[c.uid] = canPos(i); });
  st.ready.forEach((m, i) => { if (!S.hideCans.has(m.uid)) tg[m.uid] = readyPos(i); });
  shelfModel().forEach((it, i) => { if (it) tg[it.uid] = spotPos(i); });
  for (const w of rackModel()) tg[w.uid] = rackPos(w.slot);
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
  if (!S.st) { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = PAL.paper; ctx.fillRect(0, 0, W, H); return; }
  const Ls = ensureLayers(), st = S.st, v = S.vis;
  drawBackdrop(ctx, Ls);
  ctx.setTransform(DPR * scale, 0, 0, DPR * scale, DPR * offX, DPR * offY);
  if (S.phase === 'title') { drawFence(st.lv.weide); drawCows(); drawTitle(); return; }
  // the alp
  drawFence(st.lv.weide); drawAlpRack(); drawKettle(); drawGauge();
  drawCows(); drawReady(); drawCans(); if (S.phase !== 'end') drawCart(); drawAlpHops();
  if (S.phase === 'evening' && S.view === 'alp' && !S.sliding) drawGhosts();
  if (S.view === 'alp' || S.sliding) drawChoice();
  if (S.phase === 'end') drawEnd();
  // the hut
  const dyG = GY();
  if (S.cam === 0) { ctx.save(); ctx.translate(0, dyG); drawLog(); ctx.restore(); } // the hut is below the screen: only the log reaches up
  else if (dyG < LH) {
    blitLayer(Ls.ground, dyG);
    ctx.save(); ctx.translate(0, dyG);
    drawHutBuilds(); drawBoard(); drawOrders(); drawShelf(); drawDoor(); drawRackBench(); drawBox(); drawChalkTake(); drawCoins(); drawPaidSlips(); drawLog();
    drawHops();
    ctx.restore();
  }
  drawHeli(); drawRain();
  if (S.dusk > 0) { ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .32 * S.dusk; ctx.fillStyle = '#E2BFA4'; ctx.fillRect(-offX / scale, -offY / scale, W / scale, H / scale); ctx.restore(); }
  drawUpArrow(); drawNotes(); drawTin(); drawSlipHud();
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
  const sg = drag.kind === 'good' ? shelfModel().find(m => m && m.uid === drag.uid) : null;
  const sprite = sg ? sg.sprite : drag.kind === 'can' ? 'kanne' : drag.kind === 'mutschli' ? 'mutschli' : 'laib', it = drag.kind === 'wheel' ? (rackModel().concat(shelfModel().filter(Boolean))).find(w => w.uid === drag.uid) : null;
  A.drawSprite(ctx, sprite, drag.x, drag.y + 24, { seed: A.strSeed(drag.uid), scale: 1.08, rot: .04, variant: it ? it.variant : 1 });
}
