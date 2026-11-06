English | [中文](README.zh.md)

# layman-hu/dsh-plugins

Plugin monorepo for **DeepSeek Harness (DSH)**: a format-1 plugin market index
plus npm-installable bundles. First bundle: a Windows desktop question popup that
mirrors `ask_user_question` in a bottom-right always-on-top window.

<!-- EN -->

## Overview

This repository is both a **market index** and the **packages** it lists:

- `index.json` — format-1 plugin market index. Add its index URL to DSH
  (Discover / Settings → plugins) and the bundles below become installable.
- `packages/*` — one directory per DSH bundle. Each exports a
  `cordis.patch.yml` layer that `plugin_manager install_bundle` mounts.
- `scripts/` — index generation, index validation, and an import sentinel.
- `docs/DESIGN.md` — how the first bundle works and which DSH internals it uses.

Bundles in this repository:

| Package | What it does | Platform |
|---|---|---|
| [`@layman-hu/dsh-desktop-question-popup`](packages/dsh-desktop-question-popup/README.md) | mirrors DSH `ask_user_question` in a bottom-right always-on-top window; answering on either side ends the other | Windows |

## Why timed (the shadowed tool)

DSH's `ask_user_question` row lives inside an agent preset, which a profile patch
cannot reach, and an already-mounted agent is not rebuilt when that preset
changes. The shipped default is also **legacy blocking**: the DSH question card
can only be removed by acting in the DSH UI, so a popup answer could never close
it.

`dsh-desktop-question-popup` therefore registers its own **timed**
`ask_user_question` into each live agent's tools layer (scoped tools shadow the
inherited preset row). The model-facing contract is copied field by field from
DSH's timed tool; a popup answer settles the timed wait, and the client removes
the card. Disabling the bundle restores the shipped tool — nothing to revert.

See `docs/DESIGN.md` for the race, the client claim chain, and the exact upstream
files it depends on.

## Requirements

- DSH `>=0.2.2-rc.1 <0.3.0` (see `engines.dsh`).
- Node.js `^22.19.0 || >=24.0.0` for development and CI (the packages themselves
  run inside DSH and declare no dependencies).
- For the desktop popup bundle: Windows 10/11, Microsoft Edge, and Windows
  PowerShell 5.1 or PowerShell 7.

## Install

### 1. Through the plugin market index

Add this index URL in DSH (Discover / Settings → plugins), then install the
bundle from the list:

```
https://raw.githubusercontent.com/layman-hu/dsh-plugins/main/index.json
```

### 2. Explicitly through `plugin_manager`

Git (recommended until the packages are published on npm). Replace `<commit>`
with the 40-hex commit recorded in `index.json` or in a release tag:

```
plugin_manager install_bundle  target=git+https://github.com/layman-hu/dsh-plugins.git#<commit>&path:/packages/dsh-desktop-question-popup
```

npm (after publishing):

```
plugin_manager install_bundle  target=@layman-hu/dsh-desktop-question-popup@0.1.0
```

Both paths mount the package's `cordis.patch.yml`; no agent preset or
`tool-ask-user` row is edited.

> **What the index pins:** `index.json` pins the commit that produced the
> released package, not `HEAD`. After the repository was first pushed, run
> `node scripts/make-index.mjs` and commit the refreshed `index.json`. Any later
> change to a package manifest (including an npm-scope rename) needs the same two
> steps: commit the change, regenerate the index, commit the index again —
> `npm run index:check` verifies that pair and the pinned commit's contents.

## Configuration

Configuration is per bundle (shown here for the desktop popup; each package
README documents its own table). All fields are optional.

| Field | Default | Meaning |
|---|---|---|
| `enabled` | `true` | `false` keeps the timed tool but never shows the popup |
| `shadowTimedTool` | `true` | `false` skips the shadowed tool (popup only for already-timed requests) |
| `timeout` | `120` | default `timeout` in seconds for the shadowed tool |
| `width` | `460` | window width in DIP |
| `minHeight` / `maxHeight` | `240` / `620` | content height clamp in DIP |
| `margin` | `12` | right/bottom margin from the work area, in DIP |
| `edgePath` | auto-detected | `msedge.exe` path |
| `shellPath` | auto-detected | helper host (`pwsh.exe` first, then `powershell.exe`) |
| `userDataDir` | `%TEMP%\dsh-question-popup\edge-profile` | dedicated Edge profile |
| `logFile` | `%TEMP%\dsh-question-popup\popup.log` | one-line diagnostics |
| `debugPort` | `0` | non-zero exposes Chromium DevTools on that loopback port (development only) |

## Behavior and semantics

