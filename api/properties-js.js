/* Realteg: σύνδεση με το iList CRM.
   Τρέχει στον server του Vercel (όχι στον browser), γι' αυτό το token δεν φαίνεται ποτέ στους επισκέπτες.
   Το token μπαίνει ΜΟΝΟ στο Vercel: Settings → Environment Variables → ILIST_TOKEN */

const BASE = 'https://properties.e-agents.cloud/api/v2';
const TOKEN = process.env.ILIST_TOKEN;

/* Αν κάποιο από αυτά τα δύο paths διαφέρει στο documentation, αλλάζει εδώ */
const MAP_PATHS = ['/properties/search/map', '/properties/map', '/properties/map/search'];
const DETAIL_PATH = id => '/properties/' + id;

const memo = { details: new Map(), mapPath: null };      // μνήμη μεταξύ κλήσεων (όσο ζει ο server)
const TTL = 30 * 60 * 1000;

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const num = v => { if (v == null || v === '') return 0; const n = parseFloat(String(v).replace(/\./g, '').replace(',', '.')); return isNaN(n) ? 0 : n; };

async function call(path, { method = 'GET', body, query } = {}) {
  const url = BASE + path + (query ? '?' + new URLSearchParams(query) : '');
  const r = await fetch(url, {
    method,
    headers: { 'X-Token-Key': TOKEN, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) { const e = new Error('HTTP ' + r.status + ' ' + path); e.status = r.status; throw e; }
  return r.json();
}

async function allProperties(report) {
  const out = []; const seen = new Set();
  for (let page = 1; page <= 40; page++) {
    const j = await call('/properties/search', { method: 'POST', body: {}, query: { page } });
    const rows = Array.isArray(j) ? j : (j.data || []);
    let added = 0;
    rows.forEach(p => { if (!seen.has(p.id)) { seen.add(p.id); out.push(p); added++; } });
    report.pages = page; report.total = j.total;
    if (!added || !j.nextPage) break;
  }
  return out;
}

async function coordsMap(report) {
  const paths = memo.mapPath ? [memo.mapPath] : MAP_PATHS;
  for (const p of paths) {
    for (const method of ['POST', 'GET']) {
      try {
        const j = await call(p, { method, body: method === 'POST' ? {} : undefined });
        const rows = Array.isArray(j) ? j : (j.data || []);
        if (rows.length && rows[0].latitude !== undefined) {
          memo.mapPath = p; report.mapPath = p + ' (' + method + ')';
          const m = new Map(); rows.forEach(r => m.set(String(r.id), r)); return m;
        }
      } catch (e) { report.mapErrors = (report.mapErrors || []).concat(e.message); }
    }
  }
  return new Map();
}

async function details(ids, report) {
  const now = Date.now(); const todo = ids.filter(id => { const c = memo.details.get(id); return !c || now - c.t > TTL; });
  const deadline = now + 18000; let i = 0, ok = 0, fail = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < todo.length && Date.now() < deadline) {
      const id = todo[i++];
      try { memo.details.set(id, { t: Date.now(), d: await call(DETAIL_PATH(id)) }); ok++; }
      catch (e) { fail++; report.detailError = e.message; }
    }
  }));
  report.detailsFetched = ok; report.detailsFailed = fail;
}

const TYPE_BY_SUB = [
  [/διαμερισμα|studio|γκαρσονιερα|loft|λοφτ|στουντιο/, 'Διαμερίσματα'],
  [/μεζονετα|duplex|ντουπλεξ/, 'Μεζονέτες'],
  [/μονοκατοικια|βιλα|μπανγκαλοου|bungalow|αγροικια|ημιαυτονομη|semi/, 'Μονοκατοικίες']
];
const SUB_NAME = [
  [/^διαμερισμα|studio|γκαρσονιερα|loft/, 'Διαμέρισμα'], [/πολυκατοικια|κτιριο/, 'Πολυκατοικία'], [/συγκροτημα/, 'Συγκρότημα'],
  [/μεζονετα|duplex/, 'Μεζονέτα'], [/βιλα/, 'Βίλα'], [/μονοκατοικια|bungalow|αγροικια|ημιαυτονομη/, 'Μονοκατοικία'],
  [/ξενοδοχειο/, 'Ξενοδοχείο'], [/βιομηχαν|βιοτεχν/, 'Βιομηχανικός χώρος'], [/γραφειο/, 'Γραφείο'], [/καταστημα/, 'Κατάστημα'],
  [/parking|πάρκινγκ|παρκινγκ|θεση στασης/, 'Πάρκινγκ'], [/αγροτεμαχιο/, 'Αγροτεμάχιο'], [/οικοπεδο|αγροτεμαχιο|γη/, 'Οικόπεδο']
];

