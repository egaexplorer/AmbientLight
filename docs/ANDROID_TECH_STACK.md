# Android phone tech stack

This is the proposed stack for the first phone APK. The November 28 Windows baseline has Node 24.22.3, npm 11.19.1, Microsoft JDK 17, Android Studio, Android CLI, SDK Platform 35, Build Tools 36.0.0 and Platform Tools 37.0.3. Android template compatibility and handset behavior remain open until the first build and device tests.

| Layer | Choice | Why it fits and how to verify it |
| --- | --- | --- |
| App and UI | React Native Community template, TypeScript, Android target. Start with the approved 0.88 line. | Native controls and Kotlin integration in the existing npm monorepo. Pin the exact patch and matching React, Metro and native build dependencies from the template. Verify a debug install and a bundled launch. [React Native versions](https://reactnative.dev/versions) |
| Shared logic | Workspace dependency on `@ambientlight/core` | Import the public package entry. Build the package and exercise its exports from Metro using a known color fixture. Preserve NodeNext imports and the Windows build. [Package exports](../packages/core/package.json) |
| Native capture and background work | Kotlin, Android foreground service, MediaProjection, VirtualDisplay, ImageReader, service-backed RN task | Android owns consent and capture lifetime. TypeScript consumes a bounded latest-frame buffer. Verify rotation, system Stop and continued updates while another app is visible. [Architecture](ANDROID_ARCHITECTURE.md) |
| Local network | `react-native-udp` behind `UdpSocket`, with Kotlin `DatagramSocket` as the compatibility fallback | Check native build, bind, broadcast, UTF-8 reply and close on the phone before relying on the legacy bridge. Reuse core WiZ protocol and discovery. [Reference findings](ANDROID_DEVELOPMENT_PLAN.md#reference-checkouts) |
| Settings | Android app-private SharedPreferences exposed through the app's native integration | Store one bulb address and two validated numeric values. Read on launch and commit on selection or tuning completion. A settings change during sync updates the active session. |
| Build and packaging | npm workspaces, Metro, template Gradle wrapper and Android Gradle Plugin, signed internal APK | Lock npm dependencies in the root lockfile. Record Gradle, AGP, Kotlin, JDK, min/target/compile SDK and any NDK/CMake pins with the scaffold. Install the template's required SDK components. Keep signing material outside git and bundle JS for physical acceptance. |
| Tests | Existing Node tests and WiZ fakes, Kotlin/JVM tests for byte packing, Android CLI and adb, optional emulator, physical phone and bulb | Use deterministic tests for data conversion and errors. Use emulator journeys for control flow and the handset for background timing, real LAN discovery and restoration. [Windows test commands](ANDROID_TEST_PLAN.md) |

## First integration check

In a clean checkout run the locked npm install, build the core, build the wrapper's debug APK, and install it on the recorded handset. Confirm a core-computed color appears in the RN UI. Record exact versions alongside the build revision. Then prove UDP round-trip and projection separately before combining them. Keep the host regression command usable on machines with only the existing Windows toolchain. The release check adds a signed APK launch with Metro disconnected and a same-signer upgrade.
