# Android phone UI and UX

**Design target.** A person wants their room to follow whatever they watch on their phone. First use should get them from an unfamiliar bulb IP to a working light. On later visits, the main action should be one thumb tap away. During playback the notification provides the fastest way to stop.

## Android UI/UX principles

This guide is the design standard for new Android screens. Reuse the [shared controls and tokens](../apps/android/controlsUI.tsx) and [look components](../apps/android/LookScreens.tsx). Change the guide alongside an intentional change to a shared pattern.

| Pattern | How a new feature should behave |
| --- | --- |
| Home | Lead with the applied look, group bulb and tuning controls, and keep one reachable setup, Start or Stop action. Give search and keyboard-heavy tasks their own screen. |
| Actions | Use explicit verbs. Browsing, moving focus and previewing leave the light alone. Apply commits a look. Back discards the candidate and restores focus. Brightness and response adjustments apply live. |
| Selection and focus | Mark the applied look with a checkmark and an accessible selected state. Mark focus with a contrasting outline. Provide a discrete alternative to dragging. |
| Playback and privacy | Use bundled sample art for previews and quiet surfaces during sync. Show the last sent color in a small swatch and explain status or recovery in words. |
| Layout and input | Let available width and text scale determine columns. Keep every action reachable with touch, TalkBack, keyboard or directional focus. Preserve the phone bottom action on short screens. |

**Running app references, version 1.6.** Phone [Home](design/android-card-study/phone-home.png), [picker](design/android-card-study/phone-picker.png) and [preview](design/android-card-study/phone-preview.png). Tablet at 1920 × 1080 [Home](design/android-card-study/tablet-home.png), [picker](design/android-card-study/tablet-picker.png) and [preview](design/android-card-study/tablet-preview.png). The wireframes below record the design studies.

**Feature review.** Identify the shared components and primary action. Verify Back and focus restoration, describe exactly when the bulb changes, and check phone and tablet layouts with large text and the keyboard open. Record observed results in the Android test plan.

## Phone, tablet and Android TV

The [approved phone study](design/android-card-study/AmbientLight-card-wireframe.png) defines Home, Choose a look and Preview and apply. Preserve the first-use and recovery paths from the [setup board](design/android-card-study/AmbientLight-setup-recovery.png). The room photograph is bundled sample art. The activity never displays a captured image.

In portrait, put the look card first, bulb and response cards alongside one another, then the brightness slider with step buttons and a bottom Start or Stop action. The picker has Film & series and Game segments, two columns and No look. Opening a tile stages a candidate. Back discards it and returns focus to its tile. Apply returns Home and can change a running session.

**Illustrative room lighting** shows a bundled photograph for each preset, with the lamp and its light on the floor, ceiling and walls rendered together. **No look** uses the original photograph. At 100% brightness with the preset’s genre settings, the preview uses the photo as rendered. Subtle overlays show changes to the bulb peak and white temperature. A larger temperature change increases the photo tint up to its cap. The swatches show color and vividness, and the detail rows show the estimated bulb peak, white temperature and response.

The **1920 × 1080 landscape study** shows [Home](design/android-card-study/tablet-home.jpg), [Choose a look](design/android-card-study/tablet-looks.jpg) and [Preview](design/android-card-study/tablet-preview.jpg). When space permits, put controls alongside the look card, show four preset columns and place preview details beside the scene. Respond to available width and font scale. A checkmark means applied. A contrasting outer outline means keyboard or remote focus. Moving focus alone never changes the bulb.

The TV preview uses the tablet cards and keeps its primary action below scrolling content. Its 48 dp horizontal and 27 dp vertical safe margins account for overscan. Use the D-pad for focus and Select for activation. A focused text field opens the TV keyboard on Select. Back dismisses the keyboard and returns through the app. TV setup uses local-network wording for Wi-Fi and Ethernet. Verify couch-distance legibility, screen sharing and restoration on a physical TV before marking TV supported. [TV plan](ANDROID_TV_PLAN.md)

## Title search and AI tuning

**Find by title** sits in Choose a look beside the manual path. Opening search leaves the keyboard closed until the title field receives input. Use **Film & series** and **Game** modes with one title field and an explicit search action. Open Preview for a single exact match. If a film and a series both match, show labeled choices with the year when available. Preserve the query and choices on Back from Preview, and return focus to the selected result. Label near matches by type and keep **Browse presets** available after an offline miss.

In Preview, show the matched title, genres, source and recommendation. Keep the sample scene beside the details on wide screens. AI is an explicit secondary action. Explain the provider payload before sending, show the reason and adjustments, and let the person compare with the genre settings. Apply commits whichever version is visible. An unavailable provider leaves the genre version usable.

## Setup and sync

Home owns sync and tuning. **Choose bulbs** opens a full-height selection view with room for the keyboard, search results and large text. Choose **Two halves** or **Four corners**, then tap a selected address to identify the bulb, choose an area or **Full screen**, or remove it. **Use _N_ WiZ bulbs** saves the active layout and both sets of assignments with the bulb selection. Android Back discards the draft and returns to Home. Leaving Home during sync keeps the foreground service running. Opening its notification returns to the active controls.

