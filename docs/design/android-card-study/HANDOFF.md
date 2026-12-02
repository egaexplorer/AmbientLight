# Resume the approved Android card design in local Codex

The approved mobile design is the dark card study for **I’m bien light**, an Android app that syncs one WiZ bulb to colors on the phone screen. The local task is to **review the current checkout and propose a staged implementation plan**. Wait for the owner’s review before editing Android code.

## Start here

1. Open [the three-screen wireframe](AmbientLight-card-wireframe.png) to see Home, Choose a look, and Preview and apply.
2. Open [the interactive prototype](AmbientLight-card-study.html) in a local browser. The sample room image is embedded. Bulb selection, testing, tuning and sync are simulated. The initial Sci-fi selection and IP are demonstration values.
3. Open [the setup and recovery board](AmbientLight-setup-recovery.png) for the underlying first-launch, discovery, manual IP and interruption flows. The card study takes precedence for visual styling. The previously marked ZIP in the design conversation contains an older revision.

## Decisions to carry into planning

- **Home.** Use the card hierarchy from Google Home reference 00. A wide active-look card leads to preset selection. Two smaller cards expose the bulb and response speed. A large brightness card shows the user’s limit and the effective cap under the selected look. Keep one thumb-reachable Start or Stop action. During sync, use quieter surfaces and a small last-sent-color swatch. The room photo is illustrative sample art. Never substitute captured user content for it.
- **Looks.** Group the eight film/series looks and seven game looks in two compact grids, with a No look option. Use recognizable icons, restrained accents, labels and a selected checkmark. Tapping opens a preview. Back discards the candidate. Apply changes the look, including during an active session. Preserve the original bulb snapshot for Stop.
- **Preview.** Hue references 13 and 14 informed the sample scene, swatches and read-only hue indication. Show the brightness cap, white temperature and response behavior. Treat the prototype’s static palette, filters and displayed numbers as illustrative. Derive production values from the shared desktop look definitions and actual sync settings. Scope this design to manual selection. Title lookup and AI tuning are separate capabilities.
- **Visual references.** The [Android comparison board](AmbientLight-home-IoT-references.jpg) shows official store screenshots. Google Home is the primary layout reference. Hue supplies preview details. Xiaomi Home is a secondary grouping reference. [Google Home](https://play.google.com/store/apps/details?id=com.google.android.apps.chromecast.app) · [Philips Hue](https://play.google.com/store/apps/details?id=com.philips.lighting.hue2) · [Xiaomi Home](https://play.google.com/store/apps/details?id=com.xiaomi.smarthome)

## Review against the local implementation

Read the local versions of the [Android UI spec](../../ANDROID_UI_UX.md), [development milestones](../../ANDROID_DEVELOPMENT_PLAN.md), [device test plan](../../ANDROID_TEST_PLAN.md), [app runbook](../../../apps/android/README.md), and [desktop look definitions and behavior](../../../README.md#film-looks). Inspect the current Android controls, foreground service, shared SyncSession and desktop preset mapping. Check the current branch and uncommitted work before inferring what is missing.

At the handoff baseline, the Android runbook documents discovery, a separate visible bulb test, Android sharing consent, background sync, and several Stop paths. The test plan records normal restoration on an emulator with a real bulb. Milestone 5 covers interruption/recovery and milestone 6 covers finished phone controls. The roadmap originally deferred film/game looks until after phone acceptance. Identify how the approved manual picker fits that sequence and distinguish a completed test from a planned one.

The local plan should cover accessibility, saved settings, empty discovery/manual entry, consent cancellation, active-session tuning and preset changes, notification Stop, and both successful and unconfirmed restoration. Assign suitable checks to the emulator and the physical handset with a WiZ bulb. Use the repo’s Android runbook for Windows prerequisites and commands.

## Prompt for local Codex

Open Codex in the existing development checkout. Paste the following prompt when the design worktree is at the sibling path below.

> Read ../AmbientLight-design-handoff/docs/design/android-card-study/HANDOFF.md and inspect the approved wireframe and HTML. Review my current branch, uncommitted work, Android app, shared desktop look logic, milestones and device test plan. Propose a staged plan to implement the approved Home, Choose bulb, Film & series and Game picker, preview-before-apply, live tuning and Stop/restore flows. Identify what already works locally, reconcile the earlier preset deferral with this design, and say what must be tested on the emulator and on a real phone and bulb. Wait for my review before editing files.

## Fetch the design alongside your checkout

From the local AmbientLight repository in PowerShell, run the following once. The second command creates a separate worktree at the fetched design revision.

```powershell
git fetch origin design/android-card-handoff
git worktree add --detach ../AmbientLight-design-handoff FETCH_HEAD
```
