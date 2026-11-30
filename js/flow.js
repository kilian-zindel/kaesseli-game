/* Kässeli client: js/flow.js
 * Owns: evening ghosts, Gion notes, run start, every player action and the timed sequences (morning cans, reveal + watchdog, tip, buy, next day, helicopter, Alpabzug).
 * Exports (shared classic-script scope): ghosts drawGhosts drawNotes startRun boot begin slide toKettle toHut sendMutschli pullCan make shelveWheel unshelve closeDay tip buy nextDay heliSeq summerSeq restart
 * Consumes events: can pour sent made shelved unshelved shut sale unsold sour kitchen back spilled dusk tipped bought dawn aged cured ready heli end (order* via orders.js)
 */
'use strict';
// ---------------------------------------------------------------- ghosts (evening, alp): dashed pencil with chalk prices
function ghosts() {
  const st = S.st, out = [], L = lay().alp; if (S.phase !== 'evening' || st.day > E.TUNE.days) return out;
  const add = (id, label, hit, px, py) => { const c = E.cost(st, id); if (c == null) return; out.push({ id, label, cost: c, chk: E.canBuy(st, id), hit, px, py }); };
  const K = L.kettle; add('kessi', st.lv.kessi === 1 ? 'Kamin' : 'Holz, Kessi gross', { x: K.x + 40, y: K.y - 240, w: 180, h: 130 }, K.x + 150, K.y - 140);
  const rows = alpRackRows(st), r = L.rack; add('keller', 'Keller', { x: r.x, y: r.y + rows * 36 + 22, w: r.w, h: 100 }, r.x + r.w / 2, r.y + rows * 36 + 110);
  const x0 = fenceEnd(st.lv.weide), x1 = fenceEnd(st.lv.weide + 1); add('weide', 'Weide', { x: x0 + 4, y: L.fence.y - 120, w: Math.max(96, x1 - x0 - 8), h: 150 }, (x0 + x1) / 2, L.fence.y - 44);
  add('huette', st.lv.huette === 1 ? 'Bänkli' : 'Wegweiser', { x: 250, y: 700, w: 180, h: 190 }, 340, 796);
  const n = E.cowsTotal(st);
  if (n < 8 && st.cowQueue.length) { const p = cowSlot(n); add('kuh', st.cowQueue[0], { x: p.x - 80, y: p.y - 170, w: 160, h: 180 }, p.x, p.y - 80 * p.s); }
  return out;
}
function drawGhosts() {
  const dy = AY(), st = S.st;
  // cows ordered today arrive tomorrow
  st.cowsPending.forEach((c, k) => { const p = cowSlot(st.cows.length + k); ctx.save(); ctx.globalAlpha = .5; dashedCow(p.x, p.y + dy, p.s); ctx.restore(); txt(c.name + ', morgen', p.x, p.y + dy - 100 * p.s, fHand(28), PAL.red, { align: 'center' }); });
  for (const g of ghosts()) {
    const ok = g.chk.ok, a = ok ? .8 : .4, wv = S.vis.wig['g' + g.id], wig = wv && gnow - wv < 300 ? Math.sin((gnow - wv) / 30) * 4 : 0;
    ctx.save(); ctx.translate(wig, dy);
    if (g.id === 'kessi') { const K = lay().alp.kettle; if (st.lv.kessi === 1) pline([[K.x + 58, K.y - 128], [K.x + 58, K.y - 200], [K.x + 72, K.y - 200], [K.x + 72, K.y - 128]], PAL.ink, 1.6, 4001, 1, a, [7, 6]); else for (let i = 0; i < 3; i++) pline(rectPts(K.x - 86, K.y - 16 - i * 14, 46, 12).concat([[K.x - 86, K.y - 16 - i * 14]]), PAL.ink, 1.4, 4002 + i, 1, a, [5, 5]); }
    if (g.id === 'keller') { const r = lay().alp.rack, rows = alpRackRows(st), nr = Math.ceil(E.TUNE.cellar[st.lv.keller] / 2); pline(rectPts(r.x, r.y + rows * 36 + 22, r.w, (nr - rows) * 36).concat([[r.x, r.y + rows * 36 + 22]]), PAL.ink, 1.6, 4010, 1, a, [7, 6]); }
    if (g.id === 'weide') { ctx.restore(); ctx.save(); ctx.translate(wig, 0); drawFence(st.lv.weide + 1, a); ctx.translate(0, dy); }
    if (g.id === 'huette') ghostBench(276, 820, st.lv.huette, a);
    if (g.id === 'kuh') { const p = cowSlot(E.cowsTotal(st)); ctx.save(); ctx.globalAlpha = a * .8; dashedCow(p.x, p.y, p.s); ctx.restore(); }
    const full = g.id === 'kuh' && g.chk.why === 'weide voll';
    const ps = full ? 'Weide voll' : money(g.cost), w2 = Math.max(measure(ps, fHand(38)), measure(g.label, fHand(28))) + 26;
    gfill(ctx, rectPts(g.px - w2 / 2, g.py - 74, w2, 80), PAL.paper, 4050 + g.id.length, { amp: .8, mottle: false, brush: false });
    txt(g.label, g.px, g.py - 46, fHand(28), PAL.ink, { align: 'center', alpha: ok ? .9 : .6 });
    txt(ps, g.px, g.py - 8, fHand(38), PAL.red, { align: 'center', alpha: ok || full ? 1 : .55 });
    ctx.restore();
  }
}
function ghostBench(x, y, lv, a) {
  if (lv === 1) { pline([[x, y + 20], [x + 130, y + 20]], PAL.ink, 1.6, 4060, 1, a, [7, 6]); pline([[x + 14, y + 20], [x + 14, y + 56]], PAL.ink, 1.6, 4061, 1, a, [6, 5]); pline([[x + 116, y + 20], [x + 116, y + 56]], PAL.ink, 1.6, 4062, 1, a, [6, 5]); pline([[x + 4, y], [x + 126, y]], PAL.ink, 1.6, 4063, 1, a, [7, 6]); }
  else { pline([[x + 50, y - 20], [x + 50, y + 60]], PAL.ink, 1.6, 4064, 1, a, [7, 6]); pline([[x, y - 14], [x + 100, y - 14], [x + 116, y + 2], [x + 100, y + 18], [x, y + 18], [x, y - 14]], PAL.ink, 1.6, 4065, 1, a, [7, 6]); }
}

