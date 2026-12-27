# Instructions for AI agents

X-Control shows and controls its owner's devices, each running X-Control and linked through X-App's sync. It is a daemon (the server
in `src/server`, or the desktop app's daemon in `src/daemon`) with a React page that runs in a browser, in Electron and
on Android in Capacitor. Read `README.md` first, then `docs/architecture.md`. It follows the
[X-Tech Application Standard](https://x-tech-laboratories.github.io/standards/application/).

## X-Tech standards

- **Look in X-App before building anything.** Before adding a feature, widget, helper or style, search X-App for it: the
  module table in its [README](https://github.com/x-tech-laboratories/X-App#readme), its
  [guides](https://github.com/x-tech-laboratories/X-App/tree/main/docs/guides), its source, by what the thing does and
  not only by name, and its open issues. Do the same in [Halon](https://github.com/x-tech-laboratories/Halon) for styling.
  Use what is there; where it falls short, extend it there rather than writing a second one.
- **An app's code is only its own subject.** An app keeps its records, rules and outside services, declared through X-App.
  Anything another app could use, such as saving, syncing, history, forms, lists or a page's layout, goes into X-App, or
  Halon for styling, with tests, a README row and its guide, and the app then uses it. If that is out of reach, open an
  issue for it in X-App and say so.

## Setup and checks

- `nix-shell nix/shell.nix` (or `nix develop ./nix`) gives Node 24 and an Electron that runs on NixOS; then `npm install`.
- `npm run typecheck`, `npm test` and `npm run lint` must pass before you propose a change.
- While working, run only the tests for what you changed (`npx vitest run --config config/vitest.config.ts tests/<file>`); CI runs the full suite.
- Keep `npm run dev:server` and `npm run dev:web` running while you work, so the page shows sample data.
- To look at the desktop app, run it under its own Xvfb display with `--mute-audio`, never on the user's screen.

## Rules

- X-Control speaks no other program's protocol; a bridge to one is an added plugin, never the core.
- Each feature is a plugin in `src/server/plugins/` with its manifest in `src/shared/plugins/manifests.ts`. It provides a
  `device_feature`: values about this device, and commands, each declared in `src/shared/device_status/features.ts` with
  its scope. One that can run, type or stop something is in a sensitive scope.
- The Devices page and a device's page draw every X-Control device with the same code, from its `device_status` rows.
- A value is written once a minute at most unless the device tells of a change; round one that always moves.
- Plugins reach the computer only through `SystemServices`; the Linux side runs programs through X-App, and only the run commands the user wrote go through a shell.
- Code in `src/shared/` runs in the daemon and in the page: no DOM, no `node:` imports.
- A call that only reads is named `list_`, `get_`, `search_`, `lookup_` or `export_`; any other name announces a change.
- Every call has a spec saying what it does and its arguments, so the API and MCP offer it too.
- A released migration step is never edited; change `schema.ts` and run `npm run db:generate`.
- Use X-App widgets and Halon classes; `app.css` holds layout only and never a colour. A widget two apps could use goes into X-App.
- Tests use a throwaway database, temp folders and `sample_computer()`, never `dev-data/` or a real profile.
- Comments are one plain line saying what the code does now; names are snake_case, components PascalCase.
- Commit messages follow Conventional Commits and end with an `Assisted-by:` trailer naming the tool.
