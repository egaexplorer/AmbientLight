# Android phone test plan

Use this runbook alongside the [seven development milestones](ANDROID_DEVELOPMENT_PLAN.md). The emulator build check passed. On November 29 the user installed the standalone APK on a physical phone and confirmed the red swatch matched the emulator. The handset was a POCO F5 running Android 15 (API 35). Direct-IP bulb control passed from the emulator. The Windows baseline passed 253 tests on November 28, 2026. Record each Android result with the Git revision, date, phone model, OS/API, target SDK, bulb model/firmware, build variant, expected result, observed result and evidence location.

## Android TV preview

The preview adapts the landscape tablet layout for the remote and uses the same bundled Android APK. Follow the TV plan for the complete remote journey and physical-TV qualification. [TV plan](ANDROID_TV_PLAN.md)

On December 10, 2026, Android 1.6.5 diagnostics reached the stock sharing prompt, handled remote Back and captured red and blue from a separate test app. The 1.6.6 preview (build 13, target API 36, `b1c6aff` with the TV changes) was tested on `Television_1080p`, Android 16/API 36, at 1920 × 1080 and 320 dpi. Both launcher intents resolved. The TV launcher tile cold-started the bundled app with no Metro reverse.

| Check | Observed on TV |
| --- | --- |
| Setup and idle brightness | Opened the TV numeric keyboard, entered `10.0.2.2`, dismissed the keyboard with Back and tested and saved the loopback WiZ fixture. A discrete brightness step changed the independent readback from 61% to 56% at 3300 K. |
| Presets, search and font scale | Moved focus into the second preset row, opened Comedy, restored focus to its tile on Back, and applied it explicitly. The TV keyboard entered Wednesday and Back returned focus to the title field. The lookup opened the 2022 series in Preview. At 1.6× text, Home still exposed Start and the remote reached search, opened the keyboard and returned from search to the originating control. |
| Background capture | Granted whole-display sharing and left the app for a separate red/green/blue source. All 120 sampled WiZ writes outside color transitions matched over 301 seconds, with 40 matches per color. The capture service reported 10.00 FPS, 3,034 frames and zero send errors. |
| Stop and restore | Reopened the app from the TV launcher and selected **Stop sync** with the remote. Independent readback restored power on, 3300 K and 56% brightness. The app reported verified restoration and the fixture received no more writes after Stop. |
| Recovery on the final APK | Back from sharing returned to Home with a cancellation message. Simulated loss of the starting bulb state prevented sync and color writes. A simulated rejected restore showed **Check bulb restoration** and named the affected fixture address. Turning the TV emulator display off stopped projection and independently restored the pre-sync state. |
| Build and automated checks | `npm run check` passed 309 tests. Android TypeScript, the JVM frame-packing test, the bundled release build and APK signature verification passed. |

The five-minute run preceded a layout adjustment to fit the full Preview image and caption, and to put recovery alerts ahead of Home controls on TV. The updated APK retained the bulb address and the applied Comedy look on upgrade. The fixture run used unprotected Android app content and a local WiZ responder. Physical TV discovery, couch-distance usability, protected playback behavior, and physical phone acceptance remain open. Local evidence is in [the TV preview build directory](../apps/android/android/app/build/tv-preview/).

On December 10, the bundled YouTube for Android TV 5.30.301 reached its main activity on `Television_1080p` (`android-tv` x86, API 36, image revision 4). Android reported validated Ethernet and the activity logs showed no crash. The user's screenshot showed **YouTube is not supported on this device**, with an explanation that the device did not meet the technical requirements. Google requires certification for YouTube access from AOSP TV devices, and the emulator team acknowledged YouTube failures on TV system images after reports on API 34 and 36. Use a supported physical TV or streaming device to qualify official YouTube playback, and use the known-color test app for repeatable emulator capture checks. [YouTube device certification](https://developers.google.com/youtube/devices/living-room/announcements) · [Android Emulator issue](https://issuetracker.google.com/issues/518227413)

The separate `Google_TV_1080p_API_36` AVD (`google-tv` x86_64, image revision 4) booted and resolved the Play Store listing intent to its sign-in activity. The image had no bundled YouTube package, and the APK from `Television_1080p` contains only x86 native code. The new AVD supports x86_64 and arm64-v8a. YouTube playback remains unverified on the Google TV image.

## Emulator smoke result · November 29, 2026