// ---------------------------------------------------------------- Gion's pencil (two notes only)
function drawNotes() {
  const v = S.vis, st = S.st; if (!st || st.day !== 1 || S.profile.summers > 0 && !Q.fresh) return;
  if (S.phase === 'make' && S.view === 'alp' && !S.sliding && !S.busy && !(v.note1Done && gnow - v.note1Done > 2600)) {
    if (!v.note1) v.note1 = gnow;
    const [x, y] = lay().alp.note, dy = AY(), up = clamp((gnow - v.note1) / 900, 0, 1);
    const lines = ['Milch in den Kessi', 'oder runter zur Hütte.'];
    lines.forEach((ln, i) => { txt(ln, x, y + dy + i * 36, fHand(38), PAL.red, { upto: clamp(up * 2 - i, 0, 1), rot: -.012 }); if (v.note1Done) strike(x, y + dy + i * 36 - 10, measure(ln, fHand(38)), 4100 + i, clamp((gnow - v.note1Done) / 260, 0, 1)); });
    if (up >= 1 && !v.note1Done) { arrowTo(x - 10, y + dy + 10, 676, 560 + dy, 4110, clamp((gnow - v.note1 - 900) / 400, 0, 1)); arrowTo(x + 200, y + dy + 50, 760, 790 + dy, 4111, clamp((gnow - v.note1 - 1100) / 400, 0, 1)); }
  }
  if (S.phase === 'make' && S.view === 'hut' && !S.sliding && !v.note2Done) {
    if (!v.note2) v.note2 = gnow;
    const up = clamp((gnow - v.note2) / 900, 0, 1), x = 440, y = 800;
    txt('Riegel zu: der Tag läuft.', x, y, fHand(38), PAL.red, { upto: up, rot: -.012 });
    if (up >= 1) arrowTo(x + 340, y - 20, 920, 700, 4120, clamp((gnow - v.note2 - 900) / 400, 0, 1));
  }
}

