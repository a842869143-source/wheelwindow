# Changelog

## 0.6.0

- Check 1–24 explicit pins across up to 48 environments with [Stack](docs/stack.md). Export the exact inputs for local rechecks. Try the frozen Linux ARM64 case with `wheelwindow demo stack`.
- [Inspect a local wheel](docs/footprint.md), compare versions, see per-file sizes and digests, and set compressed size or growth limits. The browser reads both files on your device. Try `wheelwindow demo footprint`.
- Find the [latest matching release](docs/history-choice.md) for one target or an entire selection, with the most recent gap and recovery. Compare matches at a cutoff with matches after all uploads.
- Use `command: stack` or `command: footprint` in [GitHub Actions](docs/action.md). Existing workflows default to `check`.
- Press Ctrl K or ⌘ K to search the five hosted tools in English or Chinese. Copy public example links, export interactive offline reports and use the same saved inputs across the browser and CLI.
- See when a GitHub file comparison can be retried in local time if the API supplies a reset time. Open a dated example when the exact release is already in the collection.
- Preserve byte sizes from PyPI release metadata when available. Older snapshots still load. Redirected CLI output uses UTF-8 on Windows. Report writers reject hard-linked destinations.

## 0.5.0

- Compare a GitHub Release with the same PyPI version in the [browser](https://a842869143-source.github.io/wheelwindow/files.html), [CLI](docs/channels.md) or [GitHub Action](docs/action.md). Inspect one-sided files, SHA-256 differences, missing hashes and PyPI yanks. Allow intentional GitHub-only files by exact name.
- Export an interactive offline HTML report from the browser or CLI. Save both inventories and replay them offline. The new `demo files`, `demo digest` and `demo synced` commands include public observations of spaCy and lxml.
- Follow a wheel from the file list to release history or upload replay. Combine CPython versions and platforms in one list, filter the matrix to gaps and delays and jump between the first matching uploads.
- Distinguish target coverage from file agreement in CI. Opt in to a short wait for uploads to reach PyPI. Defaults for existing checks are unchanged.
- Handle unrelated legacy source filenames in the project index without silently accepting incomplete versions. Reject partial HTTP responses and inconsistent GitHub asset pages.

## 0.4.0

- Compare public PyPI releases in the browser. Pick the last 3, 6 or 12 stable releases, or specify up to 12 versions. Reuse a targets list and edit it without repeating the lookup.
- Inspect when each release first matched every requirement. Try exact waits, find recurring gaps and compare two releases side by side. The same controls work in offline `history --html` reports.
- Copy Markdown or export CSV. A shared setup link fills in a form and waits for submission. Save a public snapshot for later comparison.
- Compare two observations of the same PyPI version with `wheelwindow changes` or the browser file menu. Report added and missing filenames and changes to SHA-256, upload time, Requires-Python and yank flags.
- Add release counts, integer-second milestones and recurring gaps to history reports. Wheel matching, `check` exit codes and GitHub Action policies are unchanged.

## 0.3.0

- Switch between release history and upload replay with a shared bilingual interface, a light or dark theme, and compact mobile views. Exported HTML reports work offline.
- Filter the example projects, compare their coverage by release and inspect a selected file. The segmented wheel follows the selected targets in table order. Go directly to a nearby version with a match.
- Play and pause uploads in recorded event order, scrub to any step or return to the check time. Playback does not change the original decision, file list or JSON export.
- Keep the same matching engine, report schema and GitHub Action behavior as 0.2.0.

## 0.2.0

- Generate a reviewable target list with `plan` and compare up to 24 releases with `history`. Export Markdown, JSON or an interactive, offline HTML matrix.
- Check the exact release recorded in a build receipt with `pypi:from-build`. Optionally check staged file sizes and projected storage. Old receipts still work for comparisons without budgets.
- Add `mode: warn` and the `missing` and `differences` outputs to the GitHub Action. The default remains enforcing.
- Expand Linux platform modeling and derive additional targets from both inventories. A previously passing automatic comparison can now find losses. Use explicit targets to specify the intended support policy.
- Flag groups of equivalent wheel tags for review. The advisory does not change the policy decision.
- Add six cargo-xwin snapshots, an updated upload timeline, a bilingual [14-project explorer](https://a842869143-source.github.io/wheelwindow/trials.html) and a [40-project frozen study](study/README.md).

## 0.1.0

- Compare two Python releases by interpreter, ABI, platform and per-file Python requirements. Derive additional targets from the reference wheel tags.
- Capture a build inventory, detect differences after upload and return a failing exit code for missing, unexpected, changed or yanked files.
- Replay a published version at a UTC timestamp or elapsed offset. Export an offline HTML report, JSON or a job summary.
- Export a host's installer tags for a remote maintainer to use without access to the original environment.
- Provide a read-only composite GitHub Action, a public release preview, and five offline replays from eight public inventories.
