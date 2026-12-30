/* Realteg: προσφέρει φωτογραφίες Altamira από το δικό μας domain, ώστε το iList να τις κατεβάζει εύκολα.
   Διεύθυνση: /ph/<κωδικός>.jpg  (ο κωδικός είναι το αρχικό link χωρίς https://, σε base64url). Επιτρέπονται μόνο συγκεκριμένοι διακομιστές. */
const OK_HOST = /(^|\.)cloudfront\.net$|(^|\.)altamiraproperties\.gr$/i;
const { pickPhotos, page } = require('./_altamira');
module.exports = async (req, res) => {
  try {
    const id = String(req.query.id || '').replace(/\.jpg$/i, '');
    let url;
    const sm = /^(\d{1,9})-(\d{1,2})$/.exec(id);
    if (sm) {                                   // σύντομη μορφή: <κωδικός ακινήτου portal>-<α/α φωτογραφίας>
      const rows = await page(1, 'id:=' + sm[1]);
      const l = rows.find(x => String(x.id) === sm[1]);
      const u = l ? pickPhotos(l)[+sm[2]] : '';
      if (!u) return res.status(404).send('photo not found');
      url = u;
    } else {
      if (!/^[A-Za-z0-9_-]{8,900}$/.test(id)) return res.status(400).send('bad id');
      url = 'https://' + Buffer.from(id.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    }
    let u; try { u = new URL(url); } catch (e) { return res.status(400).send('bad url'); }
    if (u.protocol !== 'https:' || !OK_HOST.test(u.hostname)) return res.status(403).send('host not allowed');
    const r = await fetch(u.toString(), { headers: { Accept: 'image/jpeg,image/png;q=0.8', 'Accept-Encoding': 'identity', 'User-Agent': 'Mozilla/5.0 (compatible; RealtegImageProxy/1.0)' } });
    if (!r.ok) return res.status(502).send('upstream ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer());
    /* τύπος από το περιεχόμενο (όχι από την κεφαλίδα του διακομιστή) */
    const h = buf.subarray(0, 16);
    let ct = 'application/octet-stream';
    if (h[0] === 0xFF && h[1] === 0xD8) ct = 'image/jpeg';
    else if (h[0] === 0x89 && h[1] === 0x50) ct = 'image/png';
    else if (h.toString('ascii', 0, 4) === 'RIFF' && h.toString('ascii', 8, 12) === 'WEBP') ct = 'image/webp';
    else if (h.toString('ascii', 4, 8) === 'ftyp') ct = 'image/avif';
    if (req.query.debug) return res.status(200).json({ upstreamType: r.headers.get('content-type'), detected: ct, bytes: buf.length, url: u.toString().slice(0, 140) });
    if (ct !== 'image/jpeg' && ct !== 'image/png') return res.status(415).send('unsupported image type: ' + ct);
    res.setHeader('Content-Type', ct);
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, immutable');
    return res.status(200).send(buf);
  } catch (e) { return res.status(502).send('error'); }
};
