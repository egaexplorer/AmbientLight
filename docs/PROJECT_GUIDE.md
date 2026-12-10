# WiZ PC Screen-Sync Ambilight: Project Guide

The project began with the November 21, 2026 specification in the [Google Drive project guide](https://docs.google.com/document/d/1AVwdOOdQ6PUobC9kXgn9DG5BKOUOg7ryXH_myRwNyEg/edit).

## Where to start

| Find | Go to |
| --- | --- |
| Current priorities, open work, and backlog | [Roadmap](ROADMAP.md) |
| Cross-platform UI design | [Component reuse, Android-style desktop flows, and shared brightness rules](UI_REUSE_PLAN.md) |
| Quick start, commands, and configuration | [README](../README.md) |
| Developer setup, working agreements, and moving to another PC | [Development guide](DEVELOPMENT.md) |
| Shared design and measured WiZ behavior | [Architecture](ARCHITECTURE.md) and [WiZ protocol](WIZ_PROTOCOL.md) |
| Windows screens, rehearsal, and implementation notes | [Desktop UI design](UI_DESIGN.md) and [desktop handoff](HANDOFF_DESKTOP.md) |
| Android milestones, TV preview, test evidence, and UI | [Development plan](ANDROID_DEVELOPMENT_PLAN.md#milestones), [TV plan](ANDROID_TV_PLAN.md), [test plan](ANDROID_TEST_PLAN.md), and [UI/UX guide](ANDROID_UI_UX.md) |

## Project files on Google Drive

Use the `docs` subfolder of `Screen-Sync Ambilight` to find and save AmbientLight test builds and related
documents. [Open the Drive folder](https://drive.google.com/drive/folders/1E_X1_BgglnN0eX0P6U3Xn6NFl_XIjNKB)

The latest Android test APK on Drive is 1.6.6 (build 13). It includes the Android TV preview and **Bulb power**
on Home. The Drive copy matches the SHA-256 in the power test record. [Download the Android 1.6.6 APK](https://drive.google.com/file/d/14k4FFxwxXy_Q1Hc9Zhp6jK2xOAT_PT-n/view?usp=drivesdk) ·
[TV plan](ANDROID_TV_PLAN.md) · [Power test record](ANDROID_TEST_PLAN.md#manual-bulb-power)

On 1.6.5, adjust WiZ bulbs on Home before starting
sync. **Film & series** searches Wikipedia and TVmaze together and lets you choose if both find a match.
[Download the Android 1.6.5 APK](https://drive.google.com/file/d/1GBhqHkery4MbRiWjnwgyeqETg6KI3u2O/view?usp=drivesdk)

Android 1.6.4 (build 11) adds multi-bulb WiZ sync, migrates the
saved bulb into the selection, and verifies each bulb’s restoration. The four-bulb automated tests passed on
Android and Windows. [Download the Android 1.6.4 APK](https://drive.google.com/file/d/1NwSiKoTTqEC0vRUHNwzpYgDE0jv65WWX/view?usp=drivesdk)

The earlier Android 1.6.3 APK (build 10) predates the stronger AI tuning.
[Download the Android 1.6.3 APK](https://drive.google.com/file/d/1dYt5oRzC-GmklJG57d7cW8PFyXqVaDwW/view?usp=drivesdk)

The Android 1.6.2 test build includes shared brightness scaling and migrates existing phone settings on upgrade.
[Download the Android 1.6.2 APK](https://drive.google.com/file/d/1mTXPIanIRxtBWUC_uKQOY-5lDQc_8kbB/view?usp=drivesdk)

The milestone 6.1 title-search build is also available. [Download the Android 1.6.1 APK](https://drive.google.com/file/d/13DaS4McPt69zUbIZeDURhx_1tVTRh-YS/view?usp=drivesdk)

## Open-source references

Licenses were checked on GitHub on 21 November 2026. Code under MIT or Apache-2.0 can be reused if its copyright
and license notice is kept (Apache-2.0 also requires keeping any NOTICE file and marking changed files). GPL-3.0
code must not be copied into this project unless the whole project is released under GPL-3.0. Repositories with no
license are all rights reserved, so use them only as design references and write the code independently.

See [Reference study notes](REFERENCE_NOTES.md) for where to find or recreate the 16 local clones and what each
one teaches.

Screen-sync implementations:

- [one-adnan/ambient-setup](https://github.com/one-adnan/ambient-setup) (Python, cross-platform): HSV saturation
  boost, gamma, green/yellow hue compensation, EMA smoothing, gaming/movie/ambient presets.
  License: none (all rights reserved).
- [namanb-lab/wiz-sync](https://github.com/namanb-lab/wiz-sync) (Android and Android TV): reference for Phase 4
  `MediaProjection` capture and per-bulb control.
  License: none (all rights reserved).
- [MihirGupta07/wiz-sync](https://github.com/MihirGupta07/wiz-sync) (Windows): video and WASAPI audio sync over
  UDP 38899 with smoothing and latency controls.
  License: none (all rights reserved).
- [awawa-dev/HyperHDR](https://github.com/awawa-dev/HyperHDR) (C++, Windows/macOS/Linux): Hyperion.ng fork whose
  version 22 added a Philips WiZ driver and setup wizard (PR #1469, merged March 2026). The most complete existing
  WiZ screen sync to compare against; also a reference for its floating-point color pipeline and inertia smoothing.
  License: MIT.

TypeScript / Node.js WiZ libraries:

- [uditkarode/wikari](https://github.com/uditkarode/wikari): typed library with discovery, `getPilot`/`setPilot`,
  and state subscriptions.
  License: GPL-3.0.
- [noturbob/wiz-pc](https://github.com/noturbob/wiz-pc): "latest-wins" UDP scheduler and routing of
  low-saturation colors to the warm/cool white channels.
  License: none (all rights reserved).
- [shikhar13012001/wiz-led-nodejs](https://github.com/shikhar13012001/wiz-led-nodejs): LAN discovery and
  real-time UDP color streaming.
  License: none (`package.json` says ISC, but there is no LICENSE file).
- [sbidy/pywizlight](https://github.com/sbidy/pywizlight) (Python): the library behind Home Assistant's WiZ
  integration; broadcast discovery, re-sending a command until the bulb replies, built-in scene IDs.
  License: MIT.
- [kpsuperplane/homebridge-wiz-lan](https://github.com/kpsuperplane/homebridge-wiz-lan) (TypeScript): Homebridge
  plugin; broadcast discovery and push updates, where the bulb reports state changes to a listener on UDP `38900`.
  License: Apache-2.0.

Broader ecosystems:

- [GreenSky-Productions/SignalRGB-WIZ-Network-Plugin](https://github.com/GreenSky-Productions/SignalRGB-WIZ-Network-Plugin):
  WiZ in SignalRGB (needs "Allow Local Communication" in the WiZ app).
  License: none (all rights reserved).
- [hyperion-project/hyperion.ng](https://github.com/hyperion-project/hyperion.ng): multi-zone edge mapping, smoothing,
  black-bar detection.
  License: MIT.
- [psieg/Lightpack](https://github.com/psieg/Lightpack) (Prismatik): PC ambilight app for LED strips with a screen
  grabber per platform, including a Windows Desktop Duplication (DXGI) grabber.
  License: GPL-3.0.
- [kershner/screenBloom](https://github.com/kershner/screenBloom) (Python): screen sync for Philips Hue bulbs.
  Last commit in 2018.
  License: none (all rights reserved).

Screen capture and UDP building blocks (Phases 3–4):

- [nashaofu/node-screenshots](https://github.com/nashaofu/node-screenshots): native screenshots (Rust XCap) for
  Windows, macOS and Linux; candidate replacement for `screenshot-desktop`, which spawns a process per frame.
  License: MIT.
- [evanwhitt/hyperion-android-reborn](https://github.com/evanwhitt/hyperion-android-reborn): Android and Android TV
  `MediaProjection` grabber for Hyperion/HyperHDR, one APK for TV and phone.
  License: MIT.
- [tradle/react-native-udp](https://github.com/tradle/react-native-udp): Node's `dgram` API for React Native.
  Last updated March 2023; `react-native-jsi-udp` is a JSI-based alternative.
  License: MIT.
