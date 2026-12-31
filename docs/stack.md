# Can every pin use a wheel?

`wheelwindow stack` checks the same exact package versions against each target. Use it before building an offline wheelhouse, adding a CI runner or switching Python versions. A single missing wheel can force a source build even when a package has a source archive.

[Try the matrix](https://a842869143-source.github.io/wheelwindow/stack.html?lang=en) · [打开中文示例](https://a842869143-source.github.io/wheelwindow/stack.html?lang=zh) · [Public pins](../examples/stack/requirements.txt) · [Targets](../examples/stack/targets.txt)

## Reproduce a Linux ARM64 gap

Run the included example from anywhere with WheelWindow installed. It reads a frozen public inventory and needs no network access.

```bash
wheelwindow demo stack --html stack.html
```

The example covers [six pins](../examples/stack/requirements.txt) on [four CPython 3.12 targets](../examples/stack/targets.txt). The Linux ARM64 gap matches a [case reported to uv](https://github.com/astral-sh/uv/issues/19372). The five other pins are comparison inputs for this example.

| Environment | Pins with a wheel | Selected archive bytes | Blocker |
| --- | ---: | ---: | --- |
| Linux x86-64, glibc 2.28 | 6/6 | 71,856,388 | — |
| Linux ARM64, glibc 2.28 | 5/6 | — | `hdbscan==0.8.42` |
| macOS 12 Apple Silicon | 6/6 | 57,171,096 | — |
| Windows x64 | 6/6 | 65,682,040 | — |

The [hdbscan release](https://pypi.org/project/hdbscan/0.8.42/#files) includes a source archive. The ARM64 target still lacks a matching wheel in this snapshot. A source build needs its own test.

From a checkout, run the actual gate on the same data. This returns `1` for the gap. The demo command returns `0` after checking its expected result.

```bash
wheelwindow stack src/wheelwindow/samples/tools/stack.json --offline \
  --targets examples/stack/targets.txt --json report.json --markdown summary.md
```

To see whether another version covers the affected target, inspect a few releases of just that package. This command reads public PyPI metadata.

```bash
wheelwindow history pypi:hdbscan --versions 0.8.39 0.8.40 0.8.41 0.8.42 0.8.43 0.8.44 \
  --target 3.12@manylinux_2_28_aarch64
```

## In the browser

Select **Check pins** to enter up to 24 reviewed public versions, or choose **Local bundle** to reopen a saved stack bundle or a single PyPI snapshot. Review the full list before choosing **Check on PyPI**. The browser validates the pins and targets before its first request. A failed lookup leaves the previous complete result in place.

Use the Python selector to change all columns at once. Use the sliders button to mix versions and platforms. Both actions reuse the current snapshots. The browser models a [fixed catalog](../scripts/build_site.py) and a subset of Python version constraints. Use the CLI for exact patches, host profiles and other supported tags.

Select the Linux ARM64 gap to open the evidence. **Find versions** prefills the project and environment in release history. **Replay uploads** prefills the exact version. Submit separately to query PyPI. Local imports never prefill these links.

Choose **Export → Reusable snapshots** to save the inputs for another check. Offline HTML contains the result only. Keep the original `--host` profiles if a report uses host labels. Only explicit targets can be reused as `targets.txt`.

## Check your own list

Create a UTF-8 file of reviewed, **public** pins. A blank line or a comment is fine. Inline comments need a space or tab before `#`.

```text
# public.txt
numpy==2.2.6
scipy==1.15.3
hdbscan==0.8.42  # compare both Linux architectures
```

```bash
wheelwindow stack public.txt --pypi \
  --target 3.12@manylinux_2_28_x86_64 --target 3.12@manylinux_2_28_aarch64 \
  --save-bundle releases.json --html stack.html
```

**Review names before using `--pypi`.** That switch sends each normalized name and exact version to the public [PyPI release API](https://docs.pypi.org/api/json/#get-a-release). WheelWindow cannot identify your private project names. The list and targets are validated before the first lookup. No credentials, private indexes, direct file URLs or dependency resolvers are used. A missing release or failed lookup stops the check without exporting a partial bundle.

The input is a small subset of the [pip requirements format](https://pip.pypa.io/en/stable/reference/requirements-file-format/). Use one `project==version` per line. Case and separator differences in project names are normalized. Equivalent repeated pins collapse into one row in first-seen order. Conflicting versions, ranges, wildcards, local version labels, extras, markers, hashes, line continuations, URLs and installer options stop the check. Export or review a separate list if your lockfile uses those features. A green result covers only the supplied pins.

## Recheck without a network

```bash
# Change the target without fetching metadata again
wheelwindow stack releases.json --offline --target 3.12@win_amd64

# Or combine existing public PyPI snapshots into a portable bundle
wheelwindow stack numpy.json scipy.json --offline --save-bundle releases.json

# Capture effective installer tags on a machine you actually deploy to
wheelwindow host -o machine.json
wheelwindow stack releases.json --offline --host machine.json
```

- With no target flags, the CLI checks `3.13@manylinux_2_28_x86_64`, `3.13@macosx_12_0_arm64` and `3.13@win_amd64`. Supplying any targets replaces this list.
- Use repeatable `--target`, one shared `--targets FILE` and repeatable `--host FILE`. The report uses that order. A project-specific target plan applies only to that one project. See [modeled environments](method.md#modeled-environments) for tags and patch versions.
- Supply one bundle or individual `wheelwindow.snapshot/v1` files with `origin: pypi`, one snapshot per distinct project. Input order is preserved. Local JSON never triggers a lookup. Review third-party snapshots before trusting or sharing them.
- Limits are 24 distinct projects, 48 distinct targets and 4,096 total release files. The pin list is limited to 64 KiB and combined snapshot input to 24 MiB.

## Read the evidence

Each cell applies the [same wheel matching rules](method.md) as `check`. The first eligible upload wins, with filename order breaking ties. A resolver may prefer a different file. A failed cell can show a rejected wheel as evidence.

| JSON status | Meaning and next step |
| --- | --- |
| `ready` | A compatible, active wheel exists. Inspect its filename, tag and SHA-256. |
| `requires-python` | The wheel's own Python constraint excludes this interpreter. Check the patch version too. |
| `abi` | Check the CPython version and ABI, including free-threaded builds. |
| `platform` | Check OS, architecture and libc. An optional `higher_target` suggests a higher matching platform floor for this pin. Recheck the whole stack before changing it. |
| `yanked` | A matching file was withdrawn. Review the release and choose another pin. |
| `no-wheel` | No wheel is listed. `sdist` records whether an active source archive exists. |

An environment total sums the selected wheel archive sizes **only** for a complete target with positive known byte counts and a safe integer total. Older snapshots without sizes still work. A blank total means unknown or incomplete. The figure excludes dependencies outside the list, source builds, caches, network overhead and installed sizes.

`--save-bundle` writes `wheelwindow.stack-bundle/v1` with normalized `releases` for replay. `--json` writes `wheelwindow.stack/v1` with `packages`, ordered `targets` and `summary`. The nth cell of every package corresponds to the nth target. `summary.complete` counts fully covered targets, `blocked` counts distinct projects with gaps, and `missing` counts failed cells. Use `--markdown` for job summaries and `--html` for a standalone report. A single output may use `-` for stdout.

Exit codes are `0` for full coverage, `1` for missing matches and `2` for invalid inputs or operational failures. See [GitHub Actions](action.md#check-pinned-packages) for CI integration. Follow up with an installer test such as [pip download](https://pip.pypa.io/en/stable/cli/pip_download/) on each deployment environment to verify dependency resolution and actual file selection.
