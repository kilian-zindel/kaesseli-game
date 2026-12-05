/* Kässeli client: js/wagon.js
 * Owns: the wagon (bible v5 §B): screen-space, bottom-left on both views; its load as stacks by good (one sprite + a pencil count), stack hit-boxes,
 *   tap one / drag all, loading from the alp (cans, ready Mutschli, cellar wheels), unloading home, stocking the shelf, unstocking.
 * Exports (shared classic-script scope): wagonStacks stackRect stackPos drawWagon loadCan loadReady loadWheel tapStack dragStack unstock wagonFreeze wagonDrop
 * Consumes events: loaded unloaded stocked unstocked
 */
'use strict';
const STACK_SPRITE = { milch: ['kanne', 1], mutschli: ['mutschli', 1], jung: ['laib', 1], halbhart: ['laib', 2], alt: ['laib', 3], berg: ['berg', 4], reift: ['berg', 4], zopf: ['zopf', 1], waehe: ['waehe', 1], eier: ['eier', 1] };
function stacksOf(st) { return E.stacks(st).map(s => ({ good: s.good, uids: s.idx.map(i => st.wagon[i].uid), n: s.n })); }
// what the wagon shows: the live state, or the frozen pre-close load while the day plays
function wagonStacks() {
  const fr = S.vis && S.vis.frozen; if (fr && fr.wagon) return fr.wagon.filter(s => s.uids.length);
  const F = S.vis && S.vis.wagonHide, all = stacksOf(S.st); if (!F || !F.size) return all;
  // v8: a bake baked tonight is not on the wagon until it has hopped out of the oven at dawn (garden.js gardenDawn)
  return all.map(s => { const uids = s.uids.filter(u => !F.has(u)); return { good: s.good, uids, n: uids.length }; }).filter(s => s.n);
}
function wagonFreeze(pre) { return stacksOf(pre); }
function wagonDrop(uid) { const fr = S.vis.frozen; if (!fr || !fr.wagon) return null; for (const s of fr.wagon) { const i = s.uids.indexOf(uid); if (i >= 0) { s.uids.splice(i, 1); s.n = s.uids.length; return s; } } return null; }
function deck() { const W0 = lay().wagon, D = (A.WAGON && A.WAGON.deck) || { x: 36, w: 428 }; return { x: W0.x + D.x * W0.s, w: D.w * W0.s, y: W0.y - 140 * W0.s + ((A.WAGON && A.WAGON.standY) || 78) * W0.s }; }
function stackRect(i) { const d = deck(), w = d.w / 6; return { x: d.x + w * i, y: d.y - 84, w, h: 92 }; }
function stackPos(i) { const r = stackRect(i); return [r.x + r.w / 2, deck().y]; }
function stackIndexOf(good) { return wagonStacks().findIndex(s => s.good === good); }
function drawWagon() {
  const W0 = lay().wagon, v = S.vis;
  const rb = clamp((gnow - (v.wagonT || -1e9)) / 300, 0, 1), bump = rb < 1 ? -Math.sin(rb * Math.PI) * 3 : 0;
  ctx.save(); ctx.translate(0, bump);
  if (A.drawWagon) A.drawWagon(ctx, W0.x, W0.y, W0.s);
  else gfill(ctx, rectPts(W0.x + 30, W0.y - 62, 440, 16), mix(PAL.barn, PAL.paper, .15), 3601, { amp: .8, mottle: false });
  wagonStacks().forEach((s, i) => {
    if (i > 5 || (drag && drag.kind === 'stack' && drag.good === s.good && drag.moved && drag.all)) return;
    const [x, y] = stackPos(i), sp = STACK_SPRITE[s.good] || ['laib', 1];
    const pt = clamp((gnow - (v.stackT[s.good] || -1e9)) / 400, 0, 1), sq = pt < 1 ? Math.sin(pt * Math.PI) * .1 : 0;
    const sc = sp[0] === 'kanne' ? .9 : sp[0] === 'mutschli' || sp[0] === 'zopf' || sp[0] === 'waehe' ? .85 : sp[0] === 'eier' ? .72 : 1;
    const bake = sp[0] === 'zopf' || sp[0] === 'waehe' || sp[0] === 'eier';
    if (s.n > 1 && sp[0] !== 'kanne' && !bake) A.drawSprite(ctx, sp[0], x + 4, y - (sp[0] === 'mutschli' ? 10 : 12), { seed: 90 + i, scale: sc * .96, variant: sp[1] });
    A.drawSprite(ctx, sp[0], x, y, { seed: 80 + i, scale: sc, variant: sp[1], squash: sq });
    // v8: bakes stack the other way: the second loaf / tart sits ON the first, offset, drawn last so it reads whole
    if (s.n > 1 && bake) A.drawSprite(ctx, sp[0], x + 7, y - (sp[0] === 'zopf' ? 19 : sp[0] === 'eier' ? 14 : 11), { seed: 90 + i, scale: sc * .96, variant: sp[1], squash: sq });
    if (s.good === 'reift') txt(T('reift'), x, y - 44, fHand(22), PAL.red, { align: 'center' });
    if (s.n > 1) txt('×' + s.n, x, y - 58, fHand(30), PAL.red, { align: 'center' });
  });
  ctx.restore();
  for (let i = v.whops.length - 1; i >= 0; i--) {
    const h = v.whops[i], p = Math.max(0, (gnow - h.t) / h.dur); if (p >= 1) { v.whops.splice(i, 1); continue; }
    const x = lerp(h.x0, h.x1, easeInOut(p)), y = lerp(h.y0, h.y1, easeInOut(p)) - Math.sin(p * Math.PI) * (h.arc || 80);
    A.drawSprite(ctx, h.sprite, x, y, { seed: 5, scale: h.s || 1, variant: h.variant, alpha: h.fade ? 1 - p : 1 });
  }
}
function whop(sprite, variant, from, to, o) { o = o || {}; S.vis.whops.push({ sprite, variant, x0: from[0], y0: from[1], x1: to[0], y1: to[1], t: gnow + (o.delay || 0), dur: o.dur || 460, s: o.s || 1, arc: o.arc, fade: o.fade }); }
function landOnWagon(good, delay) { const d = delay || 0; S.vis.stackT[good] = gnow + 420 + d; S.vis.wagonT = gnow + 420 + d; if (d) sleep(d).then(() => au('sfx', 'drop')); else au('sfx', 'wagon'); }
const LOAD_GAP = 90; // ms between items when one tap loads several (v7 tap cuts)
const goodSprite = good => STACK_SPRITE[good] || ['laib', 1];

