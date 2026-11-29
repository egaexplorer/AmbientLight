# Notes for AI coding assistants

I'm bien light (code name and repo: AmbientLight) syncs Philips WiZ bulbs to the PC/Android screen color. Use the
new name only in what users see; see `docs/DEVELOPMENT.md` "Naming". It's a TypeScript monorepo using npm workspaces.
Targets: Windows PCs and Android only. Don't build, test or package for macOS, Linux or iOS.

- Overview and setup: `README.md`. Design: `docs/ARCHITECTURE.md`. Protocol: `docs/WIZ_PROTOCOL.md`.
  Plan: `docs/ROADMAP.md`. Conventions and scripts: `docs/DEVELOPMENT.md`. Desktop screens: `docs/UI_DESIGN.md`.
  Current state, next steps and resuming on another PC or in a cloud session: `HANDOFF.md`; keep it current.
- `packages/core` is platform-agnostic and shared with the future React Native app. Never import `node:*`
  there or use Node/DOM globals (`"types": []` enforces this). Put platform code in `apps/*` behind
  `UdpSocket` / `ScreenCapturer` / `ColorSink`.
- ESM with NodeNext: relative imports need the `.js` suffix. Use `import type` for types.
- Before installing any package, including an npm package or an updated version, vet the exact name and
  version without installing or running it. Confirm the registry listing matches the intended project and
  source repository. Check who first published it, who maintains it now, when it was first published, and
  its release history. Look for independent reviews, issue reports, and security advisories. Check for
  warning signs such as lookalike names, unexpected ownership changes, suspicious install scripts, and
  unexplained obfuscated code. Leave the package uninstalled and explain the concern if you cannot verify
  its identity or credible signs of malicious activity remain unresolved.
- Verify changes with `npm run check` (build, type-check tests, run tests). Tests use `node:test` and fakes
  from `packages/core/test/helpers.ts`; they need no bulb or network.
- The 16 open-source references are cloned (read-only, outside git) in
  `C:\AI_Sandbox\Project\AmbientLight-references\<owner>__<repo>`. `docs/REFERENCE_NOTES.md` summarizes what each one
  teaches and where to look in it; read that first. Never copy code from the GPL-3.0 or unlicensed ones (see
  `docs/PROJECT_GUIDE.md` section 6); describe and reimplement ideas instead.
- Bulb and WiZ app behavior: measure before coding. A cloud agent can't reach the bulb, so ask the user to run
  `npm run state` / `npm run once` and paste the output; on the user's PC the agent's own shell gets the bulb's
  replies (checked 2026-11-23) and can run them itself. For the app's encoding the user picks colors in the WiZ
  app, then `npm run state`. Don't assume reference libraries match the user's firmware; see
  `docs/WIZ_PROTOCOL.md` "Pale colors".
- Always update the docs (`README.md` and `docs/*.md`; the project's code documentation lives in these
  Markdown files) whenever there is new information or a change worth recording, in the same change as the
  code. That covers changed behavior, config keys, scripts, or architecture; roadmap progress or new backlog
  items; and new findings even without code changes (bulb/firmware measurements, WiZ app behavior, debugging
  lessons, reference insights). Put each fact in the doc that owns it (see the list at the top), and don't
  finish a task with the docs out of date.
