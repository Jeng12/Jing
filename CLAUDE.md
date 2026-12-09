# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

**Jing** is a React Native (Expo) health tracking app with a dark theme. It tracks daily health (steps, sleep, exercise, water, mood), learning sessions and heart rate, records workouts in Sport mode (timer, GPS distance and pace, live heart rate and zones), imports Garmin activities (automatically from Garmin Connect with the user's Personal API key, or from Health Connect or GPX/TCX/FIT files), shows routes on an animated map (dark, light, streets or satellite) with a Strava-style flyby in which the workout's photos pop up where they were taken, exports the flyby as an MP4 video, makes Strava-style share images (map story, map card, photo card, and route/stats/chart stickers with a transparent background) as PNG or animated GIF, lets workouts be edited and trimmed, shows week-over-week trends, sends a daily summary notification, and has an AI Coach (Gemini or Claude, chosen with the user's API key) that analyses the last two weeks, single workouts, and answers questions. It reads Garmin watch data on Android two ways: synced data through Health Connect, and live heart rate over Bluetooth. Sign-in is a local mock and there is no backend: all data stays on the device, except the data summary sent to Gemini or Claude when the user runs the AI Coach with their own API key. Garmin Connect is only read, with the user's own Personal API key.

## Commands

```bash
npm install          # install dependencies (versions are pinned to Expo SDK 54 — add packages with `npx expo install`)
npm start            # start Expo dev server
npm run android      # run on Android
npm run ios          # run on iOS (macOS only)
npm run web          # run in browser
npm run typecheck    # run TypeScript type check (tsc --noEmit)
```

Health Connect and Bluetooth need native code, so watch features do not run in Expo Go or on web. Build an APK with `npx expo run:android`, or use the **Build Android app** GitHub Action (`.github/workflows/android-build.yml`), which uploads `jing-android-apk` as a run artifact.

If the web dev server keeps serving old code after edits, restart it with `npx expo start --web --clear`.

## Tech Stack

- **Expo SDK** ~54.0.33
- **React** 19.1.0 / **React Native** 0.81.5
- **TypeScript** 6.0.3 (strict mode, path alias `@/*` → `./src/*`)
- **React Navigation** 7.x — `@react-navigation/native-stack`, `@react-navigation/bottom-tabs`
- **react-native-svg** (rings, sparkline), **@expo/vector-icons** (Ionicons)
- **react-native-health-connect** (Garmin data via Health Connect), **react-native-ble-plx** (live heart rate)
- **expo-location** (workout GPS, foreground only), **expo-keep-awake** (screen stays on during a workout)
- **Route map**: MapLibre GL JS (pinned `5.24.1`, loaded from unpkg) + OpenFreeMap styles (no API key), Esri World Imagery for satellite, inside **react-native-webview** (iframe on web)
- **Video export**: WebCodecs `VideoEncoder` in the map page + **mp4-muxer** `5.2.2` / **webm-muxer** `5.1.4` (unpkg, loaded on demand); **expo-sharing**, **expo-media-library** (save to gallery), **expo-keep-awake**
- **Share images**: 2D canvas in the map page; GIFs with **gifenc** `1.0.3` (ESM from unpkg, `import()` on demand)
- **Photos**: **expo-image-picker** (gallery, EXIF), **expo-image-manipulator** (resize to 1280 px)
- **Garmin Connect Personal API** (`personal.connectapi.garmin.com`, the user's own key) over `fetch`
- **Imports**: **@garmin/fitsdk** (FIT), **fflate** (Garmin "Export Original" zip), **expo-document-picker** + **expo-file-system**; **@react-native-community/slider** for trimming
- **AI Coach**: **Gemini API** (`gemini-3.8-flash`, falling back to `gemini-flash-latest`) or **Claude API** (`claude-opus-5-5`), both over `fetch` — the Anthropic TypeScript SDK states React Native is not supported; **expo-secure-store** holds the user's API key
- **expo-notifications**, **@react-native-async-storage/async-storage**
- **New Architecture** enabled (app.json)

## Project Structure

```
App.tsx              # providers + navigation: auth stack or signed-in app, tab bar
app.json             # Expo config (name: Jing, portrait, dark, health/BLE permissions via plugins)
src/
  types/
    navigation.ts    # param lists + AuthScreenProps / AppScreenProps / TabScreenProps helpers
    tracker.ts       # LearningSession, HealthLog, WatchDay, TrackerGoals, TrackerData, Workout, TrackPoint, SportKey, WatchDiagnostics, MetricKey
  theme/colors.ts    # all colors, including one accent per metric and heart-rate zone colors
  store/
    SessionContext.tsx        # mock sign-in + profile (AsyncStorage 'jing.session.v1')
    TrackerContext.tsx        # logs, goals, watch data, reminder (AsyncStorage 'jing.tracker.v1')
    LiveHeartRateContext.tsx  # Bluetooth scan/connect state, live bpm, session stats, zones
    WorkoutContext.tsx        # active workout (timer, pauses, GPS, heart rate, full track) and the unsaved draft + draftTrack
    GarminSyncContext.tsx     # Garmin key, one-at-a-time imports, automatic check for new activities (AsyncStorage 'jing.garminSync.v1')
    useMapPrefs.ts            # remembered map style and route colouring
    useWorkoutTrack.ts        # a saved workout (or the draft) and its full track
    useMapExport.ts           # runs an export in the map page: progress, file chunks, share / save to gallery
    usePhotoSources.ts        # a workout's photos as data: URIs for the map page
  services/
    healthConnect.android.ts  # reads Garmin data from Health Connect + diagnostics
    healthConnect.ts          # no-op fallback (iOS/web), same exports
    liveHeartRate.android.ts  # BLE Heart Rate service client (react-native-ble-plx)
    liveHeartRate.ts          # no-op fallback (iOS/web), same exports + shared types
    notifications.ts          # daily summary notification (local only)
    ai.ts                     # askAI(credentials, request) routes to Gemini or Claude; describeAiError
    aiTypes.ts                # ChatTurn, AiError, AiCredentials, detectProvider (key prefix guess), shared POST with timeout + retries
    gemini.ts                 # Gemini generateContent client: model fallback, JSON schema, safety/finish checks, thought parts filtered
    claude.ts                 # Claude Messages API client: refusal fallbacks, structured outputs, stop_reason checks
    coach.ts                  # AI Coach: data summary, system prompt, report schema + validation, analyze/ask functions
    trackStore.ts             # full GPS tracks, one AsyncStorage key per workout ('jing.track.<id>')
    garminApi.ts              # Garmin Connect Personal API: key → token, activity list, FIT download
    importWorkout.ts          # imported file / Health Connect session / Garmin activity → Workout + compact track; findSameActivity, addRouteTo
    pickActivityFile.ts       # document picker + read bytes (pickActivityFile.web.ts for web)
    photoStore.ts             # resized photo copies in documents/photos/<workout>/ (photoStore.web.ts: data: URIs)
    exportFile.ts             # write exported chunks to a cache file, share, save to gallery (exportFile.web.ts: download)
    apiKeyStore.ts            # AI { provider, key } and the Garmin key in SecureStore (apiKeyStore.web.ts: localStorage); bare AI keys from older versions still load
  utils/
    trackerStats.ts  # pure stats: effectiveHealth, periodTotals, streak, dailyValue, buildSummary, ...
    metrics.ts       # METRICS table (label, unit, color, icon, goal) used by Trends
    heartRate.ts     # BLE packet parsing, base64 decode, heart-rate zones
    sports.ts        # SPORTS table (icon, GPS?, MET), calorie estimate, duration/distance/pace formatting
    geo.ts           # haversine distance, route thinning, route → SVG points
    track.ts         # track stats (distance, elevation, heart-rate zones), compactTrack, cropWorkout, workoutTitle
    activityImport.ts # GPX / TCX / FIT / zip readers, sportFromName, file fingerprint
    mapHtml.ts       # builds the self-contained map page (types, config, HTML/CSS); its script is assembled from mapPage/
    mapPage/         # page script parts in one IIFE: core (data, colours, style), player (replay, pop-ups), video (MP4 export + canvas helpers), share (templates, PNG, GIF), commands
    shareInfo.ts     # buildVideoInfo: title, facts and totals of a workout for the video and share images
    photoPlacement.ts # where a photo goes on the route: EXIF time, else GPS, else the end
    base64.ts        # fast base64 → Uint8Array for the video chunks
    textDecoderPolyfill.ts # UTF-8 TextDecoder for Hermes, needed by the FIT decoder
  components/        # AuthButton, AuthInput, ScreenHeader, Stepper, ProgressRing, BarChart, Sparkline, TrendCard, IconBadge, ChipRow, RouteMap (.web.tsx: iframe; ref.send + onMessage), RouteMapCard (Play flyby + Share), WorkoutPhotos, ExportSheet
  screens/
    auth/            # Root (welcome), Login, SignUp, Verification, ResetPassword, CreateNewPassword
    today/TodayScreen.tsx     # dashboard: rings, heart/sleep/water/mood tiles, quick water add
    sport/SportScreen.tsx         # Sport tab: sport picker, in-progress/unsaved banner, week totals, history
    sport/WorkoutScreen.tsx       # recording: timer, heart rate + zone, distance, pace/speed, calories, pause/finish
    sport/WorkoutSummaryScreen.tsx # results, route shape, heart-rate chart, zones; save/discard or delete
    sport/HeartRateScreen.tsx     # connect the watch's Broadcast Heart Rate, live bpm, zones
    sport/RoutePlaybackScreen.tsx # full-screen flyby (autoplay, 3D follow camera, photo pop-ups) + Share
    sport/ShareWorkoutScreen.tsx  # share styles with live preview; PNG, GIF or video
    sport/EditWorkoutScreen.tsx   # title, sport, notes, trim start/end, delete
    sport/ImportActivitiesScreen.tsx # Garmin Connect (API key), Garmin via Health Connect, GPX/TCX/FIT file import
    sport/GarminConnectSection.tsx   # key setup, automatic-import switch, activity list, Import / Add map / Import all new
    coach/CoachScreen.tsx         # API key setup, two-week analysis, chat with the coach
    trends/TrendsScreen.tsx   # 7-day chart per metric + all-metric comparison cards
    learn/LearnScreen.tsx     # add learning sessions, today's list, topics this week
    profile/                  # ProfileScreen, EditProfileScreen, GoalsScreen
    tracker/                  # LogHealthScreen, SummaryScreen, WatchScreen (pushed over the tabs)
```

## Architecture

### Navigation

`App.tsx` renders the auth stack or the signed-in app depending on `useSession().signedIn`:

```
AuthStack (NativeStack)       ← when signed out
  Root → Login | SignUp → Verification → (signup: signed in) | (reset: CreateNewPassword → Login)

AppStack (NativeStack)        ← when signed in
  Tabs (BottomTabs): Today | Sport | Trends | Learn | Profile
  LogHealth, Summary, Watch, Goals, EditProfile, HeartRate, Coach, Workout, WorkoutSummary,
  RoutePlayback, ShareWorkout, EditWorkout, ImportActivities   ← opened from any tab
```

Login and sign-up call `signIn()`; Profile's Log out calls `signOut()`. Type screens with `TabScreenProps<'Today'>`, `AppScreenProps<'Watch'>` or `AuthScreenProps<'Login'>` from `src/types/navigation.ts`. From a tab, open another tab with `navigation.navigate('Tabs', { screen: 'Sport' })`. Finishing a workout replaces `Workout` with `WorkoutSummary`, so Back returns to the tabs.

### Data and the Garmin watch

- **Manual data** (`TrackerData.health`, `sessions`) is entered in Log health, the Today water button and Learn.
- **Watch data** (`TrackerData.watch`, one `WatchDay` per date) comes from Health Connect, where Garmin Connect writes it after each watch sync. `readWatchDays` reads raw records, prefers records whose origin matches `/garmin/i` (so phone or other-app data is not double counted), and falls back to Health Connect aggregates when no Garmin records exist. It syncs 14 days on launch, on returning to the app, every minute while open, and on "Sync now".
- **Merging:** `effectiveHealth()` uses a manual value when one is entered, otherwise the watch value; for exercise, the larger of watch activities and Jing workouts (the same session is often on both). The streak counts days with something logged or recorded in Jing, not watch-only days.
- **Diagnostics:** `diagnoseWatch()` lists, per record type, how many records Health Connect has for the last 7 days and which apps wrote them. The Watch screen turns this into a plain-language reason when data is missing (e.g. "no data from Garmin Connect").
- **Live heart rate** does not go through Health Connect. The watch's *Broadcast Heart Rate* advertises the standard BLE Heart Rate service (0x180D / 0x2A37); `LiveHeartRateContext` scans, connects, parses packets with `parseHeartRateMeasurement`, keeps ~2 minutes of samples for the chart, and tracks min/avg/max and time in zones (zones from `goals.maxHeartRate`). It retries up to 3 times after an unexpected disconnect.

### Sport mode

- `WorkoutContext` holds one active workout. Moving time is computed from timestamps (`startedAt`, `pausedMs`, `pausedAt`), not a ticking counter, so it stays exact.
- GPS sports use `expo-location` `watchPositionAsync` while the app is open (no background location). Fixes worse than 30 m accuracy and jumps faster than 40 m/s are ignored; distance is not added while paused. The route is thinned to ≤400 points when saved.
- Heart rate comes from `LiveHeartRateContext` when the watch is broadcasting; each new sample adds to avg/max, zone seconds and a 10-second series for the summary chart.
- Calories are an estimate: MET (per sport, in `SPORTS`) × `goals.weightKg` × hours.
- **Finish** stores a `draft`; the summary screen saves it to `TrackerData.workouts` or discards it. If the user leaves without choosing, the Sport tab shows an "Unsaved" banner.

### Imports, routes and editing

- **Tracks** are `TrackPoint` tuples `[seconds from start, lat, lon, hr|null, altitude|null]`, stored per workout by `trackStore` (kept out of `jing.tracker.v1`, which would otherwise outgrow Android's AsyncStorage row limit). `compactTrack` rounds (~1 m) and thins to ≤1500 points; `Workout.hasTrack` says one exists; `Workout.route` (≤400 [lat, lon]) stays as a lightweight outline for older code and the AI Coach.
- **Garmin Connect Personal API** (`garminApi.ts`, best source): the user creates a key at connect.garmin.com/app/settings/personalApiToken (shown once, lasts 30 days to 1 year) and pastes it in Import. `POST /personalapitoken-service/personal-api/personal-api-key/token` with `Authorization: ApiKey <key>` returns an access token (plain text or JSON; 24 h, no refresh token), cached in memory and requested again on expiry or a 401. With `Authorization: Bearer <token>`: `GET /activitylist-service/activities/search/activities` (`start`, `limit`, `startDate`, `endDate`; a bare array or an object holding the list) and `GET /download-service/files/activity/{id}` (the original FIT, sometimes zipped). Endpoints follow Garmin's Personal API Swagger as used by its client tools; the developer site was not reachable from the build sandbox, so errors show HTTP status and path for checking on the phone. `fetchGarminWorkout` turns the FIT into a workout with the full track; activities without GPS (`hasPolyline: false`, or a FIT without positions) come from the summary (duration, distance, calories, HR, `hrTimeInZone_1..5`). `externalId` is `gc:<activityId>`.
- **Automatic Garmin import** (`GarminSyncContext`, mounted inside `TrackerProvider`): once the tracker data has loaded and the user is signed in, it checks on launch, when the app returns to the foreground and every 15 minutes while active (automatic checks less than 2 minutes apart are skipped; the refresh buttons always check). A check lists the last 7 days, or back to the last successful check (max 30), and imports oldest first. Every import, automatic or from the Import screen, goes through `importActivity`, which runs one at a time and looks for the workout again after the download, so nothing is imported twice. Handled activity ids are kept in `seen`, so a workout the user deletes is not imported again automatically (the Import screen shows it as "Removed from Jing" with its own Import button). The switch (`auto`, on by default) and the last result are stored in `jing.garminSync.v1`; the Sport tab shows the status with a refresh button, and sorts recent workouts by start time.
- **Garmin via Health Connect** (`listWatchSessions` / `importWatchSession`): exercise sessions of the last 30 days, Garmin first. Routes come from the record when shared, otherwise `requestExerciseRoute` asks the user per session; Garmin often doesn't share routes at all, so the import screen also offers files. Heart rate during the session, `Distance` and `ActiveCaloriesBurned` aggregates fill the stats (two extra read permissions). The library's typings say the route result type is a number, but Android sends `"DATA"` / `"NO_DATA"` / `"CONSENT_REQUIRED"`; `routeState` accepts both. `externalId` (`hc:<record id>` / file fingerprint) and `findSameActivity` (start within 3 min) prevent duplicates.
- **Adding a map later**: a workout without a route shows "Add map from a file" on its summary, and the import screen offers "Add map" for a Health Connect session already imported without one, or merges a file into the matching workout. `addRouteTo` keeps the workout's id, title, notes, sport and stats and adds the track, route and elevation.
- **Files**: `parseActivityFile` reads GPX (Garmin's `TrackPointExtension` hr), TCX (lap totals for distance, calories, time) and FIT (`@garmin/fitsdk`, semicircles → degrees, session totals); a `.zip` is unpacked first. Times are seconds from the first point; files without timestamps get 1 s spacing.
- **Map** (`mapHtml.ts`): the route line uses `lineMetrics` + a `line-gradient` `step` expression on `line-progress`, rebuilt each frame up to the current position, so it draws itself and can be coloured by heart-rate zone, pace (≈30 s window, 10th–90th percentile ramp) or elevation. The camera follows with pitch 60 and a smoothed bearing to a point ~60 m ahead, or stays on the overview. Playback is 24 s for the whole route at 1× (2×, 4×), with a scrubber. Embedded maps use `cooperativeGestures` so the page still scrolls. On web the iframe is sandboxed (no access to the app's storage, where the web build keeps the API key), so the page installs an in-memory `localStorage` for MapLibre.
- **Satellite**: Esri World Imagery raster tiles (free for personal, non-commercial use with the attribution in `SATELLITE_ATTRIBUTION`, also drawn on exported videos), with the text-only symbol layers of OpenFreeMap's liberty style laid on top in white with a dark halo (`hybridStyle`); imagery alone if that style cannot load within 6 s.
- **Photos** (`Workout.photos`, `WorkoutPhotos` on the summary): picked with expo-image-picker (`exif: true`), resized to 1280 px JPEG and kept under `documents/photos/<workoutId>/` (`photoStore`). `placePhoto` uses the EXIF time (read in the phone's time zone, ±10 min around the workout), else the EXIF GPS position within 250 m of the route, else the end; a slider moves a photo along the route (`placedBy: 'manual'`). Trimming shifts and clamps photos; deleting a workout deletes its photos. The map page gets them as data: URIs (`usePhotoSources`; the WebView cannot read app files): round pins on the route (tap to open) and, during the flyby, the replay pauses at each photo (2.6 s at 1×) while it pops up.
- **Video export** (Share → Video): the app sends `{type:'export'}` (`RouteMapHandle.send`: `injectJavaScript` on Android, `postMessage` to the iframe on web). The page resizes the map to 360×640 CSS px at pixel ratio 2 (720×1280), then renders every frame of a fixed timeline (`buildPlan`: 1.8 s title over the whole route, 1.6 s zoom in, the 24 s flyby with a 2.8 s stop per photo, 1.6 s zoom out, 3.2 s totals card), waits for tiles (`settle`, ≤1.5 s per frame, 0.25 s after three misses in a row), composites the WebGL canvas (`preserveDrawingBuffer`, `fadeDuration: 0` in full screen) with pins, runner, stats panel, photo card, title/outro and attribution on a 2D canvas, and encodes it with `VideoEncoder` (H.264 Baseline/Main/High into MP4, else VP9/VP8 into WebM) at 4 Mbit/s. The file goes back to the app as base64 chunks (`export-file`, `export-chunk`, `export-done`), written to the cache with a `FileHandle`, then shared (expo-sharing) or saved to the gallery (expo-media-library, write-only: no permission on Android 13+). The screen stays awake while it runs; Cancel or leaving the screen stops it.
- **Share images** (`ShareWorkoutScreen`, from the summary map card or the flyby): the map page runs in share mode (`RouteMapOptions.share`), shows a preview canvas and keeps the map hidden for snapshots. Templates (`TEMPLATES` in `mapPage/share.ts`, 1080 px wide): `story` 1080×1920 and `post` 1080×1350 over a map snapshot (map resized to the template's area at pixel ratio 2, `cameraForBounds` with padding, Jing's route layers hidden), `photo` over a workout photo, and transparent stickers `route`, `stats`, `routeStats`, `chart` (elevation, else heart rate, else pace) in white, black or the sport colour. The route is drawn on the canvas (projected with `map.project`, or Web Mercator fitted to a box for stickers), in the colour mode with ~150 colour steps. Template, colour and photo change with `{type:'share-set'}` without reloading (`routeMapKey` leaves them out); the page answers `share-ready`. PNG: the full-size canvas via `toBlob` (alpha kept). GIF: half size, 15 fps, 3.4 s of drawing (numbers count up) + 1.6 s hold, one palette quantized from the last frame; map templates write only changed pixels (transparent index, dispose 1), stickers write whole frames with 1-bit transparency (dispose 2) and leave out shadows and half-transparent fills. Exports (video, PNG, GIF) run one at a time through `runJob`/`exclusive`, after any snapshot, and come back as `export-file` (mime, ext, kind, width, height) + chunks; `useMapExport` writes them and `ExportSheet` offers Share or Save to gallery.
- **Editing** (`EditWorkoutScreen`): title, sport, notes; trimming with `cropWorkout` moves `startedAt`, re-bases the track and recomputes distance, time, elevation, heart-rate stats and calories (scaled, or re-estimated from MET for Jing workouts), and clears the saved AI analysis.

### AI Coach

- The user picks the service (Gemini or Claude) when saving a key; `detectProvider` preselects it from the prefix (`AQ.` or `AIza` → Gemini, `sk-ant-` → Claude) but never blocks an unknown format, since Google changed its key format in 2026. `services/ai.ts` routes each request by the saved provider; `coach.ts` only calls `askAI` and stays provider-neutral. Replies are validated in `parseReport`, so a reply in the wrong shape becomes an error message rather than a broken screen.
- `services/gemini.ts` posts to `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent` with `x-goog-api-key`, `systemInstruction` and `contents` (assistant → `model` role); field names were checked against the public discovery document (`https://generativelanguage.googleapis.com/$discovery/rest?version=v1beta`, revision 20261113). Reports ask for JSON with `generationConfig.responseFormat.text` (`mimeType: APPLICATION_JSON` + `schema`); if a server rejects that, it falls back to the deprecated `responseMimeType` + `responseJsonSchema`, then to JSON described in the prompt. Models: the last working one, then `gemini-3.8-flash`, `gemini-flash-latest`, then the best stable Flash model from `GET /v1beta/models` for that key. A 401 `ACCESS_TOKEN_TYPE_UNSUPPORTED` is retried once with the key as `?key=`. `promptFeedback.blockReason` or a safety-type `finishReason` is a refusal; `MAX_TOKENS` is truncation; an "API key" 400 and 401/403 are auth errors. Errors carry `AiError.detail` (HTTP status · Google status · model), shown under the message; specific texts cover a disabled API and an unsupported location.
- **Test connection** (AI Coach, under the chat) sends a one-word request via `testConnection` and shows the model that answered or the exact error, with a Share button for sending the details.
- `services/claude.ts` posts to `https://api.anthropic.com/v1/messages` with `anthropic-version: 2026-10-21`, model `claude-opus-5-5`, `output_config.effort: "medium"`, and server-side refusal fallbacks (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`). It checks `stop_reason` (`refusal`, `max_tokens`) before reading text blocks. On web it adds `anthropic-dangerous-direct-browser-access`.
- Both clients share `postJson` in `aiTypes.ts` (120 s timeout, two retries for network errors, 429 and 5xx/529) and throw `AiError`; `describeAiError` in `ai.ts` turns its kind into user-facing text.
- `services/coach.ts` builds a compact JSON of the last 14 days (`buildDataContext`; unrecorded fields are left out) and has one system prompt. Reports use structured outputs (`output_config.format` JSON schema → `CoachReport`); the chat is plain text, and the first user turn carries the data so follow-ups keep it.
- Two-week reports are cached in AsyncStorage (`jing.coach.v1`); workout reports are saved on the workout (`Workout.coachReport`) so they are not requested twice. Nothing is sent until the user taps Analyse or Ask.

### Theme

All colors come from `src/theme/colors.ts` — import the `Colors` object, never use raw hex strings inline:

| Token | Usage |
|---|---|
| `background`, `card`, `cardRaised`, `ringTrack` | surfaces, ring/bar tracks |
| `primary` | buttons, active tab, links |
| `white`, `gray`, `placeholder`, `inputBorder` | text and inputs |
| `success`, `danger`, `overlay` | trend up/down, destructive actions, modal backdrop |
| `steps`, `heart`, `sleep`, `water`, `exercise`, `learning`, `mood` | one accent per metric — use the same one for its icon, ring and chart |
| `zone1`–`zone5` | heart-rate zones |

### Shared Components

- **`AuthButton`** — full-width primary pill button (`title`, `onPress`, `style?`).
- **`AuthInput`** — labelled text field; all `TextInputProps` plus `label`, `secureToggle`.
- **`ScreenHeader`** — back arrow + centered title for pushed screens.
- **`Stepper`** — label + −/+ number row (`step`, `min`, `max`, `format`).
- **`ProgressRing`** — one or more concentric SVG rings (`rings: { progress, color }[]`), children render in the center.
- **`BarChart`**, **`Sparkline`**, **`TrendCard`**, **`IconBadge`** — charts and metric cards.

## Conventions

- **No inline colors** — always use `Colors.*` from `src/theme/colors.ts`.
- **Type every navigation prop** with the helpers in `src/types/navigation.ts`; never use `any` or untyped `useNavigation()`.
- **StyleSheet.create** at the bottom of each file; inline style objects only for computed values (widths, per-metric colors).
- **Platform-specific services** use `name.android.ts` + a `name.ts` fallback with identical exports, so web/iOS keep compiling and rendering.
- **Mock auth only** — there is no API or auth service; forms navigate forward without checking credentials.
- **Portrait only** — locked in `app.json`.

## Known Gaps / Next Steps

1. **Real auth/backend** — sign-in is local only. The AI Coach uses the user's own API key from the phone, which suits a personal app; a published app should call the AI provider through its own server instead.
2. **iOS watch support** — Health Connect and BLE are wired for Android only (iOS would need HealthKit and BLE permission strings).
3. **Background workouts** — GPS only counts while Jing is open (the screen is kept on); recording with the screen locked would need a location foreground service.
4. **Real-time steps** — only heart rate is live; steps, sleep and activities arrive when Garmin Connect syncs to Health Connect. Truly live steps would need a Connect IQ watch app or Garmin's licensed Health SDK.
5. **GIF export** animates the route drawing on the overview, not the 3D flyby (a flyby GIF would be far too large); the flyby is the MP4. GIF transparency is 1-bit, so sticker GIFs have no soft shadows.
6. **Video export** needs WebCodecs in Android System WebView (Chromium 94+) and runs only while Jing is open; old WebViews get an "update Android System WebView" message. Long routes are always 24 s of flyby, so the video is about 35–40 s plus 2.8 s per photo.
7. **Garmin routes** come from the Garmin Connect Personal API (needs the user's key, which expires after at most a year) or from Health Connect when Garmin shares them; otherwise from a GPX/TCX/FIT export. Automatic import only runs while Jing is open (no background fetch or push from Garmin). Map tiles and MapLibre load from the internet (no offline maps).
8. **Notification text** is fixed when scheduled; it reflects data as of the last time the app was open.
9. **Unused auth assets** — the social sign-in buttons on the welcome screen do nothing.
