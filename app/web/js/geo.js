// Maidenhead locator helpers and callsign -> language/accent rules
const Geo = (() => {
  function locToLatLon(loc) {
    loc = loc.toUpperCase();
    const A = 'A'.charCodeAt(0);
    let lon = (loc.charCodeAt(0) - A) * 20 - 180 + (+loc[2]) * 2;
    let lat = (loc.charCodeAt(1) - A) * 10 - 90 + (+loc[3]);
    if (loc.length >= 6) { lon += (loc.charCodeAt(4) - A) * (5 / 60) + 2.5 / 60; lat += (loc.charCodeAt(5) - A) * (2.5 / 60) + 1.25 / 60; }
    else { lon += 1; lat += 0.5; }
    return [lat, lon];
  }
  function qrb(l1, l2) {
    const [a1, o1] = locToLatLon(l1), [a2, o2] = locToLatLon(l2), r = Math.PI / 180;
    const d = Math.sin((a2 - a1) * r / 2) ** 2 + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin((o2 - o1) * r / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(d)));
  }
  function latLonToLoc(lat, lon) {
    const A = 65; lon += 180; lat += 90;
    const f1 = Math.floor(lon / 20), f2 = Math.floor(lat / 10);
    const s1 = Math.floor((lon % 20) / 2), s2 = Math.floor(lat % 10);
    const t1 = Math.floor((lon % 2) * 12), t2 = Math.floor((lat % 1) * 24);
    return String.fromCharCode(A + f1, A + f2) + s1 + s2 + String.fromCharCode(A + t1, A + t2);
  }
  const validLoc = (s) => /^[A-R]{2}[0-9]{2}[A-X]{2}$/i.test(s);

  // native language of a callsign, and "slavic accent" group for English speakers
  function langOf(call) {
    const c = call.includes('/') && !/\/P$/.test(call) ? call.split('/')[0] : call.replace(/\/P$/, '');
    if (/^(R|U[A-I])/.test(c)) return 'ru';
    if (/^(U[R-Z]|E[M-O])/.test(c)) return 'uk';
    if (/^(D[A-R]|OE)/.test(c)) return 'de';
    if (/^HB/.test(c)) return Math.random() < 0.6 ? 'de' : 'fr';
    if (/^(F|TM|TK|TO)/.test(c)) return 'fr';
    if (/^O[NOPST]/.test(c)) return Math.random() < 0.4 ? 'fr' : 'en';
    if (/^(E[A-H]|A[M-O])/.test(c)) return 'es';
    if (/^(I|T7)/.test(c)) return 'it';
    if (/^S5/.test(c)) return 'sl';
    return 'en';
  }
  const slavic = (c) => /^(OK|OL|OM|SP|SQ|SO|SN|SR|3Z|HF|S5|9A|YU|YT|E7|Z3|LZ|YO|YP|YR)/.test(c);
  // initial bearing (degrees from north) from l1 to l2
  function bearing(l1, l2) {
    const [a1, o1] = locToLatLon(l1), [a2, o2] = locToLatLon(l2), r = Math.PI / 180;
    const y = Math.sin((o2 - o1) * r) * Math.cos(a2 * r), x = Math.cos(a1 * r) * Math.sin(a2 * r) - Math.sin(a1 * r) * Math.cos(a2 * r) * Math.cos((o2 - o1) * r);
    return (Math.atan2(y, x) / r + 360) % 360;
  }
  return { locToLatLon, latLonToLoc, qrb, bearing, validLoc, langOf, slavic };
})();
