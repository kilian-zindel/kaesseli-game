/* Kässeli: audio.js
 * The herd's bells, the spruce box, the wind off the Lenzerhorn. v7: a calm
 * hammered-dulcimer bed with a warm pad through the day (fragments of the organ
 * tune, slower, lots of air); the organ tune itself is a rare reward (sting).
 * Gion's Ländler stays for summer's end. Pure WebAudio, no samples.
 *
 * window.KAudio (and module.exports under node). Every public method is a
 * silent no-op before init() or without WebAudio, and never throws.
 *
 * v8 garden calls (client: au(fn, ...args) -> KAudio[fn](...args)):
 *   au('sfx', 'mrrp')            Frank, random variant; au('sfx', 'mrrp', 0|1) picks "mrrp" | "mrr-rp?"
 *   au('sfx', 'cluck')           hen tap/hop (one or two "buk")
 *   au('sfx', 'eggSong')         dawn, an egg came: quiet cluck run + "ba-GAWK"
 *   au('sfx', 'shake')           tree tapped: leaf rustle (then one appleThud per falling apple, staggered by the client)
 *   au('sfx', 'appleThud')       one apple lands on grass; au('sfx', 'appleThud', 'hard') on wood/the pile
 *   au('sfx', 'ovenTock')        load into and take out of the oven
 *   au('sfx', 'bakeOut')         the bake set down: warm thump + paper
 *   au('sfx', 'munch', cowIdx)   cow eats an apple; WITH a cow index it rings her bell itself (~1 s later): don't also call bell()
 *   au('loop', 'fire', true)     oven lit: crackle loop fades in (idempotent). au('loop', 'fire', false): fades out, no click.
 *                                Call false when the oven goes out / the night ends. Remembered if called before init().
 * Rot uses the existing au('sfx', 'spoil').
 */
