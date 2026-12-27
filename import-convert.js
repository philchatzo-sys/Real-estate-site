/* Μετατροπέας λιστών πλειστηριασμών (Auction Tracker) -> πρότυπο εισαγωγής iList v1.7.
   Καθαρή λογική (χωρίς DOM): τρέχει στον browser (admin-import.html) και στο Node (δοκιμές). */
(function (root) {
  var TPL = [["RefId", "IsDeleted", "AimId", "CategoryId", "SubCategoryId", "Price", "SqrMeters", "PlotSize", "EnergyClassId", "Latitude", "Longitude", "Latitude2", "Longitude2", "AreaId", "SubAreaId", "Rooms", "Baths", "Wc", "Parkings", "ParkingTypeId", "FloorId", "BuildingFactor", "CoverageFactor", "CityPlanId", "AdGr", "AdEn", "HomeownerId", "HomeownerRefId", "HomeownerFirstName", "HomeownerLastName", "HomeownerEmail", "HomeownerMobile", "HomeownerPhone", "HomeownerDebtor", "SourceId", "AuctionSourceId", "AuctionCode", "AuctionRound", "AuctionDate", "CutOffDate", "PartnerId", "PhotoUrl1", "PhotoUrl2", "PhotoUrl3", "PhotoUrl4", "PhotoUrl5", "PhotoUrl6", "PhotoUrl7", "PhotoUrl8", "PhotoUrl9", "PhotoUrl10", "PhotoUrl11", "PhotoUrl12", "PhotoUrl13", "PhotoUrl14", "PhotoUrl15", "PhotoUrl16", "PhotoUrl17", "PhotoUrl18", "PhotoUrl19", "PhotoUrl20", "AuctionHistory", "CustomCode", "AuctionInfo", "ConstructionYear", "Tags", "OwnershipStatus", "OwnershipPerc", "AuctionAssignmentDate", "AuctioneerId", "StatusId", "Address", "AuctionNotes", "BuildingName", "PostalCode"], ["string", "boolean", "int", "int", "int", "int", "double", "double", "int", "double", "double", "double", "double", "int", "int", "int", "int", "int", "int", "int", "int", "double", "double", "int", "string", "string", "int", "string", "string", "string", "string", "string", "string", "string", "int", "int", "string", "int", "datetime (ISO 8601 format)", "datetime (ISO 8601 format)", "int", "url", "url", "url", "url", "url", "url", "url", "url", "url", "url", "url", "url", "url", "url", "url", "url", "url", "url", "url", "url", "json", "string", "string", "int", "string", "int", "int", "datetime (ISO 8601 format)", "int", "int", "string", "string", "string", "string"], ["Mandatory", "Mandatory", "Mandatory", "Mandatory", "Mandatory", "Mandatory", "Mandatory", null, "Mandatory", "Mandatory", "Mandatory", "Mandatory", "Mandatory", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, "[{\"RefId\":string, \"AuctionDate\":datetime (ISO 8601 format),\"FirstOfferPrice\":int,\"Status\":string}]", null, null, null, null, null, null, null, null, null, null, null, null, null]];
  var COLS = TPL[0], CI = {};
  COLS.forEach(function (c, i) { CI[c] = i; });

  function norm(s) {
    s = String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ς/g, 'σ');
    return s.replace(/[^a-zα-ω0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  /* (κατηγορία πηγής, τύπος πηγής) -> [CategoryId, SubCategoryId] */
  var SUB = {
    'ξενοδοχειακη μοναδα': [2, 17], 'ξενοδοχειο': [2, 17], 'γραφειο': [2, 12], 'καταστημα': [2, 13], 'αποθηκη': [2, 14],
    'βιομηχανικοσ χωροσ': [2, 15], 'βιοτεχνικοσ χωροσ': [2, 16], 'επαγγελματικο κτιριο': [2, 18],
    'διαμερισμα': [1, 1], 'μεζονετα': [1, 3], 'μονοκατοικια': [1, 4], 'βιλα': [1, 5], 'οικοπεδο': [3, 21], 'αγροτεμαχιο': [3, 22],
    'εκταση': [3, 31], 'χωραφι': [3, 32], 'υπογειο parking': [4, 24], 'κλειστο parking': [4, 24], 'parking πιλοτησ': [4, 24],
    'ανοιχτο parking': [4, 24], 'parking': [4, 24], 'κτηρια μεικτησ χρησησ': [1, 8]
  };
  var KEYWORDS = [  /* εικασία τύπου από τον τίτλο όταν ο τύπος πηγής είναι «Άλλο / Χώρος / κενός» */
    [/δικαιωμα (κατασκευησ|υψουν)|αερασ/, [4, 28]], [/θεση σταθμευσησ|parking|γκαραζ/, [4, 24]], [/αποθηκ/, [2, 14]],
    [/γραφει/, [2, 12]], [/καταστημ/, [2, 13]], [/κτηνοτροφ|βιοτεχν/, [2, 16]], [/βιομηχαν/, [2, 15]], [/ξενοδοχ/, [2, 17]],
    [/μεζονετ/, [1, 3]], [/μονοκατοικ/, [1, 4]], [/διαμερισμ/, [1, 1]], [/οικοπεδ/, [3, 21]], [/αγροτεμαχ/, [3, 22]], [/εκταση/, [3, 31]]
  ];
  var CAT_DEFAULT = { 'κατοικιεσ': [1, 1], 'επαγγελματικοι χωροι': [2, 13], 'γη': [3, 21], 'παρκινγκ': [4, 24], 'πάρκινγκ': [4, 24] };

  function subOf(d) {
    var t = norm(d.SubCategoryGR), hit = SUB[t];
    var generic = !hit || t === 'κτηριο' || t === 'αλλο' || t === 'χωροσ';
    if (t === 'κτηριο' || t === 'κτιριο') return { v: norm(d.CategoryGR).indexOf('επαγγελ') === 0 ? [2, 18] : [1, 8] };
    if (hit && !generic) return { v: hit };
    var title = norm(d.TitleGR);
    for (var i = 0; i < KEYWORDS.length; i++) if (KEYWORDS[i][0].test(title)) return { v: KEYWORDS[i][1], guess: true };
    var def = CAT_DEFAULT[norm(d.CategoryGR)];
    return def ? { v: def, guess: true } : { v: null };
  }
  function floorId(raw) {
    var t = norm(raw); if (!t) return null;
    var fixed = { 'υπογειο': 10, 'ημιυπογειο': 20, 'ισογειο': 30, 'υπερυψωμενο ισογειο': 40, 'ημιωροφοσ': 45, '2ο υπογειο': 1 };
    if (fixed[t]) return fixed[t];
    var m = t.match(/^(\d{1,2})/); if (!m) return null;
    var n = +m[1]; return n >= 1 && n <= 16 ? 40 + n * 10 : n > 16 ? 210 : null;
  }
  var TNAME = {  /* SubCategoryId -> [ελληνικά, αγγλικά] */
    1: ['Διαμέρισμα', 'Apartment'], 3: ['Μεζονέτα', 'Maisonette'], 4: ['Μονοκατοικία', 'Detached house'], 5: ['Βίλα', 'Villa'],
    8: ['Κτίριο', 'Building'], 12: ['Γραφείο', 'Office'], 13: ['Κατάστημα', 'Shop'], 14: ['Αποθήκη', 'Warehouse'],
    15: ['Βιομηχανικός χώρος', 'Industrial space'], 16: ['Βιοτεχνικός χώρος', 'Light industrial space'], 17: ['Ξενοδοχείο', 'Hotel'],
    18: ['Κτίριο επαγγελματικών χώρων', 'Commercial building'], 21: ['Οικόπεδο', 'Land plot'], 22: ['Αγροτεμάχιο', 'Agricultural plot'],
    24: ['Θέση στάθμευσης', 'Parking space'], 28: ['Δικαίωμα', 'Right'], 31: ['Έκταση', 'Land area'], 32: ['Χωράφι', 'Field']
  };
  function floorEn(f) {
    var t = norm(f), fx = { 'ισογειο': 'Ground floor', 'υπογειο': 'Basement', 'ημιυπογειο': 'Semi-basement', 'ημιωροφοσ': 'Mezzanine' };
    if (fx[t]) return fx[t];
    var m = t.match(/^(\d+)(\s*\+)?/); if (!m) return f;
    var n = +m[1], sfx = n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
    return n + sfx + (m[2] ? ' and above' : '');
  }
  function money(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function moneyEn(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function sqmTxt(n, dec) { n = +n; var r = n >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10); return dec ? r.replace('.', ',') : r; }
  function floorSentence(f) {
    var t = norm(f); if (!t) return '';
    var fx = { 'ισογειο': 'στο ισόγειο', 'υπογειο': 'στο υπόγειο', 'ημιυπογειο': 'στο ημιυπόγειο', 'ημιωροφοσ': 'στον ημιόροφο', 'υπερυψωμενο ισογειο': 'στο υπερυψωμένο ισόγειο' };
    if (fx[t]) return fx[t];
    var m = t.match(/^(\d+)(\s*\+)?/); if (!m) return '';
    return 'στον ' + m[1] + 'ο όροφο' + (m[2] ? ' και άνω' : '');
  }
  function floorEnPhrase(f) {
    var t = norm(f), fx = { 'ισογειο': 'on the ground floor', 'υπογειο': 'in the basement', 'ημιυπογειο': 'in the semi-basement', 'ημιωροφοσ': 'on the mezzanine', 'υπερυψωμενο ισογειο': 'on the elevated ground floor' };
    if (fx[t]) return fx[t];
    var m = t.match(/^(\d+)(\s*\+)?/); if (!m) return '';
    var n = +m[1], sfx = n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
    return 'on the ' + n + sfx + ' floor' + (m[2] ? ' or above' : '');
  }
  function describe(o) {
    var t = TNAME[o.sub] || ['Ακίνητο', 'Property'], where = o.area || o.muni || '';
    var muni = o.muni && o.area && norm(o.muni) !== norm(o.area) ? ' (Δήμος ' + o.muni + ')' : '';
    var land = o.sub === 21 || o.sub === 22 || o.sub === 31 || o.sub === 32, parking = o.sub === 24;
    var gr = [], en = [];
    gr.push(t[0] + ' ' + sqmTxt(o.sqm, true) + ' τ.μ. προς πώληση' + (o.reos ? '' : ' μέσω πλειστηριασμού') + (where ? ', στην περιοχή ' + where + muni : '') + '.');
    en.push(sqmTxt(o.sqm) + ' sq.m. ' + t[1].toLowerCase() + ' for sale' + (o.reos ? '' : ' by auction') + (where ? ' in ' + where : '') + '.');
    var detached = o.sub === 4 || o.sub === 5 || o.sub === 8 || o.sub === 18;
    var fs = !land && !parking && !detached ? floorSentence(o.floor) : '', fe = fs ? floorEnPhrase(o.floor) : '', yr = !land && !parking && o.year;
    if (fs && yr) { gr.push('Βρίσκεται ' + fs + ' και κατασκευάστηκε το ' + o.year + '.'); en.push('It is located ' + fe + ' and was built in ' + o.year + '.'); }
    else if (fs) { gr.push('Βρίσκεται ' + fs + '.'); en.push('It is located ' + fe + '.'); }
    else if (yr) { gr.push('Κατασκευάστηκε το ' + o.year + '.'); en.push('Built in ' + o.year + '.'); }
    var pp = !parking && o.sqm > 0 ? Math.round(o.price / o.sqm / 10) * 10 : 0;
    gr.push((o.reos ? 'Η τιμή πώλησης είναι ' : 'Η τιμή εκκίνησης του πλειστηριασμού είναι ') + money(o.price) + ' €' + (pp ? ' (περίπου ' + money(pp) + ' €/τ.μ.)' : '') + '.');
    en.push((o.reos ? 'The sale price is €' : 'The starting auction price is €') + moneyEn(o.price) + (pp ? ' (approx. €' + moneyEn(pp) + '/sq.m.)' : '') + '.');
    gr.push('Για πληροφορίες' + (o.reos ? '' : ' και υποστήριξη στη διαδικασία συμμετοχής') + ' επικοινωνήστε με τη Realteg Real Estate.');
    en.push('For information' + (o.reos ? '' : ' and support with the bidding process') + ', please contact Realteg Real Estate.');
    return [gr.join('\n\n'), en.join('\n\n')];
  }
  var EXCL_RX = /εξ αδιαιρετου|δικαιωμα υψουν|ψιλη κυριοτητα|επικαρπια|δικαιωμα κατασκευ/;
  function upper(t) { return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(); }
  function fnv(str) { var h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return ('00000000' + h.toString(16)).slice(-8); }
  /* περιοχές που το iList δεν υπολογίζει από τις συντεταγμένες (UniqueCode -> [AreaId, SubAreaId]) */
  var AREA_FIX = { 'LxiQPB2yRP': [3769, 376949], 'ib6j2b2t8D': [3494, 121630] };
  function pad9(v) { var x = String(v == null ? '' : v).replace(/\D/g, ''); return x ? ('000000000' + x).slice(-9) : ''; }
  function iso(v) {
    if (v instanceof Date) return v.getFullYear() + '-' + ('0' + (v.getMonth() + 1)).slice(-2) + '-' + ('0' + v.getDate()).slice(-2);
    if (typeof v === 'number' && v > 20000) { var u = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000); return u.getUTCFullYear() + '-' + ('0' + (u.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + u.getUTCDate()).slice(-2); }
    var s = String(v || ''); var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[0] : s;
  }

  /* rows: πίνακας αντικειμένων με τα ονόματα στηλών της πηγής. opts: provider, today (YYYY-MM-DD) */
  /* Αντιστοίχιση με φωτογραφίες Altamira: ίδια θέση (≈50 μ.) και ίδια τιμή (τρέχουσα ή αρχική, ανοχή 1%).
     Το εμβαδόν δεν είναι αξιόπιστο κριτήριο (το portal δείχνει συχνά άλλο εμβαδόν από το Tracker), άρα χρησιμεύει μόνο για ισοπαλία. */
  function findPhotos(list, la, ln, sqm, price) {
    if (!list || !list.length || !isFinite(la) || !isFinite(ln) || !price) return null;
    var best = null, bs = 1e18;
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (Math.abs(c.la - la) > 0.0005 || Math.abs(c.ln - ln) > 0.0006) continue;
      var d = Math.min(Math.abs((c.p || 0) - price), c.o ? Math.abs(c.o - price) : 1e18);
      if (d > price * 0.01) continue;
      var sc = d + (sqm && c.s ? Math.abs(c.s - sqm) * 0.01 : 0);
      if (sc < bs) { bs = sc; best = c; }
    }
    return best ? best.u.slice() : null;
  }
  /* γενική εικόνα ανά υποκατηγορία (όταν δεν υπάρχει φωτογραφία) */
  var PH_KIND = { 1: 'apartment', 3: 'apartment', 4: 'house', 5: 'house', 8: 'building', 18: 'building', 12: 'shop', 13: 'shop', 14: 'industrial', 15: 'industrial', 16: 'industrial', 17: 'hotel', 21: 'land', 22: 'land', 31: 'land', 32: 'land' };
  function whyNoPhoto(list, la, ln, price) {
    var near = [];
    for (var i = 0; i < list.length; i++) { var c = list[i]; if (Math.abs(c.la - la) <= 0.0005 && Math.abs(c.ln - ln) <= 0.0006) near.push(c); }
    if (!near.length) return 'Φωτογραφίες Altamira: δεν υπάρχει ακίνητο του portal σε απόσταση ~50 μ. (πιθανώς άλλος πάροχος ή δεν έχει φωτογραφίες)';
    return 'Φωτογραφίες Altamira: υπάρχουν ' + near.length + ' ακίνητα του portal στην ίδια θέση αλλά με άλλη τιμή (portal: ' + near.slice(0, 4).map(function (c) { return c.p + (c.o && c.o !== c.p ? '/' + c.o : ''); }).join(', ') + ' · Tracker: ' + price + ')';
  }
function convert(rows, opts) {
    opts = opts || {}; var provider = (opts.provider || 'DoValue').trim(), today = opts.today || iso(new Date());
    var reos = /reos/i.test(provider);
    var O = { onlyEauction: false, noPartial: true, noIncomplete: true, noApprox: true, noStorage: true, minResPrice: 180000 }; for (var ok in opts.rules || {}) O[ok] = opts.rules[ok];
    var out = [TPL[0]], review = [], st = { maxUrl: 0, total: 0, storage: 0, air: 0, imported: 0, suspended: 0, notEauction: 0, partial: 0, expired: 0, missing: 0, approxOut: 0, lowPrice: 0, guessed: 0, approx: 0, bundles: 0 };
    var cnt = {}; rows.forEach(function (d) { cnt[d.UniqueCode] = (cnt[d.UniqueCode] || 0) + 1; });
    var used = {};
    rows.forEach(function (d) {
      if (!d || !d.UniqueCode) return; st.total++;
      var code = String(d.UniqueCode).trim(), status = String(d.AuctionStatusDescr || ''), area = d.Area || d.Municipality || '';
      var rev = function (act, note) { review.push([code, area, status, act, note]); };
      var ns = norm(status);
      if (ns.indexOf('αναρτημ') < 0) { st.suspended++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Αναστολή / μη ενεργός: ' + status); }
      if (O.onlyEauction && ns.replace(/ /g, '').indexOf('eauction') !== 0) { st.notEauction++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Όχι eAuction: ' + status); }
      if (O.noPartial && EXCL_RX.test(norm(d.Tags) + ' ' + norm(d.TitleGR))) { st.partial++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Εξ αδιαιρέτου / δικαίωμα / ψιλή κυριότητα / επικαρπία: ' + String(d.Tags || d.TitleGR).split('||').join(', ')); }
      var date = iso(d.AuctionDate);
      if (date && date < today) { st.expired++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Η ημερομηνία πλειστηριασμού έχει περάσει (' + date + ')'); }
      var notes = [], sb = subOf(d);
      if (!sb.v) { st.missing++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Άγνωστος τύπος ακινήτου: ' + d.SubCategoryGR); }
      if (sb.guess) { st.guessed++; notes.push('Τύπος εικάζεται από τον τίτλο «' + d.TitleGR + '» (πηγή: ' + d.SubCategoryGR + ')'); }
      if (O.noStorage && (sb.v[1] === 14 || sb.v[1] === 24 || sb.v[0] === 4)) { st.storage++; return rev('ΕΞΑΙΡΕΘΗΚΕ', (sb.v[1] === 14 ? 'Αποθήκη' : 'Parking / θέση στάθμευσης') + (d.TitleGR ? ': ' + d.TitleGR : '')); }
      if (sb.v[1] === 28) { st.air++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Δικαίωμα (Αέρας): ' + d.TitleGR); }
      var price = Math.round(+d.FirstOfferPrice);
      if (!(price > 0)) { st.missing++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Χωρίς τιμή'); }
      if (sb.v[0] === 1 && O.minResPrice > 0 && price < O.minResPrice) { st.lowPrice++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Οικιστικό με τιμή κάτω από ' + money(O.minResPrice) + ' € (' + money(price) + ' €)'); }
      var sqm = parseFloat(d.SurfaceSqM);
      if (!(sqm > 0)) {
        var m = String(d.TitleGR || '').replace(/\./g, '').match(/(\d+(?:,\d+)?)\s*τ\.?\s*μ/i);
        if (m) { sqm = parseFloat(m[1].replace(',', '.')); notes.push('Εμβαδόν από τον τίτλο'); }
      }
      if (!(sqm > 0)) { st.missing++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Χωρίς εμβαδόν'); }
      var ll = String(d.GeoCoordinates || '').split(',').map(parseFloat);
      if (ll.length !== 2 || isNaN(ll[0]) || isNaN(ll[1])) { st.missing++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Χωρίς συντεταγμένες'); }
      var approx = d.GeoLevel && norm(d.GeoLevel) !== 'ακριβησ';
      if (approx && O.noApprox) { st.approxOut++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Προσεγγιστική θέση (' + d.GeoLevel + ')'); }
      if (O.noIncomplete && !String(d.Address || '').trim()) { st.missing++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Χωρίς διεύθυνση'); }
      if (O.noIncomplete && !(d.Area || d.Municipality)) { st.missing++; return rev('ΕΞΑΙΡΕΘΗΚΕ', 'Χωρίς περιοχή'); }
      if (approx) { st.approx++; notes.push('Προσεγγιστική θέση (' + d.GeoLevel + ')'); }
      var fl = floorId(d.FloorRawValue);
      if (d.FloorRawValue && fl == null) notes.push('Όροφος δεν αναγνωρίστηκε: ' + d.FloorRawValue);
      /* ίδιος κωδικός σε πολλά ακίνητα (πακέτο): μοναδικό RefId με το ΚΑΕΚ */
      /* Σταθερό RefId, ανεξάρτητο από το αρχείο: κωδικός + ΚΑΕΚ + σύντομο hash (διεύθυνση, όροφος, τύπος).
         Το ίδιο ακίνητο παίρνει το ίδιο RefId όποιο αρχείο κι αν το περιέχει (Tracker ή τμήματά του). */
      var bundle = cnt[code] > 1;
      if (bundle) st.bundles++;
      var ref = code + '~' + String(d.KAEK || '').replace(/[^0-9A-Za-z]+/g, '') + '~' + fnv(norm(d.Address) + '|' + norm(d.FloorRawValue) + '|' + norm(d.SubCategoryGR)).slice(0, 5);
      if (used[ref]) { var k = 2; while (used[ref + '-' + k]) k++; ref += '-' + k; }
      used[ref] = 1;
      var names = String(d.DebtorDescr || '').split('||').map(function (x) { return x.trim(); }).filter(Boolean);
      var vats = String(d.DebtorVatNumber == null ? '' : d.DebtorVatNumber).split('||').map(pad9).filter(Boolean);
      var pairs = names.map(function (n, i) { return vats[i] ? n + ' (ΑΦΜ ' + vats[i] + ')' : n; });
      var nt = ['Συνεργάτης: ' + provider];
      if (d.Portfolio) nt.push('Portfolio: ' + d.Portfolio);
      if (d.Tags) nt.push('Ιδιότητα: ' + String(d.Tags).split('||').join(', '));
      var lk = ''; Object.keys(d).forEach(function (k) { var x = d[k]; if (!lk && typeof x === 'string' && /^\s*https?:\/\/\S+/i.test(x) && (/eauction/i.test(x) || /link|url|συνδεσμ/i.test(k))) lk = x.trim().split(/\s+/)[0]; });
      if (lk) nt.push('Σύνδεσμος eAuction: ' + lk);
      if (pairs.length) nt.push('Οφειλέτες: ' + pairs.join(' | '));
      var flTxt = d.FloorRawValue ? String(d.FloorRawValue).replace(/\s*plus$/i, '+').trim() : '';
      var ad = describe({ sub: sb.v[1], sqm: sqm, area: d.Area, muni: d.Municipality, pref: '', floor: flTxt, year: d.ConstructionYear ? parseInt(d.ConstructionYear, 10) || '' : '', price: price, reos: reos });
      var v = {
        RefId: ref, IsDeleted: 0, AimId: reos ? 1 : 3, CategoryId: sb.v[0], SubCategoryId: sb.v[1], Price: price, SqrMeters: sqm, EnergyClassId: 10,
        Latitude: ll[0], Longitude: ll[1], Latitude2: ll[0], Longitude2: ll[1], FloorId: fl, AreaId: AREA_FIX[code.replace(/-\d+$/, '')] ? AREA_FIX[code.replace(/-\d+$/, '')][0] : null, SubAreaId: AREA_FIX[code.replace(/-\d+$/, '')] ? AREA_FIX[code.replace(/-\d+$/, '')][1] : null,
        HomeownerDebtor: names.join('; ') || null, SourceId: 39, PartnerId: opts.partnerId || null,
        AuctionSourceId: reos ? null : norm(status).replace(/ /g, '').indexOf('eauction') === 0 ? 1 : null,
        AuctionCode: reos ? null : code, AuctionDate: reos ? null : date || null, AuctionInfo: d.KAEK ? 'ΚΑΕΚ: ' + d.KAEK : null,
        ConstructionYear: d.ConstructionYear ? parseInt(d.ConstructionYear, 10) || null : null,
        Tags: (reos ? '' : 'ΠΛΕΙΣΤΗΡΙΑΣΜΟΣ ') + upper(provider), StatusId: 1, Address: d.Address || null,
        AdGr: ad[0], AdEn: ad[1],
        AuctionNotes: nt.join(' || '), PostalCode: d.PostCode ? String(d.PostCode) : null
      };
      /* Φωτογραφίες: αν το αρχείο έχει στήλες με συνδέσμους εικόνων (π.χ. PhotoUrl1, Photos, Εικόνες) περνούν στο iList (PhotoUrl1..20) */
      var pm = findPhotos(opts.photos, ll[0], ll[1], sqm, price), ph = pm || []; if (opts.photos) { if (ph.length) st.photos = (st.photos || 0) + 1; else { st.noPhotos = (st.noPhotos || 0) + 1; notes.push(pm ? 'Φωτογραφίες Altamira: το ακίνητο υπάρχει στο portal αλλά ΧΩΡΙΣ φωτογραφίες' : whyNoPhoto(opts.photos, ll[0], ll[1], price)); } }
      Object.keys(d).forEach(function (k) { var x = d[k]; if (typeof x === 'string' && /photo|image|img|εικον|φωτο/i.test(k)) x.split(/[\s,;|]+/).forEach(function (u) { if (/^https?:\/\/\S+\.(jpe?g|png|webp)(\?\S*)?$/i.test(u) && ph.indexOf(u) < 0) ph.push(u); }); });
      ph.slice(0, 20).forEach(function (u, i) {
        if (opts.photoProxyBase && /^https:\/\/[^/]*(cloudfront\.net|altamiraproperties\.gr)\//i.test(u)) {
          var b = (typeof btoa === 'function' ? btoa(u.slice(8)) : Buffer.from(u.slice(8)).toString('base64')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
          u = opts.photoProxyBase + b + '.jpg'; if (u.length > st.maxUrl) st.maxUrl = u.length;
        }
        v['PhotoUrl' + (i + 1)] = u;
      });
      if (!ph.length && opts.placeholderBase) { var kind = PH_KIND[sb.v[1]] || (sb.v[0] === 3 ? 'land' : 'building'); v.PhotoUrl1 = opts.placeholderBase + 'auction-' + kind + '.jpg'; st.placeholders = (st.placeholders || 0) + 1; }
      var row = COLS.map(function (c) { return v[c] == null || v[c] === '' ? null : v[c]; });
      out.push(row); st.imported++;
      if (notes.length) rev('ΕΙΣΑΧΘΗΚΕ', notes.join('; '));
    });
    return { aoa: out, review: review, stats: st };
  }
  var api = { fnv: fnv, upper: upper, convert: convert, COLS: COLS, norm: norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ImportConvert = api;
})(typeof window !== 'undefined' ? window : this);
