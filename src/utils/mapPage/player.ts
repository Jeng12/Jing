// Part of the map page script (see mapHtml.ts): The interactive map: route layers, replay with the follow camera, photo pop-ups, controls.
// ES2017, no template literals or backslashes: it is embedded in a template string.

export const PLAYER_JS = `
var map = null, runner = null, mapReady = false;
var progress = 0, playing = false, speedIdx = 0, camera = C.camera, heading = null, lastFrame = 0;
var hold = 0, nextPhoto = 0, revealAll = !C.autoplay, openPh = null;

function openPhoto(ph){ openPh = ph; $('photoImg').src = ph.src; $('photoPop').className = 'show'; }
function closePhoto(){ openPh = null; $('photoPop').className = ''; }
$('photoPop').onclick = function(){ closePhoto(); };

function el(cls, color){ var d = document.createElement('div'); d.className = cls; d.style.background = color; return d; }

function render(){
  if (!map) return;
  var t = progress * duration, p = posAt(t);
  runner.setLngLat([p.lng, p.lat]);
  runner.getElement().style.background = colorAt(p.i);
  if (map.getLayer('route-line')) map.setPaintProperty('route-line', 'line-gradient', gradientUpTo(total > 0 ? p.dist/total : progress));
  $('dist').textContent = (p.dist/1000).toFixed(2);
  $('time').textContent = timed ? fmtTime(t) : '--';
  $('pace').textContent = paceText(S[p.i]);
  if (C.showSpeed) $('paceUnit').textContent = 'km/h';
  $('hr').textContent = P[p.i][3] ? P[p.i][3] : '--';
  $('scrub').value = String(Math.round(progress * 1000));
  PH.forEach(function(ph){ if (ph.marker) ph.marker.getElement().style.display = revealAll || ph.t <= t + 1e-6 ? '' : 'none'; });
  if (camera === 'follow' && playing) {
    var target = aheadBearing(p.i, heading || 0);
    if (heading === null) heading = target;
    var diff = ((target - heading + 540) % 360) - 180; heading = (heading + diff * 0.06 + 360) % 360;
    map.jumpTo({ center: [p.lng, p.lat], bearing: heading, pitch: FOLLOW_PITCH, zoom: FOLLOW_ZOOM });
  }
}

function photoCursor(){ nextPhoto = 0; while (nextPhoto < PH.length && PH[nextPhoto].prog < progress - 1e-9) nextPhoto++; }
function frame(now){
  if (!playing) return;
  var dt = lastFrame ? Math.min((now - lastFrame)/1000, 0.1) : 0; lastFrame = now;
  if (hold > 0) {
    hold -= dt;
    if (hold <= 0) closePhoto();
    requestAnimationFrame(frame); return;
  }
  var next = progress + dt * SPEEDS[speedIdx] / BASE_SECONDS;
  if (nextPhoto < PH.length && next >= PH[nextPhoto].prog) {
    progress = PH[nextPhoto].prog; render();
    openPhoto(PH[nextPhoto]); hold = HOLDS[speedIdx]; nextPhoto++;
    requestAnimationFrame(frame); return;
  }
  progress = Math.min(1, next);
  render();
  if (progress >= 1) { stop(true); return; }
  requestAnimationFrame(frame);
}
function overview(animate){ if (map) map.fitBounds(bounds, { padding: PAD, pitch: 0, bearing: 0, duration: animate ? 1200 : 0 }); }
function play(){
  if (!map || job) return;
  if (progress >= 1) progress = 0;
  closePhoto(); photoCursor(); hold = 0; revealAll = false;
  playing = true; lastFrame = 0; heading = null; $('play').innerHTML = '&#10074;&#10074;';
  if (camera === 'follow') {
    var i0 = indexAt(progress * duration);
    map.flyTo({ center: coords[i0], zoom: FOLLOW_ZOOM, pitch: FOLLOW_PITCH, duration: 900 });
    setTimeout(function(){ if (playing) requestAnimationFrame(frame); }, 900);
  } else requestAnimationFrame(frame);
}
function stop(finished){
  playing = false; hold = 0; $('play').innerHTML = '&#9654;';
  if (finished) { revealAll = true; render(); if (camera === 'follow') overview(true); }
}

function setupMap(style){
  map = new maplibregl.Map({
    container: 'map', style: style, bounds: bounds, fitBoundsOptions: { padding: PAD },
    attributionControl: { compact: true }, cooperativeGestures: !C.fullScreen, pitchWithRotate: true,
    // Full screen can be filmed: keep the last frame readable, and show labels without fading.
    fadeDuration: C.fullScreen ? 0 : 300,
    canvasContextAttributes: { preserveDrawingBuffer: !!C.fullScreen }
  });
  map.on('error', function(e){ if (e && e.error && /style|source|fetch|network/i.test(String(e.error.message||''))) showMsg('Map tiles could not load. Check your internet connection.'); });
  runner = new maplibregl.Marker({ element: el('dot', C.routeColor) }).setLngLat(coords[0]);
  map.on('load', function(){
    map.addSource('route', { type: 'geojson', lineMetrics: true, data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } } });
    map.addLayer({ id: 'route-shadow', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-opacity': C.styleKey === 'satellite' ? 0.45 : 0.28, 'line-width': 4 } });
    map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-width': 5, 'line-gradient': gradientUpTo(C.autoplay ? 0 : 1) } });
    new maplibregl.Marker({ element: el('pin', C.startColor) }).setLngLat(coords[0]).addTo(map);
    new maplibregl.Marker({ element: el('pin', C.endColor) }).setLngLat(coords[N-1]).addTo(map);
    PH.forEach(function(ph){
      var e = document.createElement('div'); e.className = 'photo-pin'; e.style.backgroundImage = 'url("' + ph.src + '")';
      e.setAttribute('data-photo', ph.id);
      e.onclick = function(ev){ ev.stopPropagation(); if (!playing) openPhoto(ph); };
      ph.marker = new maplibregl.Marker({ element: e }).setLngLat([ph.lng, ph.lat]).addTo(map);
    });
    runner.addTo(map);
    mapReady = true;
    if (C.autoplay) { progress = 0; render(); setTimeout(play, 600); } else { progress = 1; render(); }
    document.body.setAttribute('data-ready', '1');
  });
}
resolveStyle().then(setupMap);

$('play').onclick = function(){ if (!map) return; playing ? stop(false) : play(); };
$('speed').onclick = function(){ speedIdx = (speedIdx + 1) % SPEEDS.length; this.innerHTML = SPEEDS[speedIdx] + '&times;'; };
$('cam').textContent = camera === 'follow' ? '3D' : '2D';
$('cam').onclick = function(){
  if (!map) return;
  camera = camera === 'follow' ? 'overview' : 'follow'; this.textContent = camera === 'follow' ? '3D' : '2D'; heading = null;
  if (camera === 'overview') overview(true); else if (playing) { var i1 = indexAt(progress*duration); map.flyTo({ center: coords[i1], zoom: FOLLOW_ZOOM, pitch: FOLLOW_PITCH, duration: 700 }); }
};
$('scrub').oninput = function(){
  if (!map) return;
  if (playing) stop(false);
  closePhoto(); progress = Number(this.value)/1000; render();
  if (camera === 'follow') { var i2 = indexAt(progress*duration); map.jumpTo({ center: coords[i2] }); }
};

`;
