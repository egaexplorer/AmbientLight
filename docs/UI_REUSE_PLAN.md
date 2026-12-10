# Cross-platform UI/UX plan

Use the Android phone experience as the design reference for Android TV and Windows. A person who learns to choose a look on their phone should recognize the same cards, actions, and feedback on a TV or PC. Use the Windows brightness rule on all three. The first Windows pass covers the existing Home, bulb selection, look picker, title search, and preview. The roadmap tracks delivery, and each platform guide owns its screen details. [Roadmap](ROADMAP.md) · [Android UI guide](ANDROID_UI_UX.md) · [Desktop design](UI_DESIGN.md)

## What happens when the user selects a look

1. **Home.** Show the applied look, selected bulbs and readiness, brightness, response, and one primary Start or Stop action. Surface startup, active sync, stopping, and errors as labeled states. During sync, the color swatch reports what was last sent to the bulb.
2. **Browse or search.** Show **Screen colors** (No look), **Film & series**, and **Game** as in Android. Keep the applied look marked independently of focus. One **Film & series** search checks Wikipedia and TVmaze. If both find an exact match, let the user choose the title. A successful match opens Preview in this flow. On a near match, look up the selected suggestion in its own source. Keep manual presets available if search fails or is offline.
3. **Preview.** A click, tap, or remote Select stages a candidate. Show the preset, title and genre details when available, and its calculated brightness at the current setting. Use bundled artwork when idle. Search, focus changes, and preview leave the running session and bulb alone. **Back** or **Escape** discards the candidate and returns focus to the originating tile or result, preserving the query.
4. **Apply.** Commit the candidate only after explicit confirmation. While idle, select the look for the next Start. While syncing, update the current session and retain its bulb restoration state. Publish the candidate as applied and return Home after success. On failure, keep the prior applied selection visible, leave Preview open, and show the error. Live brightness and response adjustments use the applied look.

### Windows lookup and Apply

Windows currently calls `setLook` from the desktop controller's `findTitle` method. Split lookup from Apply first. Lookup returns the genre recommendation, title metadata, and suggested matches or an error without changing `AppState.look`. Reuse the Node title lookup with automatic tuning disabled for this desktop path and preserve the CLI's current lookup behavior. Update the Electron API contract, preload bridge, and renderer mock together. [Windows controller](../apps/desktop/src/main/controller.ts) · [Electron API](../apps/desktop/src/shared/api.ts) · [Node title lookup](../packages/node/src/film.ts)

- The renderer owns the query and preview. Ignore a response if the query changed, a newer request started, or the user left the screen. Show a pending state during Apply so repeated clicks cannot commit twice. The main process remains the source of truth for the applied look and sync state.
- Make AI tuning an explicit action in Preview. Explain what will be sent before the user requests it. Let the user compare the recommendation and tuned version, then Apply either. Keep the genre recommendation available if the provider fails. Credentials and provider calls stay in the main process. Validate the selected look at the IPC boundary and resolve title metadata and tuning from the result held by the main process. [Android title screens](../apps/android/TitleScreens.tsx) · [Desktop input validation](../apps/desktop/src/main/validate.ts)
- Keep global look shortcuts as immediate Apply commands while the window is visible or minimized. If a shortcut fires while a preview is open, it updates the applied look and the preview stays staged. Back preserves the shortcut's result. Applying the staged preview takes effect only when the user explicitly confirms. [Windows shortcuts](../apps/desktop/src/main/shortcuts.ts)

## Component reuse

### Before creating a component

1. **Search by purpose and behavior.** Check Android and Windows components and nearby screens for the same action, states, or interaction, including components with a different name. [Android controls](../apps/android/controlsUI.tsx) · [Look components](../apps/android/LookScreens.tsx) · [Desktop controls](../apps/desktop/src/renderer/src/components/ui.tsx)
2. **Decide what can be shared before designing.** For phone and TV, first look for a shared React Native component. For Windows, check whether an existing HTML component can follow the same labels, states, and interaction rules. Share portable behavior when both platforms need the same rule. Keep layout, focus, accessibility APIs, and input handling in the platform that owns them.
3. **Reuse, compose, or extend first.** Use the existing component directly when it fits. Compose existing controls for a new layout. Extend a component when the change fits its purpose and preserves its current callers. Give new components a focused API that takes the data, state, and action callbacks they need. Let the calling screen own its layout and navigation.
4. **Create a component for a concrete gap.** Briefly record the closest existing component, the gap, and the screens or platforms that could use the new component. Add variants as callers need them. Let a tested remote interaction justify a TV-specific control.

| Area | What to share | What the platform owns |
| --- | --- | --- |
| Home and bulb selection | Android's card hierarchy for look, bulbs, brightness, response, and Start or Stop. Use the same action names and status labels. | Keep the phone action reachable by thumb and TV actions reachable by D-pad. Preserve Windows multi-bulb selection, discovery, manual IP entry, and Blink via the existing controller. Apply a changed bulb list only after confirmation. |
| Phone and TV controls | Reuse the React Native `Tap`, `Action`, `Stepper`, `Picker`, `Scene`, and `Preview` components. Give focus and applied selection distinct treatments so both remain visible on the same card. | The screen owns layout, initial focus and return focus. Use a predictable first target and keep the focused control in view on TV. Allow room for large text and couch-distance labels. Validate search and manual IP entry with the TV keyboard. |
| Windows controls | Match the Android visual hierarchy, spacing between related controls, labels, selection states, and browse/preview/apply flow using Electron's existing HTML controls. | Support mouse click, Tab, Enter, and Escape. Keep keyboard shortcuts and fit the window by stacking cards as it narrows. During sync keep large surfaces neutral and mute decorative preview art, since the visible window can affect the captured colors. Keep the small live color swatch. |
| Shared TypeScript | Reuse look definitions, title matching, AI tuning validation, and brightness calculations in the core. | Keep rendering, focus management, capture consent, settings storage, and IPC in their platform code. |

