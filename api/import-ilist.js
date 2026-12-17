/* Ιδιωτική αποστολή Excel στο iList (iJobs import-properties).
   Μεταβλητές στο Vercel (Settings → Environment Variables):
     ILIST_IMPORT_KEY      το κλειδί X-Api-Key του iList
     IMPORT_ADMIN_PASSWORD ο κωδικός που θα πληκτρολογείς στη σελίδα admin-import.html
   Το κλειδί δεν φτάνει ποτέ στον browser. */
const crypto = require('crypto');
const URL_IMPORT = 'https://ijobs.e-agents.cloud/api/v1/jobs/ilist/import-properties';

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Μόνο POST.' });
  const key = process.env.ILIST_IMPORT_KEY, pass = process.env.IMPORT_ADMIN_PASSWORD;
  if (!key || !pass) return res.status(500).json({ error: 'Λείπουν οι μεταβλητές ILIST_IMPORT_KEY / IMPORT_ADMIN_PASSWORD στο Vercel.' });

  const given = Buffer.from(String(req.headers['x-admin-password'] || ''));
  const want = Buffer.from(pass);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) {
    await new Promise(r => setTimeout(r, 800));
    return res.status(401).json({ error: 'Λάθος κωδικός.' });
  }

  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 4 * 1024 * 1024) return res.status(413).json({ error: 'Το αρχείο ξεπερνά τα 4 MB (όριο Vercel). Σπάστε το σε μικρότερα.' }); chunks.push(c); }
  const buf = Buffer.concat(chunks);
  if (buf.length < 100 || buf[0] !== 0x50 || buf[1] !== 0x4b) return res.status(400).json({ error: 'Το αρχείο δεν είναι έγκυρο .xlsx.' });

  let name = 'import.xlsx';
  try { name = decodeURIComponent(String(req.headers['x-filename'] || name)).replace(/[^\w.\-]+/g, '_'); } catch (e) {}
  const form = new FormData();
  form.append('File', new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), name);
  const email = String(req.headers['x-email'] || '').trim();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) form.append('Email', email);

  try {
    const r = await fetch(URL_IMPORT, { method: 'POST', headers: { 'X-Api-Key': key }, body: form });
    const text = await r.text();
    let body; try { body = JSON.parse(text); } catch (e) { body = text; }
    if (r.status === 401) return res.status(502).json({ error: 'Το iList απέρριψε το κλειδί (401). Ελέγξτε το ILIST_IMPORT_KEY.' });
    if (r.status === 400) return res.status(400).json({ error: 'Το iList απέρριψε το αρχείο (400).', detail: body });
    return res.status(r.ok ? 200 : 502).json({ ok: r.ok, status: r.status, detail: body });
  } catch (e) {
    return res.status(502).json({ error: 'Αποτυχία σύνδεσης με το iList: ' + e.message });
  }
};
module.exports.config = { api: { bodyParser: false } };