Local branch `codex/android-bootstrap`, based on `32d7582` with the workspace changes. A clean npm install, Android type check, debug assembly and Windows suite (270 tests) passed. Installed `com.ambientlight` on the Android Studio x86_64 emulator (Android 17, API 37, app target 36) and launched with Metro. The Android layout reported the expected **RGB (255, 0, 0)**, and the screenshot showed the red swatch. Local evidence lives in `apps/android/android/app/build/android-smoke.png`. Debug APK SHA-256: `C21DB95B976DAA897FC33E00016D1847B8E1DAD9186A1262FC3C82ACB35C51BB`.

## Windows setup and build

Start a fresh PowerShell window. The first block works on the development PC today. Substitute the checkout path if it moves. For a clean-install check, run `npm.cmd ci` before the repository checks.

```powershell
Set-Location E:\Project\AmbientLight
node --version
npm.cmd --version
javac -version
android sdk list
npm.cmd run check
adb devices -l
```

Enable USB debugging on the phone, connect it, authorize the PC and select the serial listed as `device`. Record the handset and OS before testing.

```powershell
$serial = Read-Host 'Phone serial from adb devices'
adb -s $serial shell getprop ro.product.model
adb -s $serial shell getprop ro.build.version.sdk
```

With the Android workspace installed, from the same project root, build and install the debug APK. For the first debug launch, start the template's Metro server from the Android workspace in a separate terminal and use `adb -s $serial reverse tcp:8081 tcp:8081`. Confirm a solid red test frame gives the expected core result. Repeat the offline tests with bundled JS.

```powershell
npm.cmd run build -w @ambientlight/core
Push-Location apps/android/android
try { .\gradlew.bat :app:assembleDebug } finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { throw 'Debug build failed' }
adb -s $serial install -r apps/android/android/app/build/outputs/apk/debug/app-debug.apk
```

## Start the phone emulator from PowerShell

For an interactive display in Android Studio, open **Running Devices**, click **+**, and select **Medium Phone API 37.0**. If the phone was started headless from PowerShell, stop that instance before launching it in Studio.

On the development PC, Android Studio's SDK at `E:\Android_Studio\Android_SDK` contains the emulator and the API 37.0 Google Play system image. A shell may point `ANDROID_HOME` at the SDK under `%LOCALAPPDATA%`, which lacks those components and can trigger a download. Use the Android Studio SDK for this session.

```powershell
$env:ANDROID_HOME = 'E:\Android_Studio\Android_SDK'
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$adb = Join-Path $env:ANDROID_HOME 'platform-tools\adb.exe'
& $adb devices -l
Start-Process -FilePath (Join-Path $env:ANDROID_HOME 'emulator\emulator.exe') `
    -ArgumentList @('-avd', 'Medium_Phone_API_37.0', '-no-window') -WindowStyle Hidden
