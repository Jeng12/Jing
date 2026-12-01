import { TrackPoint } from '../types/tracker';
import colors from '../theme/colors';

// A self-contained page that draws and animates a route with MapLibre GL JS: OpenFreeMap tiles (free, no API
// key) or satellite imagery, photos that pop up where they were taken, and a video export of the flyby
// (rendered frame by frame, encoded with WebCodecs). It runs inside a WebView on Android and an iframe on web.

export const MAPLIBRE_VERSION = '5.24.1';
export const MAPLIBRE_JS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js`;
export const MAPLIBRE_CSS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css`;
/** Put the encoded frames into an MP4 (H.264) or WebM (VP9/VP8) file; loaded only when a video is made. */
export const MP4_MUXER_JS = 'https://unpkg.com/mp4-muxer@5.2.2/build/mp4-muxer.js';
export const WEBM_MUXER_JS = 'https://unpkg.com/webm-muxer@5.1.4/build/webm-muxer.js';

/** Esri World Imagery: free for personal, non-commercial use with this attribution. */
export const SATELLITE_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
export const SATELLITE_ATTRIBUTION = 'Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community';

export type MapStyleKey = 'dark' | 'light' | 'streets' | 'satellite';
export type RouteColorMode = 'solid' | 'heart' | 'pace' | 'elevation';
export type CameraMode = 'follow' | 'overview';

/** For satellite, `url` is the OpenFreeMap style whose place and street names are laid over the imagery. */
export const MAP_STYLES: Record<MapStyleKey, { label: string; url: string }> = {
  dark: { label: 'Dark', url: 'https://tiles.openfreemap.org/styles/dark' },
  light: { label: 'Light', url: 'https://tiles.openfreemap.org/styles/positron' },
  streets: { label: 'Streets', url: 'https://tiles.openfreemap.org/styles/liberty' },
  satellite: { label: 'Satellite', url: 'https://tiles.openfreemap.org/styles/liberty' },
};

export const COLOR_MODES: Record<RouteColorMode, string> = {
  solid: 'Plain',
  heart: 'Heart rate',
  pace: 'Pace',
  elevation: 'Elevation',
};

/** A photo for the map page: `at` is seconds from the start of the track, `src` a data: URI. */
export interface MapPhoto {
  id: string;
  at: number;
  src: string;
  w: number;
  h: number;
}

/** Title and totals shown at the start and end of the exported video. */
export interface VideoInfo {
  title: string;
  subtitle: string;
  /** Big number on the last card, e.g. "4.95 km". */
  headline: string;
  stats: { label: string; value: string }[];
}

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
  /** Full screen: one-finger panning and video export. Embedded card: two-finger panning so the page can scroll. */
  fullScreen: boolean;
  photos?: MapPhoto[];
  video?: VideoInfo;
}

/** Commands from the app to the page. */
export type MapCommand = { type: 'export'; width: number; height: number; fps: number } | { type: 'cancel-export' };

/** Messages from the page to the app, while a video is made. */
export type MapMessage =
  | { type: 'export-progress'; value: number }
  | { type: 'export-file'; mime: string; ext: string; size: number; count: number; seconds: number }
  | { type: 'export-chunk'; index: number; count: number; data: string }
  | { type: 'export-done'; mime: string; ext: string; size: number; count: number; seconds: number }
  | { type: 'export-error'; message: string }
  | { type: 'export-cancelled' };