// ---------------------------------------------------------------- runs
function startRun(seed) {
  S.seed = seed >>> 0; S.st = E.newRun(S.seed); S.vis = freshVis();
  S.dayInfo = { kind: E.kindOf(S.st, 1) }; S.door = 1; S.dusk = 0; S.summer = null; S.endWalk = null;
  S.hideCows = new Set(); S.hideCans = new Set(S.st.cans.map(c => c.uid));
  syncCows();
}
function boot() {
  resize();
  const seed = Q.seed != null ? Q.seed : (Math.floor(hsh(S.profile.summers + 1, 77, 5) * 900000) + 100);
  startRun(seed); S.phase = 'title'; S.cam = 0; S.view = 'alp';
  requestAnimationFrame(frame);
}
async function morningCans(evs) {
  const v = S.vis, D = lay().alp.door, rung = {};
  for (const e of evs) {
    v.spawn[e.uid] = [D[0] + (hsh(e.idx, 1, 5) - .5) * 30, D[1] - 20]; delete v.rec[e.uid];
    S.hideCans.delete(e.uid); au('sfx', 'can');
    if (!rung[e.cow]) { rung[e.cow] = 1; au('bell', e.cow); if (cows[e.cow]) cows[e.cow].look = gnow; }
    await sleep(170);
  }
  await sleep(250);
}
async function begin() {
  if (S.phase !== 'title' || S.busy) return false;
  S.busy = true; au('init'); au('setMode', 'title'); S.lastInput = gnow;
  S.phase = 'make'; S.titleOutT = gnow;
  await sleep(500);
  const evs = S.st.cans.map((c, i) => ({ type: 'can', uid: c.uid, cow: c.cow, idx: i }));
  await morningCans(evs);
  au('setMode', 'morning');
  S.busy = false; S.lastInput = gnow; return true;
}
async function slide(to) {
  if (S.sliding || S.view === to) return false;
  S.sliding = true; au('sfx', 'slip');
  const c0 = S.cam, c1 = to === 'hut' ? 1 : 0;
  await tween(1200, t => { S.cam = lerp(c0, c1, t); }, easeInOut);
  S.view = to; S.sliding = false; S.lastInput = gnow; return true;
}

