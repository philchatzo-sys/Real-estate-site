/* Ακίνητα με ίδιες συντεταγμένες απλώνονται ελαφρά, ώστε να φαίνεται το καθένα χωριστά */
function spreadSame(list){
  const seen = {};
  return list.map(p => {
    const k = (+p.lat).toFixed(5) + ',' + (+p.lng).toFixed(5), n = seen[k] = (seen[k] || 0) + 1;
    if (n === 1) return p;
    const ang = n * 2.4, r = 0.00018 * Math.ceil(n / 6);
    return Object.assign({}, p, {lat: p.lat + r * Math.sin(ang), lng: p.lng + r * Math.cos(ang) * 1.25});
  });
}
/* =====================================================
   ΧΑΡΤΗΣ: ενιαίο API για Google Maps (όταν υπάρχει κλειδί στο CONFIG.googleMapsKey)
   και Leaflet (εφεδρικά, χωρίς κλειδί). Οι σελίδες καλούν μόνο το createMap().
   ===================================================== */
const loadScript = src => new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = src; s.async = true;
  s.onload = res; s.onerror = () => rej(new Error('Δεν φορτώθηκε: ' + src));
  document.head.appendChild(s);
});
const loadCss = href => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); };

/* ---------- Google Maps ---------- */
async function loadGoogle(){
  if (!(window.google && google.maps && google.maps.importLibrary)){
    await new Promise((res, rej) => {
      window.__gmReady = res;
      loadScript('https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(CONFIG.googleMapsKey) + '&v=weekly&language=el&region=GR&loading=async&callback=__gmReady').catch(rej);
    });
  }
  await google.maps.importLibrary('maps');
  await google.maps.importLibrary('marker');
  if (false){
    /* χωρίς ομαδοποίηση: κάθε ακίνητο μένει αυτόνομο στον χάρτη */
  }
}
function googleAdapter(el, o){
  const G = google.maps;
  const map = new G.Map(el, {
    center:{lat:o.center[0], lng:o.center[1]}, zoom:o.zoom, mapId:CONFIG.googleMapId || 'DEMO_MAP_ID',
    mapTypeControl:false, streetViewControl:false, fullscreenControl:false, clickableIcons:false,
    zoomControlOptions:{position:G.ControlPosition.RIGHT_BOTTOM}, gestureHandling:o.scroll === false ? 'cooperative' : 'greedy'
  });
  const info = new G.InfoWindow({maxWidth:260});
  let markers = {}, all = [], moveCb = null, shape = null;
  const mk = p => {
    if (markers[p.id]) return markers[p.id];
    const box = document.createElement('div'); box.className = 'gm-pinbox'; box.innerHTML = p.pinHTML;
    const m = new G.marker.AdvancedMarkerElement({position:{lat:p.lat, lng:p.lng}, content:box, title:p.title});
    m.addListener('click', () => {
      info.setContent('<div class="gm-popup">' + p.popupHTML + '</div>');
      info.open({map, anchor:m});
      p.onClick && p.onClick();
    });
    return markers[p.id] = m;
  };
  const DOT = {sale:'#0077c8', rent:'#f08a00', auction:'#f2b01e'};
  const dealOf = p => { const m = /pin\s+(sale|rent|auction)/.exec(p.pinHTML || ''); return m ? m[1] : 'sale'; };
  const PINMAX = window.innerWidth < 800 ? 25 : 60;
  map.data.setStyle(f => ({icon:{path:G.SymbolPath.CIRCLE, scale:6, fillColor:DOT[f.getProperty('deal')] || DOT.sale, fillOpacity:.95, strokeColor:'#fff', strokeWeight:1.5}, clickable:true, zIndex:1}));
  map.data.addListener('click', ev => {
    const p = byId[ev.feature.getId()]; if (!p) return;
    info.setContent('<div class="gm-popup">' + p.popupHTML + '</div>');
    info.setPosition(ev.latLng); info.open({map});
    p.onClick && p.onClick();
  });
  let byId = {};
  /* Όλα τα ακίνητα φαίνονται ως ελαφριές κουκκίδες (σχεδιάζονται από τον χάρτη, όχι ως HTML). Όσο κάνεις ζουμ και μένουν λίγα στην οθόνη, γίνονται δείκτες με τιμή. */
  function render(){
    const b = map.getBounds(); if (!b) return;
    const ne = b.getNorthEast(), sw = b.getSouthWest();
    const inView = all.filter(p => b.contains({lat:p.lat, lng:p.lng}));
    const usePins = inView.length <= PINMAX;
    map.data.setMap(usePins ? null : map);
    const want = {};
    if (usePins) inView.forEach(p => { want[p.id] = 1; const m = mk(p); if (!m.map) m.map = map; });
    Object.keys(markers).forEach(id => { if (!want[id] && markers[id].map) markers[id].map = null; });
  }
  map.addListener('idle', () => { render(); moveCb && moveCb(); });
  return {
    provider:'google',
    onMove(cb){ moveCb = cb; },
    setPins(list){
      all = spreadSame(list);
      Object.values(markers).forEach(m => { m.map = null; });
      markers = {}; byId = {};
      map.data.forEach(f => map.data.remove(f));
      all.forEach(p => { byId[p.id] = p; map.data.add({id:String(p.id), geometry:new G.Data.Point({lat:p.lat, lng:p.lng}), properties:{deal:dealOf(p)}}); });
      info.close();
      render();
    },
    fit(points, opt = {}){
      const maxZoom = opt.maxZoom || 14;
      if (!points.length){ map.setCenter({lat:o.center[0], lng:o.center[1]}); map.setZoom(o.zoom); return; }
      if (points.length === 1){ map.setCenter({lat:points[0][0], lng:points[0][1]}); map.setZoom(maxZoom); return; }
      const b = new G.LatLngBounds(); points.forEach(([la, ln]) => b.extend({lat:la, lng:ln}));
      map.fitBounds(b, opt.padding || 50);
      G.event.addListenerOnce(map, 'idle', () => { if (map.getZoom() > maxZoom) map.setZoom(maxZoom); });
    },
    setView(c, z){ map.setCenter({lat:c[0], lng:c[1]}); map.setZoom(z); },
    contains(la, ln){ const b = map.getBounds(); return !b || b.contains({lat:la, lng:ln}); },
    resize(){ G.event.trigger(map, 'resize'); },
    highlight(id, on){ const m = markers[id], pin = m && m.content && m.content.querySelector('.pin'); if (pin) pin.classList.toggle('hl', on); },
    toLatLng(x, y){            /* εικονοστοιχείο του χάρτη -> [lat,lng] (Mercator) */
      const z = map.getZoom(), s = 256 * Math.pow(2, z), c = map.getCenter(), W = el.clientWidth, H = el.clientHeight;
      const px = (c.lng() + 180) / 360 * s, sn = Math.sin(c.lat() * Math.PI / 180), py = (0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI)) * s;
      const wx = px + x - W / 2, wy = py + y - H / 2;
      const lng = wx / s * 360 - 180, n = Math.PI - 2 * Math.PI * wy / s;
      return [180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lng];
    },
    toPixel(la, ln){
      const s = 256 * Math.pow(2, map.getZoom()), c = map.getCenter(), W = el.clientWidth, H = el.clientHeight;
      const pr = (lat, lng) => { const sn = Math.sin(lat * Math.PI / 180); return [(lng + 180) / 360 * s, (0.5 - Math.log((1 + sn) / (1 - sn)) / (4 * Math.PI)) * s]; };
      const a = pr(la, ln), b = pr(c.lat(), c.lng());
      return [a[0] - b[0] + W / 2, a[1] - b[1] + H / 2];
    },
    onMoving(cb){ map.addListener('bounds_changed', cb); map.addListener('zoom_changed', cb); },
    setShape(pts){ if (shape){ shape.setMap(null); shape = null; } if (pts && pts.length) shape = new G.Polygon({map, paths:pts.map(p => ({lat:p[0], lng:p[1]})), strokeColor:'#0077c8', strokeWeight:3, fillColor:'#00a8f0', fillOpacity:.14, clickable:false}); },
    lock(on){ map.setOptions({gestureHandling: on ? 'none' : (o.scroll === false ? 'cooperative' : 'greedy'), draggable: !on, keyboardShortcuts: !on}); },
    circle(la, ln, r, color){ new G.Circle({map, center:{lat:la, lng:ln}, radius:r, strokeColor:color, strokeWeight:2, fillColor:color, fillOpacity:.25}); },
    marker(la, ln){ new G.marker.AdvancedMarkerElement({map, position:{lat:la, lng:ln}}); }
  };
}

