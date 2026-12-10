# Android test app

The latest test APK on Drive (1.6.6, build 13) includes the Android TV preview, **Bulb power** on Home, and screen sync for the selected WiZ bulbs. An upgrade keeps your saved bulbs and tuning. Join the same LAN and enable WiZ local communication and Allow All Control. [Test APK downloads](../../docs/PROJECT_GUIDE.md#project-files-on-google-drive) · [Power test record](../../docs/ANDROID_TEST_PLAN.md#manual-bulb-power)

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

### Android TV preview

Sideload the same APK and open **I’m bien light** from the TV launcher. Use the D-pad to move focus and Select to activate an action or open the keyboard. Connect the TV and your color WiZ bulbs to the same local network. To sync while switching apps, select **Share entire screen** in Android’s sharing prompt. Return to the app tile and choose **Stop sync** to restore the original bulb state. The availability of captured frames depends on the TV firmware and playback source. [TV plan](../../docs/ANDROID_TV_PLAN.md)

## Automatic discovery

Open **Choose bulbs** on first use, or the **WiZ bulbs** card on Home. Tap **Find bulbs** and select a result, or enter its IPv4 address. **Test and add bulb** briefly changes that light and verifies restoration before adding it to the selection. Repeat for each bulb, then tap **Use _N_ WiZ bulbs** to save. You can remove individual bulbs and save the updated list. Android accepts up to 16 distinct WiZ addresses. If discovery comes back empty, retry or use manual entry. To reach the host LAN behind emulator NAT, launch with its current broadcast address, for example `adb -s emulator-5554 shell am start -S -W -n com.ambientlight/.MainActivity --es lanBroadcast 192.168.31.255`. Physical phones use their own network interfaces.

The APK targets SDK 36. On the standard API 37 emulator this uses the existing Internet permission for LAN traffic. If Android reports a permission error, the setup screen offers app settings and retry. Revisit runtime LAN permission when raising the target SDK. [Android local network permission](https://developer.android.com/privacy-and-security/local-network-permission)

## Live sync

In **Choose bulbs**, select **Two halves** or **Four corners** under **Screen layout**. Tap a selected address and use **Identify** to locate the bulb. Pick its side or corner as you face the screen, or choose **Full screen**. Several bulbs can share one area. **Use _N_ WiZ bulbs** saves the selection and both layouts' assignments. Back discards the draft.

Tap **Start sync** and choose what to share in Android’s screen-sharing dialog. Each bulb follows its assigned area of the shared screen or app. Bulbs set to **Full screen** use all of the shared content. Choose **Share entire screen** to follow the screen as you switch between apps. If Android can’t read a selected bulb’s starting state, it shows the IP address and cancels startup before sending colors. The APK contains the JavaScript bundle.

Reopen I'm bien light to see the running session. Tap **Stop sync**, use **Stop** in the ongoing notification, or end sharing with the Android sharing indicator. Turning the screen off also ends sync. The app sends each bulb its saved state and checks each reply. If restoration needs checking, Home lists the affected IPs, including after relaunch. Force-stopping the app can interrupt restoration. Allow notifications to see the app’s Stop action. [Android test plan](../../docs/ANDROID_TEST_PLAN.md#prepare-two-test-targets)

## Diagnostics

Open **Choose bulbs → Capture diagnostics → Start screen capture** to inspect the latest packed frame dimensions and center RGB without driving a bulb.

## Looks and tuning

Open the wide look card, choose **Film & series**, **Game** or **No look**, then preview a tile. Back discards the candidate. Apply saves it and updates the current session. Preview uses a bundled photo, illustrative swatches and the shared look’s cap, white temperature and response. Screen content stays private.

While sync is idle, drag **Bulb brightness** or use its step buttons to adjust the selected WiZ bulbs that are on, from 10% to 100%. **Mixed** means the bulbs report different levels. Stop returns the bulbs to the level they had when sync started.

On 1.6.6, use **Bulb power** on Home to turn all saved WiZ bulbs on or off, or open **Individual bulbs** to control one. Home reports each verified power state and names bulbs that could not confirm a change. Stop sync before using power. If you start sync after a power command, the app waits for its readback before starting capture.

During sync, drag **Brightness setting** or use its step buttons to change the saved 10–150% setting. At 100% the look runs as designed. At 150% it reaches 1.5× its intended peak, up to the bulb's 100% maximum. The slider and preview show your setting separately from the bulb's maximum. The sync setting applies when you release the slider. The response slider and step buttons cover 1–100%. A fast or calm game look can adjust the effective response. First run uses 100% brightness, 70% response and No look.

On upgrade from 1.6.2, the old 70% becomes 100% and an old 100% becomes 143%. Older saved bulb ceilings are converted once to the closest peak for the look you had applied. Your bulb, applied look, title tuning and response carry over.

## Find a look by title

In **Choose a look**, select **Find by title**, choose **Film & series** or **Game**, enter the title and tap
**Find look**. Film & series checks Wikipedia and TVmaze together. If both have an exact match, select the film
or series to preview. Add a year in parentheses to narrow the search. Select a suggested title when available,
or browse presets. Previously matched titles can be reopened offline. Game search uses Wikipedia.

Preview shows the source, genres, recommended preset and effective light settings. **Tune with AI** opens provider options. Choose Gemini or Groq, enter your own API key and save it. **Tune with Gemini** or **Tune with Groq** sends the public title, genres, summary and base preset values. The provider returns bounded brightness, warmth and vividness adjustments and a short reason. A successful result can be reused offline. You can replace or remove the provider key here. The app encrypts it with an Android Keystore key. Screen pixels and bulb details stay on the device.

Switch between **Use genre settings** and **Use AI adjustments** to compare the preview. Only **Apply** changes the running look. Back returns to the search result. Selecting a manual preset or **No look** clears the applied title and its adjustments. Brightness scaling applies after title tuning, and game looks may adjust response speed.