// ---------------------------------------------------------------- make actions (same path for input and hooks)
function canMake() { return S.phase === 'make' && !S.busy && !S.sliding; }
function say(text, x, y) { S.vis.msg = { text, x, y }; S.vis.msgT = gnow; }
function apply(a) { const r = E.act(S.st, a); if (r.ok) { S.st = r.state; S.lastInput = gnow; } return r; }
function toKettle(i) {
  if (!canMake() || S.view !== 'alp') return false;
  const c = S.st.cans[i]; if (!c) return false;
  const r = apply({ t: 'toKettle', can: i });
  if (!r.ok) { S.vis.wig.kettle = gnow; if (S.vis.rec[c.uid]) S.vis.rec[c.uid].wig = gnow; au('sfx', 'refuse'); const K = lay().alp.kettle; say(r.why === 'kettle full' ? 'Kessi voll für heute' : r.why, K.x, K.y + 70); return false; }
  for (const e of r.events) if (e.type === 'pour') { const rc = S.vis.rec[e.uid]; if (rc) ahop(e.uid, 'kanne', [rc.x, rc.y], kettleIn(), 1, 60); delete S.vis.rec[e.uid]; S.vis.pourT = gnow; S.vis.choiceT = S.vis.choiceT > gnow - 300 ? S.vis.choiceT : gnow; au('sfx', 'pour'); } else unrendered(e);
  S.vis.note1Done = S.vis.note1Done || gnow;
  return true;
}
function toHut(i) {
  if (!canMake() || S.view !== 'alp') return false;
  const c = S.st.cans[i]; if (!c) return false;
  const r = apply({ t: 'toHut', can: i });
  if (!r.ok) { if (S.vis.rec[c.uid]) S.vis.rec[c.uid].wig = gnow; au('sfx', 'refuse'); const C = lay().alp.cart; say('Gestell voll', C.x + 100, C.y - 10); return false; }
  for (const e of r.events) if (e.type === 'sent') { const rc = S.vis.rec[e.uid]; if (rc) ahop(e.uid, 'kanne', [rc.x, rc.y], cartPos(), 1, 90); delete S.vis.rec[e.uid]; au('sfx', 'can'); } else unrendered(e);
  S.vis.note1Done = S.vis.note1Done || gnow;
  return true;
}
function sendMutschli(i) {
  if (!canMake() || S.view !== 'alp') return false;
  const m = S.st.ready[i]; if (!m) return false;
  const r = apply({ t: 'sendMutschli', i });
  if (!r.ok) { if (S.vis.rec[m.uid]) S.vis.rec[m.uid].wig = gnow; au('sfx', 'refuse'); const C = lay().alp.cart; say('Gestell voll', C.x + 100, C.y - 10); return false; }
  for (const e of r.events) if (e.type === 'sent') { const rc = S.vis.rec[e.uid]; if (rc) ahop(e.uid, 'mutschli', [rc.x, rc.y], cartPos(), .8, 90); delete S.vis.rec[e.uid]; au('sfx', 'drop'); } else unrendered(e);
  return true;
}
function pullCan() { const n = S.st.cans.length; if (!n) { S.vis.wig.kettle = gnow; au('sfx', 'refuse'); return false; } return toKettle(n - 1); }
function make(kind) {
  if (!canMake() || S.view !== 'alp') return false;
  const r = apply({ t: 'make', kind });
  if (!r.ok) { au('sfx', 'refuse'); const c = lay().alp.choice[kind === 'laib' ? 1 : 0]; say(r.why === 'need 2' ? '2 Kannen' : r.why === 'keller voll' ? 'Keller voll' : r.why === 'shelf full' ? 'Gestell voll' : r.why, c.x + c.w / 2, c.y - 50); return false; }
  for (const e of r.events) {
    if (e.type === 'made') {
      S.vis.madeT[e.uid] = gnow; au('sfx', 'press');
      S.vis.pourT = gnow;
    } else unrendered(e);
  }
  return true;
}
function shelveWheel(slot) {
  if (!canMake() || S.view !== 'hut') return false;
  const r = apply({ t: 'shelveWheel', slot });
  if (!r.ok) { au('sfx', 'refuse'); return false; }
  for (const e of r.events) if (e.type === 'shelved') { const rc = S.vis.rec[e.uid]; if (rc) rc.landT = gnow + 250; au('sfx', 'wheel'); } else unrendered(e);
  return true;
}
function unshelve(i) {
  if (!canMake() || S.view !== 'hut') return false;
  const r = apply({ t: 'unshelve', i });
  if (!r.ok) { au('sfx', 'refuse'); return false; }
  for (const e of r.events) if (e.type === 'unshelved') { const rc = S.vis.rec[e.uid]; if (rc) rc.landT = gnow + 250; au('sfx', 'wheel'); } else unrendered(e);
  return true;
}
function unrendered(e) { if (S.unrendered.indexOf(e.type) < 0) S.unrendered.push(e.type); console.warn('unrendered event', e.type); }

