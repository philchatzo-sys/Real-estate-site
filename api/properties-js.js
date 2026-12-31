/* Realteg: σύνδεση με το iList CRM.
   Τρέχει στον server του Vercel (όχι στον browser), γι' αυτό το token δεν φαίνεται ποτέ στους επισκέπτες.
   Το token μπαίνει ΜΟΝΟ στο Vercel: Settings → Environment Variables → ILIST_TOKEN */

const BASE = 'https://properties.e-agents.cloud/api/v2';
const TOKEN = process.env.ILIST_TOKEN;

/* Αν κάποιο από αυτά τα δύο paths διαφέρει στο documentation, αλλάζει εδώ */
const MAP_PATHS = ['/properties/search/map', '/properties/map', '/properties/map/search'];
const DETAIL_PATH = id => '/properties/' + id;

const memo = { details: new Map(), mapPath: null, last: null };      // μνήμη μεταξύ κλήσεων (όσο ζει ο server)
const TTL = 30 * 60 * 1000;

const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const num = v => {
  if (v == null || v === '') return 0;
  let t = String(v).replace(/[^\d.,]/g, '');
  if (/^\d{1,3}([.,]\d{3})+$/.test(t)) t = t.replace(/[.,]/g, '');           // χιλιάδες: 900.000 ή 900,000 ή 2.950.000
  else if (/,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');    // δεκαδικά: 5,56
  else t = t.replace(/,/g, '');
  const n = parseFloat(t); return isNaN(n) ? 0 : n;
};

async function call(path, { method = 'GET', body, query } = {}) {
  const url = BASE + path + '?' + new URLSearchParams({ culture: 'el', ...(query || {}) });
  const r = await fetch(url, {
    method,
    headers: { 'X-Token-Key': TOKEN, 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Language': 'el' },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!r.ok) { const e = new Error('HTTP ' + r.status + ' ' + path); e.status = r.status; throw e; }
  return r.json();
}

async function callRetry(path, opts, tries = 5) {
  let last;
  for (let k = 0; k < tries; k++) {
    try { return await call(path, opts); }
    catch (e) {
      last = e;
      const wait = e.status === 429 ? 1500 * (k + 1) : 400 * (k + 1);     // 429 = το iList μας περιορίζει: περιμένουμε περισσότερο
      await new Promise(r => setTimeout(r, wait));
    }
  }
  throw last;
}

async function allProperties(report) {
  const out = []; const seen = new Set(); let total = 0;
  for (let page = 1; page <= 60; page++) {
    const j = await callRetry('/properties/search', { method: 'POST', body: {}, query: { page } });
    const rows = Array.isArray(j) ? j : (j.data || []);
    let added = 0;
    rows.forEach(p => { if (!seen.has(p.id)) { seen.add(p.id); out.push(p); added++; } });
    report.pages = page; report.total = j.total; total = +j.total || total;
    if (!added) break;                                   // καμία νέα εγγραφή: τέλος
    if (total && out.length >= total) break;             // πήραμε όσα δηλώνει το total
    if (!total && !j.nextPage) break;                    // αν δεν υπάρχει total, βασιζόμαστε στο nextPage
  }
  if (total && out.length < total * 0.9) throw new Error('Ελλιπή αποτελέσματα: ' + out.length + ' από ' + total);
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
  const deadline = now + 18000; let i = 0, ok = 0, fail = 0, throttled = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {       // λίγες παράλληλες κλήσεις, για να μη μας περιορίζει το iList
    while (i < todo.length && Date.now() < deadline && throttled < 5) {
      const id = todo[i++];
      try { memo.details.set(id, { t: Date.now(), d: await callRetry(DETAIL_PATH(id), undefined, 2) }); ok++; }
      catch (e) { fail++; report.detailError = e.message; if (e.status === 429) throttled++; }
    }
  }));
  report.detailsFetched = ok; report.detailsFailed = fail; report.detailsSkippedForThrottle = throttled >= 5;
}

/* ---------- κωδικός ακινήτου από το iList ----------
   Το iList δίνει κάθε ακίνητο με εσωτερικό id (το χρησιμοποιούμε στα links) και με τον κωδικό που βλέπετε στο CRM.
   Δοκιμάζουμε τα πιθανά ονόματα πεδίου. Αν κανένα δεν υπάρχει, εμφανίζεται το id.
   Για να δείτε ποια πεδία στέλνει το iList: /api/properties-js?debug=fields&id=<id ακινήτου> */
const CODE_KEYS = ['code', 'propertyCode', 'property_code', 'referenceCode', 'refCode', 'reference', 'referenceId', 'refId', 'ref', 'listingCode', 'publicCode', 'customCode', 'externalCode', 'externalId'];
function pickCode(p, d) {
  for (const src of [p, d]) {
    if (!src) continue;
    for (const k of CODE_KEYS) {
      const v = src[k];
      if (typeof v === 'string' && v.trim() && v.length <= 40) return v.trim();
      if (typeof v === 'number' && v) return String(v);
    }
  }
  return '';
}

/* ---------- χαρακτηριστικά για τα φίλτρα (παροχές, χαρακτηριστικά, θέα) ----------
   Διαβάζονται από τα πεδία του iList και από το κείμενο της αγγελίας. Μια λέξη που προηγείται «χωρίς/δεν» δεν μετράει. */
const n2 = s => norm(s).replace(/ς/g, 'σ');
const FEAT_RX = {
  heat_floor: /ενδοδαπεδι|underfloor|floor heating/,
  heat_central: /κεντρικη θερμανση|central heating/,
  heat_auto: /αυτονομη θερμανση|autonomous heating|independent heating|individual heating/,
  gas: /φυσικο αεριο|natural gas/,
  fireplace: /τζακι|fireplace/,
  pool: /πισινα|swimming pool|\bpool\b/,
  ev: /φορτιστ|ev charg|electric vehicle charg/,
  garden: /κηπο|garden/,
  furnished: /(?<![μν]η )(?<!αν)επιπλωμεν|(?<!un)furnished/,
  luxury: /πολυτελ|luxur/,
  student: /φοιτητ|student/,
  invest: /επενδυτικ|επενδυση|investment/,
  golden: /golden visa|χρυση βιζα/,
  exclusive: /αποκλειστικ|exclusive/,
  construction: /υπο κατασκευη|under construction/,
  renovated: /ανακαινισμεν|renovated|refurbished/,
  view_sea: /θεα\s+\S{0,12}\s*\S{0,6}\s*θαλασσ|sea view|view of the sea|seaview/,
  view_mountain: /θεα\s+\S{0,12}\s*\S{0,6}\s*βουν|mountain view/,
  view_city: /θεα\s+\S{0,12}\s*\S{0,6}\s*πολη|city view/,
  view_green: /θεα\s+\S{0,12}\s*\S{0,6}\s*πρασιν|green view/,
  view_lake: /θεα\s+\S{0,12}\s*\S{0,6}\s*λιμν|lake view/,
  view_park: /θεα\s+\S{0,12}\s*\S{0,6}\s*παρκ|park view/,
  view_monument: /θεα\s+\S{0,16}\s*\S{0,6}\s*(ακροπολ|μνημει|λυκαβηττ)|acropolis view/,
  view_panoramic: /πανοραμικ|panoramic/
};
const FEAT_SKIP = new Set(['office', 'images', 'photos', 'files', 'documents', 'agent', 'agents', 'owner', 'owners', 'contacts', 'auctions']);
function labelsOf(o, out = [], depth = 0) {
  if (o == null || depth > 4) return out;
  if (typeof o === 'string') { if (o.length <= 2500) out.push(o); }
  else if (Array.isArray(o)) o.forEach(x => labelsOf(x, out, depth + 1));
  else if (typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (!FEAT_SKIP.has(k)) labelsOf(v, out, depth + 1); }
  return out;
}
function detectFeat(p, d, extra) {
  /* τα «characteristics» του iList έχουν τη μορφή {title:'Θέρμανση', types:['Αυτόνομη']}: φτιάχνουμε φράσεις «τίτλος τύπος» και «τύπος τίτλος» */
  const pairs = [];
  (Array.isArray(d && d.characteristics) ? d.characteristics : []).forEach(c => {
    const t = String(c.title || ''), ty = Array.isArray(c.types) ? c.types : [];
    pairs.push(t + ' ' + ty.join(' '));
    ty.forEach(x => {
      pairs.push(t + ' ' + x); pairs.push(x + ' ' + t); pairs.push(x);
      const nt = n2(t), nx = n2(String(x));
      if (/τυποσ θερμανσησ/.test(nt) && /αυτονομ|ατομικ/.test(nx)) pairs.push('αυτονομη θερμανση');
      if (/τυποσ θερμανσησ/.test(nt) && /κεντρικ/.test(nx)) pairs.push('κεντρικη θερμανση');
      if (/θεα/.test(nt) && /αστικ/.test(nx)) pairs.push('θεα πολη');
    });
  });
  const segs = labelsOf(d).concat(pairs).concat(labelsOf({ flags: p.flags, features: p.features, tags: p.tags }), extra || []).map(n2);
  const out = [];
  for (const [key, rx] of Object.entries(FEAT_RX)) {
    const g = new RegExp(rx.source, 'g');
    let found = false;
    for (const s of segs) {
      let m; g.lastIndex = 0;
      while ((m = g.exec(s))) {
        const before = s.slice(Math.max(0, m.index - 22), m.index).split(/[,.;:|()\n]/).pop();
        if (!/(χωρισ|οχι |δεν |without|\bno |\bnot )/.test(before)) { found = true; break; }
        if (m[0].length === 0) g.lastIndex++;
      }
      if (found) break;
    }
    if (found) out.push(key);
  }
  return out;
}

const TYPE_BY_SUB = [
  [/διαμερισμα|apartment|studio|γκαρσονιερα|loft|λοφτ|στουντιο/, 'Διαμερίσματα'],
  [/μεζονετα|maisonette|duplex|ντουπλεξ/, 'Μεζονέτες'],
  [/μονοκατοικια|detached|villa|βιλα|μπανγκαλοου|bungalow|αγροικια|farm|ημιαυτονομη|semi/, 'Μονοκατοικίες']
];
const SUB_NAME = [
  [/^διαμερισμα|apartment|studio|γκαρσονιερα|loft/, 'Διαμέρισμα'], [/πολυκατοικια|κτιριο|residential building/, 'Κτίριο'], [/συγκροτημα|complex/, 'Συγκρότημα'],
  [/μεζονετα|maisonette|duplex/, 'Μεζονέτα'], [/βιλα|villa/, 'Βίλα'], [/μονοκατοικια|detached|bungalow|αγροικια|farm|ημιαυτονομη|semi/, 'Μονοκατοικία'],
  [/ξενοδοχειο|hotel/, 'Ξενοδοχείο'], [/βιομηχαν|βιοτεχν|industrial/, 'Βιομηχανικός χώρος'], [/γραφειο|^office/, 'Γραφείο'], [/καταστημα|shop/, 'Κατάστημα'],
  [/parking|πάρκινγκ|παρκινγκ|θεση στασης/, 'Πάρκινγκ'], [/αγροτεμαχιο|parcel|land field/, 'Αγροτεμάχιο'], [/οικοπεδο|land plot|land area|γη/, 'Οικόπεδο']
];

function mapType(p) {
  const s = norm(p.subCategory);
  if (p.categoryId === 2) return 'Επαγγελματικά';
  if (p.categoryId === 3) return 'Γη';
  if (p.categoryId === 1) { for (const [re, t] of TYPE_BY_SUB) if (re.test(s)) return t; return 'Λοιπά'; }
  return 'Λοιπά';
}
function mapSub(p, type) {
  const s = norm(p.subCategory);
  for (const [re, n] of SUB_NAME) if (re.test(s)) return n;
  return undefined;
}

const FLOORS = [[/2nd basement/gi,'2ο υπόγειο'],[/semi-basement/gi,'Ημιυπόγειο'],[/basement/gi,'Υπόγειο'],[/elevated ground floor/gi,'Υπερυψωμένο ισόγειο'],[/ground floor/gi,'Ισόγειο'],[/mezzanine/gi,'Ημιόροφος'],[/penthouse/gi,'Ρετιρέ'],
  [/\b(\d+)(st|nd|rd|th)\b/gi,'$1ος'],[/17th \+/gi,'17ος+']];
function floorEl(t){ let s = String(t || ''); FLOORS.forEach(([re, r]) => { s = s.replace(re, r); }); return s; }

function cleanText(txt, office) {
  let t = String(txt || '');
  if (office && office.name) { const i = t.indexOf(office.name); if (i > 0) t = t.slice(0, i); }
  t = t.replace(/\s*Τιμή:\s*€?[\d.,]+\.?\s*$/, '').trim();
  return t;
}


const AREA_EL = {
  'marathonas':'Μαραθώνας','koropi':'Κορωπί','spata':'Σπάτα','paiania':'Παιανία','peania':'Παιανία','glyfada':'Γλυφάδα','vouliagmeni':'Βουλιαγμένη','voula':'Βούλα','vari':'Βάρη','varkiza':'Βάρκιζα',
  'lagonisi':'Λαγονήσι','saronida':'Σαρωνίδα','anavyssos':'Ανάβυσσος','kalyvia':'Καλύβια','kalivia':'Καλύβια','markopoulo':'Μαρκόπουλο','keratea':'Κερατέα','loutsa':'Λούτσα','rafina':'Ραφήνα','pikermi':'Πικέρμι',
  'artemida':'Αρτέμιδα','nea makri':'Νέα Μάκρη','agios stefanos':'Άγιος Στέφανος','kifisia':'Κηφισιά','kifissia':'Κηφισιά','ekali':'Εκάλη','dionysos':'Διόνυσος','penteli':'Πεντέλη','melissia':'Μελίσσια',
  'marousi':'Μαρούσι','maroussi':'Μαρούσι','chalandri':'Χαλάνδρι','halandri':'Χαλάνδρι','vrilissia':'Βριλήσσια','agia paraskevi':'Αγία Παρασκευή','papagou':'Παπάγου','cholargos':'Χολαργός','holargos':'Χολαργός',
  'psychiko':'Ψυχικό','filothei':'Φιλοθέη','athens':'Αθήνα','piraeus':'Πειραιάς','peristeri':'Περιστέρι','aigaleo':'Αιγάλεω','egaleo':'Αιγάλεω','elefsina':'Ελευσίνα','megara':'Μέγαρα','aspropyrgos':'Ασπρόπυργος',
  'acharnes':'Αχαρνές','acharnai':'Αχαρνές','thrakomakedones':'Θρακομακεδόνες','varibobi':'Βαρυμπόμπη','tatoi':'Τατόι','drosia':'Δροσιά','stamata':'Σταμάτα','rodopoli':'Ροδόπολη','ano liosia':'Άνω Λιόσια',
  'zefyri':'Ζεφύρι','kallithea':'Καλλιθέα','nea smyrni':'Νέα Σμύρνη','palaio faliro':'Παλαιό Φάληρο','alimos':'Άλιμος','elliniko':'Ελληνικό','argyroupoli':'Αργυρούπολη','agios dimitrios':'Άγιος Δημήτριος',
  'dafni':'Δάφνη','ilioupoli':'Ηλιούπολη','vyronas':'Βύρωνας','kaisariani':'Καισαριανή','zografou':'Ζωγράφου','galatsi':'Γαλάτσι','nea ionia':'Νέα Ιωνία','irakleio':'Ηράκλειο','metamorfosi':'Μεταμόρφωση',
  'lykovrysi':'Λυκόβρυση','pefki':'Πεύκη','nea erythraia':'Νέα Ερυθραία','kryoneri':'Κρυονέρι','gerakas':'Γέρακας','pallini':'Παλλήνη','kantza':'Κάντζα','anthousa':'Ανθούσα','kalamos':'Κάλαμος','oropos':'Ωρωπός',
  'schinias':'Σχινιάς','nea peramos':'Νέα Πέραμος','salamina':'Σαλαμίνα','aegina':'Αίγινα','porto rafti':'Πόρτο Ράφτη','vravrona':'Βραυρώνα','palaia fokaia':'Παλαιά Φώκαια','kalyvia thorikou':'Καλύβια Θορικού',
  'lavrio':'Λαύριο','lavreotiki':'Λαυρεωτική','sounio':'Σούνιο','legrena':'Λεγρενά','thorikos':'Θορικός','kropia':'Κρωπία','mesogeia':'Μεσόγεια','attiki':'Αττική','attica':'Αττική','glika nera':'Γλυκά Νερά',
  'ano glyfada':'Άνω Γλυφάδα','kato glyfada':'Κάτω Γλυφάδα','kolonaki':'Κολωνάκι','pagrati':'Παγκράτι','syntagma':'Σύνταγμα','nea filadelfeia':'Νέα Φιλαδέλφεια','chalkida':'Χαλκίδα','thiva':'Θήβα',
  'vilia':'Βίλια','kineta':'Κινέτα','loutraki':'Λουτράκι','corinth':'Κόρινθος','nafplio':'Ναύπλιο','kalamaki':'Καλαμάκι','agios kosmas':'Άγιος Κοσμάς','trachones':'Τράχωνες','pikrodafni':'Πικροδάφνη',
  'ano voula':'Άνω Βούλα','megali vrysi':'Μεγάλη Βρύση','kopanas':'Κοπανάς','koropi attikis':'Κορωπί','ag. stefanos':'Άγιος Στέφανος','agioi anargyroi':'Άγιοι Ανάργυροι','nea chalkidona':'Νέα Χαλκηδόνα'
};

Object.assign(AREA_EL, {
  'Kalivia Thorikou':'Καλύβια Θορικού','Neos Kosmos':'Νέος Κόσμος','Petroupoli':'Πετρούπολη','Artemida (Loutsa)':'Αρτέμιδα (Λούτσα)','Center - Port':'Κέντρο - Λιμάνι',
  'Thermos':'Θέρμο','Aspropirgos':'Ασπρόπυργος','Diakopto':'Διακοπτό','Tamines':'Ταμύνες','Nilea':'Νηλέα','Petralona':'Πετράλωνα','Exarchia - Neapoli':'Εξάρχεια - Νεάπολη',
  'Gargalianoi':'Γαργαλιάνοι','Stira':'Στύρα','Historic Center':'Ιστορικό Κέντρο','Iraklio':'Ηράκλειο','Anoixi':'Άνοιξη','Nea Philadelfia':'Νέα Φιλαδέλφεια','Kranidi':'Κρανίδι',
  'Ampelokipoi - Pentagon':'Αμπελόκηποι - Πεντάγωνο','Kallipoli - Freattida':'Καλλίπολη - Φρεαττύδα','Magoula':'Μαγούλα','Naxos':'Νάξος','Mallia':'Μάλια','Neo Psychiko':'Νέο Ψυχικό',
  'Echedoros':'Εχέδωρος','Thermi':'Θέρμη','Dytikis Achaias':'Δυτική Αχαΐα','Evosmos':'Εύοσμος','Ierapetra':'Ιεράπετρα','Lamia':'Λαμία','Gazi - Metaxourgio - Votanikos':'Γκάζι - Μεταξουργείο - Βοτανικός',
  'Center':'Κέντρο','Agios Ioannis':'Άγιος Ιωάννης','Panorama':'Πανόραμα','Port':'Λιμάνι','Akti Nireos':'Άκτη Νηρέως','Agia Anna':'Αγία Άννα','Neapoli Exarcheion':'Νεάπολη Εξαρχείων',
  'Panagia':'Παναγία','Plaka':'Πλάκα','Nea Zoi':'Νέα Ζωή','Agios Nikolaos':'Άγιος Νικόλαος','Prasinos Lofos':'Πράσινος Λόφος','Agios Aimilianos':'Άγιος Αιμιλιανός',
  'Elinoroson':'Ελληνορώσων','Anthoupoli':'Ανθούπολη','Alyki':'Αλυκή','Patima':'Πάτημα','Neo Risio':'Νέο Ρύσιο'
});
const areaKey = t => norm(t).replace(/[^a-z0-9. ]/g, ' ').replace(/\s+/g, ' ').trim();
const AREA_N = {}; Object.keys(AREA_EL).forEach(k => { AREA_N[areaKey(k)] = AREA_EL[k]; });

/* περιοχές που ανήκουν σε άλλη: τις μετατρέπουμε σε περιοχή (και υποπεριοχή) */
const PLACE_FIX = { 'imeros pefkos': ['Σπάτα', ''], 'giourgia': ['Αρτέμιδα', ''], 'chamolia': ['Μαρκόπουλο', 'Χαμολιά'], 'vivlos': ['Νάξος', 'Βίβλος'] };
function placeOf(p) {
  const f = PLACE_FIX[areaKey(p.area)] || PLACE_FIX[areaKey(p.subArea)];
  return f ? { area: f[0], subArea: f[1] } : { area: areaEl(p.area), subArea: areaEl(p.subArea) };
}
const hasGreek = t => /[\u0370-\u03ff]/.test(String(t || ''));
function sqmGr(n){ n = Math.round(Number(n) * 100) / 100; const p = n.toFixed(2).replace(/\.?0+$/, '').split('.'); return p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (p[1] ? ',' + p[1] : ''); }
const areaEl = t => { if (!t || hasGreek(t)) return t || ''; return AREA_N[areaKey(t)] || t; };
const ENERGY_EL = { 10: 'Δεν απαιτείται', 11: 'Υπό έκδοση' };
const DEAL_EL = { sale: 'προς πώληση', rent: 'προς ενοικίαση', auction: 'προς πλειστηριασμό' };

function greekDesc(o, d, p) {
  const parts = [];
  const what = (o.sub || o.type.replace(/ίδες$|ές$|ά$/, '')) + ' ' + DEAL_EL[o.deal];
  parts.push(what.charAt(0).toUpperCase() + what.slice(1) + (o.area ? ' στην περιοχή ' + o.area + (o.subArea ? ' (' + o.subArea + ')' : '') : '') + '.');
  const sz = [];
  if (o.sqm) sz.push('Το εμβαδόν είναι ' + sqmGr(o.sqm) + ' τ.μ.');
  const plot = num(d.plotSqrMeters); if (plot && o.type !== 'Γη') sz.push('βρίσκεται σε οικόπεδο ' + plot.toLocaleString('el-GR') + ' τ.μ.');
  if (sz.length) parts.push(sz.join(' και ') + '.');
  const rooms = []; if (o.beds) rooms.push(o.beds + ' δωμάτια'); if (o.baths) rooms.push(o.baths + ' μπάνια'); if (num(p.wc)) rooms.push(num(p.wc) + ' WC');
  if (rooms.length) parts.push('Αποτελείται από ' + rooms.join(', ') + '.');
  if (o.floor && o.floor !== '-') parts.push('Όροφος: ' + o.floor + '.');
  if (num(p.totalParkings)) parts.push('Διαθέτει ' + num(p.totalParkings) + ' θέσεις στάθμευσης.');
  if (d.buildingYear) parts.push('Κατασκευάστηκε το ' + d.buildingYear + (d.renovationYear ? ' και ανακαινίστηκε το ' + d.renovationYear : '') + '.');
  if (o.energy && o.energy !== '-') parts.push('Ενεργειακή κλάση: ' + o.energy + '.');
  parts.push('Για περισσότερες πληροφορίες και ραντεβού επικοινωνήστε μαζί μας.');
  return parts.join('\n').replace(/\.\./g, '.');
}


function deepStrings(o, out = [], depth = 0) {
  if (o == null || depth > 5) return out;
  if (typeof o === 'string') { if (o.length > 40) out.push(o); }
  else if (Array.isArray(o)) o.forEach(x => deepStrings(x, out, depth + 1));
  else if (typeof o === 'object') Object.values(o).forEach(x => deepStrings(x, out, depth + 1));
  return out;
}
function greekAd(d) {
  const first = cleanText(d.advertisement, d.office);
  if (hasGreek(first)) return first;
  for (const t of deepStrings(d.additionalLanguages)) { const c = cleanText(t, d.office); if (hasGreek(c)) return c; }
  return '';
}

/* Φιλική περιγραφή πλειστηριασμού από τα δομημένα στοιχεία (ίδια δομή με τη σελίδα εισαγωγής). Δεν εξαρτάται από το κείμενο του iList. */
function auctionDesc(o) {
  const nrm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const money = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sq = sqmGr(o.sqm);
  const name = o.sub || (o.type === 'Γη' ? 'Οικόπεδο' : o.type === 'Επαγγελματικά' ? 'Επαγγελματικός χώρος' : 'Ακίνητο');
  const sub = nrm(name);
  const land = /οικοπεδο|αγροτεμαχιο|εκταση|χωραφι/.test(sub) || o.type === 'Γη', parking = /parking|παρκινγκ|σταθμευσ/.test(sub);
  const detached = /μονοκατοικια|βιλα|κτιριο/.test(sub);
  const out = [name + (o.sqm ? ' ' + sq + ' τ.μ.' : '') + ' προς πώληση μέσω πλειστηριασμού' + (o.area ? ', στην περιοχή ' + o.area : '') + '.'];
  let fl = '';
  if (!land && !parking && !detached) {
    const f = nrm(o.floor), fx = { 'ισογειο': 'στο ισόγειο', 'υπογειο': 'στο υπόγειο', 'ημιυπογειο': 'στο ημιυπόγειο', 'ημιοροφοσ': 'στον ημιόροφο', 'ημιοροφος': 'στον ημιόροφο' };
    const m = f.match(/^(\d+)(\s*\+)?/);
    fl = fx[f] || (m ? 'στον ' + m[1] + 'ο όροφο' + (m[2] ? ' και άνω' : '') : '');
  }
  const yr = !land && !parking && o.year;
  if (fl && yr) out.push('Βρίσκεται ' + fl + ' και κατασκευάστηκε το ' + o.year + '.');
  else if (fl) out.push('Βρίσκεται ' + fl + '.');
  else if (yr) out.push('Κατασκευάστηκε το ' + o.year + '.');
  if (o.price > 0) {
    const pp = !parking && o.sqm > 0 ? Math.round(o.price / o.sqm / 10) * 10 : 0;
    out.push('Η τιμή εκκίνησης του πλειστηριασμού είναι ' + money(o.price) + ' €' + (pp ? ' (περίπου ' + money(pp) + ' €/τ.μ.)' : '') + '.');
  }
  out.push('Για πληροφορίες και υποστήριξη στη διαδικασία συμμετοχής επικοινωνήστε με τη Realteg Real Estate.');
  return out.join('\n\n');
}
function stripEnergyNote(t) {
  return String(t || '').replace(/ενεργειακ[όο]\s+πιστοποιητικ[όο]\s*:?\s*δεν\s+απαιτε[ιί]ται\.?/gi, '').replace(/[ \t]{2,}/g, ' ').replace(/\s+([.,])/g, '$1').trim();
}
/* Γενική εικόνα ανά τύπο για πλειστηριασμούς χωρίς πραγματική φωτογραφία (αρχεία στο /img/auction-<τύπος>.jpg) */
const MIN_REAL_PHOTOS = 1;
const GENERIC_IMG = /auction-(apartment|maisonette|house|villa|building|office|shop|industrial|hotel|land|farmland|parking)[^/]*\.(jpe?g|png)/i;
const PH_BY_SUB = [[/μεζονετ/, 'maisonette'], [/βιλα|villa/, 'villa'], [/μονοκατοικ/, 'house'], [/διαμερισμ|studio|γκαρσον|loft|λοφτ|ρετιρε|ρετιρέ/, 'apartment'],
  [/γραφει/, 'office'], [/καταστημ/, 'shop'], [/ξενοδοχ/, 'hotel'], [/αποθηκ|βιομηχαν|βιοτεχν|εργοστασ/, 'industrial'],
  [/αγροτεμαχ|εκταση|χωραφ|αγρο/, 'farmland'], [/οικοπεδ/, 'land'], [/κτιριο|κτηριο/, 'building']];
function placeholderKind(p) {
  const s = norm(p.subCategory);
  for (const [re, k] of PH_BY_SUB) if (re.test(s)) return k;
  return p.categoryId === 3 ? 'land' : p.categoryId === 2 ? 'building' : 'apartment';
}
function convert(p, det, pt) {
  const deal = p.aimId === 3 ? 'auction' : p.aimId === 2 ? 'rent' : 'sale';
  const type = mapType(p);
  const d = det || {};
  const o = {
    id: String(p.id), deal, type, sub: mapSub(p, type),
    area: placeOf(p).area, subArea: placeOf(p).subArea,
    title: [mapSub(p, type) || (type === 'Λοιπά' ? 'Ακίνητο' : type.replace(/ίδες$|ές$|ά$/, '')), deal === 'rent' ? 'προς ενοικίαση' : deal === 'auction' ? 'προς πλειστηριασμό' : 'προς πώληση'].join(' ') + (p.subArea || p.area ? ', ' + (p.subArea || p.area) : ''),
    price: p.shouldHidePrice ? 0 : num(p.price),
    sqm: num(p.sqrMeters), beds: p.rooms || 0, baths: p.bathrooms || 0,
    floor: floorEl(p.levels) || '-', year: d.buildingYear || null, energy: ENERGY_EL[d.energyClassId] || d.energyClass || '-',
    desc: '',
    images: (p.images || []).slice().sort((a, b) => a.orderNum - b.orderNum).map(i => i.url),
    date: String(d.updateDate || '').slice(0, 10),
    featured: (p.flags || []).some(f => f.title === 'Προτεινόμενα')
  };
  const code = pickCode(p, d); if (code) o.code = code;
  const park = num(p.totalParkings); if (park) o.parking = park;
  const ad = greekAd(d);
  const more = cleanText(d.description, d.office);
  /* πλειστηριασμοί: μόνο η δική μας περιγραφή (AdGr)· αν λείπει, φτιάχνεται καθαρή από τα στοιχεία — όχι η αυτόματη του iList */
  const texts = (deal === 'auction' ? [ad] : [ad, more]).filter(Boolean).map(stripEnergyNote).filter(Boolean);
  o.desc = deal === 'auction' ? auctionDesc(o) : (texts.length ? texts.join('\n\n') : greekDesc(o, d, p));
  const feat = detectFeat(p, d, texts); if (feat.length) o.feat = feat;
  const lat = parseFloat(pt ? pt.latitude : d.latitude), lng = parseFloat(pt ? pt.longitude : d.longitude);
  if (!isNaN(lat) && !isNaN(lng)) { o.lat = lat; o.lng = lng; }
  if (deal === 'auction') {                       // μόνο πραγματικές φωτογραφίες· αλλιώς η σωστή γενική εικόνα του τύπου
    const real = (o.images || []).filter(u => !GENERIC_IMG.test(u));
    /* Το iList αποθηκεύει τις εικόνες στον δικό του διακομιστή, οπότε οι γενικές εικόνες που στείλαμε παλιότερα δεν αναγνωρίζονται από το όνομα.
       Αναγνωρίζουμε τις γενικές από το όνομα αρχείου μέσα στο link (αν το iList το διατηρεί). */
    o.images = real.length >= MIN_REAL_PHOTOS ? real : ['/img/auction-' + placeholderKind(p) + '-v2.jpg'];
  }
  if (deal === 'auction') {
    const today = new Date().toISOString().slice(0, 10);
    const rounds = (p.auctions || []).filter(a => a.auctionDate).map(a => ({ ...a, day: a.auctionDate.slice(0, 10) })).sort((a, b) => a.day.localeCompare(b.day));
    const next = rounds.find(a => a.day >= today);
    if (next) { o.auctionDate = next.day; if (num(next.auctionPrice)) o.price = num(next.auctionPrice); }
    else if (rounds.length) o.expired = true;      // όλες οι ημερομηνίες έχουν περάσει: δεν εμφανίζεται στο site
  }
  return o;
}

module.exports = async (req, res) => {
  const debug = req.query && req.query.debug;
  const report = {};
  if (debug === 'chars' && TOKEN) {
    /* συγκεντρώνει τα χαρακτηριστικά (τίτλος → τύποι) από τα πρώτα ακίνητα, ώστε να δούμε όλες τις ονομασίες του iList */
    try {
      const out = { checked: 0, characteristics: {}, detected: {} };
      for (const pg of [1, 2]) {
        const j = await call('/properties/search', { method: 'POST', body: {}, query: { page: pg } });
        const rows = Array.isArray(j) ? j : (j.data || []);
        const dets = await Promise.all(rows.slice(0, 20).map(r => call(DETAIL_PATH(r.id)).then(d => [r, d]).catch(() => null)));
        for (const x of dets) {
          if (!x) continue;
          const [r, d] = x; out.checked++;
          (d.characteristics || []).forEach(c => {
            const set = out.characteristics[c.title] = out.characteristics[c.title] || {};
            (c.types && c.types.length ? c.types : ['(χωρίς τύπο)']).forEach(t => { set[t] = (set[t] || 0) + 1; });
          });
          detectFeat(r, d, [greekAd(d)]).forEach(k => { out.detected[k] = (out.detected[k] || 0) + 1; });
        }
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(200).send(JSON.stringify(out, null, 2));
    } catch (e) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.status(200).send(JSON.stringify({ error: e.message })); }
  }
  if (debug === 'fields' && TOKEN) {
    /* δείχνει ποια πεδία στέλνει το iList (μόνο ονόματα, και τιμές για πεδία που μοιάζουν με κωδικό). Δεν δείχνει προσωπικά στοιχεία. */
    try {
      const j = await call('/properties/search', { method: 'POST', body: {}, query: { page: 1 } });
      const rows = Array.isArray(j) ? j : (j.data || []);
      const id = String(req.query.id || '').replace(/\D/g, '');
      const row = rows.find(r => String(r.id) === id) || (id ? { id } : rows[0]) || {};   // με id: ζητάμε απευθείας το ακίνητο, ακόμη κι αν δεν είναι στην 1η σελίδα
      const det = row.id ? await call(DETAIL_PATH(row.id)) : {};
      const shape = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, Array.isArray(v) ? 'array(' + v.length + ')' : v === null ? 'null' : typeof v]));
      const codeLike = o => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => /code|ref|numb|num$|cod|serial|sku|erp|external|public/i.test(k) && (typeof v !== 'object')).map(([k, v]) => [k, v]));
      const agentLike = o => Object.fromEntries(Object.entries(o || {}).filter(([k]) => /partner|agent|user|consult|assign|employee|broker|office/i.test(k)).map(([k, v]) => [k, v && typeof v === 'object' ? JSON.parse(JSON.stringify(v, (kk, vv) => /mail|phone|mobile|tel/i.test(kk) ? undefined : vv)) : v]));
      const out = {
        agentLikeInList: agentLike(row), agentLikeInDetail: agentLike(det),
        propertyId: row.id, pickedCode: pickCode(row, det) || '(δεν βρέθηκε: θα φαίνεται το id)',
        listKeys: shape(row), detailKeys: shape(det),
        codeLikeInList: codeLike(row), codeLikeInDetail: codeLike(det),
        flagTitles: (row.flags || []).map(f => f.title),
        characteristics: (det.characteristics || []).slice(0, 60),
        featuresDetected: detectFeat(row, det, [greekAd(det), cleanText(det.description, det.office)])
      };
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(200).send(JSON.stringify(out, null, 2));
    } catch (e) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.status(200).send(JSON.stringify({ error: e.message })); }
  }
  if (debug === 'lang' && req.query.id && TOKEN) {
    /* δοκιμή: ποιος τρόπος ζητά ελληνικά κείμενα από το iList; (δεν αποκαλύπτει το token) */
    const id = String(req.query.id).replace(/\D/g, '');
    const hv = [['Accept-Language', 'el'], ['Accept-Language', 'el-GR'], ['Accept-Language', 'gr'], ['X-Language', 'el'], ['Language', 'el'], ['X-Lang', 'el'], ['X-Locale', 'el'], ['Content-Language', 'el'], ['Lang', 'el']];
    const qv = ['lang=el', 'language=el', 'languageCode=el', 'locale=el', 'lng=el', 'culture=el', 'lang=gr', 'language=gr', 'langId=1', 'languageId=1', 'lang=el-GR', 'lang=EL'];
    const tries = [];
    for (const [k, v] of hv) tries.push({ name: 'header ' + k + ': ' + v, path: DETAIL_PATH(id), h: { [k]: v } });
    for (const q of qv) tries.push({ name: 'query ?' + q, path: DETAIL_PATH(id) + '?' + q, h: {} });
    const results = [];
    for (const t of tries) {
      try {
        const r = await fetch(BASE + t.path, { headers: { 'X-Token-Key': TOKEN, Accept: 'application/json', ...t.h } });
        const d = await r.json();
        results.push({ try: t.name, status: r.status, greekTitle: hasGreek(d.title), greekAd: hasGreek(d.advertisement), ad: String(d.advertisement || '').slice(0, 60) });
      } catch (e) { results.push({ try: t.name, error: e.message }); }
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.status(200).send(JSON.stringify(results, null, 1));
  }
  if (debug && req.query.id && TOKEN) {
    try {
      const d = await callRetry(DETAIL_PATH(String(req.query.id).replace(/\D/g, '')));
      const cut = s => s == null ? s : String(s).slice(0, 160);
      const out = { id: d.id, title: cut(d.title), advertisement: cut(d.advertisement), description: cut(d.description),
        additionalLanguages: JSON.stringify(d.additionalLanguages || []).slice(0, 700), greekAdFound: cut(greekAd(d)),
        images: (d.images || []).slice(0, 12).map(i => ({ url: cut(i.url), orderNum: i.orderNum, keys: Object.keys(i) })) };
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(200).send(JSON.stringify(out, null, 2));
    } catch (e) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.status(200).send(JSON.stringify({ error: e.message })); }
  }
  try {
    if (!TOKEN) { report.status = 'ILIST_TOKEN λείπει'; throw new Error('no token'); }
    const rows = (await allProperties(report)).filter(p => !p.isProject);
    const pts = await coordsMap(report);
    /* Για τους πλειστηριασμούς (εκατοντάδες) ΔΕΝ ζητάμε λεπτομέρειες ένα-ένα: η περιγραφή φτιάχνεται από τα στοιχεία της λίστας
       και έτσι δεν υπερφορτώνουμε το iList (σφάλμα 429). Λεπτομέρειες μόνο για πωλήσεις/ενοικιάσεις. */
    await details(rows.filter(p => !(pts.size && p.aimId === 3)).map(p => p.id), report);
    const all = rows.map(p => convert(p, (memo.details.get(p.id) || {}).d, pts.get(String(p.id))));
    const list = all.filter(x => !x.expired);
    report.expiredAuctionsHidden = all.length - list.length;
    report.fromIlistRaw = rows.length;
    report.imagesInList = { withImages: list.filter(x => x.images && x.images.length).length, withoutImages: list.filter(x => !(x.images && x.images.length)).length, auctionsWithImages: list.filter(x => x.deal === 'auction' && x.images && x.images.length).length, auctionsTotal: list.filter(x => x.deal === 'auction').length };
    report.auctionSample = all.filter(x => x.deal === 'auction').slice(0, 60).map(x => ({ id: x.id, imgs: (x.images || []).length, code: x.code, sub: x.sub || x.type, area: x.area, price: x.price, date: x.auctionDate, hiddenAsExpired: !!x.expired }));
    report.status = 'ok'; report.count = list.length;
    report.byDeal = list.reduce((m, x) => (m[x.deal] = (m[x.deal] || 0) + 1, m), {});
    report.unknownAreas = [...new Set(list.map(x => x.area).concat(list.map(x => x.subArea)).filter(a => a && !hasGreek(a)))];
    report.byType = list.reduce((m, x) => (m[x.type] = (m[x.type] || 0) + 1, m), {}); report.withCoords = list.filter(x => x.lat).length;
    if (debug) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.status(200).send(JSON.stringify(report, null, 2)); }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=86400, stale-if-error=86400');
    const body = '(function(){var L=' + JSON.stringify(list).replace(/</g, '\\u003c') + ';PROPERTIES.length=0;L.forEach(function(x){PROPERTIES.push(x)});window.ILIST_LIVE=true;})();';
    memo.last = body;                                    // τελευταία σωστή λίστα (για περιπτώσεις που το iList αργεί ή αποτύχει)
    return res.status(200).send(body);
  } catch (e) {
    report.error = e.message;
    if (debug) { res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.status(200).send(JSON.stringify(report, null, 2)); }
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    /* Σε αποτυχία ΔΕΝ στέλνουμε τα δείγματα με κωδικό 200 (θα αποθηκεύονταν στην κρυφή μνήμη). Προτιμάμε την τελευταία σωστή λίστα ή σφάλμα 503 που δεν αποθηκεύεται, ώστε να συνεχίσει να σερβίρεται η προηγούμενη σωστή έκδοση. */
    if (memo.last){ res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=20'); return res.status(200).send(memo.last); }
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).send('/* iList: προσωρινό πρόβλημα */window.ILIST_LIVE=false;');
  }
};
