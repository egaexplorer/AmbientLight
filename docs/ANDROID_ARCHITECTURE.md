# Android phone architecture

The Android app captures its own display and sends the same color to selected WiZ bulbs over the local network. The standalone APK runs with bundled JavaScript. The foreground service keeps capture and sync active while a video or game is foregrounded.

## Runtime ownership

React Native owns the phone controls and coordinates the sync session while another app is on screen. Kotlin connects that session to Android's screen-sharing APIs and keeps capture alive in a foreground service. The shared TypeScript core runs inside React Native on the phone and turns captured pixels into the same WiZ commands used on Windows.

```mermaid
flowchart TD
    subgraph RN["React Native app · TypeScript"]
        UI[Phone controls]
        Owner[Background session coordinator]
        Capture[ScreenCapturer adapter]
        Socket[UdpSocket adapter]
    end
    subgraph Native["Android app · Kotlin"]
        Activity[Activity and consent bridge]
        Service[Foreground capture service]
        Reader[Virtual display and image reader]
    end
    subgraph Core["Shared TypeScript core · reused on Windows"]
        Session[SyncSession] --> Engine[SyncEngine]
        Engine -->|calibrated color| Wiz[WizLight]
    end
    subgraph System["Android OS"]
        Consent[System screen-sharing dialog]
    end
    UI -->|start, tune or stop| Owner
    Owner -->|state and occasional preview| UI
    Owner -->|request capture| Activity
    Activity -->|launch| Consent
    Consent -->|user decision| Activity
    Activity -->|start after approval| Service
    Service -->|owns| Reader
    Reader -->|latest packed frame| Capture
    Capture -->|pixels on request| Engine
    Owner -->|start, update or stop| Session
    Wiz -->|send and receive| Socket
    Socket <-->|UDP 38899| Bulb[Selected WiZ bulbs]
    Service -->|notification Stop or projection revoked| Owner
```

| Owner | Responsibility and lifetime |
| --- | --- |
| React Native controls | Send user actions to the coordinator and observe its current state on mount or resume. Leaving the controls detaches the observer while capture continues. |
| Kotlin activity and consent bridge | Launch Android's consent dialog after the user taps Start. Pass an approved grant to the service or report cancellation to the coordinator. |
| Kotlin foreground service | Own the foreground notification, projection, virtual display, reader and latest packed frame. Deliver stop and capture-size events even when the activity is absent. |
| Service-backed Headless JS task | Keep one coordinator alive through activity recreation. Own the capturer adapter, one UDP socket shared by the selected bulbs, and one core session. The UI reads the run ID, bulb addresses, phase and diagnostics from the service when it reopens. |
| Shared TypeScript core | Own WiZ encoding, discovery, state snapshots, color analysis, smoothing, white routing, calibration, send suppression and restore attempts. Keep platform dependencies in the app. [Session](../packages/core/src/sync/session.ts) · [Engine](../packages/core/src/sync/engine.ts) |

## From Start to Stop

1. **Choose bulbs.** Discover on the active Wi-Fi network or accept a validated IPv4 address. Bind the socket to an ephemeral port and receive replies there. The explicit readiness check briefly changes one light before adding it to the selection. Save the selection after the user confirms it. Handle OS/target-specific LAN access before reporting a network timeout. [WiZ checks](../packages/core/src/wiz/check.ts) · [Android LAN permissions](https://developer.android.com/privacy-and-security/local-network-permission)
2. **Acquire capture.** Reserve a single start attempt. Request fresh system consent. On approval, promote the service with the media-projection type, obtain the projection, register its callback and create one virtual display. Denial returns to idle. If Stop arrives during consent or startup, invalidate the attempt and dispose of any late grant or resources. [Projection lifecycle](https://developer.android.com/media/grow/media-projection)
3. **Run the loop.** Once the first complete frame arrives, the service starts one Headless JS task. The task starts one core session with restore enabled. Missing or incomplete bulb state ends startup before the first color send and reports the error in the controls. Render at about 96 px wide, preserving aspect ratio. Acquire the latest of two reader images, copy valid pixels using row and pixel stride, release each image, and publish only a complete frame. Expose the latest packed RGBA frame and its dimensions through the existing pull interface. The app passes its bytes over the React Native bridge as Base64 and decodes them into a byte array. A reader swap on resize must leave any frame already being processed valid. [Frame format](../packages/core/src/color/types.ts) · [Capture interface](../packages/core/src/sync/types.ts)
4. **Stay active.** Begin at 10 FPS, with one capture in flight. Keep frames in memory on the phone. Send only WiZ commands to the bulb. Keep display previews small and throttle UI updates independently of sync. On return from another app, reattach to the active session. Pass complete calibration settings when updating brightness through `SyncSession.update()` so sibling settings survive its shallow option merge.
5. **Stop once.** App Stop, notification Stop, projection revocation and screen-off converge on the same shutdown. Stop exposing frames and signal the task. Let any in-flight step settle so the engine can shut down. Let the core send its saved state while UDP is open. The Android task compares a fresh `getPilot` reply with its startup snapshot and reports when verification fails. The controls show when Android ended sharing or the screen turned off. Then close the caller-owned capturer, socket, display, reader, projection and service, and remove the notification. Partial startup failures release only acquired resources. Ignore callbacks from an older session. [UDP contract](../packages/core/src/wiz/socket.ts)

## State and failure boundaries

App-private SharedPreferences store the verified IPv4 address list, brightness, response, category-qualified look and settings version. Version 3 migrates a saved single bulb into the list. The service starts its headless task with the selected addresses from the consent request and a settings snapshot. The visible activity and headless task share the application’s ReactHost. Committed tuning changes target the running session by run ID and pass the complete calibration, pace and hue to its queued update method. Each bulb’s original snapshot survives engine updates. The UI samples the latest sent color at diagnostic-report cadence. [Brightness migration](UI_REUSE_PLAN.md#migrate-saved-android-settings-once)

The native service records every participating address before starting the task. Normal shutdown verifies each restore by readback and retains only unconfirmed addresses. After process death the app opens idle, reports the unresolved addresses and asks for fresh consent on Start. Grant, bulb snapshots and frame bytes live only in memory.

The Headless JS task uses the shared engine’s timer at 10 FPS. The prototype uses react-native-udp for direct bulb control and the Kotlin socket for broadcast discovery. See the [development milestones](ANDROID_DEVELOPMENT_PLAN.md) and [hardware acceptance tests](ANDROID_TEST_PLAN.md).

## Title lookup and optional tuning

The activity fetches public title metadata on explicit search. Windows and Android share title matching, genre rules, the tuning prompt, response validation and bounded color adjustments through the platform-independent core. Android owns HTTPS, timeouts and app-private storage. Successful title matches are keyed by category, normalized title and optional year. AI results include the tuning version, source URL, preset, provider and model in their cache key. The React Native title store bridge uses Android Keystore AES-GCM for user-supplied provider keys and separate preferences for public cached results. Only applied title metadata and validated tuning enter the saved controls. Preview and the service both derive calibration from those controls. Searching and requesting AI never restart capture or replace the original bulb snapshot.