// ---------------------------------------------------------------- the day: latch, sales reveal (<= 6 s, tap to skip)
function hopOut(uid, to) {
  const v = S.vis, fr = v.frozen; let it = null;
  if (fr) { const i = fr.shelf.findIndex(x => x && x.uid === uid); if (i >= 0) { it = fr.shelf[i]; fr.shelf[i] = null; } }
  const r = v.rec[uid]; if (!r || !it) return;
  const x1 = to === 'pigs' ? -80 : 300, y1 = to === 'pigs' ? 700 : 340;
  v.hops.push({ sprite: it.sprite, variant: it.variant, x0: r.x, y0: r.y, x1, y1, t: gnow, dur: 900, s: 1 });
  delete v.rec[uid];
}
async function closeDay() {
  if (!canMake() || S.view !== 'hut') return false;
  const pre = S.st, res = E.act(pre, { t: 'close' }); if (!res.ok) return false;
  // the reveal can never hang the game: a real-time watchdog speeds it up, then finishes it from the events
  const tok = { done: false, res };
  setTimeout(() => { if (!tok.done) S.boost = 40; }, 9000);
  setTimeout(() => { if (!tok.done) { console.warn('reveal watchdog: finishing the day'); finishReveal(tok); } }, 15000);
  try { await revealRun(pre, res, tok); }
  catch (e) { if (e !== STOP) console.error(e); }
  finally { if (!tok.done) finishReveal(tok); }
  return true;
}
const STOP = { stop: 1 };
async function revealRun(pre, res, tok) {
  const W = async ms => { await sleep(ms); if (tok.done) throw STOP; };
  const v = S.vis;
  S.busy = true; S.boost = 1; S.lastInput = gnow; v.note2Done = gnow;
  v.frozen = { shelf: modelShelf(pre), rack: modelRack(pre) }; v.cross = {}; v.gaps = []; v.log = {}; v.take = null;
  S.st = res.state; S.phase = 'day';
  au('sfx', 'latch'); au('setMode', 'day');
  await W(300);
  const sales = res.events.filter(e => e.type === 'sale'), per = clamp(4200 / Math.max(1, sales.length), 170, 600);
  let k = 0;
  for (const e of res.events) {
    switch (e.type) {
      case 'shut': S.dayInfo = { kind: e.kind }; break;
      case 'sale': {
        const it = v.frozen.shelf[e.shelfIdx];
        if (it) { v.gaps.push({ i: e.shelfIdx, sprite: it.sprite, t: gnow }); const r = v.rec[it.uid]; if (r) v.hops.push({ sprite: it.sprite, variant: it.variant, x0: r.x, y0: r.y, x1: r.x + 20, y1: r.y - 120, t: gnow, dur: 380, s: 1, fade: 1 }); delete v.rec[it.uid]; v.frozen.shelf[e.shelfIdx] = null; }
        (v.cross[e.good] = v.cross[e.good] || []).push(gnow + 120);
        v.bhop = gnow; S.dusk = clamp(++k / sales.length, 0, 1) * .55;
        au('sfx', 'gravel'); au('sfx', 'clinkMuffled', 1); setTimeoutG(120, () => au('sfx', 'chalk'));
        await W(per); break;
      }
      case 'unsold': { const it = v.frozen.shelf[e.shelfIdx]; if (it && v.rec[it.uid]) v.rec[it.uid].wig = gnow; logAdd('unsold'); await W(140); break; }
      case 'sour': hopOut(e.uid, 'pigs'); logAdd('sour'); au('sfx', 'spoil'); await W(220); break;
      case 'kitchen': if (e.from !== 'kessi') hopOut(e.uid, 'barn'); logAdd('kitchen'); au('sfx', 'spoil'); await W(220); break;
      case 'back': {
        const fr = v.frozen, i = fr.shelf.findIndex(x => x && x.uid === e.uid), it = i >= 0 ? fr.shelf[i] : null;
        if (i >= 0) fr.shelf[i] = null;
        fr.rack.push({ uid: e.uid, slot: e.slot, variant: it ? it.variant : 1 }); logAdd('back'); au('sfx', 'wheel'); await W(260); break;
      }
      case 'spilled': logAdd('spilled', e.n || 1); await W(60); break;
      case 'dusk': v.take = { amount: e.box, t: gnow }; break;
      default: unrendered(e);
    }
  }
  if (v.log.unsold) delete v.log.unsold; // the consequences say it better
  au('setMode', 'dusk');
  await tween(700, t => { S.dusk = lerp(.55, 1, t); });
  if (tok.done) throw STOP;
  finishReveal(tok);
}
function finishReveal(tok) {
  if (tok.done) return; tok.done = true;
  const v = S.vis, res = tok.res;
  // make sure every event of the day is on the board, even if the animation was cut short
  const cross = {}; for (const e of res.events) if (e.type === 'sale') (cross[e.good] = cross[e.good] || []).push(-1e9);
  for (const g in cross) if (!v.cross[g] || v.cross[g].length < cross[g].length) v.cross[g] = cross[g];
  const d = res.events.find(e => e.type === 'dusk'); if (d && !v.take) v.take = { amount: d.box, t: gnow };
  v.frozen = null; v.hops = []; v.gaps.forEach(g => g.keep = 1);
  S.dusk = 1; S.door = 1; S.phase = 'dusk'; S.busy = false; S.boost = 1; S.lastInput = gnow;
  au('setMode', 'dusk');
}
function setTimeoutG(ms, fn) { sleep(ms).then(fn); }