/* ---------- Leaflet (εφεδρικό) ---------- */
async function loadLeaflet(){
  if (typeof L === 'undefined'){
    loadCss('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css');
    await loadScript('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js');
  }
  if (false){
    loadCss('https://cdnjs.cloudflare.com/ajax/libs/leaflet.markercluster/1.5.3/MarkerCluster.css');
    loadCss('https://cdnjs.cloudflare.com/ajax/libs/leaflet.markercluster/1.5.3/MarkerCluster.Default.css');
    try { await loadScript('https://cdnjs.cloudflare.com/ajax/libs/leaflet.markercluster/1.5.3/leaflet.markercluster.js'); } catch (e) { /* χωρίς ομαδοποίηση */ }
  }
}
function leafletAdapter(el, o){
  const map = L.map(el, {preferCanvas:true, scrollWheelZoom:o.scroll !== false, zoomControl:false}).setView(o.center, o.zoom);
  L.control.zoom({position:'bottomright'}).addTo(map);
  addBaseLayer(map);
  const layer = L.layerGroup();
  map.addLayer(layer);
  if (o.scroll === false){ map.on('focus', () => map.scrollWheelZoom.enable()); map.on('blur', () => map.scrollWheelZoom.disable()); }
  let pins = {}, shape = null, all = [], cache = {}, info = null;
  const mk = p => {
    if (cache[p.id]) return cache[p.id];
    const icon = L.divIcon({className:'pin-wrap', html:p.pinHTML, iconSize:[0, 0]});
    const m = L.marker([p.lat, p.lng], {icon, title:p.title, riseOnHover:true});
    m.bindPopup(p.popupHTML, {maxWidth:260, autoPanPadding:[30, 30]});
    m.on('click', () => p.onClick && p.onClick());
    return cache[p.id] = m;
  };
  const DOT = {sale:'#0077c8', rent:'#f08a00', auction:'#f2b01e'};
  const dots = L.layerGroup(), PINMAX = window.innerWidth < 800 ? 25 : 60;
  let dotsOn = false;
  function render(){
    const b = map.getBounds(), inView = all.filter(p => b.contains([p.lat, p.lng])), usePins = inView.length <= PINMAX;
    if (usePins && dotsOn){ map.removeLayer(dots); dotsOn = false; }
    if (!usePins && !dotsOn){ map.addLayer(dots); dotsOn = true; }
    const want = {};
    if (usePins) inView.forEach(p => { want[p.id] = 1; if (!pins[p.id]){ const m = mk(p); layer.addLayer(m); pins[p.id] = m; } });
    Object.keys(pins).forEach(id => { if (!want[id]){ layer.removeLayer(pins[id]); delete pins[id]; } });
  }
  function buildDots(){
    dots.clearLayers();
    all.forEach(p => {
      const m = /pin\s+(sale|rent|auction)/.exec(p.pinHTML || '');
      const c = L.circleMarker([p.lat, p.lng], {radius:6, color:'#fff', weight:1.5, fillColor:DOT[m ? m[1] : 'sale'], fillOpacity:.95});
      c.bindPopup(p.popupHTML, {maxWidth:260, autoPanPadding:[30, 30]});
      c.on('click', () => p.onClick && p.onClick());
      dots.addLayer(c);
    });
  }
  map.on('moveend zoomend', render);
  return {
    provider:'leaflet',
    onMove(cb){ map.on('moveend', cb); },
    setPins(list){
      all = spreadSame(list); cache = {};
      layer.clearLayers(); pins = {}; buildDots();
      render();
    },
    fit(points, opt = {}){
      map.invalidateSize();
      if (points.length) map.fitBounds(points, {padding:[opt.padding || 50, opt.padding || 50], maxZoom:opt.maxZoom || 14, animate:false});
      else map.setView(o.center, o.zoom, {animate:false});
    },
    setView(c, z){ map.setView(c, z); },
    contains(la, ln){ return map.getBounds().contains([la, ln]); },
    resize(){ map.invalidateSize(); },
    highlight(id, on){ const m = pins[id], el2 = m && m.getElement && m.getElement(), pin = el2 && el2.querySelector('.pin'); if (pin) pin.classList.toggle('hl', on); },
    toLatLng(x, y){ const p = map.containerPointToLatLng([x, y]); return [p.lat, p.lng]; },
    toPixel(la, ln){ const p = map.latLngToContainerPoint([la, ln]); return [p.x, p.y]; },
    onMoving(cb){ map.on('move zoom zoomend viewreset resize', cb); },
    setShape(pts){ if (shape){ map.removeLayer(shape); shape = null; } if (pts && pts.length) shape = L.polygon(pts, {color:'#0077c8', weight:3, fillColor:'#00a8f0', fillOpacity:.14, interactive:false}).addTo(map); },
    lock(on){ ['dragging','scrollWheelZoom','doubleClickZoom','touchZoom','boxZoom','keyboard'].forEach(h => map[h] && (on ? map[h].disable() : map[h].enable())); if (!on && o.scroll === false) map.scrollWheelZoom.disable(); },
    circle(la, ln, r, color){ L.circle([la, ln], {radius:r, color, fillColor:color, fillOpacity:.25, weight:2}).addTo(map); },
    marker(la, ln){ L.marker([la, ln]).addTo(map); }
  };
}

/* createMap(στοιχείο, {center:[lat,lng], zoom, scroll:false}) -> Promise<χάρτης | null> */
async function createMap(el, o){
  if (CONFIG.googleMapsKey){
    try { await loadGoogle(); return googleAdapter(el, o); } catch (e) { console.warn('Google Maps: εφεδρικός χάρτης', e); }
  }
  try { await loadLeaflet(); return leafletAdapter(el, o); } catch (e) { console.warn(e); return null; }
}
