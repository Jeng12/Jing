// Part of the map page script (see mapHtml.ts): commands from the app (window.__jing.command on Android,
// postMessage on web) and the test hook window.__route. Runs last.
// ES2017, no template literals or backslashes: it is embedded in a template string.

export const COMMANDS_JS = `
/** Runs one export at a time (video, PNG or GIF), after any map snapshot in progress. */
function runJob(task){
  if (job) { post({ type: 'export-error', message: 'Another export is still running.' }); return; }
  var me = job = { cancelled: false };
  exclusive(function(){ return task(me); }).then(function(){ job = null; }, function(err){
    job = null;
    post(me.cancelled ? { type: 'export-cancelled' } : { type: 'export-error', message: String((err && err.message) || err) });
  });
}
function onCommand(cmd){
  if (!cmd || typeof cmd !== 'object') return;
  if (cmd.type === 'cancel-export') { if (job) job.cancelled = true; return; }
  if (cmd.type === 'export') {
    if (!mapReady) { post({ type: 'export-error', message: 'The map is still loading. Try again in a moment.' }); return; }
    runJob(function(me){ return makeVideo(cmd.width || 720, cmd.height || 1280, cmd.fps || 30, me); });
    return;
  }
  if (!SH) return;
  if (cmd.type === 'share-set') {
    if (cmd.template && TEMPLATES[cmd.template]) SH.template = cmd.template;
    if (cmd.color) SH.color = cmd.color;
    if (cmd.photoId !== undefined) SH.photoId = cmd.photoId;
    showPreview();
    return;
  }
  if (cmd.type === 'share-export') runJob(cmd.format === 'gif' ? shareGif : sharePng);
}
function onMessage(e){
  var d = e && e.data;
  if (typeof d === 'string') { try { d = JSON.parse(d); } catch (err) { return; } }
  if (d && d.jing) onCommand(d);
}
window.addEventListener('message', onMessage);
document.addEventListener('message', onMessage);
window.__jing = { command: onCommand };
window.__route = { get progress(){ return progress; }, get playing(){ return playing; }, get photo(){ return openPh ? openPh.id : null }, get exporting(){ return !!job; }, get template(){ return SH ? SH.template : null; }, total: total, duration: duration, photos: PH.length };
`;
