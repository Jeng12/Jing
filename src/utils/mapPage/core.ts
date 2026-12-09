// Part of the map page script (see mapHtml.ts): Config, route geometry and timing, colours, photos, map style. Runs first; stops the page early when there is no route.
// ES2017, no template literals or backslashes: it is embedded in a template string.

export const CORE_JS = `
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

`;
