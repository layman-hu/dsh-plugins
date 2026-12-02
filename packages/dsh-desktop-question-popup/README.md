English | [中文](https://github.com/layman-hu/dsh-plugins/blob/main/packages/dsh-desktop-question-popup/README.zh.md)

# @layman-hu/dsh-desktop-question-popup

A Windows desktop popup for DeepSeek Harness (DSH): when the agent needs a
choice, the same question also appears in a bottom-right, always-on-top window.
Whichever side answers first — the popup or the DSH UI — ends the other.

<!-- EN -->

## Overview

DSH's `ask_user_question` tool normally waits inside the DSH window. This bundle
adds a second, native-feeling surface for it:

- the question is rendered in a small dark window at the bottom-right corner of
  the primary screen, above other windows;
- the window shows the same questions, options, custom-answer field, and
  countdown as the DSH card;
- submitting from the popup returns that answer to the model and the DSH card
  disappears; answering in DSH hides the popup;
- closing the popup (button or Esc) produces **no answer** — DSH keeps waiting,
  and you can still answer there;
- the window can be **dragged**: a position you pick survives page-height
  updates for that question, is remembered for later questions (and across DSH
  restarts), and is pulled back inside the work area if dragged off-screen;
- it **hides while the DSH window has focus** and comes back when DSH loses
  focus — focus changes never answer or end the question, and the DSH card stays
  answerable throughout (configurable with `hideWhenDshFocused: false`).

The popup is opened lazily on the first question (helper process + Edge `--app`
window), hidden while idle, and torn down when the bundle is disabled.

## Why timed mode (the shadowed tool)

DSH ships `ask_user_question` inside an agent preset in two modes:

- **legacy** — blocking; the DSH card is removed only when the user acts in the
  DSH UI. A popup answer can therefore never close the card.
- **timed** — the request carries `{ callId, timed: true }`, the web client holds
  the wait through an `attachWait` stream, and the host closing that wait is what
  removes the card.

Because DSH's shipped row sits inside a preset that a profile patch cannot reach
(and an already-mounted agent is not rebuilt), this bundle registers its own
timed `ask_user_question` into each live agent's tools layer, where scoped tools
shadow the inherited preset row. The model-facing contract (description,
parameters including `timeout`, output schema, pending notice) is copied field
by field from DSH's timed tool; see `NOTICE`.

With the bundle disabled, the shipped legacy tool is used again — no
configuration to revert.

## Requirements

- Windows 10 or 11 (x64/arm64).
- Microsoft Edge installed (used only as a rendering host for the popup page).
- Windows PowerShell 5.1 (built in) or PowerShell 7 (`pwsh`) for the window
  helper.
- DSH `>=0.2.2-rc.1 <0.3.0` (pinned in `engines.dsh`).

## Install

### 1. Through the plugin market index

Add this index URL in DSH (Discover / Settings → plugins):

```
https://raw.githubusercontent.com/layman-hu/dsh-plugins/main/index.json
```

Then install **Desktop question popup** from the list.

### 2. Through `plugin_manager` with an explicit spec

Git (recommended until the package is published on npm). Replace `<commit>` with
the 40-hex commit from `index.json` / a release tag:

```
plugin_manager install_bundle  target=git+https://github.com/layman-hu/dsh-plugins.git#<commit>&path:/packages/dsh-desktop-question-popup
```

npm (after the package is published):

```
plugin_manager install_bundle  target=@layman-hu/dsh-desktop-question-popup@0.1.1
```

Both paths mount the bundle's `cordis.patch.yml` (one host-plane row). No preset
or `tool-ask-user` edit is required.

## Configuration

All fields are optional; the bundle patch uses the defaults.

| Field | Default | Meaning |
|---|---|---|
| `enabled` | `true` | `false` keeps the timed tool but never shows the popup |
| `shadowTimedTool` | `true` | `false` skips the shadowed tool (popup only for requests that are already timed) |
| `timeout` | `120` | default `timeout` value in seconds for the shadowed tool |
| `width` | `460` | window width in DIP |
| `minHeight` / `maxHeight` | `240` / `620` | content height clamp in DIP |
| `margin` | `12` | right/bottom margin from the work area, in DIP |
| `rememberPosition` | `true` | remember the position you dragged the popup to (`%TEMP%\dsh-question-popup\window-position.json`); `false` restores the bottom-right corner for every question |
| `hideWhenDshFocused` | `true` | hide the popup while the DSH window itself has focus and re-show it when DSH loses focus; focus changes never answer or end the question (`false` = previous always-visible behaviour) |
| `dshFocusProcesses` | `["DeepSeek Harness"]` | process names counted as "DSH is focused" (case-insensitive, `.exe` suffix optional) |
| `edgePath` | auto-detected | `msedge.exe` path |
| `shellPath` | auto-detected | helper host (`pwsh.exe` first, then `powershell.exe`) |
| `userDataDir` | `%TEMP%\dsh-question-popup\edge-profile` | dedicated Edge profile |
| `logFile` | `%TEMP%\dsh-question-popup\popup.log` | one-line diagnostics |
| `debugPort` | `0` | non-zero exposes Chromium DevTools on that loopback port (development only) |

Resetting the position: the state file is read **once, at plugin launch/reload**.
Deleting `%TEMP%\dsh-question-popup\window-position.json` while the plugin is
running does **not** take effect immediately — reload the plugin (bump both the
profile entry `id` and its `?rev=`) or restart DSH, and the next question opens in
the bottom-right corner again. `rememberPosition: false` likewise applies from the
next reload onward (nothing is read or written after that). Verified end-to-end on
2026-11-10: deleting the file and bumping `?rev` made the next popup open at
1235,609 (bottom-right).

## Behavior and semantics

| Case | Behavior |
|---|---|
| `timeout >= 1` (default from config) | `askTimed`; the popup participates; first answer wins |
| `timeout = -1` (model asks for a blocking answer) | shipped blocking path, **no popup**: without `wait.timed` the DSH card cannot be removed after a popup answer |
| non-timed `user-questions/request` | passed through to DSH unchanged |
| popup unavailable (not Windows, no Edge, helper failure, page not ready) | logged once, all questions take the native path; never blocks and never throws at the tool |
| user closes the popup | no answer is produced; DSH keeps waiting and remains answerable |
| a second question while a popup is open | the second one uses the native dialog (no stacked windows) |
| you drag the popup (title bar) | it is **not** snapped back: page height changes keep your top-left corner and only adjust the height; the position is remembered for later questions; dragging it off-screen pulls it back into the work area |
| DSH gains focus | the popup hides (**no answer** is produced and the question keeps waiting — the DSH card is still answerable); when DSH loses focus it re-appears at the same position/height, topmost |
| timed wait expires | tool returns `{ pending: true, callId, message }`; popup hides |
| bundle disabled/uninstalled | shadowed registration removed; the shipped legacy tool returns |

The default wait is 120 seconds; after that the tool returns `pending`, not a
skip. Requests from a delegated child agent are rejected by DSH itself
(`DELEGATED_CALLER`); this bundle does not change that boundary.

## Privacy and security

- The page is served by a loopback HTTP server on `127.0.0.1` with a random port
  and a random per-run token; every question/answer route requires the token.
- The popup runs in a **dedicated Edge profile** under
  `%TEMP%\dsh-question-popup\edge-profile`; your everyday browser profile,
  cookies, history, and extensions are never touched.
- No screen capture, no reading of other windows, no network access beyond
  loopback. The UI loads no CDN, no external font, no remote asset.
- Diagnostics never record question text or answers — only lifecycle lines
  (question count, window rect, state, call id).
- Cleanup kills only `msedge.exe` processes whose command line contains this
  bundle's dedicated profile directory; your own Edge windows are never touched.

## Known limitations

- **Windows only.** Non-Windows hosts skip the popup and keep the native flow.
- Requires Edge and PowerShell; without them the popup degrades to native.
- The shadowed tool depends on DSH's tool/agent internals (`dsh-tools` scoped
  layers, `user-questions` timed waits). It is pinned to
  `engines.dsh >=0.2.2-rc.1 <0.3.0`; a DSH upgrade outside that range may need a
  bundle update.