// ---------------------------------------------------------------- alp: load
function canLoad() { return S.phase === 'make' && !S.busy && !S.sliding && S.view === 'alp'; }
function refuseAt(text, x, y) { au('sfx', 'refuse'); if (text) say(text, x, y); return false; }
function loadCan(i, k) {
  if (!canLoad()) return false;
  const d = (k || 0) * LOAD_GAP;
  const c = S.st.cans[i]; if (!c) return false;
  const rc = S.vis.rec[c.uid], r = apply({ t: 'load', from: 'can', i });
  if (!r.ok) { if (rc) rc.wig = gnow; return refuseAt(null); }
  for (const e of r.events) if (e.type === 'loaded') { const si = Math.max(0, stackIndexOf('milch')); if (rc) whop('kanne', 1, [rc.x, rc.y], stackPos(si), { s: .9, delay: d }); delete S.vis.rec[e.uid]; landOnWagon('milch', d); if (!d) au('sfx', 'can'); } else unrendered(e);
  S.vis.note1Done = S.vis.note1Done || gnow;
  attiDid('cans');
  return true;
}
function loadReady(i, k) {
  if (!canLoad()) return false;
  const d = (k || 0) * LOAD_GAP;
  const m = S.st.ready[i]; if (!m) return false;
  const rc = S.vis.rec[m.uid], r = apply({ t: 'load', from: 'ready', i });
  if (!r.ok) { if (rc) rc.wig = gnow; return refuseAt(null); }
  for (const e of r.events) if (e.type === 'loaded') { if (rc) whop('mutschli', 1, [rc.x, rc.y], stackPos(Math.max(0, stackIndexOf('mutschli'))), { s: .85, delay: d }); delete S.vis.rec[e.uid]; landOnWagon('mutschli', d); if (!d) au('sfx', 'drop', 'mutschli'); } else unrendered(e);
  return true;
}
function loadWheel(slot, k) {
  if (!canLoad()) return false;
  const d = (k || 0) * LOAD_GAP;
  const w = S.st.cellar.find(c => c.slot === slot && c.at === 'cellar'); if (!w) return false;
  const r = apply({ t: 'load', from: 'cellar', slot });
  const [x, y] = alpRackPos(slot);
  if (!r.ok) { S.vis.flash[w.uid] = gnow; return refuseAt(r.why === 'reift' ? T('reift') : null, x + 60, y - 40); }
  for (const e of r.events) if (e.type === 'loaded') { const g = e.good, sp = goodSprite(g); whop(sp[0], sp[1], [x, y], stackPos(Math.max(0, stackIndexOf(g))), { s: .9, delay: d }); landOnWagon(g, d); if (d) sleep(d).then(() => au('sfx', 'wheel')); else au('sfx', 'wheel'); } else unrendered(e);
  attiDid('wheel');
  return true;
}

