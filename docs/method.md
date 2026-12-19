# What a WheelWindow result means

A target passes when one wheel in the selected release has a compatible filename tag, satisfies its own `Requires-Python` restriction, clears the configured yank rule and is present by the chosen cutoff. This is an existence check. The file shown is the earliest such upload, breaking ties by filename. Local directories use filename order. A resolver may prefer another file.

## Inputs and evidence

- `pypi:distribution==version` sends one release-specific [PyPI JSON API](https://docs.pypi.org/api/json/#get-a-release) query with bounded retries on transient errors. The CLI never follows file URLs. It reads the `urls` array and per-file metadata. The project-level `info.requires_python` cannot establish the requirements of every wheel.
- A flat distribution directory contains one project and version. Only `.whl`, `.tar.gz` and `.zip` files enter the inventory. Gather platform artifacts from nested job directories first. Links, empty files, mixed releases, invalid wheel metadata and unsupported archive names fail the check. Keep unrelated ZIP files elsewhere.
- WheelWindow reads the sole top-level `.dist-info/METADATA` header block in each wheel and checks name and version. It hashes local files and treats source archives as opaque bytes. It does not check internal `WHEEL` tags, validate `RECORD`, inspect native libraries, run builds or import the inspected project.
- A snapshot stores normalized project and version, origin, filenames, SHA-256, per-file Python requirements, upload timestamps and yank flags. The build receipt has no upload dates. Its digest is meaningful only if you trust the receipt and the index response.
- A `host` profile records the current interpreter's release triple and [packaging.tags.sys_tags](https://packaging.pypa.io/en/stable/tags.html#packaging.tags.sys_tags). It does not query the user's pip installation. Prerelease suffixes are omitted, and pip may bundle a different version of packaging. Inspect the file before sharing it.

### Three independent checks

1. `--base` compares eligible targets with the previous release. A consolidated `abi3` wheel can preserve coverage even when several files disappear.
2. `--built` compares the candidate against the same-version local build. This is a strict file-set check over in-scope artifacts. An unexpected file, missing file, changed digest, different wheel specifier set or current yank is a discrepancy. Even `--include-yanked` cannot silence receipt drift.
3. `--require-sdist` checks the presence of at least one source archive under the selected time and yank filters. Source buildability and Python suitability are separate questions.

Use an explicit target list as the supported contract. With explicit targets, `require` is the default. Without explicit targets, `--base` selects `preserve`. A baseline with no matching targets fails closed. With neither option, `any` only checks for one match in the generated list. A planned retirement can be expressed by checking the new support list and keeping a separate baseline report for review.

## Modeled environments

A synthetic target has the form `3.13.2t@manylinux_2_28_aarch64`. `t` selects a free-threaded CPython build. Unspecified patches use zero.

| Family | Scope |
| --- | --- |
| Interpreter | CPython 3.9 through 3.15, free-threaded 3.13t through 3.15t. No implicit debug ABI. |
| Linux/glibc | `manylinux_2_N_x86_64` from 2.5 and `manylinux_2_N_aarch64` from 2.17. Includes applicable manylinux1, 2010 and 2014 aliases. |
| Linux/musl | `musllinux_1_N_x86_64` and `musllinux_1_N_aarch64`. Tags for glibc and musl stay separate. |
| macOS | `macosx_10_9_x86_64` through 10.15, then major versions 11 through 29 at minor zero on x86_64 and arm64. Universal2 expansion uses packaging. |
| Windows | `win32`, `win_amd64` and `win_arm64`. |

Synthetic Linux targets include native `linux_ARCH` tags that packaging may accept. Those labels alone cannot establish libc compatibility. The model assumes normal CPU and libc support for the specified architecture. Use a host profile when a particular environment matters. Full interpreter and ABI tags come from [packaging.tags](https://packaging.pypa.io/en/stable/tags.html), including compressed tags, `abi3` and `abi3t`. See [platform compatibility tags](https://packaging.python.org/en/latest/specifications/platform-compatibility-tags/), [PEP 600](https://peps.python.org/pep-0600/), [PEP 656](https://peps.python.org/pep-0656/) and [PEP 803](https://peps.python.org/pep-0803/).

### Discovering lost system floors

The default grid has 81 combinations. It pairs 3.10–3.15 and 3.13t–3.15t with glibc 2.17 x64, glibc 2.28 x64 and ARM64, musl 1.2 x64 and ARM64, Windows x64 and ARM64, and macOS 12 x64 and ARM64.

Without explicit targets, the CLI also derives probes from supported platform-specific wheel tags in the baseline, or the candidate when there is no baseline. It expands legacy aliases and universal2, tries modeled interpreter and ABI combinations including 3.9, and keeps only probes that actually match the reference file. It does not discover arbitrary patch boundaries or infer platforms from a universal `any` wheel. The report lists reference wheels with no probe in `unrepresented`. Discovery is a sample, not an exhaustive support guarantee.

When a platform is missing, the checker looks for a higher same-family, same-architecture target that matches an eligible wheel in the full candidate set. If found, `higher_target` records the lowest such modeled version. This does not propose changing the user's OS. It gives the maintainer a concrete deployment tag to review.

## Time and yanks

`--at` takes an ISO timestamp with an offset. `--after` takes nonnegative seconds since the earliest file still listed for the candidate version. Boundaries are inclusive. The time filter applies to the candidate only. Baseline and build stay fixed. For historical queries a receipt may therefore report a yet-to-arrive file as missing at the cutoff.

The viewer places one step per distinct upload time and inserts the original cutoff if needed. Slider motion updates the target lanes and issue note. The file inventory, original policy result and exported JSON remain unchanged. To create a new time-specific verdict use the CLI with the selected timestamp.

The [file yanking specification](https://packaging.python.org/en/latest/specifications/file-yanking/) allows yank state to change and installers to make exceptions for some pins. WheelWindow excludes currently yanked files by default, even for exact pins. `--include-yanked` is for inspecting the file structure. Neither mode can reconstruct past yanks, deleted files, CDN propagation, client caches or an individual install. [PEP 694](https://peps.python.org/pep-0694/) describes the motivation for atomic publication. A future atomic upload path could remove some timing gaps while leaving support changes and build reconciliation relevant.

## Machine-readable output

`wheelwindow snapshot` produces `wheelwindow.snapshot/v1`. `wheelwindow host` produces `wheelwindow.target/v1`. Only `wheelwindow check --json FILE` and the viewer's export are `wheelwindow.report/v1`. Open the latter with **Open JSON**. Source metadata and reports have different schemas.

| Field | Meaning |
| --- | --- |
| `rows[].release.status` | `ready`, `later`, `yanked`, `requires-python`, `platform`, `abi` or `no-wheel` |
| `rows[].change` | `kept`, `lost`, `gained` or `gap` with a baseline. Otherwise `covered` or `missing`. |
| `rows[].inspect` | Suggested next check. A missing build match cannot distinguish a failed job from an artifact collection mistake. |
| `rows[].release.filename` | First eligible file, first later match, or one rejected example from the full set. |
| `differences` | Discrepancies against the build receipt, independent of target count. |
| `summary.failures` | `required-targets`, `empty-baseline`, `no-coverage`, `missing-sdist` or `artifact-drift`. |
| `engine` | WheelWindow and packaging versions used to compute the report. |

The CLI accepts at most 256 targets, 4,096 files per inventory, 512 expanded tags per filename, 24 MiB of input JSON and a 4 MiB wheel metadata entry. HTML and JSON include full file evidence. Markdown caps the row and discrepancy tables at 80 and 40 respectively.

### Browser preview

The hosted preview uses a tag catalog generated from packaging and checked examples. It checks one of nine CPython versions on the nine fixed platforms, at patch zero. Supported Python constraints are comma-separated stable numeric comparisons with up to three components, compatible-release clauses and equality or exclusion wildcards. Other specifiers stop the preview. Use the CLI for release gates, build receipts, OS floor discovery, exact patch versions and host profiles.

The browser requests public metadata directly from PyPI on explicit submission. No report is sent with that request. Standalone HTML generated by the CLI has no live query code and uses a network-blocking content policy. The viewer renders the data in a supplied report without independently verifying that its claims are true.
