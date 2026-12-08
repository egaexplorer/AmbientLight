# Development guide

## Setup

Clone the repository, then:

```powershell
cd AmbientLight
npm install
npm run check   # build + type-check tests + run tests
```

Requires Node.js 22.12+ (24 LTS recommended, see `.nvmrc`). `sharp` (used by the `screenshot-desktop` capture
fallback) downloads a prebuilt native binary during `npm install`. If that fails behind a proxy, see the sharp
install docs. The default Windows capture needs no npm package: its helper is compiled on first use with the
`csc.exe` that ships with Windows.

To time capture on your machine, run `npm run sync -- -v` (each line shows `capture N ms`), or put a few
`await capturer.capture()` calls of `GdiCapturer` / `DesktopCapturer` in a scratch `.mts` script and run it with
`npx tsx --conditions=development`.

`package-lock.json` is committed, and CI installs with `npm ci`. Commit lockfile changes along with any
dependency change.

### Moving to another PC or session

Run `git status --short --branch` before moving. A fresh clone contains the history available on the remote.
Carry over local commits and uncommitted changes separately. Commit and push only when asked.

| Files | Where to find them |
| --- | --- |
| CLI bulb addresses and calibration | `ambientlight.config.json` in the repo root. You can recreate it from `ambientlight.config.example.json`. |
| AI credentials | Re-enter encrypted Windows credentials in **AI setup** on the new PC. If you use a local `.env` next to the CLI or desktop config, transfer it privately and keep it out of Git. |
| Desktop settings | `%APPDATA%\AmbientLight\ambientlight.config.json`. Optional. If absent, the first launch copies the CLI config when available. |
| Cached titles and AI answers | `%LOCALAPPDATA%\AmbientLight\titles`. Optional. Copy it to reuse previous lookups offline. |
| Hackathon write-up, video script, footage and editing tools | Private sibling folder `../AmbientLight-hackathon/`. Copy the folder separately and use its own runbook. |