```text
Home · running                      Choose bulbs · selection
┌──────────────────────────────┐    ┌──────────────────────────────┐
│ I’m bien light               │    │ ‹  Choose bulbs              │
│                              │    │                              │
│ ● Syncing                    │    │ Selected bulbs               │
│ WiZ bulbs · 4 selected       │    │ [ Remove 192.168.1.42 ]      │
│ ▪ Last sent color            │    │ [ Remove 192.168.1.43 ]      │
│                              │    │ [ Remove 192.168.1.44 ]      │
│ Brightness             80%  │    │ [ Remove 192.168.1.45 ]      │
│ [ − ]                 [ + ] │    │ [ Find bulbs ]               │
│ Response speed         70%   │    │ Enter IP address             │
│ Gentle ━━━━━━━●━━━━ Fast     │    │ [ Test and add bulb ]        │
│                              │    │                              │
│ [        Stop sync        ]  │    │ [ Use 4 WiZ bulbs ]           │
└──────────────────────────────┘    └──────────────────────────────┘
```

The addresses and values are illustrative. Home shows the IP for one WiZ bulb and a count for a group. Show a small output-color swatch calculated from the most recent sent frame. Keep its surrounding area neutral to limit feedback when Home itself is captured.

## Tasks and screen states

| Situation | What the person sees and can do |
| --- | --- |
| First launch | Home says “Choose WiZ bulbs” with **Choose bulbs** as its primary action. Explain that the phone and bulbs need the same Wi-Fi. Request LAN permission when discovery or direct connection needs it. |
| Choosing bulbs | Show searching, results and **Enter IP address**. Keep manual entry available after an empty search. Validate IPv4 inline and preserve the entry on a retry. **Test and add bulb** explains the brief color change before testing one address. Remove bulbs individually or confirm the list to save it. |
| Ready | Show the **WiZ bulbs** card, tuning and **Start sync**. A short sentence explains that Android will ask which screen or app to share. Start opens the system dialog. Cancel returns to Ready with settings intact. |
| Starting and stopping | Identify the pending action with text. Coalesce repeated taps. A stop request during startup cancels the pending session. When stopping, show “Stopping sync…” until cleanup finishes. |
| Running | Show **Syncing**, the bulb selection, live tuning and **Stop sync**. Changing bulbs requires stopping the current session. The notification shows the sync target and offers **Stop**. Returning from playback shows the current state immediately. |
| Finished or interrupted | If Android revoked sharing, say “Screen sharing ended” and offer **Start again**. Cancel startup if any selected bulb’s state is unavailable and show its IP. After Stop, show the IPs of any bulbs whose restoration still needs checking. |

**Recovery copy follows the evidence.** After an empty discovery result, **Find bulbs** and **Enter IP address** remain available. A denied LAN permission offers settings and retry. A timeout asks the user to check Wi-Fi and bulb power. A signing-required verdict points to **WiZ → Settings → Security → Allow local communication / Allow All Control**. A white-only device explains that RGB sync needs a color bulb. Distinguish “Bulb didn’t confirm the test” from a rejected command. A black capture frame alone cannot identify protected playback. [Readiness verdicts](../packages/core/src/wiz/check.ts)

## Tuning and visual design

- **Bulb brightness** shows the actual 10–100% level on idle Home. The slider adjusts bulbs that are on during a drag and confirms the level by readback. Use the step buttons for a discrete adjustment. Off and unconfirmed bulbs are listed below the slider. **Refresh bulbs** rereads their levels.
- During sync, **Brightness setting** scales the applied look across 10–150%, with 100% showing the look as designed. Home shows the slider value and the estimated peak bulb brightness separately. Preview labels the bulb peak with the setting it uses. **Response speed** maps 1–100% to the core smoothing coefficient 0.01–1.00, initially 70%. Both settings save on slider release or a step. [Brightness scaling](../packages/core/src/color/looks.ts) · [Sync options](../packages/core/src/sync/engine.ts)
- **Palette.** Use charcoal background `#151719`, card surface `#27292c`, selected surface `#263238`, primary text `#f4f3ee`, muted text `#bec0c0`, cream primary actions `#e8e5dc`, amber warnings `#f2c48d` and focus outline `#88cce5`. Restrict preset accents to small identifiers and illustrative previews.
- **App icon.** Color Ripple pairs a sky-blue to cobalt center with two cream arcs on charcoal. The Android launcher uses adaptive layers, including a monochrome layer for themed icons, with regular and round icons for older Android versions. The capture notification uses a white version of the same mark. [Icon artwork](design/app-icon.svg) · [Earlier icon concepts](design/app-icon-options/comparison.png)
- **Layout.** Use Android system sans with 32sp screen titles, 16sp body and action labels, and 14sp supporting text. Start with 16dp side padding, 20dp card corners and at least 48dp touch targets. Scroll short screens and allow fewer columns at large font sizes.
- **Accessibility.** Read the current status and bulb before the controls. Give sliders labels, current values and accessibility increment/decrement actions. Announce session transitions once. Keep frame updates silent. Maintain text scaling, visible focus and adequate contrast in every state. Respect reduced motion and keep the swatch static when motion reduction is enabled.

## Design acceptance

Walk through first launch, empty discovery, manual entry, failed test, denied capture, successful start, notification Stop and restoration warning. Repeat with TalkBack, large text, landscape and the keyboard open. Verify the primary action stays reachable and status remains understandable without color. On a real phone, leave for another app, reopen Home and change tuning. The same session should still own the bulb and restore its starting state when stopped. [Device test plan](ANDROID_TEST_PLAN.md)
