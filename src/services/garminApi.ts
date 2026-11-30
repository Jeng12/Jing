// Garmin Connect Personal API: the user's own Garmin activities, read with a personal API key that they
// create in Garmin Connect (Settings → Personal API Key). Read-only, personal use.
//
// Flow: key → POST token endpoint with "Authorization: ApiKey <key>" → access token (valid 24 h, no refresh
// token) → "Authorization: Bearer <token>" on each call. The token is kept in memory and requested again
// when it expires or a call answers 401. Neither the key nor the token is ever put in an error message.

export const GARMIN_KEY_PAGE = 'https://connect.garmin.com/app/settings/personalApiToken';

const BASE_URL = 'https://personal.connectapi.garmin.com';
const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token';
const ACTIVITIES_PATH = '/activitylist-service/activities/search/activities';
const FILE_PATH = '/download-service/files/activity/';
/** A little under the documented 24 hours, for when the answer does not say. */
const TOKEN_TTL_MS = 23 * 60 * 60 * 1000;
const TIMEOUT_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

export type GarminErrorKind = 'key' | 'network' | 'limit' | 'server' | 'format';

export class GarminError extends Error {
  constructor(
    public kind: GarminErrorKind,
    message: string,
    /** Technical details shown under the message: HTTP status, path, Garmin's answer. */
    public detail?: string,
  ) {
    super(message);
  }
}

export interface GarminActivity {
  id: string;
  name?: string;
  /** Garmin's activity type, e.g. "running", "trail_running", "strength_training". */
  typeKey: string;
  startedAt: string; // ISO, UTC
  durationSec: number;
  distanceM?: number;
  calories?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  elevationGainM?: number;
  /** Seconds below zone 1, then in zones 1–5 (Jing's layout), when Garmin gives them. */
  zoneSeconds?: number[];
  /** Whether the activity has a GPS track; undefined when Garmin's list does not say. */
  hasGps?: boolean;
}

let cached: { key: string; token: string; expiresAt: number } | null = null;
let pending: { key: string; promise: Promise<string> } | null = null;

/** A key or token is printable ASCII without spaces; anything else would break the header. */
const headerSafe = (s: string) => /^[\x21-\x7e]+$/.test(s);

function scrub(text: string, ...secrets: (string | undefined)[]): string {
  return secrets.reduce<string>((t, s) => (s ? t.split(s).join('***') : t), text);
}

function preview(text: string, ...secrets: (string | undefined)[]): string {
  const clean = scrub(text, ...secrets).replace(/\s+/g, ' ').trim();
  return clean.length > 200 ? `${clean.slice(0, 200)}…` : clean;
}

async function send(url: string, init: RequestInit, secret: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (e) {
    const text = e instanceof Error ? e.message : String(e);
    throw new GarminError(
      'network',
      controller.signal.aborted
        ? 'Garmin Connect did not answer in time. Try again.'
        : 'Could not reach Garmin Connect. Check the internet connection and try again.',
      preview(text, secret),
    );
  } finally {
    clearTimeout(timer);
  }
}

