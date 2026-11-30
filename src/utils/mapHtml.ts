import { TrackPoint } from '../types/tracker';
import colors from '../theme/colors';

// A self-contained page that draws and animates a route with MapLibre GL JS and OpenFreeMap tiles
// (free, no API key). It runs inside a WebView on Android and an iframe on web.

export const MAPLIBRE_VERSION = '5.24.1';
export const MAPLIBRE_JS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js`;
export const MAPLIBRE_CSS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css`;

export type MapStyleKey = 'dark' | 'light' | 'streets';
export type RouteColorMode = 'solid' | 'heart' | 'pace' | 'elevation';
export type CameraMode = 'follow' | 'overview';

export const MAP_STYLES: Record<MapStyleKey, { label: string; url: string }> = {
  dark: { label: 'Dark', url: 'https://tiles.openfreemap.org/styles/dark' },
  light: { label: 'Light', url: 'https://tiles.openfreemap.org/styles/positron' },
  streets: { label: 'Streets', url: 'https://tiles.openfreemap.org/styles/liberty' },
};

export const COLOR_MODES: Record<RouteColorMode, string> = {
  solid: 'Plain',
  heart: 'Heart rate',
  pace: 'Pace',
  elevation: 'Elevation',
};

export interface RouteMapOptions {
  points: TrackPoint[];
  routeColor: string;
  style: MapStyleKey;
  colorMode: RouteColorMode;
  camera: CameraMode;
  maxHeartRate: number;
  /** Show speed (km/h) instead of pace (min/km). */
  showSpeed: boolean;
  autoplay: boolean;
  /** Full screen: one-finger panning. Embedded card: two-finger panning so the page can scroll. */
  fullScreen: boolean;
}

/** Old workouts only have [lat, lon] pairs; give them evenly spaced times so they can still animate. */
export function pointsFromRoute(route: [number, number][]): TrackPoint[] {
  return route.map(([lat, lon], i) => [i * 5, lat, lon, null, null]);
}

export function buildRouteMapHtml(o: RouteMapOptions): string {
  const config = {
    points: o.points,
    routeColor: o.routeColor,
    style: MAP_STYLES[o.style].url,
    colorMode: o.colorMode,
    camera: o.camera,
    maxHeartRate: o.maxHeartRate,
    showSpeed: o.showSpeed,
    autoplay: o.autoplay,
    fullScreen: o.fullScreen,
    zoneColors: [colors.zone1, colors.zone2, colors.zone3, colors.zone4, colors.zone5],
    ramp: [colors.water, colors.steps, colors.learning, colors.exercise, colors.heart],
    startColor: colors.success,
    endColor: colors.danger,
    background: colors.background,
  };
  // JSON in a <script> block: escape "<" so no value can close the tag.
  const json = JSON.stringify(config).replace(/</g, '\\u003c');
  return `<!doctype html>
<html><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<script>${STORAGE_SHIM}</script>
<link rel="stylesheet" href="${MAPLIBRE_CSS}">
<script src="${MAPLIBRE_JS}"></script>
<style>${MAP_CSS}</style>
</head><body>
<div id="map"></div>
<div id="hud" class="panel">
  <div class="stat"><span id="dist">0.00</span><small>km</small></div>
  <div class="stat"><span id="time">0:00</span><small>time</small></div>
  <div class="stat"><span id="pace">--</span><small id="paceUnit">/km</small></div>
  <div class="stat"><span id="hr">--</span><small>bpm</small></div>
</div>
<div id="legend" class="panel"></div>
<div id="controls" class="panel">
  <button id="play" aria-label="Play">&#9654;</button>
  <input id="scrub" type="range" min="0" max="1000" value="0" aria-label="Position">
  <button id="speed" aria-label="Speed">1&times;</button>
  <button id="cam" aria-label="Camera">3D</button>
</div>
<div id="msg" class="panel" hidden></div>
<script>window.ROUTE_CONFIG = ${json};</script>
<script>${MAP_JS}</script>
</body></html>`;
}

// On web the map runs in a sandboxed iframe with no access to the app's storage (where the web build keeps the
// API key). MapLibre reads localStorage, so give it a throwaway in-memory one instead.
const STORAGE_SHIM = `
try { window.localStorage.getItem('probe'); } catch (e) {
  try {
    var mem = {};
    Object.defineProperty(window, 'localStorage', { configurable: true, value: {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; },
      setItem: function (k, v) { mem[k] = String(v); },
      removeItem: function (k) { delete mem[k]; },
      clear: function () { mem = {}; },
      key: function (i) { return Object.keys(mem)[i] || null; },
      get length() { return Object.keys(mem).length; }
    } });
  } catch (e2) {}
}
`;

