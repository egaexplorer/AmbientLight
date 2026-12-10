# Windows desktop handoff

Use the [project guide](PROJECT_GUIDE.md#where-to-start) to find the current docs, the [roadmap](ROADMAP.md) for
status and dates, and the [development guide](DEVELOPMENT.md#the-desktop-app) to set up and run Electron on Windows.

**Wireframes** of all 8 screens, clickable and commentable:
<https://claude.ai/artifact/9de8MxMAdW5DoCv6J7tHWN> (private, opened by its owner). The screens are Home, Find bulbs,
Bulbs, Tuning, Setup wizard, Diagnostics, About and the tray menu. For the revised Home, follow the [current desktop design](UI_DESIGN.md#current-windows-home).

## Decisions already made (don't reopen without a reason)

1. **Capture = the CLI's GDI helper** (32 ms per frame, 20 FPS, both measured), running in the Electron main process.
   `desktopCapturer` is unmeasured. It becomes a benchmark spike after Nov 26 and replaces GDI only if it wins.
   Neither works on Android, which will need Kotlin `MediaProjection`.
2. **Dark neutral gray UI, and the only color shown is the light itself**, because the window is captured while
   visible. "Minimize while syncing" is on by default; it becomes "hide" once the tray exists.
3. **Stack:** Electron, electron-vite, React, Tailwind and Vite. Versions are pinned in the
   [desktop package manifest](../apps/desktop/package.json). The renderer uses plain Tailwind components and
   the Windows system font Segoe UI.
4. **Process model:** the main process (`AppController` → `SyncSession` → GDI + UDP) does all the work. The sandboxed
   renderer only draws and talks through the typed `window.ambient` API (preload). It gets at most 10 frame views a
   second.
5. **Settings** live in `%APPDATA%\AmbientLight\ambientlight.config.json`, or the path in `AMBIENTLIGHT_CONFIG`. The
   first start copies the CLI's config. `saveConfigFile` writes only values that differ from the defaults.
6. **No `sharp` in the desktop app.** It isn't needed (it only serves the CLI's slow fallback); saving a PNG later
   uses Electron's `nativeImage`.
7. **Expected failures are values:** title lookups return `TitleError` codes, and the app words its own advice.
8. **Quitting always restores the bulbs:** `before-quit` waits for `AppController.shutdown()`.

## Code map

- `packages/core/src/sync/session.ts`: `SyncSession`. It reads the bulbs, runs the engine, applies `update()` while
  running and restores on `stop()`; calls are queued.
- `packages/core/src/wiz/identify.ts`: `identifyBulb`, the Blink button (white, off, twice, then restore).
- `packages/node/src/*`: Node adapters shared by the CLI and the desktop app:
  - `udp`, `gdi-capture` (+ `native/gdi-capture.cs`, `helperSource` option), `network`, `displays`
  - `config` (`applyConfigFile`, `saveConfigFile`, `syncOptionsFor`)
  - `film` (`lookForTitle`, `TitleError`), `errors` (`UserError`; the CLI's `CliError` is the same class)
- `apps/desktop/src/shared/api.ts`: the IPC contract (`AmbientApi`, `AppState`, `FrameView`, `CHANNELS`).
- `apps/desktop/src/main/`: Electron wiring, platform adapters and config location in `index.ts`; the rest is in
  `controller.ts`, `frame-view.ts` (hex colors, kelvin preview, fps) and `validate.ts` (IPC input checks).
  - Global shortcuts: `shortcuts.ts` (what each key does, `shortcuts.json`; no Electron, so it is tested),
    `shortcut-keys.ts` (`globalShortcut`), `overlay.ts` (the popup window, which loads the renderer with
    `?view=overlay`). The defaults are in `src/shared/shortcuts.ts`.
- `apps/desktop/src/preload/index.ts`: built as CommonJS (`index.cjs`), which a sandboxed preload needs.
- `apps/desktop/src/renderer/src/`:
  - `App.tsx` (scrolling Home), `screens/Home.tsx`, `screens/LookWorkspace.tsx`, `screens/FindBulbs.tsx`,
    `screens/Shortcuts.tsx`, `screens/Overlay.tsx` (the popup; `main.tsx` picks it for `?view=overlay`),
    `components/ui.tsx`
  - `model/` (DOM-free text and look-chip helpers), `mock-api.ts` (a fake backend for browser previews)
- Tests: `packages/core/test/session.test.ts`, `packages/node/test/{config,film}.test.ts`,
  `apps/desktop/test/{controller,view,shortcuts}.test.ts`.

## Gotchas for the next session

- `apps/desktop` is excluded from the root `tsconfig.tests.json`. It has its own `tsconfig.node.json` and
  `tsconfig.web.json`, which the root `typecheck` script runs.
- Desktop imports have **no `.js` suffix** (Bundler resolution). The rest of the repo keeps NodeNext with `.js`.
- `electron.vite.config.ts` aliases `@ambientlight/core` and `@ambientlight/node` to their `src/`, so they are
  bundled. `screenshot-desktop` must stay external.
- In development the GDI helper source is found at `app.getAppPath()/../../packages/node/native/gdi-capture.cs`.
  The portable build puts it at `process.resourcesPath/gdi-capture.cs`. The planned installer needs it at the
  same path.
- `productName: "I'm bien light"` in `apps/desktop/package.json` names the window, the installer and the `.exe`.
  Electron would also name the `%APPDATA%` folder after it, so `main/index.ts` pins `userData` to
  `%APPDATA%\AmbientLight` (the name before 2026-11-25) and existing settings carry over.
- CI builds and tests without starting Electron. Electron 45 no longer uses `ELECTRON_SKIP_BINARY_DOWNLOAD`.
- Only one copy of the app runs (single-instance lock on the `userData` folder), so a dev build can't be tried while
  the user's app is open. Ask before closing it.
- `CLAUDE.md` rule: update the docs in the same change as the code, each fact in the doc that owns it.

## Real-bulb demo rehearsal

On November 23, 2026, the demo flow passed on the development PC through the same `window.ambient` API the
buttons call. See [Measuring the desktop app on the real bulb](DEVELOPMENT.md#measuring-the-desktop-app-on-the-real-bulb).

- Discovery found the bulb; Blink returned ok and the bulb went back to off. "Pengabdi Setan" → Satan's Slaves, Horror.
- 20.0 FPS; capture 32 ms p50 / 36 ms p95 (exact, from the per-frame log); 27 / 37 with the window minimized.
- The same color as `npm run once`: 4 still scenes × (no look, Horror), 8 of 8 exactly equal.
- Restored on Stop (off → off, blue 30 % → blue 30 %) and on closing the window (blue 30 % → blue 30 %). No errors.
- Fixed: the capture time on the Home screen read ~9 ms high (sampling bias of the 100 ms view gate). Added
  `AMBIENTLIGHT_VERBOSE=1` (every frame in the terminal) and `drive.mjs`.
- Added later that day: the Brightness slider on Home (70 % = the look as designed). The user checked it on the real
  bulb, and it works.

For an AI demo, save the Gemini key privately in **Choose a look → AI setup** on the demo PC. Fully quit and reopen under the
same Windows account. Search for **Grave of the Fireflies (1988)** and choose **Tune with AI** to check the AI reason against the film's
wartime story. Its genre look is Animation. At 100% brightness, compare the same frame from the opening station
scene with the Animation chip and the title's AI-tuned look. Reopen the title and choose **Tune with AI** to use its cached tuning. [AI tuning setup](../README.md#ai-tuning-optional) · [Film synopsis](https://gkids.com/films/grave-of-the-fireflies/)

Still to do:

1. The user clicks through once by hand: Find bulbs, Blink (watch it flash twice), type `Pengabdi Setan`, Search, Apply Horror,
   Start with a video playing, Stop, Start again, close with the window's ✕, then `npm run state`. Untick "Minimize
   while syncing" to film the UI.
2. The user answers the firewall prompt Electron opened at its first start (`PickerHost.exe
   FirewallNotificationDialogServer`, titled "Windows Security"). Allow access on **Private networks**.
3. Wireframe differences left (UI_DESIGN "Built so far"): no "Ready" badge on the bulb chip, which needs
   `checkBulb` (MVP). The MAC column and the "Search again first" hint are done, in the app and the wireframe.
4. When recording the demo video, use `npm run sync -- --film "..."` as the CLI fallback.

## MVP implementation notes

See the [desktop UI design](UI_DESIGN.md) for the screen specs.

1. **Setup wizard:** WiZ app checklist, then find bulbs + `checkBulb` verdict, then display, then done.
2. **Bulbs page:** list, add by IP, rediscover, Blink, Check report (`checkBulb`), On/Off using the Home power API, and remove.
3. **Tuning page:** groups Response, Color, Brightness, White. Each control has a reset to its default and a hint from
   the README tuning tips. Changes apply live through `SyncSession.update` (debounced). Advanced collapsed.
4. **Display picker** (`listDisplays` → `screen`, applied through `update({ capturer })`) and the **tray**:
   - menu: Start/Stop, Look, bulbs off, Open, Quit (restores)
   - close to tray; "hide while syncing"; start with Windows
   - with the tray, closing the window no longer quits, so the keyboard shortcuts keep working. Keep destroying the
     popup window (`overlay.ts`) only when the app really quits.
5. **Diagnostics:** the 64×36 frame at 2/s while the page is open, live numbers, Save frame (`nativeImage`).
   **About:** Wikipedia and TVmaze CC BY-SA credit, privacy, references, license.
6. **CLI `runSync` on `SyncSession`**, so there is one code path. Also an `identify` CLI command (optional).
7. **desktopCapturer spike:** a hidden-window capturer and a benchmark against GDI (ms, FPS, CPU, memory, color
   difference). Record it in ARCHITECTURE decision 15.
8. **Installer:** electron-builder NSIS for Windows, icons, `gdi-capture.cs` as `extraResources`, `asarUnpack` for
   `screenshot-desktop`. Test a clean install and the firewall prompt for `I'm bien light.exe` (check that the apostrophe survives NSIS and the
   shortcut; if not, set electron-builder's `executableName`).

## Verification (each step)

- `npm run check` stays green (build, typecheck and tests, the desktop app included).
- UI changes: compare with the wireframe. A browser preview against `mock-api.ts` works too: build, then serve
  `apps/desktop/out/renderer`.
- Bulb behavior: follow [Testing with a real bulb](DEVELOPMENT.md#testing-with-a-real-bulb) and compare with the
  CLI (`npm run state`, `once`, `sync -v`).