async function requestToken(key: string): Promise<string> {
  if (!key || !headerSafe(key)) {
    throw new GarminError('key', 'This does not look like a Garmin key: it is empty or has spaces or line breaks. Copy the key again.');
  }
  const resp = await send(BASE_URL + TOKEN_PATH, { method: 'POST', headers: { Authorization: `ApiKey ${key}`, Accept: '*/*' } }, key);
  const text = (await resp.text().catch(() => '')).trim();
  if (resp.status === 401 || resp.status === 403) {
    throw new GarminError(
      'key',
      'Garmin did not accept this key. It may be mistyped, expired or deleted: create a new key in Garmin Connect and paste it here.',
      `HTTP ${resp.status} · token`,
    );
  }
  if (resp.status === 429) throw new GarminError('limit', 'Garmin is limiting requests right now. Wait a few minutes and try again.', 'HTTP 429 · token');
  if (!resp.ok) {
    throw new GarminError('server', `Garmin's sign-in service answered with an error (HTTP ${resp.status}). Try again later.`, `HTTP ${resp.status} · token · ${preview(text, key)}`);
  }

  // The token comes as plain text (sometimes quoted) or as JSON, depending on the server version.
  let token: string | undefined;
  let ttlMs = TOKEN_TTL_MS;
  if (text.startsWith('{')) {
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new GarminError('format', 'Garmin answered, but not with an access token.', 'token answer is not valid JSON');
    }
    const found = ['access_token', 'accessToken', 'token'].map(n => json[n]).find(v => typeof v === 'string' && v.trim());
    token = typeof found === 'string' ? found.trim() : undefined;
    const expiresIn = Number(json.expires_in ?? json.expiresIn);
    if (Number.isFinite(expiresIn) && expiresIn > 120) ttlMs = (expiresIn - 60) * 1000;
    if (!token) throw new GarminError('format', 'Garmin answered, but not with an access token.', `token answer fields: ${Object.keys(json).join(' ')}`);
  } else {
    token = text.replace(/^"|"$/g, '');
  }
  if (!token || !headerSafe(token)) throw new GarminError('format', 'Garmin answered, but not with an access token.', 'token answer is empty or not a token');
  cached = { key, token, expiresAt: Date.now() + ttlMs };
  return token;
}

/** The cached token for this key, or a new one; parallel calls share one token request. */
function accessToken(key: string): Promise<string> {
  if (cached && cached.key === key && Date.now() < cached.expiresAt) return Promise.resolve(cached.token);
  if (!pending || pending.key !== key) {
    const promise = requestToken(key).finally(() => {
      if (pending?.promise === promise) pending = null;
    });
    pending = { key, promise };
  }
  return pending.promise;
}