const MAP_CSS = `
html,body,#map{margin:0;padding:0;height:100%;width:100%;overflow:hidden;font-family:-apple-system,Roboto,"Segoe UI",sans-serif}
body{background:#14142A}
.panel{position:absolute;left:10px;right:10px;background:rgba(20,20,42,.82);color:#fff;border-radius:14px;z-index:2;backdrop-filter:blur(4px)}
#hud{top:10px;display:flex;justify-content:space-around;padding:8px 6px}
.stat{display:flex;flex-direction:column;align-items:center;min-width:56px}
.stat span{font-size:18px;font-weight:800;font-variant-numeric:tabular-nums}
.stat small{font-size:10px;color:#9E9EB8;margin-top:1px}
#legend{bottom:66px;left:10px;right:auto;padding:6px 10px;font-size:11px;display:flex;align-items:center;gap:6px}
#legend:empty{display:none}
#legend i{display:inline-block;width:14px;height:6px;border-radius:3px}
#controls{bottom:10px;display:flex;align-items:center;gap:8px;padding:6px 8px}
#controls button{background:#00D4D4;color:#14142A;border:0;border-radius:18px;min-width:38px;height:36px;font-weight:800;font-size:14px}
#controls button#play{font-size:16px}
#controls button#cam,#controls button#speed{background:#2B2B4D;color:#fff}
#scrub{flex:1;accent-color:#00D4D4}
#msg{top:40%;left:20px;right:20px;padding:14px;text-align:center;font-size:14px;line-height:1.4}
.dot{width:16px;height:16px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 0 6px rgba(255,255,255,.25)}
.pin{width:12px;height:12px;border-radius:50%;border:2px solid #fff}
.maplibregl-ctrl-attrib{font-size:9px}
`;

