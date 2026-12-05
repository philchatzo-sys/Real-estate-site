/* Ημερήσιες ειδοποιήσεις email για νέα ακίνητα που ταιριάζουν στις αποθηκευμένες αναζητήσεις των χρηστών.
   Τρέχει αυτόματα από το Vercel Cron (βλ. vercel.json) και χρειάζεται τις μεταβλητές περιβάλλοντος:
     FIREBASE_SERVICE_ACCOUNT  (ολόκληρο το JSON του service account, ΜΟΝΟ στο Vercel)
     RESEND_API_KEY            (κλειδί του Resend για την αποστολή email)
     CRON_SECRET               (τυχαίος κωδικός, προστατεύει τη διεύθυνση)
   Προαιρετικά: SITE_URL (προεπιλογή https://www.realteg.com), ALERT_FROM.
   Δοκιμή χωρίς αποστολή: /api/alerts?dry=1 με την κεφαλίδα Authorization: Bearer <CRON_SECRET>. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SITE = (process.env.SITE_URL || 'https://www.realteg.com').replace(/\/$/, '');
const FROM = process.env.ALERT_FROM || 'Realteg Real Estate <alerts@realteg.com>';
const MAX_EMAILS = 90;          // όριο ανά εκτέλεση (το δωρεάν πακέτο του Resend επιτρέπει 100/ημέρα)
const MAX_LISTED = 8;           // ακίνητα ανά αναζήτηση μέσα στο email
const SEEN_CAP = 500;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- ο ίδιος κώδικας φίλτρων με το site (common.js), ώστε οι αναζητήσεις να ταιριάζουν ακριβώς ---------- */
async function readSource(name) {
  for (const dir of [process.cwd(), path.join(__dirname, '..')]) {
    try { return fs.readFileSync(path.join(dir, name), 'utf8'); } catch (e) { /* επόμενο */ }
  }
  const r = await fetch(SITE + '/' + name);
  if (!r.ok) throw new Error('Δεν διαβάστηκε το ' + name);
  return r.text();
}
async function loadMatcher() {
  const store = {};
  const sb = {
    console, setTimeout, clearTimeout, URLSearchParams, Intl,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    document: { querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: { dataset: {} } },
    location: { search: '', href: '', pathname: '/' }, addEventListener() {}, navigator: {}
  };
  sb.window = sb; vm.createContext(sb);
  const code = (await readSource('data.js')) + '\n' + (await readSource('common.js')) + '\n;this.__m={matchesProp,stateFromQuery,typeLabel};';
  vm.runInContext(code, sb, { timeout: 5000 });
  return sb.__m;
}

/* ---------- τα ζωντανά ακίνητα (ίδια πηγή με το site) ---------- */
async function loadLive() {
  const r = await fetch(SITE + '/ilist.js');
  const t = await r.text();
  const a = t.indexOf('var L='), b = t.indexOf(';PROPERTIES.length=0');
  if (!r.ok || a < 0 || b < 0) throw new Error('Δεν υπάρχουν ζωντανά ακίνητα (το iList δεν απάντησε)');
  const list = JSON.parse(t.slice(a + 6, b));
  if (!Array.isArray(list) || list.length < 10) throw new Error('Ύποπτα λίγα ακίνητα: ' + (list && list.length));
  return list;
}

/* ---------- Google OAuth (service account) χωρίς εξωτερικές βιβλιοθήκες ---------- */
const b64u = b => Buffer.from(b).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
async function accessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3300 }));
  const sig = crypto.createSign('RSA-SHA256').update(head + '.' + claim).sign(sa.private_key);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: head + '.' + claim + '.' + b64u(sig) })
  });
  const j = await r.json();
  if (!r.ok || !j.access_token) throw new Error('Αποτυχία σύνδεσης στο Google: ' + (j.error_description || j.error || r.status));
  return j.access_token;
}

/* ---------- Firestore REST: αποκωδικοποίηση / κωδικοποίηση τιμών ---------- */
function dec(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(dec);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, dec(x)]));
  return null;
}
function enc(x) {
  if (x === null || x === undefined) return { nullValue: null };
  if (typeof x === 'string') return { stringValue: x };
  if (typeof x === 'boolean') return { booleanValue: x };
  if (typeof x === 'number') return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (Array.isArray(x)) return { arrayValue: { values: x.map(enc) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, enc(v)])) } };
}

