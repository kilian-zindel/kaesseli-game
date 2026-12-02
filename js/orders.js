/* Kässeli client: js/orders.js
 * Owns: the paper order notes on the hut's left post (bible v4 §1, v5 §D, v6 §B: up to 4 in a 2 x 2 grid, buyer trust as pencil ticks, '+N' queued), filling them by drag or tap, the blush pay slips at the tip.
 *   v7: the order post on the alp (compact notes: goods as sprites, tick = filled, faint ring = on the wagon now; tap = load what it needs),
 *   the morning popup (new and missed notes in the centre, one tap dismisses all), a note tap at the hut fills all it can from the shelf and the wagon.
 * Exports (shared classic-script scope): orderRect orderAt drawOrders drawPaidSlips fillOrder pullForOrder pullAllForOrder orderEvent ordersPaid drawPost postRect postTap drawPopup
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
    drawNoteFace(o, r, i);
    ctx.restore(); // noteCard
    ctx.restore();
  });
  const q = S.st.orderQueue.length; if (q) txt('+' + q, 444, 160, fHand(36), PAL.red, { align: 'right' });
}
// one full note (212 x 162 at r), used on the hut post and in the morning popup; leaves one ctx.save open (noteCard)
function drawNoteFace(o, r, i) {
  const v = S.vis;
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
  attiDid('due', orderId);
  const i = st.orders.findIndex(o => o.id === orderId), R0 = orderRect(Math.max(0, i));
  for (const e of r.events) {
    if (e.type === 'ticked') {
      v.tickT[e.uid] = gnow + 380; au('sfx', 'chalk');
      if (rc) v.hops.push({ sprite, variant, x0: rc[0], y0: rc[1], x1: R0.x + R0.w / 2, y1: R0.y + R0.h / 2 + 20, t: gnow, dur: 380, s: .8, fade: 1 });
      delete v.rec[e.uid];
    } else if (e.type === 'filled') {
      v.foldT[e.order] = gnow + 700; au('sfx', 'note');
      const o = S.st.orders.find(x => x.id === e.order); if (o && o.items.length >= 3) au('sting', 'order'); // a big order filled: the organ, maybe (audio decides)
    }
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
// v7: a note tap at the hut fills everything it can from the shelf and the wagon (wheels in the cellar must come down on the wagon first)
function pullAllForOrder(orderId) {
  let n = 0;
  for (let g = 0; g < 6; g++) {
    const f = E.findFill(S.st, orderId); if (!f || f.from === 'cellar') break;
    if (!fillOrder(orderId, f.from, f.ref, n > 0)) break; n++;
  }
  if (!n) { S.vis.wig['o' + orderId] = gnow; au('sfx', 'refuse'); return false; }
  return true;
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

// ---------------------------------------------------------------- v7: the order post on the alp (alp space; 2 x 2 compact notes, '+N' queued)
const POST_SPRITE = { milch: ['kanne', 1, .34], mutschli: ['mutschli', 1, .36], jung: ['laib', 1, .46], halbhart: ['laib', 2, .46], alt: ['laib', 3, .46], berg: ['berg', 4, .46] };
function postOpen() { return S.st.orders.filter(o => o.status === 'open').slice(0, 4); }
function postRect(j) { const P = lay().post; return { x: P.x + 8 + (j % 2) * 154, y: P.y + 10 + Math.floor(j / 2) * 92, w: 150, h: 84 }; }
// how many of each good the wagon holds now, handed out to the notes' open items in post order
function wagonMarks() {
  const have = {}; stacksOf(S.st).forEach(z => { have[z.good] = (have[z.good] || 0) + z.n; });
  const out = {};
  for (const o of postOpen()) o.items.forEach((it, k) => { if (!it.uid && have[it.good] > 0) { have[it.good]--; out[o.id + ':' + k] = 1; } });
  return out;
}
function drawPost() {
  if (!S.st || S.phase === 'title' || S.phase === 'end') return;
  const P0 = lay().post, dy = AY(), v = S.vis, st = S.st, open = postOpen(), marks = wagonMarks();
  const P = Object.assign({}, P0, { h: open.length > 2 ? P0.h : P0.h - 92, w: open.length > 1 ? P0.w : P0.w - 154 }); // the board fits the notes that hang
  ctx.save(); ctx.translate(0, dy);
  // a Swiss notice board: two posts that stand behind the Keller rack, a timber board, a small shingle roof
  const post = mix(PAL.barn, PAL.ink, .2), wood = mix(PAL.barn, PAL.paper, .34);
  gfill(ctx, rectPts(P.x + 78, P.y + P.h - 6, 10, 520 - (P.y + P.h)), post, 4601, { amp: .5, mottle: false }); // clear of the Keller label (x < 76)
  gfill(ctx, rectPts(P.x + 126, P.y + P.h - 6, 10, 520 - (P.y + P.h)), post, 4602, { amp: .5, mottle: false });
  gfill(ctx, rectPts(P.x, P.y, P.w, P.h), wood, 4603, { amp: 1.2, blobs: 5 });
  A.plane(ctx, rectPts(P.x, P.y, P.w, P.h), rectPts(P.x - 4, P.y - 4, P.w + 8, 22), mix(PAL.barn, PAL.ink, .12), 4604); // under the roof
  ctx.save(); ctx.globalAlpha *= .25; for (let k = 1; k < 6; k++) pline(sline(P.x + 6, P.y + k * P.h / 6, P.x + P.w - 6, P.y + k * P.h / 6 + 1), mix(PAL.barn, PAL.ink, .3), 1, 4610 + k); ctx.restore();
  gfill(ctx, [[P.x - 12, P.y + 4], [P.x + 14, P.y - 16], [P.x + P.w - 14, P.y - 16], [P.x + P.w + 12, P.y + 4]], mix(PAL.stone, PAL.ink, .2), 4605, { amp: .8, mottle: false });
  open.forEach((o, j) => {
    const r = postRect(j), p = clamp((gnow - (v.postT[o.id] || -1e9)) / 450, 0, 1);
    if (p <= 0) return;
    const wv = v.wig['p' + o.id], wig = wv && gnow - wv < 300 ? Math.sin((gnow - wv) / 30) * 4 : 0;
    ctx.save(); ctx.translate(wig, (1 - easeBack(p)) * -30); ctx.globalAlpha *= p;
    noteCard(r.x, r.y, r.w, r.h, 4620 + j * 5, j % 2 ? .012 : -.01, PAL.paper);
    const late = o.due - st.day <= 1;
    txt(o.buyer, r.x + 8, r.y + 26, fHand(fitFont(o.buyer, fHand, 24, r.w - 16)), PAL.ink);
    txt(T('dueShort', o.due), r.x + 8, r.y + r.h - 7, fHand(20), late ? PAL.red : PAL.ink, { alpha: late ? 1 : .75 });
    const n = o.items.length, gap = Math.min(30, (r.w - 20) / n), x0 = r.x + r.w / 2 - (n - 1) * gap / 2;
    o.items.forEach((it, k) => {
      const sp = POST_SPRITE[it.good] || ['laib', 1, .48], x = x0 + k * gap, y = r.y + 56;
      if (marks[o.id + ':' + k]) pline(ell(x, y - 7, 14, 12, 14).concat([[x + 14, y - 7]]), PAL.red, 1.4, 4640 + k + j * 7, 1, .45);
      A.drawSprite(ctx, sp[0], x, y, { seed: 4650 + k, scale: sp[2], variant: sp[1], alpha: it.uid ? .55 : 1 });
      if (it.uid) pline([[x - 9, y - 12], [x - 3, y - 4], [x + 11, y - 26]], PAL.red, 2.4, 4660 + k + j * 7, clamp((gnow - (v.tickT[it.uid] || -1e9)) / 250, 0, 1));
    });
    txt(money(o.pay), r.x + r.w - 8, r.y + r.h - 7, fHand(20), PAL.red, { align: 'right' });
    ctx.restore(); ctx.restore();
  });
  const q = st.orderQueue.length + Math.max(0, st.orders.filter(o => o.status === 'open').length - 4);
  if (q) txt('+' + q, P.x + P.w + 30, P.y + 34, fHand(32), PAL.red, { align: 'right' });
  ctx.restore();
}
// tap a note on the post: load onto the wagon what it still needs from the alp (cans, ready Mutschli, cellar wheels of the right age)
function postTap(orderId) {
  if (!canLoad()) return false;
  const st = S.st, o = st.orders.find(x => x.id === orderId && x.status === 'open'); if (!o) return false;
  const need = {}; o.items.forEach(it => { if (!it.uid) need[it.good] = (need[it.good] || 0) + 1; });
  st.shelf.concat([]).forEach((it, i) => { const g = E.goodOf(st, 'shelf', i).good; if (need[g]) need[g]--; });
  stacksOf(st).forEach(z => { if (need[z.good]) need[z.good] = Math.max(0, need[z.good] - z.n); });
  let n = 0;
  for (const g in need) for (let c = 0; c < need[g]; c++) {
    const s2 = S.st; let ok = false;
    if (g === 'milch' && s2.cans.length) ok = loadCan(s2.cans.length - 1, n);
    else if (g === 'mutschli' && s2.ready.length) ok = loadReady(0, n);
    else { const w = s2.cellar.filter(x => x.at === 'cellar' && !x.pending && E.wheelGood(x) === g).sort((a, b) => b.age - a.age)[0]; if (w) ok = loadWheel(w.slot, n); }
    if (ok) n++;
  }
  if (!n) { S.vis.wig['p' + orderId] = gnow; au('sfx', 'refuse'); return false; }
  return true;
}
// the morning popup: the new (and the struck) notes slide into the centre; one tap anywhere sends them to the post
function drawPopup() {
  const pp = S.vis && S.vis.popup; if (!pp) return;
  const os = pp.ids.map(id => S.st.orders.find(o => o.id === id)).filter(Boolean);
  const out = pp.outT ? clamp((gnow - pp.outT) / 450, 0, 1) : 0, n = os.length, sc = 1.25, w = 212 * sc, gap = 30;
  const x0 = LW / 2 - (n * w + (n - 1) * gap) / 2;
  ctx.save(); ctx.globalAlpha *= (1 - out) * .35; ctx.fillStyle = PAL.paper; ctx.fillRect(-offX / scale, -offY / scale, W / scale, H / scale); ctx.restore();
  os.forEach((o, k) => {
    const p = clamp((gnow - pp.t - k * 220) / 520, 0, 1); if (p <= 0) return;
    const j = postOpen().indexOf(o), dst = j >= 0 ? postRect(j) : { x: lay().post.x + 80, y: lay().post.y + 40, w: 150, h: 84 };
    const bx = x0 + k * (w + gap), by = 250, f = easeInOut(out);
    const x = lerp(bx, dst.x, f), y = lerp(by + (1 - easeBack(p)) * -80, dst.y + AY(), f), s2 = lerp(sc, dst.w / 212, f) ;
    ctx.save(); ctx.globalAlpha *= p * (1 - out * .6); ctx.translate(x, y); ctx.scale(s2, s2);
    drawNoteFace(o, { x: 0, y: 0, w: 212, h: 162 }, 40 + k);
    ctx.restore(); ctx.restore();
    if (!out) txt(o.status === 'missed' ? T('orderLate') : T('newOrder'), bx + w / 2, by - 22, fHand(34), PAL.red, { align: 'center', upto: clamp((gnow - pp.t - k * 220 - 300) / 500, 0, 1) });
  });
  if (!pp.outT && gnow - pp.t > 900) txt(T('tap'), LW / 2, 250 + 162 * sc + 60, fHand(32), PAL.ink, { align: 'center', alpha: .7, upto: clamp((gnow - pp.t - 900) / 500, 0, 1) });
}
