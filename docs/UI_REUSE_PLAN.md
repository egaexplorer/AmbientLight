# Cross-platform UI/UX plan

Use the Android phone experience as the design reference for Android TV and Windows. A person who learns to choose a look on their phone should recognize the same cards, actions, and feedback on a TV or PC. Use the Windows brightness rule on all three. The first Windows pass covers the existing Home, bulb selection, look picker, title search, and preview. The roadmap tracks delivery, and each platform guide owns its screen details. [Roadmap](ROADMAP.md) · [Android UI guide](ANDROID_UI_UX.md) · [Desktop design](UI_DESIGN.md)

## What happens when the user selects a look

1. **Home.** Show the applied look, selected bulbs and readiness, brightness, response, and one primary Start or Stop action. Surface startup, active sync, stopping, and errors as labeled states. During sync, the color swatch reports what was last sent to the bulb.
2. **Browse or search.** Show **Screen colors** (No look), **Film & series**, and **Game** as in Android. Keep the applied look marked independently of focus. Support title search by film, series, or game. A successful match opens Preview. On a near match, show selectable suggestions and resolve the selected title before opening its preview. Keep manual presets available if search fails or is offline.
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

Use the Android phone and wide-tablet layouts as the starting reference for card composition. Keep the applied look and primary action visible at typical sizes. Expand the available space on TV for focus outlines and larger labels. When room is limited, reduce the number of columns before shrinking control labels. On Windows, use native HTML controls and visible keyboard focus. Give each control an accessible name, and announce progress or errors without moving focus. [Android layout study](ANDROID_UI_UX.md#phone-tablet-and-future-android-tv) · [Desktop design tokens](UI_DESIGN.md#tokens)

## Brightness and Android migration

Label the control **Brightness** and use the Windows range of 10–100%. A setting of 70% reproduces the look as designed. Resolve the selected look and any title tuning, apply it to calibration, then use the existing Windows scaling factor of setting divided by 70. Reuse the same result for the preview's displayed maximum and for live sync. The calculation respects the calibrated minimum and the bulb maximum. Keep direct bulb brightness before sync as a separate action. [Shared scaling function](../packages/core/src/color/looks.ts) · [Windows settings](../packages/node/src/config.ts)

Show **Response speed** on Windows with the same gentle-to-fast scale as Android. Map the 1–100 control to the existing Windows smoothing setting by dividing by 100, and show the effective response when a game preset adjusts it. Feed changes through the existing session update path. Capture frame rate is configured independently. [Android controls](../apps/android/App.tsx) · [Windows settings mapping](../packages/node/src/config.ts)

For the standard Horror look, its designed maximum is 45%. These are peak outputs for a bright frame.

| User setting | Current Android ceiling | Planned Windows rule on all platforms |
| --- | ---: | ---: |
| 35% | 35% | about 23% |
| 70% | 45% | 45% |
| 100% | 45% | about 64% |

### Migrate saved Android settings once

1. For a new installation or missing or invalid saved brightness, use 70%. For a legacy record with the old default of 100%, convert to 70%. Read a record already on the new settings version as-is.
2. For a legacy ceiling from 10% to 99%, resolve the saved applied look, including valid title tuning or No look. Compute the old effective maximum as the lesser of the saved ceiling and the calibrated preset maximum. Evaluate the Windows rule for integer settings from 10 to 100. Pick the value with the smallest difference from the old maximum. On a tie, pick the value closest to 70%.
3. Persist the converted value and the settings version in one write through the existing Android settings path. Keep the selected bulb, look, title tuning, and response. Feed the same converted settings to the preview and service. If saving fails, use the existing settings error path and retry the migration on the next successful load.

This preserves the starting look's peak as closely as the new scale allows. Explain the change to users with custom settings, since switching presets may give a different peak under the shared rule. Windows already uses the target behavior. [Current Android settings](../apps/android/settings.ts) · [Android settings storage](../apps/android/android/app/src/main/java/com/ambientlight/CaptureModule.kt)

## Implementation order and acceptance

| Milestone | Work | Acceptance |
| --- | --- | --- |
| 1. Align Android brightness | Reuse the scaling function and migrate saved settings. | Test the Horror examples, No look, a tuned title, a custom low ceiling, and a missing setting. Read the same migrated settings on two launches. For the same frame, look, brightness, and base calibration, Windows and Android produce the same dimming result. |
| 2. Separate Windows lookup from Apply | Update the controller, Electron contract, and preview state. | Search or cancel during active sync and confirm the applied look and session stay the same. Apply a manual, genre, or AI-tuned look and check that it updates the current session. Verify late responses, input validation, provider failure, and the CLI's existing lookup behavior. |
| 3. Adapt the Windows screens | Reuse the desktop primitives for Android-style Home, bulb selection, picker, search, and Preview/Apply. | Walk through the flow with mouse and keyboard at narrow and wide window sizes. Verify focus restoration, shortcut Apply while minimized and while preview is open, multi-bulb selection, and original bulb state restored on Stop. Check active sync with the window visible for color feedback from the UI. |
| 4. Adapt Android TV after phone acceptance | Reuse the Android screens first, then adjust layout and focus where remote testing shows a gap. | Use only a remote on a physical TV. Verify initial focus, movement through scrolling lists, selection separate from focus, Back from keyboard and Preview, readable labels at couch distance, reachable Stop, capture availability, and restoration. Rerun the same main journey on the phone with touch. Record tablet and physical TV results separately. |

Allow roughly **one to two engineer-weeks** for the Windows work in milestones 2 and 3, including regression testing. Android settings migration, physical TV acceptance, and unfinished Windows MVP screens are additional work. After each code milestone, run `npm run check` and record the platform checks in the corresponding test or roadmap documentation. The 1080p tablet study is a layout baseline for TV. Physical TV checks determine device support. [Android test record](ANDROID_TEST_PLAN.md)
