# apps/android (Phase 4, planned)

The phone port runs in parallel with the desktop MVP. Start with the [development milestones](../../docs/ANDROID_DEVELOPMENT_PLAN.md) and [test and APK acceptance plan](../../docs/ANDROID_TEST_PLAN.md).

Read the [runtime architecture](../../docs/ANDROID_ARCHITECTURE.md), [tech stack](../../docs/ANDROID_TECH_STACK.md) and [phone UI and UX design](../../docs/ANDROID_UI_UX.md) before scaffolding the app.

The planned React Native app reuses `@ambientlight/core`:

- UDP through `react-native-udp`, wrapped as the core's `UdpSocket`
- Screen capture through a small Kotlin native module: `MediaProjection` → `ImageReader` inside a
  foreground service, downscaled to about 96 pixels wide with its aspect ratio preserved and supplied to TypeScript as a packed `PixelFrame`
- The same `SyncEngine` loop, calibration, and smoothing as the PC app

Reference: namanb-lab/wiz-sync (Android and Android TV screen sync for WiZ).
See [docs/ROADMAP.md](../../docs/ROADMAP.md).
