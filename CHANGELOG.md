# Changelog

All notable changes to this repository are documented here. Per-package
versions follow SemVer and are listed in each package's `package.json`; this
file records the repository-level milestones that matter to users.

## 0.1.1 - 2026-12-02

### Added

- Focus-aware popup: while the DSH window itself has focus the popup stays hidden
  (the question keeps waiting and the DSH card remains answerable) and it
  re-appears at the remembered position/height, topmost, once DSH loses focus.
  A question that arrives while DSH is focused is not flashed at all. Configurable
  with `hideWhenDshFocused` (default `true`) and `dshFocusProcesses`
  (default `["DeepSeek Harness"]`); a failed focus probe is fail-open and focus
  changes never answer or end the question.

### Changed

- Docs: split the bilingual README into `README.md` (English) and
  `README.zh.md` (Chinese), for the repository root and for
  `packages/dsh-desktop-question-popup`. Both files stay complete and are kept in
  sync. The package `files` whitelist is unchanged, but npm always publishes
  files named `readme*`, so the package tarball now has 19 entries (the
  whitelist, `package.json`, and `README.zh.md`).
- The desktop popup is now **movable**: a user drag is detected from the live
  window rect, page-height updates keep the dragged top-left corner (only the
  height changes) instead of snapping back to the bottom-right corner, the
  position is remembered across questions/restarts in
  `%TEMP%\dsh-question-popup\window-position.json` (`rememberPosition: true` by
  default), and a window dragged outside the work area is pulled back in.

## 0.1.0 — 2026-11-07

First public snapshot of the monorepo; `@layman-hu/dsh-desktop-question-popup@0.1.0` was published to npm on 2026-11-06T17:22:45Z.

### Added

- Monorepo skeleton: root workspace manifest, `pnpm-workspace.yaml`, MIT
  `LICENSE`, `NOTICE` (upstream attributions), this changelog, CI workflow.
- `packages/dsh-desktop-question-popup` 0.1.0 — Windows desktop popup that
  mirrors DSH `ask_user_question` in a bottom-right always-on-top Edge window;
  whichever side answers first ends the other. It installs a shadowed timed
  `ask_user_question` on each live agent so the DSH question card is removed
  when the popup answers.
- Format-1 plugin market index (`index.json`) plus `scripts/make-index.mjs`
  (generates it from `git HEAD` and the package manifests) and
  `scripts/validate-index.mjs` (validates it with the vendored upstream
  validator).
- `scripts/sentinel.mjs` — import sentinel that fails when a package host half
  imports a bare or `@deepseek-ai/*` specifier (which the harness would only
  discover as a silent load failure).
- `docs/DESIGN.md` — mechanism, upstream source references, and the runtime
  pitfalls this plugin had to work around.

### Fixed

- `scripts/make-index.mjs --check` no longer reports "stale" forever after
  `index.json` is committed: it now compares the index against the current
  package manifests (ignoring each version's pinned `source.commit`) and instead
  verifies that every pinned commit really contains the indexed package version.
  Generation also derives `publishTimestamp` from the pinned commit's commit time
  by default, so regenerating the same commit is deterministic.
- Added `scripts/index-check.test.mjs`, an offline fixture suite (throwaway git
  repositories) that covers the commit-then-check flow, version drift, a missing
  pinned commit, and an invalid `publishTimestamp`; CI runs it.
