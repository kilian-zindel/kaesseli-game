/* Kässeli client: js/text.js
 * Owns: every UI string in both languages (bible v5 §G). German is the original; English keeps the Swiss names. No em dashes.
 * Exports (shared classic-script scope): T(key, ...args) LANG() setLang(l) GOODN(good) BOARDN(good)
 * Consumes events: none
 */
'use strict';
const TXT = {
  de: {
    // goods
    g_milch: 'Milch', g_mutschli: 'Mutschli', g_jung: 'jung', g_halbhart: 'halb', g_alt: 'alt', g_berg: 'Bergkäse', g_reift: 'reift',
    b_berg: 'Berg',
    // alp
    kessiFull: 'Kessi voll für heute', needN: n => n + ' Kannen', kellerFull: 'Keller voll', shelfFull: 'Gestell voll', locked: 'Keller 3 nötig',
    mutschli: 'Mutschli', laib: 'Laib', berg: 'Bergkäse', oneCan: '1 Kanne', nCans: n => n + ' Kannen',
    morgen: 'morgen', reift: 'reift', alt: 'alt', keller: 'Keller', toHut: 'Hütte', toAlp: 'Alp', wagonEmpty: 'Wagen leer',
    // hut
    tag: 'TAG', sunday: 'SONNTAG +2', rain: 'REGEN -2', tomorrow: 'MORGEN', normal: 'NORMAL', lastDay: 'LETZTER TAG',
    gestern: 'gestern', notNow: 'erst am Morgen',
    // log
    sour: ['Milch sauer', 'Milch sauer'], back: ['Laib zurück in den Keller', 'Laibe zurück in den Keller'], kitchen: ['Mutschli in die Küche', 'Mutschli in die Küche'],
    spilled: ['Kanne verschüttet', 'Kannen verschüttet'], kept: ['bleibt kühl über Nacht', 'bleiben kühl über Nacht'], unsold: ['blieb liegen', 'blieben liegen'],
    // slip
    night: 'GUTE NACHT >', alpabzug: 'ALPABZUG >', again: 'NOCHMAL >', dayDone: d => 'TAG ' + d + ' FERTIG',
    // orders
    until: d => 'bis Tag ' + d, pays: m => 'bezahlt ' + m, newOrder: 'neue Bestellung',
    // upgrades
    up_kessi2: 'Kamin', up_kessi3: 'Holz, Kessi gross', up_keller: 'Keller', up_weide: 'Weide', up_brett: 'Unteres Brett', up_kuehl: 'Kühlschrank',
    up_schild2: 'Hofladen-Schild', up_schild3: 'Wegweiser', up_kessiB: 'Zweiter Kessi', weideFull: 'Weide voll', needKessi3: 'erst Kessi gross', more: 'Ausbau',
    cowTomorrow: n => n + ', morgen',
    // notes (Gion's pencil)
    atti1: 'Ätti schaffte 400.- in einem Sommer.', atti2: 'Schaffst du mehr?', attiMark: m => 'Ätti schaffte ' + m + ' in einem Sommer.',
    noteUp: 'Hinauf zur Alp.', noteAlp1: 'Milch in den Kessi', noteAlp2: 'oder auf den Wagen.', noteHut1: 'Vom Wagen ins Gestell,', noteHut2: 'dann das Schild umdrehen.',
    // end
    alpabzugT: 'Alpabzug', kasse: 'Kasse', kellerN: n => 'Keller, ' + n + (n === 1 ? ' Laib' : ' Laibe'), sommer: 'Sommer', best: m => 'Bestes ' + m,
    attiM: m => 'Ätti ' + m, nextSummer: 'nächsten Sommer', newMark: 'neue Marke',
    // title
    titleMark: (m, b) => 'ÄTTI: ' + m + (b ? '  DEIN BESTES: ' + b : ''), tap: 'tippen'
  },
  en: {
    g_milch: 'Milk', g_mutschli: 'Mutschli', g_jung: 'young', g_halbhart: 'half', g_alt: 'old', g_berg: 'Bergkäse', g_reift: 'ripening',
    b_berg: 'Berg',
    kessiFull: 'Kessi full for today', needN: n => n + ' cans', kellerFull: 'cellar full', shelfFull: 'shelf full', locked: 'needs Keller 3',
    mutschli: 'Mutschli', laib: 'Wheel', berg: 'Bergkäse', oneCan: '1 can', nCans: n => n + ' cans',
    morgen: 'tomorrow', reift: 'ripening', alt: 'old', keller: 'Keller', toHut: 'Hut', toAlp: 'Alp', wagonEmpty: 'wagon empty',
    tag: 'DAY', sunday: 'SUNDAY +2', rain: 'RAIN -2', tomorrow: 'TOMORROW', normal: 'NORMAL', lastDay: 'LAST DAY',
    gestern: 'yesterday', notNow: 'only in the morning',
    sour: ['milk soured', 'milk soured'], back: ['wheel back to the cellar', 'wheels back to the cellar'], kitchen: ['Mutschli to the kitchen', 'Mutschli to the kitchen'],
    spilled: ['can spilled', 'cans spilled'], kept: ['kept cool overnight', 'kept cool overnight'], unsold: ['left over', 'left over'],
    night: 'GOOD NIGHT >', alpabzug: 'ALPABZUG >', again: 'AGAIN >', dayDone: d => 'DAY ' + d + ' DONE',
    until: d => 'by day ' + d, pays: m => 'pays ' + m, newOrder: 'new order',
    up_kessi2: 'Chimney', up_kessi3: 'Wood, big Kessi', up_keller: 'Keller', up_weide: 'Pasture', up_brett: 'Lower shelf', up_kuehl: 'Cool box',
    up_schild2: 'Hofladen sign', up_schild3: 'Road sign', up_kessiB: 'Second Kessi', weideFull: 'pasture full', needKessi3: 'big Kessi first', more: 'more',
    cowTomorrow: n => n + ', tomorrow',
    atti1: 'Ätti made 400.- in one summer.', atti2: 'Can you make more?', attiMark: m => 'Ätti made ' + m + ' in one summer.',
    noteUp: 'Up to the alp.', noteAlp1: 'Milk into the Kessi', noteAlp2: 'or onto the wagon.', noteHut1: 'From the wagon to the shelf,', noteHut2: 'then flip the sign.',
    alpabzugT: 'Alpabzug', kasse: 'Cash', kellerN: n => 'Cellar, ' + n + (n === 1 ? ' wheel' : ' wheels'), sommer: 'Summer', best: m => 'Best ' + m,
    attiM: m => 'Ätti ' + m, nextSummer: 'next summer', newMark: 'new mark',
    titleMark: (m, b) => 'ÄTTI: ' + m + (b ? '  YOUR BEST: ' + b : ''), tap: 'tap'
  }
};
function LANG() { return S.profile && S.profile.lang === 'en' ? 'en' : 'de'; }
function setLang(l) { S.profile.lang = l === 'en' ? 'en' : 'de'; saveProfile(); }
function T(key, ...a) {
  const v = TXT[LANG()][key] != null ? TXT[LANG()][key] : TXT.de[key];
  if (v == null) { console.warn('T: missing', key); return key; }
  return typeof v === 'function' ? v(...a) : v;
}
const GOODN = g => T('g_' + g);
const BOARDN = g => g === 'berg' ? T('b_berg') : T('g_' + g);
