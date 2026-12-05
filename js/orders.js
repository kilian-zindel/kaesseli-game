/* Kässeli client: js/orders.js
 * Owns: the order notes. v7.2: full notes at the hut, left of the board (drawHutOrders); the mini row only on the alp. v7.1: one row of small notes along the top of both views (goods as sprites, tick = filled, faint ring = on the wagon now, due day, pay, '+N' queued);
 *   on the alp a tap only wiggles; at the hut a tap (or a drop) puts ONE fitting item on the note (wagon first, then shelf). The morning popup (one tap dismisses all), the blush pay slips at the tip.
 * Exports (shared classic-script scope): payOut drawPayCoins rowShown rowRect hutShown drawHutOrders noteRectOf orderRect orderAt drawOrderRow drawNoteFace drawPaidSlips fillOrder pickFill pullForOrder miniTap orderEvent ordersPaid drawPopup
 * Consumes events: order orderMissed orderGone (dawn), ticked filled (fill: v8.2 pays into the cash then, cashAfter), orderPaid (tip, older econ only)
 */
'use strict';
// v7.1 (bible §B): the open orders hang as small notes in one row along the top of both views (screen space), right-aligned,
// ending left of the evening slip and the tin. A filled note folds into the Kässeli box; '+N' = waiting in the queue or beyond the row.
function rowOrders() {
  const v = S.vis;
  return S.st.orders.filter(o => o.status === 'open');
}
function rowShown() { return rowOrders().slice(0, lay().row.max); }
function rowRect(j, n) { const R = lay().row; n = n == null ? rowShown().length : n; return { x: R.x1 - (n - j) * (R.w + R.gap) + R.gap, y: R.y, w: R.w, h: R.h }; }
// v7.2 (bible §E): at the hut the open orders hang as full notes (212 x 162, the pre-v7.1 look) in the free strip left of the chalkboard,
// above the wagon: a zigzag fan, each newer note a little lower and overlapping the one before, newest on top; past 4 a '+N'. Hut space.
const HUT_NOTES = { max: 4, x: [16, 232], y0: 168, dy: 118, w: 212, h: 162 };
function hutOrders() { const v = S.vis; return S.st.orders.filter(o => o.status === 'open' || (o.status === 'filled' && gnow - (v.foldT[o.id] || -1e9) < 650)); }
function hutShown() { return hutOrders().slice(0, HUT_NOTES.max); }
function hutRect(j) { const N = HUT_NOTES; return { x: N.x[j % 2], y: N.y0 + j * N.dy, w: N.w, h: N.h }; }
const hutView = () => S.view === 'hut' && !S.sliding;
// the drawn rect of an order's note on the current view (smoothed), or null when it is not shown
function noteRectOf(id) {
  if (hutView()) { const os = hutShown(), j = os.findIndex(o => o.id === id); if (j < 0) return null; const r = hutRect(j), p = S.vis.hutXY && S.vis.hutXY[id]; return p ? Object.assign(r, { x: p[0], y: p[1] }) : r; }
  const os = rowShown(), j = os.findIndex(o => o.id === id); if (j < 0) return null; const r = rowRect(j, os.length), x = S.vis.rowX[id]; return x != null ? Object.assign(r, { x }) : r;
}
function shownOrders() { return hutView() ? hutShown() : rowShown(); }
function orderRect(i) { const o = S.st.orders[i]; return (o && noteRectOf(o.id)) || rowRect(0, 1); }
// the open order note under a screen point (hut drops), or null; the top (newest) note wins
function orderAt(x, y) { const os = shownOrders(); for (let k = os.length - 1; k >= 0; k--) { const o = os[k]; if (o.status !== 'open') continue; const r = noteRectOf(o.id); if (r && inRect(x, y, r)) return o; } return null; }
function drawHutOrders() {
  const v = S.vis, st = S.st, L = lay(); if (!st) return;
  if ((S.phase === 'day' || S.phase === 'dusk' || S.phase === 'evening') && Object.keys(v.log).length) return; // the night's log stands there then
  const os = hutShown(), dt = Math.min(.05, (gnow - (v.hutT || gnow)) / 1000); v.hutT = gnow; v.hutXY = v.hutXY || {};
  os.forEach((o, j) => {
    const t = hutRect(j), p0 = v.hutXY[o.id], k = clamp(dt * 9, 0, 1);
    v.hutXY[o.id] = p0 ? [lerp(p0[0], t.x, k), lerp(p0[1], t.y, k)] : [t.x, t.y];
    const r = { x: v.hutXY[o.id][0], y: v.hutXY[o.id][1], w: t.w, h: t.h };
    const fold = o.status === 'filled' ? clamp((gnow - (v.foldT[o.id] || -1e9)) / 650, 0, 1) : 0;
    if (fold >= 1) return;
    const wv = v.wig['o' + o.id], wig = wv && gnow - wv < 300 ? Math.sin((gnow - wv) / 30) * 4 : 0, cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.save();
    if (fold > 0) { const f = easeInOut(fold); ctx.globalAlpha *= 1 - f; ctx.translate(cx, cy - f * 20); ctx.scale(1 - f * .5, 1 - f * .7); ctx.translate(-cx, -cy); } // v8.2: done, it folds away where it hangs (its pay flies to the cash)
    ctx.translate(wig, 0);
    drawNoteFace(o, r, j);
    ctx.restore(); ctx.restore();
  });
  const q = st.orderQueue.length + Math.max(0, hutOrders().filter(o => o.status === 'open').length - os.filter(o => o.status === 'open').length);
  if (q) { const r = hutRect(Math.max(0, os.length - 1)); txt('+' + q, os.length ? r.x + r.w - 6 : r.x + 20, os.length ? r.y + r.h + 42 : r.y + 40, fHand(40), PAL.red, { align: os.length ? 'right' : 'left' }); }
}
const POST_SPRITE = { milch: ['kanne', 1, .5], mutschli: ['mutschli', 1, .62], jung: ['laib', 1, .66], halbhart: ['laib', 2, .66], alt: ['laib', 3, .66], berg: ['berg', 4, .66] };
// how many of each good the wagon holds now, handed out to the notes' open items in row order (a faint ring = it is on the wagon)
function wagonMarks() {
  const have = {}; stacksOf(S.st).forEach(z => { have[z.good] = (have[z.good] || 0) + z.n; });
  const out = {};
  for (const o of rowShown()) if (o.status === 'open') // v8: the row's own notes (shownOrders flips with the slide) o.items.forEach((it, k) => { if (!it.uid && have[it.good] > 0) { have[it.good]--; out[o.id + ':' + k] = 1; } });
  return out;
}
function drawOrderRow() {
  if (!S.st || S.phase === 'title' || S.phase === 'end' || S.phase === 'boot' || S.cam >= 1) return; // v7.2: no top row at the hut
  ctx.save(); ctx.globalAlpha *= 1 - S.cam;
  const v = S.vis, st = S.st, os = rowShown(), marks = wagonMarks(), L = lay(), dt = Math.min(.05, (gnow - (v.rowT || gnow)) / 1000); v.rowT = gnow;
  os.forEach((o, j) => {
    const r = rowRect(j, os.length), p = clamp((gnow - (v.postT[o.id] || -1e9)) / 450, 0, 1);
    if (p <= 0) return;
    const x0 = v.rowX[o.id]; v.rowX[o.id] = x0 == null ? r.x : lerp(x0, r.x, clamp(dt * 9, 0, 1)); r.x = v.rowX[o.id];
    const wv = v.wig['o' + o.id], wig = wv && gnow - wv < 300 ? Math.sin((gnow - wv) / 30) * 4 : 0;
    const fold = o.status === 'filled' ? clamp((gnow - (v.foldT[o.id] || -1e9)) / 650, 0, 1) : 0;
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.save();
    if (fold > 0) { const f = easeInOut(fold); ctx.globalAlpha *= 1 - f; ctx.translate(cx, cy - f * 14); ctx.scale(1 - f * .5, 1 - f * .7); ctx.translate(-cx, -cy); }
    ctx.translate(wig, (1 - easeBack(p)) * -30); ctx.globalAlpha *= p;
    noteCard(r.x, r.y, r.w, r.h, 4620 + j * 5, j % 2 ? .012 : -.01, PAL.paper);
    const late = o.due - st.day <= 1;
    const n = o.items.length, gap = Math.min(46, (r.w - 40) / Math.max(1, n - 1)), xs = r.x + r.w / 2 - (n - 1) * gap / 2;
    o.items.forEach((it, k) => {
      const sp = POST_SPRITE[it.good] || ['laib', 1, .66], x = xs + k * gap, y = r.y + 50;
      if (marks[o.id + ':' + k]) pline(ell(x, y - 10, 22, 17, 14).concat([[x + 22, y - 10]]), PAL.red, 1.5, 4640 + k + j * 7, 1, .55);
      A.drawSprite(ctx, sp[0], x, y, { seed: 4650 + k, scale: sp[2], variant: sp[1], alpha: it.uid ? .5 : 1 });
      if (it.uid) pline([[x - 11, y - 14], [x - 3, y - 4], [x + 14, y - 32]], PAL.red, 2.8, 4660 + k + j * 7, clamp((gnow - (v.tickT[it.uid] || -1e9)) / 250, 0, 1));
    });
    txt(T('dueShort', o.due), r.x + 10, r.y + r.h - 9, fHand(24), late ? PAL.red : PAL.ink, { alpha: late ? 1 : .8 });
    txt(money(o.pay), r.x + r.w - 10, r.y + r.h - 9, fHand(24), PAL.red, { align: 'right' });
    ctx.restore(); ctx.restore();
  });
  const q = st.orderQueue.length + Math.max(0, rowOrders().filter(o => o.status === 'open').length - os.filter(o => o.status === 'open').length);
  if (q) { const r = rowRect(0, os.length || 1); txt('+' + q, r.x - 12, r.y + 48, fHand(36), PAL.red, { align: 'right' }); }
  ctx.restore();
}
// one full note (212 x 162 at r), used on the hut post and in the morning popup; leaves one ctx.save open (noteCard)
function drawNoteFace(o, r, i) {
  const v = S.vis;
    noteCard(r.x, r.y, r.w, r.h, 4200 + i * 7, i % 2 ? .014 : -.012, PAL.paper);
    txt(BUYERN(o.buyer), r.x + 12, r.y + 36, fHand(fitFont(BUYERN(o.buyer), fHand, 30, r.w - 24)), PAL.ink);
    for (let t = 0; t < (o.trust || 0); t++) pline([[r.x + 14 + t * 14, r.y + 50], [r.x + 18 + t * 14, r.y + 56], [r.x + 25 + t * 14, r.y + 44]], PAL.red, 1.8, 4260 + t + i * 5);
    o.items.forEach((it, k) => {
      const x = r.x + 10 + (k % 2) * 102, y = r.y + 82 + Math.floor(k / 2) * 26;
      pline([[x, y - 14], [x + 12, y - 14], [x + 12, y - 2], [x, y - 2], [x, y - 14]], PAL.ink, 1.3, 4230 + k, 1, .7);
      txt(GOODN(it.good), x + 17, y, fHand(fitFont(GOODN(it.good), fHand, 25, 76)), PAL.ink);
      if (it.uid) pline([[x - 1, y - 9], [x + 4, y - 2], [x + 15, y - 20]], PAL.red, 2.4, 4240 + k, clamp((gnow - (v.tickT[it.uid] || -1e9)) / 250, 0, 1));
    });
    txt(T('until', o.due), r.x + 10, r.y + r.h - 12, fHand(22), PAL.ink, { alpha: .8 });
    txt(T('pays', money(o.pay)), r.x + r.w - 12, r.y + r.h - 12, fHand(fitFont(T('pays', money(o.pay)), fHand, 24, 104)), PAL.red, { align: 'right' });
    if (o.status === 'missed') {
      const up = clamp((gnow - (v.missT[o.id] || -1e9)) / 400, 0, 1);
      pline(sline(r.x + 8, r.y + 20, r.x + r.w - 8, r.y + r.h - 20), PAL.red, 2.4, 4250 + i, up);
      pline(sline(r.x + 8, r.y + r.h - 20, r.x + r.w - 8, r.y + 20), PAL.red, 2.4, 4251 + i, up);
    }
}
// v8.2 (econ: 'filled' carries cashAfter): an order pays the moment it is filled. As its note folds away, three blush coins arc from it into the
// money display (screen space), one soft coin each as it lands; the display counts the pay in over 600 ms and a small red '+N.-' shows under it
const PAY_FLY = 560;
function payOut(e, R) {
  const v = S.vis, gy = hutView() ? GY() : 0, x0 = R.x + R.w / 2, y0 = R.y + R.h / 2 + gy; v.payCoins = v.payCoins || [];
  for (let c = 0; c < 3; c++) { const t = gnow + 700 + c * 110; v.payCoins.push({ t, x0: x0 + (c - 1) * 16, y0, k: c }); sleep(700 + c * 110 + PAY_FLY).then(() => au('coin', c, 'round')); }
  cashIn(e.pay, 700 + PAY_FLY, 600); v.payLbl = { t: gnow + 700 + PAY_FLY, s: '+' + money(e.pay) };
}
function drawPayCoins() {
  const v = S.vis; if (!v || !S.st) return; const tin = lay().tin, tx = tin.x + tin.w / 2, ty = tin.y + 14;
  if (v.payCoins && v.payCoins.length) {
    v.payCoins = v.payCoins.filter(c => gnow < c.t + PAY_FLY);
    for (const c of v.payCoins) {
      const p = (gnow - c.t) / PAY_FLY; if (p < 0) continue; const q = easeInOut(p), x = lerp(c.x0, tx, q), y = Math.max(16, lerp(c.y0, ty, q) - Math.sin(p * Math.PI) * 30);
      ctx.fillStyle = PAL.blush; lumpy(ctx, ell(x, y, 10, 5, 12), 1240 + c.k, .6); ctx.fill();
      ctx.fillStyle = mix(PAL.blush, PAL.ink, .2); lumpy(ctx, ell(x, y + 2.5, 10, 2.5, 10), 1250 + c.k, .4); ctx.fill();
    }
  }
  const l = v.payLbl; if (l) { const p = (gnow - l.t) / 1500; if (p >= 1) v.payLbl = null; else if (p >= 0) txt(l.s, tx, tin.y + tin.h + 34 - p * 6, fHand(30), PAL.red, { align: 'center', alpha: clamp((1 - p) / .3, 0, 1) }); }
}
// tonight's order pay, one blush slip per order beside the box (only an older econ pays orders at the tip)
function drawPaidSlips() {
  const v = S.vis; if (!v.paid.length) return;
  v.paid.forEach((pd, k) => {
    const p = clamp((gnow - pd.t) / 400, 0, 1), x = 1250, y = 470 - k * 64 + (1 - easeBack(p)) * 30;
    noteCard(x, y, 220, 52, 4300 + k * 3, -.01, PAL.blush);
    const s = BUYERN(pd.buyer) + ' +' + money(pd.pay);
    txt(s, x + 110, y + 36, fHand(fitFont(s, fHand, 28, 200)), PAL.ink, { align: 'center', upto: p });
    ctx.restore();
  });
}
function fillOrder(orderId, from, ref, quiet) {
  if ((S.phase !== 'make' && S.phase !== 'dawn') || S.busy || S.sliding || S.view !== 'hut') return false;
  const st = S.st, v = S.vis;
  let uid = null, sprite = 'laib', variant = 1, rc = null;
  if (from === 'shelf') { const m = modelShelf(st)[ref]; if (m) { uid = m.uid; sprite = m.sprite; variant = m.variant; } }
  else if (from === 'wagon') { const it = st.wagon[ref]; if (it) { uid = it.uid; const sp = goodSprite(E.goodOf(st, 'wagon', ref).good); sprite = sp[0]; variant = sp[1]; const si = wagonStacks().findIndex(s => s.uids.indexOf(uid) >= 0); if (si >= 0) rc = stackPos(si); } }
  else { const w = st.cellar.find(c => c.slot === ref && c.at === 'cellar'); if (w) { uid = w.uid; variant = wheelVar(w); sprite = wheelSprite(w); rc = [-40, 420]; } } // the cellar is up at the alp: the wheel comes in from the side
  if (!rc && uid && v.rec[uid]) rc = [v.rec[uid].x, v.rec[uid].y];
  const r = apply(from === 'cellar' ? { t: 'fill', order: orderId, from, slot: ref } : { t: 'fill', order: orderId, from, i: ref });
  if (!r.ok) { v.wig['o' + orderId] = gnow; if (!quiet) au('sfx', 'refuse'); return false; }
  attiDid('due', orderId);
  const R0 = noteRectOf(orderId) || rowRect(0, 1);
  for (const e of r.events) {
    if (e.type === 'ticked') {
      v.tickT[e.uid] = gnow + 380; au('sfx', 'chalk');
      if (rc) v.hops.push({ sprite, variant, x0: rc[0], y0: rc[1], x1: R0.x + R0.w / 2, y1: R0.y + R0.h / 2 + 20, t: gnow, dur: 380, s: .8, fade: 1 });
      delete v.rec[e.uid];
    } else if (e.type === 'filled') {
      v.foldT[e.order] = gnow + 700; au('sfx', 'note');
      if (e.cashAfter != null) payOut(e, R0); // v8.2: the pay goes into the cash now (no more at the tip)
      const o = S.st.orders.find(x => x.id === e.order); if (o && o.items.length >= 3) au('sting', 'order'); // a big order filled: the organ, maybe (audio decides)
    }
    else unrendered(e);
  }
  return true;
}
// v7.1: a note tap at the hut puts ONE fitting item on it: from the wagon first, then the shelf (wheels in the cellar must come down first)
function pickFill(orderId) {
  const st = S.st, o = st.orders.find(x => x.id === orderId && x.status === 'open'); if (!o) return null;
  const need = o.items.filter(it => !it.uid).map(it => it.good);
  for (const src of ['wagon', 'shelf']) for (let i = 0; i < st[src].length; i++) { const g = E.goodOf(st, src, i); if (g && need.indexOf(g.good) >= 0) return { from: src, ref: i }; }
  return null;
}
function pullForOrder(orderId) {
  const f = pickFill(orderId);
  if (!f) { S.vis.wig['o' + orderId] = gnow; au('sfx', 'refuse'); return false; }
  return fillOrder(orderId, f.from, f.ref);
}
// v7.1: on the alp a note only wiggles (bible §B: no auto-load)
function miniTap(orderId) { S.vis.wig['o' + orderId] = gnow; if (S.tut) S.tut.ack = true; /* v7.2: the tutorial's circled note */ au('sfx', 'note'); return true; }
async function orderEvent(e) {
  const v = S.vis;
  if (e.type === 'order') { v.orderT[e.id] = gnow + 1300; v.newOrder = S.st.day; au('sfx', 'slip'); await sleep(200); }
  else if (e.type === 'orderMissed') { v.missT[e.order] = gnow + 1300; for (const b of e.back) if (b.to === 'cellar') v.flash[b.uid] = gnow; au('sfx', 'refuse'); await sleep(200); }
  else if (e.type === 'orderGone') { au('sfx', 'slip'); await sleep(120); }
}
async function ordersPaid(events) {
  const v = S.vis; let k = 0;
  for (const e of events) if (e.type === 'orderPaid') {
    v.paid.push({ buyer: e.buyer, pay: e.pay, t: gnow });
    for (let c = 0; c < 3; c++) { addCoin('blush', 40 + k * 3 + c); au('coin', k * 3 + c, 'round'); await sleep(90); }
    k++; await sleep(250);
  }
}

