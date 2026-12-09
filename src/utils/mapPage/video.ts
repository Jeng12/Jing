// Part of the map page script (see mapHtml.ts): Video export: the flyby rendered frame by frame and encoded with WebCodecs; canvas drawing helpers shared with share.ts.
// ES2017, no template literals or backslashes: it is embedded in a template string.

export const VIDEO_JS = `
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

/** Sends a finished file to the app in base64 chunks (a few hundred KB each), then 'export-done'. */
async function sendBytes(bytes, info){
  var CH = 393216, count = Math.ceil(bytes.length / CH);
  var head = Object.assign({ size: bytes.length, count: count, seconds: 0 }, info);
  post(Object.assign({ type: 'export-file' }, head));
  for (var c = 0; c < count; c++) {
    if (job && job.cancelled) throw new Error('cancelled');
    var part = bytes.subarray(c * CH, Math.min(bytes.length, (c + 1) * CH)), bin = '';
    for (var q = 0; q < part.length; q += 8192) bin += String.fromCharCode.apply(null, part.subarray(q, q + 8192));
    post({ type: 'export-chunk', index: c, count: count, data: btoa(bin) });
    await sleep(4);
  }
  post(Object.assign({ type: 'export-done' }, head));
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
    await sendBytes(new Uint8Array(target.buffer), { mime: enc.mux === 'mp4' ? 'video/mp4' : 'video/webm', ext: enc.mux, kind: 'video', width: W, height: H, seconds: frames / fps });
  } finally {
    try { encoder.close(); } catch (e) {}
    mapEl.style.width = ''; mapEl.style.height = '';
    map.setPixelRatio(ratio); map.resize();
    progress = 1; revealAll = true; render(); overview(false);
  }
}

`;
