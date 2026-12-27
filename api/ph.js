/* Realteg: προσφέρει φωτογραφίες Altamira από το δικό μας domain, ώστε το iList να τις κατεβάζει εύκολα.
   Διεύθυνση: /ph/<κωδικός>.jpg  (ο κωδικός είναι το αρχικό link χωρίς https://, σε base64url). Επιτρέπονται μόνο συγκεκριμένοι διακομιστές. */
const OK_HOST = /(^|\.)cloudfront\.net$|(^|\.)altamiraproperties\.gr$/i;
module.exports = async (req, res) => {
  try {
    const id = String(req.query.id || '').replace(/\.jpg$/i, '');
    if (!/^[A-Za-z0-9_-]{8,900}$/.test(id)) return res.status(400).send('bad id');
    const url = 'https://' + Buffer.from(id.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    let u; try { u = new URL(url); } catch (e) { return res.status(400).send('bad url'); }
    if (u.protocol !== 'https:' || !OK_HOST.test(u.hostname)) return res.status(403).send('host not allowed');
    const r = await fetch(u.toString(), { headers: { Accept: 'image/*,*/*' } });
    if (!r.ok) return res.status(502).send('upstream ' + r.status);
    const ct = r.headers.get('content-type') || 'image/jpeg';
    if (!/^image\//i.test(ct)) return res.status(502).send('not an image');
    const buf = Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type', ct);
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800, immutable');
    return res.status(200).send(buf);
  } catch (e) { return res.status(502).send('error'); }
};