- `timeout: -1` deliberately does not use the popup (see the table above).
- The idle bundle keeps one Edge process and one PowerShell helper alive for
  fast popups (roughly 100–200 MB); they exit with DSH or when the bundle is
  disabled.

## Uninstall

- Disable or remove the bundle row in DSH (Plugins page / `plugin_manager`).
  Cleanup closes the loopback server, kills the helper, and stops the dedicated
  Edge process.
- The dedicated Edge profile and logs stay under `%TEMP%\dsh-question-popup\`;
  delete that directory to remove all local state.

## Troubleshooting

| Symptom | Check |
|---|---|
| No popup, DSH dialog still works | `%TEMP%\dsh-question-popup\popup.log` — look for `desktop popup unavailable, native questions only: <reason>` |
| `popup page did not become ready` | Edge installed? `edgePath` correct? another process using `debugPort`? |
| Popup shows but is not on top | Make sure `debugPort` is not set in production and no custom Edge flags are injected; topmost is asserted after the window is shown |
| Answering the popup leaves the DSH card open | The request was not timed (e.g. `timeout: -1`), or `shadowTimedTool` is `false` |
| Window stuck at an old size | Content height is re-reported after each render; check the page console via `debugPort` if you enabled it |

## Development

```powershell
cd packages/dsh-desktop-question-popup
node --test            # 76 offline tests (Node 24; do not pass a directory)
```

`tools/e2e-cdp.mjs` drives a real popup through Chromium DevTools (needs
`debugPort`): `--action answer --label <option>`, `--action dismiss`,
`--action observe`. It prints one JSON line with the DOM evidence and timestamps.

Repository-level checks: `npm run check` (import sentinel + tests + index
validation). See the repository `README.md` and `docs/DESIGN.md`.

## License

MIT (see the repository `LICENSE`). Model-facing schema and the vendored index
validator are derived from MIT-licensed DeepSeek Harness packages — see
`NOTICE`.
