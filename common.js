/* Κοινές συναρτήσεις για όλες τις σελίδες. Δεν χρειάζεται να το αλλάξετε. */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const eur = n => new Intl.NumberFormat('el-GR').format(n) + '€';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate = d => new Intl.DateTimeFormat('el-GR', {day:'numeric', month:'long', year:'numeric'}).format(new Date(d + 'T00:00:00'));
const DEALS = { sale:{label:'Πώληση'}, auction:{label:'Πλειστηριασμός'}, rent:{label:'Ενοικίαση'} };
/* Τύποι ακινήτων, με τη σειρά που εμφανίζονται στα φίλτρα. key = ό,τι γράφετε στο data.js, one = πώς εμφανίζεται στην κάρτα */
const TYPES = [
  {key:'Επαγγελματικά', one:'Επαγγελματικός χώρος'},
  {key:'Διαμερίσματα',  one:'Διαμέρισμα'},
  {key:'Μονοκατοικίες', one:'Μονοκατοικία'},
  {key:'Μεζονέτες',     one:'Μεζονέτα'},
  {key:'Γη',            one:'Οικόπεδο / γη'},
  {key:'Λοιπά',         one:'Άλλο ακίνητο'}
];
const typeLabel = p => p.type === 'Λοιπά' && p.sub ? p.sub : (TYPES.find(t => t.key === p.type) || {one:p.type}).one;
/* κωδικός ακινήτου όπως τον έχει το iList CRM (αν δεν υπάρχει, το id) */
/* Στους πλειστηριασμούς δεν εμφανίζεται ο κωδικός της πηγής· εσωτερικά χρησιμοποιείται το id του iList. */
const codeOf = p => String(p.deal === 'auction' ? (p.id || '') : (p.code || p.id || ''));
const showCode = p => true;
/* Εμβαδόν: 1.532,62 (τελεία χιλιάδων, κόμμα δεκαδικών) */
const sqmF = n => { n = Number(n); if (!isFinite(n)) return ''; const r = Math.round(n * 100) / 100, p = r.toFixed(2).replace(/\.?0+$/, '').split('.'); return p[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (p[1] ? ',' + p[1] : ''); };
const propUrl = p => 'akinito.html?id=' + encodeURIComponent(p.id);
const telHref = n => { const d = (n || CONFIG.phone).replace(/[^\d+]/g, ''); return 'tel:' + (d.startsWith('+') ? d : '+30' + d); };
const allPhones = () => [CONFIG.phone, ...[...(CONFIG.mobiles || [])].sort()];   // σταθερό πρώτα, μετά τα κινητά (690… πριν το 693…)

function daysUntil(d){
  const today = new Date(); today.setHours(0,0,0,0);
  return Math.round((new Date(d + 'T00:00:00') - today) / 864e5);
}
function pinLabel(p){ return '€' + new Intl.NumberFormat('el-GR').format(p.price); }
function bedsLabel(p){ if (p.deal === 'auction') return ''; return p.beds ? p.beds + ' υπν.' : (p.type === 'Διαμερίσματα' ? 'Γκαρσονιέρα' : ''); }

function placeholderSVG(type){
  const house = '<path d="M90 150 L160 90 L230 150 V190 H90Z" fill="#fff" stroke="#005fa3" stroke-width="6" stroke-linejoin="round"/><rect x="145" y="150" width="30" height="40" fill="#f26b0f"/>';
  const icons = {
    'Γη':'<path d="M30 150 L120 90 L210 130 L290 80" fill="none" stroke="#005fa3" stroke-width="6" stroke-linecap="round"/><path d="M30 170 H290" stroke="#f26b0f" stroke-width="6" stroke-linecap="round"/>',
    'Μονοκατοικίες':house, 'Μεζονέτες':house
  };
  const bld = '<rect x="110" y="70" width="100" height="120" fill="#fff" stroke="#005fa3" stroke-width="6" stroke-linejoin="round"/><g fill="#f26b0f"><rect x="126" y="88" width="20" height="16"/><rect x="174" y="88" width="20" height="16"/><rect x="126" y="122" width="20" height="16"/><rect x="174" y="122" width="20" height="16"/><rect x="146" y="158" width="28" height="32"/></g>';
  return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d9ecfa"/><stop offset="1" stop-color="#fde7d4"/></linearGradient></defs><rect width="320" height="200" fill="url(#pg)"/>${icons[type] || bld}</svg>`;
}
function thumb(p, i = 0){
  return p.images && p.images[i]
    ? `<img src="${esc(p.images[i])}" alt="${esc(p.title)}" loading="lazy">`
    : placeholderSVG(p.type);
}

/* ---------- κοινό header και footer ---------- */
/* Υποκατηγορίες για το μενού. key = ό,τι γράφετε στο πεδίο sub του data.js, label = πώς φαίνεται στο μενού, parent = τύπος αναζήτησης */
const SUB_COLS = [
  {title:'Κατοικιών', parent:'Κατοικία', icon:'M3 11l9-8 9 8M5 10v11h14V10M10 21v-6h4v6', items:[
    ['Διαμέρισμα','Διαμερισμάτων'],['Κτίριο','Κτιρίων'],['Συγκρότημα','Συγκροτημάτων'],['Μονοκατοικία','Μονοκατοικιών'],['Όροφος','Ορόφων'],
    ['Μεζονέτα','Μεζονετών'],['Μεικτής χρήσης (κατοικία)','Μεικτής χρήσης'],['Βίλα','Βιλών']]},
  {title:'Επαγγελματικών Χώρων', parent:'Επαγγελματικά', icon:'M5 21V4h9v17M14 9h5v12M9 8h1M9 12h1M9 16h1M3 21h18', items:[
    ['Ξενοδοχείο','Ξενοδοχείων'],['Βιομηχανικός χώρος','Βιομηχανικών Χώρων'],['Μεικτής χρήσης (επαγγελματικό)','Μεικτής χρήσης'],['Γραφείο','Γραφείων'],['Πάρκινγκ','Πάρκινγκ'],['Κατάστημα','Καταστημάτων']]},
  {title:'Γης', parent:'Γη', icon:'M3 18l4-6 3 3 4-7 7 10z', items:[['Αγροτεμάχιο','Αγροτεμαχίων'],['Οικόπεδο','Οικοπέδων']]}
];
const SUB_PARENT = {}; SUB_COLS.forEach(c => c.items.forEach(([k]) => SUB_PARENT[k] = c.parent));
/* αν ένα ακίνητο δεν έχει sub, βγαίνει από τον τύπο του */
const DEFAULT_SUB = {'Διαμερίσματα':'Διαμέρισμα','Μονοκατοικίες':'Μονοκατοικία','Μεζονέτες':'Μεζονέτα','Γη':'Οικόπεδο'};
const subOf = p => p.sub || DEFAULT_SUB[p.type] || '';
function megaItem(deal){
  const url = (par, k) => 'anazitisi.html?deal=' + deal + '&type=' + encodeURIComponent(par) + '&sub=' + encodeURIComponent(k);
  const cols = SUB_COLS.map(c => `<div class="mega-col"><h4><span class="mi"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${c.icon}"/></svg></span>${c.title}</h4>${c.items.map(([k, l]) => `<a href="${url(c.parent, k)}">${l}</a>`).join('')}</div>`).join('');
  return `<li class="has-mega"><a href="anazitisi.html?deal=${deal}" aria-haspopup="true" aria-expanded="false">${deal === 'auction' ? 'Πλειστηριασμοί' : DEALS[deal].label}</a><div class="mega" role="region" aria-label="${DEALS[deal].label}: τύποι ακινήτων">${cols}</div></li>`;
}
function initMega(){
  if (window.matchMedia('(max-width:920px)').matches) return;
  $$('.has-mega').forEach(li => {
    const a = li.querySelector(':scope > a'); let t;
    const open = () => { clearTimeout(t); $$('.has-mega.open').forEach(x => x !== li && close(x)); li.classList.add('open'); a.setAttribute('aria-expanded', 'true'); };
    const close = x => { x.classList.remove('open'); x.querySelector(':scope > a').setAttribute('aria-expanded', 'false'); };
    li.addEventListener('mouseenter', open);
    li.addEventListener('mouseleave', () => { t = setTimeout(() => close(li), 160); });
    li.addEventListener('focusin', open);
    li.addEventListener('focusout', e => { if (!li.contains(e.relatedTarget)) close(li); });
    li.addEventListener('keydown', e => { if (e.key === 'Escape'){ close(li); a.focus(); } });
  });
}
/* ---------- Αγγλική μετάφραση (Google Translate) ----------
   Το σενάριο της Google φορτώνεται ΜΟΝΟ αν ο επισκέπτης πατήσει «EN». Η επιλογή κρατιέται με το cookie googtrans. */
const langOn = () => /(?:^|;\s*)googtrans=\/el\/en/.test(document.cookie);
function setLang(on){
  const host = location.hostname, parts = host.split('.'), root = parts.length > 2 ? parts.slice(-2).join('.') : host;
  ['', 'domain=' + host, 'domain=.' + root].forEach(d => {
    document.cookie = 'googtrans=' + (on ? '/el/en' : '') + '; path=/; ' + d + (on ? '' : '; expires=Thu, 01 Jan 1970 00:00:00 GMT');
  });
}
function loadTranslate(){
  if (window.__gtLoaded) return; window.__gtLoaded = true;
  const h = document.createElement('div'); h.id = 'google_translate_element'; h.style.display = 'none'; document.body.appendChild(h);
  window.googleTranslateElementInit = () => new google.translate.TranslateElement({ pageLanguage: 'el', includedLanguages: 'en', autoDisplay: false }, 'google_translate_element');
  const s = document.createElement('script'); s.async = true;
  s.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
  document.body.appendChild(s);
}
function initLang(){
  const on = langOn(), btn = document.getElementById('langBtn');
  if (btn){
    btn.textContent = on ? 'ΕΛ' : 'EN';
    btn.title = on ? 'Επιστροφή στα Ελληνικά' : 'View this page in English';
    btn.onclick = () => { setLang(!on); location.reload(); };
  }
  if (on) loadTranslate();
}
function injectChrome(){
  const pre = document.body.dataset.page === 'home' ? '' : 'index.html';
  const h = $('#siteHeader');
  if (h){
    h.className = 'top';
    h.innerHTML = `<div class="wrap">
      <a class="brand" href="${pre || 'index.html'}#top" id="brand" aria-label="Realteg Real Estate, αρχική">
        <img src="logo.png" alt="Realteg" onerror="document.getElementById('brand').classList.add('nologo')">
        <span class="wordmark">REALTEG</span>
      </a>
      <nav id="nav" aria-label="Κύριο μενού"><ul>
        ${megaItem('sale')}
        ${megaItem('auction')}
        ${megaItem('rent')}
        <li><a href="${pre}#ypiresies">Υπηρεσίες</a></li>
        <li><a href="${pre}#grafeio">Το γραφείο</a></li>
        <li><a href="${pre}#epikoinonia">Επικοινωνία</a></li>
        <li class="nav-cta"><a href="katachorisi-akinitou.html"><b>Καταχώρηση ακινήτου</b></a></li>
      </ul></nav>
      <div class="top-cta">
        <a class="btn btn-primary btn-sm list-cta" href="katachorisi-akinitou.html">Καταχώρηση ακινήτου</a>
        <button type="button" class="lang-btn notranslate" translate="no" id="langBtn" aria-label="Language">EN</button>
        <span class="au-host" id="authBtn"></span>
        <button class="menu-btn" id="menuBtn" aria-label="Μενού" aria-expanded="false">☰</button>
      </div>
    </div>`;
    initMega();
    $('#menuBtn').onclick = () => { const o = $('#nav').classList.toggle('open'); $('#menuBtn').setAttribute('aria-expanded', o); };
    $$('#nav a').forEach(a => a.addEventListener('click', () => { $('#nav').classList.remove('open'); $('#menuBtn').setAttribute('aria-expanded', 'false'); }));
  }
  const f = $('#siteFooter');
  if (f){
    f.className = 'foot';
    f.innerHTML = `<div class="wrap foot-grid">
      <div class="f-brand">
        <a class="brand" href="${pre || 'index.html'}#top" id="brandF" aria-label="Realteg Real Estate, αρχική">
          <img src="logo.png" alt="Realteg" onerror="document.getElementById('brandF').classList.add('nologo')">
          <span class="wordmark">REALTEG</span>
        </a>
        <p>${esc(CONFIG.address)}</p>
      </div>
      <nav class="f-links" aria-label="Σύνδεσμοι">
        <ul>
          <li><a href="anazitisi.html?deal=sale">Πώληση</a></li>
          <li><a href="anazitisi.html?deal=auction">Πλειστηριασμοί</a></li>
          <li><a href="anazitisi.html?deal=rent">Ενοικίαση</a></li>
          <li><a href="${pre}#grafeio">Το γραφείο</a></li>
          <li><a href="katachorisi-akinitou.html" class="hl">Καταχώρηση ακινήτου</a></li>
          <li><a href="ektimisi-akinitou.html">Δωρεάν εκτίμηση ακινήτου</a></li>
          <li><a href="zitisi-akinitou.html">Καταχώρηση ζήτησης</a></li>
        </ul>
      </nav>
      <div class="f-contact">
        <h3>Επικοινωνήστε μαζί μας</h3>
        <a href="mailto:${esc(CONFIG.email)}">${esc(CONFIG.email)}</a>
        <div class="f-phones">${allPhones().map(n => `<a href="${telHref(n)}">${esc(n)}</a>`).join('')}</div>
        <small>${esc(CONFIG.hours)}</small>
      </div>
    </div>
    <div class="f-bar"><div class="wrap">
      <span>© ${new Date().getFullYear()} Realteg Real Estate. Όλα τα δικαιώματα διατηρούνται.</span>
      <a href="politiki-aporritou.html">Πολιτική Απορρήτου</a>
    </div></div>`;
  }
  initLang();
  cmpBar();
}

/* ---------- φόρμες ---------- */
function bindForms(root){
  $$('form[data-subject]', root).forEach(f => {
    f.onsubmit = async e => {
      e.preventDefault();
      const data = {}; new FormData(f).forEach((v, k) => { data[k] = k in data ? data[k] + ', ' + v : v; });   /* τα πολλαπλά checkbox ενώνονται με κόμμα */
      const note = $('.form-note', f);
      const subject = f.dataset.subject;
      const w3 = CONFIG.web3formsKey, endpoint = w3 ? 'https://api.web3forms.com/submit' : CONFIG.formEndpoint;
      if (endpoint){
        try {
          const payload = w3 ? {access_key:w3, subject:'Realteg: ' + subject, from_name:data.name || 'Επισκέπτης ιστοσελίδας', ...data} : {subject, ...data};
          const r = await fetch(endpoint, {method:'POST', headers:{'Content-Type':'application/json','Accept':'application/json'}, body:JSON.stringify(payload)});
          const j = await r.json().catch(() => ({}));
          if (!r.ok || j.success === false) throw new Error();
          f.reset(); note.className = 'form-note ok'; note.textContent = 'Το μήνυμά σας εστάλη. Θα επικοινωνήσουμε σύντομα.';
        } catch(err){
          note.className = 'form-note'; note.textContent = 'Η αποστολή απέτυχε. Καλέστε μας στο ' + CONFIG.phone + ' ή δοκιμάστε ξανά.';
        }
      } else {
        const body = Object.entries(data).map(([k,v]) => `${k}: ${v}`).join('\n');
        location.href = `mailto:${CONFIG.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
        note.className = 'form-note'; note.textContent = 'Ανοίγει το email σας για να ολοκληρώσετε την αποστολή.';
      }
    };
  });
}

/* ---------- αγαπημένα (αποθηκεύονται στον browser του επισκέπτη) ---------- */
let favs = new Set();
try { favs = new Set(JSON.parse(localStorage.getItem('realteg_favs') || '[]')); } catch(e){}
const saveFavs = () => { try { localStorage.setItem('realteg_favs', JSON.stringify([...favs])); } catch(e){} if (window.RT_AUTH && RT_AUTH.pushFavs) RT_AUTH.pushFavs(); };

/* ---------- διευθύνσεις περιοχών (ίδιος κανόνας με το api/perioxi.js) ---------- */
const _DIG = [['ου','ou'],['αυ','av'],['ευ','ev'],['αι','ai'],['ει','ei'],['οι','oi'],['υι','yi'],['μπ','b'],['ντ','d'],['γκ','g'],['γγ','ng']];
const _LET = {α:'a',β:'v',γ:'g',δ:'d',ε:'e',ζ:'z',η:'i',θ:'th',ι:'i',κ:'k',λ:'l',μ:'m',ν:'n',ξ:'x',ο:'o',π:'p',ρ:'r',σ:'s',ς:'s',τ:'t',υ:'y',φ:'f',χ:'ch',ψ:'ps',ω:'o'};
function slugify(s){
  let t = String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  _DIG.forEach(([g, l]) => { t = t.split(g).join(l); });
  t = t.split('').map(ch => _LET[ch] || ch).join('');
  return t.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function areaCounts(){                       /* [{name, slug, n}] από τα ακίνητα, φθίνουσα σειρά πλήθους */
  const m = new Map(); PROPERTIES.forEach(p => { const a = String(p.area || '').trim(); if (a) m.set(a, (m.get(a) || 0) + 1); });
  const used = new Set(), out = [];
  [...m.keys()].sort((x, y) => x.localeCompare(y, 'el')).forEach(name => {
    let s = slugify(name) || 'perioxi', k = 2; const base = s; while (used.has(s)) s = base + '-' + (k++);
    used.add(s); out.push({name, slug:s, n:m.get(name)});
  });
  return out.sort((a, b) => b.n - a.n);
}

/* ---------- σύγκριση ακινήτων (έως 3, αποθηκεύονται στη συσκευή) ---------- */
const CMP_MAX = 3;
function cmpGet(){ try { const a = JSON.parse(localStorage.getItem('rt:cmp') || '[]'); return Array.isArray(a) ? a.map(String).slice(0, CMP_MAX) : []; } catch(e){ return []; } }
function cmpSet(a){ try { localStorage.setItem('rt:cmp', JSON.stringify(a.slice(0, CMP_MAX))); } catch(e){} cmpBar(); }
function cmpBar(){
  let b = document.getElementById('cmpBar');
  const ids = cmpGet().filter(id => PROPERTIES.some(p => String(p.id) === id));
  if (!ids.length){ if (b) b.hidden = true; document.querySelectorAll('input[data-cmp]').forEach(x => x.checked = false); return; }
  if (!b){ b = document.createElement('div'); b.id = 'cmpBar'; b.className = 'cmp-bar'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Σύγκριση ακινήτων'); document.body.appendChild(b);
    b.addEventListener('click', e => { if (e.target.closest('[data-cmp-clear]')) cmpSet([]); }); }
  b.hidden = false;
  const thumbs = ids.map(id => { const p = PROPERTIES.find(x => String(x.id) === id); return `<span class="cmp-t" title="${esc(p.title)}">${p.images && p.images[0] ? `<img src="${esc(p.images[0])}" alt="">` : ''}<b>${esc(p.area)}</b></span>`; }).join('');
  b.innerHTML = `<div class="cmp-in"><div class="cmp-ts">${thumbs}</div><span class="cmp-n">${ids.length}/${CMP_MAX} ακίνητα</span>
    ${ids.length >= 2 ? `<a class="btn btn-blue btn-sm" href="sygkrisi.html?ids=${ids.map(encodeURIComponent).join(',')}">Σύγκριση</a>` : '<span class="cmp-need">Επιλέξτε ακόμα ένα</span>'}
    <button type="button" class="btn btn-ghost btn-sm" data-cmp-clear>Καθαρισμός</button></div>`;
  document.querySelectorAll('input[data-cmp]').forEach(x => x.checked = ids.includes(x.dataset.cmp));
}
document.addEventListener('change', e => {
  const x = e.target.closest && e.target.closest('input[data-cmp]'); if (!x) return;
  const id = String(x.dataset.cmp); let a = cmpGet().filter(v => v !== id);
  if (x.checked){
    if (a.length >= CMP_MAX){ x.checked = false; alert('Μπορείτε να συγκρίνετε έως ' + CMP_MAX + ' ακίνητα ταυτόχρονα. Αφαιρέστε ένα για να προσθέσετε άλλο.'); return; }
    a.push(id);
  }
  cmpSet(a);
});
window.addEventListener('storage', e => { if (e.key === 'rt:cmp') cmpBar(); });

/* ---------- κάρτα ακινήτου (ο σύνδεσμος ανοίγει σε νέο tab) ---------- */
function priceBlock(p){
  const label = p.deal === 'auction' ? '<div class="price-label">Τιμή εκκίνησης</div>' : '';
  const suffix = p.deal === 'rent' ? ' <small>/μήνα</small>' : '';
  return `${label}<div class="price">${eur(p.price)}${suffix}</div>`;
}
function ppsqmText(p){ return p.deal !== 'rent' && p.sqm > 0 ? eur(Math.round(p.price / p.sqm)) + '/τ.μ.' : ''; }
const shortDate = d => new Intl.DateTimeFormat('el-GR', {day:'numeric', month:'numeric', year:'numeric'}).format(new Date(d + 'T00:00:00'));
function cardHTML(p){
  const bl = bedsLabel(p);
  const auctionLine = '';
  return `<article class="card" data-id="${esc(p.id)}">
    <div class="thumb">${thumb(p)}${slideBtns(p)}
      <span class="tag ${p.deal}">${DEALS[p.deal].label}</span>
      <button class="fav" data-fav="${esc(p.id)}" aria-pressed="${favs.has(p.id)}" aria-label="Προσθήκη στα αγαπημένα">${favs.has(p.id) ? '♥' : '♡'}</button>
    </div>
    <div class="card-body">
      ${priceBlock(p)}
      ${ppsqmText(p) ? `<div class="ppsqm">${ppsqmText(p)}</div>` : ''}
      <h3 class="card-title"><a class="card-link" href="${propUrl(p)}" target="_blank" rel="noopener">${esc(p.title)}<span class="sr"> (ανοίγει σε νέο tab)</span></a></h3>
      <div class="loc">${esc(typeLabel(p))}, ${esc(p.area)}</div>
      ${auctionLine}
      <div class="facts"><span><b>${sqmF(p.sqm)}</b> τ.μ.</span>${bl ? `<span><b>${esc(bl)}</b></span>` : ''}${p.baths ? `<span><b>${p.baths}</b> μπάνια</span>` : ''}</div>
      <label class="cmp-chk"><input type="checkbox" data-cmp="${esc(p.id)}"${cmpGet().includes(String(p.id)) ? ' checked' : ''}> Σύγκριση</label>
    </div>
  </article>`;
}

/* Οριζόντια κάρτα λίστας αποτελεσμάτων: φωτογραφία αριστερά, στοιχεία δεξιά */
function cardRowHTML(p){
  const isNew = daysUntil(p.date) >= -14;
  const badge = p.deal === 'auction'
    ? `<span class="rc-badge auction">Πλειστηριασμός</span>`
    : (isNew ? '<span class="rc-badge new">ΝΕΟ</span>' : '');
  const suffix = p.deal === 'rent' ? ' <small>/μήνα</small>' : '';
  const pp = ppsqmText(p);
  const line = `${typeLabel(p)}, ${sqmF(p.sqm)} τ.μ., ${p.area}`;
  const facts = [p.sqm ? `<span><b>${sqmF(p.sqm)}</b> τ.μ.</span>` : '', p.floor && p.floor !== '-' ? `<span>${esc(p.floor)}</span>` : '', bedsLabel(p) ? `<span>${esc(bedsLabel(p))}</span>` : '', p.baths ? `<span>${p.baths} ${p.baths === 1 ? 'μπάνιο' : 'μπάνια'}</span>` : ''].join('');
  return `<article class="card rcard" data-id="${esc(p.id)}">
    <div class="rc-photo"><div class="thumb">${thumb(p)}</div>${slideBtns(p)}
      <span class="tag ${p.deal}">${DEALS[p.deal].label}</span>
      <button class="fav" data-fav="${esc(p.id)}" aria-pressed="${favs.has(p.id)}" aria-label="Προσθήκη στα αγαπημένα">${favs.has(p.id) ? '♥' : '♡'}</button>
    </div>
    <div class="rc-body">
      <div class="rc-top"><span class="rc-price"${p.deal === 'auction' ? ' title="Τιμή εκκίνησης"' : ''}>${eur(p.price)}${suffix}</span>${pp ? `<span class="rc-pp">${pp}</span>` : ''}</div>
      <div class="rc-line">${esc(line)}</div>
      <div class="rc-facts">${facts}</div>
      <div class="rc-foot">${badge}${showCode(p) ? `<span class="rc-code">Κωδ. ${esc(codeOf(p))}</span>` : ''}<label class="cmp-chk"><input type="checkbox" data-cmp="${esc(p.id)}"${cmpGet().includes(String(p.id)) ? ' checked' : ''}> Σύγκριση</label></div>
    </div>
    <a class="card-link cover" href="${propUrl(p)}" target="_blank" rel="noopener" title="${esc(p.title)}" aria-label="${esc(p.title + ', ' + line)} (ανοίγει σε νέο tab)"></a>
  </article>`;
}

function cardCompactHTML(p){
  const isNew = daysUntil(p.date) >= -14;
  const badge = p.deal === 'auction'
    ? `<span class="o-badge auction">Πλειστηριασμός</span>`
    : (isNew ? '<span class="o-badge">ΝΕΟ</span>' : '');
  const suffix = p.deal === 'rent' ? ' <small>/μήνα</small>' : '';
  const pp = ppsqmText(p);
  const line = `${typeLabel(p)}, ${sqmF(p.sqm)} τ.μ., ${p.area}`;
  return `<article class="card ocard" data-id="${esc(p.id)}">
    <div class="thumb">${thumb(p)}</div>
    <div class="shade"></div>
    ${slideBtns(p)}
    ${badge}
    <button class="fav" data-fav="${esc(p.id)}" aria-pressed="${favs.has(p.id)}" aria-label="Προσθήκη στα αγαπημένα">${favs.has(p.id) ? '♥' : '♡'}</button>
    <label class="cmp-chk on-card"><input type="checkbox" data-cmp="${esc(p.id)}"${cmpGet().includes(String(p.id)) ? ' checked' : ''}> Σύγκριση</label>
    <div class="ocard-text">
      <div class="o-row"><span class="o-price"${p.deal === 'auction' ? ' title="Τιμή εκκίνησης"' : ''}>${eur(p.price)}${suffix}</span>${pp ? `<span class="o-pp">${pp}</span>` : ''}</div>
      <div class="o-line">${esc(line)}</div>
    </div>
    <a class="card-link cover" href="${propUrl(p)}" target="_blank" rel="noopener" title="${esc(p.title)}" aria-label="${esc(p.title + ', ' + line)} (ανοίγει σε νέο tab)"></a>
  </article>`;
}
/* ---------- slider φωτογραφιών ---------- */
const SLIDE_MAX = 12;
const slideBtns = p => (p.images && p.images.length > 1)
  ? `<button type="button" class="sl-btn sl-prev" data-dir="-1" aria-label="Προηγούμενη φωτογραφία">‹</button><button type="button" class="sl-btn sl-next" data-dir="1" aria-label="Επόμενη φωτογραφία">›</button><span class="sl-count">1/${Math.min(p.images.length, SLIDE_MAX)}</span>`
  : '';
function bindSliders(container){
  container.addEventListener('click', e => {
    const b = e.target.closest('.sl-btn');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const card = b.closest('[data-id]'); if (!card) return;
    const p = PROPERTIES.find(x => String(x.id) === card.dataset.id); if (!p || !p.images) return;
    const imgs = p.images.slice(0, SLIDE_MAX), n = imgs.length;
    const i = ((+card.dataset.si || 0) + (+b.dataset.dir) + n) % n;
    card.dataset.si = i;
    const im = card.querySelector('.thumb img'); if (im) im.src = imgs[i];
    const ct = card.querySelector('.sl-count'); if (ct) ct.textContent = (i + 1) + '/' + n;
    new Image().src = imgs[(i + 1) % n];
  });
}
/* Η αποθήκευση ακινήτου στα αγαπημένα απαιτεί λογαριασμό· η αφαίρεση ενός ήδη αποθηκευμένου επιτρέπεται πάντα.
   Αν ο επισκέπτης δεν είναι συνδεδεμένος, ανοίγει η εγγραφή και μετά τη σύνδεση ολοκληρώνεται αυτόματα η αποθήκευση. */
let pendingFav = null, pendingHook = false;
function requireAccount(id, action){
  if (favs.has(id)) return action();
  const A = window.RT_AUTH;
  if (!A || !A.ensure) return action();            // αν δεν φορτώθηκε το auth.js, δεν μπλοκάρουμε τη λειτουργία
  if (!pendingHook){
    pendingHook = true;
    A.cancelPending = () => { pendingFav = null; };
    A.onChange(u => { if (u && pendingFav){ const f = pendingFav; pendingFav = null; f(); } });
  }
  A.ensure().then(() => {
    const go = () => {
      if (A.user) return action();
      pendingFav = action;
      A.open('signup', 'Για να αποθηκεύσετε ακίνητα στα αγαπημένα χρειάζεται λογαριασμός. Είναι δωρεάν και παίρνει λίγα δευτερόλεπτα.');
    };
    if (A.ready) return go();
    let n = 0; const w = setInterval(() => { if (A.ready || ++n > 80){ clearInterval(w); go(); } }, 60);
  }).catch(() => alert('Δεν ήταν δυνατή η φόρτωση της υπηρεσίας σύνδεσης. Ελέγξτε τη σύνδεσή σας στο internet και δοκιμάστε ξανά.'));
}
function bindFavs(container, rerender){
  container.addEventListener('click', e => {
    const f = e.target.closest('[data-fav]');
    if (!f) return;
    const id = f.dataset.fav;
    requireAccount(id, () => { favs.has(id) ? favs.delete(id) : favs.add(id); saveFavs(); rerender(); });
  });
  bindSliders(container);
}

/* Κάθε σελίδα καλεί injectChrome() μόλις φορτώσει */


/* =====================================================
   ΚΟΙΝΗ ΑΝΑΖΗΤΗΣΗ (αρχική σελίδα και σελίδα αποτελεσμάτων)
   ===================================================== */
const FIELD = { area:'#sArea', type:'#sType', pmin:'#sPmin', pmax:'#sPmax', smin:'#sSmin', smax:'#sSmax', beds:'#sBeds', baths:'#sBaths', year:'#sYear' };
const ADVANCED = ['pmin','pmax','smin','smax','beds','baths','year'];
const NUMERIC_SELECTS = ['beds','baths'];
const SORTS = ['new','nw','pa','pd','ma','md','sa','sd','ad'];
/* φίλτρα του παραθύρου «Φίλτρα» (δεν έχουν δικό τους πεδίο στη φόρμα) */
const EXTRA = ['sub','code','parking','energy','yr','feat','view','fl'];
const csv = v => String(v || '').split(/[|,]/).map(x => x.trim()).filter(Boolean);
/* ενεργειακή κλάση: δέχεται λατινικά ή ελληνικά γράμματα και τα κάνει ελληνικά (Α+, Α, Β+, Β, Γ, Δ, Ε, Ζ, Η) */
const ENERGY_ORDER = ['Α+','Α','Β+','Β','Γ','Δ','Ε','Ζ','Η'];
const ENERGY_MAP = {A:'Α', B:'Β', C:'Γ', D:'Δ', E:'Ε', F:'Ζ', Z:'Ζ', G:'Η', H:'Η'};
function energyKey(e){
  let s = String(e || '').trim().toUpperCase().replace(/\s+/g, ''); if (!s) return '';
  const plus = s.endsWith('+'); s = s.replace('+', ''); if (s.length !== 1) return '';
  s = (ENERGY_MAP[s] || s) + (plus ? '+' : '');
  return ENERGY_ORDER.includes(s) ? s : '';
}
/* όροφος: «1+» = από 1ο και πάνω, «2+» = από 2ο και πάνω */
const FLOOR_OPTS = [['b','Υπόγειο'],['sb','Ημιυπόγειο'],['0','Ισόγειο'],['mz','Ημιώροφος'],['1','1+'],['2','2+'],['pent','Ρετιρέ']];
function floorKeys(p){
  const t = norm(p.floor || '');
  if (!t || t === '-') return [];
  if (/ρετιρε|penthouse/.test(t)) return ['pent'];
  if (/ημιυπογει/.test(t)) return ['sb'];
  if (/υπογει/.test(t)) return ['b'];
  if (/ισογει/.test(t)) return ['0'];
  if (/ημιοροφ/.test(t)) return ['mz'];
  const m = t.match(/(\d+)/); if (!m) return [];
  const n = +m[1]; return n >= 2 ? ['1','2'] : n === 1 ? ['1'] : n === 0 ? ['0'] : [];
}
const YEAR_RANGES = [['b1980','Πριν το 1980',0,1979], ['1980','1980 - 2000',1980,2000], ['2001','2001 - 2010',2001,2010], ['2011','2011 - 2020',2011,2020], ['new','Μετά το 2020',2021,9999]];
/* mode: 'all' = πρέπει να τα έχει όλα, 'any' = αρκεί ένα */
const FEAT_GROUPS = [
  {id:'feat', title:'Παροχές', mode:'all', items:[['heat_floor','Ενδοδαπέδια θέρμανση'],['heat_central','Κεντρική θέρμανση'],['heat_auto','Αυτόνομη θέρμανση'],['gas','Φυσικό αέριο'],['fireplace','Τζάκι'],['pool','Πισίνα'],['ev','Φορτιστής EV'],['garden','Κήπος']]},
  {id:'feat', title:'Χαρακτηριστικά', mode:'all', items:[['furnished','Επιπλωμένο'],['luxury','Πολυτελές'],['student','Φοιτητικό'],['invest','Επενδυτικό'],['golden','Golden Visa'],['exclusive','Αποκλειστικό'],['construction','Υπό κατασκευή'],['renovated','Ανακαινισμένο']]},
  {id:'view', title:'Θέα', mode:'any', items:[['view_city','Πόλη'],['view_green','Πράσινο'],['view_lake','Λίμνη'],['view_monument','Μνημείο'],['view_mountain','Βουνό'],['view_park','Πάρκο'],['view_sea','Θάλασσα'],['view_panoramic','Πανοραμική']]}
];
const FEAT_LABEL = {}; FEAT_GROUPS.forEach(g => g.items.forEach(([k, l]) => FEAT_LABEL[k] = l));
const RESULTS_PAGE = 'anazitisi.html';
/* Η «Κατοικία» της αρχικής σελίδας καλύπτει τρεις τύπους */
const GROUPS = { 'Κατοικία': ['Διαμερίσματα', 'Μονοκατοικίες', 'Μεζονέτες'] };
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ς/g, 'σ');

const newState = () => ({ deal:'sale', area:'', type:'', sub:'', pmin:'', pmax:'', smin:'', smax:'', beds:0, baths:0, year:'', code:'', parking:0, energy:'', yr:'', feat:'', view:'', fl:'', sort:'new', favOnly:false, poly:'' });
/* πόσα φίλτρα είναι ενεργά (για το σήμα στο κουμπί «Φίλτρα») */
function filterCount(st){
  return [st.pmin || st.pmax, st.smin || st.smax, st.beds, st.baths, st.year, st.sub && !st.type, st.code, st.parking, st.energy, st.yr, st.feat, st.view, st.fl].filter(Boolean).length;
}

/* =====================================================
   ΠΕΡΙΟΧΕΣ για την αυτόματη συμπλήρωση (εμφανίζονται όσο πληκτρολογεί ο χρήστης).
   Μορφή: 'Ομάδα': ['περιοχή', ...]. Μπορείτε να προσθέσετε ό,τι θέλετε.
   ===================================================== */
const AREA_GROUPS = {
  'Αθήνα': ['Αθήνα κέντρο','Κολωνάκι','Σύνταγμα','Εξάρχεια','Πλάκα','Μοναστηράκι','Θησείο','Κουκάκι','Πετράλωνα','Νέος Κόσμος','Παγκράτι','Μετς','Ιλίσια','Αμπελόκηποι','Γκύζη','Πατήσια','Κυψέλη','Κολωνός','Σεπόλια','Άγιος Παντελεήμονας','Βοτανικός','Γκάζι','Ψυρρή','Ομόνοια','Λυκαβηττός','Νεάπολη','Πολύγονο','Ζωγράφου','Καισαριανή','Βύρωνας','Ταύρος','Ρουφ','Λεωφόρος Αλεξάνδρας','Άνω Πατήσια','Κεραμεικός'],
  'Βόρεια Προάστια': ['Κηφισιά','Μαρούσι','Χαλάνδρι','Βριλήσσια','Μελίσσια','Πεύκη','Λυκόβρυση','Νέα Ερυθραία','Εκάλη','Αγία Παρασκευή','Χολαργός','Παπάγου','Ψυχικό','Φιλοθέη','Νέο Ψυχικό','Πεντέλη','Νέα Πεντέλη','Παλλήνη','Γέρακας','Ηράκλειο Αττικής','Μεταμόρφωση','Νέα Ιωνία','Νέα Φιλαδέλφεια','Άνοιξη','Διόνυσος','Αγία Μαρίνα','Ροδόπολη','Κρυονέρι','Ν. Κηφισιά','Πικέρμι','Ραφήνα','Πεντέλη'],
  'Νότια Προάστια': ['Γλυφάδα','Βούλα','Βουλιαγμένη','Βάρκιζα','Βάρη','Ελληνικό','Αργυρούπολη','Άλιμος','Άγιος Δημήτριος','Νέα Σμύρνη','Παλαιό Φάληρο','Καλλιθέα','Μοσχάτο','Ταύρος','Δάφνη','Ηλιούπολη','Υμηττός','Καλαμάκι','Φάληρο','Βύρωνας','Άνω Γλυφάδα','Τερψιθέα'],
  'Δυτικά Προάστια': ['Περιστέρι','Πετρούπολη','Ίλιον','Άγιοι Ανάργυροι','Καματερό','Αιγάλεω','Χαϊδάρι','Αγία Βαρβάρα','Ίλιον','Νίκαια','Κορυδαλλός','Ρέντης','Κερατσίνι','Δραπετσώνα','Περιστέρι Κέντρο','Ανθούπολη','Ζεφύρι','Άνω Λιόσια','Φυλή','Ασπρόπυργος','Ελευσίνα','Μάνδρα','Μέγαρα','Σαλαμίνα','Αχαρνές','Θρακομακεδόνες','Μενίδι'],
  'Πειραιάς': ['Πειραιάς','Πασαλιμάνι','Μικρολίμανο','Καστέλα','Πειραϊκή','Νέο Φάληρο','Κερατσίνι','Κορυδαλλός','Νίκαια','Αγ. Ιωάννης Ρέντης','Μοσχάτο','Ταμπούρια'],
  'Ανατολική Αττική': ['Σπάτα','Λούτσα','Αρτέμιδα','Μαρκόπουλο','Κορωπί','Παιανία','Βάρη','Κερατέα','Καλύβια','Σαρωνίδα','Ανάβυσσος','Λαγονήσι','Λαύριο','Σούνιο','Ωρωπός','Μαραθώνας','Νέα Μάκρη','Πόρτο Ράφτη','Βραυρώνα','Ραφήνα','Σκάλα Ωρωπού','Αγιος Στέφανος','Κρυονέρι','Αφίδνες','Κάλαμος','Ζούμπερι','Ραφήνα'],
  'Θεσσαλονίκη': ['Θεσσαλονίκη κέντρο','Καλαμαριά','Ευόσμος','Σταυρούπολη','Πολίχνη','Νεάπολη Θεσσαλονίκης','Πυλαία','Πανόραμα','Θέρμη','Τούμπα','Άνω Τούμπα','Χαριλάου','Ευκαρπία','Μενεμένη','Κορδελιό','Ωραιόκαστρο','Καλοχώρι','Ασβεστοχώρι','Τριάδι','Νέοι Επιβάτες','Περαία','Νέα Μηχανιώνα','Επανομή','Χορτιάτης','Ξηροκρήνη','Λαγκαδάς','Βασιλικά','Ελευθέριο-Κορδελιό','Αμπελόκηποι Θεσσαλονίκης','Φοίνικας','Ντεπώ','Λαδάδικα','Ανάληψη','Σφαγεία','Συκιές','Άγιος Παύλος','Διοικητήριο','Νέα Κρήνη','Ευκαρπία'],
  'Χαλκιδική': ['Χαλκιδική','Κασσάνδρα','Σιθωνία','Νέα Μουδανιά','Πολύγυρος','Ουρανούπολη','Νικήτη','Σάρτη','Παλιούρι','Καλλιθέα Χαλκιδικής','Πευκοχώρι','Ποσείδι','Κουτσουπιά','Νέα Καλλικράτεια','Ορμύλια','Μεταγγίτσι'],
  'Κρήτη': ['Ηράκλειο Κρήτης','Χανιά','Ρέθυμνο','Άγιος Νικόλαος','Ιεράπετρα','Σητεία','Γάζι','Μάλια','Χερσόνησος','Αγία Πελαγία','Παλαιόχωρα','Πλατανιάς','Κίσσαμος','Αποκόρωνας','Σούδα','Κολυμβάρι','Ελούντα','Μοχλός','Αρχάνες','Μοίρες','Τυμπάκι'],
  'Νησιά': ['Μύκονος','Σαντορίνη','Νάξος','Πάρος','Αντίπαρος','Σύρος','Τήνος','Άνδρος','Μήλος','Ίος','Σίφνος','Σέριφος','Κύθνος','Κέα','Αίγινα','Πόρος','Ύδρα','Σπέτσες','Σκιάθος','Σκόπελος','Αλόννησος','Κέρκυρα','Λευκάδα','Κεφαλονιά','Ζάκυνθος','Ιθάκη','Πάξοι','Ρόδος','Κως','Κάρπαθος','Λέρος','Πάτμος','Κάλυμνος','Σάμος','Ικαρία','Χίος','Λέσβος','Μυτιλήνη','Λήμνος','Θάσος','Σαμοθράκη','Εύβοια','Χαλκίδα'],
  'Πελοπόννησος': ['Πάτρα','Κόρινθος','Λουτράκι','Άργος','Ναύπλιο','Τρίπολη','Σπάρτη','Καλαμάτα','Μεσσήνη','Πύργος','Αμαλιάδα','Ναύπακτος','Κυπαρισσία','Ξυλόκαστρο','Αίγιο','Κιάτο','Νεμέα','Μονεμβασιά','Γύθειο','Πύλος'],
  'Στερεά Ελλάδα & Θεσσαλία': ['Λάρισα','Βόλος','Τρίκαλα','Καρδίτσα','Λαμία','Χαλκίδα','Θήβα','Λιβαδειά','Άμφισσα','Καρπενήσι','Αγρίνιο','Μεσολόγγι','Αργοστόλι','Βόλος Κέντρο','Πήλιο','Καλαμπάκα','Φάρσαλα','Ελασσόνα','Αγιά','Αταλάντη','Χαλκίδα Κέντρο','Οινόφυτα','Σχηματάρι','Τανάγρα','Ασωπός'],
  'Βόρεια Ελλάδα & Ήπειρος': ['Ιωάννινα','Άρτα','Πρέβεζα','Ηγουμενίτσα','Κατερίνη','Βέροια','Έδεσσα','Κοζάνη','Πτολεμαΐδα','Καστοριά','Φλώρινα','Γρεβενά','Σέρρες','Δράμα','Καβάλα','Ξάνθη','Κομοτηνή','Αλεξανδρούπολη','Ορεστιάδα','Νάουσα','Γιαννιτσά','Λεπτοκαρυά','Παραλία Κατερίνης','Μέτσοβο','Ζαγόρι','Πρέσπες','Θάσος Κέντρο','Νέα Περάμος','Κεραμωτή']
};
/* Πώς εμφανίζεται κάθε ομάδα: label = η ζώνη (επιλέξιμη αν selectable), suffix = τι γράφεται μετά το κόμμα στις επιμέρους περιοχές.
   Η σειρά εδώ είναι και η σειρά των προτάσεων. */
const GROUP_DEFS = [
  {key:'Δυτικά Προάστια',  label:'Αθήνα - Δυτικά Προάστια',  suffix:'Αθήνα - Δυτικά Προάστια', selectable:true},
  {key:'Νότια Προάστια',   label:'Αθήνα - Νότια Προάστια',   suffix:'Αθήνα - Νότια Προάστια',  selectable:true},
  {key:'Βόρεια Προάστια',  label:'Αθήνα - Βόρεια Προάστια',  suffix:'Αθήνα - Βόρεια Προάστια', selectable:true},
  {key:'Ανατολική Αττική', label:'Αθήνα - Ανατολικά Προάστια', suffix:'Αθήνα - Ανατολικά Προάστια', selectable:true},
  {key:'Αθήνα',            label:'Κέντρο Αθήνας',            suffix:'Αθήνα - Κέντρο',          selectable:true},
  {key:'Πειραιάς',         label:'Πειραιάς',                 suffix:'Πειραιάς',                selectable:true},
  {key:'Θεσσαλονίκη',      label:'Θεσσαλονίκη',              suffix:'Θεσσαλονίκη',             selectable:true},
  {key:'Χαλκιδική',        label:'Χαλκιδική',                suffix:'Χαλκιδική',               selectable:true},
  {key:'Κρήτη',            label:'Κρήτη',                    suffix:'Κρήτη',                   selectable:true},
  {key:'Νησιά',            label:'Νησιά',                    suffix:'Νησιά'},
  {key:'Πελοπόννησος',     label:'Πελοπόννησος',             suffix:'Πελοπόννησος'},
  {key:'Στερεά Ελλάδα & Θεσσαλία', label:'Στερεά Ελλάδα & Θεσσαλία', suffix:'Στερεά Ελλάδα & Θεσσαλία'},
  {key:'Βόρεια Ελλάδα & Ήπειρος',  label:'Βόρεια Ελλάδα & Ήπειρος',  suffix:'Βόρεια Ελλάδα & Ήπειρος'}
];
/* AREA_LIST: ζώνες πρώτα, μετά επιμέρους περιοχές. Κάθε στοιχείο: {label, name, group, isGroup} */
const AREA_LIST = [];
const AREA_BY_LABEL = new Map();   // norm(label) -> στοιχείο
const AREA_BY_NAME = new Map();    // norm(όνομα περιοχής) -> [στοιχεία]
(() => {
  const add = it => {
    const k = norm(it.label); if (AREA_BY_LABEL.has(k)) return;
    AREA_BY_LABEL.set(k, it); AREA_LIST.push(it);
    if (!it.isGroup){ const n = norm(it.name); (AREA_BY_NAME.get(n) || AREA_BY_NAME.set(n, []).get(n)).push(it); }
  };
  GROUP_DEFS.filter(g => g.selectable).forEach(g => add({label:g.label, name:g.label, group:g.label, isGroup:true}));
  GROUP_DEFS.forEach(g => (AREA_GROUPS[g.key] || []).forEach(a => {
    if (norm(a) === norm(g.label) || norm(a) === norm(g.suffix)) return;
    add({label:`${a}, ${g.suffix}`, name:a, group:g.label});
  }));
  (typeof PROPERTIES !== 'undefined' ? PROPERTIES : []).forEach(p => { if (p.area && !AREA_BY_NAME.has(norm(p.area)) && !AREA_BY_LABEL.has(norm(p.area))) add({label:p.area, name:p.area, group:''}); });
})();

/* αυτόματη συμπλήρωση σαν του Altamira: ψάχνει στο πλήρες όνομα (περιοχή + ζώνη), ζώνες πρώτα */
function initAreaAC(input, opts = {}){
  if (!input || input.dataset.ac) return;
  input.dataset.ac = '1';
  input.removeAttribute('list');
  input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-expanded', 'false');
  const box = document.createElement('ul');
  box.className = 'ac-list' + (opts.up ? ' up' : ''); box.setAttribute('role', 'listbox'); box.hidden = true;
  box.id = 'acList' + Math.random().toString(36).slice(2, 6);
  input.setAttribute('aria-controls', box.id);
  input.parentNode.style.position = 'relative';
  input.parentNode.appendChild(box);
  let items = [], idx = -1, muted = false;
  const hide = () => { box.hidden = true; idx = -1; input.setAttribute('aria-expanded', 'false'); };
  const paint = () => { [...box.children].forEach((li, i) => li.setAttribute('aria-selected', i === idx)); if (box.children[idx]) box.children[idx].scrollIntoView({block:'nearest'}); };
  const choose = i => {
    if (!items[i]) return;
    muted = true; input.value = items[i].label; hide();
    input.dispatchEvent(new Event('input', {bubbles:true}));
    input.dispatchEvent(new Event('change', {bubbles:true}));
    muted = false;
  };
  const show = () => {
    if (muted) return;
    const q = norm(input.value.trim());
    if (!q){ hide(); return; }
    items = AREA_LIST.filter(a => norm(a.label).includes(q)).slice(0, 80);
    if (!items.length){ hide(); return; }
    box.innerHTML = items.map((a, i) => `<li role="option" data-i="${i}">${esc(a.label)}</li>`).join('');
    box.scrollTop = 0; box.hidden = false; idx = -1; input.setAttribute('aria-expanded', 'true');
  };
  input.addEventListener('input', show);
  input.addEventListener('blur', () => setTimeout(hide, 120));
  input.addEventListener('keydown', e => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown'){ e.preventDefault(); idx = (idx + 1) % items.length; paint(); }
    else if (e.key === 'ArrowUp'){ e.preventDefault(); idx = (idx - 1 + items.length) % items.length; paint(); }
    else if (e.key === 'Enter' && idx >= 0){ e.preventDefault(); choose(idx); }
    else if (e.key === 'Escape'){ hide(); }
  });
  box.addEventListener('mousedown', e => { const li = e.target.closest('li'); if (li){ e.preventDefault(); choose(+li.dataset.i); } });
}

function searchFormHTML(opts = {}){
  const c = !!opts.compact;
  const lab = (id, t) => `<label class="f" for="${id}">${t}</label>`;
  return `<form class="search${c ? ' compact' : ''}" id="searchForm" aria-label="Αναζήτηση ακινήτων" novalidate>
    <div class="deal-tabs" role="group" aria-label="Κατηγορία">
      ${['sale','auction','rent'].map(d => `<button type="button" data-deal="${d}" aria-pressed="false">${DEALS[d].label}</button>`).join('')}
    </div>
    <div class="bar">
      <div>${lab('sArea','Περιοχή')}<input id="sArea" type="text" placeholder="Περιοχή, δήμος ή γειτονιά" autocomplete="off"></div>
      <div>${lab('sType','Τύπος ακινήτου')}<select id="sType"></select></div>
      <button type="button" class="btn btn-ghost filter-btn" id="moreBtn" aria-expanded="false" aria-controls="morePanel">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>
        Φίλτρα <span class="badge" id="filterBadge" hidden>0</span>
      </button>
      ${c ? '' : '<button class="btn btn-primary" type="submit">Αναζήτηση</button>'}
    </div>
    <div class="more" id="morePanel" hidden>
      <div class="fields6">
        <div>${lab('sPmin','Τιμή από (€)')}<input id="sPmin" type="number" min="0" step="100" inputmode="numeric"></div>
        <div>${lab('sPmax','Τιμή έως (€)')}<input id="sPmax" type="number" min="0" step="100" inputmode="numeric"></div>
        <div>${lab('sSmin','Εμβαδόν από (τ.μ.)')}<input id="sSmin" type="number" min="0" step="5" inputmode="numeric"></div>
        <div>${lab('sSmax','Εμβαδόν έως (τ.μ.)')}<input id="sSmax" type="number" min="0" step="5" inputmode="numeric"></div>
        <div>${lab('sBeds','Υπνοδωμάτια (τουλάχιστον)')}<select id="sBeds"><option value="0">Όλα</option><option value="1">1+</option><option value="2">2+</option><option value="3">3+</option><option value="4">4+</option></select></div>
        <div>${lab('sBaths','Μπάνια (τουλάχιστον)')}<select id="sBaths"><option value="0">Όλα</option><option value="1">1+</option><option value="2">2+</option><option value="3">3+</option></select></div>
        <div>${lab('sYear','Έτος κατασκευής (από)')}<input id="sYear" type="number" min="1900" max="2100" step="1" placeholder="π.χ. 2000" inputmode="numeric"></div>
      </div>
      <div class="more-actions"><button type="button" class="btn btn-ghost btn-sm" id="clearMore">Καθαρισμός φίλτρων</button></div>
    </div>
  </form>`;
}

function readForm(st){
  for (const k in FIELD){ const v = $(FIELD[k]).value; st[k] = NUMERIC_SELECTS.includes(k) ? +v : v; }
  if (st.sub) st.sub = csv(st.sub).filter(x => !st.type || SUB_PARENT[x] === st.type || (GROUPS[st.type] || []).includes(SUB_PARENT[x])).join('|');
}
function writeForm(st){
  initAreaAC($('#sArea'), {up: document.body.dataset.page === 'home'});
  const ts = $('#sType');
  if (ts && ts.tagName === 'SELECT'){
    ts.innerHTML = '<option value="">Όλοι οι τύποι</option>' + TYPES.map(t => `<option>${esc(t.key)}</option>`).join('');
    if (GROUPS[st.type]) ts.insertAdjacentHTML('beforeend', `<option>${esc(st.type)}</option>`);
  }
  for (const k in FIELD) $(FIELD[k]).value = st[k] === 0 && NUMERIC_SELECTS.includes(k) ? '0' : st[k];
}
function syncSearchUI(st){
  $$('#searchForm .deal-tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.deal === st.deal));
  const n = filterCount(st);
  $('#filterBadge').textContent = n; $('#filterBadge').hidden = !n;
}
/* onChange(dealChanged) καλείται σε κάθε αλλαγή. onSubmit καλείται στο κουμπί Αναζήτηση (αρχική σελίδα). */
function initSearch(st, { onChange, onSubmit } = {}){
  writeForm(st); syncSearchUI(st);
  const form = $('#searchForm');
  form.addEventListener('input', () => { readForm(st); syncSearchUI(st); onChange && onChange(false); });
  $$('.deal-tabs button', form).forEach(b => b.onclick = () => { st.deal = b.dataset.deal; syncSearchUI(st); onChange && onChange(true); });
  $('#moreBtn').onclick = () => { const open = $('#morePanel').hidden; $('#morePanel').hidden = !open; $('#moreBtn').setAttribute('aria-expanded', open); };
  $('#clearMore').onclick = () => {
    for (const k in FIELD) $(FIELD[k]).value = NUMERIC_SELECTS.includes(k) ? '0' : '';
    readForm(st); EXTRA.forEach(k => { if (k === 'sub' && st.type) return; st[k] = k === 'parking' ? 0 : ''; }); syncSearchUI(st); onChange && onChange(false);
  };
  form.addEventListener('submit', e => { e.preventDefault(); readForm(st); onSubmit && onSubmit(); });
}

function areaMatch(p, q){
  const qn = norm(q.trim()), an = norm(p.area), hit = AREA_BY_LABEL.get(qn);
  if (hit){
    if (hit.isGroup) return an === norm(hit.label) || (AREA_BY_NAME.get(an) || []).some(x => x.group === hit.label);
    return an === norm(hit.name);
  }
  return an.includes(qn) || (AREA_BY_NAME.get(an) || []).some(x => norm(x.label).includes(qn));
}
/* ---- περιοχή που σχεδιάζει ο χρήστης στον χάρτη: poly = 'lat,lng;lat,lng;…' ---- */
const _polyCache = new Map();
function parsePoly(s){
  if (!s) return null;
  if (_polyCache.has(s)) return _polyCache.get(s);
  const a = String(s).split(';').map(x => x.split(',').map(Number)).filter(p => p.length === 2 && isFinite(p[0]) && isFinite(p[1]));
  const r = a.length >= 3 && a.length <= 200 ? a : null;
  _polyCache.set(s, r); return r;
}
const polyToStr = pts => pts.map(p => p[0].toFixed(5) + ',' + p[1].toFixed(5)).join(';');
function inPoly(lat, lng, poly){
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++){
    const yi = poly[i][0], xi = poly[i][1], yj = poly[j][0], xj = poly[j][1];
    if ((yi > lat) !== (yj > lat) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function simplifyPts(pts, eps){          /* Douglas–Peucker */
  if (pts.length < 3) return pts;
  const d2 = (p, a, b) => { const dx = b[1] - a[1], dy = b[0] - a[0], l = dx * dx + dy * dy;
    let t = l ? ((p[1] - a[1]) * dx + (p[0] - a[0]) * dy) / l : 0; t = Math.max(0, Math.min(1, t));
    const x = a[1] + t * dx - p[1], y = a[0] + t * dy - p[0]; return x * x + y * y; };
  const keep = new Array(pts.length).fill(false); keep[0] = keep[pts.length - 1] = true;
  const st = [[0, pts.length - 1]];
  while (st.length){
    const [s, e] = st.pop(); let m = -1, mi = -1;
    for (let i = s + 1; i < e; i++){ const d = d2(pts[i], pts[s], pts[e]); if (d > m){ m = d; mi = i; } }
    if (m > eps * eps){ keep[mi] = true; st.push([s, mi], [mi, e]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function codeMatch(p, q){
  const t = String(q).trim().toLowerCase(); if (!t) return true;
  return (showCode(p) && codeOf(p).toLowerCase().includes(t)) || String(p.id).toLowerCase() === t;
}
function yearMatch(p, ids){
  if (!p.year) return false;
  return csv(ids).some(id => { const r = YEAR_RANGES.find(x => x[0] === id); return r && p.year >= r[2] && p.year <= r[3]; });
}
function matchesProp(p, st, ignoreDeal){
  return (ignoreDeal || !st.deal || p.deal === st.deal) &&
    (!st.area || areaMatch(p, st.area)) &&
    (!st.type || p.type === st.type || (GROUPS[st.type] || []).includes(p.type) || (st.sub && csv(st.sub).includes(subOf(p)) && SUB_PARENT[subOf(p)] === st.type)) &&
    (!st.sub || csv(st.sub).includes(subOf(p))) &&
    (!st.code || codeMatch(p, st.code)) &&
    (!st.parking || (p.parking || 0) >= +st.parking) &&
    (!st.energy || csv(st.energy).includes(energyKey(p.energy))) &&
    (!st.yr || yearMatch(p, st.yr)) &&
    (!st.fl || floorKeys(p).some(k => csv(st.fl).includes(k))) &&
    (!st.feat || csv(st.feat).every(k => (p.feat || []).includes(k))) &&
    (!st.view || csv(st.view).some(k => (p.feat || []).includes(k))) &&
    (!st.pmin || p.price >= +st.pmin) &&
    (!st.pmax || p.price <= +st.pmax) &&
    (!st.smin || p.sqm >= +st.smin) &&
    (!st.smax || p.sqm <= +st.smax) &&
    (!st.beds || p.beds >= st.beds) &&
    (!st.baths || p.baths >= st.baths) &&
    (!st.year || (p.year && p.year >= +st.year)) &&
    (!st.poly || (p.lat && p.lng && (parsePoly(st.poly) ? inPoly(+p.lat, +p.lng, parsePoly(st.poly)) : true))) &&
    (!st.favOnly || favs.has(p.id));
}
function sortProps(list, sort){
  const s = {
    new:(a,b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || String(b.date || '').localeCompare(String(a.date || '')) || (+b.id || 0) - (+a.id || 0),
    nw:(a,b) => String(b.date || '').localeCompare(String(a.date || '')) || (+b.id || 0) - (+a.id || 0),
    ma:(a,b) => (a.sqm > 0 ? a.price / a.sqm : 1e12) - (b.sqm > 0 ? b.price / b.sqm : 1e12),
    md:(a,b) => (b.sqm > 0 ? b.price / b.sqm : -1) - (a.sqm > 0 ? a.price / a.sqm : -1),
    pa:(a,b) => a.price - b.price,
    pd:(a,b) => b.price - a.price,
    sa:(a,b) => a.sqm - b.sqm,
    sd:(a,b) => b.sqm - a.sqm,
    ad:(a,b) => (a.auctionDate || '9999').localeCompare(b.auctionDate || '9999')
  }[sort] || (() => 0);
  return [...list].sort(s);
}
function stateFromQuery(q){
  const st = newState();
  if (['sale','rent','auction'].includes(q.get('deal'))) st.deal = q.get('deal');
  for (const k of ['area','type','sub','pmin','pmax','smin','smax','year','code','energy','yr','feat','view','fl']) if (q.get(k)) st[k] = q.get(k);
  if (+q.get('parking')) st.parking = +q.get('parking');
  for (const k of NUMERIC_SELECTS) if (+q.get(k)) st[k] = +q.get(k);
  if (SORTS.includes(q.get('sort'))) st.sort = q.get('sort');
  if (parsePoly(q.get('poly'))){ st.poly = q.get('poly'); st.area = ''; }
  return st;
}
const fmtEur = n => new Intl.NumberFormat('el-GR').format(+n) + '€';
function describeSearch(st){
  const parts = [DEALS[st.deal] ? DEALS[st.deal].label : 'Πώληση'];
  if (st.type) parts.push(st.type);
  if (st.sub) parts.push(csv(st.sub).join(', '));
  if (st.area) parts.push(st.area);
  if (st.poly) parts.push('Περιοχή σχεδίασης');
  if (st.pmin && st.pmax) parts.push(fmtEur(st.pmin) + ' – ' + fmtEur(st.pmax));
  else if (st.pmax) parts.push('έως ' + fmtEur(st.pmax));
  else if (st.pmin) parts.push('από ' + fmtEur(st.pmin));
  if (st.smin && st.smax) parts.push(st.smin + '–' + st.smax + ' τ.μ.');
  else if (st.smin) parts.push('από ' + st.smin + ' τ.μ.');
  else if (st.smax) parts.push('έως ' + st.smax + ' τ.μ.');
  if (st.beds) parts.push(st.beds + '+ υπνοδωμάτια');
  if (st.baths) parts.push(st.baths + '+ μπάνια');
  if (st.year) parts.push('από το ' + st.year);
  if (st.code) parts.push('κωδικός ' + st.code);
  if (st.fl) parts.push('όροφος ' + csv(st.fl).map(k => (FLOOR_OPTS.find(x => x[0] === k) || [])[1]).filter(Boolean).join(', '));
  if (st.parking) parts.push(st.parking + '+ θέσεις στάθμευσης');
  if (st.energy) parts.push('ενεργειακή ' + csv(st.energy).join('/'));
  if (st.yr) parts.push(csv(st.yr).map(id => (YEAR_RANGES.find(x => x[0] === id) || [])[1]).filter(Boolean).join(', '));
  csv(st.feat).concat(csv(st.view)).forEach(k => FEAT_LABEL[k] && parts.push(FEAT_LABEL[k]));
  return parts.join(' · ');
}
function queryFromState(st){
  const q = new URLSearchParams({deal: st.deal || 'sale'});
  for (const k of ['area','type','sub','pmin','pmax','smin','smax','beds','baths','year','code','parking','energy','yr','feat','view','fl']) if (st[k]) q.set(k, st[k]);
  if (st.poly) q.set('poly', st.poly);
  if (st.sort !== 'new') q.set('sort', st.sort);
  return q.toString();
}


/* Τίτλος της σελίδας αποτελεσμάτων ανάλογα με το είδος της αναζήτησης (π.χ. «Πωλήσεις Κατοικιών - Αγορά Σπιτιού») */
const SUB_GEN = {}; SUB_COLS.forEach(c => c.items.forEach(([k, l]) => SUB_GEN[k] = l));
function resultsTitle(st){
  const head = {sale:'Πωλήσεις', rent:'Ενοικιάσεις', auction:'Πλειστηριασμοί'}[st.deal] || 'Πωλήσεις';
  const tail = {sale:' - Αγορά Σπιτιού', rent:' - Ενοικίαση Σπιτιού', auction:''}[st.deal] || '';
  const subs = csv(st.sub);
  let what = 'Ακινήτων', home = false;
  if (subs.length === 1 && SUB_GEN[subs[0]]) what = SUB_GEN[subs[0]];
  else if (st.type === 'Επαγγελματικά') what = 'Επαγγελματικών Χώρων';
  else if (st.type === 'Γη') what = 'Οικοπέδων και Γης';
  else if (st.type === 'Διαμερίσματα') what = 'Διαμερισμάτων';
  else if (st.type === 'Μονοκατοικίες') what = 'Μονοκατοικιών';
  else if (st.type === 'Μεζονέτες') what = 'Μεζονετών';
  else if (st.type === 'Κατοικία'){ what = 'Κατοικιών'; home = true; }
  let t = head + ' ' + what;
  const area = st.area ? String(st.area).split(',')[0].trim() : '';
  if (area) t += ', ' + area;
  else if (st.poly) t += ' στην περιοχή που σχεδιάσατε';
  else if (home) t += tail;
  return t;
}


/* =====================================================
   ΧΑΡΤΗΣ: υπόβαθρο με αυτόματη εναλλακτική πηγή
   ===================================================== */
function addBaseLayer(map){
  const sources = [
    {url:'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', attr:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>', sub:'abcd'},
    {url:'https://tile.openstreetmap.org/{z}/{x}/{y}.png', attr:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>', sub:'abc'}
  ];
  if (CONFIG.tileUrl) sources.unshift({url:CONFIG.tileUrl, attr:CONFIG.tileAttribution || '', sub:'abc'});
  let i = 0, errors = 0, layer = null, warned = false;
  const use = () => {
    if (layer) map.removeLayer(layer);
    const s = sources[i];
    layer = L.tileLayer(s.url, {maxZoom:19, attribution:s.attr, subdomains:s.sub, referrerPolicy:'origin'});
    layer.on('tileerror', () => {
      if (++errors < 3) return;
      errors = 0;
      if (i < sources.length - 1){ i++; use(); }
      else if (!warned){
        warned = true;
        const w = document.createElement('div');
        w.className = 'map-warn';
        w.innerHTML = 'Τα πλακίδια του χάρτη δεν φορτώνουν. Αν ανοίξατε το αρχείο απευθείας από τον υπολογιστή σας, ανεβάστε το site στο domain σας ή ανοίξτε το μέσω τοπικού server.';
        map.getContainer().appendChild(w);
      }
    });
    layer.addTo(map);
  };
  use();
}
