/* Kässeli client: js/tutorial.js
 * Owns: the first-summer tutorial (bible v6 §D) as one data table of steps: what is allowed (target ids), what is circled, Ätti's note, when it is done.
 *   Locked and deterministic (econ newRun {tutorial:true}): only the circled target answers; DE · EN and Überspringen always do. Tutorial days count in the summer.
 * Exports (shared classic-script scope): TUT_STEPS tutStart tutStep tutTarget tutTargets tutAck tutNoteRect tutAllows tutDropOk tutMiss tutSkip tutAct drawTutorial tutSkipRect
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
// v7.2 (bible §D): info steps (info: 1) have no target: the note shows a small 'tap' hint and waits for a tap on it (S.tut.ack). Nothing is ever timed.
const TUT_STEPS = [
  { id: 'greet', allow: '^$', info: 1, text: 't_greet' },
  { id: 'morning', allow: '^$', info: 1, text: 't_morning' },
  { id: 'kessi', allow: '^kettle$', text: 't_kessi', done: () => S.st.kettles[0].used >= 2 },
  { id: 'mutschli', allow: '^make-mutschli$', text: 't_mutschli', done: () => S.st.overnight.length >= 2 && !S.st.kettles[0].pending },
  { id: 'load', allow: '^(ready|can)\\d+$', text: 't_load', done: () => !S.st.ready.length && !S.st.cans.length },
  { id: 'wagon', allow: '^wagon$', text: 't_wagon', done: () => ON_HUT() },
  { id: 'shelf', allow: '^stack-', text: 't_shelf', done: () => offWagon() },
  { id: 'sign', allow: '^sign$', text: 't_sign', done: () => S.phase !== 'make' },
  { id: 'day', allow: '^$', info: 1, text: 't_day', skip: () => S.phase === 'evening' }, // stays until tapped (bible v7.2 §D)
  { id: 'box', allow: '^box$', text: 't_box', done: () => S.phase === 'evening' },
  { id: 'cow', allow: '^buy-kuh(-tag)?$', text: 't_cow', done: () => S.st.cowsPending.length > 0 },
  { id: 'hay', allow: '^buy-heu(-tag)?$', text: 't_hay', done: () => S.st.hay >= E.TUNE.startHay + 3 },
  { id: 'night1', allow: '^next$', text: 't_night', done: () => S.st.day === 2 && !!S.vis.popup },
  { id: 'popup', allow: '^popup$', hl: '^$', text: 't_order', done: () => popupGone() },
  { id: 'row', allow: '^(ready\\d+|mini-.*)$', hl: () => (S.tut.ack || wagonHas('mutschli') ? '^ready' : '^mini-'), text: 't_row', done: () => wagonHas('mutschli') >= 2 }, // the note first, then (after a tap on it) the Mutschli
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
  { id: 'make3', allow: '^make-(mutschli|laib)$', hlAll: 1, text: 't_make3', done: () => !S.st.kettles[0].pending },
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
function tutStart() { S.tut = { i: 0, t: gnow, missT: -1e9, ack: false, shownT: 0 }; }
const stepDone = s => s.info ? S.tut.ack || !!(s.skip && s.skip()) : s.done();
// a tap on an info note (or on a note's circled thing that only needs a look): the next step
function tutAck() { if (!S.tut) return false; S.tut.ack = true; au('sfx', 'note'); return true; }
function tutStep() { return S.tut ? TUT_STEPS[S.tut.i] : null; }
function tutEnd() { S.tut = null; S.profile.tutDone = true; saveProfile(); }
function tutSkip() { if (!S.tut) return false; au('sfx', 'slip'); tutEnd(); return true; }
// advance while the current step is done (called every frame from update)
function tutUpdate() {
  if (!S.tut || !S.st) return;
  for (let g = 0; g < 4; g++) {
    const s = tutStep(); if (!s) { tutEnd(); return; }
    let ok = false; try { ok = stepDone(s); } catch (e) { ok = false; }
    if (!ok) return;
    S.tut.i++; S.tut.t = gnow; S.tut.ack = false; S.tut.shownT = 0;
    if (S.tut.i >= TUT_STEPS.length) { tutEnd(); return; }
  }
}
function tutAllows(t) { const s = tutStep(); return !!s && new RegExp(s.allow).test(t.id); }
// a drag onto the Kessi or the wagon: only when the step would allow a tap there
function tutDropOk(dest) { const s = tutStep(); if (!s) return true; const re = new RegExp(s.allow); return re.test(dest) || (dest === 'wagon' && (re.test('can0') || re.test('ready0'))); }
function tutMiss() { if (S.tut) S.tut.missT = gnow; }
// the circled target, from the same target list the input uses (logical screen px)
function tutTargets() {
  const s = tutStep(); if (!s || S.busy || S.sliding) return [];
  const re = new RegExp(hlOf(s)), ts = rawTargets().filter(x => re.test(x.id) && x.kind !== 'lang' && x.kind !== 'skip' && x.kind !== 'tutnote');
  return (s.hlAll ? ts : ts.slice(0, 1)).map(t => t.r != null ? { id: t.id, x: t.cx - t.r, y: t.cy - t.r, w: t.r * 2, h: t.r * 2 } : { id: t.id, x: t.x, y: t.y, w: t.w, h: t.h });
}
function tutTarget() { return tutTargets()[0] || null; }
const wantsTarget = s => hlOf(s) !== '^$';
// the note's card (logical screen px); null while it is not shown
function tutNoteRect() {
  const s = tutStep(); if (!s || !s.text || !S.tut.shownT) return null;
  const lines = T(s.text), w = clamp(Math.max(...lines.map(l => measure(l.replace('Ä', 'A'), fHand(38)))) + 160, 380, 680), h = lines.length > 1 ? 112 : 84;
  return { x: LW / 2 - w / 2, y: 100, w, h };
}
// v7.2: a note appears once the view has settled (never during an up/down slide) and, if it circles something, once that thing is there;
// once shown it stays pinned (through slides and busy moments) until its step is done
function tutShowNote() {
  const s = tutStep(); if (!s || !s.text) return false;
  if (S.tut.shownT) return true;
  if (S.sliding || gnow <= S.settleT) return false;
  if (wantsTarget(s) && !tutTarget()) return false;
  S.tut.shownT = gnow; return true;
}
function tutSkipRect() { return { x: LW - 230, y: LH - 56, w: 220, h: 48 }; }
// test hook: do the step (tap the circled target, or the first allowed one)
function tutAct() {
  const s = tutStep(); if (!s) return 'wait';
  if (s.info) { if (!S.tut.shownT) { S.boost = 4; return 'wait'; } tutAck(); return 'tut:' + s.id; }
  const re = new RegExp(s.allow), hl = new RegExp(hlOf(s)), ts = targets().filter(t => t.kind !== 'lang' && t.kind !== 'skip' && t.kind !== 'atti');
  const t = ts.find(x => hl.test(x.id) && re.test(x.id)) || ts.find(x => re.test(x.id));
  if (!t) { S.boost = 4; return 'wait'; }
  activate(t); return 'tut:' + s.id;
}
// Ätti's note (head portrait + at most two lines), the red-pencil ring(s), a small 'tap' on info notes, Überspringen
function drawTutorial() {
  tutUpdate();
  const s = tutStep(); if (!s) return;
  tutTargets().forEach((tg, k) => {
    const t = clamp((gnow - S.tut.t - 250 - k * 200) / 700, 0, 1), wob = gnow - S.tut.missT < 400 ? Math.sin((gnow - S.tut.missT) / 40) * 4 : 0;
    if (A.drawHighlight) A.drawHighlight(ctx, tg.x + wob, tg.y, tg.w, tg.h, t, 7400 + S.tut.i + k * 31);
    else pline(ell(tg.x + tg.w / 2 + wob, tg.y + tg.h / 2, tg.w / 2 + 14, tg.h / 2 + 12, 30), PAL.red, 2.6, 7400 + S.tut.i + k * 31, t);
  });
  S.tut.drawn = tutShowNote(); // test hook: is the note on screen this frame
  if (S.tut.drawn) {
    const lines = T(s.text), R = tutNoteRect(), { x, y, w, h } = R, up = clamp((gnow - S.tut.shownT) / 700, 0, 1);
    noteCard(x, y, w, h, 4500 + S.tut.i, -.006, PAL.paper);
    if (A.drawAttiHead) A.drawAttiHead(ctx, x + 58, y + h / 2 + 4, h > 90 ? .62 : .5, { facing: 1, variant: 'young', hat: false, fade: .18 }); else A.dot(ctx, x + 58, y + h / 2, 22, PAL.barn);
    lines.slice(0, 2).forEach((ln, i) => txtA(ln, x + 118, y + (h > 90 ? 48 : 54) + i * 40, fitFont(ln.replace('Ä', 'A'), fHand, 38, w - 150), PAL.ink, { upto: clamp(up * 2 - i, 0, 1) }));
    if (s.info && up >= 1) txt(T('tap'), x + w - 14, y + h - 10, fHand(24), PAL.ink, { align: 'right', alpha: .55 * clamp((gnow - S.tut.shownT - 700) / 400, 0, 1) });
    ctx.restore();
  }
  const r = tutSkipRect();
  txt(T('skip'), r.x + r.w - 10, r.y + 32, fMono(portrait ? 22 : 16), PAL.ink, { align: 'right', alpha: .6 });
}
