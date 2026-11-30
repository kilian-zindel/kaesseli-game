/* Kässeli dev page: one canned scene per rule. Loaded by index.html only with ?dev.
 * ?dev                 panel + self-check (every scene through pure KRules.apply)
 * ?dev&scene=id        load that scene into the game and play it (close, tip / build / next)
 * &clean               hide the panel (clean screenshots)
 * Keys: [ ] prev/next scene, Enter plays, H hides the panel.
 * Reads hooks only (window.__GAME); never patches game.js.
 */
(function () {
  'use strict';
  var R = window.KRules, Q = new URLSearchParams(location.search);
  function G() { return window.__GAME; }

  // ------------------------------------------------------------ builders
  function it(good, level, uid) { return { uid: uid || ('d' + (it.n = (it.n || 0) + 1)), good: good, level: level == null ? 1 : level }; }
  function base(o) {
    o = o || {};
    var st = R.newRun(o.seed || 11, {});
    st.first = false;
    st.day = o.day || 2;
    st.cal = st.cal.map(function (c) { return { weekday: c.weekday, kind: c.kind }; });
    st.cal[st.day - 1] = { weekday: o.wd || 'Di', kind: o.kind || 'normal' };
    st.spots = o.spots || 4;
    st.shelf = [null, null, null, null, null, null, null, null];
    (o.shelf || []).forEach(function (x, i) { st.shelf[i] = x; });
    st.basket = o.basket || [];
    st.nails = o.nails || [null, null, null];
    st.nailsOpen = o.nailsOpen || 3;
    st.drawings = o.drawings || 0;
    st.debt = o.debt || 0;
    st.cash = o.cash == null ? 40 : o.cash;
    st.built = Object.assign({ brett: false, huehner: false, bienen: false, baenkli: false, wegweiser: false, kuh: false }, o.built || {});
    if (st.built.brett) st.spots = 8;
    st.phase = o.phase || 'morning';
    st.offer = o.offer || null;
    st.kuhOffered = !!o.kuhOffered; st.kuhArriving = !!o.kuhArriving;
    st.log = o.log || [];
    st.nextUid = 500;
    return st;
  }
  function ev(type, f) { return function (E) { return E.some(function (e) { return e.type === type && (!f || f(e)); }); }; }
  function all() { var a = [].slice.call(arguments); return function (E) { return a.every(function (f) { return f(E); }); }; }
  function none(type, f) { var g = ev(type, f); return function (E) { return !g(E); }; }
  function cnt(type, f, n) { return function (E) { return E.filter(function (e) { return e.type === type && (!f || f(e)); }).length === n; }; }

  var SC = [];
  function S(o) { SC.push(o); }
  // visitors
  S({ id: 'wanderer-take', label: 'Wanderer takes the first item that is not teuer', st: function () { return base({ shelf: [it('mutschli')] }); }, act: 'close', expect: ev('take', function (e) { return e.who === 'wanderer'; }) });
  S({ id: 'wanderer-skip-dear', label: 'Wanderer walks past the dear stuff', st: function () { return base({ shelf: [it('kaese', 2)] }); }, act: 'close', expect: ev('skip', function (e) { return e.who === 'wanderer' && e.reason === 'dear'; }) });
  S({ id: 'drawing-bonus', label: 'Pinned drawings: each Wanderer pays +1 per drawing', st: function () { return base({ drawings: 2, shelf: [it('eier'), it('salsiz')] }); }, act: 'close', expect: ev('coin', function (e) { return e.kind === 'drawing' && e.amount > 0; }) });
  S({ id: 'nonna-round', label: 'Nonna rounds the tag up to the next 5', st: function () { return base({ wd: 'Mo', shelf: [it('salsiz'), it('salsiz'), it('salsiz'), it('birnbrot')] }); }, act: 'close', expect: ev('coin', function (e) { return e.who === 'nonna' && e.kind === 'round'; }) });
  S({ id: 'nonna-dear-exact', label: 'Nonna pays a teuer tag exactly', st: function () { return base({ wd: 'Mo', shelf: [it('birnbrot', 2)] }); }, act: 'close', expect: all(ev('coin', function (e) { return e.who === 'nonna' && e.kind === 'exact'; }), none('coin', function (e) { return e.who === 'nonna' && e.kind === 'round'; })) });
  S({ id: 'nonna-tidy', label: 'Nonna tidies toward the door', st: function () { return base({ wd: 'Mo', shelf: [null, it('kaese', 2), it('birnbrot', 2), it('honig', 2)] }); }, act: 'close', expect: ev('tidy', function (e) { return e.moves.length > 0; }) });
  S({ id: 'velo-short', label: 'Velo pay half, owe the rest', st: function () { return base({ wd: 'Mi', kind: 'race', shelf: [it('kaese', 2), it('salsiz', 2), it('honig', 2), it('birnbrot', 2)] }); }, act: 'close', expect: ev('coin', function (e) { return e.kind === 'short'; }) });
  S({ id: 'debt-paid', label: "Yesterday's Velo debt arrives in the box, with a note", st: function () { return base({ debt: 9, shelf: [it('salsiz')] }); }, act: 'close', expect: all(ev('coin', function (e) { return e.kind === 'debt'; }), ev('boxnote', function (e) { return e.from === 'velo'; })) });
  S({ id: 'zh-take', label: 'ZH takes the dearest teuer item', st: function () { return base({ shelf: [it('kaese', 2), it('honig', 2)] }); }, act: 'close', expect: ev('take', function (e) { return e.who === 'zh' && e.good === 'kaese'; }) });
  S({ id: 'zh-skip', label: "ZH doesn't trust cheap", st: function () { return base({ shelf: [it('salsiz'), it('salsiz'), it('salsiz'), it('salsiz')] }); }, act: 'close', expect: ev('skip', function (e) { return e.who === 'zh' && e.reason === 'cheap'; }) });
  S({ id: 'kinder-drawing', label: 'School kids take from the bottom shelf, pay with a drawing', st: function () { return base({ built: { brett: true }, shelf: [it('kaese', 2), it('kaese', 2), it('kaese', 2), it('kaese', 2), it('eier', 2), it('salsiz', 2)] }); }, act: 'close', expect: ev('drawing') });
  S({ id: 'kinder-noshelf', label: 'School kids look low, no bottom shelf', st: function () { return base({ shelf: [it('mutschli')] }); }, act: 'close', expect: ev('skip', function (e) { return e.who === 'kinder' && e.reason === 'noshelf'; }) });
  S({ id: 'spoil', label: 'Eggs and Mutschli go to the kitchen at dusk', st: function () { return base({ shelf: [it('kaese', 2), it('kaese', 2), it('eier', 2)], basket: [it('mutschli')] }); }, act: 'close', expect: ev('spoil') });
  S({ id: 'overflow', label: 'Basket full: the morning extras go to the kitchen', st: function () { var b = []; for (var i = 0; i < 8; i++) b.push(it('salsiz')); return base({ phase: 'evening', basket: b }); }, act: 'next', expect: ev('overflow') });
  // signs
  S({ id: 'sign-honig', label: 'Sign honig: honey has no tag', st: function () { return base({ nails: ['honig', null, null], shelf: [it('honig'), it('honig')] }); }, act: 'close', expect: ev('coin', function (e) { return e.sign === 'honig'; }) });
  S({ id: 'sign-nimm', label: 'Sign nimm: Nonna leaves a Konfi in every empty top spot', st: function () { return base({ wd: 'Mo', nails: ['nimm', null, null], shelf: [it('birnbrot', 2)] }); }, act: 'close', expect: ev('leave') });
  S({ id: 'sign-wechsel', label: 'Sign wechsel: change in the box, Velo pay in full', st: function () { return base({ wd: 'Mi', kind: 'race', nails: ['wechsel', null, null], shelf: [it('eier'), it('salsiz'), it('kaese', 2)] }); }, act: 'close', expect: ev('coin', function (e) { return e.kind === 'change'; }) });
  S({ id: 'sign-kinder', label: 'Sign kinder: kids take from any shelf', st: function () { return base({ nails: ['kinder', null, null], shelf: [it('kaese', 2), it('eier', 2), it('salsiz', 2)] }); }, act: 'close', expect: ev('drawing') });
  S({ id: 'sign-rennen', label: 'Sign rennen: twice the riders, tag +1 each', st: function () { return base({ wd: 'Mi', kind: 'race', nails: ['rennen', null, null], shelf: [it('kaese', 2), it('salsiz', 2), it('honig', 2), it('birnbrot', 2)] }); }, act: 'close', expect: ev('coin', function (e) { return e.kind === 'plus1'; }) });
  S({ id: 'sign-bau', label: 'Sign bau: twice the ZH', st: function () { return base({ nails: ['bau', null, null], shelf: [it('kaese', 2), it('honig', 2)] }); }, act: 'close', expect: ev('arrive', function (e) { return e.who === 'zh' && e.n === 2; }) });
  S({ id: 'sign-twint', label: 'Sign twint: exact tags, kids take nothing', st: function () { return base({ nails: ['twint', null, null], shelf: [it('salsiz')] }); }, act: 'close', expect: ev('skip', function (e) { return e.who === 'kinder' && e.reason === 'twint'; }) });
  S({ id: 'sign-hang', label: "A stranger's note hung on a nail", st: function () { return base({ phase: 'evening', offer: ['kinder', 'honig'], nailsOpen: 1 }); }, act: 'note', expect: ev('hung') });
  // builds
  ['brett', 'huehner', 'bienen', 'baenkli', 'wegweiser', 'kuh'].forEach(function (b) {
    S({ id: 'build-' + b, label: 'Build: ' + R.BUILDS[b].name, st: function () { return base({ phase: 'evening', cash: 200, kuhOffered: b === 'kuh' }); }, act: 'build:' + b, expect: ev('built', function (e) { return e.id === b; }) });
  });
  // days
  S({ id: 'rain', label: 'Rain: one Wanderer, no ZH, no Velo', st: function () { return base({ kind: 'rain', shelf: [it('salsiz'), it('kaese', 2)] }); }, act: 'close', expect: all(cnt('arrive', function (e) { return e.who === 'wanderer'; }, 1), none('arrive', function (e) { return e.who === 'zh'; })) });
  S({ id: 'race', label: 'Race day: three riders', st: function () { return base({ wd: 'Mi', kind: 'race', shelf: [it('eier'), it('eier'), it('salsiz'), it('mutschli')] }); }, act: 'close', expect: cnt('arrive', function (e) { return e.who === 'velo'; }, 3) });
  S({ id: 'chilbi', label: 'Chilbi: six Wanderers, four ZH', st: function () { return base({ day: 7, wd: 'So', kind: 'chilbi', shelf: [it('salsiz'), it('mutschli'), it('kaese', 2), it('honig', 2)] }); }, act: 'close', expect: cnt('arrive', function (e) { return e.who === 'wanderer'; }, 6) });
  S({ id: 'empty-shelf', label: 'Empty shelf: everyone walks on', st: function () { return base({}); }, act: 'close', expect: all(ev('skip', function (e) { return e.reason === 'none'; }), none('take')) });
  S({ id: 'heli', label: 'Wanda, per Helikopter', st: function () { return base({ phase: 'evening', built: { kuh: true }, kuhOffered: true, kuhArriving: true, cash: 60 }); }, act: 'next', expect: ev('heli') });
  S({ id: 'summer-end', label: 'Summer end: the descent and the tally', st: function () { var log = []; for (var d = 1; d <= 12; d++) log.push({ day: d, expected: 30 + d * 4, paid: 28 + d * 5, built: [] }); return base({ day: 12, wd: 'Fr', phase: 'evening', cash: 352, debt: 7, log: log, built: { brett: true, baenkli: true } }); }, act: 'next', expect: ev('summer') });
  S({ id: 'phone-portrait', label: 'Phone portrait layout (open at 390x844)', st: function () { return base({ wd: 'Mo', drawings: 2, nails: ['kinder', 'honig', null], shelf: [it('mutschli'), it('birnbrot', 2), it('honig'), it('kaese', 0)], basket: [it('eier'), it('salsiz')] }); }, act: 'close', expect: ev('dusk') });

  // ------------------------------------------------------------ self-check (pure)
  function actionOf(a) {
    if (a === 'close') return { t: 'close' };
    if (a === 'next') return { t: 'next' };
    if (a === 'note') return { t: 'note', pick: 0, nail: 0 };
    if (a.indexOf('build:') === 0) return { t: 'build', id: a.slice(6) };
    return null;
  }
  var results = {};
  SC.forEach(function (s) {
    try {
      var r = R.apply(s.st(), actionOf(s.act));
      results[s.id] = !r.ok ? 'error ' + r.why : s.expect(r.events) ? 'ok' : 'MISSING';
    } catch (e) { results[s.id] = 'error ' + e.message; }
  });
  try { console.table(SC.map(function (s) { return { id: s.id, result: results[s.id] }; })); } catch (e) { }

  // ------------------------------------------------------------ play a scene in the game
  var cur = -1, playing = false;
  function waitFor(fn, ms) { return new Promise(function (res) { var t0 = Date.now(); (function k() { if (fn() || Date.now() - t0 > (ms || 60000)) res(); else setTimeout(k, 50); })(); }); }
  function load(id) {
    var g = G(); if (!g) { report('missing __GAME'); return false; }
    ['devState', 'close', 'tip', 'build', 'next', 'pickNote'].forEach(function (h) { if (typeof g[h] !== 'function') report('missing __GAME hook: ' + h); });
    var k = SC.findIndex(function (s) { return s.id === id; }); if (k < 0) return false;
    cur = k; g.devState(SC[k].st()); render(); return true;
  }
  function play() {
    var g = G(), s = SC[cur]; if (!g || !s || playing) return Promise.resolve();
    playing = true;
    var a = s.act, p;
    if (a === 'close') p = Promise.resolve(g.close()).then(function () { return waitFor(function () { return g.phase === 'dusk' && !g.busy; }); }).then(function () { return g.tip(); });
    else if (a === 'next') p = Promise.resolve(g.next());
    else if (a === 'note') p = Promise.resolve(g.pickNote(0, 0));
    else if (a.indexOf('build:') === 0) p = Promise.resolve(g.build(a.slice(6)));
    return p.then(function () { playing = false; window.__DEV.played = s.id; render(); }, function (e) { playing = false; console.error(e); });
  }

  // ------------------------------------------------------------ panel
  var panel = null, msgs = [];
  function report(m) { if (msgs.indexOf(m) < 0) msgs.push(m); console.warn(m); render(); }
  function render() {
    if (Q.has('clean')) return;
    if (!panel) {
      panel = document.createElement('div');
      panel.style.cssText = 'position:fixed;left:8px;top:8px;max-height:92vh;overflow:auto;background:#E3DEC5;color:#2B2626;font:500 11px "IBM Plex Mono",monospace;padding:8px 10px;z-index:9;border-left:3px solid #4B3428';
      document.body.appendChild(panel);
    }
    var ok = SC.filter(function (s) { return results[s.id] === 'ok'; }).length;
    var un = G() && G().unrendered ? G().unrendered : [];
    panel.innerHTML = '<div>KÄSSELI DEV  ' + ok + '/' + SC.length + ' OK  UNRENDERED: ' + (un.length ? un.join(',') : 'none') + '</div>' +
      msgs.map(function (m) { return '<div style="color:#B5432E">' + m + '</div>'; }).join('') +
      SC.map(function (s, i) {
        var r = results[s.id], c = r === 'ok' ? '#2B2626' : '#B5432E';
        return '<div style="cursor:pointer;color:' + c + (i === cur ? ';text-decoration:underline' : '') + '" data-i="' + i + '">' + (r === 'ok' ? 'ok  ' : r + ' ') + s.id + '  <span style="opacity:.6">' + s.label + '</span></div>';
      }).join('');
    panel.querySelectorAll('[data-i]').forEach(function (d) { d.onclick = function () { load(SC[+d.getAttribute('data-i')].id); play(); }; });
  }
  addEventListener('keydown', function (e) {
    if (e.key === ']' || e.key === '[') { var k = (cur + (e.key === ']' ? 1 : -1) + SC.length) % SC.length; load(SC[k].id); }
    else if (e.key === 'Enter') play();
    else if (e.key === 'h' || e.key === 'H') { if (panel) panel.style.display = panel.style.display === 'none' ? '' : 'none'; }
  });

  window.__DEV = { scenes: SC, results: results, load: load, play: play, ready: false, played: null };
  waitFor(function () { return G() && G().phase && G().phase !== 'boot'; }, 15000).then(function () {
    render();
    var sid = Q.get('scene');
    if (sid && load(sid)) { setTimeout(function () { play(); }, 300); }
    window.__DEV.ready = true;
  });
})();
