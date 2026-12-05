/* Kässeli client: js/text.js
 * Owns: every UI string in both languages (bible v5 §G). German is the original; English keeps the Swiss names. No em dashes.
 * Exports (shared classic-script scope): T(key, ...args) LANG() setLang(l) GOODN(good) BOARDN(good) BUYERN(buyer)
 * Consumes events: none
 */
'use strict';
const TXT = {
  de: {
    // goods
    g_milch: 'Milch', g_mutschli: 'Mutschli', g_jung: 'jung', g_halbhart: 'halb', g_alt: 'alt', g_berg: 'Bergkäse', g_reift: 'reift',
    b_berg: 'Berg', g_zopf: 'Zopf', g_waehe: 'Apfelwähe', g_ei: 'Ei', g_apfel: 'Apfel', g_eier: 'Eier', nestFull: 'voll', attiBox: 'Kasse',
    attiAte: ['Danke. Der ist süss.', 'Den hab ich gebraucht.', 'Fast so gut wie Käse.', 'Ein Apfel am Tag. Sagt meine Frau.', 'Du verwöhnst mich.'],
    // v8 garden: the oven's buy, the learner's notes on a tap (bible-v8 §H, §J), the name board
    up_ofen: 'Milch + Ei: Zopf', ofen: 'Ofen', huhn: 'Huhn', oNoMilk: 'Keine Milch', oNoEgg: 'Keine Eier', oNoApple: ['Keine Äpfel:', 'schüttel den Baum'], oNoAppleYet: 'Noch keine Äpfel',
    hofladen: 'HOFLADEN', a_ofen: 'Milch und Ei gibt einen Zopf.',
    // v8 half 2: Ätti's garden hints, once, when each first matters (garden.js gardenHints)
    h_oven: 'Tipp den Ofen. Milch und Ei kommen rein.', h_hens: 'Der Ofen will Eier. Kauf ein Huhn.', h_egg: 'Das erste Ei. Es hält fünf Tage.', h_bake: 'Jetzt such aus, was gebacken wird.',
    h_tree: 'Der Baum ist schwer. Schüttel ihn.', h_tart: 'Mit einem Apfel geht auch eine Wähe.',
    // alp
    kessiFull: 'Kessi voll für heute', needN: n => n + ' Kannen', kellerFull: 'Keller voll', shelfFull: 'Gestell voll', locked: 'Keller 2 nötig',
    mutschli: 'Mutschli', laib: 'Laib', berg: 'Bergkäse', oneCan: '1 Kanne', nCans: n => n + ' Kannen',
    morgen: 'morgen', reift: 'reift', alt: 'alt', keller: 'Keller', toHut: 'Hütte', toAlp: 'Alp', wagonEmpty: 'Wagen leer',
    // hut
    tag: 'TAG', sunday: 'SONNTAG +2', rain: 'REGEN -2', tomorrow: 'MORGEN', normal: 'NORMAL', lastDay: 'LETZTER TAG',
    gestern: 'gestern', notNow: 'erst am Morgen',
    // log
    sour: ['Milch sauer', 'Milch sauer'], back: ['Laib zurück in den Keller', 'Laibe zurück in den Keller'], kitchen: ['Mutschli in die Küche', 'Mutschli in die Küche'],
    spilled: ['Kanne verschüttet', 'Kannen verschüttet'], kitchenBake: ['Gebäck in die Küche', 'Gebäck in die Küche'], kitchenEgg: ['Korb Eier in die Küche', 'Körbe Eier in die Küche'], unsold: ['blieb liegen', 'blieben liegen'],
    // slip
    night: 'GUTE NACHT >', alpabzug: 'ALPABZUG >', again: 'NOCHMAL >', dayDone: d => 'TAG ' + d + ' FERTIG',
    // orders
    until: d => 'bis Tag ' + d, dueShort: d => 'bis ' + d, pays: m => 'bezahlt ' + m, newOrder: 'neue Bestellung', orderLate: 'verpasst',
    // upgrades
    up_kessi2: 'Kamin', up_kessi3: 'Holz, Kessi gross', up_keller: 'Keller', up_weide: 'Weide',
    up_kessiB: 'Zweiter Kessi', weideFull: 'Weide voll', needKessi3: 'erst Kessi gross', more: 'Ausbau',
    cowTomorrow: n => n + ', morgen',
    // notes (Gion's pencil)
    atti1: () => 'Ätti schaffte ' + money(E.TUNE.stars[0]) + ' in einem Sommer.', atti2: 'Schaffst du mehr?', attiMark: m => 'Ätti schaffte ' + m + ' in einem Sommer.',
    noteUp: 'Hinauf zur Alp.', noteAlp1: 'Milch in den Kessi', noteAlp2: 'oder auf den Wagen.', noteHut1: 'Vom Wagen ins Gestell,', noteHut2: 'dann das Schild umdrehen.',
    // end
    alpabzugT: 'Alpabzug', kasse: 'Kasse', kellerN: n => 'Keller, ' + n + (n === 1 ? ' Laib' : ' Laibe'), sommer: 'Sommer', best: m => 'Bestes ' + m,
    attiM: m => 'Ätti ' + m, nextSummer: 'nächsten Sommer', newMark: 'neue Marke',
    // title
    titleMark: (m, b) => 'ÄTTI: ' + m + (b ? '  DEIN BESTES: ' + b : ''), tap: 'tippen',
    // v6
    anleitung: 'Anleitung', skip: 'Überspringen', noMilk: 'heute nichts', hungry: 'hungrig', heuLeft: n => 'Heu: ' + n + (n === 1 ? ' Ballen übrig' : ' Ballen übrig'), up_heu: 'Heu, 1 Ballen', heuStack: n => n + ' Ballen', heuFull: 'Heuboden voll',
    kellerVoll: ['Laib bleibt auf dem Wagen, Keller voll', 'Laibe bleiben auf dem Wagen, Keller voll'],
    heu: (n, m) => 'Heu ' + n + (n === 1 ? ' Kuh -' : ' Kühe -') + m, heuShort: m => 'nur ' + m + ' in der Kasse', cowGoes: n => n + ' geht morgen.',
    cowGone1: n => n + ' ist gegangen.', cowGone2: 'Es fehlte das Heu.',
    einkommen: 'Einkommen', hof: 'Hof', geld: 'Geld', hofTotal: 'Hof total', zusammen: 'Zusammen', punkte: 'Punkte', fillLine: (a, b, p) => 'Bestellungen ' + a + '/' + b + ' = ' + p + '%', nextStars: (n, s) => 'Noch ' + n + ' bis ' + s + (s === 1 ? ' Stern' : ' Sterne'), ruf: p => 'Ruf ' + p + '% x3', ordersFilled: (a, b) => 'Bestellungen erfüllt ' + a + ' / ' + b,
    kessiRate: n => 'Kessi-Leistung ' + n + ' Kannen / Tag', shake: 'Ätti schüttelt den Kopf.', close1: m => 'Fast. Ätti wartet auf ' + m + '.-',
    star1: 'Ätti nickt.', star2: 'Ätti lacht.', star3: 'Ätti zieht den Hut.',
    tips: ['Sonntags kommen mehr Leute.', 'Milch und Ei gibt einen Zopf.', 'Stammkunden zahlen mehr.', 'Mit einem Apfel wird es eine Wähe.',
      'Heu wird im August teurer.', 'Bergkäse braucht vier Tage.', 'Alter Käse zahlt am meisten.', 'Bei Regen kommen weniger.',
      'Eine Kuh gibt null bis zwei Kannen.', 'Mutschli halten zwei Tage.', 'Tipp die Kuh an.', 'Der Wagen fährt, wenn man ihn antippt.',
      'Ätti weiss mehr, als er sagt.', 'Ein voller Keller ist ein guter Keller.', 'Bestellungen stapeln sich im August.'],
    // tutorial (Ätti speaks; at most two short lines)
    t_up: ['Rauf zur Alp.', 'Die Kühe warten.'], t_kessi: ['Milch in den Kessi.', 'Ein Tipp, eine Kanne.'], t_mutschli: ['1 Kanne = 1 Mutschli.', 'Ein Tipp, ein Mutschli.'],
    t_load: ['Antippen lädt auf den Wagen.', 'Meine 2 Mutschli von gestern auch.'], t_wagon: ['Tipp den Wagen.', 'Er fährt zur Hütte.'],
    t_shelf: ['Ware ins Regal.', 'Tippen: eins. Ziehen: alle.'], t_sign: ['Dreh das Schild um.', 'Verkauft wird, was im Regal liegt.'], t_day: ['Jeder Verkauf zahlt weniger.', 'Die Tafel zeigt es.'], t_box: ['Das ist die Kasse.', 'Tipp sie an.'], t_cow: ['Am Abend kannst du einkaufen.', 'Kauf eine Kuh.'], t_greet: ['Allegra! Willkommen auf meiner Alp.', 'Ich zeig dir, wie es geht.'], t_morning: ['Guten Morgen.', 'Am Morgen füllst du den Laden.'],
    t_order: ['Eine Bestellung!', 'Tipp irgendwo.'], t_row: ['Die Bestellung oben will 2 Mutschli.', 'Lad sie auf den Wagen.'], t_laib: ['2 Kannen = 1 Laib.', 'Er reift im Keller.'], t_load2: ['Die Mutschli und die Milch', 'auf den Wagen.'],
    t_fill: ['Tipp die Bestellung links.', 'Ein Tipp, ein Stück.'], t_alt: ['Die Bestellung will den Laib.', 'Tipp ihn im Keller an.'], t_shelf2: ['Der Rest ins Regal.'], t_free: ['Mach, was du willst.', 'Dann zur Hütte.'],
    t_done: ['Erledigt!'], t_kessi2: ['Ein grösserer Kessi.', 'Die Bestellung zahlt ihn.'], t_end: () => ['Ätti schaffte ' + money(E.TUNE.stars[0]) + ' in einem Sommer.', 'Schaffst du mehr?'],
    t_night: ['Gute Nacht.', 'Milch wird über Nacht sauer.'], t_hay: ['Kühe brauchen Heu.', 'Kauf 3 Ballen.'], t_hay3: ['Heu für heute Nacht.', 'Ziehen kauft genug.'],
    t_kessi3: ['Wieder Milch in den Kessi.'], t_make3: ['Mutschli oder Laib?', 'Du entscheidest.'], t_load3: ['Die Milch auf den Wagen.', 'Sonst wird sie sauer.'],
    // Ätti on the farm (tap him)
    a_tips: ['Ein Ballen Heu pro Kuh und Nacht.', 'Ein Laib im Keller wird jeden Tag besser.', 'Bergkäse ab Keller 2.', 'Die Tafel kennt die Preise.',
      'Am Sonntag kommt das Dorf.', 'Die Weide hat Platz für ' + E.TUNE.meadow[E.TUNE.meadow.length - 1] + ' Kühe.', 'Stammkunden geben ein Häkchen mehr.', 'Ein grösserer Kessi, mehr Käse.', 'Frank jagt wieder Mäuse.', 'Mit einem Apfel wird es eine Wähe.', 'Eier halten fünf Tage.', 'Schüttel den Baum, wenn er voll ist.'],
    a_due: (b, g) => b + ' wartet auf ' + g + '.', a_dueToday: 'Heute ist Schluss.', a_dueTomorrow: 'Morgen ist Schluss.',
    a_heu: (m) => 'Heu heute Abend: ' + m + '.', a_kellerFull: 'Der Keller ist voll. Verkauf einen Laib.', a_kessi: 'Der Kessi ist noch nicht voll.',
    a_shelf: 'Das Regal ist leer.', signClosed: 'GESCHLOSSEN', signOpen: 'OFFEN', a_hay: n => 'Heu fehlt für heute Nacht: ' + n + ' Ballen.', a_hungry: n => n + ' ist hungrig. Kauf Heu.', a_cans: 'Die Milch wird sonst sauer.'
  },
  en: {
    g_milch: 'Milk', g_mutschli: 'Mutschli', g_jung: 'young', g_halbhart: 'half', g_alt: 'old', g_berg: 'Alpine', g_reift: 'ripening',
    b_berg: 'Alpine', g_zopf: 'Zopf', g_waehe: 'Apple tart', g_ei: 'Egg', g_apfel: 'Apple', g_eier: 'Eggs', nestFull: 'full', attiBox: 'cash box',
    attiAte: ['Thanks. A sweet one.', 'I needed that.', 'Almost as good as cheese.', 'An apple a day. My wife says so.', 'You spoil me.'],
    up_ofen: 'Milk + egg: Zopf', ofen: 'Oven', huhn: 'Hen', oNoMilk: 'No milk', oNoEgg: 'No eggs yet', oNoApple: ['No apples:', 'shake the tree'], oNoAppleYet: 'No apples yet',
    hofladen: 'FARM SHOP', a_ofen: 'Milk and an egg make a Zopf.',
    h_oven: 'Tap the oven. Milk and an egg go in.', h_hens: 'The oven wants eggs. Get a hen.', h_egg: 'The first egg. It keeps five days.', h_bake: 'Now pick what to bake.',
    h_tree: 'The tree is heavy. Give it a shake.', h_tart: 'With an apple in, you can bake a tart.',
    kessiFull: 'Kessi full for today', needN: n => n + ' cans', kellerFull: 'cellar full', shelfFull: 'shelf full', locked: 'needs Keller 2',
    mutschli: 'Mutschli', laib: 'Wheel', berg: 'Alpine', oneCan: '1 can', nCans: n => n + ' cans',
    morgen: 'tomorrow', reift: 'ripening', alt: 'old', keller: 'Keller', toHut: 'Hut', toAlp: 'Alp', wagonEmpty: 'wagon empty',
    tag: 'DAY', sunday: 'SUNDAY +2', rain: 'RAIN -2', tomorrow: 'TOMORROW', normal: 'NORMAL', lastDay: 'LAST DAY',
    gestern: 'yesterday', notNow: 'only in the morning',
    sour: ['milk soured', 'milk soured'], back: ['wheel back to the cellar', 'wheels back to the cellar'], kitchen: ['Mutschli to the kitchen', 'Mutschli to the kitchen'],
    spilled: ['can spilled', 'cans spilled'], kitchenBake: ['bake to the kitchen', 'bakes to the kitchen'], kitchenEgg: ['basket of eggs to the kitchen', 'baskets of eggs to the kitchen'], unsold: ['left over', 'left over'],
    night: 'GOOD NIGHT >', alpabzug: 'DOWN THE ALP >', again: 'AGAIN >', dayDone: d => 'DAY ' + d + ' DONE',
    until: d => 'by day ' + d, dueShort: d => 'by ' + d, pays: m => 'pays ' + m, newOrder: 'new order', orderLate: 'missed',
    up_kessi2: 'Chimney', up_kessi3: 'Wood, big Kessi', up_keller: 'Keller', up_weide: 'Pasture',
    up_kessiB: 'Second Kessi', weideFull: 'pasture full', needKessi3: 'big Kessi first', more: 'more',
    cowTomorrow: n => n + ', tomorrow',
    atti1: () => 'Ätti made ' + money(E.TUNE.stars[0]) + ' in one summer.', atti2: 'Can you make more?', attiMark: m => 'Ätti made ' + m + ' in one summer.',
    noteUp: 'Up to the alp.', noteAlp1: 'Milk into the Kessi', noteAlp2: 'or onto the wagon.', noteHut1: 'From the wagon to the shelf,', noteHut2: 'then flip the sign.',
    alpabzugT: 'Down the alp', kasse: 'Cash', kellerN: n => 'Keller, ' + n + (n === 1 ? ' wheel' : ' wheels'), sommer: 'Summer', best: m => 'Best ' + m,
    attiM: m => 'Ätti ' + m, nextSummer: 'next summer', newMark: 'new mark',
    titleMark: (m, b) => 'ÄTTI: ' + m + (b ? '  YOUR BEST: ' + b : ''), tap: 'tap',
    anleitung: 'How to play', skip: 'Skip', noMilk: 'none today', hungry: 'hungry', heuLeft: n => 'Hay: ' + n + (n === 1 ? ' bale left' : ' bales left'), up_heu: 'Hay, 1 bale', heuStack: n => n + (n === 1 ? ' bale' : ' bales'), heuFull: 'hayloft full',
    kellerVoll: ['wheel stays on the wagon, cellar full', 'wheels stay on the wagon, cellar full'],
    heu: (n, m) => 'Hay ' + n + (n === 1 ? ' cow -' : ' cows -') + m, heuShort: m => 'only ' + m + ' in the tin', cowGoes: n => n + ' leaves tomorrow.',
    cowGone1: n => n + ' has left.', cowGone2: 'There was no hay.',
    einkommen: 'Income', hof: 'Farm', geld: 'Money', hofTotal: 'Farm total', zusammen: 'Together', punkte: 'Points', fillLine: (a, b, p) => 'Orders ' + a + '/' + b + ' = ' + p + '%', nextStars: (n, s) => n + ' more for ' + s + (s === 1 ? ' star' : ' stars'), ruf: p => 'Trust ' + p + '% x3', ordersFilled: (a, b) => 'Orders filled ' + a + ' / ' + b,
    kessiRate: n => 'Kessi ' + n + ' cans / day', shake: 'Ätti shakes his head.', close1: m => 'Close. Ätti waits for ' + m + '.-',
    star1: 'Ätti nods.', star2: 'Ätti laughs.', star3: 'Ätti raises his hat.',
    tips: ['More people come on Sundays.', 'Milk and an egg make a Zopf.', 'Regulars pay more.', "Add an apple and it's a tart.",
      'Hay gets dearer in August.', 'Alpine cheese needs four days.', 'Old cheese pays the most.', 'Fewer people come in the rain.',
      'A cow gives zero to two cans.', 'Mutschli keep two days.', 'Tap a cow.', 'Tap the wagon and it goes.',
      'Ätti knows more than he says.', 'A full cellar is a good cellar.', 'Orders pile up in August.'],
    t_up: ['Up to the alp.', 'The cows are waiting.'], t_kessi: ['Milk into the Kessi.', 'One tap, one can.'], t_mutschli: ['1 can = 1 Mutschli.', 'One tap, one Mutschli.'],
    t_load: ['A tap loads the wagon.', 'My 2 Mutschli from yesterday too.'], t_wagon: ['Tap the wagon.', 'It rolls down to the hut.'],
    t_shelf: ['Goods onto the shelf.', 'Tap: one. Drag: all.'], t_sign: ['Flip the sign.', 'What is on the shelf sells.'], t_day: ['Every sale pays less.', 'The board shows it.'], t_box: ['This is the cash box.', 'Tap it.'], t_cow: ['In the evening you can buy things.', 'Buy a cow.'], t_greet: ['Allegra! Welcome to my alp.', 'I will show you how it goes.'], t_morning: ['Good morning.', 'Stock the store in the morning.'],
    t_order: ['An order!', 'Tap anywhere.'], t_row: ['The order up top wants 2 Mutschli.', 'Load them onto the wagon.'], t_laib: ['2 cans = 1 wheel.', 'It ripens in the cellar.'], t_load2: ['The Mutschli and the milk', 'onto the wagon.'],
    t_fill: ['Tap the order on the left.', 'One tap, one piece.'], t_alt: ['The order wants the wheel.', 'Tap it in the cellar.'], t_shelf2: ['The rest onto the shelf.'], t_free: ['Do as you like.', 'Then down to the hut.'],
    t_done: ['Done!'], t_kessi2: ['A bigger Kessi.', 'The order pays for it.'], t_end: () => ['Ätti made ' + money(E.TUNE.stars[0]) + ' in one summer.', 'Can you make more?'],
    t_night: ['Good night.', 'Milk left out sours overnight.'], t_hay: ['Cows need hay.', 'Buy 3 bales.'], t_hay3: ['Hay for tonight.', 'A drag buys enough.'],
    t_kessi3: ['Milk into the Kessi again.'], t_make3: ['Mutschli or a wheel?', 'Your choice.'], t_load3: ['The milk onto the wagon.', 'Otherwise it sours.'],
    a_tips: ['One bale of hay per cow a night.', 'A wheel in the cellar gets better every day.', 'Alpine cheese from Keller 2.', 'The board knows the prices.',
      'On Sunday the village comes.', 'The pasture has room for ' + E.TUNE.meadow[E.TUNE.meadow.length - 1] + ' cows.', 'Regulars give one more tick.', 'A bigger Kessi, more cheese.', 'Frank is hunting mice again.', "Add an apple and it's a tart.", 'Eggs keep five days.', "Shake the tree when it's full."],
    a_due: (b, g) => b + ' is waiting for ' + g + '.', a_dueToday: 'Today is the last day.', a_dueTomorrow: 'Tomorrow is the last day.',
    a_heu: (m) => 'Hay tonight: ' + m + '.', a_kellerFull: 'The cellar is full. Sell a wheel.', a_kessi: 'The Kessi is not full yet.',
    a_shelf: 'The shelf is empty.', signClosed: 'CLOSED', signOpen: 'OPEN', a_hay: n => 'Not enough hay for tonight: ' + n + ' bales short.', a_hungry: n => n + ' is hungry. Buy hay.', a_cans: 'Otherwise the milk sours.'
  }
};
function LANG() { return S.profile && S.profile.lang === 'de' ? 'de' : 'en'; } // v7.1: English by default; a saved 'de' wins
function setLang(l) { S.profile.lang = l === 'en' ? 'en' : 'de'; saveProfile(); }
function T(key, ...a) {
  const v = TXT[LANG()][key] != null ? TXT[LANG()][key] : TXT.de[key];
  if (v == null) { console.warn('T: missing', key); return key; }
  return typeof v === 'function' ? v(...a) : v;
}
const GOODN = g => T('g_' + g);
// v8 §L: a buyer's name in English: the place and the name stay, the German word for who they are goes ('Familie Caflisch' -> 'the Caflisch family')
const BUYER_EN = { 'Familie Caflisch': 'Caflisch family', 'Pfarrhaus Lantsch': 'Lantsch rectory' };
const BUYERN = b => LANG() === 'en' && BUYER_EN[b] ? BUYER_EN[b] : b;
const BOARDN = g => g === 'berg' ? T('b_berg') : T('g_' + g);
