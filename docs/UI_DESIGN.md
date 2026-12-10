# UI design (desktop app)

The screens of the Windows desktop app (`apps/desktop`, Electron), the reasons behind their look, and the tools
used to design them. The plan and milestones are in [ROADMAP.md](ROADMAP.md#phase-4-desktop-app-electron-and-android-port-react-native-);
the process model and IPC are in [ARCHITECTURE.md](ARCHITECTURE.md).

**Targets: Windows (PC) and Android only.** macOS, Linux and iOS are not designed for.

## Current Windows Home

Home keeps the applied look, session status and Start or Stop in a sticky strip. First launch offers **Find bulbs** there.
Search and manual presets share a workspace. Preview opens alongside the preset grid at the default window size and
inline at narrow widths. **Apply** commits the preview. **Esc** returns focus to its origin with the query intact.
Global shortcuts still apply immediately while a candidate is open. Brightness and response always affect the applied look.

Each preset card uses the same small icon and accent color as Android. The applied card also shows a checkmark.
The desktop build bundles Android’s eight film photos, seven game photos and the original room for **Screen colors**.
Film Horror and Game Horror use separate renders. The full 3:2 image and shared brightness and white-temperature overlays
show the candidate at the saved sync setting. Idle bulb brightness has its own readback. While syncing, Home hides the
room photo and shows a small last-sent swatch. **Live colors** expands to show the three swatches and capture statistics.

The build check on December 10, 2026 matched all 16 bundled photos to the Android originals by SHA-256. Automated checks covered default and adjusted previews, the running view, stale title results, failed Apply, concurrent brightness changes and restoration with simulated bulbs.

## Original wireframes

Clickable wireframes of every screen (private Claude artifact, opened by its owner; comment on any element to ask for
a change): <https://claude.ai/artifact/9de8MxMAdW5DoCv6J7tHWN>

| Artboard | Milestone | What it shows |
| --- | --- | --- |
| Home | Demo flow (2026-11-26) | Start/Stop, live colors, film or game look, bulbs strip |
| Find bulbs dialog | Demo flow | Discovery results, Identify, screen-area assignment, add by IP, and recovery when nothing answers |
| Bulbs | MVP (2026-12-12) | One card per bulb: power, Blink, Check report, remove |
| Tuning | MVP | Sliders for the calibration and sync options, reset per slider |
| First-run setup wizard | MVP | WiZ app checklist, find bulbs, display, done |
| Diagnostics | MVP | The analyzed 64×36 frame, live numbers, recent events, save frame |
| About | MVP | App options, data credits and privacy, references |
| Tray menu | MVP | Status, Stop sync, Look, bulbs off, open, quit |

The original wireframes cover the planned screens. The current Home is described above. Values in `[brackets]` are placeholders for data the bulb or the PC reports. Sample
numbers come from measurements in [ARCHITECTURE.md](ARCHITECTURE.md#latency-budget) (20.0 fps, 32 ms capture,
14 % of frames sent).

## Rules behind the look

- **Dark, neutral gray, and the only color is the light itself.** The window is captured while it is on screen. In
  the default `dominant` color mode gray pixels never vote for the hue, so a gray UI doesn't change the bulb's color.
  It still darkens the average, so "Minimize while syncing" is on by default.
- **One big Start/Stop control**, as in Hue Sync and the references (ambient-setup, MihirGupta07/wiz-sync,
  namanb-lab/wiz-sync; see [REFERENCE_NOTES.md](REFERENCE_NOTES.md#ui-study-2026-11-23)).
- **Plain words first, numbers second.** Tuning labels say what a setting does ("Reaction speed", "Color base
  brightness"); the config key appears only in the spec below. Hints come from the README's tuning tips.
- **Advanced settings are collapsed.** Most people need bulbs, a look and Start.
- **Accessible as drawn:** real buttons, labels and links, 44 px targets, text at 4.5:1 or more.

### Tokens

| Token | Value | Use |
| --- | --- | --- |
| Background | `#151719` | Window |
| Keyboard focus | `#88cce5` | Focused control outline |
| Card | `#27292c`, border `#393c40` | Sections |
| Field | `#0f1012`, border `#34363c` | Inputs, inner panels |
| Text | `#e8e5dc` | Body |
| Muted text | `#bec0c0` | Labels, hints |
| Primary button | `#e8e5dc` on `#151719` text | Start sync, Next |
| Secondary button | `#333639`, border `#3a3c42` | Everything else |
| Ready badge | border `#3d5a46`, text `#9fdcb4` | `checkBulb` verdict `ready` |
| Problem badge | border `#6b4b25`, text `#f2c48d` | Other verdicts |
| Font | Segoe UI 400–700 | Everything; tabular numbers for live values |

Radius 14 px for cards, 9–10 px for controls. The window opens at 1000×680 and can shrink to 860×580; the session
strip stays visible as Home scrolls.

### Earlier desktop milestones (November–December 2026)

The Home screen and the Find bulbs dialog (`apps/desktop/src/renderer`), as in the wireframe, with these differences:

- **Font:** Segoe UI, the Windows system font, instead of Inter. It needs no download, and the app's content
  security policy allows no outside fonts.
- **"Minimize while syncing"** instead of "Hide window while syncing": without a tray icon yet, a hidden window
  couldn't be brought back. It becomes "hide" with the tray.
- **Sidebar:** only Home, until the other screens exist.
- **Find bulbs** also lists configured bulbs that didn't answer ("Not answering"), so they can be kept or dropped.
- **Brightness slider** on Home, under the live colors. While idle it shows the selected WiZ bulbs' actual
  brightness. During sync it shows the saved sync setting. It sends at most one change per 150 ms while dragging.
  On December 8, 2026, the Windows UI showed **Mixed** for two fake bulbs, sent updates to both during a mouse
  drag, and confirmed 76% on release. A simulated running state displayed the saved 100% sync setting.
- **Bulbs strip:** the chip shows the IP without the "Ready" badge; that needs `checkBulb`, which comes with the
  Bulbs page.
- **Game tab** in the Look card (added 2026-11-24, not in the wireframe yet): the card is titled "Look", the tab
  asks for a game title and shows the game chips. The card opens on the Game tab when a game look is in use.
- **AI tuning line** in the Look card's title box (added 2026-11-24, not in the wireframe yet): "Look: Horror, tuned
  by AI", then the changes in bold ("Dimmer, softer"), the AI's reason in quotes and the model in muted text. When a
  key is set but the AI wasn't used, a muted line says why ("AI not used, so the genre look stays: …"). The chip of
  the look stays selected; clicking it goes back to the plain genre look.
- **AI setup** below the title search lets the user save, replace or remove a Gemini or Groq key. The collapsed row
  shows the provider in use and indicates when it comes from the environment. The app clears the masked input after
  submission and uses the saved credentials on the next title search.
- **Film & series** searches Wikipedia and TVmaze together. When both have an exact match, choose the labeled film
  or series and select **Apply**. **Suggested titles** shows near matches when there is no exact match. Each option
  uses its own source and shows the year when available. The current look stays active until a match is applied.
  After an empty result or lookup error, the user can edit the title or use the manual presets.
- **Keyboard shortcuts** (added 2026-11-26, not in the wireframe yet): the user asked to change the look without
  bringing the app forward. The user chose:
  - next/previous plus one key per look;
  - a popup rather than a Windows notification;
  - keys editable in a file;
  - sync, brightness and film/game set keys too.

  What was built:
  - A ghost **Keyboard shortcuts** button in the Home header, next to the status pill. It opens a dialog built like
    Find bulbs: action, keys, status ("Taken by another program", "Not keys the app understands", "Off"), the path
    of `shortcuts.json`, and Open file / Reload keys.
  - **The popup:** 360×84 px at the bottom center of the primary display, in the card colors. It shows a bold line
    ("Look: Horror") and a muted detail (the chip's detail, the brightness text), or the error in the problem
    color. It fades in for 140 ms and stays 1.5 s.
  - It is opaque gray, so in the default `dominant` color mode it doesn't move the bulb's hue while it is captured.

Checked against the wireframe on 2026-11-23 with screenshots of the running app (`drive.mjs shot`): apart from the
points above, Home and Find bulbs are as drawn. The same day the "nothing answered" box changed in both: it now
starts with "Search again" and ends with the firewall, which blocked nothing on the user's PC while a bulb that
dropped off Wi-Fi for a minute did ([WIZ_PROTOCOL.md](WIZ_PROTOCOL.md)). The CLI's hint follows the same order.

## Screen spec

What backs each control. "IPC" names the `window.ambient` call (see ARCHITECTURE).

| Screen | Control | Backed by |
| --- | --- | --- |
| Home | Start/Stop sync | IPC `sync.start` / `sync.stop` → `SyncSession` (restores the bulbs on stop) |
| Home | Live colors: screen average, hue source, bulb | `sync:frame` events (`FrameReport.average`, `.color`, `previewRgb(output)`), 10 per second |
| Home | Session status and live statistics | `sync:state`, fps and capture ms from `sync:frame` |
| Home | Choose a look | `findTitle` stages a genre result. `tuneTitle` optionally tunes the staged metadata. `applyTitle` commits the chosen version. Manual presets commit through `setLook`. |
| Home | Bulb brightness while idle (10–100%) | `readBulbBrightness` reads the selected WiZ bulbs. `setBulbBrightness` adjusts them by UDP and shows confirmed levels and per-bulb problems. Start waits for the pending adjustment before taking its restoration snapshot. |
| Home | Bulb power while idle | `readBulbPower` and `setBulbPower` control saved WiZ bulbs and the configured BARDI bulb together or individually. The group status and expanded bulb list show readback. Pending power and dimming finish before Start takes its snapshot. |
| Home | Brightness setting during sync (10–150%, 100% = the look as designed) | `setBrightness` saves the setting and applies it through `syncOptionsFor`. Home reports `AppState.brightnessCap` as a separate bulb maximum for the confirmed setting. A BARDI-only setup shows this control while idle too. |
| Home | Response speed (1–100%) | Below brightness, a native slider shows the saved setting. `setResponseSpeed` saves it as `smoothing` and updates the running session after the user pauses or finishes adjusting. Home shows the effective speed when the applied game look changes it. |
| Home | Bulbs strip | `bulbs` in the config; Find bulbs opens the dialog |
| Home | Keyboard shortcuts button | Opens the Shortcuts dialog |
| Shortcuts | Key table | IPC `getShortcuts` → `GlobalShortcuts.view()`: each action's accelerator and whether `globalShortcut.register` took it |
| Shortcuts | Open file, Reload keys | IPC `openShortcutsFile` (`shell.openPath`), `reloadShortcuts` (read `shortcuts.json`, register again) |
| Shortcut popup | Title and detail | `ambient:toast` from `ShortcutActions` (a look with its set, the set, sync on/off, brightness and cap, or an error), worded by `toastText` |
| Find bulbs | Search again | IPC `bulbs.discover` (`discoverBulbs` on every adapter's broadcast address) |
| Find bulbs | Identify | IPC `bulbs.identify` (`identifyBulb` flashes and restores the bulb) |
| Find bulbs | Add by IP, choose **Two halves** or **Four corners**, assign an area, Use N bulbs | Save `bulbs`, `screenLayout`, `bulbAreas`, and `bulbHalfAreas` together |
| Bulbs | Power | Reuse Home's `readBulbPower` and `setBulbPower` calls when this page is built. |
| Bulbs | Check | IPC `bulbs.check` (`checkBulb` report and verdict) |
| Tuning | Scene cut, Updates per second, Colorful areas count more | `sceneCut`, `fps`, `colorWeighting` |
| Tuning | Saturation boost, Color depth, Muted green correction, White in pale colors | `calibration.saturationBoost`, `.gamma`, `.mutedGreenCorrection`, `.paleWhite` |
| Tuning | Max/Min brightness, Color base brightness, Dark scene curve | `calibration.maxDimming`, `.minDimming`, `.colorBaseBrightness`, `.brightnessGamma` |
| Tuning | White temperature, Use white LEDs below | `calibration.whiteTemp`, `.whiteSaturation` |
| Tuning | Advanced | `colorMode`, `minChange`, `keepAliveMs`, `calibration.blackThreshold`, `sampleWidth`/`sampleHeight`, `capture`, `restoreOnExit`, `screen` |
| Tuning | Any change | IPC `config.save`, then `SyncSession.update` while syncing |
| Setup | WiZ app checklist | Static text (the settings `check-bulb` tests for) |
| Setup | Display | IPC `displays.list` (screenshot-desktop's display ids, as `npm run displays`) → `screen` |
| Diagnostics | Analyzed frame, Save frame | The frame behind `FrameReport`, sent only while the page is open; PNG through Electron's `nativeImage` |
| About | Start with Windows, close to tray, hide while syncing | App settings (not in `ambientlight.config.json`; the shortcut keys follow the same rule in `shortcuts.json`) |

The rain signal (on hold) has no screen.

## Google Stitch brief

Paste this into [Google Stitch](https://stitch.withgoogle.com/) to explore other visual styles. The wireframe stays
the spec for content and behavior; take only looks from Stitch.

```text
Design a Windows desktop app, window 1000x680, dark theme, called I'm bien light. It syncs a Philips WiZ smart bulb
to the colors on the PC screen. The UI must be neutral dark gray with no colored accents, because the app window
is captured while visible: the only colors on screen are live color swatches showing the light.

Layout: left sidebar (Home, Bulbs, Tuning, Diagnostics, About), content on the right.

Home screen:
1. A large round Start sync / Stop sync button, with "Primary display to 1 bulb" under it.
2. Live colors: three swatches labeled Screen average, Hue source (dominant), Bulb shows, each with a hex value,
   and a line "20.0 fps · capture 32 ms · 14 % of frames sent". A status pill "Idle" or "Syncing · 20.0 fps".
3. Look card: a segmented control Film | Series | Game | Pick a look, a title field with a Find button, a result line
   (title, genre, source Wikipedia CC BY-SA 4.0, chosen look), and 9 look chips in a 3-column grid: No look,
   Horror, Thriller, Romance, Animation, Comedy, Sci-fi, Action, Drama, each with one detail line
   (e.g. "Up to 45 % · 6500 K · pale, dim"). On the Game tab the field asks for a game title and 8 game chips
   replace them: No look, Horror, Racing & sports, Shooter & fighting, Cozy, Platformer, Strategy & sim,
   Adventure & RPG, each with its speed first (e.g. "Fast · up to 100 % · leans red-orange").
4. A bulbs strip: a chip with a color dot, "192.168.1.50" and "Ready", a Find bulbs button and a
   "Hide window while syncing" checkbox.

Use Inter, 44 px touch targets, 4.5:1 text contrast, no gradients, no emoji.
```

## AI design tools

State as of 2026-11 (prices from comparison articles; check the sites before paying):

| Tool | Good for | Cost and export |
| --- | --- | --- |
| Claude artifact (used here) | A clickable wireframe you can comment on, then the real code | Included |
| [Google Stitch](https://stitch.withgoogle.com/) | Text or sketch → hi-fi screens; exploring visual styles | Free (~350 generations a month); exports to Figma and HTML/Tailwind, the code is a scaffold |
| [v0](https://v0.app/) | Screens → React + Tailwind + shadcn/ui components, the desktop app's stack | Small free credit, Plus $30 a month |
| [Figma Make](https://www.figma.com/make/) | Prompt → React prototype inside Figma | Credits within Figma plans |
| [Visily](https://www.visily.ai/), [Uizard](https://uizard.io/) | Fast multi-screen wireframes, screenshot → wireframe | Free tiers; Pro about $11–14 a month |
| [UX Pilot](https://uxpilot.ai/) | Wireframes and flows in Figma | About $6–14 a month |
| [Excalidraw](https://excalidraw.com/) | Hand-drawn wireframes, text to diagram | Free |

Galileo AI no longer exists as a standalone product, so older lists that include it are out of date.
