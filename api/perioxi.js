/* Σελίδες ανά περιοχή (/perioxi/glyfada) και sitemap.xml.
   Το HTML δημιουργείται στον server από τα ζωντανά ακίνητα, ώστε το Google να βλέπει κείμενο και συνδέσμους
   χωρίς να τρέχει JavaScript. Οι διευθύνσεις περνούν από το vercel.json (rewrites). */
const SITE = (process.env.SITE_URL || 'https://www.realteg.com').replace(/\/$/, '');

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = n => new Intl.NumberFormat('el-GR').format(Math.round(n)) + '€';
const DEAL = { sale: 'Πώληση', rent: 'Ενοικίαση', auction: 'Πλειστηριασμός' };
const DEAL_H = { sale: 'Ακίνητα προς πώληση', rent: 'Ακίνητα προς ενοικίαση', auction: 'Ακίνητα σε πλειστηριασμό' };

/* ελληνικά -> λατινικά για τη διεύθυνση (Γλυφάδα -> glyfada) */
const DIG = [['ου', 'ou'], ['αυ', 'av'], ['ευ', 'ev'], ['αι', 'ai'], ['ει', 'ei'], ['οι', 'oi'], ['υι', 'yi'], ['μπ', 'b'], ['ντ', 'd'], ['γκ', 'g'], ['γγ', 'ng']];
const LET = { α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o' };
function slugify(s) {
  let t = String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  DIG.forEach(([g, l]) => { t = t.split(g).join(l); });
  t = t.split('').map(ch => LET[ch] || ch).join('');
  return t.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

async function loadLive() {
  const r = await fetch(SITE + '/ilist.js');
  const t = await r.text();
  const a = t.indexOf('var L='), b = t.indexOf(';PROPERTIES.length=0');
  if (!r.ok || a < 0 || b < 0) throw new Error('Το iList δεν απάντησε');
  const list = JSON.parse(t.slice(a + 6, b));
  if (!Array.isArray(list) || list.length < 10) throw new Error('Ύποπτα λίγα ακίνητα');
  return list;
}

function areaIndex(list) {
  const m = new Map();
  list.forEach(p => { const a = String(p.area || '').trim(); if (!a) return; if (!m.has(a)) m.set(a, []); m.get(a).push(p); });
  const slugs = new Map(), used = new Set();
  [...m.keys()].sort((x, y) => x.localeCompare(y, 'el')).forEach(name => {
    let s = slugify(name) || 'perioxi', k = 2; const base = s;
    while (used.has(s)) s = base + '-' + (k++);
    used.add(s); slugs.set(name, s);
  });
  return { m, slugs };
}

const median = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };

function cardHTML(p) {
  const url = SITE + '/akinito.html?id=' + encodeURIComponent(p.id);
  const img = p.images && p.images[0] ? `<img src="${esc(p.images[0])}" alt="${esc(p.title)}" loading="lazy" width="600" height="450">` : '';
  const suffix = p.deal === 'rent' ? ' <small>/μήνα</small>' : '';
  const facts = [p.sqm ? `<span><b>${esc(p.sqm)}</b> τ.μ.</span>` : '', p.beds ? `<span><b>${esc(p.beds)}</b> υπν.</span>` : '', p.baths ? `<span><b>${esc(p.baths)}</b> μπάνια</span>` : ''].join('');
  return `<article class="card"><div class="thumb">${img}<span class="tag ${esc(p.deal)}">${DEAL[p.deal] || ''}</span></div>
    <div class="card-body">${p.deal === 'auction' ? '<div class="price-label">Τιμή εκκίνησης</div>' : ''}<div class="price">${p.price ? eur(p.price) : 'Επικοινωνήστε'}${suffix}</div>
      <h3 class="card-title"><a class="card-link" href="${esc(url)}">${esc(p.title)}</a></h3>
      <div class="loc">${esc(p.type)}, ${esc(p.area)}</div><div class="facts">${facts}</div></div></article>`;
}

function page({ title, desc, canonical, body, noindex, ld }) {
  return `<!doctype html><html lang="el"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<base href="/"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(canonical)}">`}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:url" content="${esc(canonical)}"><meta property="og:image" content="${SITE}/icon-512.png"><meta property="og:locale" content="el_GR">
<link rel="icon" href="favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="favicon-32.png"><link rel="apple-touch-icon" href="apple-touch-icon.png"><link rel="manifest" href="site.webmanifest"><meta name="theme-color" content="#0077c8">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Commissioner:wght@500;700;800&family=Inter:wght@400;500;600;700&display=swap&subset=greek" rel="stylesheet">
<link rel="stylesheet" href="style.css">${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}</head>
<body data-page="area"><header id="siteHeader"></header><main><div class="wrap" style="padding-top:28px;padding-bottom:50px">${body}</div></main><footer id="siteFooter"></footer>
<script src="data.js"></script><script src="/ilist.js"></script><script src="common.js"></script><script src="auth.js"></script><script>injectChrome();</script></body></html>`;
}

module.exports = async (req, res) => {
  const q = req.query || {};
  try {
    const list = await loadLive();
    const { m, slugs } = areaIndex(list);

    if (q.sitemap) {
      const urls = [['/', 'daily'], ['/anazitisi.html?deal=sale', 'daily'], ['/anazitisi.html?deal=auction', 'daily'], ['/anazitisi.html?deal=rent', 'daily'], ['/katachorisi-akinitou.html', 'monthly'], ['/ektimisi-akinitou.html', 'monthly'], ['/zitisi-akinitou.html', 'monthly'], ['/politiki-aporritou.html', 'yearly']]
        .map(([u, f]) => `<url><loc>${SITE}${esc(u)}</loc><changefreq>${f}</changefreq></url>`);
      slugs.forEach((s) => urls.push(`<url><loc>${SITE}/perioxi/${s}</loc><changefreq>daily</changefreq></url>`));
      list.forEach(p => urls.push(`<url><loc>${SITE}/akinito.html?id=${encodeURIComponent(p.id)}</loc>${/^\d{4}-\d\d-\d\d$/.test(p.date || '') ? `<lastmod>${p.date}</lastmod>` : ''}<changefreq>weekly</changefreq></url>`));
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=600');
      return res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
    }

    const slug = String(q.slug || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
    const name = [...slugs.entries()].find(([, s]) => s === slug);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    if (!name) {
      res.setHeader('Cache-Control', 'public, s-maxage=300');
      return res.status(404).send(page({
        title: 'Η περιοχή δεν βρέθηκε | Realteg Real Estate', desc: 'Δεν υπάρχουν διαθέσιμα ακίνητα στην περιοχή αυτή.', canonical: SITE + '/perioxi/' + slug, noindex: true,
        body: '<div class="empty" style="margin:30px 0"><h2>Δεν βρέθηκαν ακίνητα στην περιοχή</h2><p>Δοκιμάστε την αναζήτηση για όλες τις περιοχές.</p><a class="btn btn-blue" href="anazitisi.html?deal=sale">Δείτε όλα τα ακίνητα</a></div>'
      }));
    }
    const area = name[0], props = m.get(area);
    const by = d => props.filter(p => p.deal === d).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const sale = by('sale'), rent = by('rent'), auc = by('auction');
    const salePp = sale.filter(p => p.price > 0 && p.sqm > 0).map(p => p.price / p.sqm);
    const counts = [sale.length ? `${sale.length} προς πώληση` : '', rent.length ? `${rent.length} προς ενοικίαση` : '', auc.length ? `${auc.length} σε πλειστηριασμό` : ''].filter(Boolean);
    const stat = salePp.length >= 3 ? ` Η διάμεση τιμή των ακινήτων προς πώληση που διαθέτουμε εδώ είναι περίπου ${eur(median(salePp))} ανά τ.μ.` : '';
    const title = `Ακίνητα στην περιοχή ${area}: πώληση, ενοικίαση | Realteg Real Estate`;
    const desc = `${props.length} διαθέσιμα ακίνητα στην περιοχή ${area} (${counts.join(', ')}). Δείτε φωτογραφίες, τιμές και χάρτη και επικοινωνήστε με το Realteg Real Estate.`.slice(0, 300);
    const section = (d, arr) => arr.length ? `<section style="margin-top:34px"><div class="sec-head"><div><h2>${DEAL_H[d]} στην περιοχή ${esc(area)}</h2></div>
      <a class="btn btn-ghost btn-sm" href="anazitisi.html?deal=${d}&area=${encodeURIComponent(area)}">Δείτε στον χάρτη και φιλτράρετε</a></div>
      <div class="grid">${arr.slice(0, 12).map(cardHTML).join('')}</div>${arr.length > 12 ? `<p style="margin-top:14px"><a href="anazitisi.html?deal=${d}&area=${encodeURIComponent(area)}">Δείτε και τα υπόλοιπα ${arr.length - 12} ακίνητα →</a></p>` : ''}</section>` : '';
    const others = [...slugs.entries()].filter(([n]) => n !== area).sort((a, b) => m.get(b[0]).length - m.get(a[0]).length).slice(0, 12);
    const body = `<p style="margin:0;font-size:.9rem"><a href="index.html" style="color:var(--blue)">Αρχική</a> › ${esc(area)}</p>
      <h1 style="margin:8px 0 8px">Ακίνητα στην περιοχή ${esc(area)}</h1>
      <p class="lst-lead" style="max-width:70ch">Το Realteg Real Estate διαθέτει αυτή τη στιγμή ${props.length} ${props.length === 1 ? 'ακίνητο' : 'ακίνητα'} στην περιοχή ${esc(area)}: ${esc(counts.join(', '))}.${esc(stat)} Για επίσκεψη, εκτίμηση ή αναζήτηση με βάση τα κριτήριά σας καλέστε μας ή στείλτε μήνυμα.</p>
      <p><a class="btn btn-blue" href="anazitisi.html?area=${encodeURIComponent(area)}&deal=${sale.length || !rent.length ? 'sale' : 'rent'}">Αναζήτηση στην περιοχή ${esc(area)}</a>
      <a class="btn btn-ghost" href="ektimisi-akinitou.html">Δωρεάν εκτίμηση ακινήτου</a></p>
      ${section('sale', sale)}${section('auction', auc)}${section('rent', rent)}
      <section style="margin-top:44px"><h2>Άλλες περιοχές</h2><p style="display:flex;flex-wrap:wrap;gap:8px">${others.map(([n, s]) => `<a class="btn btn-ghost btn-sm" href="perioxi/${s}">${esc(n)} (${m.get(n).length})</a>`).join('')}</p></section>`;
    const ld = { '@context': 'https://schema.org', '@type': 'RealEstateAgent', name: 'Realteg Real Estate', url: SITE, areaServed: area, email: 'info@realteg.com' };
    res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=300');
    return res.status(200).send(page({ title, desc, canonical: SITE + '/perioxi/' + slug, body, ld }));
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    if (q.sitemap) { res.setHeader('Content-Type', 'application/xml; charset=utf-8'); return res.status(503).send('<?xml version="1.0" encoding="UTF-8"?><error>unavailable</error>'); }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(503).send('<!doctype html><meta charset="utf-8"><title>Προσωρινά μη διαθέσιμο</title><p>Η σελίδα δεν είναι διαθέσιμη αυτή τη στιγμή. <a href="/">Αρχική</a></p>');
  }
};