async function listUsers(token, project) {
  const out = []; let pageToken = '';
  do {
    const u = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/users?pageSize=300` + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
    const r = await fetch(u, { headers: { Authorization: 'Bearer ' + token } });
    const j = await r.json();
    if (!r.ok) throw new Error('Firestore: ' + ((j.error && j.error.message) || r.status));
    (j.documents || []).forEach(d => {
      const f = Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, dec(v)]));
      out.push({ uid: d.name.split('/').pop(), name: d.name, updateTime: d.updateTime, data: f });
    });
    pageToken = j.nextPageToken || '';
  } while (pageToken);
  return out;
}

/* η διεύθυνση και η επιβεβαίωση email παίρνονται από την υπηρεσία ταυτοποίησης, όχι από το έγγραφο που μπορεί να αλλάξει ο χρήστης */
async function authInfo(token, project, uids) {
  const map = new Map();
  for (let i = 0; i < uids.length; i += 100) {
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${project}/accounts:lookup`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ localId: uids.slice(i, i + 100) })
    });
    const j = await r.json();
    if (!r.ok) throw new Error('Auth: ' + ((j.error && j.error.message) || r.status));
    (j.users || []).forEach(u => map.set(u.localId, { email: u.email, verified: !!u.emailVerified, disabled: !!u.disabled }));
  }
  return map;
}

async function saveSearches(token, doc, searches) {
  const u = `https://firestore.googleapis.com/v1/${doc.name}?updateMask.fieldPaths=searches&currentDocument.updateTime=${encodeURIComponent(doc.updateTime)}`;
  const r = await fetch(u, { method: 'PATCH', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { searches: enc(searches) } }) });
  return r.ok;
}

/* ---------- email ---------- */
const eur = n => (+n ? new Intl.NumberFormat('el-GR').format(+n) + ' €' : 'Κατόπιν επικοινωνίας');
function emailHTML(name, groups) {
  const blocks = groups.map(g => {
    const rows = g.props.slice(0, MAX_LISTED).map(p => {
      const img = (p.images && p.images[0]) ? `<img src="${esc(p.images[0])}" width="120" height="90" alt="" style="display:block;width:120px;height:90px;object-fit:cover;border-radius:8px;border:0">` : '';
      return `<tr>
        <td style="padding:8px 12px 8px 0;vertical-align:top;width:120px">${img}</td>
        <td style="padding:8px 0;vertical-align:top;font:14px/1.5 Arial,sans-serif;color:#0b2540">
          <a href="${SITE}/akinito.html?id=${encodeURIComponent(p.id)}" style="color:#0b2540;font-weight:bold;text-decoration:none;font-size:16px">${esc(eur(p.price))}</a><br>
          ${esc(p.title || '')}<br><span style="color:#5b6f84">${esc([p.area, p.sqm ? p.sqm + ' τ.μ.' : ''].filter(Boolean).join(' · '))}</span>
        </td></tr>`;
    }).join('');
    const more = g.props.length > MAX_LISTED ? `<p style="font:14px Arial,sans-serif;margin:6px 0">και ${g.props.length - MAX_LISTED} ακόμα…</p>` : '';
    return `<h3 style="font:bold 16px Arial,sans-serif;color:#0b2540;margin:22px 0 4px">${esc(g.name)}</h3>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse">${rows}</table>${more}
      <p style="margin:8px 0 0"><a href="${SITE}/anazitisi.html?${esc(g.q)}" style="font:bold 14px Arial,sans-serif;color:#0077c8">Δείτε όλα τα αποτελέσματα</a></p>`;
  }).join('');
  return `<div style="max-width:600px;margin:0 auto;padding:20px;font:15px/1.5 Arial,sans-serif;color:#0b2540">
    <div style="font:bold 18px Arial,sans-serif;letter-spacing:.12em">REALTEG REAL ESTATE</div>
    <p style="margin:18px 0 0">Γεια σας${name ? ' ' + esc(name) : ''},<br>υπάρχουν νέα ακίνητα που ταιριάζουν στις αποθηκευμένες αναζητήσεις σας:</p>
    ${blocks}
    <hr style="border:0;border-top:1px solid #dde6ee;margin:26px 0 12px">
    <p style="font:12px/1.5 Arial,sans-serif;color:#7d8fa3;margin:0">Λαμβάνετε αυτό το email επειδή ενεργοποιήσατε ειδοποιήσεις στον λογαριασμό σας στο realteg.com. Μπορείτε να τις απενεργοποιήσετε ανά αναζήτηση από τον <a href="${SITE}/logariasmos.html#anazitiseis" style="color:#7d8fa3">λογαριασμό σας</a>. Realteg Real Estate, Αγίου Δημητρίου 27, Σπάτα.</p></div>`;
}
async function sendEmail(to, subject, html) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: 'info@realteg.com', subject, html, headers: { 'List-Unsubscribe': `<${SITE}/logariasmos.html#anazitiseis>` } })
  });
  if (!r.ok) throw new Error('Resend ' + r.status + ' ' + (await r.text()).slice(0, 200));
}

