# Android phone test plan

Use this runbook alongside the [seven development milestones](ANDROID_DEVELOPMENT_PLAN.md). All Android acceptance checks are pending. The Windows baseline passed 253 tests on November 28, 2026. Record each Android result with the Git revision, date, phone model, OS/API, target SDK, bulb model/firmware, build variant, expected result, observed result and evidence location.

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

**After milestone 1**, from the same project root, build and install the debug APK. For the first debug launch, start the template's Metro server from the Android workspace in a separate terminal and use `adb -s $serial reverse tcp:8081 tcp:8081`. Confirm a solid red test frame gives the expected core result. Repeat the offline tests with bundled JS.

```powershell
npm.cmd run build -w @ambientlight/core
Push-Location apps/android/android
try { .\gradlew.bat :app:assembleDebug } finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { throw 'Debug build failed' }
adb -s $serial install -r apps/android/android/app/build/outputs/apk/debug/app-debug.apk
```

## Prepare two test targets

1. **Fake bulb for direct-IP transport.** Save the JavaScript example from the development guide as `$env:TEMP\fake-bulb.mjs`. For a phone, change its bind address from loopback to the PC's Wi-Fi IPv4 address. Run `node "$env:TEMP\fake-bulb.mjs"`, keep both devices on the same private LAN and allow inbound UDP 38899 on that interface. Enter the PC address on the phone. Expect a `getPilot` packet on the PC and a reply on the phone. With a standard Android Studio emulator, keep the example bound to loopback and use the emulator's host alias `10.0.2.2`. End the responder with Ctrl+C before real discovery. [Fake-bulb example](DEVELOPMENT.md#trying-it-without-a-bulb)
2. **Failures and state verification.** The example returns a fixed pilot state. For adapter tests, use a stateful fake that records `setPilot` and answers the next read from the recorded state. Withhold an initial reply to exercise a missing snapshot. Inject a send error during restore to exercise the rejection path. A lost UDP datagram may still appear as a successful local send, so use independent readback for physical restoration.
3. **Physical phone and WiZ bulb.** Join the same Wi-Fi subnet and enable WiZ **Allow local communication** and **Allow All Control**. Record the bulb IP. Check that nobody is using desktop sync or testing scenes. Take a baseline reading with `npm.cmd run state -- --bulb $bulbIp` after setting `$bulbIp = Read-Host 'WiZ IPv4 address'`. Compare power, active mode, color channels or temperature, scene and dimming after Stop. Restore the baseline manually if an interrupted run leaves the light changed. [WiZ protocol](WIZ_PROTOCOL.md)

## Cases and expected results

| Step | Procedure | Pass evidence |
| --- | --- | --- |
| 1. Build | Install on a phone, render the core calculation, rerun the Windows suite. | Build versions, handset, expected and observed RGB, green regression result. |
| 2. Adapter | Subscribe, send to fake, verify reply address/port, unsubscribe and close. Repeat. Try an unreachable IP and deny LAN access where applicable. | Correct payload and sender, one callback per reply, no callback after close, actionable failure. |
| 2. Real bulb | Test manual IP first. Send a visible color, restore and read back. Then search with no IP entered. | Separate results for unicast and discovery. Found address matches the real bulb. Active state matches the baseline after restore. |
| 3. Capture | Feed a padded synthetic RGBA frame into the packing routine. On device, alternate red, green and blue in another app, then rotate. Deny consent on a fresh start. | Packed dimensions and channels match input, including the last pixel of each row. Colors stay correct after resize. Denial leaves the bulb untouched and the service idle. |
| 4. Background | Start the bundled build, unplug USB, switch to a changing clip for five minutes, rotate and reopen controls. | Bulb follows multiple visible transitions throughout. The UI shows the existing session and Stop works. |
| 5. Lifecycle | Double-tap Start/Stop, stop during startup, stop from the notification, revoke sharing, lock the phone, disable Wi-Fi during restore and force-stop the app in separate runs. | One engine and notification while active. Normal stops restore. Errors explain unavailable restoration. Relaunch after process death is idle and prompts on the next Start. Record actual bulb state after each interruption. |
| 6. Tuning | Discover or enter one bulb, start, change brightness cap and smoothing, stop, relaunch. Repeat using accessibility labels. | Both controls affect the running session. The original bulb state returns on Stop. Bulb choice and tuning persist. |

Use the Android CLI to inspect UI structure (`android layout --device $serial`) and capture screenshots when needed. An available AVD and the Android Emulator skill's `agent-device` can repeat navigation, permission-denial and error journeys. Record emulator results separately from physical phone results.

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
