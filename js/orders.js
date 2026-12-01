/* Kässeli client: js/orders.js
 * Owns: the paper order notes on the hut's left post (bible v4 §1, v5 §D, v6 §B: up to 4 in a 2 x 2 grid, buyer trust as pencil ticks, '+N' queued), filling them by drag or tap, the blush pay slips at the tip.
 * Exports (shared classic-script scope): orderRect orderAt drawOrders drawPaidSlips fillOrder pullForOrder orderEvent ordersPaid
 * Consumes events: order orderMissed orderGone (dawn), ticked filled (fill), orderPaid (tip)
 */
'use strict';
// open notes take the three slots on the post; a missed note shrinks to the left for its last day (scale .55)
function orderSlot(i) {
  const os = S.st.orders, o = os[i], missed = o && o.status === 'missed';
  const grp = missed ? z => z.status === 'missed' : o && o.status === 'open' ? z => z.status === 'open' : z => z.status !== 'missed';
  const j = os.slice(0, i).filter(grp).length;
  // v6: up to 4 open notes in a 2 x 2 grid left of the board; missed notes shrink into a row below for their last day
  return missed ? { x: 20 + Math.min(j, 3) * 108, y: 512, s: .5 } : { x: 20 + (j % 2) * 214, y: 178 + Math.floor(Math.min(j, 3) / 2) * 164, s: .95 };
}
function orderRect(i) { const q = orderSlot(i); return { x: q.x, y: q.y, w: 212 * q.s, h: 162 * q.s }; }
// the open order note under a hut-space point, or null
function orderAt(x, y) {
  const os = S.st.orders;
  for (let i = os.length - 1; i >= 0; i--) if (os[i].status === 'open' && inRect(x, y, orderRect(i))) return os[i]; // the top note wins
  return null;
}
function drawOrders() {
  const v = S.vis, os = S.st.orders, L = lay();
  os.forEach((o, i) => {
    const q = orderSlot(i), r = { x: q.x, y: q.y, w: 212, h: 162 }, p = clamp((gnow - (v.orderT[o.id] || -1e9)) / 500, 0, 1);
    const fold = o.status === 'filled' ? clamp((gnow - (v.foldT[o.id] || -1e9)) / 650, 0, 1) : 0;
    if (fold >= 1) return; // folded into the box
    const wv = v.wig['o' + o.id], wig = wv && gnow - wv < 300 ? Math.sin((gnow - wv) / 30) * 4 : 0;
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    ctx.save();
    if (fold > 0) {
      const f = easeInOut(fold);
      ctx.translate(lerp(0, L.box.x - cx, f), lerp(0, L.box.y - 60 - cy, f));
      ctx.translate(cx, cy); ctx.scale(1 - f * .8, 1 - f * .85); ctx.translate(-cx, -cy);
    }
    ctx.translate(wig, (1 - easeBack(p)) * -40);
    if (q.s !== 1) { ctx.translate(q.x, q.y); ctx.scale(q.s, q.s); ctx.translate(-q.x, -q.y); }
    noteCard(r.x, r.y, r.w, r.h, 4200 + i * 7, i % 2 ? .014 : -.012, PAL.paper);
    txt(o.buyer, r.x + 12, r.y + 36, fHand(fitFont(o.buyer, fHand, 30, r.w - 24)), PAL.ink);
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
    ctx.restore(); // noteCard
    ctx.restore();
  });
  const q = S.st.orderQueue.length; if (q) txt('+' + q, 444, 160, fHand(36), PAL.red, { align: 'right' });
}
// tonight's order pay, one blush slip per order beside the box
function drawPaidSlips() {
  const v = S.vis; if (!v.paid.length) return;
  v.paid.forEach((pd, k) => {
    const p = clamp((gnow - pd.t) / 400, 0, 1), x = 1250, y = 470 - k * 64 + (1 - easeBack(p)) * 30;
    noteCard(x, y, 220, 52, 4300 + k * 3, -.01, PAL.blush);
    const s = pd.buyer + ' +' + money(pd.pay);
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
  const i = st.orders.findIndex(o => o.id === orderId), R0 = orderRect(Math.max(0, i));
  for (const e of r.events) {
    if (e.type === 'ticked') {
      v.tickT[e.uid] = gnow + 380; au('sfx', 'chalk');
      if (rc) v.hops.push({ sprite, variant, x0: rc[0], y0: rc[1], x1: R0.x + R0.w / 2, y1: R0.y + R0.h / 2 + 20, t: gnow, dur: 380, s: .8, fade: 1 });
      delete v.rec[e.uid];
    } else if (e.type === 'filled') { v.foldT[e.order] = gnow + 700; au('sfx', 'note'); }
    else unrendered(e);
  }
  return true;
}
// tap a note: it pulls in the next good it still needs (shelf first, then the wagon, then the cellar)
function pullForOrder(orderId) {
  const f = E.findFill(S.st, orderId);
  if (!f) { S.vis.wig['o' + orderId] = gnow; au('sfx', 'refuse'); return false; }
  return fillOrder(orderId, f.from, f.ref);
}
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
