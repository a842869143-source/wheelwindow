<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=en">
    <picture>
      <source media="(max-width: 640px) and (prefers-color-scheme: dark)" srcset="docs/images/cover-en-dark-small.webp">
      <source media="(max-width: 640px)" srcset="docs/images/cover-en-light-small.webp">
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/cover-en-dark.webp">
      <img src="docs/images/cover-en-light.webp" width="100%" alt="WheelWindow — Catch missing Python wheels before release.">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/?lang=en&amp;check=1"><strong>Check&nbsp;PyPI</strong></a>&nbsp;·&nbsp;<a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=en"><strong>14&nbsp;demos</strong></a>&nbsp;·&nbsp;<a href="#quickstart"><strong>Quickstart</strong></a> &emsp;
  <a href="docs/action.md"><strong>GitHub&nbsp;Actions</strong></a>&nbsp;·&nbsp;<a href="https://github.com/a842869143-source/wheelwindow/releases/tag/v0.3.0"><strong>v0.3.0</strong></a>&nbsp;·&nbsp;<a href="README.zh-CN.md"><strong>中文</strong></a>
</p>

WheelWindow checks the Python wheels in `dist/`, shows when each platform got a match on PyPI, and compares the published files with your build. It runs as a CLI, a GitHub Action or a [browser replay](https://a842869143-source.github.io/wheelwindow/?lang=en#delay).

**What if the previous release was missing the same wheels?** Comparing cargo-xwin 0.24.2 with 0.24.1 passes. Checking both against the same eight targets reveals three gaps. Windows x64, Windows x86 and Linux ARMv7 all return in 0.25.0.

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#cargo-xwin">
    <picture>
      <source media="(max-width: 640px) and (prefers-color-scheme: dark)" srcset="docs/images/matrix-en-dark-small.webp">
      <source media="(max-width: 640px)" srcset="docs/images/matrix-en-light-small.webp">
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/matrix-en-dark.webp">
      <img src="docs/images/matrix-en-light.webp" width="100%" alt="cargo-xwin on CPython 3.12, five minutes in. The six versions cover 3, 3, 8, 5, 5 and 8 of 8 targets. In 0.22.0 five more targets match after about 45 minutes.">
    </picture>
  </a>
</p>

[Open the matrix](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#cargo-xwin) and switch to **All uploads**. The five amber cells in 0.22.0 turn green. The gaps in 0.24.1 and 0.24.2 remain. Select any cell to share its exact version, target and cutoff. The wheel in the details panel follows the selected column. Each segment represents one target.

## Quickstart

Use Python 3.10+ in a virtual environment. The CLI depends only on [packaging](https://packaging.pypa.io/en/stable/). The wheel is distributed through [GitHub Releases](https://github.com/a842869143-source/wheelwindow/releases/tag/v0.3.0).

```sh
python -m pip install https://github.com/a842869143-source/wheelwindow/releases/download/v0.3.0/wheelwindow-0.3.0-py3-none-any.whl
wheelwindow demo repeat --html replay.html
```

Open `replay.html` locally. Press **Play** to step through upload events or use the slider to examine a single point. The original check stays fixed. You can also [download six offline replays](https://github.com/a842869143-source/wheelwindow/releases/download/v0.3.0/WheelWindow-offline.html) without installing anything.

### Check a run of releases

Start from a version you trust. Review the generated list once, then keep it in version control. Regenerating it from every build can silently accept a gap.

```sh
wheelwindow plan pypi:cargo-xwin==0.23.1 --python 3.12 -o wheels.txt
wheelwindow history pypi:cargo-xwin --versions 0.22.0 0.23.0 0.23.1 0.24.1 0.24.2 0.25.0 --targets wheels.txt --html history.html
```

Open **`history.html`** to explore the same matrix offline. Select a cell to copy its evidence. Replace `--versions` and the version list with `--last 6` for recent stable versions. Use `check` for a pass/fail decision.

### Before and after publishing

Put one release in a flat `dist/` directory. Use your own project's list in `wheels.txt`. Take a receipt **before** uploading.

```sh
wheelwindow snapshot dist/ --offline -o built.json
wheelwindow check built.json --targets wheels.txt --offline
```

Publish with your existing workflow. The receipt supplies the exact project and version for the next command.

```sh
wheelwindow check pypi:from-build --built built.json --targets wheels.txt --html after.html
```

If a target was absent from the build, inspect the build matrix and artifact collection. If the build had it, check the upload. Even when coverage is unchanged, `--built` catches missing or unexpected files, changed SHA-256 digests, changed wheel Python requirements and yanks.

## GitHub Action

Try a read-only job after collecting the release files. Replace the example targets with yours. `warn` writes policy failures to the job summary and sets `passed=false`. Invalid inputs and operational errors still fail the step.

```yaml
- name: Check assembled wheels
  id: wheels
  uses: a842869143-source/wheelwindow@v0.3.0
  with:
    mode: warn
    source: dist/
    targets: |
      3.12@manylinux_2_28_aarch64
      3.13@win_amd64
```

[Try a manual check](examples/trial.yml) · [Carry a receipt across jobs](docs/action.md) · [Check upload sizes](docs/method.md#upload-budgets) · [Review a proposed integration](docs/pilots.md)

## What the evidence can tell you

| Question | Inspect the files |
| --- | --- |
| Was the wheel late? | [pandas 2.2.3](https://a842869143-source.github.io/wheelwindow/?lang=en#delay) had four of eight Linux matches at five minutes. The 3.12 ARM64 wheel arrived after 5 h 53 min. |
| Did the same number of files cover the same targets? | [SedonaDB](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#sedonadb) listed 35 files in both versions. Eight previously matching targets lost coverage. |
| Can a different filename still work? | [sgp4](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#sgp4) has a `cp311-abi3` wheel that matches ordinary CPython 3.14. |

These are selected examples from public metadata. The projects have no implied affiliation. A match checks tags, `Requires-Python`, time and current yank flags. Installability, dependencies, native libraries, deleted files and historical yank states are outside scope. [Read the method](docs/method.md) or [reproduce the 40-project study](study/README.md).

<details>
<summary><strong>Policies, exit codes and exact environments</strong></summary>

- Explicit targets default to `require`. Every listed target must match. A minor version means patch zero. Use `3.12.8@win_amd64` for an exact patch or `3.14t` for free-threaded Python.
- With just a baseline, `preserve` requires a nonempty baseline and zero lost matches. With neither, `any` accepts one match on a modeled target. Add `--require-sdist` if you ship a source archive.
- `check` returns **0** on success, **1** on a policy failure and **2** on an input or operational error. `history` is informational. `demo` returns 0 when it reproduces a saved result, including an expected failure.
- Run `wheelwindow host -o host.json` on the affected system, review the file, then use `wheelwindow check pypi:pandas==2.2.3 --host host.json`. For the current machine use `--target local`.

</details>

[Replay notes](docs/cases.md) · [Contributing](CONTRIBUTING.md) · [Privacy](SECURITY.md) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)
