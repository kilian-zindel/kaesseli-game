/* Kässeli: pure rules engine. No DOM, no canvas, no audio, no Date, no Math.random.
 * Defines window.KRules (and module.exports under node).
 * Every balance number lives in TUNE; check changes with tools/balance-sim.js.
 */
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ tunables
  var TUNE = {
    days: 12,                         // market days in one summer
    startCash: 20,                    // Ätti left it in the tin
    par: 380,                         // Ätti's mark (frozen from the sim, see work/api.md)
    firstSeed: 3,                     // seed of the authored first summer (newRun(TUNE.firstSeed,{first:true}))
    weekdays: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So', 'Mo', 'Di', 'Mi', 'Do', 'Fr'],
    chilbiDay: 7,                     // always Chilbi
    racePool: [3, 4, 5, 9, 10, 11],   // race days drawn from here
    raceDays: 2,
    rainDays: 2,                      // from the remaining non-Chilbi days
    spotsTop: 4,                      // top shelf 0..3
    spotsAll: 8,                      // with brett 0..7
    basketCap: 8,
    // goods: prices [günstig, recht, teuer]
    price: {
      eier: [4, 5, 7], mutschli: [5, 7, 10], salsiz: [6, 8, 12], birnbrot: [7, 9, 13],
      kaese: [9, 12, 18], honig: [8, 11, 15], konfi: [4, 6, 9]
    },
    perishable: { eier: true, mutschli: true },
    defaultLevel: 1,                  // recht
    // morning basket
    refill: { eier: 2, mutschli: 1, salsiz: 1 },
    birnbrotWeekdays: ['Mo', 'Do'], birnbrotN: 1,
    kaeseDays: [1, 4, 7, 10], kaeseN: 1,
    buildAdds: { huehner: { eier: 2 }, bienen: { honig: 1 }, kuh: { kaese: 3 } },   // v1 tuning: huehner 1->2, kuh 1->3
    // visitor counts by day kind (rain / chilbi replace the base)
    wanderer: { normal: 2, weekend: 3, chilbi: 6, rain: 1 },   // RULE (v1 tuning): normal 3->2, weekend 4->3 so Chilbi stands out
    nonnaWeekdays: ['Mo', 'Mi', 'Fr', 'So'], nonnaN: 1,
    veloRace: 3,
    zh: { normal: 1, weekend: 2, chilbi: 4, rain: 0 },
    kinderWeekdays: ['Mo', 'Di', 'Mi', 'Do', 'Fr'], kinderN: 2,
    weekendDays: ['Sa', 'So'],
    // build count modifiers
    baenkliWanderer: 1, wegweiserZh: 1, kuhZh: 3,   // v1 tuning: kuh ZH 2->3
    // visitor payments
    drawingBonus: 2,                  // per pinned drawing, to each Wanderer (v1 tuning: 1->2)
    drawingsWall: 4,                  // pinned max; more go in the drawer
    nonnaRound: 5,                    // Nonna rounds the tag up to this (teuer: exact)
    veloTake: 2,                      // items per rider
    veloDebtPlus: 1,                  // +1.- per item owed
    // signs
    honigPay: { wanderer: 10, nonna: 15, velo: 4, zh: 24 },   // v1 tuning: zh 20->24
    nimmLevel: 1,                     // Konfi left by Nonna is recht
    wechselFloat: 10, wechselRound: 5,  // v1 tuning: ZH round to 5, not 10
    kinderSignBonus: 2,               // per drawing with the kinder sign (= drawingBonus: no extra)
    rennenMul: 2, rennenTake: 1, rennenPlus: 1,
    bauZhMul: 2, bauWanderer: -2,     // v1 tuning: two fewer Wanderers
    twintZh: 4,                       // v1 tuning: 1->4
    chilbiRound: 10,                  // Chilbi: Wanderers and ZH round up to this (0 = off)
    nailDays: [1, 5, 9],              // nail k opens on this day
    offerDays: [2, 4, 6, 8, 10],      // evenings with two strangers' notes
    // builds
    cost: { brett: 50, huehner: 45, bienen: 50, baenkli: 35, wegweiser: 60, kuh: 55 },   // v1 tuning
    kuhOfferCash: 365,                // v1 tuning: 150->360 (Wanda is earned: save for her)                // the order slip appears the first evening cash >= this
    // authored first summer
    firstDay1Slip: { wanderer: 2, nonna: 1, velo: 0, zh: 0, kinder: 0 },
    firstDay2Slip: { wanderer: 3, nonna: 0, velo: 0, zh: 1, kinder: 2 },   // authored (bible §2), independent of tuning
    firstBasket: ['mutschli', 'eier', 'eier', 'salsiz', 'birnbrot'],
    firstOffer: ['kinder', 'honig'],
    firstRaceDay: 3,
    firstNoRain: [1, 2, 3]
  };

  // ------------------------------------------------------------------ content
  var GOOD_IDS = ['eier', 'mutschli', 'salsiz', 'birnbrot', 'kaese', 'honig', 'konfi'];
  var GOODS = {}, LOOK = {
    eier: ['Eier', '6-egg box, lid ajar'], mutschli: ['Mutschli', 'small round soft cheese'],
    salsiz: ['Salsiz', 'two flat dried sausages on string'], birnbrot: ['Birnbrot', 'dark pear loaf'],
    kaese: ['Alpkäse', 'wedge with ochre rind'], honig: ['Honig', 'squat jar, cloth lid'],
    konfi: ['Konfi', 'jam jar (only from the sign nimm)']
  };

  var VISITORS = {
    wanderer: { id: 'wanderer', slot: '08:40', label: 'WANDERER', icon: 'boot', trace: 'boots' },
    nonna: { id: 'nonna', slot: '10:15', label: 'NONNA, LANTSCH', icon: 'stick', trace: 'stick' },
    velo: { id: 'velo', slot: '12:00', label: 'VELO', icon: 'wheel', trace: 'tyre' },
    zh: { id: 'zh', slot: '14:00', label: 'ZH', icon: 'plate', trace: 'car' },
    kinder: { id: 'kinder', slot: '16:20', label: 'SCHULE', icon: 'satchel', trace: 'scuff' }
  };
  var VISIT_ORDER = ['wanderer', 'nonna', 'velo', 'zh', 'kinder'];
  var SIGN_IDS = ['honig', 'nimm', 'wechsel', 'kinder', 'rennen', 'bau', 'twint'];
  var SIGNS = {}, BUILDS = {};
  var BUILD_IDS = ['brett', 'huehner', 'bienen', 'baenkli', 'wegweiser', 'kuh'];
  var BUILD_META = {
    brett: ['Unteres Brett', 'bottom shelf, spots 4..7', 'inside the hut'],
    huehner: ['Hühnerstall', null, 'left of the barn'],
    bienen: ['Bienenhaus', null, 'slope right of the barn'],
    baenkli: ['Bänkli', null, 'gravel beside the hut'],
    wegweiser: ['Wegweiser', null, 'at the road bend'],
    kuh: ['Wanda, per Helikopter', null, 'the hill, with the herd']
  };
  var NOTES = {
    veloShort: 'Kein Kleingeld. Morgen. R.',
    veloDebt: 'Sorry wegen Rennen. Rest + 1.-',
    zhRound: 'Merci vielmal! Grüsse aus Wädenswil',
    empty: 'Mehr Salsiz bitte.',
    kuh: 'Für die Kuh.',
    kinder: 'FÜR DICH'
  };
  var WANDA_TAG = 'CH 120.4471.0083';

  function numWord(n) { return ['No', 'One', 'Two', 'Three', 'Four', 'Five'][n] || String(n); }
  function buildContent() {
    var T = TUNE, k;
    for (k = 0; k < GOOD_IDS.length; k++) {
      var g = GOOD_IDS[k];
      GOODS[g] = { id: g, name: LOOK[g][0], prices: T.price[g].slice(), perishable: !!T.perishable[g], look: LOOK[g][1] };
    }
    var hp = T.honigPay;
    var gloss = {
      honig: 'Honey has no tag. Wanderer pays ' + hp.wanderer + ', Nonna ' + hp.nonna + ' (wants it first), Velo ' + hp.velo + ', ZH ' + hp.zh + ' (teuer). Kids skip it.',
      nimm: 'Before tidying, Nonna fills every empty top-shelf spot with a Konfi (recht, ' + T.price.konfi[T.nimmLevel] + '.-).',
      wechsel: T.wechselFloat + '.- of your cash waits in the box. Velo pay in full. ZH round up to the next ' + T.wechselRound + '.',
      kinder: 'Kids take the cheapest item from any shelf.' + (T.kinderSignBonus !== T.drawingBonus ? ' Each drawing is worth +' + T.kinderSignBonus + ' to a Wanderer, not +' + T.drawingBonus + '.' : ''),
      rennen: 'Race days bring twice the riders. Each takes one item and pays the tag +' + T.rennenPlus + '.',
      bau: 'There are no works. ' + (T.bauZhMul === 2 ? 'Twice' : T.bauZhMul + ' times') + ' the ZH. ' + numWord(-T.bauWanderer) + ' fewer Wanderer' + (T.bauWanderer === -1 ? '.' : 's.'),
      twint: 'Everyone pays the exact tag. No rounding, drawings bonus, debts or notes. Kids take nothing. ' + numWord(T.twintZh) + ' more ZH.'
    };
    var text = {
      honig: 'Honig: zahl, was er wert ist.', nimm: 'Nimm eins, gib eins.', wechsel: 'Wechselgeld im Kässeli.',
      kinder: 'Kinder: ein Stück gratis.', rennen: 'Velofahrer: Wasser gratis.', bau: 'Offen trotz Bauarbeiten.', twint: 'TWINT'
    };
    for (k = 0; k < SIGN_IDS.length; k++) {
      var s = SIGN_IDS[k];
      SIGNS[s] = { id: s, text: text[s], gloss: gloss[s], sticker: s === 'twint' };
    }
    var eff = {
      brett: BUILD_META.brett[1], huehner: '+' + T.buildAdds.huehner.eier + ' eier daily', bienen: '+' + T.buildAdds.bienen.honig + ' honig daily',
      baenkli: '+' + T.baenkliWanderer + ' Wanderer daily', wegweiser: '+' + T.wegweiserZh + ' ZH daily',
      kuh: '+' + T.buildAdds.kuh.kaese + ' kaese daily, +' + T.kuhZh + ' ZH daily'
    };
    for (k = 0; k < BUILD_IDS.length; k++) {
      var b = BUILD_IDS[k];
      BUILDS[b] = { id: b, name: BUILD_META[b][0], cost: T.cost[b], effect: eff[b], where: BUILD_META[b][2] };
    }
  }
  buildContent();

  // ------------------------------------------------------------------ rng
  function hash(seed, salt) {
    var s = String(seed) + ':' + String(salt), h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rng(seed, salt) { return mulberry32(hash(seed, salt)); }
  function shuffle(a, r) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // ------------------------------------------------------------------ helpers
  function has(a, x) { return a.indexOf(x) !== -1; }
  function ceilTo(v, m) { return Math.ceil(v / m) * m; }
  function coins(v) {   // muffled clink count: notes and coins of 20, 10, 5, 2, 1
    var n = 0, d = [20, 10, 5, 2, 1];
    for (var i = 0; i < d.length; i++) { n += Math.floor(v / d[i]); v %= d[i]; }
    return n;
  }
  function hhmm(slot, add) {
    var p = slot.split(':'), m = (+p[0]) * 60 + (+p[1]) + add;
    var h = Math.floor(m / 60), mm = m % 60;
    return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
  }
  function signFlags(st) {
    var f = {};
    for (var i = 0; i < st.nails.length; i++) if (st.nails[i]) f[st.nails[i]] = true;
    return f;
  }
  function nailsOpenFor(day) {
    var n = 0;
    for (var i = 0; i < TUNE.nailDays.length; i++) if (day >= TUNE.nailDays[i]) n++;
    return n;
  }

  // ------------------------------------------------------------------ calendar
  function makeCal(seed, first) {
    var T = TUNE, r = rng(seed, 'cal'), d, kinds = [];
    for (d = 1; d <= T.days; d++) kinds[d] = 'normal';
    kinds[T.chilbiDay] = 'chilbi';
    var race = [];
    var pool = T.racePool.slice().sort(function (a, b) { return a - b; });
    if (first) { race.push(T.firstRaceDay); pool = pool.filter(function (x) { return x !== T.firstRaceDay; }); }
    shuffle(pool, r);
    while (race.length < T.raceDays && pool.length) race.push(pool.shift());
    race.forEach(function (x) { kinds[x] = 'race'; });
    var rp = [];
    for (d = 1; d <= T.days; d++) if (kinds[d] === 'normal' && !(first && has(T.firstNoRain, d))) rp.push(d);
    shuffle(rp, r);
    for (var i = 0; i < T.rainDays && i < rp.length; i++) kinds[rp[i]] = 'rain';
    var cal = [];
    for (d = 1; d <= T.days; d++) cal.push({ weekday: T.weekdays[d - 1], kind: kinds[d] });
    return cal;
  }

  // ------------------------------------------------------------------ today / slip
  function slipFor(st, day) {
    var T = TUNE, c = st.cal[day - 1], wd = c.weekday, kind = c.kind;
    if (st.first && day === 1) return Object.assign({}, T.firstDay1Slip);
    if (st.first && day === 2) return Object.assign({}, T.firstDay2Slip);
    var sg = signFlags(st), b = st.built;
    var weekend = has(T.weekendDays, wd);
    function base(tab) {
      if (kind === 'chilbi') return tab.chilbi;
      if (kind === 'rain') return tab.rain;
      return weekend ? tab.weekend : tab.normal;
    }
    var w = base(T.wanderer) + (b.baenkli ? T.baenkliWanderer : 0) + (sg.bau ? T.bauWanderer : 0);
    var n = has(T.nonnaWeekdays, wd) ? T.nonnaN : 0;
    var v = kind === 'race' ? T.veloRace : 0;
    if (sg.rennen) v *= T.rennenMul;
    var z = base(T.zh) + (b.wegweiser ? T.wegweiserZh : 0) + (b.kuh ? T.kuhZh : 0);
    if (sg.bau) z *= T.bauZhMul;
    if (sg.twint) z += T.twintZh;
    var k = (has(T.kinderWeekdays, wd) && kind !== 'chilbi') ? T.kinderN : 0;
    return { wanderer: Math.max(0, w), nonna: Math.max(0, n), velo: Math.max(0, v), zh: Math.max(0, z), kinder: Math.max(0, k) };
  }
  function today(st) {
    var d = Math.min(Math.max(1, st.day), TUNE.days), c = st.cal[d - 1];
    return { day: d, weekday: c.weekday, kind: c.kind, slip: slipFor(st, d) };
  }

  // ------------------------------------------------------------------ prices
  function isHonigSign(sg, it) { return !!sg.honig && it.good === 'honig'; }
  function priceSg(sg, it, who) {
    if (isHonigSign(sg, it)) return who ? TUNE.honigPay[who] : 0;
    return TUNE.price[it.good][it.level];
  }
  function price(st, item, visitor) { return priceSg(signFlags(st), item, visitor); }

  // ------------------------------------------------------------------ the day (one source of truth)
  // Resolves one day on a hypothetical shelf. ev: array to push events into, or null (quiet).
  function resolveDay(st, shelfIn, ev) {
    var T = TUNE, sh = shelfIn.slice(), ns = st.spots, sg = signFlags(st), slip = slipFor(st, st.day);
    var twint = !!sg.twint, wech = !!sg.wechsel && st.cash >= T.wechselFloat;
    // RULE (v1 tuning, deviation): on Chilbi, Wanderers and ZH round their payment up (festival mood). Off when 0 or TWINT.
    var chilbi = !twint && T.chilbiRound > 0 && st.cal[st.day - 1].kind === 'chilbi';
    var lines = [], expected = 0, debtNew = 0, drawings = st.drawings, uid = st.nextUid, notes = [];
    var short = false, zhRounded = false, emptySkip = false, takes = 0, drawingsNew = 0;
    function line(o) { lines.push(o); }
    function anyItem() { for (var i = 0; i < ns; i++) if (sh[i]) return true; return false; }
    function take(who, n, i, p) {
      var it = sh[i]; sh[i] = null; expected += p; takes++;
      if (ev) ev.push({ type: 'take', who: who, n: n, spot: i, uid: it.uid, good: it.good, price: p });
      return it;
    }
    function after(who, n, paid) {
      if (!ev) return;
      if (paid > 0) ev.push({ type: 'clinkM', who: who, n: n, coins: coins(paid) });
      ev.push({ type: 'trace', who: who, n: n, kind: VISITORS[who].trace });
    }
    function skip(who, n, reason) {
      if (reason === 'none' && who === 'wanderer') emptySkip = true;
      if (!ev) return;
      ev.push({ type: 'skip', who: who, n: n, reason: reason });
      ev.push({ type: 'trace', who: who, n: n, kind: 'turnback' });
    }
    function arrive(who, n) { if (ev) ev.push({ type: 'arrive', who: who, n: n, time: hhmm(VISITORS[who].slot, (n - 1) * 7) }); }

    for (var vi = 0; vi < VISIT_ORDER.length; vi++) {
      var who = VISIT_ORDER[vi], cnt = slip[who], n, i, it, p, best;
      for (n = 1; n <= cnt; n++) {
        arrive(who, n);
        if (who === 'wanderer') {
          best = -1;
          for (i = 0; i < ns; i++) if (sh[i] && (sh[i].level !== 2 || isHonigSign(sg, sh[i]))) { best = i; break; }
          if (best < 0) { skip(who, n, anyItem() ? 'dear' : 'none'); continue; }
          p = priceSg(sg, sh[best], who); it = take(who, n, best, p);
          line({ who: who, n: n, good: it.good, amount: p, kind: 'exact', sign: isHonigSign(sg, it) ? 'honig' : undefined, spot: best });
          var cr = chilbi ? ceilTo(p, T.chilbiRound) - p : 0;
          if (cr > 0) line({ who: who, n: n, good: it.good, amount: cr, kind: 'round', chilbi: true, spot: best });
          var bon = twint ? 0 : Math.min(drawings, T.drawingsWall) * (sg.kinder ? T.kinderSignBonus : T.drawingBonus);
          if (bon > 0) line({ who: who, n: n, good: it.good, amount: bon, kind: 'drawing', sign: sg.kinder ? 'kinder' : undefined, spot: best });
          after(who, n, p + cr + bon);
        } else if (who === 'nonna') {
          best = -1;
          var wants = sg.honig ? ['honig', 'birnbrot', 'mutschli'] : ['birnbrot', 'mutschli'];
          for (var w = 0; w < wants.length && best < 0; w++)
            for (i = 0; i < ns; i++) if (sh[i] && sh[i].good === wants[w]) { best = i; break; }
          var paidN = 0;
          if (best < 0) skip(who, n, 'none');
          else {
            p = priceSg(sg, sh[best], who); it = take(who, n, best, p);
            var hs = isHonigSign(sg, it);
            paidN = (twint || it.level === 2 || hs) ? p : ceilTo(p, T.nonnaRound);
            line({ who: who, n: n, good: it.good, amount: p, kind: 'exact', sign: hs ? 'honig' : undefined, spot: best });
            if (paidN > p) line({ who: who, n: n, good: it.good, amount: paidN - p, kind: 'round', spot: best });
            else if (twint && !hs && it.level !== 2 && ceilTo(p, T.nonnaRound) > p) lines[lines.length - 1].sign = 'twint';
          }
          if (sg.nimm) {
            for (i = 0; i < Math.min(ns, T.spotsTop); i++) if (!sh[i]) {
              sh[i] = { uid: 'i' + (uid++), good: 'konfi', level: T.nimmLevel };
              if (ev) ev.push({ type: 'leave', who: 'nonna', spot: i, item: sh[i] });
            }
          }
          var moves = [];
          for (var s0 = 0; s0 < ns; s0 += T.spotsTop) {
            var to = s0;
            for (i = s0; i < Math.min(ns, s0 + T.spotsTop); i++) if (sh[i]) {
              if (i !== to) { sh[to] = sh[i]; sh[i] = null; moves.push([i, to]); }
              to++;
            }
          }
          if (ev) ev.push({ type: 'tidy', moves: moves });
          after(who, n, paidN);
        } else if (who === 'velo') {
          var k2 = sg.rennen ? T.rennenTake : T.veloTake, got = 0, paidV = 0;
          for (var t = 0; t < k2; t++) {
            best = -1; var bp = Infinity;
            for (i = 0; i < ns; i++) if (sh[i]) { p = priceSg(sg, sh[i], who); if (p < bp) { bp = p; best = i; } }
            if (best < 0) break;
            it = take(who, n, best, bp); got++;
            var hsv = isHonigSign(sg, it) ? 'honig' : undefined;
            if (sg.rennen) {
              line({ who: who, n: n, good: it.good, amount: bp, kind: 'exact', sign: hsv, spot: best });
              paidV += bp;
              if (!twint) { line({ who: who, n: n, good: it.good, amount: T.rennenPlus, kind: 'plus1', sign: 'rennen', spot: best }); paidV += T.rennenPlus; }
            } else if (twint || wech) {
              line({ who: who, n: n, good: it.good, amount: bp, kind: 'exact', sign: twint ? 'twint' : 'wechsel', spot: best });
              paidV += bp;
            } else {
              var half = Math.floor(bp / 2);
              line({ who: who, n: n, good: it.good, amount: half, kind: 'short', missing: bp - half, sign: hsv, spot: best });
              paidV += half; debtNew += bp - half + T.veloDebtPlus; short = true;
            }
          }
          if (!got) { skip(who, n, 'none'); continue; }
          after(who, n, paidV);
        } else if (who === 'zh') {
          best = -1; var hp = -1;
          for (i = 0; i < ns; i++) if (sh[i] && (sh[i].level === 2 || isHonigSign(sg, sh[i]))) {
            p = priceSg(sg, sh[i], who); if (p > hp) { hp = p; best = i; }
          }
          if (best < 0) { skip(who, n, anyItem() ? 'cheap' : 'none'); continue; }
          it = take(who, n, best, hp);
          var pz = (!twint && wech) ? ceilTo(hp, T.wechselRound) : hp, pw = pz;
          if (chilbi) pz = ceilTo(pz, T.chilbiRound);
          line({ who: who, n: n, good: it.good, amount: hp, kind: 'exact', sign: isHonigSign(sg, it) ? 'honig' : undefined, spot: best });
          if (pz > hp) {
            var zl = { who: who, n: n, good: it.good, amount: pz - hp, kind: 'round', sign: pw > hp ? 'wechsel' : undefined, spot: best };
            if (pz > pw) zl.chilbi = true;
            line(zl); if (pw > hp) zhRounded = true;
          }
          after(who, n, pz);
        } else if (who === 'kinder') {
          if (twint) { skip(who, n, 'twint'); continue; }
          if (!sg.kinder && ns <= T.spotsTop) { skip(who, n, 'noshelf'); continue; }
          best = -1; var lp = Infinity;
          for (i = sg.kinder ? 0 : T.spotsTop; i < ns; i++) if (sh[i] && !isHonigSign(sg, sh[i])) {
            p = priceSg(sg, sh[i], who); if (p < lp) { lp = p; best = i; }
          }
          if (best < 0) { skip(who, n, 'none'); continue; }
          it = take(who, n, best, lp);
          line({ who: who, n: n, good: it.good, amount: 0, kind: 'drawing', sign: sg.kinder ? 'kinder' : undefined, spot: best });
          drawings++; drawingsNew++;
          var idx = drawings <= T.drawingsWall ? drawings - 1 : -1;
          if (ev) {
            ev.push({ type: 'trace', who: who, n: n, kind: VISITORS[who].trace });
            ev.push({ type: 'drawing', idx: idx, variant: ((drawings - 1) % 4) + 1 });
          }
          notes.push({ from: 'kinder', text: NOTES.kinder });
        }
      }
    }
    if (!twint) {
      if (short) notes.push({ from: 'velo', text: NOTES.veloShort });
      if (zhRounded) notes.push({ from: 'zh', text: NOTES.zhRound });
      if (emptySkip) notes.push({ from: 'stranger', text: NOTES.empty });
      if (st.kuhArrivedDay && st.kuhArrivedDay === st.day) notes.push({ from: 'stranger', text: NOTES.kuh });
    }
    var paid = 0;
    for (var q = 0; q < lines.length; q++) paid += lines[q].amount;
    return {
      shelf: sh, lines: lines, expected: expected, paid: paid, debtNew: debtNew, drawings: drawings,
      drawingsNew: drawingsNew, nextUid: uid, notes: notes, wechsel: wech, takes: takes
    };
  }

  // income a planner can count on from a hypothetical shelf (paid today + debt repaid tomorrow, if there is one)
  function evalDay(st, shelf) {
    var r = resolveDay(st, shelf, null);
    return { paid: r.paid, debt: r.debtNew, expected: r.expected, drawingsNew: r.drawingsNew, shelf: r.shelf, income: r.paid + (st.day < TUNE.days ? r.debtNew : 0) };
  }

  // ------------------------------------------------------------------ state
  function clone(st) {
    return {
      v: 1, seed: st.seed, first: st.first, day: st.day, phase: st.phase, cal: st.cal,
      shelf: st.shelf.slice(), spots: st.spots, basket: st.basket.slice(), nextUid: st.nextUid,
      nails: st.nails.slice(), nailsOpen: st.nailsOpen, offer: st.offer ? st.offer.slice() : null,
      offered: st.offered.slice(), built: Object.assign({}, st.built), kuhOffered: st.kuhOffered,
      kuhArriving: st.kuhArriving, kuhArrivedDay: st.kuhArrivedDay, drawings: st.drawings, debt: st.debt, cash: st.cash,
      log: st.log.slice()
    };
  }
  function dayAdds(st, day) {
    var T = TUNE, wd = st.cal[day - 1].weekday, out = [], g, k;
    if (st.first && day === 1) return T.firstBasket.slice();
    for (g in T.refill) for (k = 0; k < T.refill[g]; k++) out.push(g);
    if (has(T.birnbrotWeekdays, wd)) for (k = 0; k < T.birnbrotN; k++) out.push('birnbrot');
    if (has(T.kaeseDays, day)) for (k = 0; k < T.kaeseN; k++) out.push('kaese');
    for (var b in T.buildAdds) if (st.built[b]) for (g in T.buildAdds[b]) for (k = 0; k < T.buildAdds[b][g]; k++) out.push(g);
    return shuffle(out, rng(st.seed, 'basket' + day));
  }
  function refill(st) {   // mutates st (a fresh clone); returns {added, over}
    var adds = dayAdds(st, st.day), added = [], over = {};
    for (var i = 0; i < adds.length; i++) {
      if (st.basket.length < TUNE.basketCap) {
        var it = { uid: 'i' + (st.nextUid++), good: adds[i], level: TUNE.defaultLevel };
        st.basket.push(it); added.push(it);
      } else over[adds[i]] = (over[adds[i]] || 0) + 1;
    }
    return { added: added, over: over };
  }
  function newRun(seed, opts) {
    opts = opts || {};
    seed = (seed >>> 0);
    var st = {
      v: 1, seed: seed, first: !!opts.first, day: 1, phase: 'morning', cal: makeCal(seed, !!opts.first),
      shelf: [null, null, null, null, null, null, null, null], spots: TUNE.spotsTop, basket: [], nextUid: 1,
      nails: [null, null, null], nailsOpen: nailsOpenFor(1), offer: null, offered: [],
      built: { brett: false, huehner: false, bienen: false, baenkli: false, wegweiser: false, kuh: false },
      kuhOffered: false, kuhArriving: false, kuhArrivedDay: 0, drawings: 0, debt: 0, cash: TUNE.startCash, log: []
    };
    refill(st);
    return st;
  }

  function offerFor(st) {
    if (st.first && st.day === TUNE.offerDays[0]) return TUNE.firstOffer.slice();
    var hung = st.nails.filter(Boolean), pool = SIGN_IDS.filter(function (s) { return !has(hung, s) && !has(st.offered, s); });
    pool.sort();
    var r = rng(st.seed, 'notes' + st.day);
    shuffle(pool, r);
    if (pool.length < 2) {   // all seen: refill from offered-but-not-hung (newest last)
      var back = SIGN_IDS.filter(function (s) { return !has(hung, s) && !has(pool, s); }).sort();
      shuffle(back, r);
      pool = pool.concat(back);
    }
    return pool.slice(0, 2);
  }

  // ------------------------------------------------------------------ actions
  function fail(st, why) { return { state: st, events: [], ok: false, why: why }; }
  function where(loc) { return loc.basket !== undefined ? { basket: loc.basket } : { spot: loc.spot }; }

  function apply(st, a, opts) {
    var quiet = !!(opts && opts.quiet), T = TUNE;
    if (!a || typeof a.t !== 'string') return fail(st, 'phase');
    var s, ev = quiet ? null : [], i, j;
    switch (a.t) {
      case 'place': {
        if (st.phase !== 'morning') return fail(st, 'phase');
        var fr = a.from || {}, to = a.to || {};
        if (to.basket) {
          if (fr.spot === undefined) return fail(st, 'spot');
          i = fr.spot;
          if (!(i >= 0 && i < st.spots) || !st.shelf[i]) return fail(st, 'spot');
          if (st.basket.length >= T.basketCap) return fail(st, 'full');
          s = clone(st); var itb = s.shelf[i]; s.shelf[i] = null; s.basket.push(itb);
          if (ev) ev.push({ type: 'placed', uid: itb.uid, from: { spot: i }, to: { basket: s.basket.length - 1 } });
        } else {
          j = to.spot;
          if (!(j >= 0 && j < st.spots && (j | 0) === j)) return fail(st, 'spot');
          if (fr.basket !== undefined) {
            i = fr.basket;
            if (!(i >= 0 && i < st.basket.length && (i | 0) === i)) return fail(st, 'spot');
            s = clone(st); var it = s.basket[i], old = s.shelf[j];
            s.shelf[j] = it;
            if (old) s.basket[i] = old; else s.basket.splice(i, 1);
            if (ev) ev.push({ type: 'placed', uid: it.uid, from: { basket: i }, to: { spot: j }, swappedUid: old ? old.uid : undefined });
          } else if (fr.spot !== undefined) {
            i = fr.spot;
            if (!(i >= 0 && i < st.spots) || !st.shelf[i] || i === j) return fail(st, 'spot');
            s = clone(st); var a1 = s.shelf[i], b1 = s.shelf[j];
            s.shelf[j] = a1; s.shelf[i] = b1;
            if (ev) ev.push({ type: 'placed', uid: a1.uid, from: { spot: i }, to: { spot: j }, swappedUid: b1 ? b1.uid : undefined });
          } else return fail(st, 'spot');
        }
        return { state: s, events: ev || [], ok: true };
      }
      case 'tag': {
        if (st.phase !== 'morning') return fail(st, 'phase');
        i = a.spot;
        if (!(i >= 0 && i < st.spots) || !st.shelf[i] || !(a.level === 0 || a.level === 1 || a.level === 2)) return fail(st, 'spot');
        s = clone(st); var ot = s.shelf[i];
        s.shelf[i] = { uid: ot.uid, good: ot.good, level: a.level };
        if (ev) ev.push({ type: 'tagged', spot: i, uid: ot.uid, level: a.level, price: price(s, s.shelf[i]), before: price(s, ot) });
        return { state: s, events: ev || [], ok: true };
      }
      case 'close': {
        if (st.phase !== 'morning') return fail(st, 'phase');
        s = clone(st);
        if (ev) ev.push({ type: 'shut', day: s.day });
        var r = resolveDay(st, st.shelf, ev);
        s.shelf = r.shelf; s.nextUid = r.nextUid; s.drawings = r.drawings;
        // dusk
        if (ev) ev.push({ type: 'dusk', expected: r.expected });
        for (i = 0; i < s.shelf.length; i++) if (s.shelf[i] && T.perishable[s.shelf[i].good]) {
          if (ev) ev.push({ type: 'spoil', where: 'shelf', spot: i, uid: s.shelf[i].uid, good: s.shelf[i].good });
          s.shelf[i] = null;
        }
        var keep = [];
        for (i = 0; i < s.basket.length; i++) {
          if (T.perishable[s.basket[i].good]) { if (ev) ev.push({ type: 'spoil', where: 'basket', uid: s.basket[i].uid, good: s.basket[i].good }); }
          else keep.push(s.basket[i]);
        }
        s.basket = keep;
        // the box
        var cash = s.cash, paid = 0, ln = 0;
        function coin(o) {
          var cb = cash; if (o.kind !== 'change') { cash += o.amount; paid += o.amount; }
          if (ev) {
            var e = { type: 'coin', line: ln, who: o.who };
            if (o.n !== undefined) e.n = o.n;
            if (o.good !== undefined) e.good = o.good;
            e.amount = o.amount; e.kind = o.kind;
            if (o.sign) e.sign = o.sign;
            if (o.spot !== undefined) e.spot = o.spot;
            if (o.chilbi) e.chilbi = true;
            if (o.missing !== undefined) e.missing = o.missing;
            e.cashBefore = cb; e.cashAfter = cash;
            ev.push(e);
          }
          ln++;
        }
        var debtPaid = st.debt;
        if (debtPaid > 0) coin({ who: 'velo', amount: debtPaid, kind: 'debt' });
        for (i = 0; i < r.lines.length; i++) coin(r.lines[i]);
        if (r.wechsel) coin({ who: 'stranger', amount: T.wechselFloat, kind: 'change', sign: 'wechsel' });
        if (ev) {
          if (debtPaid > 0) ev.push({ type: 'boxnote', from: 'velo', text: NOTES.veloDebt });
          for (i = 0; i < r.notes.length; i++) ev.push({ type: 'boxnote', from: r.notes[i].from, text: r.notes[i].text });
        }
        s.cash = cash; s.debt = r.debtNew;
        s.log.push({ day: s.day, expected: r.expected, paid: paid, built: [] });
        if (ev) ev.push({ type: 'daytotal', day: s.day, paid: paid, expected: r.expected, cash: s.cash });
        s.phase = 'evening';
        if (has(T.offerDays, s.day) && s.day < T.days) {
          s.offer = offerFor(s);
          s.offer.forEach(function (x) { if (!has(s.offered, x)) s.offered.push(x); });
          if (ev) ev.push({ type: 'offer', signs: s.offer.slice() });
        }
        if (!s.kuhOffered && s.cash >= T.kuhOfferCash && s.day < T.days && !s.built.kuh) {
          s.kuhOffered = true;
          if (ev) ev.push({ type: 'kuhoffer', cost: T.cost.kuh });
        }
        return { state: s, events: ev || [], ok: true };
      }
      case 'note': {
        if (st.phase !== 'evening' || !st.offer) return fail(st, 'phase');
        if (!(a.pick === 0 || a.pick === 1)) return fail(st, 'nail');
        var k = a.nail;
        if (!(k >= 0 && k < st.nailsOpen && (k | 0) === k)) return fail(st, 'nail');
        s = clone(st); var sign = s.offer[a.pick], rep = s.nails[k];
        if (rep === sign) return fail(st, 'nail');
        var dup = s.nails.indexOf(sign);
        if (dup >= 0) return fail(st, 'nail');
        s.nails[k] = sign; s.offer = null;
        if (ev) { var he = { type: 'hung', sign: sign, nail: k }; if (rep) he.replaced = rep; ev.push(he); }
        return { state: s, events: ev || [], ok: true };
      }
      case 'build': {
        if (st.phase !== 'evening' || st.day >= T.days) return fail(st, 'phase');
        var id = a.id;
        if (!BUILDS[id]) return fail(st, 'phase');
        if (st.built[id]) return fail(st, 'built');
        if (id === 'kuh' && !st.kuhOffered) return fail(st, 'cash');
        if (st.cash < T.cost[id]) return fail(st, 'cash');
        s = clone(st); s.cash -= T.cost[id]; s.built[id] = true;
        var lg = s.log[s.log.length - 1];
        if (lg) { lg = s.log[s.log.length - 1] = Object.assign({}, lg, { built: lg.built.concat([id]) }); }
        if (id === 'kuh') s.kuhArriving = true;
        if (ev) ev.push({ type: 'built', id: id, cost: T.cost[id], cashAfter: s.cash });
        return { state: s, events: ev || [], ok: true };
      }
      case 'next': {
        if (st.phase !== 'evening') return fail(st, 'phase');
        s = clone(st); s.offer = null;
        if (s.day >= T.days) {
          s.phase = 'end';
          if (ev) ev.push({ type: 'summer', total: s.cash, days: s.log.map(function (l) { return l.paid; }), par: T.par, unpaidDebt: s.debt });
          return { state: s, events: ev || [], ok: true };
        }
        s.day++; s.phase = 'morning'; s.nailsOpen = nailsOpenFor(s.day);
        if (s.built.brett) s.spots = T.spotsAll;
        if (s.kuhArriving) {
          s.kuhArriving = false; s.kuhArrivedDay = s.day;
          if (ev) ev.push({ type: 'heli', cow: 'wanda', tag: WANDA_TAG });
        }
        var rf = refill(s);
        if (ev) {
          var c = s.cal[s.day - 1];
          ev.push({ type: 'dawn', day: s.day, weekday: c.weekday, kind: c.kind, slip: slipFor(s, s.day), added: rf.added.slice() });
          for (var g in rf.over) ev.push({ type: 'overflow', good: g, n: rf.over[g] });
        }
        return { state: s, events: ev || [], ok: true };
      }
    }
    return fail(st, 'phase');
  }

  function legal(st) {
    var out = [], i, j, lv;
    if (st.phase === 'morning') {
      for (i = 0; i < st.basket.length; i++) for (j = 0; j < st.spots; j++) out.push({ t: 'place', from: { basket: i }, to: { spot: j } });
      for (i = 0; i < st.spots; i++) if (st.shelf[i]) {
        for (j = 0; j < st.spots; j++) if (j !== i) out.push({ t: 'place', from: { spot: i }, to: { spot: j } });
        if (st.basket.length < TUNE.basketCap) out.push({ t: 'place', from: { spot: i }, to: { basket: true } });
        for (lv = 0; lv < 3; lv++) if (lv !== st.shelf[i].level) out.push({ t: 'tag', spot: i, level: lv });
      }
      out.push({ t: 'close' });
    } else if (st.phase === 'evening') {
      if (st.offer) for (i = 0; i < 2; i++) for (j = 0; j < st.nailsOpen; j++)
        if (st.nails[j] !== st.offer[i] && st.nails.indexOf(st.offer[i]) < 0) out.push({ t: 'note', pick: i, nail: j });
      if (st.day < TUNE.days) for (i = 0; i < BUILD_IDS.length; i++) {
        var b = BUILD_IDS[i];
        if (!st.built[b] && st.cash >= TUNE.cost[b] && (b !== 'kuh' || st.kuhOffered)) out.push({ t: 'build', id: b });
      }
      out.push({ t: 'next' });
    }
    return out;
  }

  function score(st) { return st.cash; }

  var API = {
    TUNE: TUNE, GOODS: GOODS, GOOD_IDS: GOOD_IDS, VISITORS: VISITORS, VISIT_ORDER: VISIT_ORDER,
    SIGNS: SIGNS, SIGN_IDS: SIGN_IDS, BUILDS: BUILDS, BUILD_IDS: BUILD_IDS, NOTES: NOTES, WANDA_TAG: WANDA_TAG,
    newRun: newRun, today: today, legal: legal, price: price, score: score, apply: apply,
    retune: buildContent,                 // regenerate GOODS/SIGNS/BUILDS text after changing TUNE
    // internals for tests and the sim (same code paths as apply)
    _evalDay: evalDay, _slip: slipFor, _rng: rng, _hash: hash, _shuffle: shuffle, _clone: clone, _coins: coins
  };
  if (root) root.KRules = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
