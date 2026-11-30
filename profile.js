/* Kässeli: profile.js. What the hut remembers between summers.
 *
 * window.KProfile (also module.exports under node):
 *   var p = KProfile.load();   // full profile, defaults filled: {best, summers, notesSeen:{g1:true..}, bestBuilt:[], wanda, drawingsEver}
 *   p.summers++; KProfile.save(p);   // true if it reached localStorage
 *   KProfile.seenNote('g1'); KProfile.markNoteSeen('g1');
 *   KProfile.reset();          // back to defaults (dev, ?fresh)
 *   KProfile.setMemoryOnly(true)  // ?fresh: never touch storage this session
 * Storage key 'kaesseli.v1'. Every access in try/catch; in-memory fallback.
 */
(function (root) {
  'use strict';
  var KEY = 'kaesseli.v1';
  var BUILD_IDS = ['brett', 'huehner', 'bienen', 'baenkli', 'wegweiser', 'kuh'];
  var mem = null, memOnly = false;

  function defaults() {
    return { v: 1, best: 0, summers: 0, notesSeen: {}, bestBuilt: [], wanda: false, drawingsEver: 0 };
  }
  function num(x, d) { return typeof x === 'number' && isFinite(x) && x >= 0 ? Math.floor(x) : d; }
  function clean(o) {
    var d = defaults();
    if (!o || typeof o !== 'object') return d;
    d.best = num(o.best, 0);
    d.summers = num(o.summers, 0);
    if (o.notesSeen && typeof o.notesSeen === 'object') {
      Object.keys(o.notesSeen).forEach(function (k) { if (/^g\d+$/.test(k) && o.notesSeen[k]) d.notesSeen[k] = true; });
    }
    if (Array.isArray(o.bestBuilt)) o.bestBuilt.forEach(function (b) { if (BUILD_IDS.indexOf(b) >= 0 && d.bestBuilt.indexOf(b) < 0) d.bestBuilt.push(b); });
    d.wanda = !!o.wanda;
    d.drawingsEver = num(o.drawingsEver, 0);
    return d;
  }
  function storage() { if (memOnly) return null; try { return root.localStorage || null; } catch (e) { return null; } }
  function load() {
    var s = storage(), raw = null;
    if (s) { try { raw = s.getItem(KEY); } catch (e) { raw = null; } }
    if (raw) { try { mem = clean(JSON.parse(raw)); } catch (e) { mem = mem || defaults(); } }
    else if (!mem) mem = defaults();
    return clean(mem);
  }
  function save(p) {
    mem = clean(p || mem);
    var s = storage();
    if (!s) return false;
    try { s.setItem(KEY, JSON.stringify(mem)); return true; } catch (e) { return false; }
  }
  function cur() { if (!mem) load(); return mem; }
  function seenNote(id) { return !!cur().notesSeen[id]; }
  function markNoteSeen(id) { var p = cur(); if (!p.notesSeen[id]) { p.notesSeen[id] = true; save(p); } }
  function reset() {
    mem = defaults();
    var s = storage();
    if (s) { try { s.removeItem(KEY); } catch (e) { /* ignore */ } }
    return clean(mem);
  }
  function setMemoryOnly(b) { memOnly = !!b; }

  var API = { KEY: KEY, defaults: defaults, clean: clean, load: load, save: save, seenNote: seenNote,
    markNoteSeen: markNoteSeen, reset: reset, setMemoryOnly: setMemoryOnly };
  if (root) root.KProfile = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