/** What makes the page change: all options, with photos by id and place instead of their (large) images. */
export function routeMapKey(options: RouteMapOptions): string {
  return JSON.stringify({ ...options, photos: options.photos?.map(p => [p.id, p.at, p.src.length]) });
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
    styleKey: o.style,
    satelliteTiles: SATELLITE_TILES,
    satelliteAttribution: SATELLITE_ATTRIBUTION,
    colorMode: o.colorMode,
    camera: o.camera,
    maxHeartRate: o.maxHeartRate,
    showSpeed: o.showSpeed,
    autoplay: o.autoplay,
    fullScreen: o.fullScreen,
    photos: o.photos ?? [],
    video: o.video
      ? {
          ...o.video,
          attribution:
            o.style === 'satellite' ? '© Esri, Maxar, Earthstar Geographics · © OpenStreetMap' : '© OpenFreeMap © OpenMapTiles © OpenStreetMap',
        }
      : null,
    mp4MuxerJs: MP4_MUXER_JS,
    webmMuxerJs: WEBM_MUXER_JS,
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
<div id="photoPop" aria-label="Photo"><img id="photoImg" alt=""></div>
<div id="exporting" hidden><div class="spin"></div><p>Making your video&hellip;</p></div>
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
.photo-pin{width:30px;height:30px;border-radius:50%;border:3px solid #fff;background-size:cover;background-position:center;box-shadow:0 2px 8px rgba(0,0,0,.5);cursor:pointer}
#photoPop{position:absolute;left:50%;top:70px;width:74%;max-width:420px;z-index:4;opacity:0;pointer-events:none;transform:translate(-50%,40px) scale(.2);transform-origin:50% 100%;transition:transform .4s cubic-bezier(.2,1.5,.4,1),opacity .25s}
#photoPop.show{opacity:1;pointer-events:auto;transform:translate(-50%,0) scale(1)}
#photoPop img{display:block;width:100%;max-height:52vh;object-fit:cover;border-radius:14px;border:4px solid #fff;box-shadow:0 12px 30px rgba(0,0,0,.55);background:#fff}
#exporting{position:fixed;inset:0;z-index:10;background:#14142A;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:15px}
#exporting[hidden]{display:none}
.spin{width:34px;height:34px;border-radius:50%;border:4px solid #2B2B4D;border-top-color:#00D4D4;animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.maplibregl-ctrl-attrib{font-size:9px}
`;

// ES2017 script (no template literals or backslashes, so it can live inside the template string above).
const MAP_JS = `
(function(){
var C = window.ROUTE_CONFIG, P = C.points, N = P.length;
var BASE_SECONDS = 24, SPEEDS = [1, 2, 4], HOLDS = [2.6, 1.9, 1.4];
var FOLLOW_ZOOM = 15.6, FOLLOW_PITCH = 60;
var PAD = { top: 80, bottom: 90, left: 30, right: 30 };
var FONT = '-apple-system, Roboto, "Segoe UI", sans-serif';
function $(id){ return document.getElementById(id); }
function showMsg(text){ var m = $('msg'); m.textContent = text; m.hidden = false; }
function sleep(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }
function post(msg){
  var s = JSON.stringify(msg);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
  else if (window.parent && window.parent !== window) window.parent.postMessage(s, '*');
}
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
var hasHr = P.some(function(p){ return p[3]; });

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
if (C.colorMode === 'heart' && hasHr) {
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

function indexAt(t){ var lo2 = 0, hi2 = N-1; while (lo2 < hi2) { var mid = (lo2+hi2+1) >> 1; if (T[mid] <= t) lo2 = mid; else hi2 = mid-1; } return lo2; }
/** Where the route is at t seconds: point index, position and distance so far. */
function posAt(t){
  var i = indexAt(t), j = Math.min(i+1, N-1);
  var f = T[j] > T[i] ? (t - T[i]) / (T[j]-T[i]) : 0;
  return { i: i, lng: coords[i][0] + (coords[j][0]-coords[i][0]) * f, lat: coords[i][1] + (coords[j][1]-coords[i][1]) * f, dist: D[i] + (D[j]-D[i]) * f };
}
/** Direction to a point about 60 m further on, for the follow camera. */
function aheadBearing(i, fallback){ var x = i; while (x < N-1 && D[x]-D[i] < 60) x++; return x > i ? bearing(P[i], P[x]) : fallback; }
function fmtTime(sec){ sec = Math.round(sec); var h = Math.floor(sec/3600), m = Math.floor(sec%3600/60), s = sec%60; return (h ? h+':'+(m<10?'0':'') : '') + m + ':' + (s<10?'0':'') + s; }
function paceText(v){
  if (C.showSpeed) return v > 0.5 ? (v*3.6).toFixed(1) : '--';
  if (!(v > 0.5)) return '--';
  var sec = Math.round(1000 / v); if (sec >= 3600) return '--';
  return Math.floor(sec/60) + ':' + ('0' + (sec%60)).slice(-2);
}

// Photos, in route order. Each pops up when the replay reaches its place.
var PH = (C.photos || []).map(function(ph){
  var t = Math.max(0, Math.min(duration, ph.at)), p = posAt(t), img = new Image();
  img.src = ph.src;
  return { id: ph.id, src: ph.src, w: ph.w || 1, h: ph.h || 1, t: t, prog: t / duration, lng: p.lng, lat: p.lat, img: img, marker: null };
}).sort(function(x, y){ return x.t - y.t; });

// Satellite: Esri imagery with OpenFreeMap's place and street names on top (imagery alone if those cannot load).
function hybridStyle(base){
  var style = {
    version: 8,
    sources: { satellite: { type: 'raster', tiles: [C.satelliteTiles], tileSize: 256, maxzoom: 18, attribution: C.satelliteAttribution } },
    layers: [{ id: 'satellite', type: 'raster', source: 'satellite', paint: { 'raster-fade-duration': 0 } }]
  };
  if (!base || !base.layers || !base.sources) return style;
  if (base.glyphs) style.glyphs = base.glyphs;
  var used = {};
  base.layers.forEach(function(l){
    if (l.type !== 'symbol' || !l.layout || !l.layout['text-field']) return;
    if (/poi|shield|oneway|aeroway|airport|housenumber/i.test(l.id)) return;
    var layout = Object.assign({}, l.layout); delete layout['icon-image'];
    var paint = Object.assign({}, l.paint, { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.75)', 'text-halo-width': 1.4 });
    style.layers.push(Object.assign({}, l, { layout: layout, paint: paint }));
    used[l.source] = true;
  });
  Object.keys(used).forEach(function(id){ if (base.sources[id]) style.sources[id] = base.sources[id]; });
  return style;
}
function resolveStyle(){
  if (C.styleKey !== 'satellite') return Promise.resolve(C.style);
  var labels = fetch(C.style).then(function(r){ return r.ok ? r.json() : null; }).catch(function(){ return null; });
  var timeout = new Promise(function(r){ setTimeout(function(){ r(null); }, 6000); });
  return Promise.race([labels, timeout]).then(hybridStyle);
}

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

// ---------- Video export: the flyby rendered frame by frame, encoded with WebCodecs ----------

var job = null;
var V = C.video || { title: '', subtitle: '', headline: '', stats: [], attribution: '' };

function loadScript(src){
  return new Promise(function(resolve, reject){
    var s = document.createElement('script'); s.src = src;
    s.onload = function(){ resolve(); };
    s.onerror = function(){ reject(new Error('The video tools could not load. Check your internet connection.')); };
    document.head.appendChild(s);
  });
}

var CODECS = [
  { codec: 'avc1.42001f', mux: 'mp4', track: 'avc' },
  { codec: 'avc1.4d001f', mux: 'mp4', track: 'avc' },
  { codec: 'avc1.640028', mux: 'mp4', track: 'avc' },
  { codec: 'vp09.00.31.08', mux: 'webm', track: 'V_VP9' },
  { codec: 'vp8', mux: 'webm', track: 'V_VP8' }
];
async function pickEncoder(W, H, fps){
  if (typeof VideoEncoder === 'undefined') throw new Error('This phone cannot make videos yet. Update "Android System WebView" in the Play Store, then try again.');
  for (var q = 0; q < CODECS.length; q++) {
    var c = CODECS[q];
    var config = { codec: c.codec, width: W, height: H, bitrate: 4000000, framerate: fps };
    if (c.mux === 'mp4') config.avc = { format: 'avc' };
    try { var s = await VideoEncoder.isConfigSupported(config); if (s && s.supported) return { config: config, mux: c.mux, track: c.track }; } catch (e) {}
  }
  throw new Error('This phone has no video encoder that Jing can use.');
}

function clamp01(x){ return Math.max(0, Math.min(1, x)); }
function ease(x){ x = clamp01(x); return x < 0.5 ? 4*x*x*x : 1 - Math.pow(-2*x + 2, 3) / 2; }
function easeOutBack(x){ x = clamp01(x); var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); }
function lerp(x, y, f){ return x + (y - x) * f; }
function lerpAngle(x, y, f){ var d = ((y - x + 540) % 360) - 180; return (x + d * f + 360) % 360; }
function lerpCam(x, y, f){ return { center: [lerp(x.center[0], y.center[0], f), lerp(x.center[1], y.center[1], f)], zoom: lerp(x.zoom, y.zoom, f), pitch: lerp(x.pitch, y.pitch, f), bearing: lerpAngle(x.bearing, y.bearing, f) }; }

/** The video's timeline: title over the whole route, zoom in, the flyby with a stop at each photo, zoom out, totals. */
function buildPlan(){
  var INTRO = 1.8, ZOOM = 1.6, BACK = 1.6, OUTRO = 3.2, PHOTO = 2.8;
  var oc = map.cameraForBounds(bounds, { padding: { top: 150, bottom: 240, left: 40, right: 40 } });
  var center = maplibregl.LngLat.convert(oc.center);
  var overviewCam = { center: [center.lng, center.lat], zoom: Math.min(oc.zoom, 17), pitch: 0, bearing: 0 };
  var head = aheadBearing(0, 0);
  var startCam = { center: coords[0], zoom: FOLLOW_ZOOM, pitch: FOLLOW_PITCH, bearing: head };
  var pieces = [], last = 0;
  PH.forEach(function(ph){
    if (ph.prog > last) pieces.push({ move: true, from: last, to: ph.prog, dur: (ph.prog - last) * BASE_SECONDS });
    pieces.push({ move: false, ph: ph, at: ph.prog, dur: PHOTO });
    last = ph.prog;
  });
  if (last < 1) pieces.push({ move: true, from: last, to: 1, dur: (1 - last) * BASE_SECONDS });
  var fly = pieces.reduce(function(sum, pc){ return sum + pc.dur; }, 0);
  var tFly = INTRO + ZOOM, tBack = tFly + fly, tOutro = tBack + BACK, end = tOutro + OUTRO;
  var endCam = startCam;
  function follow(prog, dt){
    var p = posAt(prog * duration), target = aheadBearing(p.i, head);
    var d = ((target - head + 540) % 360) - 180;
    head = (head + d * (1 - Math.exp(-dt * 3.5)) + 360) % 360;
    return { center: [p.lng, p.lat], zoom: FOLLOW_ZOOM, pitch: FOLLOW_PITCH, bearing: head };
  }
  return { total: end, at: function(t, dt){
    var st = { progress: 0, cam: overviewCam, titleA: 0, hudA: 0, outroA: 0, photo: null, runner: false, endPin: false };
    if (t < INTRO) { st.titleA = clamp01(t / 0.5); return st; }
    if (t < tFly) {
      st.cam = lerpCam(overviewCam, startCam, ease((t - INTRO) / ZOOM));
      st.titleA = 1 - clamp01((t - INTRO) / 0.6); st.hudA = clamp01((t - tFly + 0.6) / 0.6); st.runner = true;
      return st;
    }
    if (t < tBack) {
      st.runner = true; st.hudA = 1;
      var local = t - tFly;
      for (var q = 0; q < pieces.length; q++) {
        var pc = pieces[q];
        if (local < pc.dur || q === pieces.length - 1) {
          if (pc.move) { st.progress = lerp(pc.from, pc.to, clamp01(local / pc.dur)); st.cam = follow(st.progress, dt); }
          else { st.progress = pc.at; st.cam = follow(pc.at, 0); st.photo = { ph: pc.ph, t: local, dur: pc.dur }; }
          break;
        }
        local -= pc.dur;
      }
      endCam = st.cam;
      return st;
    }
    st.progress = 1; st.endPin = true;
    if (t < tOutro) {
      var f = ease((t - tBack) / BACK);
      st.cam = lerpCam(endCam, overviewCam, f); st.hudA = 1 - clamp01((t - tBack) / 0.6); st.runner = f < 0.5;
      st.outroA = clamp01((t - tOutro + 0.4) / 0.7);
      return st;
    }
    st.outroA = clamp01((t - tOutro + 0.4) / 0.7);
    return st;
  } };
}

/** Waits until the map has drawn the new camera with its tiles (or gives up after maxMs); true when they loaded. */
function settle(maxMs){
  return new Promise(function(resolve){
    var start = performance.now(), done = false, timer = null;
    function finish(loaded){ if (done) return; done = true; clearTimeout(timer); map.off('render', check); resolve(loaded); }
    function check(){ if (map.areTilesLoaded()) finish(true); else if (performance.now() - start > maxMs) finish(false); }
    map.on('render', check);
    timer = setTimeout(function(){ finish(map.areTilesLoaded()); }, maxMs + 100);
    map.triggerRepaint();
  });
}

function roundRect(ctx, x, y, w, h, r){
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function fitText(ctx, text, x, y, maxW){
  var t = String(text || '');
  if (ctx.measureText(t).width > maxW) { while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1); t += '…'; }
  ctx.fillText(t, x, y);
}
function drawDot(ctx, x, y, r, color, W, H){
  if (!isFinite(x) || !isFinite(y) || x < -40 || y < -40 || x > W + 40 || y > H + 40) return;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.stroke();
}
function drawCover(ctx, img, x, y, w, h){
  var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (!iw || !ih) { ctx.fillStyle = '#555'; ctx.fillRect(x, y, w, h); return; }
  var s = Math.max(w / iw, h / ih), sw = w / s, sh = h / s;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}
function drawThumb(ctx, img, x, y, r, W, H){
  if (!isFinite(x) || !isFinite(y) || x < -40 || y < -40 || x > W + 40 || y > H + 40) return;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 12;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.beginPath(); ctx.arc(x, y, r - 5, 0, 2 * Math.PI); ctx.clip();
  drawCover(ctx, img, x - r + 5, y - r + 5, 2 * r - 10, 2 * r - 10);
  ctx.restore();
}
function drawRunner(ctx, x, y, color){
  ctx.beginPath(); ctx.arc(x, y, 26, 0, 2 * Math.PI); ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, 14, 0, 2 * Math.PI); ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.stroke();
}
function drawTitle(ctx, W, a){
  ctx.save(); ctx.globalAlpha = a;
  var g = ctx.createLinearGradient(0, 0, 0, 320);
  g.addColorStop(0, 'rgba(10,10,25,0.88)'); g.addColorStop(1, 'rgba(10,10,25,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, 320);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff'; ctx.font = '800 52px ' + FONT; fitText(ctx, V.title, 48, 112, W - 96);
  ctx.fillStyle = '#C9C9E0'; ctx.font = '600 28px ' + FONT; fitText(ctx, V.subtitle, 48, 158, W - 96);
  ctx.restore();
}
function drawHud(ctx, W, H, a, pos, tNow){
  var items = [[(pos.dist / 1000).toFixed(2), 'km'], [timed ? fmtTime(tNow) : '--', 'time'], [paceText(S[pos.i]), C.showSpeed ? 'km/h' : '/km']];
  if (hasHr) items.push([P[pos.i][3] ? String(P[pos.i][3]) : '--', 'bpm']);
  ctx.save(); ctx.globalAlpha = a;
  var x = 32, w = W - 64, h = 156, y = H - h - 72;
  roundRect(ctx, x, y, w, h, 30); ctx.fillStyle = 'rgba(20,20,42,0.86)'; ctx.fill();
  var col = w / items.length;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  items.forEach(function(it, n){
    var cx = x + col * (n + 0.5);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 46px ' + FONT; ctx.fillText(it[0], cx, y + 76);
    ctx.fillStyle = '#9E9EB8'; ctx.font = '600 24px ' + FONT; ctx.fillText(it[1], cx, y + 112);
  });
  var bw = w - 56, done = clamp01(tNow / duration);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; roundRect(ctx, x + 28, y + h - 24, bw, 8, 4); ctx.fill();
  if (done > 0.01) { ctx.fillStyle = C.routeColor; roundRect(ctx, x + 28, y + h - 24, bw * done, 8, 4); ctx.fill(); }
  ctx.restore();
}
function drawPhotoCard(ctx, W, H, pop, ax, ay){
  var IN = 0.45, OUT = 0.35, t = pop.t, dur = pop.dur;
  var s = t < IN ? easeOutBack(t / IN) : t > dur - OUT ? 1 - ease((t - dur + OUT) / OUT) : 1;
  if (s <= 0.001) return;
  var img = pop.ph.img, iw = img.naturalWidth || pop.ph.w, ih = img.naturalHeight || pop.ph.h;
  if (!isFinite(ax) || !isFinite(ay)) { ax = W / 2; ay = H / 2; }
  var maxW = W * 0.8, maxH = Math.max(220, Math.min(H * 0.46, ay - 170));
  var r = Math.min(maxW / iw, maxH / ih), w = iw * r, h = ih * r;
  var x = (W - w) / 2, y = Math.max(96, ay - 56 - h);
  ctx.save();
  ctx.translate(ax, ay); ctx.scale(s, s); ctx.translate(-ax, -ay);
  ctx.globalAlpha = Math.min(1, s * 1.4);
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 12;
  roundRect(ctx, x - 10, y - 10, w + 20, h + 20, 26); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.beginPath(); ctx.moveTo(ax - 20, y + h + 8); ctx.lineTo(ax + 20, y + h + 8); ctx.lineTo(ax, Math.max(y + h + 22, ay - 18)); ctx.closePath(); ctx.fill();
  ctx.save(); roundRect(ctx, x, y, w, h, 18); ctx.clip(); ctx.drawImage(img, x, y, w, h); ctx.restore();
  ctx.restore();
}
function drawOutro(ctx, W, H, a){
  ctx.save(); ctx.globalAlpha = a;
  var stats = (V.stats || []).slice(0, 4), rows = Math.ceil(stats.length / 2);
  var x = 40, w = W - 80, h = 230 + rows * 112, y = H - h - 72;
  roundRect(ctx, x, y, w, h, 34); ctx.fillStyle = 'rgba(20,20,42,0.9)'; ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#C9C9E0'; ctx.font = '700 30px ' + FONT; fitText(ctx, V.title, W / 2, y + 62, w - 60);
  ctx.fillStyle = '#ffffff'; ctx.font = '900 92px ' + FONT; fitText(ctx, V.headline || ((total / 1000).toFixed(2) + ' km'), W / 2, y + 168, w - 40);
  stats.forEach(function(st, n){
    var cx = x + w * (n % 2 === 0 ? 0.28 : 0.72), cy = y + 250 + Math.floor(n / 2) * 112;
    ctx.fillStyle = '#ffffff'; ctx.font = '800 44px ' + FONT; fitText(ctx, st.value, cx, cy, w * 0.42);
    ctx.fillStyle = '#9E9EB8'; ctx.font = '600 24px ' + FONT; ctx.fillText(st.label, cx, cy + 36);
  });
  ctx.restore();
}
function drawBrand(ctx, W, H){
  ctx.save(); ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 8;
  ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.font = '900 32px ' + FONT; ctx.fillText('Jing', 36, H - 26);
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = '500 15px ' + FONT; fitText(ctx, V.attribution || '', W - 24, H - 32, W - 170);
  ctx.restore();
}
function drawFrame(ctx, W, H, st, scale){
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(map.getCanvas(), 0, 0, W, H);
  function pt(lng, lat){ var q = map.project([lng, lat]); return [q.x * scale, q.y * scale]; }
  var s0 = pt(coords[0][0], coords[0][1]); drawDot(ctx, s0[0], s0[1], 11, C.startColor, W, H);
  if (st.endPin) { var e = pt(coords[N-1][0], coords[N-1][1]); drawDot(ctx, e[0], e[1], 11, C.endColor, W, H); }
  var tNow = st.progress * duration;
  PH.forEach(function(ph){
    if (ph.t > tNow + 1e-6 || (st.photo && st.photo.ph === ph)) return;
    var q = pt(ph.lng, ph.lat); drawThumb(ctx, ph.img, q[0], q[1], 30, W, H);
  });
  var rp = pt(st.pos.lng, st.pos.lat);
  if (st.runner) drawRunner(ctx, rp[0], rp[1], colorAt(st.pos.i));
  if (st.titleA > 0) drawTitle(ctx, W, st.titleA);
  if (st.hudA > 0) drawHud(ctx, W, H, st.hudA, st.pos, tNow);
  if (st.photo) { var pp = pt(st.photo.ph.lng, st.photo.ph.lat); drawPhotoCard(ctx, W, H, st.photo, pp[0], pp[1]); }
  if (st.outroA > 0) drawOutro(ctx, W, H, st.outroA);
  drawBrand(ctx, W, H);
}

async function sendFile(bytes, enc, seconds){
  var mime = enc.mux === 'mp4' ? 'video/mp4' : 'video/webm', ext = enc.mux;
  var CH = 393216, count = Math.ceil(bytes.length / CH);
  var info = { mime: mime, ext: ext, size: bytes.length, count: count, seconds: seconds };
  post(Object.assign({ type: 'export-file' }, info));
  for (var c = 0; c < count; c++) {
    if (job && job.cancelled) throw new Error('cancelled');
    var part = bytes.subarray(c * CH, Math.min(bytes.length, (c + 1) * CH)), bin = '';
    for (var q = 0; q < part.length; q += 8192) bin += String.fromCharCode.apply(null, part.subarray(q, q + 8192));
    post({ type: 'export-chunk', index: c, count: count, data: btoa(bin) });
    await sleep(4);
  }
  post(Object.assign({ type: 'export-done' }, info));
}

async function makeVideo(W, H, fps, me){
  if (playing) stop(false);
  closePhoto();
  $('exporting').hidden = false;
  try { await renderVideo(W, H, fps, me); } finally { $('exporting').hidden = true; }
}

async function renderVideo(W, H, fps, me){
  var enc = await pickEncoder(W, H, fps);
  await loadScript(enc.mux === 'mp4' ? C.mp4MuxerJs : C.webmMuxerJs);
  var Lib = enc.mux === 'mp4' ? window.Mp4Muxer : window.WebMMuxer;
  if (!Lib) throw new Error('The video tools could not load. Check your internet connection.');
  var target = new Lib.ArrayBufferTarget();
  var muxer = enc.mux === 'mp4'
    ? new Lib.Muxer({ target: target, video: { codec: 'avc', width: W, height: H, frameRate: fps }, fastStart: 'in-memory' })
    : new Lib.Muxer({ target: target, video: { codec: enc.track, width: W, height: H, frameRate: fps } });
  var failed = null;
  var encoder = new VideoEncoder({ output: function(chunk, meta){ muxer.addVideoChunk(chunk, meta); }, error: function(e){ failed = e; } });
  encoder.configure(enc.config);
  await Promise.all(PH.map(function(ph){ return ph.img.decode ? ph.img.decode().catch(function(){}) : null; }));

  var mapEl = $('map'), ratio = map.getPixelRatio(), scale = 2;
  mapEl.style.width = (W / scale) + 'px'; mapEl.style.height = (H / scale) + 'px';
  map.setPixelRatio(scale); map.resize();
  var canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  var ctx = canvas.getContext('2d');
  try {
    var plan = buildPlan(), frames = Math.ceil(plan.total * fps), slow = 0;
    for (var f = 0; f < frames; f++) {
      if (me.cancelled) throw new Error('cancelled');
      if (failed) throw failed;
      var st = plan.at(f / fps, 1 / fps);
      st.pos = posAt(st.progress * duration);
      map.setPaintProperty('route-line', 'line-gradient', gradientUpTo(total > 0 ? st.pos.dist / total : st.progress));
      map.jumpTo(st.cam);
      // Wait for tiles, but not on every frame when the connection is slow or gone.
      slow = (await settle(slow >= 3 ? 250 : 1500)) ? 0 : slow + 1;
      drawFrame(ctx, W, H, st, scale);
      var vf = new VideoFrame(canvas, { timestamp: Math.round(f * 1e6 / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(vf, { keyFrame: f % (fps * 2) === 0 });
      vf.close();
      while (encoder.encodeQueueSize > 3) await sleep(4);
      if (f % 3 === 0) post({ type: 'export-progress', value: 0.97 * f / frames });
    }
    await encoder.flush();
    if (failed) throw failed;
    muxer.finalize();
    post({ type: 'export-progress', value: 0.98 });
    await sendFile(new Uint8Array(target.buffer), enc, frames / fps);
  } finally {
    try { encoder.close(); } catch (e) {}
    mapEl.style.width = ''; mapEl.style.height = '';
    map.setPixelRatio(ratio); map.resize();
    progress = 1; revealAll = true; render(); overview(false);
  }
}

function onCommand(cmd){
  if (!cmd || typeof cmd !== 'object') return;
  if (cmd.type === 'cancel-export') { if (job) job.cancelled = true; return; }
  if (cmd.type !== 'export') return;
  if (job) { post({ type: 'export-error', message: 'A video is already being made.' }); return; }
  if (!mapReady) { post({ type: 'export-error', message: 'The map is still loading. Try again in a moment.' }); return; }
  var me = job = { cancelled: false };
  makeVideo(cmd.width || 720, cmd.height || 1280, cmd.fps || 30, me).then(function(){ job = null; }, function(err){
    job = null;
    post(me.cancelled ? { type: 'export-cancelled' } : { type: 'export-error', message: String((err && err.message) || err) });
  });
}
function onMessage(e){
  var d = e && e.data;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch (err) { return; } }
  if (d && d.jing) onCommand(d);
}
window.addEventListener('message', onMessage);
document.addEventListener('message', onMessage);
window.__jing = { command: onCommand };
window.__route = { get progress(){ return progress; }, get playing(){ return playing; }, get photo(){ return openPh ? openPh.id : null; }, get exporting(){ return !!job; }, total: total, duration: duration, photos: PH.length };
})();
`;