function queryString(query: Record<string, string | undefined>): string {
  const parts = Object.entries(query)
    .filter((entry): entry is [string, string] => !!entry[1])
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

async function get(key: string, path: string, query: Record<string, string | undefined>, accept: string): Promise<Response> {
  const url = BASE_URL + path + queryString(query);
  let token = '';
  const call = async (type: string) => {
    token = await accessToken(key);
    return send(url, { headers: { Authorization: `Bearer ${token}`, Accept: type } }, token);
  };
  let resp = await call(accept);
  if (resp.status === 401) {
    cached = null; // expired or revoked token: ask for a new one once
    resp = await call(accept);
  }
  if (resp.status === 406 && accept !== '*/*') resp = await call('*/*');
  if (resp.ok) return resp;

  const body = preview(await resp.text().catch(() => ''), key, token);
  const detail = `HTTP ${resp.status} · ${path}${body ? ` · ${body}` : ''}`;
  if (resp.status === 401 || resp.status === 403) {
    throw new GarminError('key', 'Garmin refused access with this key. It may have expired: create a new key in Garmin Connect.', detail);
  }
  if (resp.status === 429) throw new GarminError('limit', 'Garmin is limiting requests right now. Wait a few minutes and try again.', detail);
  if (resp.status === 404) throw new GarminError('server', 'Garmin could not find this. It may have been deleted in Garmin Connect.', detail);
  throw new GarminError('server', `Garmin Connect answered with an error (HTTP ${resp.status}). Try again later.`, detail);
}

/** Checks a key by asking Garmin for an access token with it. Throws a GarminError with the reason. */
export async function testGarminKey(key: string): Promise<void> {
  cached = null;
  await accessToken(key.trim());
}

/** Forgets the access token, e.g. when the key is removed. */
export function forgetGarminToken(): void {
  cached = null;
  pending = null;
}

/** yyyy-MM-dd in the phone's time zone. */
function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const positive = (v: unknown): number | undefined => {
  const n = num(v);
  return n !== undefined && n > 0 ? n : undefined;
};
const rounded = (v: unknown): number | undefined => {
  const n = positive(v);
  return n === undefined ? undefined : Math.round(n);
};

/** Garmin writes times as "yyyy-MM-dd HH:mm:ss": startTimeGMT is UTC, startTimeLocal is the watch's time zone. */
function startOf(a: Record<string, unknown>): string | undefined {
  if (typeof a.startTimeGMT === 'string' && /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d/.test(a.startTimeGMT)) {
    const d = new Date(`${a.startTimeGMT.trim().replace(' ', 'T')}Z`);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  const begin = num(a.beginTimestamp);
  if (begin) return new Date(begin).toISOString();
  if (typeof a.startTimeLocal === 'string') {
    const d = new Date(a.startTimeLocal.trim().replace(' ', 'T'));
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return undefined;
}

function toActivity(raw: unknown): GarminActivity | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const id = typeof a.activityId === 'number' || typeof a.activityId === 'string' ? String(a.activityId) : '';
  const startedAt = startOf(a);
  if (!id || !startedAt) return null;
  const type = a.activityType as { typeKey?: unknown } | undefined;
  const zones = [1, 2, 3, 4, 5].map(n => num(a[`hrTimeInZone_${n}`]));
  return {
    id,
    name: typeof a.activityName === 'string' && a.activityName.trim() ? a.activityName.trim() : undefined,
    typeKey: typeof type?.typeKey === 'string' ? type.typeKey : '',
    startedAt,
    durationSec: Math.round(positive(a.duration) ?? positive(a.movingDuration) ?? positive(a.elapsedDuration) ?? 0),
    distanceM: rounded(a.distance),
    calories: rounded(a.calories),
    avgHeartRate: rounded(a.averageHR),
    maxHeartRate: rounded(a.maxHR),
    elevationGainM: rounded(a.elevationGain),
    zoneSeconds: zones.some(z => z !== undefined) ? [0, ...zones.map(z => Math.round(z ?? 0))] : undefined,
    hasGps:
      typeof a.hasPolyline === 'boolean'
        ? a.hasPolyline
        : num(a.startLatitude) !== undefined && num(a.startLongitude) !== undefined
          ? true
          : undefined,
  };
}

/** The user's Garmin activities of the last `days` days, newest first. */
export async function listGarminActivities(key: string, days = 30): Promise<GarminActivity[]> {
  const now = new Date();
  const resp = await get(
    key,
    ACTIVITIES_PATH,
    {
      start: '0',
      limit: '100',
      startDate: localDate(new Date(now.getTime() - days * DAY_MS)),
      endDate: localDate(new Date(now.getTime() + DAY_MS)), // tomorrow, in case the end date is exclusive
    },
    'application/json',
  );
  const text = await resp.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new GarminError('format', 'Garmin answered in a format Jing does not understand.', `activity list is not JSON · ${preview(text, key)}`);
  }
  let list: unknown[] | undefined = Array.isArray(json) ? json : undefined;
  if (!list && json && typeof json === 'object') {
    const o = json as Record<string, unknown>;
    list = ['activityList', 'activities', 'items', 'data'].map(k => o[k]).find(Array.isArray) as unknown[] | undefined;
    if (!list) throw new GarminError('format', 'Garmin answered in a format Jing does not understand.', `activity list fields: ${Object.keys(o).join(' ')}`);
  }
  return (list ?? [])
    .map(toActivity)
    .filter((a): a is GarminActivity => !!a)
    .sort((x, y) => y.startedAt.localeCompare(x.startedAt));
}

/** The activity's original file from the watch: a FIT file, or a zip with the FIT file inside. */
export async function downloadGarminActivityFile(key: string, id: string): Promise<{ name: string; bytes: Uint8Array }> {
  const resp = await get(key, FILE_PATH + encodeURIComponent(id), {}, '*/*');
  const bytes = new Uint8Array(await resp.arrayBuffer());
  if (bytes.length < 12) throw new GarminError('format', 'Garmin sent an empty file for this activity.', `${bytes.length} bytes · ${FILE_PATH}${id}`);
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
  return { name: `${id}.${zip ? 'zip' : 'fit'}`, bytes };
}
