/* Realteg: προεπισκόπηση ακινήτου στα social (Viber, WhatsApp, Facebook κ.λπ.).
   Καλείται ΜΟΝΟ για ρομπότ προεπισκόπησης (βλ. vercel.json): δίνει τη σελίδα akinito.html με τίτλο, τιμή και φωτογραφία του συγκεκριμένου ακινήτου. */
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const eur = n => new Intl.NumberFormat('el-GR').format(n) + '€';
function sqmF(n) { n = Math.round(Number(n) * 100) / 100; const p = n.toFixed(2).replace(/\.?0+$/, '').split('.'); return p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (p[1] ? ',' + p[1] : ''); }
const DEALS = { sale: 'Πώληση', rent: 'Ενοικίαση', auction: 'Πλειστηριασμός' };

module.exports = async (req, res) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'www.realteg.com';
  const base = 'https://' + host;
  const id = String((req.query && req.query.id) || '').replace(/[^\w-]/g, '');
  try {
    const [pageR, listR] = await Promise.all([fetch(base + '/akinito.html'), fetch(base + '/ilist.js')]);
    let html = await pageR.text();
    const js = await listR.text();
    const m = /var L=([\s\S]*?);PROPERTIES\.length=0/.exec(js);
    const list = m ? JSON.parse(m[1]) : [];
    const p = list.find(x => String(x.id) === id);
    if (p) {
      const title = p.title + ' | Realteg Real Estate';
      const bits = [DEALS[p.deal] || '', p.price ? eur(p.price) : '', p.sqm ? sqmF(p.sqm) + ' τ.μ.' : '', p.area].filter(Boolean);
      const desc = bits.join(' · ') + '. Δείτε φωτογραφίες και στοιχεία στο Realteg Real Estate.';
      let img = (p.images && p.images[0]) || '/og-image.jpg';
      if (img.startsWith('/')) img = base + img;
      const set = (re, val) => { html = html.replace(re, val); };
      set(/<title>[\s\S]*?<\/title>/, '<title>' + esc(title) + '</title>');
      set(/(<meta property="og:title" content=")[^"]*(")/, '$1' + esc(title) + '$2');
      set(/(<meta property="og:description" content=")[^"]*(")/, '$1' + esc(desc) + '$2');
      set(/(<meta name="description" content=")[^"]*(")/, '$1' + esc(desc) + '$2');
      set(/(<meta property="og:image" content=")[^"]*(")/, '$1' + esc(img) + '$2');
      set(/(<meta name="twitter:title" content=")[^"]*(")/, '$1' + esc(title) + '$2');
      set(/(<meta name="twitter:description" content=")[^"]*(")/, '$1' + esc(desc) + '$2');
      set(/(<meta name="twitter:image" content=")[^"]*(")/, '$1' + esc(img) + '$2');
      set(/<meta property="og:image:width"[^>]*>\s*<meta property="og:image:height"[^>]*>\s*/, '');
      set(/<meta property="og:type" content="website">/, '<meta property="og:type" content="website">\n<meta property="og:url" content="' + esc(base + '/akinito.html?id=' + id) + '">');
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
    return res.status(200).send(html);
  } catch (e) {
    res.setHeader('Location', '/akinito.html?id=' + encodeURIComponent(id));
    return res.status(302).end();
  }
};