```

Reuse the phone if it is already running. Once it appears in `adb devices -l`, check `& $adb -s emulator-5554 shell getprop sys.boot_completed`, substituting the serial shown by ADB. A value of `1` confirms Android has finished booting. Run from a shell that can write to the AVD directory in the Windows user profile.

## Prepare two test targets

1. **Fake bulb for direct-IP transport.** Save the JavaScript example from the development guide as `$env:TEMP\fake-bulb.mjs`. For a phone, change its bind address from loopback to the PC's Wi-Fi IPv4 address. Run `node "$env:TEMP\fake-bulb.mjs"`, keep both devices on the same private LAN and allow inbound UDP 38899 on that interface. Enter the PC address on the phone. Expect a `getPilot` packet on the PC and a reply on the phone. With a standard Android Studio emulator, keep the example bound to loopback and use the emulator's host alias `10.0.2.2`. End the responder with Ctrl+C before real discovery. [Fake-bulb example](DEVELOPMENT.md#trying-it-without-a-bulb)
2. **Failures and state verification.** The example returns a fixed pilot state. For adapter tests, use a stateful fake that records `setPilot` and answers the next read from the recorded state. Withhold an initial reply to exercise a missing snapshot. Inject a send error during restore to exercise the rejection path. A lost UDP datagram may still appear as a successful local send, so use independent readback for physical restoration.
3. **Real WiZ bulb.** Use the emulator through the PC network for routine tests. Use the physical phone for handset-specific behavior and final acceptance. Join the same Wi-Fi subnet and enable WiZ **Allow local communication** and **Allow All Control**. Record the bulb IP. Check that nobody is using desktop sync or testing scenes. Take a baseline reading with `npm.cmd run state -- --bulb $bulbIp` after setting `$bulbIp = Read-Host 'WiZ IPv4 address'`. Compare power, active mode, color channels or temperature, scene and dimming after Stop. Restore the baseline manually if an interrupted run leaves the light changed. [WiZ protocol](WIZ_PROTOCOL.md)

## Cases and expected results

| Step | Procedure | Pass evidence |
| --- | --- | --- |
| 1. Build | Install on a phone, render the core calculation, rerun the Windows suite. | Build versions, handset, expected and observed RGB, green regression result. |
| 2. Adapter | Subscribe, send to fake, verify reply address/port, unsubscribe and close. Repeat. Try an unreachable IP and deny LAN access where applicable. | Correct payload and sender, one callback per reply, no callback after close, actionable failure. |
| 2. Real bulb | Test manual IP first. Send a visible color, restore and read back. Then search with no IP entered. | Separate results for unicast and discovery. Found address matches the real bulb. Active state matches the baseline after restore. |
| 3. Capture | Feed a padded synthetic RGBA frame into the packing routine. On device, alternate red, green and blue in another app, then rotate. Deny consent on a fresh start. | Packed dimensions and channels match input, including the last pixel of each row. Colors stay correct after resize. Denial leaves the bulb untouched and the service idle. |
| 4. Background | Start the bundled build with Metro disconnected. On the emulator, remove the Metro port reverse. Switch to another app with a changing scene for five minutes, rotate and reopen controls. | Bulb follows multiple visible transitions throughout. The UI shows the existing session and Stop works. |
| 5. Lifecycle | Double-tap Start/Stop, stop during startup, stop from the notification, revoke sharing, lock the phone, disable Wi-Fi during restore and force-stop the app in separate runs. | One engine and notification while active. Normal stops restore. Errors explain unavailable restoration. Relaunch after process death is idle and prompts on the next Start. Record actual bulb state after each interruption. |
| 6. Tuning | Discover or enter one bulb, start, change brightness cap and smoothing, stop, relaunch. Repeat using accessibility labels. | Both controls affect the running session. The original bulb state returns on Stop. Bulb choice and tuning persist. |

Use the Android CLI to inspect UI structure (`android layout --device $serial`) and capture screenshots when needed. An available AVD and the Android Emulator skill's `agent-device` can repeat navigation, permission-denial and error journeys. Record emulator results separately from physical phone results.

## Four-bulb sync

The Android headless task and Windows controller tests use four simulated WiZ addresses with distinct starting states. They verify delivery of the same captured color and per-address restoration. Android also covers one failed restore readback, a missing startup reply, Stop during startup, and migration from a saved single bulb.

On December 8, 2026, `npm run check` passed 301 tests. `npm run android:typecheck` and Gradle `:app:testDebugUnitTest` and `:app:assembleRelease` passed. The Android 1.6.4 APK (build 11) passed signature verification. The copy on Drive matches the local SHA-256 `69544e594dbbfd2f0a385d7d31a8eb9f41837068e8202cdbb65e32c565ccc5a6`. [Android test APK](PROJECT_GUIDE.md#project-files-on-google-drive)

The area tests also use four distinct colors to verify routing through the Windows controller and Android headless task. They cover settings reload, changing a single quadrant, shared assignments, full-frame output, odd frame sizes, rotation, independent keep-alives, and individual restoration.

For physical acceptance, record four WiZ addresses and each bulb’s starting state using the procedure above. Run Windows and Android separately. Save four assignments, reopen setup to check them, and sync a four-color pattern. Swap two colors, check all four bulbs again, then Stop and compare each readback with its own starting state. On Android, show the pattern in another app and stop from the notification.

### Screen-area acceptance on December 10, 2026

- Windows discovery received replies from four powered-on WiZ bulbs at `192.168.31.25`, `192.168.31.88`, `192.168.31.175`, and `192.168.31.236`. A Windows GDI run in an isolated app profile matched the expected RGB readback at all four addresses before and after exchanging two corner colors. Stop restored all four starting states by readback. The Windows picker kept the saved area on Cancel and applied the new area on Save.
- The Android API 37 Pixel Tablet emulator found no bulbs by broadcast. All four passed **Test and add bulb** by IP. **Identify** changed the selected bulb and verified its restoration. The four assignments survived reinstall and restart. With the release APK sharing the entire screen, a separate full-screen app changed two corners in place. Both patterns matched at all four addresses. The service reported 9.90 FPS at 96 × 60 in the short run. Notification Stop ended capture and all four bulbs reported their own starting states.
- `npm run check` passed 320 tests. Android type-checking, Gradle `:app:testDebugUnitTest`, and `:app:assembleRelease` passed. The local Android test APK SHA-256 is `D7CC172DAC0398677A05128C8CC692EC59449703888673B3881583A65F5C3F98`.

### Two-half layout and scanner timings

- The Windows picker passed Save, Cancel, restart, and switching between the two saved layouts with test addresses. The Windows controller and Android background task tests verified left/right routing and per-bulb restoration with simulated bulbs. Android also verified that changing the left half sends no new color to bulbs on the right.
- The shared scanner tests compare direct sampling with packed regions using odd dimensions, RGB and BGRA, custom sampling steps, rotation, and a capture buffer that gets reused. A Windows Node.js benchmark used eight varied frames per size and checked that both scanners returned identical colors and scene differences. The median values below include area packing, color analysis, scene comparison, and history copies. They measure processing time before bulb I/O.

| Active areas | Windows 64×36 | Android tablet size 96×60 | Android portrait size 96×213 |
| --- | ---: | ---: | ---: |
| Full screen | 45.1 → 42.1 µs | 116.4 → 105.7 µs | 409.4 → 385.6 µs |
| Two halves | 51.5 → 44.3 µs | 125.7 → 112.9 µs | 407.3 → 401.0 µs |
| Four corners | 54.1 → 44.7 µs | 122.1 → 108.1 µs | 406.7 → 388.8 µs |
| Two halves and full screen | 100.6 → 51.8 µs | 236.6 → 156.0 µs | 815.0 → 461.6 µs |
| Four corners and full screen | 97.5 → 52.3 µs | 233.2 → 140.3 µs | 816.3 → 462.9 µs |

- `npm run check` passed 326 tests. Android type-checking, JVM tests, and release assembly passed. The local APK SHA-256 is `EA5627005FFEEFF0CFBCFB8C2AD7A489F0ADEF01164824135BD6D90DD19B7648`.
- The Android picker device check was blocked at boot. The SDK is missing the Android 36 Google Play x86_64 tablet image required by the `Medium_Tablet` profile.

## Brightness while idle

On Home, drag **Bulb brightness** through several positions while sync is idle. Verify that the bulb changes
during the drag and that an independent readback matches the final position. With multiple bulbs, check mixed
levels, off bulbs, and a missing reply. Start sync immediately after an adjustment. Home should switch to
**Brightness setting** while running. Stop and verify that the last idle level returns. Repeat with the step
buttons and with TalkBack on a connected handset.

On December 8, 2026, the Windows controller set a real WiZ bulb to 64% and the Android sync task running under
Node used 52%. Both ran with synthetic frames and an actual LAN bulb. Independent readback confirmed that Stop
restored the adjusted level and original white mode for each path. The test then restored 3435 K at 43%.
[WiZ protocol measurements](WIZ_PROTOCOL.md#brightness-only-adjustment)

For Android 1.6.5 (build 12), all 309 repository tests passed, as did Android type-check, native unit tests,
the release APK build, and APK signature verification. The Drive upload matches local SHA-256
`85426392e562d7750ae80b48174faeee1e3176a3d97af5aa54d4fe98d171525c`. The physical handset slider check remains open.
[Download the Android 1.6.5 APK](https://drive.google.com/file/d/1GBhqHkery4MbRiWjnwgyeqETg6KI3u2O/view?usp=drivesdk)

## Manual bulb power

Save at least two bulbs with different power states. On Home, verify the group and individual states with an
independent read. Use **Individual bulbs** to change just one, then use **Turn all off** and **Turn all on**.
Check that turning a bulb back on keeps its remembered mode and brightness and refreshes **Bulb brightness**.
Take one bulb offline and confirm that the other responds and Home names the bulb whose change it could not verify.
Start sync immediately after a power change, then Stop and independently verify the power that was set before Start.
While sync is active, Home directs the user to stop before changing power. Include the configured BARDI bulb in
the Windows run and repeat the Android Home controls with a TV remote. Restore the hardware's starting state after testing.

Automated fixtures cover WiZ partial results, an applied command whose reply was lost, BARDI power readback, and
restoration after a manual power change. The Windows controller test also holds a pending power write while Start
waits, and checks that another power write is rejected during sync.

The local 1.6.6 build 13 candidate passed all 315 repository tests, Android TypeScript, Gradle JVM tests, release
assembly, and APK signature verification. Its SHA-256 is `b9cf30144d0b235ae4ba99d6ee23b9f0bb2b33c3f6dd1fcf947fa234dd96e9fa`.
The uploaded Drive APK matches that checksum. [Test APK downloads](PROJECT_GUIDE.md#project-files-on-google-drive)
The Windows Home render check covered one bulb, mixed WiZ and BARDI targets, and the active-sync message.
Physical bulb and device acceptance for these controls is pending. [Local APK](../apps/android/android/app/build/outputs/apk/release/app-release.apk)

## Image quality and performance

Use an ordinary local clip with vivid primaries, pale colors, muted green, white, black and rapid cuts. Compare the reported core output with existing color fixtures and judge the room by eye. Record protected playback separately with app, OS and device details. A black frame can also represent a dark scene.

Run the same clip for **15 minutes at 10 FPS**, then repeat at **20 FPS** with the same phone, orientation, bulb, tuning, starting thermal conditions and screen brightness. Count processed frames per elapsed second separately from UDP sends, since the core suppresses unchanged colors. Timestamp acquisition, consumption and send in a common monotonic timebase to obtain frame age and capture-to-send time. Film the phone and bulb together to measure visible latency across several known cuts. Record thermal status before and after and note stalls or throttling.

| Requested FPS | Achieved FPS | Frame age / capture-to-send (median, p95 ms) | Visible delay (ms) | Thermal state and stalls |
| --- | --- | --- | --- | --- |
| 10 (phone default) | Pending | Pending | Pending | Pending |
| 20 (comparison) | Pending | Pending | Pending | Pending |

## Internal APK sign-off

After milestone 7 configures internal release signing, run from the project root. Supply signing credentials outside the repository. Keep the same application ID and internal key across upgrades, and increment the version code.

```powershell
Push-Location apps/android/android
try { .\gradlew.bat :app:assembleRelease } finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { throw 'Release build failed' }
$apk = 'apps/android/android/app/build/outputs/apk/release/app-release.apk'
Get-FileHash $apk -Algorithm SHA256
& "$env:ANDROID_HOME\build-tools\36.0.0\apksigner.bat" verify --verbose --print-certs $apk
if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed' }
adb -s $serial install $apk
```

- [ ] On a clean test phone, verify the intended internal signing certificate, unplug USB and launch from the phone launcher. Complete discovery, tuning, cross-app sync and restore without Metro.
- [ ] On a phone with the previous internally signed build and saved settings, install the candidate with `adb -s $serial install -r $apk`. Verify settings and repeat the start/stop journey.
- [ ] Attach APK version/code, SHA-256, certificate fingerprint, build revision, Windows regression result, physical test records and performance measurements to the handoff. Record failed or unavailable checks explicitly before declaring the APK ready.
On November 29, the bundled release variant installed over the debug APK on emulator-5554. After removing the Metro port forward, a cold launch displayed RGB (255, 0, 0).

On November 29, version 1.1 (code 2) passed direct-IP emulator testing with react-native-udp 4.1.7. The stateful loopback fake at 10.0.2.2:38899 recorded a 3300 K / 61% baseline, 4000 K / 45% test, and 3300 K / 61% restore, each verified by getPilot. A second run with the responder stopped displayed a getPilot timeout. Android type-check and 270 Windows tests passed. The user then entered 192.168.18.253 in the emulator, observed the real bulb change color, and reported that the app passed its restoration readback. The 1.2 entry below covers the broadcast test.

November 29, version 1.2 (code 3): default emulator broadcast returned no bulbs. Supplying the host Wi-Fi broadcast (192.168.18.255) returned 192.168.18.253 without entering a bulb IP. The Kotlin socket enables broadcast before sending; react-native-udp 4.1.7 setBroadcast crashed on this emulator. Direct-IP testing still uses that library. Physical phone broadcast awaits final acceptance.

November 29, version 1.3 (code 4), API 37 emulator. A separate solid-color activity produced exact red (255,0,0), green (0,255,0), and blue (0,0,255) center pixels at 96 × 213 in portrait and 96 × 43 in landscape. Cancelling consent stayed idle. Android system revocation stopped the service and cleared the projection. The ongoing notification offered Stop with notification permission granted. The JVM test covers row padding, noncontiguous pixels, nonzero buffer start and a short final row. Android type-check, JVM test, release assembly and the 270 Windows regression tests passed. Physical phone acceptance is deferred.

## Live sync result · November 29, 2026

Tested the bundled release APK 1.4 (code 5) on `emulator-5554` (Android 17/API 37, `sdk_gphone64_x86_64`, app target 36). The worktree was `codex/android-bootstrap` at `32d7582` with local Android changes. The APK cold-launched with no Metro port reverse or listener.

- Desktop and CLI sync were idle before the run. The prior address `192.168.18.253` timed out. Windows WiZ discovery and the desktop configuration both identified `192.168.31.23` (ESP25_SHRGB_01, firmware 1.38.0). The initial `getPilot` reported power on, scene 0, 5000 K and 30% dimming.
- A separate full-screen Android app cycled solid red, green and blue every 10 seconds. The independent Windows probe matched the expected bulb color on 97 of 97 readbacks over 307.324 seconds in portrait. It sampled steady parts of each color phase. During the portrait test the engine held 10.00 processed FPS, with a largest gap of 163 ms and zero stream errors.
- On rotation the same run stayed active and capture resized from 96 × 213 to 96 × 43. In landscape all 11 readings matched over another 33.832 seconds. The same session remained active when the controls reopened. Use `android layout --no-idle` when inspecting the controls during a run because the live counters update continuously.
- Tapping **Stop sync** ended the service. An independent `getPilot` confirmed power on, scene 0, 5000 K and 30% dimming. The baseline returned through the app’s Stop path.
- The user reported that live sync looked good to them.
- Windows `npm.cmd run check` passed all 270 tests. Android `npm.cmd run android:typecheck`, Gradle `:app:testDebugUnitTest` and `:app:assembleRelease` passed. The POCO F5 remains reserved for handset-specific work and final acceptance.

The [APK used for this emulator run](../apps/android/android/app/build/milestone-4/app-tested-1.4.apk) has SHA-256 `E65C529F0D5B88E953776AD80F9558EB0A9FA6F4AAF8AAD9FDD885F437642FF2`. Local evidence is under `apps/android/android/app/build/milestone-4`, including the pre/post raw state, portrait and landscape readbacks, and foreground service samples.

The merge review covered the shutdown error paths with simulated restore, socket-close and bind failures. The tested emulator APK above preserves the earlier hardware result. The current release build includes the review fixes.

## Stop and recovery result · November 29, 2026

Tested bundled APK 1.5 (code 6) from `codex/android-stop-recovery`, based on `13a79b0`, in the existing `E:\Project\AmbientLight` checkout. The emulator was `emulator-5554`, Android 17/API 37, with Metro disconnected. Desktop sync was idle. Before each real-bulb run, an independent Windows `getPilot` read the ESP25_SHRGB_01 at `192.168.31.23` (firmware 1.38.0) as on, scene 0, 5000 K and 30% dimming.

| Case | Observed result |
| --- | --- |
| Repeated Start and Stop | Two successive runs each had one service. The app confirmed restoration and independent readback matched the baseline after each Stop. |
| Stop during startup | A delayed loopback fixture held the startup reply for 900 ms. The service was in `starting` while reading the bulb. Stop returned the app to idle. The fixture recorded two `getPilot` packets and zero `setPilot` packets. |
| Notification Stop | The ongoing notification stopped the service and readback matched the baseline. |
| Android sharing indicator | Revoking screen sharing stopped the service. The controls reported that screen sharing ended and restoration was verified. Independent readback matched. |
| Screen-off | The initial build kept running when the emulator screen turned off. An explicit screen-off handler fixed it. The rebuilt service exited while the screen was off. The controls reported the stop reason after wake, and readback matched. |
| Network loss during Stop | Wi-Fi and cellular data were disabled on the emulator. The service exited and the controls reported that restoration could not be verified. The bulb still reported red at 100%. After reconnecting, the Windows probe restored and verified the baseline. |
| Force-stop | Android killed the service while the bulb was blue at 100%. Relaunch showed an idle app, and the next Start requested new consent. The Windows probe restored and verified the baseline. |

Windows `npm.cmd run check` passed all 270 tests. Android type-check, Gradle `:app:testDebugUnitTest` and `:app:assembleRelease`, and simulated startup cancellation and network loss checks passed. The [1.5 APK](../apps/android/android/app/build/outputs/apk/release/app-release.apk) SHA-256 is `4DCF2F98D9BEFA954787E92828C5E2988D5835D2D78E03FCC662DF60F4D18F0D`. Case logs and raw readbacks are under `apps/android/android/app/build/milestone-5`. The POCO F5 remains reserved for final acceptance.

## Milestone 6 — phone controls

December 3, 2026. Branch `codex/android-milestone-6`, based on `bf19ec8`. Bundled APK **1.6 (7)**, debug-key release variant, API 37 x86_64 emulator, app target 36. Local case logs, screenshots, UDP traces and independent bulb readbacks are in `apps/android/android/app/build/milestone-6/`. The final APK SHA-256 is `AD985D30B52344FE93A11EEC34175E540E98E2D8A5008DC9ED9A33D747291D42`.

| Check | Observed |
| --- | --- |
| Setup | First use offered Choose bulb. Invalid IPv4 showed an inline error. With the loopback fixture offline, search offered retry and manual entry. A failed replacement kept the verified bulb. With the host broadcast hint on a cold launch, the emulator discovered the real bulb at 192.168.31.23. The visible test returned it to its original off state by independent readback. |
| Live controls | The real bulb was ESP25_SHRGB_01, firmware 1.38.0. One cross-app run stayed on the same run ID through Sci-fi, Horror, Racing, Cozy and No look. Observed dimming was 85%, 45%, 85%, 95% and 90% respectively. The effective speed showed 95% for Racing and 40% for Cozy. Brightness and user response changed while syncing. The run recorded 368 frames at 9.99 FPS with zero reported errors. |
| Restore | The room initially reported power off, 4000 K, 100%. Tests temporarily powered it on to verify the full active-state snapshot. Home Stop and notification Stop each restored on, 4000 K, 100% by independent readback. The test harness then restored the original off state and verified its remembered settings. |
| Recovery | Consent cancellation returned to Ready. Startup cancellation against the delayed fixture recorded two reads and zero writes. System revocation and screen-off ended the service with verified restoration. An offline fixture at Stop produced Check your bulb. Force-stop during sync left a pending warning on cold launch and required fresh sharing consent. |
| Design and accessibility | Inspected Home, Choose a look and Preview on the phone emulator and at 1920 × 1080. Also exercised 1.6× font scale, directional focus, Back, and the installed TalkBack service. The picker screenshot shows TalkBack focus. Spoken text and couch-distance legibility still need human evaluation. |
| Regression | Before changes, the Windows suite passed 270 tests. After changes, all 273 tests passed, including Android settings and session-update cases. Android type-check, JVM tests and standalone release assembly passed. |

The multi-look hardware run used the 1.6 candidate with SHA-256 `2E15E47122980326FF617EFE086CA437768C7D14BB38332DEAF96995F7C210E8`. Later revisions enlarged wide-screen controls and tied the swatch to successful local UDP sends. On the final APK, independent reads during cross-app capture showed Sci-fi at 85% and Horror at 45%. Home showed Last sent color. Stop restored 4000 K at 100%, and the room was returned to its original off state. Cold launch retained the real bulb, applied Sci-fi, 90% user ceiling and 70% response. The fixture was stopped and emulator display and accessibility settings were restored.

The POCO F5 was deferred by the owner. Physical TV compatibility, remote acceptance, internal signing and the longer handset performance checks are still open.

## Milestone 6.1 — Title-based looks

The 1.6.1 APK (version code 8) was built on `codex/android-title-looks` with bundled JavaScript and the local test signing key. The APK SHA-256 is `58295070C27C7EA6AF188506D21C510160574ACC9598D1723FC51FC5C503B9B8`. Test device was the Android 17/API 37 emulator.

| Check | Observed result |
| --- | --- |
| Same-signer upgrade from 1.6 | The release APK installed in place and retained the saved WiZ bulb, Sci-fi preset, 90% brightness ceiling and 70% response. |
| Live title sources | Wikipedia returned Dune (2021 film) and Dune (1984 film) with Sci-fi, and DreadOut with Horror. TVmaze returned Wednesday (2022) with Comedy. |
| Offline and stale results | After cold launch with emulator Wi-Fi and mobile data disabled, Wednesday opened its cached preview. An unseen title showed a connection message and kept Browse presets available. An isolated delayed film response left the newer Wednesday preview in place. |
| AI | Emulator key entry, save, deliberate Groq rejection and removal worked. A separate emulator fixture showed a simulated Gemini adjustment, switched between genre and AI versions and applied the result. Automated cases covered both adapters, payload fields, cache keys, timeout and invalid output. A successful live AI response still needs a valid provider key. |
| Layout and input | Captured search and preview on the 1080 × 2400 phone and 1920 × 1080 tablet. Verified keyboard dismissal and Back from preview. On the tablet, exercised directional input and checked that search controls remained reachable at 1.6× text scaling. TalkBack bound on the phone emulator for the picker smoke check. |
| Real bulb | On the same running session, search and Back left Sci-fi applied. Apply changed the look to Wednesday and the service kept its original run ID. Stop restored power on, 4000 K and 100% by independent readback. The test returned the room to its original power-off state with the same remembered settings. |

Windows `npm.cmd run check` passed 277 tests. The Android TypeScript check, Gradle `:app:testDebugUnitTest` and `:app:assembleRelease` passed. The physical POCO F5 run remains deferred. Evidence and the [bundled APK](../apps/android/android/app/build/title-looks/im-bien-light-1.6.1.apk) are local build artifacts. [Phone search](../apps/android/android/app/build/title-looks/phone-search.png) · [Tablet preview](../apps/android/android/app/build/title-looks/tablet-match.png) · [Simulated AI comparison](../apps/android/android/app/build/title-looks/phone-ai-comparison.png)

## Shared brightness scaling · 1.6.2

The APK was built on Windows on December 5, 2026. Its manifest reports package `com.ambientlight`, version 1.6.2, version code 9, minimum SDK 24 and target SDK 36. The APK includes the JavaScript bundle and verifies with the Android debug signing key. SHA-256 is `9B518B9AFA1251F3ADFCB3338CCE04C39860688192C4202745CC47C9B50390D8`. [1.6.2 APK on Drive](https://drive.google.com/file/d/1mTXPIanIRxtBWUC_uKQOY-5lDQc_8kbB/view?usp=drivesdk)

`npm.cmd run check`, `npm.cmd run android:typecheck`, `:app:testDebugUnitTest` and `:app:assembleRelease` passed. The Android settings tests compare the Windows and Android calibration for Horror and No look. They cover saving and reloading a converted record, retaining the bulb, look and response, converting an AI-tuned look, and keeping a versioned 100% setting.

## 100% brightness baseline · 1.6.3

The Windows suite, Android type-check, Gradle unit tests and release build passed. The tests cover the shared 10–150% range, Windows and Android output parity, AI tuning, CLI flags, Windows shortcuts, and settings migration. The APK from that run reported version 1.6.3, build 10. It contained the JavaScript bundle and its signature verified. Its SHA-256 was `4588B913C70D6F485D030741EAE7730DB4E3F8B156973BC3E7C1A8D4C07993C3`.

On December 8, 2026, the current standalone APK was uploaded to the project Drive folder. Its manifest reports `com.ambientlight` version 1.6.3, build 10. The JavaScript bundle is included, the Android debug signature verifies, and Drive reports the same SHA-256 as the uploaded file, `24AE86B523BFF8A2FBDA9B4D4A7030DB40B708C14124DB053DD85973B10953BC`. [Android 1.6.3 APK on Drive](https://drive.google.com/file/d/1dYt5oRzC-GmklJG57d7cW8PFyXqVaDwW/view?usp=drivesdk)

Device verification is pending. Check that the 1.6.2 defaults migrate to 100% and a 1.6.1 Horror ceiling of 35% migrates to 78% with a bulb peak of about 35%. Relaunch and check the saved value. Try tapping and dragging both Android sliders, cancel a drag, and verify endpoint and step-button behavior with TalkBack. Compare Home and Preview with a real bulb at 50%, 100%, and 150%, then check that Stop restores the saved state. [Migration rules and expected peaks](UI_REUSE_PLAN.md#brightness-and-android-migration)

## Stronger AI tuning

The shared tuning steps now make a larger change on Windows, Android and the CLI. The Android room preview uses
the effective temperature change to vary its tint. `npm run check` passed 290 tests, including Android preview
and saved-look coverage, and `npm run android:typecheck` passed. The 1.6.3 APK on Drive predates this change.
The real-bulb comparison and a live Gemini response on Android are still pending.

## Look preview lamp prototype

On December 5, 2026, tested a bundled release APK built from `4e358de` plus the local changes on a temporary Medium Phone emulator (Android 17/API 37, app target 36). Used a loopback bulb fixture for setup. At 100% brightness, the same sample produced a visibly dimmer lamp in Horror than in Sci-fi. The full room, details and Apply action fit at 1080 × 2400 in portrait and 1920 × 1080 in landscape. Back returned to the picker, and Home still showed No look applied. [Horror phone](../apps/android/android/build/look-preview/horror-phone.png) · [Sci-fi phone](../apps/android/android/build/look-preview/scifi-phone.png) · [Sci-fi tablet](../apps/android/android/build/look-preview/scifi-tablet.png)

`npm.cmd run check` passed all 282 tests, and `npm.cmd run android:typecheck` and `:app:assembleRelease` passed. The preview tests also cover Romance, No look, brightness scaling, and switching between the base and tuned title look.

## Prerendered look photos

The bundled release build from `4e358de` plus the local changes contains all 15 approved 975 × 650 JPEGs and the original room photo. Verified each preset’s mapping and compared the JPEG hashes inside the APK with the source assets. `npm.cmd run check` passed all 283 tests. Android type-check, `:app:assembleRelease` and APK signature verification passed. Tests cover the untinted baseline, changes in bulb peak and AI warmth, and vividness in the swatches. [Local Android test build](../apps/android/android/build/look-photo-verification/im-bien-light-look-photos.apk)
