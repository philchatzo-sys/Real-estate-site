/* Realteg: φωτογραφίες πλειστηριασμών από το marketplace της Altamira (με την άδεια της εταιρείας).
   Διαβάζει το δημόσιο API του marketplace και επιστρέφει συμπαγή λίστα: [{la, ln, p, s, d, c, u:[urls]}]
   Χρησιμοποιείται από τη σελίδα admin-import.html για να βρει φωτογραφίες ανά ακίνητο του Tracker. */
const API = 'https://api.marketplace.altamiraproperties.gr/v1/listings/search';
const BBOX = '(43.96233, 31.07262, 43.96233, 17.01012, 31.86024, 17.01012, 31.86024, 31.07262)';
const PER = 50, MAXPAGES = 120;
const SIZES = ['xl', 'lg', 'xxl', 'md', 'sm'];

function urlOf(v) {
  if (!v) return '';
  if (typeof v === 'string') return /^https?:/.test(v) ? v : '';
  if (typeof v === 'object') return urlOf(v.url) || urlOf(v.src) || urlOf(v.href) || '';
  return '';
}
function pickPhotos(l) {
  const imgs = Array.isArray(l.images) ? l.images : [];
  const out = [];
  imgs.forEach(im => {
    if (!im || /map/i.test(String(im.collection || ''))) return;          // εξαιρούμε τη φωτογραφία χάρτη
    if (im.collection && !/photo/i.test(String(im.collection))) return;
    const s = im.sizes || im.urls || im;
    let u = '';
    for (const k of SIZES) { u = urlOf(s[k]); if (u) break; }
    if (!u) u = urlOf(im.url);
    if (u && out.indexOf(u) < 0) out.push(u);
  });
  return out.slice(0, 20);
}
async function page(n) {
  const q = new URLSearchParams({ filter_by: 'commercialization:=auction&&coordinates:' + BBOX, page: String(n), sort_by: 'weight:desc', per_page: String(PER) });
  let last;
  for (let k = 0; k < 4; k++) {                                   // μέχρι 4 προσπάθειες ανά σελίδα
    try {
      const r = await fetch(API + '?' + q, { headers: { Accept: 'application/json' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const d = j && j.data;
      return ((d && d.listings) || []).concat((d && d.exactMatches) || []);
    } catch (e) { last = e; await new Promise(r => setTimeout(r, 300 * (k + 1))); }
  }
  throw last;
}
module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  try {
    const seen = new Set(), out = [], failed = []; let pagesRead = 0, rawRows = 0, noPhoto = 0;
    const CONC = 4;
    for (let n = 1; n <= MAXPAGES; n += CONC) {
      const idx = Array.from({ length: CONC }, (_, i) => n + i);
      const batch = await Promise.all(idx.map(p => page(p).then(r => ({ p, r })).catch(e => { if (p === 1) throw e; failed.push(p); return { p, r: null }; })));
      let last = false;
      batch.forEach(({ r }) => {
        if (!r) return;
        pagesRead++; rawRows += r.length;
        if (r.length < PER) last = true;
        r.forEach(l => {
          if (!l || seen.has(l.id)) return; seen.add(l.id);
          const co = Array.isArray(l.coordinates) ? l.coordinates : [];
          const u = pickPhotos(l);
          if (!u.length) noPhoto++;
          if (co.length < 2) return;
          out.push({ la: +co[0], ln: +co[1], p: +l.price || 0, o: +l.original_price || 0, s: +l.size || 0, d: String(l.auction_date || '').slice(0, 10), c: l.property_code || '', u });
        });
      });
      if (last) break;
    }
    res.setHeader('Cache-Control', failed.length ? 'no-store' : 'public, max-age=0, s-maxage=1800, stale-while-revalidate=3600');
    return res.status(200).send(JSON.stringify({ ok: true, count: out.length, seen: seen.size, rawRows, pagesRead, noPhoto, failed, listings: out }));
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).send(JSON.stringify({ ok: false, error: e.message }));
  }
};
