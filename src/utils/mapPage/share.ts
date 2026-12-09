// Part of the map page script (see mapHtml.ts): Strava-style share images. Each template is drawn on a 2D canvas
// (1080 px wide): map ones over a snapshot of the map without its route layers, stickers on a transparent
// background. The same drawing makes the live preview, the PNG and every GIF frame (the route draws itself and the
// numbers count up). ES2017, no template literals or backslashes: it is embedded in a template string.

export const SHARE_JS = `
// ---------- Share images: templates, preview, PNG and GIF ----------

var SH = C.share ? { template: C.share.template, color: C.share.color, photoId: C.share.photoId || null } : null;
var shareChain = Promise.resolve(), shotCache = {}, previewToken = 0, G = false;

/** Size of each template; map ones also give the map area in CSS px (drawn at pixel ratio 2) and its padding. */
var TEMPLATES = {
  story: { w: 1080, h: 1920, map: { w: 540, h: 960, pad: { top: 240, bottom: 420, left: 60, right: 60 } } },
  post: { w: 1080, h: 1350, map: { w: 540, h: 450, pad: { top: 46, bottom: 60, left: 46, right: 46 } } },
  photo: { w: 1080, h: 1920 },
  route: { w: 1080, h: 1080, transparent: true },
  stats: { w: 1080, h: 1080, transparent: true },
  routeStats: { w: 1080, h: 1500, transparent: true },
  chart: { w: 1080, h: 760, transparent: true }
};

/** Runs tasks that move or resize the map one at a time (snapshots, videos). */
function exclusive(task){ var run = shareChain.then(task, task); shareChain = run.catch(function(){}); return run; }
function whenMapReady(){ return new Promise(function(resolve){ (function wait(){ if (mapReady) resolve(); else setTimeout(wait, 100); })(); }); }

/** The map behind a template, without Jing's route layers (the route is drawn on the canvas), and where each route point lands. */
async function mapShot(key, spec){
  if (shotCache[key]) return shotCache[key];
  await whenMapReady();
  var mapEl = $('map'), ratio = 2, layers = ['route-line', 'route-shadow'];
  layers.forEach(function(id){ if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); });
  mapEl.style.width = spec.w + 'px'; mapEl.style.height = spec.h + 'px';
  map.setPixelRatio(ratio); map.resize();
  var cam = map.cameraForBounds(bounds, { padding: spec.pad });
  map.jumpTo({ center: maplibregl.LngLat.convert(cam.center), zoom: Math.min(cam.zoom, 16.5), bearing: 0, pitch: 0 });
  await settle(6000);
  await sleep(350);
  await settle(1500);
  var shot = document.createElement('canvas'); shot.width = spec.w * ratio; shot.height = spec.h * ratio;
  shot.getContext('2d').drawImage(map.getCanvas(), 0, 0, shot.width, shot.height);
  var pts = coords.map(function(c){ var q = map.project(c); return [q.x * ratio, q.y * ratio]; });
  layers.forEach(function(id){ if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible'); });
  shotCache[key] = { shot: shot, pts: pts };
  return shotCache[key];
}

function sharePhoto(){
  if (!PH.length) return null;
  for (var q = 0; q < PH.length; q++) if (PH[q].id === SH.photoId) return PH[q].img;
  return PH[0].img;
}

/** What the current template needs. inJob: called from an export, which already holds the map (see runJob). */
async function shareAssets(inJob){
  var tpl = TEMPLATES[SH.template] || TEMPLATES.story, A = { tpl: tpl, shot: null, pts: null, photo: null };
  if (tpl.map) {
    var key = SH.template;
    var r = inJob ? await mapShot(key, tpl.map) : await exclusive(function(){ return mapShot(key, tpl.map); });
    A.shot = r.shot; A.pts = r.pts;
  }
  if (SH.template === 'photo') {
    A.photo = sharePhoto();
    if (A.photo && A.photo.decode) await A.photo.decode().catch(function(){});
  }
  return A;
}

// Facts (label, value, unit) come from the app; distance, time, climb and calories count up in the GIF.
var FACTS = V.facts || [];
function fact(key){ for (var q = 0; q < FACTS.length; q++) if (FACTS[q].key === key) return FACTS[q]; return null; }
function mainFacts(){
  var keys = fact('distance') ? ['distance', fact('pace') ? 'pace' : 'speed', 'time'] : ['time', 'heart', 'calories'];
  return keys.map(fact).filter(Boolean);
}
function extraFacts(){
  var used = mainFacts().map(function(x){ return x.key; });
  return ['elevation', 'heart', 'calories'].filter(function(k){ return used.indexOf(k) < 0; }).map(fact).filter(Boolean);
}
function factValue(item, f){
  if (f >= 1) return item.value;
  var tot = V.totals || {}, p = posAt(f * duration), along = total > 0 ? p.dist / total : f;
  if (item.key === 'distance' && tot.distanceM) return (tot.distanceM * along / 1000).toFixed(2);
  if (item.key === 'time' && tot.durationSec) return fmtTime(tot.durationSec * f);
  if (item.key === 'elevation' && tot.elevationM) return String(Math.round(tot.elevationM * f));
  if (item.key === 'calories' && tot.calories) return String(Math.round(tot.calories * f));
  return item.value;
}

/** Sticker colour: white, black, or the sport's colour. */
function ink(){ return SH.color === 'black' ? '#121212' : SH.color === 'color' ? C.routeColor : '#FFFFFF'; }
/** A soft shadow keeps white stickers readable on bright photos (left out of GIFs, which have no half-transparent pixels). */
function softShadow(ctx, k){ if (!G && SH.color !== 'black') { ctx.shadowColor = 'rgba(0,0,0,0.32)'; ctx.shadowBlur = 14 * k; ctx.shadowOffsetY = 2 * k; } }

function label(ctx, x, y, text, size, align){
  ctx.font = '700 ' + size + 'px ' + FONT; ctx.textAlign = align;
  if ('letterSpacing' in ctx) ctx.letterSpacing = Math.round(size * 0.08) + 'px';
  ctx.fillText(String(text).toUpperCase(), x, y);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
}
/** A big value with its unit smaller after it, e.g. "4.95 km". */
function valueUnit(ctx, x, y, value, unit, big, small, align){
  ctx.font = '800 ' + big + 'px ' + FONT; var vw = ctx.measureText(value).width;
  ctx.font = '700 ' + small + 'px ' + FONT; var uw = unit ? ctx.measureText(' ' + unit).width : 0;
  var x0 = align === 'center' ? x - (vw + uw) / 2 : align === 'right' ? x - vw - uw : x;
  ctx.textAlign = 'left';
  ctx.font = '800 ' + big + 'px ' + FONT; ctx.fillText(value, x0, y);
  if (unit) { ctx.font = '700 ' + small + 'px ' + FONT; ctx.fillText(' ' + unit, x0 + vw, y); }
}
/** Facts side by side between x0 and x1, value on y and label below. */
function factRow(ctx, items, f, x0, x1, y, big, small, labelSize, valueColor, labelColor){
  items.forEach(function(it, n){
    var cx = x0 + (x1 - x0) * (n + 0.5) / items.length;
    ctx.fillStyle = valueColor; valueUnit(ctx, cx, y, factValue(it, f), it.unit, big, small, 'center');
    ctx.fillStyle = labelColor; label(ctx, cx, y + labelSize * 1.7, it.label, labelSize, 'center');
  });
}
function shade(ctx, W, y0, y1, a0, a1){
  var g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, 'rgba(8,8,22,' + a0 + ')'); g.addColorStop(1, 'rgba(8,8,22,' + a1 + ')');
  ctx.fillStyle = g; ctx.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0));
}
function footer(ctx, W, H, k, withMap){
  ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF'; ctx.font = '900 ' + 40 * k + 'px ' + FONT; ctx.fillText('Jing', 72 * k, H - 54 * k);
  if (withMap) { ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.font = '500 ' + 18 * k + 'px ' + FONT; fitText(ctx, V.attribution || '', W - 40 * k, H - 60 * k, W - 260 * k); }
}

// Route geometry for templates without a map: Web Mercator, fitted into a box.
var MERC = coords.map(function(c){ var s = Math.sin(c[1] * Math.PI / 180); return [(c[0] + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)]; });
function fitRoute(x, y, w, h){
  var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  MERC.forEach(function(m){ x0 = Math.min(x0, m[0]); x1 = Math.max(x1, m[0]); y0 = Math.min(y0, m[1]); y1 = Math.max(y1, m[1]); });
  var s = Math.min(w / Math.max(x1 - x0, 1e-12), h / Math.max(y1 - y0, 1e-12));
  var ox = x + (w - (x1 - x0) * s) / 2, oy = y + (h - (y1 - y0) * s) / 2;
  return MERC.map(function(m){ return [ox + (m[0] - x0) * s, oy + (m[1] - y0) * s]; });
}

/** The route's colour: one colour, or (for heart rate, pace, elevation) a colour per point in about 150 steps. */
var SEG = Math.max(1, Math.floor(N / 150));
function routePaint(one){ if (one) return one; return C.colorMode === 'solid' ? C.routeColor : function(i){ return colorAt(i - i % SEG); }; }

/** Draws the route through pts up to fraction f of the workout's time; returns where the line ends. */
function strokeRoute(ctx, pts, f, width, paint, casing){
  var t = clamp01(f) * duration, p = posAt(t), last = p.i, j = Math.min(last + 1, N - 1);
  var fr = T[j] > T[last] ? (t - T[last]) / (T[j] - T[last]) : 0;
  var head = [pts[last][0] + (pts[j][0] - pts[last][0]) * fr, pts[last][1] + (pts[j][1] - pts[last][1]) * fr];
  function trace(a, b, withHead){
    ctx.beginPath(); ctx.moveTo(pts[a][0], pts[a][1]);
    for (var q = a + 1; q <= b; q++) ctx.lineTo(pts[q][0], pts[q][1]);
    if (withHead) ctx.lineTo(head[0], head[1]);
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (casing) { trace(0, last, true); ctx.strokeStyle = casing.color; ctx.lineWidth = width + casing.width; ctx.stroke(); }
  ctx.lineWidth = width;
  if (typeof paint === 'string') { trace(0, last, true); ctx.strokeStyle = paint; ctx.stroke(); return head; }
  var a = 0, colour = paint(0);
  for (var q = 1; q <= last; q++) {
    var c = paint(q);
    if (c !== colour) { trace(a, q, false); ctx.strokeStyle = colour; ctx.stroke(); a = q; colour = c; }
  }
  trace(a, last, true); ctx.strokeStyle = colour; ctx.stroke();
  return head;
}
function pin(ctx, p, r, color, k){
  ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 2 * Math.PI); ctx.fillStyle = color; ctx.fill();
  ctx.lineWidth = 5 * k; ctx.strokeStyle = '#FFFFFF'; ctx.stroke();
}
/** The route on a map or photo: white casing, start and finish pins, a dot at the head while it draws. */
function mapRoute(ctx, pts, f, k, paint){
  var head = strokeRoute(ctx, pts, f, 10 * k, paint || routePaint(null), { color: 'rgba(255,255,255,0.95)', width: 8 * k });
  pin(ctx, pts[0], 13 * k, C.startColor, k);
  if (f >= 1) pin(ctx, pts[N - 1], 13 * k, C.endColor, k);
  else {
    if (!G) { ctx.beginPath(); ctx.arc(head[0], head[1], 26 * k, 0, 2 * Math.PI); ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fill(); }
    pin(ctx, head, 14 * k, colorAt(posAt(f * duration).i), k);
  }
}
/** The route as a sticker: one colour (or the colour mode), a ring at the start and a dot at the end. */
function stickerRoute(ctx, pts, f, width, k){
  var paint = SH.color === 'color' ? routePaint(null) : ink();
  ctx.save(); if (typeof paint === 'string') softShadow(ctx, k);
  var head = strokeRoute(ctx, pts, f, width, paint, null);
  ctx.restore();
  var c = typeof paint === 'string' ? paint : C.routeColor;
  ctx.save(); softShadow(ctx, k);
  ctx.lineWidth = width * 0.5; ctx.strokeStyle = c; ctx.fillStyle = c;
  ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], width * 0.95, 0, 2 * Math.PI); ctx.stroke();
  var e = f >= 1 ? pts[N - 1] : head;
  ctx.beginPath(); ctx.arc(e[0], e[1], width * 1.05, 0, 2 * Math.PI); ctx.fill();
  ctx.restore();
}

function titleBlock(ctx, W, k){
  ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF'; ctx.font = '800 ' + 68 * k + 'px ' + FONT; fitText(ctx, V.title, 72 * k, 176 * k, W - 144 * k);
  ctx.fillStyle = '#D5D5EA'; ctx.font = '600 ' + 36 * k + 'px ' + FONT; fitText(ctx, V.subtitle, 72 * k, 234 * k, W - 144 * k);
}
function bottomFacts(ctx, W, H, f, k){
  factRow(ctx, mainFacts(), f, 0, W, H - 318 * k, 82 * k, 38 * k, 28 * k, '#FFFFFF', '#B9B9D2');
  var ex = extraFacts().slice(0, 3);
  if (ex.length) factRow(ctx, ex, f, 0, W, H - 162 * k, 52 * k, 28 * k, 24 * k, '#FFFFFF', '#B9B9D2');
}

function drawStory(ctx, W, H, f, A, k){
  ctx.drawImage(A.shot, 0, 0, W, H);
  var sx = W / A.shot.width, sy = H / A.shot.height;
  mapRoute(ctx, A.pts.map(function(p){ return [p[0] * sx, p[1] * sy]; }), f, k);
  shade(ctx, W, 0, 600 * k, 0.85, 0);
  shade(ctx, W, H - 880 * k, H, 0, 0.92);
  titleBlock(ctx, W, k);
  bottomFacts(ctx, W, H, f, k);
  footer(ctx, W, H, k, true);
}
function drawPost(ctx, W, H, f, A, k){
  var mh = 900 * k;
  ctx.fillStyle = C.background; ctx.fillRect(0, 0, W, H);
  ctx.drawImage(A.shot, 0, 0, W, mh);
  var sx = W / A.shot.width, sy = mh / A.shot.height;
  mapRoute(ctx, A.pts.map(function(p){ return [p[0] * sx, p[1] * sy]; }), f, k);
  var g = ctx.createLinearGradient(0, mh - 150 * k, 0, mh);
  g.addColorStop(0, 'rgba(20,20,42,0)'); g.addColorStop(1, C.background);
  ctx.fillStyle = g; ctx.fillRect(0, mh - 150 * k, W, 150 * k);
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.font = '500 ' + 18 * k + 'px ' + FONT; fitText(ctx, V.attribution || '', W - 30 * k, mh - 18 * k, W - 60 * k);
  ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF'; ctx.font = '800 ' + 54 * k + 'px ' + FONT; fitText(ctx, V.title, 64 * k, 992 * k, W - 128 * k);
  ctx.fillStyle = '#9E9EB8'; ctx.font = '600 ' + 32 * k + 'px ' + FONT; fitText(ctx, V.subtitle, 64 * k, 1044 * k, W - 128 * k);
  factRow(ctx, mainFacts(), f, 0, W, 1178 * k, 70 * k, 32 * k, 26 * k, '#FFFFFF', '#9E9EB8');
  ctx.textAlign = 'left'; ctx.fillStyle = '#FFFFFF'; ctx.font = '900 ' + 36 * k + 'px ' + FONT; ctx.fillText('Jing', 64 * k, H - 40 * k);
}
function drawPhoto(ctx, W, H, f, A, k){
  ctx.fillStyle = C.background; ctx.fillRect(0, 0, W, H);
  if (A.photo) drawCover(ctx, A.photo, 0, 0, W, H);
  shade(ctx, W, 0, 560 * k, 0.78, 0);
  shade(ctx, W, H - 1150 * k, H, 0, 0.9);
  titleBlock(ctx, W, k);
  var pts = fitRoute(180 * k, H - 1080 * k, W - 360 * k, 560 * k);
  ctx.save(); if (!G) { ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 16 * k; }
  var head = strokeRoute(ctx, pts, f, 10 * k, '#FFFFFF', null);
  ctx.restore();
  pin(ctx, pts[0], 12 * k, C.startColor, k);
  pin(ctx, f >= 1 ? pts[N - 1] : head, 12 * k, f >= 1 ? C.endColor : C.routeColor, k);
  bottomFacts(ctx, W, H, f, k);
  footer(ctx, W, H, k, false);
}
function drawRouteSticker(ctx, W, H, f, k){
  stickerRoute(ctx, fitRoute(96 * k, 96 * k, W - 192 * k, H - 192 * k), f, 18 * k, k);
}
function drawStatsSticker(ctx, W, H, f, k){
  var items = mainFacts().concat(extraFacts()).slice(0, 4), n = Math.max(items.length, 1), rowH = (H - 190 * k) / n;
  ctx.save(); softShadow(ctx, k); ctx.fillStyle = ink(); ctx.textBaseline = 'alphabetic';
  items.forEach(function(it, r){
    var y = 40 * k + r * rowH + (rowH - 190 * k) / 2;
    label(ctx, W / 2, y + 50 * k, it.label, 34 * k, 'center');
    valueUnit(ctx, W / 2, y + 168 * k, factValue(it, f), it.unit, 116 * k, 50 * k, 'center');
  });
  ctx.textAlign = 'center'; ctx.font = '900 ' + 46 * k + 'px ' + FONT; ctx.fillText('Jing', W / 2, H - 50 * k);
  ctx.restore();
}
function drawRouteStatsSticker(ctx, W, H, f, k){
  stickerRoute(ctx, fitRoute(120 * k, 70 * k, W - 240 * k, 900 * k), f, 16 * k, k);
  ctx.save(); softShadow(ctx, k);
  var items = mainFacts();
  items.forEach(function(it, n){
    var cx = W * (n + 0.5) / items.length;
    ctx.fillStyle = ink(); valueUnit(ctx, cx, 1186 * k, factValue(it, f), it.unit, 84 * k, 38 * k, 'center');
    label(ctx, cx, 1240 * k, it.label, 30 * k, 'center');
  });
  ctx.textAlign = 'center'; ctx.font = '900 ' + 44 * k + 'px ' + FONT; ctx.fillText('Jing', W / 2, H - 62 * k);
  ctx.restore();
}

/** What the chart shows: elevation when recorded, else heart rate, else speed (shown as pace or speed). */
function chartSeries(){
  if (P.some(function(p){ return p[4] !== null; })) return { key: 'elevation', label: 'Elevation', get: function(i){ return P[i][4]; } };
  if (hasHr) return { key: 'heart', label: 'Heart rate', get: function(i){ return P[i][3]; } };
  return { key: 'speed', label: C.showSpeed ? 'Speed' : 'Pace', get: function(i){ return S[i] > 0.3 ? S[i] : null; } };
}
function drawChart(ctx, W, H, f, k){
  var series = chartSeries(), M = 240, vals = [], q;
  for (q = 0; q < M; q++) { var v = series.get(indexAt(duration * q / (M - 1))); vals.push(typeof v === 'number' && isFinite(v) ? v : null); }
  var firstKnown = null; for (q = 0; q < M && firstKnown === null; q++) firstKnown = vals[q];
  var lastV = firstKnown === null ? 0 : firstKnown; for (q = 0; q < M; q++) { if (vals[q] === null) vals[q] = lastV; else lastV = vals[q]; }
  var smooth = vals.map(function(_, i){ var s = 0, c = 0; for (var d = -3; d <= 3; d++) { var x = vals[i + d]; if (x !== undefined) { s += x; c++; } } return s / c; });
  var lo = Math.min.apply(null, smooth), hi = Math.max.apply(null, smooth);
  if (hi - lo < 1e-6) hi = lo + 1;
  var padV = (hi - lo) * 0.14; lo -= padV; hi += padV;
  var x0 = 70 * k, x1 = W - 70 * k, y0 = 180 * k, y1 = H - 130 * k;
  function X(i){ return x0 + (x1 - x0) * i / (M - 1); }
  function Y(v){ return y1 - (y1 - y0) * (v - lo) / (hi - lo); }
  var upto = Math.max(1, Math.round((M - 1) * clamp01(f))), c = SH.color === 'color' ? C.routeColor : ink();
  ctx.save(); softShadow(ctx, k); ctx.fillStyle = ink();
  label(ctx, x0, 92 * k, series.label, 36 * k, 'left');
  var sum = series.key === 'elevation' ? (fact('elevation') ? fact('elevation').value + ' m climb' : '')
    : series.key === 'heart' ? (fact('heart') ? fact('heart').value + ' bpm avg' : '')
    : fact('pace') ? fact('pace').value + ' /km' : fact('speed') ? fact('speed').value + ' km/h' : '';
  ctx.font = '800 ' + 44 * k + 'px ' + FONT; ctx.textAlign = 'right'; ctx.fillText(sum, x1, 94 * k);
  ctx.restore();
  if (!G) {
    ctx.beginPath(); ctx.moveTo(X(0), y1);
    for (q = 0; q <= upto; q++) ctx.lineTo(X(q), Y(smooth[q]));
    ctx.lineTo(X(upto), y1); ctx.closePath();
    ctx.globalAlpha = 0.28; ctx.fillStyle = c; ctx.fill(); ctx.globalAlpha = 1;
  }
  ctx.save(); softShadow(ctx, k);
  ctx.beginPath(); ctx.moveTo(X(0), Y(smooth[0]));
  for (q = 1; q <= upto; q++) ctx.lineTo(X(q), Y(smooth[q]));
  ctx.lineWidth = 7 * k; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = c; ctx.stroke();
  ctx.fillStyle = ink(); ctx.font = '600 ' + 28 * k + 'px ' + FONT;
  ctx.textAlign = 'left'; ctx.fillText('0 km', x0, H - 70 * k);
  ctx.textAlign = 'right'; ctx.fillText(fact('distance') ? fact('distance').value + ' km' : fmtTime(duration), x1, H - 70 * k);
  ctx.textAlign = 'center'; ctx.font = '900 ' + 34 * k + 'px ' + FONT; ctx.fillText('Jing', W / 2, H - 66 * k);
  ctx.restore();
}

/** Draws the chosen template at W x H; f < 1 is a moment of the animation; gif drops half-transparent effects. */
function drawTemplate(ctx, W, H, f, A, gif){
  var k = W / 1080;
  G = !!gif;
  ctx.save(); ctx.clearRect(0, 0, W, H); ctx.textBaseline = 'alphabetic';
  if (SH.template === 'post') drawPost(ctx, W, H, f, A, k);
  else if (SH.template === 'photo') drawPhoto(ctx, W, H, f, A, k);
  else if (SH.template === 'route') drawRouteSticker(ctx, W, H, f, k);
  else if (SH.template === 'stats') drawStatsSticker(ctx, W, H, f, k);
  else if (SH.template === 'routeStats') drawRouteStatsSticker(ctx, W, H, f, k);
  else if (SH.template === 'chart') drawChart(ctx, W, H, f, k);
  else drawStory(ctx, W, H, f, A, k);
  ctx.restore();
  G = false;
}

async function showPreview(){
  var token = ++previewToken;
  $('shareBusy').hidden = false;
  try {
    var A = await shareAssets(false);
    if (token !== previewToken) return;
    var cv = $('shareCanvas');
    cv.width = A.tpl.w; cv.height = A.tpl.h;
    drawTemplate(cv.getContext('2d'), A.tpl.w, A.tpl.h, 1, A, false);
    cv.className = A.tpl.transparent ? 'checker' : '';
    document.body.setAttribute('data-share', SH.template);
    post({ type: 'share-ready', template: SH.template, color: SH.color, photoId: SH.photoId || null });
  } catch (e) {
    showMsg('The preview could not be made: ' + ((e && e.message) || e));
  } finally {
    if (token === previewToken) $('shareBusy').hidden = true;
  }
}

/** The template as a PNG at full size; stickers keep their transparent background. */
async function sharePng(me){
  var A = await shareAssets(true), cv = document.createElement('canvas');
  cv.width = A.tpl.w; cv.height = A.tpl.h;
  drawTemplate(cv.getContext('2d'), A.tpl.w, A.tpl.h, 1, A, false);
  if (me.cancelled) throw new Error('cancelled');
  var blob = await new Promise(function(resolve){ cv.toBlob(resolve, 'image/png'); });
  if (!blob) throw new Error('The image could not be made.');
  await sendBytes(new Uint8Array(await blob.arrayBuffer()), { mime: 'image/png', ext: 'png', kind: 'image', width: A.tpl.w, height: A.tpl.h });
}

/**
 * The template as an animated GIF at half size: the route draws itself and the numbers count up, then it holds.
 * One palette from the finished picture; map templates only store the pixels that changed (transparent elsewhere),
 * stickers store whole frames with a transparent background.
 */
async function shareGif(me){
  var lib;
  try { lib = await import(C.gifencJs); } catch (e) { throw new Error('The GIF tools could not load. Check your internet connection.'); }
  var A = await shareAssets(true), W = Math.round(A.tpl.w / 2), H = Math.round(A.tpl.h / 2);
  var FPS = 15, DRAW = 3.4, HOLD = 1.6, frames = Math.round((DRAW + HOLD) * FPS), delay = Math.round(1000 / FPS);
  var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  var ctx = cv.getContext('2d', { willReadFrequently: true });
  drawTemplate(ctx, W, H, 1, A, true);
  var done = ctx.getImageData(0, 0, W, H).data, gif = lib.GIFEncoder(), prev = null, pal, ti;
  if (A.tpl.transparent) {
    pal = lib.quantize(done, 256, { format: 'rgba4444', oneBitAlpha: true });
    ti = pal.findIndex(function(c){ return c[3] === 0; });
    if (ti < 0) { if (pal.length >= 256) pal.pop(); pal.push([0, 0, 0, 0]); ti = pal.length - 1; }
  } else {
    pal = lib.quantize(done, 255, { format: 'rgb565' }); ti = pal.length;
  }
  for (var q = 0; q < frames; q++) {
    if (me.cancelled) throw new Error('cancelled');
    var t = q / FPS, f = t >= DRAW ? 1 : ease(t / DRAW);
    drawTemplate(ctx, W, H, f, A, true);
    var data = ctx.getImageData(0, 0, W, H).data;
    if (A.tpl.transparent) {
      gif.writeFrame(lib.applyPalette(data, pal, 'rgba4444'), W, H, { palette: q === 0 ? pal : undefined, delay: delay, transparent: true, transparentIndex: ti, dispose: 2 });
    } else {
      var idx = lib.applyPalette(data, pal, 'rgb565');
      if (!prev) gif.writeFrame(idx, W, H, { palette: pal.concat([[0, 0, 0]]), delay: delay });
      else {
        var out = new Uint8Array(idx.length);
        for (var p = 0; p < idx.length; p++) out[p] = idx[p] === prev[p] ? ti : idx[p];
        gif.writeFrame(out, W, H, { delay: delay, transparent: true, transparentIndex: ti, dispose: 1 });
      }
      prev = idx;
    }
    if (q % 3 === 0) post({ type: 'export-progress', value: 0.95 * q / frames });
    await sleep(0);
  }
  gif.finish();
  await sendBytes(gif.bytes(), { mime: 'image/gif', ext: 'gif', kind: 'gif', width: W, height: H, seconds: frames / FPS });
}

if (SH) {
  document.body.className += ' share';
  showPreview();
}
`;