| Case | Behavior |
|---|---|
| `timeout >= 1` (config default `120`) | timed wait; the popup participates; first answer wins |
| `timeout = -1` | shipped blocking path, **no popup**: without `wait.timed` the DSH card cannot be removed after a popup answer |
| non-timed `user-questions/request` | passed through unchanged |
| popup unavailable (not Windows, no Edge, helper failure, page not ready) | logged once; the native dialog is used; never blocks, never throws |
| user closes the popup | no answer is produced; DSH keeps waiting and stays answerable |
| second question while a popup is open | the second uses the native dialog (no stacked windows) |
| timed wait expires | tool returns `{ pending: true, callId, message }`; popup hides |
| bundle disabled/uninstalled | shadowed registration removed; the shipped legacy tool returns |

## Privacy and security

- The popup page is served by a loopback HTTP server on `127.0.0.1` with a random
  port and a random per-run token; question and answer routes require the token.
- The popup uses a **dedicated Edge profile** under `%TEMP%`; your everyday
  browser profile, cookies, history, and extensions are untouched.
- No screen capture, no reading other windows, no network beyond loopback, no CDN
  or remote assets in the UI.
- Diagnostics never record question text or answers — lifecycle lines only.
- Cleanup kills only `msedge.exe` processes whose command line contains the
  bundle's dedicated profile directory.

## Known limitations

- The desktop popup is **Windows only**; other hosts keep the native dialog.
- Requires Edge and PowerShell; missing prerequisites degrade to native.
- The shadowed tool depends on DSH internals (`dsh-tools` scoped layers,
  `user-questions` timed waits), so it is pinned by `engines.dsh`; a DSH upgrade
  outside that range may need a bundle update.
- Requests from delegated child agents are rejected by DSH itself
  (`DELEGATED_CALLER`); bundles do not change that boundary.

## Uninstall

- Disable or remove the bundle row in DSH (Plugins page or `plugin_manager`).
  Cleanup closes the loopback server, stops the helper, and ends the dedicated
  Edge process.
- Local state stays under `%TEMP%\dsh-question-popup\`; delete that directory to
  remove it.
- To stop reading the market index, remove its URL from DSH settings.

## Troubleshooting

| Symptom | Check |
|---|---|
| Bundle listed but nothing happens | The profile must match (`plugin_manager` reports the live profile dir); check DSH logs |
| Popup never appears, dialog works | `%TEMP%\dsh-question-popup\popup.log` — `desktop popup unavailable, native questions only: <reason>` |
| Popup shows, not on top | Do not set `debugPort` in production and do not inject extra Edge flags; topmost is asserted after the window is shown |
| Popup answer leaves the DSH card | The request was not timed (e.g. `timeout: -1`) or `shadowTimedTool` is `false` |
| `index.json` rejected by DSH | `npm run validate` — it runs the vendored format-1 validator used by the market |

## Repository layout

```
.                     LICENSE, NOTICE, CHANGELOG, AGENTS.md, CI, index.json
scripts/              make-index, validate-index, sentinel, vendored validator
docs/DESIGN.md        mechanism + upstream source references
packages/<name>/      publishable DSH bundle (lib/, ui/, locale/, tests/, tools/)
```

## Development

```powershell
npm run sentinel        # import sentinel for every package host half
npm test                # all tests (node --test at the root, fixtures included)
npm run validate        # validate index.json with the vendored validator
npm run index           # regenerate index.json from git HEAD
npm run index:check     # index matches manifests + pinned commits contain versions
npm run check           # sentinel + tests + validate + index:check
```

`npm run index:check` is the CI gate: it compares the committed index with the
current package manifests (ignoring each version's pinned commit) and verifies
that every pinned commit really contains the indexed package version. It does
**not** compare against HEAD, so it still passes after you commit `index.json`
(HEAD then points at the index commit while the index keeps pinning the release
commit). `node scripts/index-check.test.mjs` exercises that behaviour offline.

Node 24 discovers `**/*.test.mjs`; do not pass a directory to `node --test`.

## Adding a plugin package

1. Create `packages/<name>/` with `package.json`, `cordis.patch.yml`, `lib/`,
   `tests/`, and two READMEs kept in sync: `README.md` (English) and `README.zh.md` (Chinese).
2. Declare `dsh.bundle` (`patch`, `platforms`) and `dsh.market`
   (`category`, `labels`, `title`, `description`). Referenced category/label ids
   must be declared in the root `package.json` `dsh.marketIndex`.
3. `npm run sentinel && npm test && npm run index && npm run validate`.
4. Follow the sanitization rules in `AGENTS.md` (no absolute paths, user names,
   session ids, or private artifacts).

## Release

See `AGENTS.md` §8. In short: bump version → add a `CHANGELOG.md` entry →
`npm run check` → commit → `npm run index` and commit `index.json` (pinned to the
release commit) → `npm run index:check` must pass → push. Optional npm publish,
then regenerate the index with `--npm`.

## License and attribution

MIT — see `LICENSE`. The model-facing `ask_user_question` schema and the vendored
format-1 index validator are derived from MIT-licensed DeepSeek Harness packages;
their notices are reproduced in `NOTICE`.
