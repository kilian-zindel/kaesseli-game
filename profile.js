/* Kässeli: profile.js. What the alp remembers between summers: best score, summers count, mute, language, Ätti's mark. Nothing else.
 *
 * window.KProfile (also module.exports under node):
 *   var p = KProfile.load();   // {v:2, best, summers, mute, lang:'en'|'de' (default en, v7.1), mark, tutDone, bestStars}  (v6: the tutorial is offered until tutDone)
 *   p.summers++; KProfile.save(p);   // true if it reached localStorage
 *   KProfile.reset();          // back to defaults (dev, ?fresh)
 *   KProfile.setMemoryOnly(true)  // ?fresh: never touch storage this session
 * Storage key 'kaesseli.v2' (v1 data, including its built list, is ignored on purpose).
 */
(function (root) {
  'use strict';
  var KEY = 'kaesseli.v2';
  var mem = null, memOnly = false;

  function defaults() { return { v: 2, best: 0, summers: 0, mute: false, lang: 'en', mark: 400, tutDone: false, bestStars: 0 }; }
  function num(x, d) { return typeof x === 'number' && isFinite(x) && x >= 0 ? Math.floor(x) : d; }
  function clean(o) {
    var d = defaults();
    if (!o || typeof o !== 'object') return d;
    d.best = num(o.best, 0); d.summers = num(o.summers, 0); d.mute = !!o.mute;
    d.lang = o.lang === 'de' ? 'de' : 'en'; d.mark = Math.max(400, num(o.mark, 400));
    d.tutDone = !!o.tutDone || d.summers > 0; d.bestStars = Math.min(3, num(o.bestStars, 0));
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
  function reset() {
    mem = defaults();
    var s = storage();
    if (s) { try { s.removeItem(KEY); } catch (e) { /* ignore */ } }
    return clean(mem);
  }
  function setMemoryOnly(b) { memOnly = !!b; }

  var API = { KEY: KEY, defaults: defaults, clean: clean, load: load, save: save, reset: reset, setMemoryOnly: setMemoryOnly };
  if (root) root.KProfile = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