(function (root) {
  'use strict';

  var STORE_KEY = 'kaesseli.mute';
  var MASTER = 0.89;
  var LOOK = 0.12;              // scheduler lookahead, s
  var TICK_MS = 25;
  var BPM = 92, BEAT = 60 / BPM;
  var MAX_BELLS = 20;           // bell voices, oldest stolen
  var FADE_TAU = 0.9;           // bus crossfade time constant (~2.7 s to settle)

  var ctx = null, ownCtx = false, N = null, mode = 'silent', muted = false;
  var Q = [];                   // scheduled events {t, fn, tag}
  var bellVoices = [];
  var listening = false, stale = false, mediaEl = null;
  var S = { timer: null, herd: 4, herdNext: [],
            duskPlayed: false, endUntil: 0, heli: null, bedNext: 0, bedN: 0, lastBell: -99,
            calmN: 0, farNext: 0, stingAt: -1e9, stingEnd: 0, stingN: 0, morn: [] };
  var STING_COOLDOWN = 90, STING_CHANCE = { atti: 0.9, cow: 0.75, order: 0.75 };
  var MORN_KEY = 'kaesseli.morning';

  try { muted = !!(root.localStorage && root.localStorage.getItem(STORE_KEY) === '1'); } catch (e) { /* private mode */ }
  try { S.morn = JSON.parse((root.localStorage && root.localStorage.getItem(MORN_KEY)) || '[]').slice(-2); } catch (e) { S.morn = []; }

  function warn(e) { try { if (root.console) root.console.warn('[KAudio]', e); } catch (x) { /* nothing */ } }

  /* ------------------------------------------------------------------ */
  /* Helpers                                                              */
  /* ------------------------------------------------------------------ */
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function jit(x, p) { p = p == null ? 0.04 : p; return x * (1 + rnd(-p, p)); }
  function hum() { return rnd(-0.006, 0.006); }
  function now() { return ctx.currentTime + 0.01; }
  function nyq(f) { return f < ctx.sampleRate * 0.45; }

  function hash(s) {
    var h = 2166136261 >>> 0; s = String(s);
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  function G(v, dest) { var g = ctx.createGain(); g.gain.value = v; if (dest) g.connect(dest); return g; }
  function F(type, f, q, dest) {
    var b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f;
    if (q != null) b.Q.value = q; if (dest) b.connect(dest); return b;
  }
  function O(type, f, t, stop, dest) {
    var o = ctx.createOscillator();
    if (typeof type === 'string') o.type = type; else o.setPeriodicWave(type);
    o.frequency.setValueAtTime(f, t);
    if (dest) o.connect(dest);
    o.start(t); if (stop != null) o.stop(stop);
    return o;
  }
  function Nz(kind, t, stop, dest) {
    var s = ctx.createBufferSource(); s.buffer = N.buf[kind]; s.loop = true;
    if (dest) s.connect(dest);
    s.start(t, Math.random() * (s.buffer.duration - 0.3)); if (stop != null) s.stop(stop);
    return s;
  }
  // percussive: exponential up in att, down over dec (never starts or ends at non-zero)
  function perc(p, t, peak, att, dec) {
    peak = Math.max(peak, 0.0002);
    p.setValueAtTime(0.0001, t);
    p.exponentialRampToValueAtTime(peak, t + att);
    p.exponentialRampToValueAtTime(0.0001, t + att + dec);
  }
  function ahr(p, t, peak, att, hold, rel) {
    peak = Math.max(peak, 0.0002);
    p.setValueAtTime(0.0001, t);
    p.exponentialRampToValueAtTime(peak, t + att);
    p.setValueAtTime(peak, t + att + Math.max(hold, 0.001));
    p.exponentialRampToValueAtTime(0.0001, t + att + Math.max(hold, 0.001) + rel);
  }
  // clusters of tiny attacks: gravel crunch, paper, chalk, coins tumbling
  function grains(p, t, dur, n, peak, dec, times) {
    p.setValueAtTime(0, t);
    var ts = times || [];
    if (!times) { for (var i = 0; i < n; i++) ts.push(t + Math.random() * dur); ts.sort(); }
    var top = Math.floor(Math.random() * ts.length);   // one grain always at full level: steadier peaks
    ts.forEach(function (ti, i) {
      p.setTargetAtTime(peak * (i === top ? 1 : rnd(0.35, 1)), ti, 0.0006);
      p.setTargetAtTime(0, ti + 0.0025, dec * rnd(0.6, 1.4));
    });
    p.setTargetAtTime(0, t + dur + dec * 3, 0.01);
  }
  // filtered noise voice; returns {g, f}
  function nz(t, dur, o, dest) {
    var g = G(0, dest || N.sfxIn);
    var f = F(o.type || 'bandpass', o.f, o.q == null ? 1 : o.q, g);
    if (o.fEnd) { f.frequency.setValueAtTime(o.f, t); f.frequency.exponentialRampToValueAtTime(o.fEnd, t + dur); }
    Nz(o.kind || 'pink', t, t + dur + 0.08, f);
    return { g: g, f: f };
  }
  // pitched hit
  function tone(t, o, dest) {
    if (!nyq(o.f)) return null;
    var g = G(0, dest || N.sfxIn);
    var osc = O(o.type || 'sine', o.f, t, t + (o.att || 0.003) + o.dur + 0.05, g);
    if (o.fEnd) osc.frequency.exponentialRampToValueAtTime(o.fEnd, t + o.dur);
    perc(g.gain, t, o.g, o.att || 0.003, o.dur);
    return g;
  }

  function makeNoise(kind, secs) {
    var sr = ctx.sampleRate, len = Math.floor(sr * secs);
    var b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    var i, w, last = 0, peak = 0, b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (i = 0; i < len; i++) {
      w = Math.random() * 2 - 1;
      if (kind === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
        d[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
      } else { last = (last + 0.02 * w) / 1.02; d[i] = last; }
      if (Math.abs(d[i]) > peak) peak = Math.abs(d[i]);
    }
    var fade = Math.floor(sr * 0.05), k;
    for (i = 0; i < len; i++) d[i] /= (peak || 1);
    for (i = 0; i < fade; i++) { k = i / fade; d[i] = d[i] * k + d[len - fade + i] * (1 - k); }
    return b;
  }

  /* ------------------------------------------------------------------ */
  /* Graph                                                                */
  /* ------------------------------------------------------------------ */
  // voices -> buses (music, ambience, bells, sfx) -> mix -> compressor -> master -> out
  function build(out) {
    N = { buf: {} };
    N.buf.pink = makeNoise('pink', 4);
    N.buf.brown = makeNoise('brown', 4);
    var t = ctx.currentTime;
    N.master = G(muted ? 0 : MASTER, out);
    N.comp = ctx.createDynamicsCompressor();
    N.comp.threshold.value = -6; N.comp.knee.value = 4; N.comp.ratio.value = 6;
    N.comp.attack.value = 0.003; N.comp.release.value = 0.25;
    N.lim = ctx.createDynamicsCompressor();   // brickwall-ish safety: peaks stay under -1 dBFS
    N.lim.threshold.value = -4; N.lim.knee.value = 0; N.lim.ratio.value = 20; N.lim.attack.value = 0.001; N.lim.release.value = 0.1;
    N.comp.connect(N.lim); N.lim.connect(N.master);
    N.mix = G(1, N.comp);
    N.music = G(1, N.mix);
    N.bedLP = F('lowpass', 3400, 0.5, N.music);      // the calm bed: its own bus so a sting can duck it
    N.bed = G(1, N.bedLP);
    N.ambience = G(0, N.mix);
    N.bells = G(1, N.mix);
    N.sfx = G(1, N.mix);
    N.door = F('lowpass', 18000, 0.5, N.sfx);     // shut door: 1.2 kHz in 'day'
    N.sfxIn = G(1, N.door);
    N.analyser = ctx.createAnalyser(); N.analyser.fftSize = 2048; N.master.connect(N.analyser);

    // open air: a short slap off the barn, lowpassed. Not a room.
    N.room = G(1);
    var d1 = ctx.createDelay(1), d2 = ctx.createDelay(1), rl = F('lowpass', 2200, 0.5), fb = G(0.28), ret = G(0.55, N.mix);
    d1.delayTime.value = 0.073; d2.delayTime.value = 0.131;
    N.room.connect(d1); N.room.connect(d2); d1.connect(rl); d2.connect(rl); rl.connect(ret); rl.connect(fb); fb.connect(d1);
    N.musicSend = G(0.16, N.room); N.music.connect(N.musicSend);
    N.bellSend = G(0.22, N.room); N.bells.connect(N.bellSend);
    N.far = G(1, F('lowpass', 1300, 0.5, N.bells));   // distant bells: further up the slope

    // the mountain answers: 1.1 s echo off the Lenzerhorn
    N.echo = G(1);
    var ed = ctx.createDelay(3), el = F('lowpass', 1400, 0.5), ef = G(0.3), eo = G(0.42, N.mix);
    ed.delayTime.value = 1.1; N.echo.connect(ed); ed.connect(el); el.connect(eo); el.connect(ef); ef.connect(ed);
    N.bedEcho = G(0.14, N.echo); N.bed.connect(N.bedEcho);

    // wind: bandpassed pink drifting 250..700 Hz, gusts on incommensurate LFOs, plus a brown floor
    var W = 0.015;
    N.windLP = F('lowpass', 18000, 0.5, N.ambience);   // night: darker
    var wbp = F('bandpass', 470, 0.8), wg = G(0.5 * W, N.windLP);
    wbp.connect(wg); Nz('pink', t, null, wbp);
    function lfo(hz, depth, param) { var o = ctx.createOscillator(); o.frequency.value = hz; var g = G(depth); o.connect(g); g.connect(param); o.start(t); return o; }
    lfo(1 / 11, 130, wbp.frequency); lfo(1 / 17, 100, wbp.frequency);
    lfo(1 / 13, 0.26 * W, wg.gain); lfo(1 / 7.3, 0.12 * W, wg.gain);
    var wlp = F('lowpass', 320, 0.5), wg2 = G(0.45 * W, N.windLP);
    wlp.connect(wg2); Nz('brown', t, null, wlp);
    lfo(1 / 19, 0.18 * W, wg2.gain);

    // clarinet: odd harmonics strong, evens weak
    var im = [0, 1, 0.06, 0.5, 0.05, 0.28, 0.03, 0.14, 0.02, 0.07, 0.01, 0.035];
    N.clarWave = ctx.createPeriodicWave(new Float32Array(im.length), new Float32Array(im));
    // rotor blade pulse
    var rp = [0, 1, 0.6, 0.35, 0.2, 0.1];
    N.rotorWave = ctx.createPeriodicWave(new Float32Array(rp.length), new Float32Array(rp));
  }

  /* ------------------------------------------------------------------ */
  /* Bells                                                                */
  /* ------------------------------------------------------------------ */
  // each cow: her own seeded bell. Ranges never overlap, so she is known by ear.
  var COW_BASE = [
    { lo: 560, hi: 640, kind: 'glocke' },   // Bella
    { lo: 700, hi: 780, kind: 'glocke' },   // Nora
    { lo: 470, hi: 520, kind: 'glocke' },   // Wachtel
    { lo: 880, hi: 980, kind: 'schelle' },  // Albula, the grey one: a forged Schelle
    { lo: 370, hi: 400, kind: 'glocke' }    // Wanda, flown in: the deepest
  ];
  var cowSpecs = {};
  function cowSpec(i) {
    if (cowSpecs[i]) return cowSpecs[i];
    var r = mulberry(hash('kaesseli.cow.' + i)), base = COW_BASE[i % 5] || COW_BASE[0];
    var f0 = base.lo + r() * (base.hi - base.lo);
    if (i >= 5) f0 *= 1 + 0.07 * Math.floor(i / 5);
    var sch = base.kind === 'schelle', bright = 0.75 + r() * 0.5;
    var R = [1, 1.47, 2.09, 2.56, 3.39], W = [1, 0.62, 0.5, 0.32, 0.2], D = [1.5, 1.1, 0.8, 0.5, 0.3];
    var parts = R.map(function (ratio, k) {
      return { r: ratio * (1 + (r() * 2 - 1) * 0.02), w: W[k] * Math.pow(bright, k) * (sch && k ? 1.2 : 1),
               d: D[k] * (sch ? 0.6 : 1) * (0.85 + r() * 0.3) };
    });
    cowSpecs[i] = { f0: f0, parts: parts, clank: 2.2 + r() * 1.2 };
    return cowSpecs[i];
  }
  // the Kässeli's own bell: a small brass Glocke, more harmonic so the ladder sings in tune
  var BOX = { f0: 440, parts: [{ r: 1, w: 1, d: 1.3 }, { r: 2.0, w: 0.32, d: 0.7 }, { r: 3.01, w: 0.12, d: 0.4 }, { r: 4.18, w: 0.05, d: 0.2 }], clank: 3.1 };
  var TREICHEL = [
    { f0: 138, parts: [{ r: 1, w: 1, d: 2.6 }, { r: 1.52, w: 0.6, d: 1.8 }, { r: 2.13, w: 0.4, d: 1.2 }, { r: 2.7, w: 0.25, d: 0.8 }, { r: 3.6, w: 0.12, d: 0.5 }], clank: 1.6 },
    { f0: 156, parts: [{ r: 1, w: 1, d: 2.4 }, { r: 1.49, w: 0.6, d: 1.7 }, { r: 2.18, w: 0.38, d: 1.1 }, { r: 2.74, w: 0.24, d: 0.7 }, { r: 3.55, w: 0.1, d: 0.45 }], clank: 1.6 }
  ];
  var CHURCH = { f0: 293.7, parts: [{ r: 0.5, w: 0.5, d: 6 }, { r: 1, w: 1, d: 4.5 }, { r: 1.2, w: 0.6, d: 3.5 }, { r: 1.5, w: 0.4, d: 3 }, { r: 2, w: 0.35, d: 2.4 }, { r: 2.5, w: 0.15, d: 1.8 }, { r: 3, w: 0.1, d: 1.2 }], clank: 1.2 };

  function stealBells() {
    var t = ctx.currentTime;
    bellVoices = bellVoices.filter(function (v) { return v.end > t; });
    while (bellVoices.length >= MAX_BELLS) {
      var v = bellVoices.shift();
      try { v.g.gain.setTargetAtTime(0, t, 0.015); v.srcs.forEach(function (s) { s.stop(t + 0.12); }); } catch (e) { /* already stopped */ }
    }
  }
  // o: {vel, lp, dest, pj (pitch mult), bright (extra high partial), send}
  function strike(spec, t, o) {
    stealBells();
    var dest = o.dest || N.bells, vel = o.vel, pj = o.pj || 1;
    var g = G(1), lp = F('lowpass', o.lp || 4000, 0.5, dest); g.connect(lp);
    if (o.send) { var s = G(o.send, o.send2 || N.echo); g.connect(s); }
    var srcs = [], end = t, norm = 1 / 5.5;
    spec.parts.forEach(function (p) {
      var f = spec.f0 * p.r * pj; if (!nyq(f)) return;
      var pg = G(0, g); perc(pg.gain, t, vel * p.w * norm, 0.002, p.d);
      srcs.push(O('sine', f, t, t + p.d + 0.1, pg)); end = Math.max(end, t + p.d + 0.1);
    });
    if (o.bright) {   // kind coin: the +12 partial, brighter
      var f2 = spec.f0 * 2 * pj;
      if (nyq(f2)) { var bg = G(0, g); perc(bg.gain, t, vel * 0.55 * norm, 0.002, 0.9); srcs.push(O('sine', f2, t, t + 1, bg)); }
      var f4 = spec.f0 * 4.02 * pj;
      if (nyq(f4)) { var tg = G(0, g); perc(tg.gain, t, vel * 0.18 * norm, 0.001, 0.25); srcs.push(O('sine', f4, t, t + 0.3, tg)); }
    }
    // clapper clank: a few ms of bandpassed noise
    var cg = G(0, g), cf = F('bandpass', Math.min(spec.f0 * spec.clank * pj, ctx.sampleRate * 0.4), 1.4, cg);
    perc(cg.gain, t, vel * 0.3, 0.0015, 0.014);
    srcs.push(Nz('pink', t, t + 0.06, cf));
    bellVoices.push({ g: g, srcs: srcs, end: end });
  }

  function cowStrike(i, t, vel, lp, bounces, dest) {
    var spec = cowSpec(i), pj = jit(1, 0.015);
    strike(spec, t, { vel: vel, lp: lp, pj: pj, dest: dest });
    var dt = 0;
    for (var b = 1; b < bounces; b++) {   // the clapper swings back: klong, klong
      dt += rnd(0.11, 0.22);
      strike(spec, t + dt, { vel: vel * rnd(0.3, 0.55) / b, lp: lp, pj: pj, dest: dest });
    }
  }

  // herd behaviour per mode: grazing strikes, Poisson-ish
  var HERD = {
    title:   { gap: [30, 50], lp: 2400, vel: 0.8 },
    morning: { gap: [25, 45], lp: 3800, vel: 0.9 },
    day:     { gap: [28, 48], lp: 3000, vel: 0.9 },
    dusk:    { gap: [6, 11], lp: 2800, vel: 0.5 },
    heli:    { gap: [3, 6], lp: 3800, vel: 0.6 },
    end:     { gap: [2.2, 3.4], lp: 2600, vel: 0.4 }
  };
  function reseedHerd(t) {
    var h = HERD[mode]; S.herdNext = [];
    for (var i = 0; i < 8; i++) S.herdNext.push(h ? t + rnd(3 + i * 4, h.gap[1]) : Infinity);
  }
  function treichel(t, which, vel) {
    var sp = TREICHEL[which % 2];
    strike(sp, t, { vel: vel, lp: 1300, dest: N.music, pj: jit(1, 0.01) });
    var g = G(0, N.music), f = F('lowpass', 380, 0.7, g);  // hammered sheet: a body thump
    perc(g.gain, t, vel * 0.25, 0.004, 0.18); Nz('brown', t, t + 0.3, f);
  }

  /* ------------------------------------------------------------------ */
  /* The trio                                                             */
  /* ------------------------------------------------------------------ */
  // Schwyzerörgeli: three reeds (one at pitch, two an octave up, +4 / -3 cents), bellows envelope
  function orgel(notes, t, dur, vel, att, rel, dest) {
    var out = G(0, dest || N.music), l1 = F('lowpass', 2000, 0.6), l2 = F('lowpass', 2800, 0.5, out);
    l1.connect(l2);
    ahr(out.gain, t, vel, att, dur, rel);
    var end = t + att + dur + rel + 0.05, n = 1 / Math.sqrt(notes.length);
    notes.forEach(function (m) {
      var f = mtof(m), ng = G(n * 0.5, l1);
      O('sawtooth', f, t, end, ng);
      var g2 = G(n * 0.22, l1);
      O('sawtooth', 2 * f * Math.pow(2, 4 / 1200), t, end, g2);
      O('sawtooth', 2 * f * Math.pow(2, -3 / 1200), t, end, g2);
    });
  }
  function clar(m, t, dur, vel, dest) {
    var f = mtof(m), end = t + dur + 0.15;
    var g = G(0, dest || N.music), lp = F('lowpass', 2400, 0.5, g);
    var o = O(N.clarWave, f, t, end, lp);
    o.frequency.setValueAtTime(f * Math.pow(2, -12 / 1200), t);   // a small scoop into the note
    o.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    if (dur > 0.5) {
      var v = O('sine', jit(5.2, 0.05), t, end), vg = G(0); v.connect(vg); vg.connect(o.frequency);
      vg.gain.setValueAtTime(0, t + 0.2); vg.gain.linearRampToValueAtTime(f * 0.0045, t + Math.min(0.7, dur * 0.7));
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vel, t + 0.045);
    g.gain.linearRampToValueAtTime(vel * 0.82, t + Math.max(0.06, dur * 0.75));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.1);
    var b = nz(t, 0.08, { f: Math.min(f * 2, 4000), q: 1.2 }, g);   // breath at the attack
    perc(b.g.gain, t, 0.05, 0.01, 0.06);
  }
  function bassPluck(m, t, dur, vel) {
    var f = mtof(m), g = G(0, N.music), lp = F('lowpass', 650, 0.6, g);
    perc(g.gain, t, vel, 0.006, dur);
    O('triangle', f, t, t + dur + 0.1, lp);
    var s = G(0.7, lp); O('sine', f, t, t + dur + 0.1, s);
  }

  var CH = { A: [57, 61, 64], D: [57, 62, 66], E7: [56, 59, 62, 64] };
  var BASS = { A: [45, 40], D: [38, 45], E7: [40, 47] };
  // "Gion's Ländler", 3/4, A major, 16 bars AABB. [midi, beats]. Opens with the Postauto horn.
  var TUNE = {
    A1: { ch: ['A', 'A', 'E7', 'A'], bars: [
      [[73, 1], [76, 1], [81, 1]],
      [[81, 0.5], [80, 0.5], [78, 0.5], [76, 0.5], [73, 1]],
      [[74, 0.5], [76, 0.5], [78, 0.5], [76, 0.5], [74, 0.5], [71, 0.5]],
      [[73, 1], [69, 2]]] },
    A2: { ch: ['A', 'A', 'E7', 'A'], bars: [
      [[73, 1], [76, 1], [81, 1]],
      [[83, 0.5], [81, 0.5], [80, 0.5], [78, 0.5], [76, 1]],
      [[74, 0.5], [78, 0.5], [83, 1], [80, 1]],
      [[81, 2], [76, 0.5], [78, 0.5]]] },
    B1: { ch: ['D', 'D', 'A', 'E7'], bars: [
      [[81, 1.5], [78, 0.5], [74, 1]],
      [[76, 0.5], [78, 0.5], [74, 2]],
      [[73, 0.5], [74, 0.5], [76, 0.5], [78, 0.5], [80, 1]],
      [[83, 1], [80, 1], [76, 1]]] },
    B2: { ch: ['D', 'A', 'E7', 'A'], bars: [
      [[78, 1], [81, 1], [78, 0.5], [74, 0.5]],
      [[76, 1], [73, 1], [69, 1]],
      [[74, 0.5], [73, 0.5], [71, 1], [80, 1]],
      [[81, 3]]] }
  };
  var AMAJ = { 9: 1, 11: 1, 1: 1, 2: 1, 4: 1, 6: 1, 8: 1 };
  function thirdBelow(m) { return AMAJ[(m - 3) % 12] ? m - 3 : m - 4; }

  var LV = { clar: 0.15, org: 0.065, orgMel: 0.045, bass: 0.26, treichel: 0.38 };
  var BED = ['A1', 'A2', 'B1', 'B2'];

  function ev(t, fn, tag) { Q.push({ t: t, fn: fn, tag: tag || 'music' }); }
  function sortQ() { Q.sort(function (a, b) { return a.t - b.t; }); }

  // o: {intro: bars, rit: bool, harm: bool (örgeli thirds in B), treichel: bool, soft: 0..1}
  function playTune(t0, secs, o) {
    o = o || {};
    var bars = [], k, i;
    for (k = 0; k < (o.intro || 0); k++) bars.push({ ch: 'A', mel: null, sec: '' });
    secs.forEach(function (s) { TUNE[s].bars.forEach(function (mel, j) {
      if (o.from != null && (j < o.from || j >= o.from + o.count)) return;
      bars.push({ ch: TUNE[s].ch[j], mel: mel, sec: s }); }); });
    var nb = bars.length * 3, bt = [t0];
    for (k = 0; k < nb + 3; k++) {
      var len = BEAT;
      if (o.rit && k >= nb - 6) len *= 1 + 0.07 * (k - (nb - 6) + 1);
      bt.push(bt[k] + len);
    }
    function at(p) { var j = Math.floor(p), fr = p - j; return bt[j] + (bt[j + 1] - bt[j]) * fr; }
    var soft = o.soft == null ? 1 : o.soft, last = bars.length - 1;
    bars.forEach(function (b, bi) {
      var p0 = bi * 3, isLast = bi === last;
      var root = BASS[b.ch][bi % 2], vb = LV.bass * soft;
      if (isLast) {
        ev(at(p0) + hum(), function (t) { bassPluck(45, t, 2.4, vb); });
        ev(at(p0) + 0.02, function (t) { orgel(CH.A, t, at(p0 + 3) - at(p0), LV.org * soft * 1.1, 0.12, 1.2); });
      } else {
        ev(at(p0) + hum(), function (t) { bassPluck(root, t, 0.75, vb * jit(1, 0.05)); });
        [1, 2].forEach(function (beat) {   // the lazy afterbeat
          ev(at(p0 + beat) + 0.012 + hum(), function (t) { orgel(CH[b.ch], t, BEAT * 0.36, LV.org * soft * jit(1, 0.05) * (beat === 2 ? 0.85 : 1), 0.012, 0.09); });
        });
      }
      if (o.treichel) ev(at(p0) + hum(), function (t) { treichel(t, bi, LV.treichel * soft); });
      if (b.mel) {
        var p = p0;
        b.mel.forEach(function (n) {
          var st = at(p), en = at(p + n[1]), m = n[0], d = en - st - 0.02;
          if (isLast && bi === last) d += 0.6;     // let the last note sit
          ev(st + hum(), function (t) { clar(m, t, d, LV.clar * soft * jit(1, 0.05)); });
          if (o.harm && b.sec.charAt(0) === 'B') {
            ev(st + hum(), function (t) { orgel([thirdBelow(m)], t, Math.max(0.05, d - 0.05), LV.orgMel * soft, 0.025, 0.12); });
          }
          p += n[1];
        });
      }
    });
    sortQ();
    return at(nb) + 1.5;
  }

  // the organ tune, "Alpabzug leise" (v6's day bed; v7: only as a reward, see stingNow): a slow 3/4 at 70 bpm in D. Sustained Örgeli chords, a plucked root,
  // one reed singing the tune, and a long silence after. Two four-bar phrases, alternating.
  var BCH = { D: [62, 66, 69], G: [59, 62, 67], A: [57, 61, 64], Bm: [59, 62, 66], Em: [59, 64, 67] };
  var BBASS = { D: [38, 45], G: [43, 50], A: [45, 52], Bm: [47, 54], Em: [40, 47] };
  var BEDS = [
    { ch: ['D', 'G', 'A', 'D'], mel: [[[74, 2], [78, 1]], [[79, 2], [78, 1]], [[76, 2], [73, 1]], [[74, 3]]] },
    { ch: ['Bm', 'G', 'A', 'D'], mel: [[[78, 2], [74, 1]], [[71, 1], [74, 1], [79, 1]], [[81, 2], [76, 1]], [[78, 1], [74, 2]]] }
  ];
  function bedPhrase(t) {
    var P = BEDS[S.bedN++ % BEDS.length], bt = 60 / 70, lv = 1.7;
    P.ch.forEach(function (c, b) {
      var tb = t + b * 3 * bt, last = b === 3;
      ev(tb + hum(), function (tt) { orgel(BCH[c], tt, (last ? 2.6 : 2.0) * bt, 0.1 * lv, 0.3, last ? 1.6 : 0.7); });
      ev(tb + hum(), function (tt) { bassPluck(BBASS[c][0], tt, 1.4 * bt, 0.28 * lv); });
      if (!last) ev(tb + 2 * bt + hum(), function (tt) { bassPluck(BBASS[c][1], tt, 1.0 * bt, 0.16 * lv); });
      var p = 0;
      P.mel[b].forEach(function (n) {
        var st = tb + p * bt, d = n[1] * bt * 0.9, m = n[0];
        ev(st + 0.02 + hum(), function (tt) { orgel([m], tt, Math.max(0.1, d - 0.3), 0.085 * lv, 0.08, 0.4); });
        p += n[1];
      });
    });
    sortQ();
    return t + 12 * bt + 1.5;
  }

  /* ------------------------------------------------------------------ */
  /* The calm bed (v7): hammered dulcimer + warm pad, the organ tune's    */
  /* fragments at 50 bpm, an octave lower, lots of air                    */
  /* ------------------------------------------------------------------ */
  var CALM = { bpm: 50, dulc: 0.12, pad: 0.04, far: 0.26 };
  var PADV = { D: [50, 57, 66], G: [43, 59, 62], A: [45, 61, 64], Bm: [47, 54, 62], Em: [40, 55, 59] };
  // one dulcimer stroke: two courses a few cents apart, near-harmonic partials, a felt hammer
  function dulc(m, t, vel, dest) {
    var f = mtof(m), out = G(1, dest || N.bed);
    var D = Math.max(1.2, Math.min(4.5, 3.4 * Math.sqrt(440 / f))), A = [1, 0.42, 0.2, 0.09];
    [-3.5, 3.5].forEach(function (c, ci) {
      var fc = f * Math.pow(2, c / 1200);
      A.forEach(function (a, k) {
        var fk = fc * (k + 1) * (1 + 0.0006 * (k + 1) * (k + 1)); if (!nyq(fk)) return;
        var dk = D / (1 + 0.9 * k) * (ci ? 0.92 : 1), pg = G(0, out);
        perc(pg.gain, t, vel * a * 0.5, 0.003, dk);
        O('sine', fk, t, t + 0.003 + dk + 0.05, pg);
      });
    });
    var h = nz(t, 0.03, { f: Math.min(f * 4, 3600), q: 1.2 }, out); perc(h.g.gain, t, vel * 0.22, 0.0015, 0.018);
  }
  // the pad: detuned triangles under a low lowpass, slow in and slower out
  function pad(notes, t, dur, vel, att, rel, dest) {
    var out = G(0, dest || N.bed), lp = F('lowpass', 620, 0.5, out), n = 1 / Math.sqrt(notes.length);
    var end = t + att + dur + rel + 0.05;
    ahr(out.gain, t, vel, att, dur, rel);
    notes.forEach(function (m, k) {
      var f = mtof(m);
      O('triangle', f * Math.pow(2, 5 / 1200), t, end, G(0.5 * n, lp));
      O('triangle', f * Math.pow(2, -5 / 1200), t, end, G(0.5 * n, lp));
      if (k === 0) O('sine', f / 2, t, end, G(0.45, lp));
    });
  }
  function calmPhrase(t) {
    var P = BEDS[S.calmN++ % BEDS.length], bt = 60 / CALM.bpm;
    P.ch.forEach(function (c, b) {
      var tb = t + b * 3 * bt, last = b === 3;
      ev(tb, function (tt) { pad(PADV[c], tt, 3 * bt - 0.6, CALM.pad * jit(1, 0.08), 1.6, last ? 4.5 : 2.6); }, 'bed');
      var r = Math.random(), what = b === 0 || last ? 'mel' : (r < 0.55 ? 'mel' : r < 0.8 ? 'arp' : 'rest');
      if (what === 'mel') {
        var p = 0;
        P.mel[b].forEach(function (n, k) {
          var st = tb + p * bt + rnd(0, 0.03), m = n[0] - 12, v = CALM.dulc * jit(1, 0.12) * (k ? 0.85 : 1);
          ev(st, function (tt) { dulc(m, tt, v); }, 'bed');
          if (n[1] >= 2) ev(st + bt * 0.5 + rnd(-0.03, 0.03), function (tt) { dulc(m, tt, v * 0.35); }, 'bed');   // a soft re-stroke
          p += n[1];
        });
        if (last) ev(tb + rnd(0, 0.04), function (tt) { dulc(PADV.D[0], tt, CALM.dulc * 0.6); }, 'bed');
      } else if (what === 'arp') {
        var ch = PADV[c];
        [ch[0] + 12, ch[1] + 12 > 69 ? ch[1] : ch[1] + 12, ch[2] + 12 > 74 ? ch[2] : ch[2] + 12].forEach(function (m, k) {
          ev(tb + k * bt + rnd(0, 0.04), function (tt) { dulc(m, tt, CALM.dulc * jit(0.6, 0.15)); }, 'bed');
        });
      }
    });
    sortQ();
    return t + 12 * bt + 3;
  }
  // a cow somewhere up the slope: one to three soft klongs as she walks, the mountain answering
  function farBells(t) {
    var i = Math.floor(Math.random() * Math.max(1, S.herd)), sp = cowSpec(i), pj = jit(0.985, 0.01);
    var n = 1 + Math.floor(Math.random() * 3), tt = t;
    for (var k = 0; k < n; k++) {
      strike(sp, tt, { vel: CALM.far * rnd(0.6, 1) * (k ? 0.8 : 1), lp: 1200, pj: pj, dest: N.far, send: 0.3 });
      tt += rnd(0.45, 0.95);
    }
  }
  // the organ tune as a reward: both phrases, the bed ducks and comes back after
  function stingNow(t) {
    S.bedN = 0;
    var e = bedPhrase(t); e = bedPhrase(e - 1.5);
    Q = Q.filter(function (x) { return x.tag !== 'bed' || x.t < t; });
    N.bed.gain.setTargetAtTime(0.08, t - 0.2, 0.5);
    N.bed.gain.setTargetAtTime(1, e - 0.5, 1.5);
    S.bedNext = Math.max(S.bedNext, e + rnd(6, 10));
    S.stingEnd = e; S.stingAt = t; S.stingN++;
    return e;
  }

  /* ------------------------------------------------------------------ */
  /* SFX                                                                  */
  /* ------------------------------------------------------------------ */
  var WEIGHT = { eier: 0.15, mutschli: 0.35, salsiz: 0.3, birnbrot: 0.6, kaese: 0.85, honig: 0.55, konfi: 0.5 };

  function step(t, v, light) {   // one boot on gravel
    var n = nz(t, 0.08, { f: jit(light ? 2100 : 1700, 0.08), q: 0.7 });
    grains(n.g.gain, t, light ? 0.05 : 0.07, light ? 6 : 10, v, 0.006);
    tone(t, { f: jit(light ? 120 : 95), fEnd: 60, dur: 0.05, g: v * (light ? 0.35 : 0.6), att: 0.004 });
  }
  function knock(t, v, f, q, dec) {
    var n = nz(t, dec + 0.02, { f: jit(f), q: q });
    perc(n.g.gain, t, v, 0.0015, dec);
    tone(t, { f: jit(f * 0.5), dur: dec * 0.9, g: v * 0.35 });
  }
  function click(t, v, f) { var n = nz(t, 0.02, { f: jit(f), q: 2.5 }); perc(n.g.gain, t, v, 0.0008, 0.012); }
  function chalk(t, v) {
    for (var s = 0; s < 4; s++) {
      var t0 = t + s * 0.17 + rnd(0, 0.03), d = rnd(0.08, 0.14);
      var n = nz(t0, d, { f: jit(2600, 0.1), q: 1.1 });
      grains(n.g.gain, t0, d, 14, v, 0.004);
    }
  }

  var SFX = {
    pick: function (t, v) {    // paper lift
      var n = nz(t, 0.14, { f: jit(1600), fEnd: jit(2900), q: 1.1 }); perc(n.g.gain, t, v * 0.6, 0.03, 0.1);
      var a = nz(t, 0.14, { f: jit(450), q: 0.7 }); perc(a.g.gain, t, v * 0.4, 0.04, 0.1);
    },
    drop: function (t, v, good) {   // matte thunk pitched by weight
      var w = WEIGHT[good] != null ? WEIGHT[good] : (typeof good === 'number' ? good : 0.45);
      var f = jit(210 - 100 * w);
      tone(t, { f: f, fEnd: f * 0.55, dur: 0.09 + 0.05 * w, g: v * (0.7 + 0.4 * w), att: 0.002 });
      var n = nz(t, 0.06, { type: 'lowpass', f: jit(700 - 200 * w), q: 0.7 }); perc(n.g.gain, t, v * 0.55, 0.002, 0.045);
    },
    clink: function (t, v) {   // a glass jar beside a glass jar
      [[0, 1], [rnd(0.025, 0.04), 0.6]].forEach(function (h) {
        var f = jit(h[1] === 1 ? 2300 : 2650), th = t + h[0];
        tone(th, { f: f, dur: 0.25, g: v * 0.5 * h[1] });
        tone(th, { f: f * 2.31, dur: 0.12, g: v * 0.22 * h[1] });
        tone(th, { f: f * 3.9, dur: 0.06, g: v * 0.1 * h[1] });
        click(th, v * 0.3 * h[1], 5000);
      });
    },
    tag: function (t, v) {   // red pencil: 7.-
      var tt = t;
      for (var s = 0; s < 4; s++) {
        var d = rnd(0.025, 0.07), n = nz(tt, d, { f: jit(2200, 0.12), q: 1.4 });
        grains(n.g.gain, tt, d, 7, v, 0.005);
        tt += d + rnd(0.02, 0.05);
      }
    },
    latch: function (t, v) {
      click(t, v * 0.6, 3200); knock(t + 0.004, v * 0.8, 480, 4, 0.07);
      click(t + jit(0.07), v * 0.45, 2400);
    },
    doorShut: function (t, v) {
      tone(t, { f: jit(95), fEnd: 55, dur: 0.2, g: v * 0.9, att: 0.004 });
      var b = nz(t, 0.25, { f: jit(220), q: 2.5 }); perc(b.g.gain, t, v * 0.8, 0.003, 0.2);
      var r = nz(t + 0.01, 0.1, { f: 900, q: 1 }); grains(r.g.gain, t + 0.01, 0.08, 6, v * 0.25, 0.006);
      click(t + jit(0.06), v * 0.4, 2600);
    },
    doorOpen: function (t, v) {   // the creak: stick-slip pulses through two wood resonances
      var d = jit(0.95, 0.08), o = ctx.createOscillator(); o.type = 'sawtooth';
      var curve = new Float32Array(32);
      for (var i = 0; i < 32; i++) { var k = i / 31; curve[i] = (14 + 34 * Math.sin(k * Math.PI * 0.85)) * rnd(0.85, 1.15); }
      o.frequency.setValueCurveAtTime(curve, t, d);
      var g = G(0, N.sfxIn), b1 = F('bandpass', jit(650), 9, g), b2 = F('bandpass', jit(1300), 7, g);
      o.connect(b1); o.connect(b2);
      ahr(g.gain, t, v * 1.6, 0.08, d - 0.3, 0.22);
      o.start(t); o.stop(t + d + 0.05);
    },
    horn: function (t, v) { horn(t, v); },
    gravel: function (t, v) { for (var s = 0; s < 3; s++) step(t + s * jit(0.2, 0.1), v * jit(1, 0.1)); },
    stick: function (t, v) {   // Nonna: stick, step, stick, step
      for (var s = 0; s < 2; s++) {
        var ts = t + s * jit(0.34, 0.08);
        knock(ts, v * 0.8, 1300, 6, 0.035);
        step(ts + jit(0.13), v * 0.45, true);
      }
    },
    bikebell: function (t, v) {   // ring-ring, a little way off
      [0, jit(0.2, 0.1)].forEach(function (dt, k) {
        var f = jit(2100, 0.02), th = t + dt;
        for (var h = 0; h < 3; h++) {
          var tt = th + h * 0.022, a = v * (1 - h * 0.25) * (k ? 0.85 : 1);
          tone(tt, { f: f, dur: 0.45, g: a * 0.45 });
          tone(tt, { f: f * 1.59, dur: 0.25, g: a * 0.2 });
          tone(tt, { f: f * 2.24, dur: 0.12, g: a * 0.1 });
        }
      });
    },
    tyre: function (t, v) {   // thin tyres passing on gravel
      var d = jit(0.75, 0.1);
      var n = nz(t, d, { f: jit(950), fEnd: jit(550), q: 0.8 }); ahr(n.g.gain, t, v * 0.6, 0.28, 0.05, d - 0.33);
      var c = nz(t, d, { f: jit(2000), q: 1.2 }); grains(c.g.gain, t + 0.1, d - 0.25, 18, v * 0.35, 0.004);
    },
    cardoor: function (t, v) {   // far: a ZH car door, then the other
      [0, jit(0.55, 0.1)].forEach(function (dt, k) {
        var th = t + dt, a = v * (k ? 0.6 : 1), lp = G(1, N.sfxIn), f = F('lowpass', 700, 0.5);
        f.connect(lp);
        tone(th, { f: jit(80), fEnd: 48, dur: 0.16, g: a * 0.9, att: 0.004 }, f);
        var n = nz(th, 0.14, { type: 'lowpass', f: 420, q: 0.7 }, f); perc(n.g.gain, th, a * 0.7, 0.003, 0.12);
        var e = G(0.25, N.echo); lp.connect(e);
      });
    },
    scuff: function (t, v) {   // school kids: quick light scuffs
      [0, jit(0.13), jit(0.3)].forEach(function (dt, k) {
        var th = t + dt, d = rnd(0.06, 0.09);
        var n = nz(th, d, { f: jit(700), fEnd: jit(1500), q: 0.9 }); perc(n.g.gain, th, v * (k === 1 ? 0.7 : 1), 0.02, d);
      });
    },
    clinkMuffled: function (t, v, coins) {   // coins dropping into a shut spruce box
      var n = Math.max(1, Math.min(8, coins | 0 || 2)), out = G(1, N.sfxIn), lp = F('lowpass', 1800, 0.6, out), tt = t;
      for (var c = 0; c < n; c++) {
        var b = nz(tt, 0.04, { f: jit(3000), q: 6 }, lp); perc(b.g.gain, tt, v * 0.5, 0.001, 0.03);
        tone(tt, { f: jit(2400, 0.06), dur: 0.06, g: v * 0.18 }, lp);
        var w = nz(tt, 0.07, { f: jit(300), q: 3 }, lp); perc(w.g.gain, tt, v * 0.6, 0.002, 0.06);
        tt += rnd(0.07, 0.11);
      }
    },
    tip: function (t, v) {   // the box lifts, coins slide out
      knock(t, v * 0.7, 260, 3, 0.09);
      var s = nz(t + 0.06, 0.45, { f: jit(2200), q: 0.6 }); ahr(s.g.gain, t + 0.06, v * 0.18, 0.1, 0.1, 0.25);
      var c = nz(t + 0.06, 0.45, { f: jit(3400), q: 3 }); grains(c.g.gain, t + 0.08, 0.42, 14, v * 0.6, 0.008);
    },
    note: function (t, v) {   // paper flutter, slowing
      var d = jit(0.5, 0.1), n = nz(t, d, { f: jit(1800), q: 0.8 }), ts = [], tt = t, gap = 0.028;
      while (tt < t + d) { ts.push(tt); tt += gap * rnd(0.85, 1.15); gap *= 1.12; }
      n.g.gain.setValueAtTime(0, t);
      ts.forEach(function (ti, k) {
        var a = v * 0.7 * (1 - k / (ts.length + 1));
        n.g.gain.setTargetAtTime(a, ti, 0.002); n.g.gain.setTargetAtTime(0, ti + 0.008, 0.008);
      });
      n.g.gain.setTargetAtTime(0, t + d, 0.01);
    },
    pin: function (t, v) {   // thumbtack into the hut wall
      tone(t, { f: jit(3800), dur: 0.012, g: v * 0.5, att: 0.0008 });
      tone(t + 0.012, { f: jit(650), fEnd: 500, dur: 0.035, g: v * 0.6, att: 0.002 });
      var n = nz(t + 0.012, 0.04, { f: jit(700), q: 2 }); perc(n.g.gain, t + 0.012, v * 0.2, 0.002, 0.03);
    },
    nail: function (t, v) {   // two hammer taps
      [0, jit(0.26, 0.08)].forEach(function (dt, k) {
        var th = t + dt, a = v * (k ? 1 : 0.8);
        click(th, a * 0.5, 3000);
        tone(th, { f: jit(2350, 0.03), dur: 0.09, g: a * 0.25 });
        tone(th, { f: jit(3900, 0.03), dur: 0.05, g: a * 0.12 });
        tone(th, { f: jit(170), fEnd: 110, dur: 0.06, g: a * 0.6, att: 0.002 });
      });
    },
    build: function (t, v) {   // wood knock-knock
      knock(t, v, 420, 7, 0.09);
      knock(t + jit(0.17, 0.08), v * 0.85, 360, 7, 0.09);
    },
    spoil: function (t, v) {   // soft hop, hop, off to the kitchen
      [0, jit(0.17, 0.1)].forEach(function (dt, k) {
        var f = jit(260) * (k ? 0.85 : 1);
        tone(t + dt, { f: f, fEnd: f * 0.7, dur: 0.1, g: v * (k ? 0.55 : 0.9), att: 0.015 });
        var n = nz(t + dt, 0.05, { type: 'lowpass', f: 500, q: 0.6 }); perc(n.g.gain, t + dt, v * 0.3 * (k ? 0.6 : 1), 0.003, 0.04);
      });
    },
    overflow: function (t, v) {   // three soft taps, going down: no room in the basket
      [330, 290, 250].forEach(function (f, k) {
        tone(t + k * jit(0.1, 0.08), { type: 'triangle', f: jit(f), dur: 0.07, g: v * (1 - k * 0.2), att: 0.004 });
      });
    },
    tidy: function (t, v) {   // wood scrape: Nonna slides the goods to the door
      var d = jit(0.45, 0.1), o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(jit(38), t); o.frequency.linearRampToValueAtTime(jit(52), t + d);
      var g = G(0, N.sfxIn), b = F('bandpass', jit(700), 3, g); o.connect(b);
      ahr(g.gain, t, v * 0.8, 0.06, d - 0.18, 0.12); o.start(t); o.stop(t + d + 0.05);
      var n = nz(t, d, { f: jit(600), fEnd: jit(900), q: 1.2 }); ahr(n.g.gain, t, v * 0.35, 0.06, d - 0.18, 0.12);
    },
    skip: function (t, v) {   // steps, a pause, steps going on
      step(t, v); step(t + jit(0.2, 0.08), v * 0.9);
      var t2 = t + jit(0.85, 0.06);
      step(t2, v * 0.75); step(t2 + jit(0.21, 0.08), v * 0.6); step(t2 + 0.43, v * 0.45);
    },
    refuse: function (t, v) {   // dry wood tock
      knock(t, v, 800, 5, 0.05);
      tone(t, { f: jit(300), fEnd: 250, dur: 0.05, g: v * 0.4 });
    },
    slip: function (t, v) {   // paper tear
      var d = jit(0.24, 0.1), n = nz(t, d, { f: jit(2600), q: 0.9 }), ts = [], tt = t;
      while (tt < t + d) { ts.push(tt); tt += rnd(0.004, 0.016) * (1 - 0.5 * (tt - t) / d); }
      grains(n.g.gain, t, d, 0, v, 0.004, ts);
      var h = nz(t, d, { f: 1500, q: 0.6 }); ahr(h.g.gain, t, v * 0.15, 0.02, d - 0.08, 0.05);
    },

    dawnBell: function (t, v) {   // Lantsch church, 3 to 5 slow strikes, the Lenzerhorn answering
      var n = 3 + Math.floor(Math.random() * 3), gap = rnd(2.3, 2.7);
      for (var k = 0; k < n; k++) {
        strike(CHURCH, t + k * gap * jit(1, 0.03), { vel: v * (k === 0 ? 1 : 0.92), lp: 2800, pj: jit(1, 0.002), dest: N.sfx, send: 0.7 });
      }
    },
    signFlip: function (t, v) {   // a board turns on its nail: tick, clack, two small settling knocks
      click(t, v * 0.4, 3000);
      var d = jit(0.07, 0.15), sc = nz(t, d, { f: jit(1100), fEnd: jit(1800), q: 2 }); perc(sc.g.gain, t, v * 0.35, 0.01, d);
      knock(t + d, v * 1.0, 620, 5, 0.06);
      knock(t + d + jit(0.09, 0.1), v * 0.55, 480, 5, 0.05);
      knock(t + d + jit(0.17, 0.1), v * 0.28, 420, 5, 0.04);
    },
    wagon: function (t, v) {   // small wooden wheels on gravel, 0.6 s: rumble, grit, one axle squeak
      var d = jit(0.6, 0.05);
      var r = nz(t, d, { type: 'lowpass', f: jit(260), q: 0.7, kind: 'brown' }); ahr(r.g.gain, t, v * 0.9, 0.08, d - 0.25, 0.17);
      var c = nz(t, d, { f: jit(1900), q: 0.9 }); grains(c.g.gain, t + 0.05, d - 0.15, 30, v * 0.5, 0.005);
      var w = nz(t, d, { f: jit(620), q: 2.5 }); ahr(w.g.gain, t, v * 0.3, 0.1, d - 0.3, 0.2);
      tone(t + d * 0.4, { f: jit(1400), fEnd: 1250, dur: 0.12, g: v * 0.06, att: 0.03 });
      knock(t + 0.02, v * 0.3, 300, 3, 0.05);
    },
    cowTap: function () { /* handled in API.sfx: moo + bell */ },
    chalk: function (t, v) {   // one chalk tick, sometimes two
      var n2 = Math.random() < 0.4 ? 2 : 1;
      for (var s = 0; s < n2; s++) {
        var t0 = t + s * rnd(0.07, 0.1), d = rnd(0.05, 0.08), n = nz(t0, d, { f: jit(2800, 0.1), q: 1.2 });
        grains(n.g.gain, t0, d, 9, v, 0.003);
        tone(t0, { f: jit(900), dur: 0.03, g: v * 0.25, att: 0.002 });
      }
    },
    can: function (t, v) {   // tin can set down on wood: knock, then a short tin ring
      knock(t, v * 0.9, 330, 3, 0.07);
      var f = jit(1180, 0.04);
      tone(t + 0.004, { f: f, dur: 0.22, g: v * 0.3 });
      tone(t + 0.004, { f: f * 1.62, dur: 0.12, g: v * 0.15 });
      tone(t + 0.004, { f: f * 2.7, dur: 0.06, g: v * 0.07 });
      click(t, v * 0.35, 3600);
    },
    pour: function (t, v) {   // milk into copper: a glugging stream that rises in pitch as the kettle fills
      var d = jit(0.9, 0.1), n = nz(t, d, { f: jit(900), fEnd: jit(1700), q: 1.4 });
      ahr(n.g.gain, t, v * 0.55, 0.08, d - 0.3, 0.25);
      var g = G(0, N.sfxIn), o = ctx.createOscillator(), lf = ctx.createOscillator(), lg = G(40);
      o.type = 'sine'; o.frequency.setValueAtTime(jit(300), t); o.frequency.exponentialRampToValueAtTime(jit(520), t + d);
      lf.frequency.value = jit(11, 0.15); lf.connect(lg); lg.connect(o.frequency); o.connect(g);
      ahr(g.gain, t, v * 0.22, 0.1, d - 0.35, 0.25);
      o.start(t); o.stop(t + d + 0.05); lf.start(t); lf.stop(t + d + 0.05);
      tone(t + d * 0.55, { f: jit(1500), fEnd: 1100, dur: 0.05, g: v * 0.12, att: 0.002 });   // copper ting
    },
    press: function (t, v) {   // wooden screw press: a slow creak, then a settling knock
      var d = jit(1.0, 0.1), o = ctx.createOscillator(); o.type = 'sawtooth';
      var curve = new Float32Array(24);
      for (var i = 0; i < 24; i++) { var k = i / 23; curve[i] = (9 + 16 * Math.sin(k * Math.PI * 0.8)) * rnd(0.85, 1.15); }
      o.frequency.setValueCurveAtTime(curve, t, d);
      var g = G(0, N.sfxIn), b1 = F('bandpass', jit(380), 8, g), b2 = F('bandpass', jit(820), 7, g);
      o.connect(b1); o.connect(b2);
      ahr(g.gain, t, v * 1.6, 0.15, d - 0.4, 0.3);
      o.start(t); o.stop(t + d + 0.05);
      knock(t + d * 0.9, v * 0.6, 240, 3, 0.1);
    },
    wheel: function (t, v) {   // heavy wheel set on a board: deep thud, board answers, small roll
      tone(t, { f: jit(88), fEnd: 52, dur: 0.22, g: v * 1.0, att: 0.004 });
      var b = nz(t, 0.18, { type: 'lowpass', f: jit(420), q: 0.8 }); perc(b.g.gain, t, v * 0.8, 0.003, 0.14);
      knock(t + 0.015, v * 0.5, 520, 4, 0.08);
      var r = nz(t + 0.1, 0.25, { f: jit(260), q: 1.5 }); ahr(r.g.gain, t + 0.1, v * 0.2, 0.05, 0.08, 0.12);
      tone(t + jit(0.3, 0.1), { f: jit(70), fEnd: 55, dur: 0.1, g: v * 0.35, att: 0.004 });
    },
    attiHum: function (t, v) {   // Ätti whistles through his teeth: 4 or 5 legato notes in A, ~1 s, soft
      var P = [[[69, 0.15], [73, 0.15], [76, 0.2], [73, 0.42]],
               [[76, 0.17], [74, 0.13], [73, 0.17], [69, 0.48]],
               [[73, 0.13], [76, 0.13], [78, 0.18], [76, 0.12], [73, 0.4]]][Math.floor(Math.random() * 3)];
      var tr = jit(1, 0.01), dur = 0, i;
      for (i = 0; i < P.length; i++) dur += P[i][1];
      var end = t + dur + 0.25;
      var out = G(0, N.sfxIn), lp = F('lowpass', 2600, 0.5, out);
      var o = O('sine', mtof(P[0][0]) * tr * Math.pow(2, -40 / 1200), t, end, lp);
      var o2 = O('sine', mtof(P[0][0]) * tr * 2, t, end, G(0.06, lp));   // a faint octave: lip edge
      var vib = O('sine', jit(5, 0.1), t, end), vg = G(0); vib.connect(vg); vg.connect(o.frequency);
      vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(mtof(P[0][0]) * 0.008, t + dur);
      // breath: pink noise in a narrow band riding the pitch
      var bg = G(0, out), bf = F('bandpass', mtof(P[0][0]) * tr, 9, bg); Nz('pink', t, end, bf);
      var th = t;
      out.gain.setValueAtTime(0.0001, t);
      for (i = 0; i < P.length; i++) {
        var f = mtof(P[i][0]) * tr, d = P[i][1], last = i === P.length - 1;
        o.frequency.setTargetAtTime(f, th, i === 0 ? 0.025 : 0.018);
        o2.frequency.setTargetAtTime(f * 2, th, i === 0 ? 0.025 : 0.018);
        bf.frequency.setTargetAtTime(f, th, 0.02);
        var pk = v * (i === 0 ? 0.85 : 1) * jit(1, 0.06);
        out.gain.setTargetAtTime(pk, th, 0.02);                          // tongue lets the air through
        if (!last) out.gain.setTargetAtTime(pk * 0.55, th + d - 0.04, 0.015);   // a small dip between notes
        else out.gain.setTargetAtTime(0, th + d * 0.45, d * 0.25);
        th += d;
      }
      bg.gain.setValueAtTime(0, t); bg.gain.setTargetAtTime(v * 0.35, t, 0.03); bg.gain.setTargetAtTime(0, th - 0.15, 0.06);
      out.gain.setValueAtTime(0, end - 0.02);
    },
    starTick: function (t, v, k) {   // a pencil tick on the tally board, a little higher per star
      k = Math.max(0, Math.min(2, k | 0));
      var r = Math.pow(2, (2 * k) / 12);
      knock(t, v * 0.9, 1500 * r, 6, 0.03);
      click(t, v * 0.35, 3200 * r);
    },
    starBell: function (t, v) {   // the third star: one small hand bell, after the tick, the mountain answers
      var t0 = t + 0.12;
      strike(BOX, t0, { vel: v, lp: 4500, dest: N.sfx, pj: 2 * jit(1, 0.003), bright: true, send: 0.35 });
      strike(BOX, t0 + 0.09, { vel: v * 0.35, lp: 3500, dest: N.sfx, pj: 2 * Math.pow(2, 4 / 12) * jit(1, 0.003), send: 0.2 });
    },
    cowLeave: function (t, v) {   // one low, long moo, falling at the end
      moo(t, 4, { pitch: 0.82, len: 1.45, v: v });
    },

    /* v8 garden. All soft, warm, under the night crickets; never above a cow bell. */
    mrrp: function (t, v, k) {   // Frank: a small rolled chirp going up. k 0 = "mrrp", 1 = "mrr-rp?" (longer, two-step)
      k = k === 0 || k === 1 ? k : (Math.random() < 0.5 ? 0 : 1);
      var d = jit(k ? 0.36 : 0.24), f0 = jit(k ? 330 : 370), end = t + d + 0.1;
      var out = G(0, N.sfxIn), lp = F('lowpass', 480, 0.6, out), am = G(0.6, lp);
      var b1 = F('bandpass', jit(820), 2.2, am), g2 = G(0.45, am), b2 = F('bandpass', jit(1750), 4, g2);
      var o = O('sawtooth', f0 * 0.86, t, end); o.connect(b1); o.connect(b2);
      if (k) {
        o.frequency.setValueAtTime(f0 * 0.86, t); o.frequency.linearRampToValueAtTime(f0 * 0.95, t + d * 0.5);
        o.frequency.exponentialRampToValueAtTime(f0 * 1.42, t + d * 0.92);
      } else o.frequency.exponentialRampToValueAtTime(f0 * 1.33, t + d * 0.9);
      // the rolled r: a 25 Hz tremolo that lets go before the end
      var tr = O('sine', jit(25, 0.06), t, end), tg = G(0); tr.connect(tg); tg.connect(am.gain);
      tg.gain.setValueAtTime(0.38, t); tg.gain.setTargetAtTime(0, t + d * (k ? 0.55 : 0.6), 0.03);
      // the "m": the mouth opens
      lp.frequency.setValueAtTime(480, t); lp.frequency.exponentialRampToValueAtTime(2600, t + d * 0.35);
      ahr(out.gain, t, v, 0.035, d * 0.55, d * 0.4);
      if (k) { out.gain.setTargetAtTime(v * 0.45, t + d * 0.5, 0.012); out.gain.setTargetAtTime(v, t + d * 0.58, 0.015); }
      var b = nz(t, d, { f: jit(1400), q: 1.1 }); ahr(b.g.gain, t, v * 0.05, 0.04, d * 0.4, d * 0.4);
    },
    cluck: function (t, v) {   // a hen: "buk", sometimes "buk-buk"
      var two = Math.random() < 0.6, f0 = jit(290);
      cluck1(t, v, f0, jit(0.075));
      if (two) cluck1(t + jit(0.13, 0.08), v * 0.8, f0 * jit(0.94, 0.02), jit(0.07));
    },
    eggSong: function (t, v) {   // dawn, an egg: a run of clucks speeding up, then "ba-GAWK", off by the barn
      var out = G(1, N.sfxIn), lp = F('lowpass', 1900, 0.5, out), n = 4 + Math.floor(Math.random() * 3);
      var tt = t, gap = jit(0.24), f0 = jit(280);
      for (var k = 0; k < n; k++) {
        cluck1(tt, v * (0.6 + 0.4 * k / n) * jit(1, 0.08), f0 * (1 + 0.03 * k) * jit(1, 0.02), jit(0.07), lp);
        tt += gap; gap = Math.max(0.12, gap * 0.86);
      }
      cluck1(tt + 0.05, v * 0.75, f0 * 1.05, 0.06, lp);
      cluck1(tt + 0.17, v, f0 * 1.45, jit(0.3), lp, 0.75);   // the long one, falling
    },
    shake: function (t, v) {   // branches swaying: a swell of leaves, a twig knock
      var d = jit(0.75, 0.08);
      var a = nz(t, d, { f: jit(1300), fEnd: jit(1000), q: 0.6 }); grains(a.g.gain, t, d - 0.12, 46, v * 0.35, 0.012);
      var s = nz(t, d, { f: jit(900), q: 0.7 }); ahr(s.g.gain, t, v * 0.22, d * 0.35, 0.05, d * 0.55);
      var w = nz(t, d, { type: 'lowpass', f: jit(320), q: 0.7, kind: 'brown' }); ahr(w.g.gain, t, v * 0.5, d * 0.3, 0.05, d * 0.6);
      knock(t + jit(0.05, 0.3), v * 0.3, 520, 4, 0.05);
    },
    appleThud: function (t, v, surf) {   // one apple lands. surf 'grass' (default, lower and duller) | 'hard'
      var hard = surf === 'hard', pj = jit(1);
      if (hard) {
        tone(t, { f: 190 * pj, fEnd: 140 * pj, dur: 0.07, g: v * 0.8, att: 0.003 });
        knock(t, v * 0.45, 650 * pj, 4, 0.045);
      } else {
        tone(t, { f: 120 * pj, fEnd: 72 * pj, dur: 0.09, g: v * 0.9, att: 0.004 });
        var n = nz(t, 0.08, { type: 'lowpass', f: 330 * pj, q: 0.7 }); perc(n.g.gain, t, v * 0.6, 0.004, 0.07);
        var gr = nz(t, 0.06, { f: 1300 * pj, q: 0.8 }); perc(gr.g.gain, t, v * 0.06, 0.006, 0.04);   // the grass gives
      }
    },
    ovenTock: function (t, v) {   // a clay oven door: a stone tock with a little body
      var pj = jit(1);
      knock(t, v * 0.7, 640 * pj, 4, 0.06);
      tone(t, { f: 210 * pj, fEnd: 170 * pj, dur: 0.08, g: v * 0.5, att: 0.003 });
      tone(t + 0.002, { f: 1150 * pj, dur: 0.05, g: v * 0.06, att: 0.002 });
    },
    bakeOut: function (t, v) {   // the bake set on the board: a warm soft thump, then its paper settles
      var pj = jit(1);
      tone(t, { f: 100 * pj, fEnd: 64 * pj, dur: 0.18, g: v * 0.8, att: 0.012 });
      var n = nz(t, 0.16, { type: 'lowpass', f: 280 * pj, q: 0.7 }); perc(n.g.gain, t, v * 0.55, 0.01, 0.13);
      var p = nz(t + 0.1, 0.3, { f: jit(1700), q: 0.9 }); grains(p.g.gain, t + 0.1, 0.24, 14, v * 0.22, 0.006);
      var s = nz(t + 0.1, 0.3, { f: jit(1000), q: 0.7 }); ahr(s.g.gain, t + 0.1, v * 0.08, 0.05, 0.08, 0.12);
    },
    munch: function (t, v, cow) {   // a cow eats an apple: a crunch, two wet chews; with a cow index, then her bell
      [0, jit(0.3), jit(0.58)].forEach(function (dt, k) {
        var th = t + dt, a = v * (k ? 0.6 - k * 0.1 : 1), d = jit(0.09, 0.15);
        var c = nz(th, d, { f: jit(k ? 900 : 1300), q: 1 }); grains(c.g.gain, th, d, k ? 6 : 12, a * 0.5, 0.006);
        tone(th, { f: jit(140), fEnd: 95, dur: 0.07, g: a * 0.5, att: 0.006 });
        var w = nz(th, 0.1, { type: 'lowpass', f: jit(450), q: 0.7 }); perc(w.g.gain, th, a * 0.3, 0.01, 0.08);
      });
      if (typeof cow === 'number' && cow >= 0) cowStrike(cow | 0, t + jit(1.0, 0.05), 0.4, 2600, 1, N.sfx);
    }
  };
  // one hen "buk": a short sawtooth through two beak formants, pitch dropping
  function cluck1(t, v, f0, d, dest, drop) {
    var out = G(0, dest || N.sfxIn), lp = F('lowpass', 2600, 0.6, out);
    var b1 = F('bandpass', jit(950), 1.6, lp), g2 = G(0.4, lp), b2 = F('bandpass', jit(1750), 2.5, g2);
    var o = O('sawtooth', f0 * 1.15, t, t + d * 2 + 0.08); o.connect(b1); o.connect(b2);
    o.frequency.exponentialRampToValueAtTime(f0 * (drop || 0.85), t + d);
    // linear onset (an exponential one snaps in its last ms), then a smooth fall
    var att = d > 0.15 ? 0.03 : 0.014;
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(v, t + att);
    if (d > 0.15) out.gain.setValueAtTime(v, t + d * 0.4);
    out.gain.setTargetAtTime(0, d > 0.15 ? t + d * 0.4 : t + att, d / 3.5);
    var n = nz(t, 0.03, { f: jit(1200), q: 1.2 }, out); perc(n.g.gain, t, 0.12, 0.006, 0.025);   // beak (out carries v)
  }

  /* v8: the oven fire, a quiet loop while lit. Low warm breath, a soft roar, sparse crackles and the odd resin pop.
   * Everything runs through one gain that fades in/out (tau 0.35 s / 0.4 s), so start and stop never click. */
  var FIRE_LV = 0.25;
  function fireStart(t) {
    var H = { on: true, next: t + 0.15, srcs: [] };
    H.g = G(0, N.sfxIn);
    H.g.gain.setValueAtTime(0, t); H.g.gain.setTargetAtTime(FIRE_LV, t, 0.35);
    H.lp = F('lowpass', 3200, 0.5, H.g);                       // crackles land here: no hard edges
    var blp = F('lowpass', 220, 0.6), bg = G(0.15, H.g); blp.connect(bg);
    H.srcs.push(Nz('brown', t, null, blp));
    var bp = F('bandpass', 520, 0.7), rg = G(0.05, H.g); bp.connect(rg);
    H.srcs.push(Nz('pink', t, null, bp));
    var l = O('sine', jit(0.23, 0.1), t), lg = G(0.025); l.connect(lg); lg.connect(rg.gain); H.srcs.push(l);
    return H;
  }
  function fireStop(H, t) {
    H.on = false;
    H.g.gain.setTargetAtTime(0, t, 0.4);
    H.srcs.forEach(function (s) { try { s.stop(t + 4); } catch (e) { /* ignore */ } });
  }
  function crackle(H, t) {
    if (Math.random() < 0.07) {   // a knot of resin: a soft pop and a few sparks
      var p = nz(t, 0.07, { f: jit(700, 0.1), q: 2 }, H.lp); perc(p.g.gain, t, 0.5, 0.002, 0.045);
      var s = nz(t + 0.01, 0.14, { f: jit(2100, 0.1), q: 1.5 }, H.lp); grains(s.g.gain, t + 0.01, 0.11, 5, 0.12, 0.003);
    } else {
      var n = nz(t, 0.03, { f: rnd(1200, 2500), q: rnd(1.2, 2.5) }, H.lp); perc(n.g.gain, t, rnd(0.06, 0.22), 0.0015, rnd(0.008, 0.02));
    }
  }
  function fireTick(t) {
    var H = S.fire;
    if (!H || !H.on) return;
    if (H.next < t - 0.5) H.next = t + 0.05;   // the tab slept
    while (H.next < t + LOOK) {
      crackle(H, Math.max(H.next, t + 0.005));
      H.next += Math.random() < 0.3 ? rnd(0.02, 0.06) : rnd(0.08, 0.45);
    }
  }
  function loopSet(name, on) {
    if (name !== 'fire') return false;
    on = !!on; S.fireWant = on;
    if (on === !!(S.fire && S.fire.on)) return on;
    var t = now();
    if (on) S.fire = fireStart(t); else { fireStop(S.fire, t); S.fire = null; }
    return on;
  }
  // per-SFX level trims (measured: peaks land in -6..-12 dBFS)
  var LEVEL = { pick: 3.34, drop: 0.43, clink: 0.6, tag: 1.55, latch: 1.41, doorShut: 0.5, doorOpen: 0.5, horn: 1,
                gravel: 0.71, stick: 1.16, bikebell: 0.45, tyre: 1.94, cardoor: 0.42, scuff: 1.48, clinkMuffled: 2.17,
                tip: 1.8, note: 2.21, pin: 0.6, nail: 0.5, build: 1.25, spoil: 0.5, overflow: 0.5, tidy: 0.88,
                skip: 0.67, refuse: 0.68, slip: 1.3, cowTap: 1, chalk: 1.3, can: 2.4, dawnBell: 1.0, signFlip: 2.4, wagon: 1.4, pour: 1.0, press: 0.8, wheel: 1.6,
                attiHum: 0.13, starTick: 5.0, starBell: 0.8, cowLeave: 0.5,
                mrrp: 0.21, cluck: 0.2, eggSong: 0.12, shake: 0.3, appleThud: 0.15, ovenTock: 0.4, bakeOut: 0.22, munch: 0.45 };   // v8: pre-comp peaks <= -13 dBFS, loud50 <= -23 (soft bell: -10..-13 / -20..-21)

  function horn(t, v) {   // Postauto: C#5 E5 A5, far, the Lenzerhorn answers
    v = v == null ? 1 : v;
    var out = G(1, N.sfxIn), lp = F('lowpass', 1500, 0.6, out), e = G(0.55, N.echo); out.connect(e);
    [[73, 0.36], [76, 0.36], [81, 0.75]].forEach(function (n, k) {
      var th = t + k * 0.42, f = mtof(n[0]), d = n[1];
      var g = G(0, lp);
      ahr(g.gain, th, v * 0.17, 0.05, d - 0.1, 0.1);
      var o1 = O('sawtooth', f, th, th + d + 0.1, g), o2 = O('square', f * 1.002, th, th + d + 0.1, G(0.4, g));
      [o1, o2].forEach(function (o) {
        o.frequency.setValueAtTime(f * Math.pow(2, -25 / 1200), th);
        o.frequency.exponentialRampToValueAtTime(f, th + 0.06);
      });
    });
  }

  // a moo: sawtooth glottis through two gliding formants ("m" nasal, "oo", then closing). Per-cow pitch.
  function moo(t, i, x) {
    var r = mulberry(hash('kaesseli.moo.' + i)), f0 = (78 + r() * 45) * 0.9, d = 1.0 + r() * 0.5;
    if (i === 4) { f0 *= 0.85; d += 0.15; }   // Wanda, the deepest
    x = x || {}; var mv = x.v == null ? 1 : x.v;
    f0 = jit(f0 * (x.pitch || 1), 0.02); d = jit(d * (x.len || 1), 0.04);
    var out = G(0, N.sfxIn), nas = F('lowpass', 2200, 0.5, out);
    var f1 = F('bandpass', 250, 4, nas), f2 = F('bandpass', 750, 5, nas), f3 = G(0.3, nas), th = F('lowpass', 500, 0.7, f3);
    var o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0 * 0.9, t);
    o.frequency.linearRampToValueAtTime(f0 * 1.12, t + d * 0.25);
    o.frequency.linearRampToValueAtTime(f0, t + d * 0.6);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.78, t + d);
    var vib = ctx.createOscillator(), vg = G(f0 * 0.025); vib.frequency.value = jit(5.5, 0.1); vib.connect(vg); vg.connect(o.frequency);
    var pre = G(0.55); o.connect(pre); pre.connect(f1); pre.connect(th); var g2 = G(1.8, nas); f2.disconnect(); f2.connect(g2); pre.connect(f2);
    f1.frequency.setValueAtTime(260, t); f1.frequency.linearRampToValueAtTime(520, t + d * 0.3); f1.frequency.linearRampToValueAtTime(340, t + d);
    f2.frequency.setValueAtTime(620, t); f2.frequency.linearRampToValueAtTime(940, t + d * 0.3); f2.frequency.linearRampToValueAtTime(700, t + d);
    nas.frequency.setValueAtTime(420, t); nas.frequency.setValueAtTime(420, t + 0.16); nas.frequency.linearRampToValueAtTime(2000, t + 0.16 + d * 0.25); nas.frequency.linearRampToValueAtTime(900, t + d);
    ahr(out.gain, t, 1.7 * mv, 0.14, d * 0.6, d * 0.3);
    // breath: pink noise through a wide band, swelling with the voice
    var bg = G(0, N.sfxIn), bb = F('bandpass', jit(700, 0.1), 0.9, bg); Nz('pink', t, t + d + 0.3, bb);
    ahr(bg.gain, t + 0.1, 0.5 * mv, 0.2, d * 0.5, d * 0.35);
    // nasal "mmm": a low hum an octave down under the onset
    var hm = G(0, N.sfxIn); O('sine', f0 * 0.5 * 1.8, t, t + 0.5, hm); ahr(hm.gain, t, 0.28 * mv, 0.06, 0.15, 0.25);
    o.start(t); o.stop(t + d + 0.15); vib.start(t); vib.stop(t + d + 0.15);
  }
  // a cricket: a train of 3 to 4 short pulses of a high sine, amplitude shaped like a tiny valve
  function chirp(t, f) {
    var n = 3 + Math.floor(Math.random() * 2), g = G(0, N.ambience), tt = t, fj = jit(f, 0.01);
    var o = O('sine', fj, t, t + n * 0.075 + 0.1, g), o2 = O('sine', fj * 1.02, t, t + n * 0.075 + 0.1, G(0.25, g));
    g.gain.setValueAtTime(0, t);
    for (var k = 0; k < n; k++, tt += 0.075) {
      g.gain.setTargetAtTime(0.046 * (1 - k * 0.08), tt, 0.004);
      g.gain.setTargetAtTime(0, tt + 0.03, 0.008);
    }
  }
  function bellNow(i, loud, single) {
    var t = now();
    if (i === 4 && S.herd < 5) S.herd = 5;
    cowStrike(i, t + (single ? 0.12 : 0), loud ? 0.95 : 0.7, loud ? 6000 : 3800, loud && !single ? 2 : 1, loud ? N.sfx : null);
  }

  function coinNow(step, kind) {
    var t = now(), s = Math.max(0, step | 0);
    var out = N.sfxIn;
    if (kind === 'short') {   // dull wood knock, no pitch
      var n = nz(t, 0.1, { f: jit(240), q: 2.5 }); perc(n.g.gain, t, 0.55, 0.002, 0.08);
      tone(t, { f: jit(130), fEnd: 100, dur: 0.07, g: 0.35, att: 0.003 });
      return;
    }
    var DEG = [0, 2, 4, 7, 9], c = Math.min(s, 14);
    var m = 69 + 12 * Math.floor(c / 5) + DEG[c % 5];
    var kindly = kind === 'round' || kind === 'drawing' || kind === 'plus1' || kind === 'debt';
    var vel = kind === 'change' ? 0.64 : 0.85, pj = mtof(m) / BOX.f0 * jit(1, 0.006);
    strike(BOX, t, { vel: vel, lp: kindly ? 7000 : 4200, dest: out, pj: pj, bright: kindly });
    if (c >= 10) strike(BOX, t + 0.012, { vel: vel * 0.45, lp: 4200, dest: out, pj: pj * Math.pow(2, 7 / 12) });
    // the coin itself landing on the pile
    var k = nz(t, 0.03, { f: jit(3600), q: 4 }); perc(k.g.gain, t, 0.12, 0.001, 0.02);
  }

  /* ------------------------------------------------------------------ */
  /* Modes                                                                */
  /* ------------------------------------------------------------------ */
  var CALM_MODES = { title: 1, morning: 1, day: 1 };
  var MODES = {
    silent:  { music: 1,    ambience: 0,    bells: 1,    door: 18000 },
    title:   { music: 1.4,  ambience: 1.4,  bells: 0.9,  door: 18000 },
    morning: { music: 1.2,  ambience: 1.8,  bells: 1.3,  door: 18000 },
    day:     { music: 1.3,  ambience: 1.6,  bells: 1.3,  door: 6000 },
    night:   { music: 0,    ambience: 1.6,  bells: 0,    door: 6000 },
    dusk:    { music: 1,    ambience: 0.5,  bells: 0.7,  door: 18000 },
    heli:    { music: 0.25, ambience: 1.2,  bells: 0.9,  door: 18000 },
    end:     { music: 1,    ambience: 0.4,  bells: 0.6,  door: 18000 }
  };

  function applyMode(m, t) {
    var M = MODES[m], prev = mode;
    mode = m;
    N.music.gain.setTargetAtTime(M.music, t, FADE_TAU);
    N.ambience.gain.setTargetAtTime(M.ambience, t, FADE_TAU);
    N.bells.gain.setTargetAtTime(M.bells, t, FADE_TAU);
    N.door.frequency.setTargetAtTime(M.door, t, 0.25);
    N.windLP.frequency.setTargetAtTime(m === 'night' ? 900 : 18000, t, 1.5);
    reseedHerd(t);
    if (M.music === 0 || (prev === 'end' && m !== 'end')) Q = Q.filter(function (e) { return e.tag !== 'music' && e.tag !== 'bed'; });
    // v7: no organ on a schedule anywhere. Title, morning and day get the calm bed; the morning bell is au('morning')'s call.
    if (CALM_MODES[m]) {
      if (!(S.bedNext > t)) S.bedNext = t + (m === 'morning' ? 6 : 2.5);
      if (!(S.farNext > t)) S.farNext = t + rnd(12, 30);
    }
    if (S.pending && (m === 'morning' || m === 'day')) { S.pending = null; stingNow(t + 1.5); }
    if (m === 'night') S.crick = [];
    if (m === 'dusk') {   // evening: one pad chord settles, a single low stroke
      S.duskPlayed = false;
      pad(PADV.D, t + 0.6, 3.5, CALM.pad * 0.9, 2.2, 4);
      dulc(50, t + 1.2, CALM.dulc * 0.6);
    }
    if (m === 'end') {
      S.endUntil = playTune(t + 1.0, ['A1', 'A2', 'B1', 'B2'], { intro: 2, rit: true, harm: true, treichel: true });
    }
  }

  // the organ tune's last two bars on the dulcimer, over A then D
  function duskCadence(t, soft) {
    var bt = 60 / CALM.bpm, v = CALM.dulc * soft;
    pad(PADV.A, t, 3 * bt - 0.6, CALM.pad * soft, 1.2, 2.4);
    pad(PADV.D, t + 3 * bt, 3 * bt, CALM.pad * soft, 1.4, 4.5);
    [[64, 0, 1], [61, 2, 0.8], [62, 3, 1], [50, 3, 0.55]].forEach(function (n) {
      ev(t + n[1] * bt + rnd(0, 0.03), function (tt) { dulc(n[0], tt, v * n[2]); }, 'bed');
    });
    ev(t + 3.5 * bt, function (tt) { dulc(62, tt, v * 0.35); }, 'bed');
    sortQ();
  }
  function morningNow() {
    var W = [['bell', 0.55], ['none', 0.45]], h = S.morn;   // v7.1: no rooster; never three bells in a row
    if (h.length >= 2 && h[h.length - 1] === 'bell' && h[h.length - 2] === 'bell') W = [['none', 1]];
    var sum = W.reduce(function (a, w) { return a + w[1]; }, 0), r = Math.random() * sum, pick = W[W.length - 1][0];
    for (var i = 0; i < W.length; i++) { if (r < W[i][1]) { pick = W[i][0]; break; } r -= W[i][1]; }
    h.push(pick); S.morn = h.slice(-2);
    try { root.localStorage.setItem(MORN_KEY, JSON.stringify(S.morn)); } catch (e) { /* private mode */ }
    var t = now();
    if (pick === 'bell') SFX.dawnBell(t + 0.4, LEVEL.dawnBell * jit(1, 0.05));
    if (S.bedNext < t + 8 && CALM_MODES[mode]) S.bedNext = t + (pick === 'none' ? 4 : 9);   // let it ring before the bed
    return pick;
  }
  function stingTry(kind, force) {
    var p = STING_CHANCE[kind];
    if (p == null) return false;
    var t = ctx.currentTime;
    if (!force) {
      if (t - S.stingAt < STING_COOLDOWN || S.pending) return false;
      if (Math.random() >= p) return false;
    }
    if (mode === 'heli') { S.pending = kind; S.stingAt = t; return true; }   // the cow lands: play it once we're back
    if (!(CALM_MODES[mode] || mode === 'dusk')) return false;               // night, end: no
    stingNow(now() + 0.3);
    return true;
  }

  function tick() {
    if (!ctx || !N) return;
    try {
      var t = ctx.currentTime, i;
      if (Q.length && Q[0].t < t - 0.25) {   // the tab slept: resync, don't machine-gun
        var d = t + 0.05 - Q[0].t; Q.forEach(function (e) { e.t += d; });
        if (S.endUntil) S.endUntil += d;
      }
      var h = HERD[mode];
      if (h) {
        for (i = 0; i < S.herd; i++) {
          if (S.herdNext[i] < t - 0.25) S.herdNext[i] = t + rnd(0.2, 2);
          if (S.herdNext[i] < t + LOOK) {
            if (S.herdNext[i] < S.lastBell + 6) { S.herdNext[i] = S.lastBell + 6 + rnd(0, 3); continue; }   // the herd: never more than one ring per 6 s
            var r = Math.random(), bounces = r < 0.65 ? 1 : 2;
            cowStrike(i, Math.max(S.herdNext[i], t + 0.005), h.vel * rnd(0.7, 1.1), h.lp, bounces);
            S.lastBell = Math.max(S.herdNext[i], t);
            S.herdNext[i] = S.lastBell + rnd(h.gap[0], h.gap[1]);
          }
        }
      }
      if (CALM_MODES[mode]) {
        if (S.bedNext < t + LOOK && t > S.stingEnd) {
          var be = calmPhrase(Math.max(S.bedNext, t + 0.05));
          S.bedNext = be + rnd(7, 15);   // air
        }
        if (S.farNext < t + LOOK) { farBells(Math.max(S.farNext, t + 0.005)); S.farNext = t + rnd(22, 50); }
      }
      if (mode === 'night') {   // v7: crickets a touch lower and sparser, the wind lowpassed
        if (!S.crick) S.crick = [];
        while (S.crick.length < 3) S.crick.push({ f: rnd(3500, 4500), next: t + rnd(0.2, 1.5) });
        S.crick.forEach(function (c) {
          if (c.next < t - 0.5) c.next = t + rnd(0.1, 1);
          if (c.next < t + LOOK) { chirp(Math.max(c.next, t + 0.005), c.f); c.next += rnd(1.4, 3.2); }
        });
      }
      while (Q.length && Q[0].t < t + LOOK) {
        var e = Q.shift();
        try { e.fn(Math.max(e.t, t + 0.002)); } catch (x) { warn(x); }
      }
      if (S.heli && S.heli.stopAt && t > S.heli.stopAt) S.heli = null;
      fireTick(t);
    } catch (e) { warn(e); }
  }

  /* ------------------------------------------------------------------ */
  /* Helicopter                                                           */
  /* ------------------------------------------------------------------ */
  function heliStart(t) {
    var H = { };
    H.level = G(0.0001, N.sfx);                 // outside: bypasses the door
    H.lp = F('lowpass', 250, 0.7, H.level);
    H.am = G(0.35, H.lp);
    H.srcs = [Nz('pink', t, t + 600, H.am)];
    H.rate = ctx.createOscillator(); H.rate.setPeriodicWave(N.rotorWave); H.rate.frequency.setValueAtTime(17, t);
    var depth = G(0.32); H.rate.connect(depth); depth.connect(H.am.gain); H.rate.start(t); H.rate.stop(t + 600); H.srcs.push(H.rate);
    var low = nz(t, 600, { type: 'lowpass', f: 120, q: 0.7, kind: 'brown' }, H.level); low.g.gain.value = 0.6;
    S.heli = H;
    return H;
  }
  function heliNow(phase) {
    var t = now(), H = S.heli;
    if (!H || H.stopAt) { if (phase === 'leave') return; H = heliStart(t); }
    var LVL = 0.5;
    if (phase === 'approach') {
      H.level.gain.setTargetAtTime(LVL * 0.8, t, 2.2); H.lp.frequency.setTargetAtTime(700, t, 2.5);
      H.rate.frequency.setTargetAtTime(18, t, 2);
    } else if (phase === 'hover') {
      H.level.gain.setTargetAtTime(LVL, t, 0.8); H.lp.frequency.setTargetAtTime(850, t, 0.8);
      H.rate.frequency.setTargetAtTime(18.3, t, 0.8);
    } else if (phase === 'set') {
      H.level.gain.setTargetAtTime(LVL * 0.85, t, 0.6); H.lp.frequency.setTargetAtTime(750, t, 0.6);
      H.rate.frequency.setTargetAtTime(17.8, t, 0.8);
      if (S.herd < 5) S.herd = 5;   // Wanda joins the herd
    } else if (phase === 'leave') {
      H.level.gain.setTargetAtTime(0.0001, t, 1.8); H.lp.frequency.setTargetAtTime(280, t, 2);
      H.rate.frequency.setTargetAtTime(16.5, t, 2);
      H.stopAt = t + 12;
      H.srcs.forEach(function (o) { try { o.stop(t + 12); } catch (e) { /* ignore */ } });
    }
  }

  /* ------------------------------------------------------------------ */
  /* Unlock, resume, iOS                                                  */
  /* ------------------------------------------------------------------ */
  function silentTick() {
    try { var b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (e) { /* ignore */ }
  }
  function resumeCtx() {
    if (!ctx || !ownCtx) return;
    try {
      if (ctx.state !== 'running') {
        var p = ctx.resume(); if (p && p.catch) p.catch(function () {});
        silentTick();
        root.setTimeout(function () { if (ctx && ctx.state !== 'running') stale = true; }, 400);
      }
    } catch (e) { warn(e); }
  }
  function rebuild() {   // iOS 17/18: context stuck 'interrupted' after backgrounding
    var AC = root.AudioContext || root.webkitAudioContext, m = mode;
    try { ctx.close(); } catch (e) { /* ignore */ }
    ctx = new AC(); N = null; Q = []; bellVoices = []; S.heli = null; stale = false;
    var fireOn = !!(S.fire && S.fire.on); S.fire = null;
    build(ctx.destination); mode = 'silent';
    if (fireOn) S.fire = fireStart(ctx.currentTime);
    if (m !== 'silent') applyMode(m, ctx.currentTime);
    silentTick();
  }
  function onGesture() {
    if (!ctx || !ownCtx) return;
    try {
      if (stale || ctx.state === 'interrupted') { if (ctx.state !== 'running') { rebuild(); return; } stale = false; }
      resumeCtx();
      if (mediaEl && mediaEl.paused) { var p = mediaEl.play(); if (p && p.catch) p.catch(function () {}); }
    } catch (e) { warn(e); }
  }
  function onVisibility() {
    if (!ctx || !ownCtx) return;
    try {
      if (root.document.visibilityState === 'hidden') { var p = ctx.suspend(); if (p && p.catch) p.catch(function () {}); }
      else resumeCtx();
    } catch (e) { warn(e); }
  }
  function listen() {
    if (listening || !root.addEventListener) return;
    listening = true;
    ['pointerup', 'touchend', 'keydown', 'pointerdown'].forEach(function (ev) { root.addEventListener(ev, onGesture, true); });
    if (root.document) root.document.addEventListener('visibilitychange', onVisibility);
  }
  // iOS ringer switch mutes Web Audio unless a media element is playing: loop a silent WAV
  function iosMedia() {
    try {
      var nav = root.navigator || {};
      var ios = /iP(hone|ad|od)/.test(nav.userAgent || '') || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
      if (!ios || !root.document) return;
      var n = 800, bytes = 'RIFF' + le(36 + n, 4) + 'WAVEfmt ' + le(16, 4) + le(1, 2) + le(1, 2) + le(8000, 4) + le(8000, 4) + le(1, 2) + le(8, 2) + 'data' + le(n, 4);
      for (var i = 0; i < n; i++) bytes += String.fromCharCode(128);
      mediaEl = root.document.createElement('audio');
      mediaEl.setAttribute('playsinline', ''); mediaEl.setAttribute('x-webkit-airplay', 'deny');
      mediaEl.loop = true; mediaEl.preload = 'auto'; mediaEl.src = 'data:audio/wav;base64,' + root.btoa(bytes);
      var p = mediaEl.play(); if (p && p.catch) p.catch(function () {});
    } catch (e) { warn(e); }
    function le(v, k) { var s = ''; for (var j = 0; j < k; j++) { s += String.fromCharCode(v & 255); v >>= 8; } return s; }
  }

  /* ------------------------------------------------------------------ */
  /* Public API                                                           */
  /* ------------------------------------------------------------------ */
  function guard(fn, dflt) {
    return function () {
      var d = typeof dflt === 'function' ? dflt() : dflt;
      if (!ctx || !N) return d;
      try { return fn.apply(null, arguments); } catch (e) { warn(e); return d; }
    };
  }

  var API = {
    init: function (opts) {
      try {
        opts = opts || {};
        if (ctx) { onGesture(); return true; }
        if (opts.ctx) { ctx = opts.ctx; ownCtx = false; }
        else {
          var AC = root.AudioContext || root.webkitAudioContext;
          if (!AC) return false;
          ctx = new AC({ latencyHint: 'interactive' }); ownCtx = true;
        }
        build(opts.out || ctx.destination);
        reseedHerd(ctx.currentTime);
        if (S.fireWant) S.fire = fireStart(ctx.currentTime);   // the oven was lit before the first gesture
        if (ownCtx) { resumeCtx(); listen(); iosMedia(); }
        if (root.setInterval) S.timer = root.setInterval(tick, TICK_MS);
        return true;
      } catch (e) { warn(e); ctx = null; N = null; return false; }
    },
    _buses: guard(function () { return { music: N.music, ambience: N.ambience, sfx: N.sfx, bells: N.bells }; }, null),
    _state: function () {
      return { init: !!ctx, ctx: ctx ? ctx.state : 'none', mode: mode, muted: muted, queued: Q.length, fire: !!(S.fire && S.fire.on),
               bellVoices: bellVoices.length, herd: S.herd, heli: !!S.heli,
               stingN: S.stingN, stingReadyIn: ctx ? Math.max(0, Math.round(STING_COOLDOWN - (ctx.currentTime - S.stingAt))) : 0, mornings: S.morn.slice() };
    },
    _meter: guard(function () {
      var a = new Float32Array(N.analyser.fftSize); N.analyser.getFloatTimeDomainData(a);
      var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * a[i];
      return 10 * Math.log10(s / a.length + 1e-12);
    }, -120),
    toggleMute: guard(function () {
      muted = !muted;
      try { root.localStorage.setItem(STORE_KEY, muted ? '1' : '0'); } catch (e) { /* private mode */ }
      N.master.gain.setTargetAtTime(muted ? 0 : MASTER, ctx.currentTime, 0.04);
      return muted;
    }, function () { return muted; }),
    isMuted: function () { return muted; },
    setMode: guard(function (m) {
      if (!MODES[m] || m === mode) return;
      applyMode(m, now());
    }),
    bell: guard(function (cowIdx, loud) { bellNow(Math.max(0, cowIdx | 0), !!loud); }),
    horn: guard(function () { horn(now(), 1); }),
    coin: guard(function (step, kind) { coinNow(step, kind); }),
    dayTotal: guard(function (paid, expected) {
      var t = now();
      chalk(t, LEVEL.chalk);
      if (mode === 'dusk' && !S.duskPlayed) {   // v7: the day closes on the dulcimer, not the organ
        S.duskPlayed = true;
        duskCadence(t + 1.1, (+paid || 0) < (+expected || 0) ? 0.75 : 1);
      }
    }),
    sting: guard(function (kind) { return stingTry(kind, false); }, false),
    morning: guard(function () { return morningNow(); }, null),
    _stingNow: guard(function (kind) { return stingTry(kind || 'atti', true); }, false),
    _farBells: guard(function () { farBells(now()); }),
    heli: guard(function (phase) { if (phase === 'approach' || phase === 'hover' || phase === 'set' || phase === 'leave') heliNow(phase); }),
    summer: guard(function (beatPar) {
      var t = Math.max(now(), S.endUntil || 0);
      if (beatPar) {
        ev(t, function (tt) { orgel(CH.A, tt, 2.6, LV.org * 1.1, 0.35, 1.2); bassPluck(45, tt, 2.8, LV.bass * 0.6); });
        [[73, 0.55], [76, 0.55], [81, 2.4]].forEach(function (n, k) {   // the horn, resolved
          ev(t + 0.4 + k * 0.6, function (tt) { clar(n[0], tt, n[1], LV.clar); });
        });
        ev(t + 1.65, function (tt) { strike(BOX, tt, { vel: 0.5, lp: 3500, dest: N.music, pj: 2, bright: true }); });
      } else {
        ev(t, function (tt) { orgel(CH.A, tt, 2.2, LV.org * 0.85, 0.45, 1.4); bassPluck(45, tt, 2.6, LV.bass * 0.45); });
        ev(t + 0.2, function (tt) { treichel(tt, 0, LV.treichel * 0.9); });
      }
      sortQ();
    }),
    sfx: guard(function (name, arg) {
      if (!Object.prototype.hasOwnProperty.call(SFX, name)) return;
      if (name === 'cowTap') { var ci = Math.max(0, arg | 0); moo(now(), ci); bellNow(ci, true, true); return; }
      SFX[name](now(), LEVEL[name] * jit(1, 0.05), arg);
    }),
    // v8: au('loop', 'fire', true|false). Idempotent; returns whether it is now on. Unknown names: false.
    loop: function (name, on) {
      if (name !== 'fire') return false;
      if (!ctx || !N) { S.fireWant = !!on; return false; }
      try { return loopSet(name, on); } catch (e) { warn(e); return false; }
    },
    SFX_NAMES: Object.keys(SFX),
    LOOP_NAMES: ['fire'],
    MODES: Object.keys(MODES).filter(function (k) { return k !== 'silent'; })
  };

  root.KAudio = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this));
