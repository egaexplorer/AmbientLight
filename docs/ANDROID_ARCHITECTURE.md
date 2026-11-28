# Android phone architecture

**Proposed for the first private APK.** The phone captures its own display and controls one WiZ bulb over Wi-Fi. Once installed, it runs independently of the Windows app, Metro and internet access. The service lifetime matters most when the user leaves the controls to watch a video or play a game.

## Runtime ownership

```mermaid
flowchart TD
    UI[Phone controls] -->|commands| Owner[Session coordinator in RN task]
    Owner -->|state and occasional preview| UI
    OS[Android projection consent] --> Service[Kotlin foreground service]
    Service -->|latest packed frame| Capture[ScreenCapturer adapter]
    Owner --> Session[Core SyncSession]
    Session --> Engine[Core SyncEngine]
    Engine -->|capture| Capture
    Engine -->|calibrated color| Wiz[Core WizLight]
    Wiz --> Socket[Android UdpSocket adapter]
    Socket <-->|UDP 38899| Bulb[WiZ bulb]
    Service -->|notification Stop or projection revoked| Owner
```

| Owner | Responsibility and lifetime |
| --- | --- |
| Activity and React Native controls | Launch the system consent dialog from a user gesture. Observe the running session on mount or resume. Closing the controls detaches the observer. |
| Kotlin foreground service | Own the foreground notification, projection, virtual display, reader and latest packed frame. Deliver stop and capture-size events even when the activity is absent. |
| Service-backed RN task | Keep one coordinator alive through activity recreation. Own the capturer adapter, UDP socket, selected light and one core session. Serialize start, tuning and stop requests. Answer a newly attached UI with a current snapshot before sending updates. |
| Shared TypeScript core | Own WiZ encoding, discovery, state snapshots, color analysis, smoothing, white routing, calibration, send suppression and restore attempts. Keep platform dependencies in the app. [Session](../packages/core/src/sync/session.ts) · [Engine](../packages/core/src/sync/engine.ts) |

## From Start to Stop

1. **Choose a bulb.** Discover on the active Wi-Fi network or accept a validated IPv4 address. Bind the socket to an ephemeral port and receive replies there. Separate discovery from the explicit readiness check, which briefly changes the light. Handle OS/target-specific LAN access before reporting a network timeout. [WiZ checks](../packages/core/src/wiz/check.ts) · [Android LAN permissions](https://developer.android.com/privacy-and-security/local-network-permission)
2. **Acquire capture.** Reserve a single start attempt. Request fresh system consent. On approval, promote the service with the media-projection type, obtain the projection, register its callback and create one virtual display. Denial returns to idle. If Stop arrives during consent or startup, invalidate the attempt and dispose of any late grant or resources. [Projection lifecycle](https://developer.android.com/media/grow/media-projection)
3. **Run the loop.** Start the core session with restore enabled. It reads the initial bulb state before starting the engine. Forward a missing-snapshot warning to the UI. Render at about 96 px wide, preserving aspect ratio. Acquire the latest of two reader images, copy valid pixels using row and pixel stride, release each image, and publish only a complete frame. Expose owned packed RGBA bytes, width, height, channel count and order through the existing pull interface. A reader swap on resize must leave any frame already being processed valid. [Frame format](../packages/core/src/color/types.ts) · [Capture interface](../packages/core/src/sync/types.ts)
4. **Stay active.** Begin at 10 FPS, with one capture in flight. Keep frames in memory on the phone. Send only WiZ commands to the bulb. Keep display previews small and throttle UI updates independently of sync. On return from another app, reattach to the active session. Merge the full calibration settings when updating the cap through `SyncSession.update()` so sibling settings survive its shallow option merge.
5. **Stop once.** App Stop, notification Stop and projection revocation converge on the same shutdown. Settle outstanding capture reads so engine shutdown can finish. Let the core send its saved state while UDP is open. Then close the caller-owned capturer, socket, display, reader, projection and service, and remove the notification. Partial startup failures release only acquired resources. Ignore callbacks from an older session. [UDP contract](../packages/core/src/wiz/socket.ts)

## State and failure boundaries

Persist the selected IPv4 address, brightness cap and smoothing in app-private preferences. Snapshot, grant, frame bytes, sockets and task state live only for the active session. After process death, launch idle and request fresh consent on Start. A hard termination can interrupt restoration. A successful UDP send confirms local dispatch only; use physical readback when signing off restoration.

The service-backed task and timer cadence are design assumptions. Run the five-minute bundled-build background test before polishing screens. If JS timers stall, use native-paced ticks with the existing single-frame processing path and retain one owner for snapshot and stop. If the UDP library fails the pinned-template transport test, replace only the adapter with Kotlin datagram sockets. See the [development milestones](ANDROID_DEVELOPMENT_PLAN.md) and [hardware acceptance tests](ANDROID_TEST_PLAN.md).
