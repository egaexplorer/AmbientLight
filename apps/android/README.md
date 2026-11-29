# Android debug app

The standalone APK (version 1.5, code 6) can sync one WiZ bulb to the screen and run a separate bulb test by IPv4 address. Join the same LAN and enable WiZ local communication and Allow All Control.

## Run on Windows

From the worktree root, use Node 24, npm 11, JDK 17 and an Android SDK with Platform 37.0, Build Tools 37.0.0, NDK 27.1.12297006 and CMake 3.22.1. Set `ANDROID_HOME` and `JAVA_HOME` in the shell. Start an emulator in Android Studio or connect a USB-debugging handset.

```powershell
npm.cmd ci
npm.cmd run android:typecheck
npm.cmd run android:build
npm.cmd run android:metro
```

Leave Metro running. In a second PowerShell at the same worktree root, select the serial shown by `adb devices -l`.

```powershell
adb devices -l
$serial = Read-Host 'Device serial'
adb -s $serial reverse tcp:8081 tcp:8081
adb -s $serial install -r apps/android/android/app/build/outputs/apk/debug/app-debug.apk
adb -s $serial shell am start -n com.ambientlight/.MainActivity
```

The Android commands build the core before Metro or Gradle uses it. Run `npm.cmd run check` separately for the Windows regressions. See the [development milestones](../../docs/ANDROID_DEVELOPMENT_PLAN.md) and [device test plan](../../docs/ANDROID_TEST_PLAN.md).

## Standalone phone smoke test

Build the core, then run `apps/android/android/gradlew.bat -p apps/android/android :app:assembleRelease` from the worktree root. Install `apps/android/android/app/build/outputs/apk/release/app-release.apk`. This local test build uses the template debug key and bundles JavaScript for launch with the PC disconnected.

## Automatic discovery

Tap **Find bulbs**, then select a result to fill in its IP. Search only reads state. **Test bulb** runs the separate visible change and restoration check. On the emulator, the default broadcast stayed on its virtual subnet. During the discovery test on the old subnet, we launched the installed APK with `adb -s emulator-5554 shell am start -S -W -n com.ambientlight/.MainActivity --es lanBroadcast 192.168.18.255` before searching. Use the current host subnet broadcast when the emulator and bulb move to another network. Physical phones use their own network interfaces.

## Live sync

Select a discovered bulb or enter its current IPv4 address. Tap **Start sync** and choose what to share in Android’s screen-sharing dialog. Choose **Share entire screen** to follow the screen as you switch between apps. When the controls say the bulb is syncing, open the app you want to follow. The APK contains the JavaScript bundle.

Reopen I'm bien light to see the running session. Tap **Stop sync**, use **Stop** in the ongoing notification, or end sharing with the Android sharing indicator. Turning the screen off also ends sync. The app stops sending colors, sends the bulb’s saved state, and checks the next bulb reply before confirming restoration. If the controls say it could not verify the bulb, check the bulb in the WiZ app. Force-stopping the app can interrupt restoration. Allow notifications to see the app’s Stop action. [Android test plan](../../docs/ANDROID_TEST_PLAN.md#prepare-two-test-targets)

## Diagnostics

**Start screen capture** opens the same projection flow for capture diagnostics. The control screen reports the latest packed frame’s dimensions and center RGB. **Test bulb** runs the separate visible change and restoration check. Keep the controls open until the test reports the result.
