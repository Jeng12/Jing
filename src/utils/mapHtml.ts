import { TrackPoint } from '../types/tracker';
import colors from '../theme/colors';
import { CORE_JS } from './mapPage/core';
import { PLAYER_JS } from './mapPage/player';
import { VIDEO_JS } from './mapPage/video';
import { SHARE_JS } from './mapPage/share';
import { COMMANDS_JS } from './mapPage/commands';

// A self-contained page that draws and animates a route with MapLibre GL JS: OpenFreeMap tiles (free, no API
// key) or satellite imagery, photos that pop up where they were taken, and a video export of the flyby
// (rendered frame by frame, encoded with WebCodecs). It runs inside a WebView on Android and an iframe on web.

export const MAPLIBRE_VERSION = '5.24.1';
export const MAPLIBRE_JS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.js`;
export const MAPLIBRE_CSS = `https://unpkg.com/maplibre-gl@${MAPLIBRE_VERSION}/dist/maplibre-gl.css`;
/** Put the encoded frames into an MP4 (H.264) or WebM (VP9/VP8) file; loaded only when a video is made. */
export const MP4_MUXER_JS = 'https://unpkg.com/mp4-muxer@5.2.2/build/mp4-muxer.js';
export const WEBM_MUXER_JS = 'https://unpkg.com/webm-muxer@5.1.4/build/webm-muxer.js';
/** GIF encoder (palette, LZW), imported only when a GIF is made. */
export const GIFENC_JS = 'https://unpkg.com/gifenc@1.0.3/dist/gifenc.esm.js';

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

/** One number on a share image, e.g. { key: 'distance', label: 'Distance', value: '4.95', unit: 'km' }. */
export interface ShareFact {
  key: 'distance' | 'pace' | 'speed' | 'time' | 'elevation' | 'heart' | 'calories';
  label: string;
  value: string;
  unit: string;
}

/** Title and totals for the exported video and the share images. */
export interface VideoInfo {
  title: string;
  subtitle: string;
  /** Big number on the last card, e.g. "4.95 km". */
  headline: string;
  stats: { label: string; value: string }[];
  facts: ShareFact[];
  /** Raw totals, so GIF numbers can count up. */
  totals: { distanceM?: number; durationSec: number; elevationM?: number; calories?: number };
}

/** Share images: Strava-style templates. Map ones use the map style; stickers have a transparent background. */
export type ShareTemplate = 'story' | 'post' | 'photo' | 'route' | 'stats' | 'routeStats' | 'chart';
export type ShareColor = 'white' | 'black' | 'color';
export interface ShareOptions {
  template: ShareTemplate;
  color: ShareColor;
  /** Background photo for the 'photo' template. */
  photoId?: string | null;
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
  /** Share mode: the page shows a template preview instead of the interactive map. */
  share?: ShareOptions;
}

/** Commands from the app to the page. */
export type MapCommand =
  | { type: 'export'; width: number; height: number; fps: number }
  | { type: 'cancel-export' }
  | ({ type: 'share-set' } & Partial<ShareOptions>)
  | { type: 'share-export'; format: 'png' | 'gif' };

/** A finished file from the page: what it is, its size and (for video and GIF) its length. */
export interface ExportFileInfo {
  mime: string;
  ext: string;
  kind: 'video' | 'image' | 'gif';
  width: number;
  height: number;
  size: number;
  count: number;
  seconds: number;
}

/** Messages from the page to the app: export progress and data, and when a share preview is drawn. */
export type MapMessage =
  | { type: 'export-progress'; value: number }
  | ({ type: 'export-file' } & ExportFileInfo)
  | { type: 'export-chunk'; index: number; count: number; data: string }
  | ({ type: 'export-done' } & ExportFileInfo)
  | { type: 'export-error'; message: string }
  | { type: 'export-cancelled' }
  | { type: 'share-ready'; template: ShareTemplate; color: ShareColor; photoId: string | null };

/**
 * What makes the page reload: all options, with photos by id and place instead of their (large) images. The share
 * template and colour are left out: they change through 'share-set' without reloading the map.
 */
export function routeMapKey(options: RouteMapOptions): string {
  return JSON.stringify({ ...options, share: options.share ? true : undefined, photos: options.photos?.map(p => [p.id, p.at, p.src.length]) });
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
    share: o.share ?? null,
    gifencJs: GIFENC_JS,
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
<div id="shareView"><canvas id="shareCanvas"></canvas><div id="shareBusy" hidden><div class="spin"></div></div></div>
<div id="exporting" hidden><div class="spin"></div><p>Making your video&hellip;</p></div>
<div id="msg" class="panel" hidden></div>
<script>window.ROUTE_CONFIG = ${json};</script>
<script>(function(){
${CORE_JS}${PLAYER_JS}${VIDEO_JS}${SHARE_JS}${COMMANDS_JS}})();</script>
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
#shareView{display:none}
body.share #shareView{display:flex;position:fixed;inset:0;z-index:5;background:#0E0E20;align-items:center;justify-content:center;padding:12px;box-sizing:border-box}
body.share #hud,body.share #controls,body.share #legend,body.share #photoPop{display:none}
body.share #map{position:absolute;left:0;top:0;width:540px;height:960px}
body.share #msg{z-index:7}
#shareCanvas{max-width:100%;max-height:100%;border-radius:6px;box-shadow:0 6px 24px rgba(0,0,0,.45)}
#shareCanvas.checker{background-color:#2A2A40;background-image:linear-gradient(45deg,#3A3A55 25%,transparent 25%),linear-gradient(-45deg,#3A3A55 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#3A3A55 75%),linear-gradient(-45deg,transparent 75%,#3A3A55 75%);background-size:24px 24px;background-position:0 0,0 12px,12px -12px,-12px 0}
#shareBusy{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(14,14,32,.55)}
#shareBusy[hidden]{display:none}
`;