// ---------------------------------------------------------------- the tip (the meaningful moment)
function addCoin(kind, k) {
  const v = S.vis, L = lay(), [px, py] = L.pile;
  const ang = hsh(k, 3, 17) * Math.PI * 2, rr = 4 + hsh(k, 4, 17) * 26;
  v.coins.push({ kind, t: gnow, x1: px + Math.cos(ang) * rr * 1.3, y1: py + Math.sin(ang) * rr * .45 - Math.floor(v.coins.length / 6) * 3, k });
}
async function tip() {
  if (S.phase !== 'dusk' || S.busy || S.view !== 'hut') return false;
  const c0 = S.st.cash, res = E.act(S.st, { t: 'tip' }); if (!res.ok) return false;
  const v = S.vis; S.busy = true; S.boost = 1; S.lastInput = gnow;
  v.tipping = true; v.cashShown = c0; S.st = res.state;
  await ordersPaid(res.events);
  const amt = res.events.find(e => e.type === 'tipped').amount;
  au('sfx', 'tip');
  await tween(320, t => { v.tipA = t; }, easeOut);
  await sleep(200);
  const n = amt > 0 ? Math.min(16, Math.max(1, Math.ceil(amt / 3))) : 0;
  for (let i = 0; i < n; i++) { addCoin('nickel', i); au('coin', i, 'exact'); await sleep(Math.max(55, 110 - i * 5)); }
  au('dayTotal', amt, amt);
  await sleep(500);
  v.coinsToTin = gnow;
  await tween(700, t => { v.cashShown = Math.round(lerp(c0, S.st.cash, t)); });
  v.coins = []; v.coinsToTin = 0; v.tipping = false; v.cashShown = S.st.cash;
  await tween(260, t => { v.tipA = 1 - t; });
  for (const e of res.events) if (e.type !== 'tipped' && e.type !== 'orderPaid') unrendered(e);
  await sleep(300);
  S.phase = 'evening'; v.eveT = gnow;
  await slide('alp');
  S.busy = false; S.lastInput = gnow; return true;
}

// ---------------------------------------------------------------- evening: buy, then the next morning
function buy(id) {
  if (S.phase !== 'evening' || S.busy || S.sliding) return false;
  const r = apply({ t: 'buy', id });
  if (!r.ok) { S.vis.wig['g' + id] = gnow; au('sfx', 'refuse'); return false; }
  for (const e of r.events) {
    if (e.type === 'bought') {
      au('sfx', 'build');
      if (id === 'huette') S.vis.builtT[e.level === 2 ? 'baenkli' : 'wegweiser'] = gnow;
      else if (id === 'kessi') S.vis.builtT[e.level === 2 ? 'kessi2' : 'kessi3'] = gnow;
      else S.vis.builtT[id] = gnow;
    } else unrendered(e);
  }
  return true;
}
async function nextDay() {
  if (S.phase !== 'evening' || S.busy || S.sliding) return false;
  const res = E.act(S.st, { t: 'nextDay' }); if (!res.ok) return false;
  S.busy = true; S.boost = 1; S.lastInput = gnow;
  const v = S.vis;
  if (S.view !== 'alp') await slide('alp');
  S.hideCows = new Set(res.events.filter(e => e.type === 'heli').map(e => e.name));
  S.hideCans = new Set(res.events.filter(e => e.type === 'can' || e.type === 'ready' || e.type === 'cured').map(e => e.uid));
  S.st = res.state; syncCows();
  v.cross = {}; v.gaps = []; v.log = {}; v.take = null; v.paid = [];
  const cans = [];
  for (const e of res.events) {
    switch (e.type) {
      case 'dawn': S.dayInfo = { kind: e.kind }; au('setMode', 'morning'); au('sfx', 'slip'); await tween(900, t => { S.dusk = 1 - t; }); break;
      case 'aged': v.flash[e.uid] = gnow; au('sfx', 'wheel'); await sleep(260); break;
      case 'cured': S.hideCans.delete(e.uid); v.flash[e.uid] = gnow; au('sfx', 'wheel'); await sleep(260); break;
      case 'ready': S.hideCans.delete(e.uid); v.spawn[e.uid] = kettleIn(); delete v.rec[e.uid]; au('sfx', 'drop'); await sleep(200); break;
      case 'heli': await heliSeq(e); break;
      case 'can': cans.push(e); break;
      case 'order': case 'orderMissed': case 'orderGone': await orderEvent(e); break;
      case 'end': await summerSeq(e); break;
      default: unrendered(e);
    }
  }
  if (cans.length) await morningCans(cans);
  if (S.phase !== 'end') S.phase = 'make';
  S.busy = false; S.lastInput = gnow; return true;
}

