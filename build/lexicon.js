// Spoken tokens per language. L_x = letter, D_n = digit, P_x = phrase.
// Spelling tables: EN = ICAO/NATO; DE = DIN 5009 (1950 classic); RU = Russian code words
// mapped to Latin letters as used by UA/RA operators; FR / ES = traditional national tables.
const L = (s) => Object.fromEntries('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c, i) => ['L_' + c, s[i]]));
const D = (s) => Object.fromEntries(s.map((w, i) => ['D_' + i, w]));

const lex = {
  en: {
    ...L(['Alfa', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliett', 'Kilo', 'Lima', 'Mike', 'November', 'Oscar', 'Papa', 'Quebec', 'Romeo', 'Sierra', 'Tango', 'Uniform', 'Victor', 'Whiskey', 'X-ray', 'Yankee', 'Zulu']),
    ...D(['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Niner']),
    P_SLASH: 'stroke', P_PORT: 'portable', P_THISIS: 'this is', P_59: 'five nine', P_57: 'five seven', P_55: 'five five',
    P_YOUARE: 'you are', P_NUMBER: 'number', P_LOCATOR: 'locator', P_QSL: 'QSL', P_ROGER: 'roger',
    P_TNX: 'thank you, seventy three', P_TU: 'thanks', P_AGAIN: 'again', P_GOODLUCK: 'good luck',
    P_CORR: 'correction', P_MYCALL: 'my call is', P_QRZ: 'Q R Zed?', P_PSE: 'please', P_YES: 'yes', P_CQ: 'Seek you contest', P_PROV: 'province',
  },
  de: {
    ...L(['Anton', 'Berta', 'Cäsar', 'Dora', 'Emil', 'Friedrich', 'Gustav', 'Heinrich', 'Ida', 'Julius', 'Kaufmann', 'Ludwig', 'Martha', 'Nordpol', 'Otto', 'Paula', 'Quelle', 'Richard', 'Samuel', 'Theodor', 'Ulrich', 'Viktor', 'Wilhelm', 'Xanthippe', 'Ypsilon', 'Zacharias']),
    ...D(['Null', 'Eins', 'Zwo', 'Drei', 'Vier', 'Fünf', 'Sechs', 'Sieben', 'Acht', 'Neun']),
    P_SLASH: 'Strich', P_PORT: 'portabel', P_THISIS: 'hier ist', P_59: 'fünf neun', P_57: 'fünf sieben', P_55: 'fünf fünf',
    P_YOUARE: 'du bist', P_NUMBER: 'Nummer', P_LOCATOR: 'Lokator', P_QSL: 'QSL', P_ROGER: 'Roger',
    P_TNX: 'danke, dreiundsiebzig', P_TU: 'danke', P_AGAIN: 'noch einmal', P_GOODLUCK: 'viel Erfolg',
    P_CORR: 'Korrektur', P_MYCALL: 'mein Rufzeichen', P_QRZ: 'QRZ?', P_PSE: 'bitte', P_YES: 'ja', P_CQ: 'Zeh Kuh Contest',
  },
  ru: {
    ...L(['Анна', 'Борис', 'Цапля', 'Дмитрий', 'Елена', 'Фёдор', 'Григорий', 'Харитон', 'Иван', 'Иван краткий', 'Константин', 'Леонид', 'Михаил', 'Николай', 'Ольга', 'Павел', 'Щука', 'Роман', 'Сергей', 'Татьяна', 'Ульяна', 'Женя', 'Василий', 'Мягкий знак', 'Игрек', 'Зинаида']),
    ...D(['Ноль', 'Один', 'Два', 'Три', 'Четыре', 'Пять', 'Шесть', 'Семь', 'Восемь', 'Девять']),
    P_SLASH: 'дробь', P_PORT: 'портатив', P_THISIS: 'здесь', P_59: 'пять девять', P_57: 'пять семь', P_55: 'пять пять',
    P_YOUARE: 'вам', P_NUMBER: 'номер', P_LOCATOR: 'локатор', P_QSL: 'QSL, принял', P_ROGER: 'принял',
    P_TNX: 'спасибо, семьдесят три', P_TU: 'спасибо', P_AGAIN: 'повторите', P_GOODLUCK: 'удачи',
    P_CORR: 'поправка', P_MYCALL: 'мой позывной', P_QRZ: 'QRZ?', P_PSE: 'пожалуйста', P_YES: 'да', P_CQ: 'Всем, контест',
  },
  // Ukrainian stations: Ukrainian numbers/phrases; letters spelled with ICAO words read by the Ukrainian voice
  uk: {
    ...L(['Альфа', 'Браво', 'Чарлі', 'Дельта', 'Еко', 'Фокстрот', 'Гольф', 'Готель', 'Індія', 'Джульєт', 'Кіло', 'Ліма', 'Майк', 'Новембер', 'Оскар', 'Папа', 'Квебек', 'Ромео', 'Сієра', 'Танго', 'Юніформ', 'Віктор', 'Віскі', 'Ікс-рей', 'Янкі', 'Зулу']),
    ...D(['Нуль', 'Один', 'Два', 'Три', 'Чотири', "П'ять", 'Шість', 'Сім', 'Вісім', "Дев'ять"]),
    P_SLASH: 'дріб', P_PORT: 'портативний', P_THISIS: 'тут', P_59: "п'ять дев'ять", P_57: "п'ять сім", P_55: "п'ять п'ять",
    P_YOUARE: 'вам', P_NUMBER: 'номер', P_LOCATOR: 'локатор', P_QSL: 'QSL, прийняв', P_ROGER: 'прийняв',
    P_TNX: 'дякую, сімдесят три', P_TU: 'дякую', P_AGAIN: 'повторіть', P_GOODLUCK: 'успіхів',
    P_CORR: 'виправлення', P_MYCALL: 'мій позивний', P_QRZ: 'QRZ?', P_PSE: 'будь ласка', P_YES: 'так', P_CQ: 'Всім, контест',
  },
  fr: {
    ...L(['Anatole', 'Berthe', 'Célestin', 'Désiré', 'Eugène', 'François', 'Gaston', 'Henri', 'Irma', 'Joseph', 'Kléber', 'Louis', 'Marcel', 'Nicolas', 'Oscar', 'Pierre', 'Quintal', 'Raoul', 'Suzanne', 'Thérèse', 'Ursule', 'Victor', 'William', 'Xavier', 'Yvonne', 'Zoé']),
    ...D(['Zéro', 'Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit', 'Neuf']),
    P_SLASH: 'barre', P_PORT: 'portable', P_THISIS: 'ici', P_59: 'cinq neuf', P_57: 'cinq sept', P_55: 'cinq cinq',
    P_YOUARE: 'vous êtes', P_NUMBER: 'numéro', P_LOCATOR: 'locator', P_QSL: 'QSL, bien reçu', P_ROGER: 'bien reçu',
    P_TNX: 'merci, soixante-treize', P_TU: 'merci', P_AGAIN: 'encore une fois', P_GOODLUCK: 'bonne chance',
    P_CORR: 'correction', P_MYCALL: 'mon indicatif', P_QRZ: 'QRZ?', P_PSE: "s'il vous plaît", P_YES: 'oui', P_CQ: 'Appel général contest',
  },
  es: {
    ...L(['Antonio', 'Barcelona', 'Carmen', 'Dolores', 'Enrique', 'Francia', 'Gerona', 'Historia', 'Inés', 'José', 'Kilo', 'Lorenzo', 'Madrid', 'Navarra', 'Oviedo', 'París', 'Querido', 'Ramón', 'Sábado', 'Tarragona', 'Ulises', 'Valencia', 'Washington', 'Xilófono', 'Yegua', 'Zaragoza']),
    ...D(['Cero', 'Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete', 'Ocho', 'Nueve']),
    P_SLASH: 'barra', P_PORT: 'portable', P_THISIS: 'aquí', P_59: 'cinco nueve', P_57: 'cinco siete', P_55: 'cinco cinco',
    P_YOUARE: 'usted es', P_NUMBER: 'número', P_LOCATOR: 'locator', P_QSL: 'QSL, recibido', P_ROGER: 'recibido',
    P_TNX: 'gracias, setenta y tres', P_TU: 'gracias', P_AGAIN: 'otra vez', P_GOODLUCK: 'suerte',
    P_CORR: 'corrección', P_MYCALL: 'mi indicativo', P_QRZ: 'QRZ?', P_PSE: 'por favor', P_YES: 'sí', P_CQ: 'Ce Cu concurso',
  },
  // Slovenian stations: Slovenian numbers/phrases; letters spelled with ICAO words read by the Slovenian voice
  sl: {
    ...L(['Alfa', 'Bravo', 'Čarli', 'Delta', 'Eko', 'Fokstrot', 'Golf', 'Hotel', 'Indija', 'Džuliet', 'Kilo', 'Lima', 'Majk', 'November', 'Oskar', 'Papa', 'Kvebek', 'Rómeo', 'Siera', 'Tango', 'Juniform', 'Viktor', 'Viski', 'Eks rej', 'Jenki', 'Zulu']),
    ...D(['Nič', 'Ena', 'Dva', 'Tri', 'Štiri', 'Pet', 'Šest', 'Sedem', 'Osem', 'Devet']),
    P_SLASH: 'poševnica', P_PORT: 'prenosno', P_THISIS: 'tukaj', P_59: 'pet devet', P_57: 'pet sedem', P_55: 'pet pet',
    P_YOUARE: 'za vas', P_NUMBER: 'številka', P_LOCATOR: 'lokator', P_QSL: 'ku es el, sprejeto', P_ROGER: 'sprejeto',
    P_TNX: 'hvala, triinsedemdeset', P_TU: 'hvala', P_AGAIN: 'ponovite', P_GOODLUCK: 'srečno',
    P_CORR: 'popravek', P_MYCALL: 'moj klicni znak', P_QRZ: 'ku er zet?', P_PSE: 'prosim', P_YES: 'da', P_CQ: 'ce ku kontest',
  },
  // Italian: city table; in practice Italian operators mix it letter by letter with ICAO
  it: {
    ...L(['Ancona', 'Bologna', 'Como', 'Domodossola', 'Empoli', 'Firenze', 'Genova', 'Hotel', 'Italia', 'Juventus', 'Kappa', 'Livorno', 'Milano', 'Napoli', 'Otranto', 'Palermo', 'Queen', 'Roma', 'Savona', 'Torino', 'Udine', 'Venezia', 'Washington', 'Xilofono', 'Yacht', 'Zara']),
    ...D(['Zero', 'Uno', 'Due', 'Tre', 'Quattro', 'Cinque', 'Sei', 'Sette', 'Otto', 'Nove']),
    P_SLASH: 'barra', P_PORT: 'portatile', P_THISIS: 'qui', P_59: 'cinque nove', P_57: 'cinque sette', P_55: 'cinque cinque',
    P_YOUARE: 'ti passo', P_NUMBER: 'numero', P_LOCATOR: 'locatore', P_QSL: 'cu esse elle, ricevuto', P_ROGER: 'roger',
    P_TNX: 'grazie, settantatré', P_TU: 'grazie', P_AGAIN: 'ripeti', P_GOODLUCK: 'buon contest',
    P_CORR: 'correzione', P_MYCALL: 'il mio nominativo', P_QRZ: 'querrezeta?', P_PSE: 'per favore', P_YES: 'sì',
    P_CQ: 'ciqu contest', P_PROV: 'provincia', P_SEZ: 'sezione', P_NONSOCIO: 'non socio',
    ...Object.fromEntries(require('../app/web/data/province.js').map(([k, n]) => ['PROV_' + k, n])),
  },
};
// Italian prefixes said as one word: "ikappa", "izeta", and with the area digit "itinove", "iessezero"
const IT_LETTER = { K: 'kappa', Z: 'zeta', U: 'u', W: 'vudoppia', V: 'vu', Q: 'cu', T: 'ti', N: 'enne', S: 'esse', C: 'ci' };
const IT_DIGIT = ['zero', 'uno', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto', 'nove'];
for (const [c, n] of Object.entries(IT_LETTER)) {
  lex.it['PFX_I' + c] = 'I' + n;
  // only area digits that exist: no IK9 / IZ9, IT only 9, IS only 0, IN and IV only 3, IC only 8
  const ok = { K: '012345678', Z: '012345678', T: '9', S: '0', N: '3', V: '3', C: '8', W: '' }[c] ?? '0123456789';   // IW: at most "ivudoppia", never with the digit attached
  IT_DIGIT.forEach((d, i) => { if (ok.includes(String(i))) lex.it['PFX_I' + c + i] = 'I' + n + d; });
}

// English procedure spoken by non-native operators ("en:" tokens): ICAO words and English
// phrases respelled so the native voice produces a natural foreign accent.
const ACC = {
  de: [['Alfa', 'Bravo', 'Tschärli', 'Delta', 'Ecko', 'Foxtrott', 'Golf', 'Hotell', 'India', 'Dschuliett', 'Kilo', 'Lima', 'Maik', 'Nowember', 'Oskar', 'Papa', 'Kebeck', 'Romeo', 'Sierra', 'Tango', 'Juniform', 'Wiktor', 'Wiski', 'Ex-Räi', 'Jänki', 'Sulu'],
    ['Sirou', 'Wann', 'Tuh', 'Tri', 'Fohr', 'Faif', 'Sicks', 'Säwen', 'Äit', 'Nainer'],
    { P_SLASH: 'Strouk', P_PORT: 'Portebel', P_THISIS: 'Sis is', P_59: 'Faif Nain', P_57: 'Faif Säwen', P_55: 'Faif Faif', P_YOUARE: 'Juh ar', P_NUMBER: 'Namber', P_LOCATOR: 'Lokäitor', P_QSL: 'Kju Es El', P_ROGER: 'Rodscher', P_TNX: 'Senk ju, säwenti tri', P_TU: 'Senks', P_AGAIN: 'Ägän', P_GOODLUCK: 'Gud lack', P_CORR: 'Korrekschen', P_MYCALL: 'Mai Kol is', P_QRZ: 'Kju Ar Sett', P_PSE: 'Plies', P_YES: 'Jes', P_CQ: 'Si Kju Kontest' }],
  fr: [['Alfa', 'Bravo', 'Charlie', 'Delta', 'Écho', 'Foxtrott', 'Golf', 'Hôtel', 'India', 'Djouliette', 'Kilo', 'Lima', 'Maïk', 'Novembeur', 'Oscar', 'Papa', 'Québec', 'Roméo', 'Sierra', 'Tango', 'Iouniforme', 'Victor', 'Ouiski', 'Ix-Ré', 'Yanki', 'Zoulou'],
    ['Ziro', 'Ouane', 'Tou', 'Tri', 'Fore', 'Faïve', 'Sixe', 'Sévène', 'Eït', 'Naïneur'],
    { P_SLASH: 'Strôke', P_PORT: 'Portabeul', P_THISIS: 'Zisse iz', P_59: 'Faïve Naïne', P_57: 'Faïve Sévène', P_55: 'Faïve Faïve', P_YOUARE: 'You ar', P_NUMBER: 'Nambeur', P_LOCATOR: 'Lokéteur', P_QSL: 'Kiou Ès Èl', P_ROGER: 'Rodjeur', P_TNX: 'Senk you, sévennti tri', P_TU: 'Senks', P_AGAIN: 'Eguène', P_GOODLUCK: 'Goude leuk', P_CORR: 'Korrékcheune', P_MYCALL: 'Maï kol iz', P_QRZ: 'Kiou Ar Zède', P_PSE: 'Plize', P_YES: 'Yesse', P_CQ: 'Si Kiou contest' }],
  es: [['Alfa', 'Bravo', 'Charli', 'Delta', 'Eco', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Yuliet', 'Kilo', 'Lima', 'Maik', 'Noviember', 'Oscar', 'Papa', 'Quebec', 'Romeo', 'Sierra', 'Tango', 'Iuniform', 'Víctor', 'Güiski', 'Ex-rei', 'Yanki', 'Zulu'],
    ['Sirou', 'Guan', 'Tu', 'Tri', 'For', 'Faif', 'Siks', 'Seven', 'Eit', 'Náiner'],
    { P_SLASH: 'Strouk', P_PORT: 'Pórtabol', P_THISIS: 'Dis is', P_59: 'Faif Nain', P_57: 'Faif Seven', P_55: 'Faif Faif', P_YOUARE: 'Iu ar', P_NUMBER: 'Námber', P_LOCATOR: 'Lokéitor', P_QSL: 'Kiu Es El', P_ROGER: 'Róyer', P_TNX: 'Tenk iu, séventi tri', P_TU: 'Tenks', P_AGAIN: 'Eguén', P_GOODLUCK: 'Gud lak', P_CORR: 'Corréction', P_MYCALL: 'Mai col is', P_QRZ: 'Kiu Ar Zed', P_PSE: 'Plis', P_YES: 'Ies', P_CQ: 'Si Kiu contest' }],
  ru: [['Альфа', 'Браво', 'Чарли', 'Дельта', 'Эхо', 'Фокстрот', 'Гольф', 'Отель', 'Индия', 'Джульетт', 'Кило', 'Лима', 'Майк', 'Ноябрь', 'Оскар', 'Папа', 'Квебек', 'Ромео', 'Сиерра', 'Танго', 'Юниформ', 'Виктор', 'Виски', 'Икс-рей', 'Янки', 'Зулу'],
    ['Зироу', 'Уан', 'Ту', 'Три', 'Фоур', 'Файв', 'Сикс', 'Севен', 'Эйт', 'Найнер'],
    { P_SLASH: 'Строук', P_PORT: 'Портабл', P_THISIS: 'Зис из', P_59: 'Файв Найн', P_57: 'Файв Севен', P_55: 'Файв Файв', P_YOUARE: 'Ю ар', P_NUMBER: 'Намбер', P_LOCATOR: 'Локатор', P_QSL: 'Кью Эс Эл', P_ROGER: 'Роджер', P_TNX: 'Сенк ю, севенти три', P_TU: 'Сенкс', P_AGAIN: 'Эгейн', P_GOODLUCK: 'Гуд лак', P_CORR: 'Корекшн', P_MYCALL: 'Май кол из', P_QRZ: 'Кью Ар Зед', P_PSE: 'Плиз', P_YES: 'Йес', P_CQ: 'Си Кью контест' }],
};
ACC.it = [['Alfa', 'Bravo', 'Ciarli', 'Delta', 'Ecco', 'Foxtrot', 'Golf', 'Otèl', 'India', 'Giuliet', 'Chilo', 'Lima', 'Maik', 'Novèmber', 'Oscar', 'Papa', 'Chiubèc', 'Romeo', 'Sierra', 'Tango', 'Iùniform', 'Victor', 'Uìschi', 'Ecs rèi', 'Ienchi', 'Zulu'],
  ['Ziro', 'Uan', 'Tu', 'Tri', 'For', 'Faiv', 'Sics', 'Seven', 'Eit', 'Nàiner'],
  { P_SLASH: 'Strouk', P_PORT: 'Pòrtebol', P_THISIS: 'Dis is', P_59: 'Faiv Nain', P_57: 'Faiv Seven', P_55: 'Faiv Faiv', P_YOUARE: 'Iu ar', P_NUMBER: 'Nàmber', P_LOCATOR: 'Lochèitor', P_QSL: 'Chiu Es El', P_ROGER: 'Ròger', P_TNX: 'Tenchiu, sèventi tri', P_TU: 'Tencs', P_AGAIN: 'Eghèin', P_GOODLUCK: 'Gud lac', P_CORR: 'Corrèctions', P_MYCALL: 'Mai col is', P_QRZ: 'Chiu Ar Zed', P_PSE: 'Plis', P_YES: 'Ies', P_CQ: 'Si Chiu contest' }];
ACC.ru[0][13] = 'Новембер';
ACC.uk = [lex.uk && Object.keys(lex.uk).filter(k => k.startsWith('L_')).map(k => lex.uk[k]),
  ['Зіроу', 'Уан', 'Ту', 'Трі', 'Фоур', 'Файв', 'Сікс', 'Севен', 'Ейт', 'Найнер'],
  { P_SLASH: 'Строук', P_PORT: 'Портабл', P_THISIS: 'Зіс із', P_59: 'Файв Найн', P_57: 'Файв Севен', P_55: 'Файв Файв', P_YOUARE: 'Ю ар', P_NUMBER: 'Намбер', P_LOCATOR: 'Локейтор', P_QSL: 'Кью Ес Ел', P_ROGER: 'Роджер', P_TNX: 'Сенк ю, севенті трі', P_TU: 'Сенкс', P_AGAIN: 'Егейн', P_GOODLUCK: 'Гуд лак', P_CORR: 'Корекшн', P_MYCALL: 'Май кол із', P_QRZ: 'Кью Ар Зед', P_PSE: 'Пліз', P_YES: 'Єс', P_CQ: 'Сі Кью контест' }];
ACC.sl = [Object.keys(lex.sl).filter(k => k.startsWith('L_')).map(k => lex.sl[k]),
  ['Zirou', 'Van', 'Tu', 'Tri', 'For', 'Fajv', 'Siks', 'Seven', 'Ejt', 'Najner'],
  { P_SLASH: 'Strouk', P_PORT: 'Portabel', P_THISIS: 'Dis is', P_59: 'Fajv Najn', P_57: 'Fajv Seven', P_55: 'Fajv Fajv', P_YOUARE: 'Ju ar', P_NUMBER: 'Namber', P_LOCATOR: 'Lokejtor', P_QSL: 'Kju Es El', P_ROGER: 'Rodžer', P_TNX: 'Tenk ju, seventi tri', P_TU: 'Tenks', P_AGAIN: 'Egejn', P_GOODLUCK: 'Gud lak', P_CORR: 'Korekšen', P_MYCALL: 'Maj kol is', P_QRZ: 'Kju Ar Zed', P_PSE: 'Pliz', P_YES: 'Jes', P_CQ: 'Si Kju kontest' }];
const lexAcc = Object.fromEntries(Object.entries(ACC).map(([k, [l, d, p]]) => [k, { ...L(l), ...D(d), ...p }]));

// Voices: id, language, model file, piper speaker id, pitch factor for extra variety
const voices = [
  { id: 'en_ryan', lang: 'en', model: 'en_US-ryan-medium' },
  { id: 'en_joe', lang: 'en', model: 'en_US-joe-medium' },
  { id: 'en_alan', lang: 'en', model: 'en_GB-alan-medium' },
  { id: 'en_north', lang: 'en', model: 'en_GB-northern_english_male-medium' },
  { id: 'de_thorsten', lang: 'de', model: 'de_DE-thorsten-medium' },
  { id: 'de_karlsson', lang: 'de', model: 'de_DE-karlsson-low' },
  { id: 'de_pavoque', lang: 'de', model: 'de_DE-pavoque-low' },
  { id: 'de_emo', lang: 'de', model: 'de_DE-thorsten_emotional-medium', speaker: 4 /* neutral */ },
  { id: 'ru_denis', lang: 'ru', model: 'ru_RU-denis-medium' },
  { id: 'ru_dmitri', lang: 'ru', model: 'ru_RU-dmitri-medium' },
  { id: 'ru_ruslan', lang: 'ru', model: 'ru_RU-ruslan-medium' },
  { id: 'uk_mykyta', lang: 'uk', model: 'uk_UA-ukrainian_tts-medium', speaker: 1 },
  { id: 'fr_tom', lang: 'fr', model: 'fr_FR-tom-medium' },
  { id: 'fr_gilles', lang: 'fr', model: 'fr_FR-gilles-low' },
  { id: 'fr_pierre', lang: 'fr', model: 'fr_FR-upmc-medium', speaker: 1 },
  { id: 'it_riccardo', lang: 'it', model: 'it_IT-riccardo-x_low' },
  { id: 'it_cosimo', lang: 'it', engine: 'winrt', model: 'Microsoft Cosimo' },
  { id: 'es_davefx', lang: 'es', model: 'es_ES-davefx-medium' },
  { id: 'es_carlfm', lang: 'es', model: 'es_ES-carlfm-x_low' },
  { id: 'es_ald', lang: 'es', model: 'es_MX-ald-medium' },
  // not in the repository until its licence is settled (see README, "Voce slovena"); without it S5 stations use the other voices
  { id: 'sl_artur', lang: 'sl', model: 'sl_SI-artur-medium' },
  // Edge neural voices (more natural; generated once at build time, then fully offline)
  { id: 'it_diego', lang: 'it', engine: 'edge', model: 'it-IT-DiegoNeural', locale: 'it-IT' },
  { id: 'it_giuseppe', lang: 'it', engine: 'edge', model: 'it-IT-GiuseppeMultilingualNeural', locale: 'it-IT' },
  { id: 'en_guy', lang: 'en', engine: 'edge', model: 'en-US-GuyNeural', locale: 'en-US' },
  { id: 'en_thomas', lang: 'en', engine: 'edge', model: 'en-GB-ThomasNeural', locale: 'en-GB' },
  { id: 'de_christoph', lang: 'de', engine: 'edge', model: 'de-DE-ChristophNeural', locale: 'de-DE' },
  { id: 'fr_yves', lang: 'fr', engine: 'edge', model: 'fr-FR-YvesNeural', locale: 'fr-FR' },
  { id: 'es_alvaro', lang: 'es', engine: 'edge', model: 'es-ES-AlvaroNeural', locale: 'es-ES' },
  { id: 'uk_ostap', lang: 'uk', engine: 'edge', model: 'uk-UA-OstapNeural', locale: 'uk-UA' },
];

const speeds = { slow: 1.15, normal: 1.0, fast: 0.85 };

module.exports = { lex, lexAcc, voices, speeds };