// the morning popup: the new (and the struck) notes slide into the centre; one tap anywhere sends them up into the row
function drawPopup() {
  const pp = S.vis && S.vis.popup; if (!pp) return;
  const os = pp.ids.map(id => S.st.orders.find(o => o.id === id)).filter(Boolean);
  const out = pp.outT ? clamp((gnow - pp.outT) / 450, 0, 1) : 0, n = os.length, sc = 1.25, w = 212 * sc, gap = 30;
  const x0 = LW / 2 - (n * w + (n - 1) * gap) / 2;
  ctx.save(); ctx.globalAlpha *= (1 - out) * .35; ctx.fillStyle = PAL.paper; ctx.fillRect(-offX / scale, -offY / scale, W / scale, H / scale); ctx.restore();
  os.forEach((o, k) => {
    const p = clamp((gnow - pp.t - k * 220) / 520, 0, 1); if (p <= 0) return;
    const bx = x0 + k * (w + gap), by = 290, f = easeInOut(out);
    const dst = noteRectOf(o.id) || { x: bx + 60, y: by + 260, w: 120 }; // a missed note just drops away
    const x = lerp(bx, dst.x, f), y = lerp(by + (1 - easeBack(p)) * -80, dst.y, f), s2 = lerp(sc, dst.w / 212, f);
    ctx.save(); ctx.globalAlpha *= p * (1 - out * .6); ctx.translate(x, y); ctx.scale(s2, s2);
    drawNoteFace(o, { x: 0, y: 0, w: 212, h: 162 }, 40 + k);
    ctx.restore(); ctx.restore();
    if (!out) txt(o.status === 'missed' ? T('orderLate') : T('newOrder'), bx + w / 2, by - 22, fHand(34), PAL.red, { align: 'center', upto: clamp((gnow - pp.t - k * 220 - 300) / 500, 0, 1) });
  });
  if (!pp.outT && gnow - pp.t > 900) txt(T('tap'), LW / 2, 290 + 162 * sc + 60, fHand(32), PAL.ink, { align: 'center', alpha: .7, upto: clamp((gnow - pp.t - 900) / 500, 0, 1) });
}