/* ---------- κύρια ροή ---------- */
module.exports = async (req, res) => {
  const send = (code, obj) => { console.log('alerts:', JSON.stringify(obj)); res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); return res.status(code).send(JSON.stringify(obj, null, 2)); };
  const secret = process.env.CRON_SECRET;
  if (!secret || (req.headers.authorization || '') !== 'Bearer ' + secret) return send(401, { error: 'Μη εξουσιοδοτημένο' });
  const url = new URL(req.url, 'http://x');
  const dry = url.searchParams.get('dry') === '1';
  const report = { dry, users: 0, withAlerts: 0, emails: 0, newProps: 0, baselined: 0, skipped: [], errors: [] };
  try {
    if (!process.env.FIREBASE_SERVICE_ACCOUNT) return send(500, { error: 'Λείπει το FIREBASE_SERVICE_ACCOUNT' });
    if (!dry && !process.env.RESEND_API_KEY) return send(500, { error: 'Λείπει το RESEND_API_KEY' });
    const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    const [M, live, token] = await Promise.all([loadMatcher(), loadLive(), accessToken(sa)]);
    report.liveCount = live.length;

    const docs = (await listUsers(token, sa.project_id)).filter(d => Array.isArray(d.data.searches) && d.data.searches.some(s => s && s.alerts));
    report.users = docs.length;
    const info = await authInfo(token, sa.project_id, docs.map(d => d.uid));

    for (const d of docs) {
      const acct = info.get(d.uid);
      if (!acct || !acct.email || !acct.verified || acct.disabled) { report.skipped.push('ανεπιβεβαίωτο/απενεργοποιημένο email'); continue; }
      report.withAlerts++;
      let changed = false, groups = [];
      const next = d.data.searches.map(s => {
        if (!s || !s.alerts || typeof s.q !== 'string') return s;
        let matches;
        try { const st = M.stateFromQuery(new URLSearchParams(s.q)); st.favOnly = false; matches = live.filter(p => M.matchesProp(p, st)); }
        catch (e) { report.errors.push('αναζήτηση ' + s.id + ': ' + e.message); return s; }
        const ids = matches.map(p => String(p.id));
        const seenArr = Array.isArray(s.seen) ? s.seen.map(String) : null;
        if (!seenArr) { report.baselined++; changed = true; return { ...s, seen: ids.slice(0, SEEN_CAP) }; }
        const seen = new Set(seenArr);
        const fresh = matches.filter(p => !seen.has(String(p.id)));
        if (fresh.length) { groups.push({ name: s.name || 'Αναζήτηση', q: s.q, props: fresh }); report.newProps += fresh.length; }
        const idsCapped = ids.slice(0, SEEN_CAP);
        if (idsCapped.length !== seenArr.length || idsCapped.some(i => !seen.has(i))) changed = true;
        return { ...s, seen: idsCapped };
      });

      if (groups.length) {
        if (report.emails >= MAX_EMAILS) { report.skipped.push('όριο αποστολών· συνεχίζεται αύριο'); continue; }   // δεν αποθηκεύουμε το seen ώστε να σταλεί αύριο
        if (!dry) {
          const total = groups.reduce((n, g) => n + g.props.length, 0);
          const subject = groups.length === 1 ? `${total} ${total === 1 ? 'νέο ακίνητο' : 'νέα ακίνητα'}: ${groups[0].name}`.slice(0, 120) : `${total} νέα ακίνητα στις αναζητήσεις σας`;
          try { await sendEmail(acct.email, subject, emailHTML(d.data.name || '', groups)); }
          catch (e) { report.errors.push('email: ' + e.message); continue; }     // αποτυχία: δεν ενημερώνουμε το seen, θα ξαναδοκιμαστεί
          await sleep(700);
        }
        report.emails++;
      }
      if (changed && !dry) {
        const ok = await saveSearches(token, d, next);
        if (!ok) report.errors.push('δεν αποθηκεύτηκε το seen (ο χρήστης άλλαξε τα δεδομένα του· θα ξαναϋπολογιστεί)');
      }
    }
    return send(200, report);
  } catch (e) {
    report.errors.push(e.message);
    return send(500, report);
  }
};