// Plain ES5-style script (no template literals) so it can live inside the template above.
const MAP_JS = `
(function(){
var C = window.ROUTE_CONFIG, P = C.points, N = P.length;
var BASE_SECONDS = 24, SPEEDS = [1, 2, 4];
function $(id){ return document.getElementById(id); }
function showMsg(text){ var m = $('msg'); m.textContent = text; m.hidden = false; }
if (N < 2) { showMsg('This workout has no GPS route.'); return; }
if (typeof maplibregl === 'undefined') { showMsg('The map needs an internet connection.'); return; }

function rad(d){ return d * Math.PI / 180; }
function haversine(a, b){
  var dLat = rad(b[1]-a[1]), dLon = rad(b[2]-a[2]);
  var h = Math.pow(Math.sin(dLat/2),2) + Math.cos(rad(a[1]))*Math.cos(rad(b[1]))*Math.pow(Math.sin(dLon/2),2);
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}
function bearing(a, b){
  var y = Math.sin(rad(b[2]-a[2])) * Math.cos(rad(b[1]));
  var x = Math.cos(rad(a[1]))*Math.sin(rad(b[1])) - Math.sin(rad(a[1]))*Math.cos(rad(b[1]))*Math.cos(rad(b[2]-a[2]));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

// Distance and time along the route.
var D = [0], T = [], total = 0;
for (var i = 0; i < N; i++) {
  if (i > 0) { var seg = haversine(P[i-1], P[i]); var dt = Math.max(P[i][0]-P[i-1][0], 0.5); if (seg/dt <= 40) total += seg; D.push(total); }
  T.push(P[i][0] - P[0][0]);
}
var duration = Math.max(T[N-1], 1);
var timed = T[N-1] > 0;

// Speed (m/s) around each point, over about 30 s, for pace and the pace colours.
var S = [];
for (var k = 0, a = 0, b = 0; k < N; k++) {
  while (a < k && T[k]-T[a] > 15) a++;
  while (b < N-1 && T[b]-T[k] < 15) b++;
  var span = T[b]-T[a];
  S.push(span > 0 ? (D[b]-D[a]) / span : 0);
}

function lerpColor(c1, c2, f){
  function p(c){ return [parseInt(c.substr(1,2),16), parseInt(c.substr(3,2),16), parseInt(c.substr(5,2),16)]; }
  var x = p(c1), y = p(c2);
  return 'rgb(' + [0,1,2].map(function(j){ return Math.round(x[j] + (y[j]-x[j]) * f); }).join(',') + ')';
}
function ramp(f){
  f = Math.max(0, Math.min(1, f)); var r = C.ramp, s = f * (r.length-1), j = Math.min(Math.floor(s), r.length-2);
  return lerpColor(r[j], r[j+1], s - j);
}
function percentile(arr, q){ var s = arr.slice().sort(function(x,y){return x-y;}); return s[Math.floor((s.length-1)*q)]; }

// Colour of the route at each point, by the chosen mode.
var colorAt;
var legend = $('legend');
if (C.colorMode === 'heart' && P.some(function(p){ return p[3]; })) {
  colorAt = function(i){
    var hr = P[i][3]; if (!hr) return C.routeColor;
    var f = hr / C.maxHeartRate; var z = f >= .9 ? 4 : f >= .8 ? 3 : f >= .7 ? 2 : f >= .6 ? 1 : 0;
    return C.zoneColors[z];
  };
  legend.innerHTML = 'Zones ' + C.zoneColors.map(function(c,i){ return '<i style="background:'+c+'"></i>'+(i+1); }).join(' ');
} else if (C.colorMode === 'pace') {
  var lo = percentile(S, .1), hi = percentile(S, .9);
  colorAt = function(i){ return ramp(hi > lo ? (S[i]-lo)/(hi-lo) : .5); };
  legend.innerHTML = 'Slower <i style="background:linear-gradient(90deg,'+C.ramp.join(',')+');width:60px"></i> Faster';
} else if (C.colorMode === 'elevation' && P.some(function(p){ return p[4] !== null; })) {
  var eles = P.map(function(p){ return p[4] === null ? 0 : p[4]; });
  var eMin = Math.min.apply(null, eles), eMax = Math.max.apply(null, eles);
  colorAt = function(i){ return ramp(eMax > eMin ? (eles[i]-eMin)/(eMax-eMin) : .5); };
  legend.innerHTML = Math.round(eMin)+' m <i style="background:linear-gradient(90deg,'+C.ramp.join(',')+');width:60px"></i> '+Math.round(eMax)+' m';
} else {
  colorAt = function(){ return C.routeColor; };
}

// Colour stops along the line (line-progress ~ share of distance), about 150 of them.
var STOPS = [];
var step = Math.max(1, Math.floor(N / 150));
for (var s2 = 0; s2 < N; s2 += step) STOPS.push([total > 0 ? D[s2]/total : s2/(N-1), colorAt(s2)]);

function gradientUpTo(frac){
  var expr = ['step', ['line-progress'], STOPS[0][1]];
  var last = 0;
  for (var g = 1; g < STOPS.length; g++) {
    var f = STOPS[g][0];
    if (f <= last + 1e-6 || f >= frac) continue;
    expr.push(f, STOPS[g][1]); last = f;
  }
  if (frac < 1) expr.push(Math.max(frac, last + 1e-6), 'rgba(0,0,0,0)');
  return expr;
}

var coords = P.map(function(p){ return [p[2], p[1]]; });
var bounds = coords.reduce(function(bb, c){ return bb.extend(c); }, new maplibregl.LngLatBounds(coords[0], coords[0]));

var map = new maplibregl.Map({
  container: 'map', style: C.style, bounds: bounds,
  fitBoundsOptions: { padding: { top: 80, bottom: 90, left: 30, right: 30 } },
  attributionControl: { compact: true }, cooperativeGestures: !C.fullScreen, pitchWithRotate: true
});
map.on('error', function(e){ if (e && e.error && /style|source|fetch|network/i.test(String(e.error.message||''))) showMsg('Map tiles could not load. Check your internet connection.'); });

function el(cls, color){ var d = document.createElement('div'); d.className = cls; d.style.background = color; return d; }
var runner = new maplibregl.Marker({ element: el('dot', C.routeColor) }).setLngLat(coords[0]);

var progress = 0, playing = false, speedIdx = 0, camera = C.camera, heading = null, lastFrame = 0;

function indexAt(t){ var lo2 = 0, hi2 = N-1; while (lo2 < hi2) { var mid = (lo2+hi2+1) >> 1; if (T[mid] <= t) lo2 = mid; else hi2 = mid-1; } return lo2; }
function fmtTime(sec){ sec = Math.round(sec); var h = Math.floor(sec/3600), m = Math.floor(sec%3600/60), s = sec%60; return (h ? h+':'+(m<10?'0':'') : '') + m + ':' + (s<10?'0':'') + s; }

function render(){
  var t = progress * duration, i = indexAt(t), j = Math.min(i+1, N-1);
  var f = T[j] > T[i] ? (t - T[i]) / (T[j]-T[i]) : 0;
  var lng = coords[i][0] + (coords[j][0]-coords[i][0]) * f, lat = coords[i][1] + (coords[j][1]-coords[i][1]) * f;
  var dist = D[i] + (D[j]-D[i]) * f;
  runner.setLngLat([lng, lat]);
  runner.getElement().style.background = colorAt(i);
  if (map.getLayer('route-line')) map.setPaintProperty('route-line', 'line-gradient', gradientUpTo(total > 0 ? dist/total : progress));
  $('dist').textContent = (dist/1000).toFixed(2);
  $('time').textContent = timed ? fmtTime(t) : '--';
  var v = S[i];
  if (C.showSpeed) { $('pace').textContent = v > 0.5 ? (v*3.6).toFixed(1) : '--'; $('paceUnit').textContent = 'km/h'; }
  else { var pk = v > 0.5 ? 1000/v : 0; $('pace').textContent = pk && pk < 3600 ? Math.floor(pk/60)+':'+('0'+Math.round(pk%60)).slice(-2) : '--'; }
  $('hr').textContent = P[i][3] ? P[i][3] : '--';
  $('scrub').value = String(Math.round(progress * 1000));
  if (camera === 'follow' && playing) {
    var ahead = i; while (ahead < N-1 && D[ahead]-D[i] < 60) ahead++;
    var target = ahead > i ? bearing(P[i], P[ahead]) : (heading || 0);
    if (heading === null) heading = target;
    var diff = ((target - heading + 540) % 360) - 180; heading = (heading + diff * 0.06 + 360) % 360;
    map.jumpTo({ center: [lng, lat], bearing: heading, pitch: 60, zoom: 15.6 });
  }
}

function frame(now){
  if (!playing) return;
  var dt = lastFrame ? Math.min((now - lastFrame)/1000, 0.1) : 0; lastFrame = now;
  progress = Math.min(1, progress + dt * SPEEDS[speedIdx] / BASE_SECONDS);
  render();
  if (progress >= 1) { stop(true); return; }
  requestAnimationFrame(frame);
}
function overview(animate){ map.fitBounds(bounds, { padding: { top: 80, bottom: 90, left: 30, right: 30 }, pitch: 0, bearing: 0, duration: animate ? 1200 : 0 }); }
function play(){
  if (progress >= 1) progress = 0;
  playing = true; lastFrame = 0; heading = null; $('play').innerHTML = '&#10074;&#10074;';
  if (camera === 'follow') {
    var t0 = progress * duration, i0 = indexAt(t0);
    map.flyTo({ center: coords[i0], zoom: 15.6, pitch: 60, duration: 900 });
    setTimeout(function(){ if (playing) requestAnimationFrame(frame); }, 900);
  } else requestAnimationFrame(frame);
}
function stop(finished){
  playing = false; $('play').innerHTML = '&#9654;';
  if (finished && camera === 'follow') overview(true);
}

map.on('load', function(){
  map.addSource('route', { type: 'geojson', lineMetrics: true, data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } } });
  map.addLayer({ id: 'route-shadow', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-opacity': 0.28, 'line-width': 4 } });
  map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-width': 5, 'line-gradient': gradientUpTo(C.autoplay ? 0 : 1) } });
  new maplibregl.Marker({ element: el('pin', C.startColor) }).setLngLat(coords[0]).addTo(map);
  new maplibregl.Marker({ element: el('pin', C.endColor) }).setLngLat(coords[N-1]).addTo(map);
  runner.addTo(map);
  if (C.autoplay) { progress = 0; render(); setTimeout(play, 600); } else { progress = 1; render(); }
  document.body.setAttribute('data-ready', '1');
});

$('play').onclick = function(){ playing ? stop(false) : play(); };
$('speed').onclick = function(){ speedIdx = (speedIdx + 1) % SPEEDS.length; this.innerHTML = SPEEDS[speedIdx] + '&times;'; };
$('cam').textContent = camera === 'follow' ? '3D' : '2D';
$('cam').onclick = function(){
  camera = camera === 'follow' ? 'overview' : 'follow'; this.textContent = camera === 'follow' ? '3D' : '2D'; heading = null;
  if (camera === 'overview') overview(true); else if (playing) { var i1 = indexAt(progress*duration); map.flyTo({ center: coords[i1], zoom: 15.6, pitch: 60, duration: 700 }); }
};
$('scrub').oninput = function(){ if (playing) stop(false); progress = Number(this.value)/1000; render(); if (camera === 'follow') { var i2 = indexAt(progress*duration); map.jumpTo({ center: coords[i2] }); } };
window.__route = { get progress(){ return progress; }, get playing(){ return playing; }, total: total, duration: duration };
})();
`;