// ---------------------------------------------------------------- the stacks: tap moves one, drag moves all
function homeOf(e) {
  if (e.to === 'cans') return canPos(e.idx);
  if (e.to === 'ready') return readyPos(e.idx);
  return alpRackPos(e.slot);
}
function unloadOne(good) {
  const st = S.st, s = stacksOf(st).find(x => x.good === good); if (!s) return false;
  const si = stackIndexOf(good), i = st.wagon.findIndex(it => it.uid === s.uids[s.uids.length - 1]);
  const r = apply({ t: 'unload', i });
  if (!r.ok) return refuseAt(null);
  for (const e of r.events) if (e.type === 'unloaded') {
    const from = stackPos(si), to = homeOf(e);
    if (e.to === 'cellar') { const sp = goodSprite(e.good); whop(sp[0], sp[1], from, to, { s: .9 }); S.vis.flash[e.uid] = gnow + 460; au('sfx', 'wheel'); }
    else { S.vis.spawn[e.uid] = from; delete S.vis.rec[e.uid]; au('sfx', e.to === 'cans' ? 'can' : 'drop'); }
    S.vis.stackT[good] = gnow;
  } else unrendered(e);
  return true;
}
function stockOne(good) {
  const st = S.st, s = stacksOf(st).find(x => x.good === good); if (!s) return false;
  if (st.shelf.length >= E.shelfCap(st)) { S.vis.stackT[good] = gnow; const o = lay().open; return refuseAt(T('shelfFull'), o.x + o.w / 2, o.y - 20); }
  const si = stackIndexOf(good), uid = s.uids[s.uids.length - 1], i = st.wagon.findIndex(it => it.uid === uid);
  const r = apply({ t: 'stock', i });
  if (!r.ok) return refuseAt(null);
  for (const e of r.events) if (e.type === 'stocked') { S.vis.spawn[e.uid] = stackPos(si); delete S.vis.rec[e.uid]; S.vis.stackT[good] = gnow; au('sfx', 'drop', good); } else unrendered(e);
  attiDid('shelf');
  return true;
}
function tapStack(i) {
  if (S.busy || S.sliding) return false;
  const s = wagonStacks()[i]; if (!s) return false;
  if (S.phase !== 'make') { S.vis.stackT[s.good] = gnow; return refuseAt(S.phase === 'dawn' ? null : null); }
  return S.view === 'alp' ? unloadOne(s.good) : stockOne(s.good);
}
// drop a whole stack: on an order note it fills what the note wants; otherwise alp = all home, hut = onto the shelf while there is room
function dragStack(i, x, y) {
  if (S.busy || S.sliding || S.phase !== 'make') return false;
  const s = wagonStacks()[i]; if (!s) return false;
  const W0 = lay().wagon; if (x < W0.x + 480 * W0.s && y > W0.y - 150 * W0.s) { S.vis.stackT[s.good] = gnow; return false; } // dropped back on the wagon
  let n = 0;
  if (S.view === 'hut') {
    const o = orderAt(x, y);
    if (o) { for (let g = 0; g < 12; g++) { const ss = stacksOf(S.st).find(z => z.good === s.good); if (!ss) break; const wi = S.st.wagon.findIndex(it => it.uid === ss.uids[ss.uids.length - 1]); if (!fillOrder(o.id, 'wagon', wi, true)) break; n++; } return n > 0; }
    for (let g = 0; g < 12; g++) { if (!stacksOf(S.st).some(z => z.good === s.good) || S.st.shelf.length >= E.shelfCap(S.st)) break; if (!stockOne(s.good)) break; n++; }
    if (!n) stockOne(s.good);
  } else for (let g = 0; g < 30; g++) { if (!stacksOf(S.st).some(z => z.good === s.good)) break; if (!unloadOne(s.good)) break; n++; }
  return n > 0;
}
// tap a shelf item: back onto the wagon
function unstock(i) {
  if (S.phase !== 'make' || S.busy || S.sliding || S.view !== 'hut') return false;
  const it = shelfModel()[i]; if (!it) return false;
  const rc = S.vis.rec[it.uid], r = apply({ t: 'unstock', i });
  if (!r.ok) { if (rc) rc.wig = gnow; return refuseAt(null); }
  for (const e of r.events) if (e.type === 'unstocked') { const sp = goodSprite(e.good); if (rc) whop(sp[0], sp[1], [rc.x, rc.y], stackPos(Math.max(0, stackIndexOf(e.good))), { s: .9 }); delete S.vis.rec[e.uid]; landOnWagon(e.good); } else unrendered(e);
  return true;
}