// ---------------------------------------------------------------- a cow, per Helikopter
async function heliSeq(e) {
  const prev = S.phase; S.phase = 'heli';
  au('setMode', 'heli'); au('heli', 'approach');
  const w = cowSlot(e.cow), name = e.name;
  const H = S.heli = { x: LW + 300, y: 120, rope: 200, ang: 0, t0: gnow, rotor: 0, net: 1, typed: 0, name, grey: name === 'Albula', s: w.s, tag: 'CH 120.4471.' + String(83 + e.cow * 7).padStart(4, '0') + '  ' + name.toUpperCase() };
  const tx = w.x + (A.HELI_HOOK[0] - .5) * 360, hookY = w.y - 105 * w.s - H.rope;
  const sway = t => 6 * Math.PI / 180 * Math.exp(-t / 2600) * Math.sin(t / 3000 * Math.PI * 2);
  const yEnd = hookY - (A.HELI_HOOK[1] - .15) * 150 + 10;
  await tween(3200, t => { H.x = lerp(LW + 300, tx, easeOut(t)); H.y = lerp(100, yEnd, easeInOut(t)); H.ang = sway(gnow - H.t0); H.typed = clamp(t * 1.4, 0, 1); });
  au('heli', 'hover');
  await tween(1400, t => { H.ang = sway(gnow - H.t0) * (1 - t); });
  au('heli', 'set');
  S.hideCows.delete(name); H.net = 0; H.ang = 0;
  const wc = cows.find(c => c.name === name); if (wc) { wc.ht = 0; wc.look = gnow; wc.earT = gnow; }
  await sleep(500); au('bell', e.cow, true);
  await sleep(600);
  au('heli', 'leave');
  const x1 = H.x, y1 = H.y;
  await tween(2400, t => { H.x = lerp(x1, -420, easeInOut(t)); H.y = lerp(y1, -60, easeInOut(t)); });
  S.heli = null; S.phase = prev;
}
function drawHeli() {
  const H = S.heli; if (!H) return;
  H.rotor += .9;
  const hx = H.x - (A.HELI_HOOK[0] - .5) * 360, hy = H.y - .15 * 150 + A.HELI_HOOK[1] * 150, s = H.s;
  if (H.net) {
    const len = H.rope, ex = hx + Math.sin(H.ang) * len, ey = hy + Math.cos(H.ang) * len;
    pline([[hx, hy], [ex, ey]], PAL.ink, 1.6, 501);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(-H.ang);
    A.drawSprite(ctx, H.grey ? 'cow-grey' : 'cow', 0, 105 * s, { seed: A.strSeed(H.name), scale: s, pose: { head: .3, tag: H.name === 'Wanda' } });
    for (let k = -2; k <= 2; k++) pline([[0, 0], [k * 26 * s, 70 * s]], mix(PAL.stone, PAL.ink, .3), 1.2, 510 + k);
    pline([[-60 * s, 72 * s], [-20 * s, 84 * s], [30 * s, 84 * s], [64 * s, 70 * s]], mix(PAL.stone, PAL.ink, .3), 1.4, 520);
    ctx.restore();
  }
  A.drawSprite(ctx, 'heli', H.x, H.y, { seed: 77, flip: true, pose: { rotor: H.rotor } });
  const n = Math.floor(H.tag.length * H.typed);
  txt(H.tag.slice(0, n), 60, 870, fMono(24), PAL.ink);
}

