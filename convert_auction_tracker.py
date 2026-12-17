#!/usr/bin/env python3
"""Μετατροπέας Auction Tracker (.xlsx) -> iList import template v1.7.
Χρήση: python3 convert_auction_tracker.py INPUT.xlsx TEMPLATE.xlsx LOOKUPS.xlsx OUTPUT.xlsx
Εξαιρούνται πλειστηριασμοί σε αναστολή/ματαίωση. Περνούν όνομα/ΑΦΜ οφειλέτη (HomeownerDebtor / AuctionNotes)."""
import sys, re, unicodedata, datetime, openpyxl

def norm(s):
    s = unicodedata.normalize('NFD', str(s or '').lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn').replace('ς', 'σ')
    return re.sub(r'[^a-zα-ω0-9 ]', ' ', s).strip()

SUSP = re.compile(r'αναστ|αναβλ|μαται|ακυρ|ολοκληρ|αναλ', re.I)
CATS = {  # SubCategoryGR (norm) -> (CategoryId, SubCategoryId)
 'ξενοδοχειακη μοναδα': (2, 17), 'ξενοδοχειο': (2, 17), 'γραφειο': (2, 12), 'καταστημα': (2, 13),
 'αποθηκη': (2, 14), 'βιομηχανικος χωρος': (2, 15), 'βιοτεχνικος χωρος': (2, 16),
 'διαμερισμα': (1, 1), 'μεζονετα': (1, 3), 'μονοκατοικια': (1, 4), 'βιλα': (1, 5),
 'πολυκατοικια': (1, 8), 'κτιριο': (1, 8), 'οικοπεδο': (3, 21), 'αγροτεμαχιο': (3, 22),
 'εκταση': (3, 31), 'χωραφι': (3, 32), 'πάρκινγκ': (4, 24), 'παρκινγκ': (4, 24)}
FLOORS = {'2ο υπογειο': 1, 'υπογειο': 10, 'ημιυπογειο': 20, 'ισογειο': 30, 'υπερυψωμενο ισογειο': 40,
          'ημιοροφοσ': 45, 'ημιοροφος': 45}
for i, fid in enumerate(range(50, 210, 10), 1): FLOORS[f'{i}οσ'] = fid; FLOORS[f'{i}ος'] = fid
FLOORS['17οσ'] = FLOORS['17ος'] = 210

def main(src, tpl, lk, out):
    lw = openpyxl.load_workbook(lk)
    geo = list(lw['Greece Geographic Hierarchy'].iter_rows(min_row=2, values_only=True))
    by_id = {r[0]: r for r in geo}
    lvl2 = [r for r in geo if r[3] == 2]
    lvl3 = [r for r in geo if r[3] == 3]
    def prefix_ok(r, pref):  # ο νομός του level2 ταιριάζει με Prefecture της πηγής
        p = by_id.get(r[4]); return p and norm(pref) and norm(pref).rstrip('σ ')[:5] in norm(p[1])
    def find_area(muni, area, pref):
        cand = [r for r in lvl2 if prefix_ok(r, pref)]
        for key in (muni, area):
            for w in [norm(key)] + [x for x in norm(key).split() if len(x) > 4]:
                for r in cand:
                    n = norm(r[1])
                    if n == w or (len(w) > 5 and (n[:6] == w[:6])): return r
        return None
    def find_sub(l2, area):
        a = norm(area)
        for r in lvl3:
            if r[4] == l2[0] and norm(r[1]) == a: return r
        return None

    sw = openpyxl.load_workbook(src).active
    rows = list(sw.iter_rows(values_only=True)); H = rows[0]
    tw = openpyxl.load_workbook(tpl); ts = tw['Template']
    cols = [c.value for c in ts[1]]; ci = {h: i for i, h in enumerate(cols)}
    ts.delete_rows(4, ts.max_row)  # αφαίρεση των γραμμών περιγραφής πεδίων
    review = []; n = 0
    for r in rows[1:]:
        if not any(r): continue
        d = dict(zip(H, r)); code = str(d['UniqueCode']); st = str(d.get('AuctionStatusDescr') or '')
        if SUSP.search(norm(st)) and 'αναρτημ' not in norm(st):
            review.append((code, d.get('Area'), st, 'ΕΞΑΙΡΕΘΗΚΕ (αναστολή / όχι ενεργός)')); continue
        notes = []
        cat = CATS.get(norm(d.get('SubCategoryGR')))
        if not cat: notes.append('Άγνωστος τύπος: %s' % d.get('SubCategoryGR'))
        try: lat, lng = [float(x) for x in str(d['GeoCoordinates']).split(',')]
        except Exception: lat = lng = None; notes.append('Χωρίς συντεταγμένες')
        try: sqm = float(d['SurfaceSqM'])
        except Exception: sqm = None; notes.append('Χωρίς εμβαδόν')
        if not d.get('FirstOfferPrice'): notes.append('Χωρίς τιμή')
        fl = FLOORS.get(norm(d.get('FloorRawValue')).replace('ς', 'σ'))
        if d.get('FloorRawValue') and fl is None: notes.append('Όροφος δεν αναγνωρίστηκε: %s' % d['FloorRawValue'])
        l2 = find_area(d.get('Municipality'), d.get('Area'), d.get('Prefecture'))
        l3 = find_sub(l2, d.get('Area')) if l2 else None
        if not l2: notes.append('Περιοχή: θα υπολογιστεί από τις συντεταγμένες')
        ad = d['AuctionDate']; ad = ad.strftime('%Y-%m-%d') if isinstance(ad, datetime.datetime) else ad
        names = [x.strip() for x in str(d.get('DebtorDescr') or '').split('||') if x.strip()]
        vats = [re.sub(r'\D', '', x).zfill(9) for x in str(d.get('DebtorVatNumber') or '').split('||') if re.sub(r'\D', '', x)]
        pairs = ['%s (ΑΦΜ %s)' % (nm, vats[i]) if i < len(vats) else nm for i, nm in enumerate(names)]
        vals = {'RefId': code, 'IsDeleted': 0, 'AimId': 3, 'CategoryId': cat and cat[0], 'SubCategoryId': cat and cat[1],
                'Price': d['FirstOfferPrice'], 'SqrMeters': sqm, 'EnergyClassId': 10,
                'Latitude': lat, 'Longitude': lng, 'Latitude2': lat, 'Longitude2': lng,
                'AreaId': l2 and l2[0], 'SubAreaId': l3 and l3[0], 'FloorId': fl,
                'AuctionSourceId': 1 if 'eauction' in norm(st).replace(' ', '') else None,
                'AuctionCode': code, 'AuctionDate': ad, 'StatusId': 1,
                'ConstructionYear': d.get('ConstructionYear'), 'Address': d.get('Address'),
                'PostalCode': d.get('PostCode'),
                'HomeownerDebtor': '; '.join(names) or None,
                'AuctionNotes': ('Οφειλέτες: ' + ' | '.join(pairs)) if pairs else None,
                'AuctionInfo': ('ΚΑΕΚ: %s' % d['KAEK']) if d.get('KAEK') else None}
        if vals['AuctionSourceId'] is None: notes.append('Πηγή «%s» — AuctionSourceId κενό (δεν είναι eAuction)' % st)
        row = [None] * len(cols)
        for k, v in vals.items():
            if k in ci and v not in (None, ''): row[ci[k]] = v
        ts.append(row); n += 1
        if notes: review.append((code, d.get('Area'), st, '; '.join(notes)))
    rv = tw.create_sheet('Για έλεγχο')
    rv.append(['UniqueCode', 'Περιοχή', 'Κατάσταση πηγής', 'Σημείωση'])
    for x in review: rv.append(list(x))
    for c, w in zip('ABCD', (14, 24, 26, 90)): rv.column_dimensions[c].width = w
    tw.save(out); print('Γραμμές εισαγωγής:', n, '| για έλεγχο:', len(review))

main(*sys.argv[1:5])