After setup, follow the [Windows quick start](../README.md#quick-start-windows-powershell) to rediscover bulbs
if the network changed. For the reference repositories, see [local clones](REFERENCE_NOTES.md#local-clones).
In a cloud session without access to the bulb or a Windows display, use the [fake bulb](#trying-it-without-a-bulb)
and the automated checks.

## Dependency security

Use `npm audit` and `npm audit signatures` from the repository root. Check installed versions as well as
`package-lock.json`, since `node_modules` can lag behind the lockfile. Scan those exact versions against a
source that also tracks malicious packages, such as [OSV](https://google.github.io/osv.dev/data/). For Android,
run `gradlew.bat --offline buildEnvironment :app:dependencies --configuration releaseRuntimeClasspath`
from `apps/android/android` to see the selected build and app dependencies. Check the Gradle distribution,
Electron runtime, and sharp's bundled native libraries against their upstream advisories separately.

### Audit on 2026-11-29

The Windows and Android worktrees contained 497 distinct installed npm name/version pairs. OSV found no
active advisories among those and 92 additional lockfile versions. npm reported zero advisories and verified
100 registry signatures in the Windows tree and 518 in the Android tree. The Windows tree had older copies
of `@babel/generator` (7.29.15), `@babel/helper-module-transforms` (7.29.14), and `@babel/traverse` (7.29.15)
than the lockfile (7.29.16 for all three). OSV found no reports for those installed versions. The published
tarball files also matched the installed copies checked for Electron's npm wrapper, esbuild and its Windows
binary package, sharp and its Windows binary package, `screenshot-desktop`, and `react-native-udp`.

- **Desktop runtime.** Electron 45.2.3 embeds Chromium 156.0.8078.80. The 45.5.0 release contains a newer
  Chromium build and incorporates security updates released after 45.2.3.
  [Installed release](https://releases.electronjs.org/release/v45.2.3) · [Updated release](https://releases.electronjs.org/release/v45.5.0) · [Chromium security update](https://chromereleases.googleblog.com/2026/11/extended-stable-update-for-desktop_01570615041.html)
- **Windows CLI image processing.** The installed sharp 0.35.5 Windows x64 binary bundles libheif 1.23.5,
  libpng 1.6.58, and Expat 2.8.5, which have upstream security fixes available. Sharp 0.35.6 uses updated
  builds with libheif 1.23.7, libpng 1.6.59, and Expat 2.11.0. The CLI uses sharp for PNG export and
  the screenshot fallback. App-level reachability of individual vulnerable paths was unverified.
  [libheif advisory](https://github.com/strukturag/libheif/security/advisories/GHSA-jx54-6rm6-2cgj) · [libpng advisory](https://github.com/pnggroup/libpng/security/advisories/GHSA-qvg3-h654-xq3j) · [Expat changelog](https://github.com/libexpat/libexpat/blob/master/expat/Changes) · [sharp 0.35.6](https://github.com/lovell/sharp/releases/tag/v0.35.6) · [Bundled versions](https://github.com/lovell/sharp-libvips/releases/tag/v1.3.5)
- **Android runtime.** React Native's Fresco and OkHttp dependency chain resolves Okio 2.9.0. The advisory
  covers denial of service when reading malformed ZIP input and lists 3.4.0 as the fix on the 3.x line.
  App-level reachability was unverified. [CVE-2023-3635](https://github.com/advisories/GHSA-w33c-445m-f8w7)
- **Android build.** Gradle 9.4.1 is in the affected ranges for the version catalog and daemon advisories.
  The checked-in wrapper JAR matches the published digest, and the wrapper properties omit
  `distributionSha256Sum`. [Version catalogs](https://github.com/gradle/gradle/security/advisories/GHSA-3cfg-jpcr-gfp3) · [Daemon](https://github.com/gradle/gradle/security/advisories/GHSA-xwqc-3h47-hg64) · [Gradle checksums](https://gradle.org/release-checksums/)
- **Android build classpath.** Android Gradle Plugin 9.2.1 pulls in seven packages with 11 advisories.
  These are build dependencies in the resolved report.

  | Installed dependency | Advisories |
  | --- | --- |
  | `bcprov-jdk18on` 1.79 | [Critical](https://github.com/advisories/GHSA-574f-3g2m-x479), [critical](https://github.com/advisories/GHSA-9pwp-9qqc-pr26), [high](https://github.com/advisories/GHSA-p93r-85wp-75v3), [high](https://github.com/advisories/GHSA-qp49-qgx5-5m26), [moderate](https://github.com/advisories/GHSA-c3fc-8qff-9hwx) |
  | `bcpkix-jdk18on` 1.79 | [Moderate](https://github.com/advisories/GHSA-wg6q-6289-32hp) |
  | Guava 33.3.1-jre | [High](https://github.com/advisories/GHSA-xxph-c9ww-hj94) |
  | `jose4j` 0.9.5 | [High](https://github.com/advisories/GHSA-3677-xxcr-wjqv) |
  | JDOM 2.0.6 | [High](https://github.com/advisories/GHSA-2363-cqg2-863c) |
  | Commons Lang 3.16.0 | [Moderate](https://github.com/advisories/GHSA-j288-q9x7-2f5v) |
  | Kotlin Gradle plugin 2.2.10 | [Moderate](https://github.com/advisories/GHSA-r937-wjx7-w2jp) |

`react-native-udp` is a maintenance risk because its latest npm release, 4.1.7, dates to January 2023 and
contains native networking code. `screenshot-desktop` 1.15.8 includes the earlier Windows command-injection
fix, and GitHub withdrew a separate malware report after investigation.
[UDP package](https://www.npmjs.com/package/react-native-udp) · [Screenshot releases](https://github.com/bencevans/screenshot-desktop/releases) · [Withdrawn report](https://github.com/advisories/GHSA-q2mc-9hgr-vmx2)

### Upgrade compatibility

- Electron 45.5.0 keeps the installed 45.x major and Node.js requirement. Sharp 0.35.6 fits the CLI's
  `^0.35.4` range. Verify Electron with a Windows launch, shortcuts, and capture. Verify sharp with the CLI's
  PNG export and screenshot fallback. [Electron release](https://releases.electronjs.org/release/v45.5.0) · [sharp release](https://github.com/lovell/sharp/releases/tag/v0.35.6)
- OkHttp 4.12.0 declares Okio 3.6.0, above the 3.4.0 fix for CVE-2023-3635. This is a candidate for the
  Android app because React Native 0.88.1 and 0.89.0-rc.3 both select OkHttp 4.9.2 and Okio 2.9.0.
  Check `releaseRuntimeClasspath` and run a release APK on Android before accepting the change.
  [OkHttp POM](https://repo.maven.apache.org/maven2/com/squareup/okhttp3/okhttp/4.12.0/okhttp-4.12.0.pom) · [React Native catalog](https://github.com/react/react-native/blob/v0.89.0-rc.3/packages/react-native/gradle/libs.versions.toml)
- Gradle 9.9.3 fixes the cited Gradle distribution advisories and embeds Kotlin 2.4.21. React Native 0.88.1
  builds its included Gradle plugins with Kotlin 2.2.0, which can fail to read Gradle API classes compiled
  with Kotlin 2.4. Verify the included build as part of the upgrade. AGP 9.5.3 still declares Kotlin Gradle
  plugin 2.2.10 and its SDK tooling uses Bouncy Castle 1.80.2, which remains in the affected range of
  CVE-2026-8763. Recheck the resolved build classpath separately from the Gradle distribution.
  [Gradle compatibility matrix](https://docs.gradle.org/current/userguide/compatibility.html#kotlin) · [Android toolchain notes](https://developer.android.com/build/releases/agp-9-6-0-release-notes) · [AGP POM](https://dl.google.com/dl/android/maven2/com/android/tools/build/gradle/9.5.3/gradle-9.5.3.pom) · [SDK tooling POM](https://dl.google.com/dl/android/maven2/com/android/tools/sdk-common/32.5.3/sdk-common-32.5.3.pom) · [Bouncy Castle advisory](https://github.com/advisories/GHSA-9pwp-9qqc-pr26)

### Windows update verification

The Windows checkout upgraded to Electron 45.5.0 and sharp 0.35.6 after the 2026-11-29 audit. The
installed Electron executable reported Chromium 156.0.8078.109. It loaded the built renderer, answered
preload API calls and registered all 15 default shortcuts. Both the GDI capture helper and the CLI's sharp
fallback returned a 32 × 18 frame. `npm run check` passed 270 tests, including PNG export. npm found zero
advisories and verified all 108 registry signatures in the installed Windows tree.

## Scripts (repository root)

| Script | Description |
| --- | --- |
| `npm run build` | `tsc -b`: builds `packages/core`, `packages/node`, then `apps/pc-cli` into their `dist/` folders; then bundles the desktop app into `apps/desktop/out` |
| `npm run clean` | Removes build output |
| `npm test` | Runs all `*.test.ts` with Node's built-in test runner (via `tsx`) |
| `npm run typecheck` | Type-checks source and tests together (`tsconfig.tests.json`, then the desktop app's two tsconfigs) |
| `npm run check` | build + typecheck + test (what CI runs) |
| `npm run desktop` | Starts the desktop app from source (see below) |
| `npm run desktop:package` | Bundles the desktop app and creates a portable Windows folder and ZIP |
| `npm run discover` / `check-bulb` / `state` / `on` / `off` / `displays` / `color` / `once` / `sync` / `rain` / `help` | Run the CLI from source (`check-bulb` runs the CLI's `check` command; `npm run check` is the build + test script) |

Pass CLI flags after `--`: `npm run sync -- --bulb 192.168.1.50 -v`.
To run the compiled CLI instead: `npm run build`, then `node apps/pc-cli/dist/main.js sync`.

## The desktop app

```powershell
npm run desktop                        # electron-vite dev: the app with hot reload of the UI
npm run build -w @ambientlight/desktop # bundles main, preload and renderer into apps/desktop/out
npm run typecheck -w @ambientlight/desktop
npm run desktop:package                # builds the portable Windows app and ZIP
```

The portable build uses the installed Windows Electron runtime and Windows' built-in `tar.exe`. Each build
creates a directory under `apps/desktop/dist/windows-*/` with `I'm bien light.exe` inside the app folder and
`Im-bien-light-Windows.zip` alongside it. The packaging script ships the production bundle and its external
`screenshot-desktop` dependency under `resources/app` and the GDI helper source at `resources/gdi-capture.cs`.
The app reads the same `%APPDATA%\AmbientLight` profile as the development build.

Packaging uses the Windows .NET Framework 4 C# compiler to embed `apps/desktop/assets/app.ico` in the copied
executable. Electron bundles the same icon for the window. When editing the [icon artwork](design/app-icon.svg),
refresh the ICO frames at 16, 20, 24, 32, 40, 48, 64 and 256 px, the Android regular and round launcher PNGs,
and the Android foreground and monochrome drawables under `apps/android/android/app/src/main/res`.

- **Electron's runtime** is installed separately. From the repo root, run `npx install-electron --no` after
  the first `npm install` and whenever the Electron version changes. Electron 45 downloads the runtime on
  demand through its own CLI. Electron Vite 6 reads
  `node_modules/electron/path.txt` directly and reports `Electron uninstall` if the file is missing or empty.
  On Windows, if `node_modules/electron/dist/electron.exe` is already present and its file version and `dist/version`
  match the installed `electron/package.json` version, restore the missing `path.txt` with
  `node -e "require('node:fs').writeFileSync('node_modules/electron/path.txt', 'electron.exe')"`.
- Two tsconfigs: `tsconfig.node.json` (main, preload, shared, tests) and `tsconfig.web.json` (renderer: DOM, JSX).
  The root `tsconfig.tests.json` leaves `apps/desktop` out; the root `typecheck` and `build` scripts run the
  desktop's own.
- Imports in the desktop app have no `.js` suffix (Bundler resolution); electron-vite bundles them.
- **UI work without Windows or a bulb:** the renderer uses `src/renderer/src/mock-api.ts` when `window.ambient` is
  missing. Build, then serve `apps/desktop/out/renderer` with any static server (e.g. `python -m http.server`) and
  open it in a browser.
- **The real app on Linux** (an agent's container): `npx install-electron --no` fetches Electron, and
  Playwright's `_electron.launch` with `--no-sandbox` under
  `xvfb-run` drives it. Screen capture needs Windows, so such a run can check everything but the GDI capture.
- CI's tests and build don't start Electron or need the runtime. Electron 45 no longer uses
  `ELECTRON_SKIP_BINARY_DOWNLOAD`.
- Use the fake bulb below with `AMBIENTLIGHT_CONFIG` pointing at a scratch config whose `bulbs` is `["127.0.0.1"]`.

### Measuring the desktop app on the real bulb

The Home screen's numbers are fine for a glance; for exact ones, log every frame and drive the app without clicking.
An agent's shell on the user's PC reaches the bulb (2026-11-23), so it can run all of this itself.

```powershell
$env:AMBIENTLIGHT_VERBOSE = "1"   # every frame in this terminal, like `sync -v`
npm run dev -w @ambientlight/desktop -- --remoteDebuggingPort 9222
```

```powershell
node apps/desktop/scripts/drive.mjs eval "window.ambient.discover()"
node apps/desktop/scripts/drive.mjs measure 60 none   # Start, 60 s, Stop; fps, capture, errors
npm run state                                          # did Stop restore the bulb?
```

- `drive.mjs` evaluates in the renderer over the DevTools protocol, so it calls the same `window.ambient` API as the
  buttons. `eval "window.close()"` closes the window as its close button does (quit, restore). `shot home.png`
  saves a screenshot of the page, to compare with the wireframe.
- Frame views are throttled, so take capture times from the verbose log (`capture 31.6 ms`), not from views.
  Its color fields are those of `npm run state`, so a line compares directly with `npm run once`'s "reports" line.
- **Color check:** show a still picture full screen (anything on top of it is captured too), sync a few seconds,
  stop, then run `npm run once` on the same picture. After the smoothing settles, the last logged frame should equal
  what the bulb reports. Add `--look horror` to `once` after `setLook({ set: "film", name: "horror" })` in the app
  (`--game-look shooter` after `setLook({ set: "game", name: "shooter" })`), and
  `--brightness` with the app's setting if it differs from 100 (the app keeps its own config in `%APPDATA%`).
- Follow [Testing with a real bulb](#testing-with-a-real-bulb) before running these commands. Only one copy of the
  app runs, so a second start quits at once.
- The debugging port listens on 127.0.0.1 only; leave it off for normal use.

## How the workspace is wired

- **npm workspaces:** `packages/core`, `packages/node`, `apps/pc-cli` and `apps/desktop`. `@ambientlight/node` (the Node.js adapters
  the CLI and the desktop app share) depends on `@ambientlight/core`; the CLI depends on both. npm links them locally.
- **TypeScript project references:** the root `tsconfig.json` references all three, `packages/node` references
  `packages/core`, and `apps/pc-cli` references both. Shared compiler options live in `tsconfig.base.json` (strict,
  `NodeNext`, ES2023).
- **`development` export condition:** `@ambientlight/core` and `@ambientlight/node` export `./src/index.ts` under the
  `development` condition and `./dist/index.js` otherwise. Dev scripts and tests run `tsx --conditions=development`, so
  edits to the core apply immediately without a build. The compiler (`customConditions`) resolves it the
  same way.

## Conventions

- ESM everywhere (`"type": "module"`). Relative imports use the **`.js` suffix** (`./light.js`), as NodeNext requires.
- `strict` + `noUncheckedIndexedAccess` + `verbatimModuleSyntax`: use `import type` for types.
- **The core stays platform-agnostic.** Don't import `node:*` and don't use `Buffer`, `console`, or DOM APIs.
  Timers go through `platform/timers.ts`. The core's `"types": []` makes violations fail to compile.
- Platform-specific code lives in `apps/*` behind the core's interfaces (`UdpSocket`, `ScreenCapturer`, `ColorSink`).
- Line endings are LF (enforced by `.gitattributes` and `.editorconfig`).
- Give commands with enough path context to run them from any folder. Explain trade-offs when asking the owner to
  choose and cite the relevant terms before recommending an API.
- Use English for code, project docs and commits. The private hackathon write-up is in Indonesian.
- **Naming.** The product name users see is **I'm bien light** (window and sidebar, CLI help and messages, README).
  AmbientLight, its name until 2026-11-25, stays the project's code name: the repository, `@ambientlight/*`, the
  `ambientlight` CLI binary, `ambientlight.config.json`, `AMBIENTLIGHT_*` variables, the `%APPDATA%` and
  `%LOCALAPPDATA%` folders, and storage keys. Don't rename those; existing settings and caches depend on them.

## Tests

- Framework: `node:test` + `node:assert/strict`, run through `tsx` (no extra test dependency).
- Tests live in `<package>/test/*.test.ts` (`packages/core`, `packages/node`, `apps/pc-cli`). Core fakes are in
  `packages/core/test/helpers.ts`: `FakeSocket`
  (in-memory UDP with scripted replies), `FakeCapturer`, `FakeClock`, `RecordingSink`, `solidFrame`.
- Tests need no bulb, screen, or network.
- Run a single file: `npx tsx --conditions=development --test packages/core/test/color.test.ts`.
- The GDI capture helper needs a real screen, so tests cover only its byte-stream handling (`FrameAssembler`).
  After changing `packages/node/native/gdi-capture.cs` or `gdi-capture.ts`, check capture time and colors by hand with
  `sync -v`.

### Testing with a real bulb

- Check that the user isn't using the bulb, desktop app or screen before sending bulb commands or showing
  full-screen test scenes. Recheck the bulb address if it changed networks.
- Capture the starting state with `npm run state` before changing the bulb. Restore that state at the end and
  confirm it by readback, including any cleanup after a failed test.
- Measure bulb and WiZ app behavior before changing protocol or color mapping. Use saved readings as fixtures.
  If the environment cannot reach the bulb, ask the user to run `npm run state` or `npm run once` on the PC and
  share the output. Record the hardware, test method and observed results.

## Testing film and game looks

- Tests inject `fetch` and a temporary cache, so they need no network.
- Try a look without the real bulb: `npm run sync -- --look horror --bulb 127.0.0.1` with the fake bulb below.
- When tuning `FILM_LOOKS`, measure on real frames, not only flat test colors: those hid that scifi looked like
  romance. Open films work (Sintel, Big Buck Bunny, Tears of Steel: CC BY 3.0, thumbnails every 30 s on
  archive.org). Internet Archive lists Sintel's frames twice (stereo and surround), so count distinct seconds.
- Keep live probes under 10 Wikipedia requests a minute, and stop on a 429. Delete
  `%LOCALAPPDATA%\AmbientLight\titles` to repeat a lookup, or pass `lookForTitle` an empty cache folder, as the
  2026-11-24 probe of 16 games did (one request every 7 s).
- A game look's colors are a film look's, so tune colors in `FILM_LOOKS`. A game look only adds its pace, which
  `once` prints (`fast: smoothing at least 0.95`); judge the speed on the bulb.
- To check that a game is captured, sample the screen every few seconds while the user plays, with `GdiCapturer`
  alone (no bulb commands), and log the foreground window and `SHQueryUserNotificationState` (3 = an exclusive
  full-screen Direct3D app, 2 = a borderless full-screen window), so each frame's mode is known. Besides black
  frames, look at how much changed between frames: a frozen desktop picture changes ~0 %, a game in play 50–97 %.
  The 2026-11-24 check of Monster Hunter Rise did this with a scratch script (see ROADMAP).

## Testing AI look tuning

- Tests use a fake `LookTuner` or an injected `fetch`, so they need no network, key or quota.
- On Windows, save a key in **Look → AI setup**, fully quit and reopen the same build, and search for a previously
  untuned title. The main process uses Electron's `safeStorage` and keeps one encrypted file per provider in
  `%APPDATA%\AmbientLight\ai-keys`, outside the portable build. Save the key under the Windows account that will run
  the demo.
- After restoring the bulbs on quit, the app resumes Electron's normal shutdown so Chromium writes its Windows
  encryption state. A windowless test on Electron 45.5.0 reloaded a saved key in a second process after normal quit
  and reproduced the failure when using `app.exit()` on a fresh profile. [Electron issue](https://github.com/electron/electron/issues/55978)
- For a CLI live test, configure the key in `.env` next to `ambientlight.config.json` (see the README). Check that
  it's set with `grep -c "^GEMINI_API_KEY=." .env` (1 = set). To see which models the key may use, `GET
  https://generativelanguage.googleapis.com/v1beta/openai/models` with the key as a bearer token.
- Try it without the real bulb: `npm run once -- --film "Pengabdi Setan" --bulb 127.0.0.1`; the `AI:` line shows the
  steps and the reason, or why the AI wasn't used. Compare with `--no-ai`.
- Answers are cached per title in `%LOCALAPPDATA%\AmbientLight\titles`, next to the titles. Bump `TUNING_VERSION`
  in `packages/core/src/title-tuning.ts` when changing the prompt or reply format. A change to the step sizes
  applies to cached answers.
- The owner's live Gemini check for *Infinity Castle* selected one step dimmer and one step cooler. On a synthetic
  gray frame at the 100% brightness setting, Animation sends 72% at 4500 K. The original tuning sent 65% at 5300 K.
  The stronger tuning sends 63% at 5600 K. Confirm the visible difference on the bulb with the same scene for both looks.
- Error notes: 400 (Gemini) or 401 (Groq) means a wrong key, 404 a retired model id in `packages/node/src/ai.ts`, 429
  a used-up free quota. The genre look keeps working in every case.

## Testing the rain signal

- `npm run rain -- --simulate <level>` runs made-up data through the real rules and AI. With the fake bulb below, add
  `--bulb 127.0.0.1` so the real bulb stays untouched.
- Tests inject `fetch`, so they need no network, key or quota.
- For a live red, pick a village inside a currently active warning from <https://www.bmkg.go.id/alerts/nowcast/id>.
- A 400 (Gemini) or 401 (Groq) after "AI gagal" means the key is wrong; a 404 probably means the model id in
  `packages/node/src/ai.ts` was retired; a 429 means the free quota is used up. The rules keep working in all cases.

## Debugging a scene

When the light looks wrong on a particular shot, save the pixels the analysis saw (a 64×36 lossless PNG). Pause on
the shot, run this, and switch to the full-screen video before the 5 seconds are up, so that the terminal and the
player's controls aren't captured:

```powershell
Start-Sleep 5; npm run once -- --save-frame "$env:TEMP\lamp.png"
```

`once` also sends that color to the bulb and prints the screen average, the hue source, and what was sent. A
relative path starts in the folder you ran npm from. Saved frames show whatever was on screen, so keep them out
of git.

Phone footage of the screen can show *when* the light changes, but it can't measure the screen's color. Measured
on 2026-11-22 with the same paused shots (average of the screen):

| Shot | Saved frame | Phone photo |
| --- | --- | --- |
| Wall lamps | `23,18,16` (near-black brown) | `64,81,91` (blue) |
| Doorway | `32,35,25` (dark olive) | `79,105,113` (teal) |

**The saved frame is the right one.** A Win+PrtSc screenshot of the doorway averages `31,35,25` (GDI frame
`32,35,25`, mean difference 1.9 of 255), and shown full screen it looks the same as the video in Edge to the user.
So nothing recolors the video after capture. To check another scene or player, repeat exactly that: screenshot,
compare by eye on the same display, compare its average with the saved frame.

A scene can still *feel* different from its pixels (the user reads this olive-gray as white with a little blue
teal), possibly because eyes and cameras adapt to the bulb's light. For a mapping change, describe which other
scenes it affects and offer an A/B comparison on the bulb.

## Trying it without a bulb

A tiny fake bulb is handy when you change protocol code:

```js
// fake-bulb.mjs (run with: node fake-bulb.mjs, then: npm run sync -- --bulb 127.0.0.1 -v)
import dgram from "node:dgram";
const s = dgram.createSocket("udp4");
s.on("message", (msg, r) => {
  console.log(msg.toString());
  const { method } = JSON.parse(msg.toString());
  const result = method === "getPilot" ? { state: true, sceneId: 0, temp: 2700, dimming: 60 } : { success: true };
  s.send(JSON.stringify({ method, env: "pro", result }), r.port, r.address);
});
s.bind(38899, "127.0.0.1");
```

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `discover` finds nothing | Search again: a bulb can miss searches for about a minute (seen with `ping` losing half its packets). Make sure the PC and bulb share a subnet (guest Wi‑Fi and mesh "IoT" networks often isolate devices). Turn on "Allow local communication" in the WiZ app. Check the firewall last: on the user's PC Windows let replies through even with Block rules for Node.js ([WIZ_PROTOCOL.md](WIZ_PROTOCOL.md)). |
| `color` works but `sync` says the state can't be read | The bulb's reply didn't arrive (a Wi-Fi drop, or a firewall stricter than Windows' default). Sync still works; only restore-on-exit is skipped. |
| First `once`/`sync` on Windows takes ~0.3 s longer | The `"gdi"` capture compiles its helper (`packages/node/native/gdi-capture.cs`) into `%LOCALAPPDATA%\AmbientLight\gdi-capture-<hash>.exe` on first use. Later runs reuse it; changing the source builds a new one. Delete the folder to force a rebuild. |
| `Couldn't compile the screen capture helper` / `Can't find the C# compiler` | The `"gdi"` capture needs `%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe` (part of Windows 10/11). Use `--capture screenshot-desktop` meanwhile. |
| `Screen capture is unavailable` | Only the `screenshot-desktop` fallback uses `sharp`. Re-run `npm install` so it fetches its native binary for your platform. |
| `No film called ... found` | Use the full title, add the year, use `--series` for a TV series, or `--look <name>`. |
| `No game called ... found` | Use the full title as on English Wikipedia, add the year (`"Doom (2016)"`), or pick with `--game-look <name>`. A game without an English article (e.g. Pamali) can't be found. |
| `Wikipedia is limiting requests` | Wait as long as it says, or use `--look`. Titles that worked before come from the cache. |
| Low FPS in `sync -v` | Capture time is the limit. With `"capture": "gdi"` it is ~20–35 ms; `screenshot-desktop` takes ~370 ms per frame on Windows (it compiles its helper on every frame). |
| `'screenCapture_1.3.3.bat' is not recognized` (screenshot-desktop) | The environment variable `NoDefaultCurrentDirectoryInExePath` is set (some agent and CI shells set it), so `cmd.exe` won't run the `.bat` that screenshot-desktop starts by bare name from its folder. Unset it for that command, or use the `"gdi"` capture, which starts its helper by full path. |

For Android UI changes, use the [Android UI/UX principles and feature review](ANDROID_UI_UX.md#android-uiux-principles).
