/* κοινός κώδικας για το API του marketplace της Altamira */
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
async function page(n, extra) {
  const q = new URLSearchParams({ filter_by: 'commercialization:=auction&&coordinates:' + BBOX + (extra ? '&&' + extra : ''), page: String(n), sort_by: 'weight:desc', per_page: String(PER) });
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
module.exports = { API, BBOX, PER, pickPhotos, page, urlOf };