function mapType(p) {
  const s = norm(p.subCategory);
  if (p.categoryId === 2) return 'Επαγγελματικά';
  if (p.categoryId === 3) return 'Γη';
  if (p.categoryId === 1) { for (const [re, t] of TYPE_BY_SUB) if (re.test(s)) return t; return 'Λοιπά'; }
  return 'Λοιπά';
}
function mapSub(p, type) {
  if (type === 'Λοιπά') return undefined;
  const s = norm(p.subCategory);
  for (const [re, n] of SUB_NAME) if (re.test(s)) return n;
  return undefined;
}

function cleanText(txt, office) {
  let t = String(txt || '');
  if (office && office.name) { const i = t.indexOf(office.name); if (i > 0) t = t.slice(0, i); }
  t = t.replace(/\s*Τιμή:\s*€?[\d.,]+\.?\s*$/, '').trim();
  return t;
}

function convert(p, det, pt) {
  const deal = p.aimId === 3 ? 'auction' : p.aimId === 2 ? 'rent' : 'sale';
  const type = mapType(p);
  const d = det || {};
  const o = {
    id: String(p.id), deal, type, sub: mapSub(p, type),
    area: p.area || '', subArea: p.subArea || '',
    title: [p.subCategory, (p.aim || '').toLowerCase()].filter(Boolean).join(' ') + (p.subArea || p.area ? ', ' + (p.subArea || p.area) : ''),
    price: p.shouldHidePrice ? 0 : num(p.price),
    sqm: num(p.sqrMeters), beds: p.rooms || 0, baths: p.bathrooms || 0,
    floor: p.levels || '-', year: d.buildingYear || null, energy: d.energyClass || '-',
    desc: cleanText(d.advertisement || d.description, d.office) || '',
    images: (p.images || []).slice().sort((a, b) => a.orderNum - b.orderNum).map(i => i.url),
    featured: (p.flags || []).some(f => f.title === 'Προτεινόμενα')
  };
  const lat = parseFloat(pt ? pt.latitude : d.latitude), lng = parseFloat(pt ? pt.longitude : d.longitude);
  if (!isNaN(lat) && !isNaN(lng)) { o.lat = lat; o.lng = lng; }
  if (deal === 'auction') {
    const today = new Date().toISOString().slice(0, 10);
    const rounds = (p.auctions || []).filter(a => a.auctionDate).map(a => ({ ...a, day: a.auctionDate.slice(0, 10) })).sort((a, b) => a.day.localeCompare(b.day));
    const next = rounds.find(a => a.day >= today);
    if (next) { o.auctionDate = next.day; if (num(next.auctionPrice)) o.price = num(next.auctionPrice); }
  }
  return o;
}

module.exports = async (req, res) => {
  const debug = req.query && req.query.debug;
  const report = {};
  try {
    if (!TOKEN) { report.status = 'ILIST_TOKEN λείπει'; throw new Error('no token'); }
    const rows = (await allProperties(report)).filter(p => !p.isProject);
    const pts = await coordsMap(report);
    if (!pts.size) await details(rows.map(p => p.id), report);       // αν δεν δουλεύει ο χάρτης, παίρνουμε τις συντεταγμένες από κάθε ακίνητο
    else await details(rows.map(p => p.id), report);                 // περιγραφή, έτος, ενεργειακή
    const list = rows.map(p => convert(p, (memo.details.get(p.id) || {}).d, pts.get(String(p.id))));
    report.status = 'ok'; report.count = list.length; report.withCoords = list.filter(x => x.lat).length;
    if (debug) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.status(200).send(JSON.stringify(report, null, 2)); }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=3600');
    return res.status(200).send(
      '(function(){var L=' + JSON.stringify(list).replace(/</g, '\\u003c') + ';PROPERTIES.length=0;L.forEach(function(x){PROPERTIES.push(x)});window.ILIST_LIVE=true;})();'
    );
  } catch (e) {
    report.error = e.message;
    if (debug) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.status(200).send(JSON.stringify(report, null, 2)); }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=60');
    return res.status(200).send('/* iList: χωρίς σύνδεση, μένουν τα δείγματα */window.ILIST_LIVE=false;');
  }
};
