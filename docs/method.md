# What a WheelWindow result means

A target passes when one wheel in the selected release has a compatible filename tag, satisfies its own `Requires-Python` restriction, clears the configured yank rule and is present by the chosen cutoff. This is an existence check. The file shown is the earliest such upload, breaking ties by filename. Local directories use filename order. A resolver may prefer another file.

## Inputs and evidence

- `pypi:distribution==version` sends one release-specific [PyPI JSON API](https://docs.pypi.org/api/json/#get-a-release) query with bounded retries on transient errors. The CLI never follows file URLs. It reads the `urls` array and per-file metadata. The project-level `info.requires_python` cannot establish the requirements of every wheel.
- A flat distribution directory contains one project and version. Only `.whl`, `.tar.gz` and `.zip` files enter the inventory. Gather platform artifacts from nested job directories first. Links, empty files, mixed releases, invalid wheel metadata and unsupported archive names fail the check. Keep unrelated ZIP files elsewhere.
- The release inventory checker reads the sole top-level `.dist-info/METADATA` header block in each wheel and checks name and version. It hashes local files and treats source archives as opaque bytes. It does not check internal `WHEEL` tags, validate `RECORD`, inspect native libraries, run builds or import the inspected project.
- A snapshot stores normalized project and version, origin, filenames, SHA-256, per-file Python requirements, upload timestamps and yank flags. Build receipts and new snapshots from the PyPI release JSON API also record file sizes when available. Old receipts without sizes still work for digest comparisons. The build receipt has no upload dates. Its digest is meaningful only if you trust the receipt and the index response.
- A `host` profile records the current interpreter's release triple and [packaging.tags.sys_tags](https://packaging.pypa.io/en/stable/tags.html#packaging.tags.sys_tags). It does not query the user's pip installation. Prerelease suffixes are omitted, and pip may bundle a different version of packaging. Inspect the file before sharing it.

### Check several packages or inspect a local archive

[Stack](stack.md) applies the wheel matcher independently to every exact pin and target. A target is complete only if **every** listed version has a matching non-yanked wheel. The download estimate uses the first matching file for each package and omits incomplete totals. No package is installed.

[Wheel size](footprint.md) reads one or two local wheel archives. It also checks the inner `WHEEL` tags, streams or bounds decompression, and compares members by content digest. Full compressed archive bytes drive size and growth gates. Per-file differences describe unpacked bytes.

### Compare several releases

[Find a matching release](history-choice.md) explains how the highest matching version, gaps and recovery are computed from the selected versions.

`wheelwindow plan pypi:project==version --python 3.12 -o targets.txt` drafts a list using eligible wheels in one reference release. Repeat `--python` to include multiple minors. It keeps the lowest matching modeled floors within a platform family when their tag sets nest. One universal2 wheel can cover two targets. A pure Python wheel can cover many. A minor with no match is rejected. Review the proposed targets, especially Python versions, planned retirements and files outside the model. The `# wheelwindow-project:` comment prevents accidental use on a different project. Plain target lists remain valid.

`wheelwindow history pypi:project --targets targets.txt --last 6 --html history.html` reads one public [Index API](https://docs.pypi.org/api/index-api/) project listing. It uses up to 24 stable versions by PEP 440 order, retaining yanked releases as evidence. `--versions` takes exact versions in the supplied order, including prereleases. Unrecognized filenames across the listing are counted. An explicitly requested version with no recognized files is an error. Some legacy source archives used dashed dates or extra numeric suffixes. A verified project prefix and a corresponding index version can isolate an ambiguous filename. Selecting a version it could affect stops the comparison. An unexpected project still stops the whole check. Alternatively, pass up to 24 same-project PyPI snapshot paths, or exact `pypi:project==version` inputs. A build directory has no public upload time.

The list of targets stays fixed. `--after` defaults to 300 seconds for history. `--require-sdist` adds one requirement. **Ready** means all requirements matched at that point, **late** means the full record fills all remaining gaps, **gap** means at least one is still absent and **yanked** means every listed file is currently yanked. A gap can coexist with late uploads. The completion time is measured to the last of the first eligible matches. It can precede the last file. History is an informational report and returns 0 even for gaps. Use `check` to enforce a policy.

The standalone HTML matrix includes filenames, timestamps and any selected host labels, plus a copy button for an individual result. Its data is embedded, with no live queries. `--json` emits `wheelwindow.history/v1` with `first_matches` (filename and UTC time per matched requirement), `later` and `missing` for each version. `--markdown` provides a short summary. Keep outputs separate from inputs.

#### Reading the wait analysis

The `readiness` field groups releases into `ready`, `late`, `gap` and `yanked`. Each entry in `milestones` records the earliest integer `after` in seconds, the versions added at that point and the cumulative count of complete releases. We round **up** for an actionable cutoff. The matrix and CLI round elapsed times **down**. The file panel preserves fractional seconds. For a file that arrives at 300.000001 seconds, its recheck button applies `--after 301` to the whole table. A version with any missing requirement has no completion milestone. The times describe the observed files and cannot predict future uploads.

`recurring_gaps` includes a target when at least two full snapshots have no eligible match. Fully yanked releases and wheel matches rejected specifically as yanked are excluded. A source requirement counts once per version. A gap can reflect a deliberate support change.

In **Changes**, each release starts at its own first listed upload. The initial base is the nearest complete column to the left, falling back to the previous column. If the first column is selected, the first two are compared. You can change or swap the pair. **Lost** and **gained** compare existence of an eligible file across the complete inventories. An eligible file crossing the cutoff in either direction is a timing change. **Status changes only** hides rows with the same status and rejection reason, even if their filenames or exact times differ. The matrix uses the same cutoff on both sides. The CLI `check --base` applies a cutoff only to the candidate.

### Compare the same PyPI version twice

Save an earlier observation with `wheelwindow snapshot pypi:project==version -o before.json` or use **Files & export** on a live history result. Compare that file with a later snapshot using `wheelwindow changes before.json after.json --offline`. To read the second observation from PyPI, replace `after.json --offline` with `pypi:project==version`. Each input must be a PyPI inventory of the same project and version. Use `check --built` for a build receipt.

The CLI compares the set of filenames and four normalized fields on shared names. It compares SHA-256, the recorded Requires-Python text, UTC upload time and current yank flag. A text-only change to a specifier can appear even if its meaning is unchanged. File sizes and yank reasons are outside this comparison. The tool cannot attribute changes to an actor or recover events between observations.

Use `--json` for `wheelwindow.changes/v1`, with `before_files`, `after_files`, counts for `added`, `removed` and `changed`, and a row per differing filename with both records. A missing side is null. Use `--markdown` for a concise list of names and changed fields. The command exits 0 when records agree, 1 for differences and 2 for invalid input or an operational error.

### Compare two publishing channels

[`wheelwindow reconcile`](channels.md) checks the exact distribution filenames and advertised SHA-256 values of a GitHub Release and a PyPI release. It reports a missing GitHub hash as unverified. It tracks PyPI yanks separately. Neither listing reveals a file's build provenance. Use a saved build receipt to check what was originally assembled.

### Three independent checks

1. `--base` compares eligible targets with the previous release. A consolidated `abi3` wheel can preserve coverage even when several files disappear.
2. `--built` compares the candidate against the same-version local build. The source `pypi:from-build` gets the exact name and version from this receipt. This is a strict file-set check over in-scope artifacts. An unexpected file, missing file, changed digest, different wheel specifier set or current yank is a discrepancy. Even `--include-yanked` cannot silence receipt drift.
3. `--require-sdist` checks the presence of at least one source archive under the selected time and yank filters. Source buildability and Python suitability are separate questions.

Use an explicit target list as the supported contract. With explicit targets, `require` is the default. Without explicit targets, `--base` selects `preserve`. A baseline with no matching targets fails closed. With neither option, `any` only checks for one match in the generated list. A planned retirement can be expressed by checking the new support list and keeping a separate baseline report for review.

## Modeled environments

A synthetic target has the form `3.13.2t@manylinux_2_28_aarch64`. `t` selects a free-threaded CPython build. Unspecified patches use zero.

| Family | Scope |
| --- | --- |
| Interpreter | CPython 3.9 through 3.15, free-threaded 3.13t through 3.15t. No implicit debug ABI. |
| Linux/glibc | `manylinux_2_N_ARCH` from 2.5 on x86_64 and i686, or 2.17 on other modeled CPUs. Includes applicable manylinux1, 2010 and 2014 aliases. |
| Linux/musl | `musllinux_1_N_ARCH`. Tags for glibc and musl stay separate. |
| Linux architectures | x86_64, i686, aarch64, armv7l, ppc64, ppc64le, s390x, riscv64, loongarch64. |
| macOS | `macosx_10_9_x86_64` through 10.15, then major versions 11 through 29 at minor zero on x86_64 and arm64. Universal2 expansion uses packaging. |
| Windows | `win32`, `win_amd64` and `win_arm64`. |

Synthetic Linux targets include native `linux_ARCH` tags that packaging may accept. Those labels alone cannot establish libc compatibility. The model assumes normal CPU and libc support for the specified architecture. Use a host profile when a particular environment matters. Full interpreter and ABI tags come from [packaging.tags](https://packaging.pypa.io/en/stable/tags.html), including compressed tags, `abi3` and `abi3t`. See [platform compatibility tags](https://packaging.python.org/en/latest/specifications/platform-compatibility-tags/), [PEP 600](https://peps.python.org/pep-0600/), [PEP 656](https://peps.python.org/pep-0656/) and [PEP 803](https://peps.python.org/pep-0803/).

### Discovering lost system floors

The default grid has 81 combinations. It pairs 3.10–3.15 and 3.13t–3.15t with glibc 2.17 x64, glibc 2.28 x64 and ARM64, musl 1.2 x64 and ARM64, Windows x64 and ARM64, and macOS 12 x64 and ARM64.

Without explicit targets, the CLI also derives probes from supported platform-specific wheel tags in the baseline and candidate. It expands legacy aliases and universal2, tries modeled interpreter and ABI combinations including 3.9, and keeps only probes that actually match a file used for discovery. It does not discover arbitrary patch boundaries or infer platforms from a universal `any` wheel. The report lists reference wheels with no probe in `unrepresented`. These probes cannot cover every possible environment.

When a platform is missing, the checker looks for a higher same-family, same-architecture target that matches an eligible wheel in the full candidate set. If found, `higher_target` records the lowest such modeled version. This does not propose changing the user's OS. It gives the maintainer a concrete deployment tag to review.

## Upload budgets

These checks are optional. Confirm the project's current [PyPI storage limits](https://docs.pypi.org/project-management/storage-limits/) before setting thresholds. Example values below are illustrative.

```sh
wheelwindow check dist/ --targets wheels.txt --file-limit 100MiB --project-limit 10GiB --project-used pypi
wheelwindow check built.json --offline --targets wheels.txt --project-limit 10GiB --project-used 8200MiB
```

- Use a flat local directory or a build receipt containing byte sizes. Whole numbers in bytes, B, KB, MB, GB, KiB, MiB and GiB are accepted. Decimal and binary units differ. An exact fit passes.
- A manual usage figure adds every staged file to that figure. `pypi` estimates existing usage across the public index, including yanked and older file types. An identical filename, size and SHA-256 counts only once on a retry. An existing filename with conflicting size or digest fails. The file limit applies to pending files.
- The estimate cannot know private account settings, simultaneous uploads or server-side accounting. A failed query is an error. Use a manual value for a new project. A successful estimate cannot guarantee PyPI acceptance. PyPI's [14-day policy](https://blog.pypi.org/posts/2026-07-22-releases-now-reject-new-files-after-14-days/) can also prevent late additions.

## Time and yanks

`--at` takes an ISO timestamp with an offset. `--after` takes nonnegative seconds since the earliest file still listed for the candidate version. Boundaries are inclusive. The time filter applies to the candidate only. Baseline and build stay fixed. For historical queries a receipt may therefore report a yet-to-arrive file as missing at the cutoff.

The viewer places one step per distinct upload time and inserts the original cutoff if needed. Slider motion updates the target lanes and issue note. The file inventory, original policy result and exported JSON remain unchanged. To create a new time-specific verdict use the CLI with the selected timestamp.

The [file yanking specification](https://packaging.python.org/en/latest/specifications/file-yanking/) allows yank state to change and installers to make exceptions for some pins. WheelWindow excludes currently yanked files by default, even for exact pins. `--include-yanked` is for inspecting the file structure. Neither mode can reconstruct past yanks, deleted files, CDN propagation, client caches or an individual install. [PEP 694](https://peps.python.org/pep-0694/) describes the motivation for atomic publication. A future atomic upload path could remove some timing gaps while leaving support changes and build reconciliation relevant.

## Machine-readable output

`wheelwindow snapshot` produces `wheelwindow.snapshot/v1`. `wheelwindow host` produces `wheelwindow.target/v1`. `wheelwindow check --json FILE`, the upload replay demos and the upload viewer's export use `wheelwindow.report/v1`. Open these with **Open JSON**. History JSON has its own schema. `reconcile` and the `files`, `digest` and `synced` demos use `wheelwindow.reconcile/v1`. A saved GitHub inventory uses `wheelwindow.github/v1`. Source metadata and reports have different schemas.

| Field | Meaning |
| --- | --- |
| `rows[].release.status` | `ready`, `later`, `yanked`, `requires-python`, `platform`, `abi` or `no-wheel` |
| `rows[].change` | `kept`, `lost`, `gained` or `gap` with a baseline. Otherwise `covered` or `missing`. |
| `rows[].inspect` | Suggested next check. A missing build match cannot distinguish a failed job from an artifact collection mistake. |
| `rows[].release.filename` | First eligible file, first later match, or one rejected example from the full set. |
| `differences` | Discrepancies against the build receipt, independent of target count. |
| `equivalent_tags` | Review groups with the same build tag, expanded tag set and Python specifier set among visible, eligible wheels. A different digest identifies different archive bytes. The check does not compare extracted contents or fail the policy. |
| `budget` | Optional staged sizes, estimated headroom, previously present, conflicting and oversized filenames. |
| `summary.failures` | `required-targets`, `empty-baseline`, `no-coverage`, `missing-sdist`, `artifact-drift`, `file-limit`, `project-limit` or `filename-conflict`. |
| `engine` | WheelWindow and packaging versions used to compute the report. |

The CLI accepts at most 256 targets, 4,096 files per inventory, 512 expanded tags per filename, 24 MiB of input JSON and a 4 MiB wheel metadata entry. HTML and JSON include full file evidence. Markdown caps the row and discrepancy tables at 80 and 40 respectively.

### Browser preview

The hosted preview uses a tag catalog generated from packaging. **Upload replay** checks one CPython version on nine default platforms. Following a selected public history cell adds its platform if necessary and focuses the matching row. **Release history** accepts up to 48 distinct model targets, plus an optional source archive. Ten CPython variants and 48 platform tags give 480 possible pairs. The quick picker exposes ten common platform and architecture combinations. In the list editor, add a Python version and a platform at a time, or paste literal targets and an optional project header from a targets file. Both views model the chosen minor at patch zero. Supported Python constraints are comma-separated stable numeric comparisons with up to three components, compatible-release clauses and equality or exclusion wildcards. Unsupported constraints stop the preview. Use the CLI for release gates, exact patches, host profiles and other platform floors.

The history form reads one public [Index API](https://docs.pypi.org/api/index-api/) listing, limited to 24 MiB after decompression. It groups recognizable wheel and source filenames, selects up to 3, 6 or 12 stable releases in numeric PEP 440 order including post-releases, or accepts up to 12 exact versions in the order supplied. Pre-releases require explicit selection. It retains yanked releases. Legacy filenames outside the browser parser are counted as skipped. It does not check for equivalent sets of wheel tags. Use the CLI for unusual filenames or large releases.

The history page keeps the last successful index in memory. **Edit check** reuses it for the same project. **Recheck on PyPI** requests a fresh listing. A setup link pins the versions, targets, pair and cutoff, then waits for the recipient to submit the form. It is not a frozen snapshot. **Gaps & delays** filters rows without changing the totals. **Download CSV** includes every cell, including filtered rows, with its elapsed microseconds, first filename or rejection. The file comparison accepts a saved PyPI snapshot for the selected version and sends no file data to the index.

The browser requests public metadata directly from PyPI on explicit submission. The [file check](channels.md) also requests public GitHub Release metadata. Opening a shared setup link does not run the check. No report is sent with that request. Standalone HTML generated by the CLI has no live query code and uses a network-blocking content policy. The viewer renders the data in a supplied report without independently verifying that its claims are true.
