/* =====================================================
   Realteg: λογαριασμοί χρηστών (Firebase Authentication + Firestore)
   Οι ρυθμίσεις παρακάτω είναι δημόσιες από τη φύση τους.
   Τα δεδομένα προστατεύονται από τους κανόνες ασφαλείας του Firestore.
   ===================================================== */
const FB_CONFIG = {
  apiKey: 'AIzaSyAmF27nGVPdzMSvGwJFQe9mc28Zbpq39GQ',
  authDomain: 'realteg-c1106.firebaseapp.com',
  projectId: 'realteg-c1106',
  storageBucket: 'realteg-c1106.firebasestorage.app',
  messagingSenderId: '458002959261',
  appId: '1:458002959261:web:1c4d7a27293bd93bef7d74'
};
const FACEBOOK_ENABLED = false;      // βάλτε true όταν ρυθμιστεί το Facebook Login στο Firebase
const FB_SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
const HINT_KEY = 'realteg_user';

(function(){
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const listeners = [];
  let sdk = null, sdkPromise = null, pendingProfile = null, pushTimer = null;
  const A = window.RT_AUTH = { user: null, profile: null, ready: false };

  const hint = () => { try { return JSON.parse(localStorage.getItem(HINT_KEY) || 'null'); } catch(e){ return null; } };
  const setHint = h => { try { h ? localStorage.setItem(HINT_KEY, JSON.stringify(h)) : localStorage.removeItem(HINT_KEY); } catch(e){} };

  /* ---------- φόρτωση του Firebase μόνο όταν χρειάζεται ---------- */
  function loadSDK(){
    if (sdkPromise) return sdkPromise;
    sdkPromise = (async () => {
      const [app, auth, fs] = await Promise.all([import(FB_SDK + 'firebase-app.js'), import(FB_SDK + 'firebase-auth.js'), import(FB_SDK + 'firebase-firestore.js')]);
      const a = app.initializeApp(FB_CONFIG);
      const authI = auth.getAuth(a); authI.languageCode = 'el';
      sdk = { auth, fs, authI, db: fs.getFirestore(a) };
      auth.onAuthStateChanged(authI, onState);
      return sdk;
    })();
    sdkPromise.catch(() => { sdkPromise = null; });
    return sdkPromise;
  }
  A.ensure = loadSDK;

  const userRef = () => sdk.fs.doc(sdk.db, 'users', A.user.uid);
  const localFavs = () => (typeof favs !== 'undefined' ? favs : new Set());

  async function onState(u){
    A.user = u || null; A.profile = null;
    if (u){
      setHint({ name: u.displayName || (u.email || '').split('@')[0] });
      try { await syncProfile(); } catch(e){ console.warn('Firestore:', e && e.message); }
    } else setHint(null);
    A.ready = true;
    renderBtn(); listeners.forEach(f => { try { f(A.user, A.profile); } catch(e){} });
  }

  /* δημιουργία/φόρτωση προφίλ και συγχώνευση αγαπημένων */
  async function syncProfile(){
    const { fs } = sdk, ref = userRef(), snap = await fs.getDoc(ref);
    const local = [...localFavs()].map(String);
    if (!snap.exists()){
      const p = pendingProfile || {};
      A.profile = { name: p.name || A.user.displayName || '', company: p.company || '', email: A.user.email || '', favs: local };
      await fs.setDoc(ref, { ...A.profile, createdAt: fs.serverTimestamp(), updatedAt: fs.serverTimestamp() });
    } else {
      A.profile = snap.data();
      const cloud = (A.profile.favs || []).map(String);
      const union = [...new Set([...cloud, ...local])];
      if (union.length !== cloud.length){ A.profile.favs = union; await fs.setDoc(ref, { favs: union, updatedAt: fs.serverTimestamp() }, { merge: true }); }
      if (union.length !== local.length){
        const f = localFavs(); union.forEach(id => f.add(id));
        try { localStorage.setItem('realteg_favs', JSON.stringify([...f])); } catch(e){}
        window.dispatchEvent(new Event('rt:favs'));
      }
    }
    pendingProfile = null;
  }

  /* καλείται από το saveFavs() του common.js */
  A.pushFavs = function(){
    if (!A.user || !sdk) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      if (!A.user) return;                       // αν αποσυνδέθηκε στο μεταξύ, δεν γράφουμε τίποτα
      const arr = [...localFavs()].map(String).slice(0, 300);
      sdk.fs.setDoc(userRef(), { favs: arr, updatedAt: sdk.fs.serverTimestamp() }, { merge: true }).catch(e => console.warn('Firestore:', e && e.message));
      if (A.profile) A.profile.favs = arr;
    }, 500);
  };


  /* αποθηκευμένες αναζητήσεις: διαβάζουμε πρώτα το πιο πρόσφατο έγγραφο, ώστε να μην πατηθούν οι αλλαγές του διακομιστή (seen) */
  A.mutateSearches = async function(fn){
    if (!A.user) throw new Error('no-user');
    await loadSDK();
    const ref = userRef(), snap = await sdk.fs.getDoc(ref);
    const cur = snap.exists() && Array.isArray(snap.data().searches) ? snap.data().searches : [];
    const next = fn(cur.map(x => ({ ...x })));
    if (!Array.isArray(next) || next.length > 10) throw new Error('limit');
    await sdk.fs.setDoc(ref, { searches: next, updatedAt: sdk.fs.serverTimestamp() }, { merge: true });
    if (A.profile) A.profile.searches = next;
    return next;
  };
  A.getSearches = async function(){
    if (!A.user) return [];
    await loadSDK();
    const snap = await sdk.fs.getDoc(userRef());
    return snap.exists() && Array.isArray(snap.data().searches) ? snap.data().searches : [];
  };

  A.onChange = function(cb){ listeners.push(cb); if (A.ready) cb(A.user, A.profile); };

  A.saveProfile = async function(data){
    const name = String(data.name || '').trim().slice(0, 100), company = String(data.company || '').trim().slice(0, 100);
    await sdk.auth.updateProfile(A.user, { displayName: name });
    await sdk.fs.setDoc(userRef(), { name, company, updatedAt: sdk.fs.serverTimestamp() }, { merge: true });
    A.profile = { ...(A.profile || {}), name, company }; setHint({ name: name || (A.user.email || '').split('@')[0] }); renderBtn();
  };

  A.signOut = async function(){ await loadSDK(); await sdk.auth.signOut(sdk.authI); };

  A.deleteAccount = async function(){
    const u = A.user, ref = userRef();
    await sdk.fs.deleteDoc(ref);
    await sdk.auth.deleteUser(u);
  };

  /* ---------- μηνύματα σφαλμάτων ---------- */
  function errText(e){
    const c = (e && e.code) || '';
    if (/popup-closed-by-user|cancelled-popup-request/.test(c)) return '';
    const m = {
      'auth/invalid-credential': 'Λάθος email ή κωδικός.', 'auth/wrong-password': 'Λάθος email ή κωδικός.', 'auth/user-not-found': 'Λάθος email ή κωδικός.',
      'auth/invalid-login-credentials': 'Λάθος email ή κωδικός.', 'auth/email-already-in-use': 'Υπάρχει ήδη λογαριασμός με αυτό το email. Δοκιμάστε σύνδεση.',
      'auth/weak-password': 'Ο κωδικός πρέπει να έχει τουλάχιστον 6 χαρακτήρες.', 'auth/invalid-email': 'Το email δεν είναι έγκυρο.',
      'auth/popup-blocked': 'Ο περιηγητής μπλόκαρε το παράθυρο σύνδεσης. Επιτρέψτε τα αναδυόμενα παράθυρα και δοκιμάστε ξανά.',
      'auth/account-exists-with-different-credential': 'Υπάρχει ήδη λογαριασμός με αυτό το email μέσω άλλης μεθόδου (π.χ. Google). Συνδεθείτε με εκείνη.',
      'auth/too-many-requests': 'Πάρα πολλές προσπάθειες. Δοκιμάστε ξανά σε λίγα λεπτά.', 'auth/network-request-failed': 'Πρόβλημα σύνδεσης στο διαδίκτυο. Δοκιμάστε ξανά.',
      'auth/operation-not-allowed': 'Αυτός ο τρόπος σύνδεσης δεν είναι ακόμα διαθέσιμος.', 'auth/unauthorized-domain': 'Αυτό το domain δεν είναι εξουσιοδοτημένο στο Firebase.',
      'auth/requires-recent-login': 'Για λόγους ασφαλείας, συνδεθείτε ξανά και επαναλάβετε την ενέργεια.'
    };
    return m[c] || 'Κάτι πήγε στραβά. Δοκιμάστε ξανά.';
  }
  A.errText = errText;

  /* ---------- κουμπί στο header ---------- */
  function renderBtn(){
    const host = $('#authBtn'); if (!host) return;
    const h = A.user ? { name: A.user.displayName || (A.user.email || '').split('@')[0] } : hint();
    if (!h){
      host.innerHTML = '<button type="button" class="au-login" id="auLogin">Σύνδεση</button>';
      $('#auLogin').onclick = () => A.open('login');
      return;
    }
    const n = (h.name || 'Λογαριασμός').trim(), ini = (n[0] || 'Λ').toUpperCase();
    host.innerHTML = `<button type="button" class="au-user" id="auUser" aria-haspopup="menu" aria-expanded="false"><span class="au-ini">${esc(ini)}</span><span class="au-name">${esc(n.split(' ')[0])}</span></button>
      <div class="au-menu" id="auMenu" role="menu" hidden>
        <div class="au-who">${esc(n)}${A.user && A.user.email ? `<small>${esc(A.user.email)}</small>` : ''}</div>
        <a role="menuitem" href="logariasmos.html">Ο λογαριασμός μου</a>
        <a role="menuitem" href="logariasmos.html#apothikeumena">Αποθηκευμένα ακίνητα</a>
        <a role="menuitem" href="logariasmos.html#anazitiseis">Αποθηκευμένες αναζητήσεις</a>
        <button type="button" role="menuitem" id="auOut">Αποσύνδεση</button>
      </div>`;
    const btn = $('#auUser'), menu = $('#auMenu');
    btn.onclick = e => { e.stopPropagation(); const o = menu.hidden; menu.hidden = !o; btn.setAttribute('aria-expanded', o); };
    menu.onclick = e => e.stopPropagation();
    $('#auOut').onclick = async () => { menu.hidden = true; try { await A.signOut(); } catch(e){} if (/logariasmos/.test(location.pathname)) location.href = 'index.html'; };
  }
  document.addEventListener('click', () => { const m = $('#auMenu'); if (m) { m.hidden = true; const b = $('#auUser'); if (b) b.setAttribute('aria-expanded', 'false'); } });

  /* ---------- παράθυρο σύνδεσης / εγγραφής ---------- */
  const GOOGLE_SVG = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.100 3.600l6.800-6.800C35.800 2.400 30.300 0 24 0 14.600 0 6.500 5.400 2.600 13.200l7.900 6.100C12.400 13.600 17.700 9.500 24 9.500z"/><path fill="#4285F4" d="M46.500 24.500c0-1.600-.1-3.100-.4-4.500H24v9h12.700c-.6 3-2.300 5.500-4.800 7.200l7.600 5.900c4.500-4.100 7-10.200 7-17.600z"/><path fill="#FBBC05" d="M10.500 28.700c-.5-1.400-.8-3-.8-4.700s.3-3.200.8-4.700l-7.900-6.100C.9 16.400 0 20.100 0 24s.9 7.600 2.600 10.800l7.900-6.100z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.600-5.900c-2.100 1.400-4.900 2.300-8.300 2.300-6.300 0-11.600-4.100-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48z"/></svg>';
  const FB_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="#1877f2" aria-hidden="true"><path d="M24 12a12 12 0 10-13.900 11.900v-8.400H7.100V12h3V9.400c0-3 1.800-4.700 4.500-4.700 1.300 0 2.700.2 2.700.2v3h-1.500c-1.500 0-2 .9-2 1.900V12h3.400l-.5 3.500h-2.800v8.400A12 12 0 0024 12z"/></svg>';

  let modal = null, mode = 'login';
  function build(){
    modal = document.createElement('div');
    modal.className = 'au-back'; modal.hidden = true;
    modal.innerHTML = `<div class="au-modal" role="dialog" aria-modal="true" aria-labelledby="auTitle">
      <button type="button" class="au-x" id="auClose" aria-label="Κλείσιμο">✕</button>
      <h2 id="auTitle">Σύνδεση</h2>
      <p class="au-sub" id="auSub">Αποθηκεύστε ακίνητα και βρείτε τα σε οποιαδήποτε συσκευή.</p>
      <div class="au-tabs" role="tablist"><button type="button" role="tab" data-m="login">Σύνδεση</button><button type="button" role="tab" data-m="signup">Εγγραφή</button></div>
      <div class="au-social">
        <button type="button" class="au-prov" data-p="google">${GOOGLE_SVG}<span>Συνέχεια με Google</span></button>
        ${FACEBOOK_ENABLED ? `<button type="button" class="au-prov" data-p="facebook">${FB_SVG}<span>Συνέχεια με Facebook</span></button>` : ''}
      </div>
      <div class="au-or"><span>ή με email</span></div>
      <form id="auForm" novalidate>
        <div data-only="signup"><label for="auName">Ονοματεπώνυμο</label><input type="text" id="auName" autocomplete="name" maxlength="100"></div>
        <div data-only="signup"><label for="auCompany">Εταιρεία <small>(προαιρετικό)</small></label><input type="text" id="auCompany" autocomplete="organization" maxlength="100"></div>
        <label for="auEmail">Email</label><input type="email" id="auEmail" autocomplete="email" required>
        <label for="auPass">Κωδικός</label><input type="password" id="auPass" autocomplete="current-password" required minlength="6">
        <label class="au-chk" data-only="signup"><input type="checkbox" id="auConsent"> <span>Διάβασα και αποδέχομαι την <a href="politiki-aporritou.html" target="_blank" rel="noopener">Πολιτική Απορρήτου</a>.</span></label>
        <div class="au-err" id="auErr" role="alert" hidden></div>
        <div class="au-ok" id="auOk" role="status" hidden></div>
        <button class="btn btn-primary au-submit" type="submit" id="auSubmit">Σύνδεση</button>
        <button type="button" class="au-link" id="auForgot" data-only="login">Ξέχασα τον κωδικό μου</button>
      </form>
    </div>`;
    document.body.appendChild(modal);
    modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });
    $('#auClose').onclick = close;
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });
    modal.querySelectorAll('.au-tabs button').forEach(b => b.onclick = () => setMode(b.dataset.m));
    modal.querySelectorAll('.au-prov').forEach(b => b.onclick = () => social(b.dataset.p));
    $('#auForm').onsubmit = submit;
    $('#auForgot').onclick = forgot;
  }
  function setMode(m){
    mode = m;
    $('#auTitle').textContent = m === 'signup' ? 'Δημιουργία λογαριασμού' : 'Σύνδεση';
    $('#auSubmit').textContent = m === 'signup' ? 'Δημιουργία λογαριασμού' : 'Σύνδεση';
    $('#auPass').autocomplete = m === 'signup' ? 'new-password' : 'current-password';
    modal.querySelectorAll('[data-only]').forEach(el => el.hidden = el.dataset.only !== m);
    modal.querySelectorAll('.au-tabs button').forEach(b => { const on = b.dataset.m === m; b.setAttribute('aria-selected', on); b.classList.toggle('on', on); });
    msg('');
  }
  function msg(err, ok){
    const e = $('#auErr'), o = $('#auOk');
    e.hidden = !err; e.textContent = err || ''; o.hidden = !ok; o.textContent = ok || '';
  }
  function busy(on){ modal.querySelectorAll('button, input').forEach(el => { if (el.id !== 'auClose') el.disabled = on; }); }
  function close(){
    if (modal) modal.hidden = true; document.body.classList.remove('au-open');
    setTimeout(() => { if (!A.user && A.cancelPending) A.cancelPending(); }, 1500);   // αν έκλεισε χωρίς σύνδεση, ξεχνάμε το εκκρεμές αγαπημένο
  }
  const DEFAULT_SUB = 'Αποθηκεύστε ακίνητα και βρείτε τα σε οποιαδήποτε συσκευή.';
  A.open = function(m, reason){
    if (!modal) build();
    $('#auSub').textContent = reason || DEFAULT_SUB;
    setMode(m === 'signup' ? 'signup' : 'login');
    modal.hidden = false; document.body.classList.add('au-open');
    loadSDK().catch(() => msg('Δεν ήταν δυνατή η φόρτωση της υπηρεσίας σύνδεσης. Ελέγξτε τη σύνδεσή σας στο internet.'));
    setTimeout(() => { const f = $(mode === 'signup' ? '#auName' : '#auEmail'); if (f) f.focus(); }, 30);
  };

  async function social(p){
    msg(''); busy(true);
    try {
      await loadSDK();
      const { auth, authI } = sdk;
      const prov = p === 'facebook' ? new auth.FacebookAuthProvider() : new auth.GoogleAuthProvider();
      await auth.signInWithPopup(authI, prov);
      close();
    } catch(e){ msg(errText(e)); } finally { busy(false); }
  }

  async function submit(ev){
    ev.preventDefault(); msg('');
    const email = $('#auEmail').value.trim(), pass = $('#auPass').value;
    if (!email || !pass) return msg('Συμπληρώστε email και κωδικό.');
    if (mode === 'signup'){
      const name = $('#auName').value.trim();
      if (!name) return msg('Συμπληρώστε το ονοματεπώνυμό σας.');
      if (pass.length < 6) return msg('Ο κωδικός πρέπει να έχει τουλάχιστον 6 χαρακτήρες.');
      if (!$('#auConsent').checked) return msg('Για να δημιουργήσετε λογαριασμό χρειάζεται να αποδεχτείτε την Πολιτική Απορρήτου.');
    }
    busy(true);
    try {
      await loadSDK();
      const { auth, authI } = sdk;
      if (mode === 'signup'){
        pendingProfile = { name: $('#auName').value.trim().slice(0, 100), company: $('#auCompany').value.trim().slice(0, 100) };
        const cred = await auth.createUserWithEmailAndPassword(authI, email, pass);
        try { await auth.updateProfile(cred.user, { displayName: pendingProfile.name }); } catch(e){}
        try { await auth.sendEmailVerification(cred.user); } catch(e){}
      } else {
        await auth.signInWithEmailAndPassword(authI, email, pass);
      }
      close();
    } catch(e){ pendingProfile = null; msg(errText(e)); } finally { busy(false); }
  }

  async function forgot(){
    msg('');
    const email = $('#auEmail').value.trim();
    if (!email) return msg('Γράψτε πρώτα το email σας και ξαναπατήστε «Ξέχασα τον κωδικό μου».');
    busy(true);
    try { await loadSDK(); await sdk.auth.sendPasswordResetEmail(sdk.authI, email); msg('', 'Στείλαμε email με οδηγίες για νέο κωδικό (δείτε και τον φάκελο ανεπιθύμητων).'); }
    catch(e){ msg(errText(e)); } finally { busy(false); }
  }

  /* ---------- εκκίνηση ---------- */
  function start(){
    renderBtn();
    if (hint()) loadSDK().catch(() => {});          // επισκέπτης που είχε συνδεθεί: επαναφορά συνεδρίας
    if (location.hash === '#syndesi') A.open('login');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 0)); else setTimeout(start, 0);
})();