// ---------------------------------------------------------------- Alpabzug
async function summerSeq(e) {
  S.phase = 'end';
  const p = S.profile, prev = p.best || 0;
  p.summers = (p.summers || 0) + 1; if (e.score > prev) p.best = e.score; saveProfile();
  S.summer = { t: gnow, e, prevBest: prev, best: p.best, shown: 0 };
  au('setMode', 'end'); au('summer', e.score >= prev);
  S.endWalk = { t: gnow };
  await sleep(900);
  await tween(1500, t => { S.summer.shown = Math.round(e.score * easeOut(t)); });
  S.summer.doneT = gnow; S.vis.eveT = gnow;
}
function drawEnd() {
  const E0 = S.summer; if (!E0) return;
  const w = S.endWalk, dy = AY();
  if (w) {
    const el = gnow - w.t;
    cows.forEach((c, k) => {
      const x = -140 + el * .1 - k * 190; if (x < -200 || x > LW + 200) return;
      A.drawSprite(ctx, c.grey ? 'cow-grey' : 'cow', x, 850 + dy + (k % 2) * 8, { seed: c.seed, scale: .8, shadow: true, pose: { step: el / 900 + k * .3, head: .1, tag: c.tag, flower: true } });
    });
  }
  const x = 560, y = 120, cw = 480, ch = 350;
  noteCard(x, y, cw, ch, 2200, -.008, PAL.paper); ctx.restore();
  txt('Alpabzug', x + 30, y + 60, fHand(50), PAL.red);
  const e = E0.e, rows = [['Kasse', e.cash], ['Keller, ' + e.wheels + ' Laibe', e.cellar]];
  rows.forEach((r, i) => { txt(r[0], x + 30, y + 112 + i * 40, fHand(36), PAL.ink); txt(money(r[1]), x + cw - 30, y + 112 + i * 40, fHand(36), PAL.ink, { align: 'right' }); });
  pline(sline(x + 30, y + 178, x + cw - 30, y + 178), PAL.ink, 1.2, 2210, 1, .6);
  txt('Sommer', x + 30, y + 220, fHand(44), PAL.red); txt(money(E0.shown), x + cw - 30, y + 220, fHand(44), PAL.red, { align: 'right' });
  if (E0.doneT) txt('Best ' + money(E0.best), x + 30, y + 266, fHand(32), PAL.red, { upto: clamp((gnow - E0.doneT) / 500, 0, 1) });
  if (E0.doneT) { // Ätti's mark: struck with the score above it when beaten, otherwise next summer
    const up = clamp((gnow - E0.doneT - 400) / 500, 0, 1), ms = 'Ätti ' + money(e.target), mx = x + cw - 30, my = y + 318, mw = measure(ms.replace('Ä', 'A'), fHand(32));
    txtA(ms, mx, my, 32, PAL.ink, { align: 'right', upto: up });
    if (e.beaten) { strike(mx - mw, my - 10, mw, 2220, clamp((gnow - E0.doneT - 900) / 300, 0, 1)); txt(money(e.score), mx, my - 30, fHand(30), PAL.red, { align: 'right', upto: clamp((gnow - E0.doneT - 1200) / 400, 0, 1) }); }
    else txt('nächsten Sommer', x + 30, my, fHand(30), PAL.red, { upto: clamp((gnow - E0.doneT - 900) / 500, 0, 1) });
  }
}
function restart() {
  if (S.phase !== 'end' || !S.summer || !S.summer.doneT) return false;
  const seed = (Math.floor(hsh(S.seed, S.profile.summers, 91) * 900000) + 100) >>> 0;
  startRun(seed); S.cam = 0; S.view = 'alp'; S.phase = 'title'; S.busy = false;
  return begin();
}
