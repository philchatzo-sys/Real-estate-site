/* Realteg: φωτογραφίες πλειστηριασμών από το marketplace της Altamira (με την άδεια της εταιρείας).
   Διαβάζει το δημόσιο API του marketplace και επιστρέφει συμπαγή λίστα: [{la, ln, p, s, d, c, u:[urls]}]
   Χρησιμοποιείται από τη σελίδα admin-import.html για να βρει φωτογραφίες ανά ακίνητο του Tracker. */
const { PER, pickPhotos, page } = require('./_altamira');
const MAXPAGES = 120;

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
          out.push({ i: l.id, la: +co[0], ln: +co[1], p: +l.price || 0, o: +l.original_price || 0, s: +l.size || 0, d: String(l.auction_date || '').slice(0, 10), c: l.property_code || '', u });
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
