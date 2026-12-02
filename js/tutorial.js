/* Kässeli client: js/tutorial.js
 * Owns: the first-summer tutorial (bible v6 §D) as one data table of steps: what is allowed (target ids), what is circled, Ätti's note, when it is done.
 *   Locked and deterministic (econ newRun {tutorial:true}): only the circled target answers; DE · EN and Überspringen always do. Tutorial days count in the summer.
 * Exports (shared classic-script scope): TUT_STEPS tutStart tutStep tutTarget tutAllows tutDropOk tutMiss tutSkip tutAct drawTutorial tutSkipRect
 * Consumes events: none (reads S.st, S.phase, S.view after the normal flow has played them)
 */
'use strict';
const ON_HUT = () => S.view === 'hut' && !S.sliding && !S.busy;
const ON_ALP = () => S.view === 'alp' && !S.sliding && !S.busy;
const popupGone = () => !(S.vis && S.vis.popup) && S.phase === 'make' && ON_ALP();
const orderGot = good => { const o = S.st.orders.find(x => x.status !== 'missed'); return o ? o.items.filter(it => it.uid && (!good || it.good === good)).length : 0; };
const orderDone = () => !S.st.orders.some(o => o.status === 'open');
const wagonHas = good => S.st.wagon.filter(it => it.good === good).length;
const offWagon = () => !S.st.wagon.some(it => it.good !== 'wheel');
// v7.1: one tap = one can, one batch, one item; the wagon only travels; the shelf holds only what the player put there.
// one row per step: id, allow (regex on target ids), hl (what to circle, default = allow), text (T key, or null = silent), done ()
const TUT_STEPS = [
  { id: 'kessi', allow: '^kettle$', text: 't_kessi', done: () => S.st.kettles[0].used >= 2 },
  { id: 'mutschli', allow: '^make-mutschli$', text: 't_mutschli', done: () => S.st.overnight.length >= 2 && !S.st.kettles[0].pending },
  { id: 'load', allow: '^(ready|can)\\d+$', text: 't_load', done: () => !S.st.ready.length && !S.st.cans.length },
  { id: 'wagon', allow: '^wagon$', text: 't_wagon', done: () => ON_HUT() },
  { id: 'shelf', allow: '^stack-', text: 't_shelf', done: () => offWagon() },
  { id: 'sign', allow: '^sign$', text: 't_sign', done: () => S.phase !== 'make' },
  { id: 'day', allow: '^$', text: 't_day', done: () => S.phase === 'dusk' && S.vis.boxWait },
  { id: 'box', allow: '^box$', text: 't_box', done: () => S.phase === 'evening' },
  { id: 'cow', allow: '^buy-kuh(-tag)?$', text: 't_cow', done: () => S.st.cowsPending.length > 0 },
  { id: 'hay', allow: '^buy-heu(-tag)?$', text: 't_hay', done: () => S.st.hay >= E.TUNE.startHay + 3 },
  { id: 'night1', allow: '^next$', text: 't_night', done: () => S.st.day === 2 && !!S.vis.popup },
  { id: 'popup', allow: '^popup$', hl: '^$', text: 't_order', done: () => popupGone() },
  { id: 'row', allow: '^(ready\\d+|mini-.*)$', hl: () => (gnow - S.tut.t < 2600 ? '^mini-' : '^ready'), text: 't_row', done: () => wagonHas('mutschli') >= 2 },
  { id: 'kessi2', allow: '^kettle$', text: 't_laib', done: () => S.st.kettles[0].used >= 2 },
  { id: 'laib', allow: '^make-laib$', text: 't_laib', done: () => S.st.cellar.some(w => w.pending) },
  { id: 'load2', allow: '^can\\d+$', text: 't_load3', done: () => !S.st.cans.length },
  { id: 'wagon2', allow: '^wagon$', text: null, done: () => ON_HUT() },
  { id: 'fill', allow: '^order-', text: 't_fill', done: () => orderGot('mutschli') >= 2 },
  { id: 'stock2', allow: '^stack-', text: 't_shelf2', done: () => offWagon() },
  { id: 'sell2', allow: '^sign$', text: null, done: () => S.phase !== 'make' },
  { id: 'night2', allow: '^next$', text: null, done: () => S.st.day === 3 && popupGone() },
  { id: 'alt', allow: '^wheel\\d+$', text: 't_alt', done: () => S.st.wagon.some(it => it.good === 'wheel') },
  { id: 'kessi3', allow: '^kettle$', text: 't_kessi3', done: () => S.st.kettles[0].used >= E.kettleCap(S.st, 0) || !S.st.cans.length },
  { id: 'make3', allow: '^make-(mutschli|laib)$', text: 't_make3', done: () => !S.st.kettles[0].pending },
  { id: 'load3', allow: '^(ready|can)\\d+$', text: 't_load3', done: () => !S.st.ready.length && !S.st.cans.length },
  { id: 'wagon3', allow: '^wagon$', text: null, done: () => ON_HUT() },
  { id: 'fill3', allow: '^order-', text: 't_fill', done: () => orderDone() },
  { id: 'stock3', allow: '^stack-', text: 't_shelf2', done: () => offWagon() },
  { id: 'sell3', allow: '^sign$', text: 't_done', done: () => S.phase !== 'make' },
  { id: 'buyKessi', allow: '^buy-kessi(-tag)?$', text: 't_kessi2', done: () => S.st.lv.kessi >= 2 },
  { id: 'hay3', allow: '^buy-heu(-tag)?$', text: 't_hay3', done: () => S.st.hay >= S.st.cows.length + S.st.cowsPending.length },
  { id: 'end', allow: '.', hl: '^next$', text: 't_end', done: () => S.st.day >= 4 }
];
const hlOf = s => (typeof s.hl === 'function' ? s.hl() : s.hl || s.allow);
function tutStart() { S.tut = { i: 0, t: gnow, missT: -1e9 }; }
function tutStep() { return S.tut ? TUT_STEPS[S.tut.i] : null; }
function tutEnd() { S.tut = null; S.profile.tutDone = true; saveProfile(); }
function tutSkip() { if (!S.tut) return false; au('sfx', 'slip'); tutEnd(); return true; }
// advance while the current step is done (called every frame from update)
function tutUpdate() {
  if (!S.tut || !S.st) return;
  for (let g = 0; g < 4; g++) {
    const s = tutStep(); if (!s) { tutEnd(); return; }
    let ok = false; try { ok = s.done(); } catch (e) { ok = false; }
    if (!ok) return;
    S.tut.i++; S.tut.t = gnow;
    if (S.tut.i >= TUT_STEPS.length) { tutEnd(); return; }
  }
}
function tutAllows(t) { const s = tutStep(); return !!s && new RegExp(s.allow).test(t.id); }
// a drag onto the Kessi or the wagon: only when the step would allow a tap there
function tutDropOk(dest) { const s = tutStep(); if (!s) return true; const re = new RegExp(s.allow); return re.test(dest) || (dest === 'wagon' && (re.test('can0') || re.test('ready0'))); }
function tutMiss() { if (S.tut) S.tut.missT = gnow; }
// the circled target, from the same target list the input uses (logical screen px)
function tutTarget() {
  const s = tutStep(); if (!s || S.busy || S.sliding) return null;
  const re = new RegExp(hlOf(s)), t = rawTargets().find(x => re.test(x.id) && x.kind !== 'lang' && x.kind !== 'skip');
  if (!t) return null;
  return t.r != null ? { id: t.id, x: t.cx - t.r, y: t.cy - t.r, w: t.r * 2, h: t.r * 2 } : { id: t.id, x: t.x, y: t.y, w: t.w, h: t.h };
}
function tutSkipRect() { return { x: LW - 230, y: LH - 56, w: 220, h: 48 }; }
// test hook: do the step (tap the circled target, or the first allowed one)
function tutAct() {
  const s = tutStep(); if (!s) return 'wait';
  const re = new RegExp(s.allow), hl = new RegExp(hlOf(s)), ts = targets().filter(t => t.kind !== 'lang' && t.kind !== 'skip' && t.kind !== 'atti');
  const t = ts.find(x => hl.test(x.id) && re.test(x.id)) || ts.find(x => re.test(x.id));
  if (!t) { S.boost = 4; return 'wait'; }
  activate(t); return 'tut:' + s.id;
}
// Ätti's note (head portrait + at most two lines), the red-pencil ring, Überspringen
function drawTutorial() {
  tutUpdate();
  const s = tutStep(); if (!s) return;
  const tg = tutTarget();
  if (tg) {
    const t = clamp((gnow - S.tut.t - 250) / 700, 0, 1), wob = gnow - S.tut.missT < 400 ? Math.sin((gnow - S.tut.missT) / 40) * 4 : 0;
    if (A.drawHighlight) A.drawHighlight(ctx, tg.x + wob, tg.y, tg.w, tg.h, t, 7400 + S.tut.i);
    else pline(ell(tg.x + tg.w / 2 + wob, tg.y + tg.h / 2, tg.w / 2 + 14, tg.h / 2 + 12, 30), PAL.red, 2.6, 7400 + S.tut.i, t);
  }
  if (s.text && !S.sliding && gnow > S.settleT) { // v7: the first note waits until the opening has settled
    const lines = T(s.text), w = clamp(Math.max(...lines.map(l => measure(l.replace('Ä', 'A'), fHand(38)))) + 160, 380, 640), x = LW / 2 - w / 2, y = 100, h = lines.length > 1 ? 112 : 84, up = clamp((gnow - S.tut.t) / 700, 0, 1);
    noteCard(x, y, w, h, 4500 + S.tut.i, -.006, PAL.paper);
    if (A.drawAttiHead) A.drawAttiHead(ctx, x + 58, y + h / 2 + 4, h > 90 ? .62 : .5, { facing: 1, variant: 'young', hat: false, fade: .18 }); else A.dot(ctx, x + 58, y + h / 2, 22, PAL.barn);
    lines.slice(0, 2).forEach((ln, i) => txtA(ln, x + 118, y + (h > 90 ? 48 : 54) + i * 40, fitFont(ln.replace('Ä', 'A'), fHand, 38, w - 140), PAL.ink, { upto: clamp(up * 2 - i, 0, 1) }));
    ctx.restore();
  }
  const r = tutSkipRect();
  txt(T('skip'), r.x + r.w - 10, r.y + 32, fMono(portrait ? 22 : 16), PAL.ink, { align: 'right', alpha: .6 });
}