Use the Android phone and wide-tablet layouts as the starting reference for card composition. Keep the applied look and primary action visible at typical sizes. Expand the available space on TV for focus outlines and larger labels. When room is limited, reduce the number of columns before shrinking control labels. On Windows, use native HTML controls and visible keyboard focus. Give each control an accessible name, and announce progress or errors without moving focus. [Android layout study](ANDROID_UI_UX.md#phone-tablet-and-android-tv) · [Desktop design tokens](UI_DESIGN.md#tokens)

## Brightness and Android migration

Use one brightness slider on Home. While idle, **Bulb brightness** shows the selected WiZ bulbs' actual 10–100% level, or **Mixed** for differing readbacks. Adjust reachable bulbs that are on during the drag. Show which bulbs are off or could not confirm the change. Start waits for the pending adjustment and then snapshots the bulbs. [Shared WiZ brightness control](../packages/core/src/wiz/brightness.ts)

Keep **Bulb power** beside brightness on Home. Use the same group actions, **Individual bulbs** disclosure, and verified status on Windows and Android. Windows uses the existing HTML buttons, and Android reuses the phone and TV `Action` control. Each platform waits for pending power and brightness changes before starting sync. [Shared WiZ power control](../packages/core/src/wiz/power.ts)

While syncing, label the control **Brightness setting** and use 10–150% on Android, Windows and the CLI. A setting of 100% reproduces the look as designed. Resolve the selected look and any title tuning, then scale calibration by the setting divided by 100. Show the estimated peak bulb brightness separately from the setting. Preview and live sync use the same calibration, including the bulb's 100% ceiling. Idle adjustments apply to the bulbs directly. [Shared scaling function](../packages/core/src/color/looks.ts) · [Windows settings](../packages/node/src/config.ts)

Windows Home shows **Response speed** below brightness with the same gentle-to-fast scale as Android. The 1–100 control maps to Windows `smoothing` by dividing by 100, and Home shows the effective response when a game preset adjusts it. Changes use the existing session update path. Capture frame rate is configured independently. [Android controls](../apps/android/App.tsx) · [Windows controls](UI_DESIGN.md#screen-spec)

For the standard Horror look, its designed maximum is 45%. These are peak outputs for a bright frame.

| Brightness setting | Peak bulb brightness |
| --- | ---: |
| 50% | about 23% |
| 100% | 45% |
| 150% | about 68% |

### Migrate saved Android settings once

1. For a new installation or missing or invalid brightness, use 100%. For version 1 records from APK 1.6.2, multiply the old value by 100/70 and round to the nearest integer. Old 70% becomes 100%, and old 100% becomes 143%.
2. For unversioned records through APK 1.6.1, convert the old 100% default to 100%. For a custom ceiling, match the peak of the saved look, including valid title tuning or No look. Pick the nearest peak within the new range. On a tie, prefer the setting closest to 100%.
3. Persist the setting and version 2 together through the existing Android settings path. Keep the selected bulb, look, title tuning, and response. Load version 2 values directly into preview and the sync service.

Windows applies the same multiplier conversion to older config files without a `brightnessScale` field. The next desktop save records `brightnessScale: 100` with a non-default setting. Update explicit values in CLI scripts to the new scale. [Android settings](../apps/android/settings.ts) · [Windows config](../packages/node/src/config.ts)

## Implementation order and acceptance

| Milestone | Work | Acceptance |
| --- | --- | --- |
| 1. Align brightness | Android 1.6.3, Windows and the CLI use 100% as the intended brightness. | Automated tests cover Android and Windows calibration parity, AI tuning, both Android upgrade paths, Windows config migration, and range validation. [Android test record](ANDROID_TEST_PLAN.md) |
| 2. Separate Windows lookup from Apply | Update the controller, Electron contract, and preview state. | Search or cancel during active sync and confirm the applied look and session stay the same. Apply a manual, genre, or AI-tuned look and check that it updates the current session. Verify late responses, input validation, provider failure, and the CLI's existing lookup behavior. |
| 3. Adapt the Windows screens | Reuse the desktop primitives for Android-style Home, bulb selection, picker, search, and Preview/Apply. | Walk through the flow with mouse and keyboard at narrow and wide window sizes. Verify focus restoration, shortcut Apply while minimized and while preview is open, multi-bulb selection, and original bulb state restored on Stop. Check active sync with the window visible for color feedback from the UI. |
| 4. Preview Android TV in parallel with phone acceptance | Reuse the Android tablet screens and adjust layout and focus for the remote. [TV plan](ANDROID_TV_PLAN.md) | Verify initial focus, scrolling lists, Back from the keyboard and Preview, couch-distance readability, Stop, capture and restoration. Repeat the main journey on a touch phone. |

Allow roughly **one to two engineer-weeks** for the Windows work in milestones 2 and 3, including regression testing. Android settings migration, physical TV acceptance, and unfinished Windows MVP screens are additional work. After each code milestone, run `npm run check` and record the platform checks in the corresponding test or roadmap documentation. The 1080p tablet study is a layout baseline for TV. Physical TV checks determine device support. [Android test record](ANDROID_TEST_PLAN.md)
