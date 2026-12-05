# Notes for AI coding assistants

I'm bien light (code name and repo: AmbientLight) syncs Philips WiZ bulbs to the PC/Android screen color. Use the
new name only in what users see; see `docs/DEVELOPMENT.md` "Naming". It's a TypeScript monorepo using npm workspaces.
Targets: Windows PCs and Android only. Don't build, test or package for macOS, Linux or iOS.

- Start with `docs/PROJECT_GUIDE.md` for the documentation map. Use `docs/ROADMAP.md` for current priorities and
  backlog, and `docs/DEVELOPMENT.md` for setup, working agreements and moving to another PC.
- Before designing a new UI component, search for similar components across Android and Windows and decide
  what can be reused across phone, TV, and desktop. Follow the [component reuse rules](docs/UI_REUSE_PLAN.md#before-creating-a-component).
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
- Read `docs/REFERENCE_NOTES.md` before consulting the 16 read-only reference clones in `../AmbientLight-references/`.
  Reimplement ideas from GPL-3.0 or unlicensed projects independently. See the open-source references section of
  `docs/PROJECT_GUIDE.md` for licensing.
- Bulb and WiZ app behavior: measure before coding. A cloud agent can't reach the bulb, so ask the user to run
  `npm run state` / `npm run once` and paste the output; on the user's PC the agent's own shell gets the bulb's
  replies (checked 2026-11-23) and can run them itself. For the app's encoding the user picks colors in the WiZ
  app, then `npm run state`. Don't assume reference libraries match the user's firmware; see
  `docs/WIZ_PROTOCOL.md` "Pale colors". Follow `docs/DEVELOPMENT.md` "Testing with a real bulb" for hardware tests.
- Always update the docs (`README.md` and `docs/*.md`; the project's code documentation lives in these
  Markdown files) whenever there is new information or a change worth recording, in the same change as the
  code. That covers changed behavior, config keys, scripts, or architecture; roadmap progress or new backlog
  items; and new findings even without code changes (bulb/firmware measurements, WiZ app behavior, debugging
  lessons, reference insights). Put each fact in the doc that owns it (see the list at the top), and don't
  finish a task with the docs out of date.

@RTK.md
