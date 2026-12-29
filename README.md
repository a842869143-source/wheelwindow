<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&amp;compare=1">
    <picture>
      <source media="(max-width: 680px) and (prefers-color-scheme: dark), (min-width: 768px) and (max-width: 940px) and (prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-en-dark-small.webp?v=4">
      <source media="(max-width: 680px), (min-width: 768px) and (max-width: 940px)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-en-light-small.webp?v=4">
      <source media="(prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-en-dark.webp?v=4">
      <img src="https://a842869143-source.github.io/wheelwindow/images/cover-en-light.webp?v=4" width="100%" alt="WheelWindow — Catch missing Python wheels before you publish. Compare public PyPI releases.">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&amp;compare=1">Try it</a> &ensp; <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&amp;base=0.23.1&amp;head=0.24.2&amp;changed=1#cargo-xwin">See changes</a> &ensp; <a href="#quickstart">Install</a> &ensp; <a href="docs/action.md">Actions</a> &ensp; <a href="README.zh-CN.md">中文</a>
</p>

WheelWindow checks your `dist/` against PyPI and shows which wheels arrived late, went missing or changed after release.

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#cargo-xwin">
    <picture>
      <source media="(prefers-reduced-motion: no-preference) and (max-width: 680px) and (prefers-color-scheme: dark), (prefers-reduced-motion: no-preference) and (min-width: 768px) and (max-width: 940px) and (prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/timeline-en-dark-small.svg">
      <source media="(prefers-reduced-motion: no-preference) and (max-width: 680px), (prefers-reduced-motion: no-preference) and (min-width: 768px) and (max-width: 940px)" srcset="https://a842869143-source.github.io/wheelwindow/images/timeline-en-light-small.svg">
      <source media="(max-width: 680px) and (prefers-color-scheme: dark), (min-width: 768px) and (max-width: 940px) and (prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/coverage-en-dark-small.svg">
      <source media="(max-width: 680px), (min-width: 768px) and (max-width: 940px)" srcset="https://a842869143-source.github.io/wheelwindow/images/coverage-en-light-small.svg">
      <source media="(prefers-reduced-motion: no-preference) and (prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/timeline-en-dark.svg">
      <source media="(prefers-reduced-motion: no-preference)" srcset="https://a842869143-source.github.io/wheelwindow/images/timeline-en-light.svg">
      <source media="(prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/coverage-en-dark.svg">
      <img src="https://a842869143-source.github.io/wheelwindow/images/coverage-en-light.svg" width="100%" alt="cargo-xwin on CPython 3.12. In an hour, 0.22.0 goes from 3 to 8 matches. Versions 0.24.1 and 0.24.2 stay at 5 of 8. All eight match again in 0.25.0. Open the six-release comparison.">
    </picture>
  </a>
</p>

At five minutes, cargo-xwin [0.22.0](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&after=2703&wait=1&v=0.22.0&target=3.12%40win_amd64#cargo-xwin) covered **3/8** targets. At 45 min 03 s it covered **8/8**. Both 0.24.1 and 0.24.2 stayed at **5/8**. Compare against the last complete release to [see the three lost targets](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&base=0.23.1&head=0.24.2&changed=1#cargo-xwin).

## Quickstart

[Compare a package](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&compare=1) across the last 3, 6 or 12 stable versions, or choose exact versions. Pick your platforms, set a wait time and export the results as Markdown or CSV. You can also [replay one version](https://a842869143-source.github.io/wheelwindow/?lang=en&check=1) or [open six replays offline](https://github.com/a842869143-source/wheelwindow/releases/download/v0.4.0/WheelWindow-offline.html).

For the CLI, download the [v0.4.0 wheel](https://github.com/a842869143-source/wheelwindow/releases/download/v0.4.0/wheelwindow-0.4.0-py3-none-any.whl). In the download directory, use a Python 3.10+ virtual environment.

```sh
python -m pip install wheelwindow-0.4.0-py3-none-any.whl
wheelwindow demo repeat --html replay.html
```

Open `replay.html` to inspect the files behind each result. Move the slider or press **Play** to follow uploads without changing the original decision.

<details>
<summary><strong>Install directly from GitHub Releases</strong></summary>

```sh
python -m pip install https://github.com/a842869143-source/wheelwindow/releases/download/v0.4.0/wheelwindow-0.4.0-py3-none-any.whl
```

The only runtime dependency is [packaging](https://packaging.pypa.io/en/stable/). See the [release files and checksums](https://github.com/a842869143-source/wheelwindow/releases/tag/v0.4.0).

</details>

## Check your release

Put one version's wheels in a flat `dist/` directory. Try a single target first, then replace it with the combinations your project supports.

```sh
wheelwindow check dist/ --target 3.12@win_amd64 --offline
```

<details>
<summary><strong>Compare six releases against a fixed list</strong></summary>

Start with a known-good release. Review `wheels.txt` and keep it in version control. Regenerating it from every build can quietly remove missing targets.

```sh
wheelwindow plan pypi:cargo-xwin==0.23.1 --python 3.12 -o wheels.txt
wheelwindow history pypi:cargo-xwin --versions 0.22.0 0.23.0 0.23.1 0.24.1 0.24.2 0.25.0 --targets wheels.txt --html history.html
```

Open `history.html` locally or [explore the saved example](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#cargo-xwin). Pick a cell to find the first matching file. Switch from **+5 min** to **All uploads** to distinguish delays from gaps. For recent stable releases, use `--last 6` in place of `--versions` and its list.

</details>

<details>
<summary><strong>Check whether the same version changed on PyPI</strong></summary>

A lockfile can miss a wheel uploaded after it was generated. Save a snapshot at lock time, then compare it with a later observation of the same version.

```sh
wheelwindow snapshot pypi:pandas==2.2.3 -o before.json
wheelwindow changes before.json pypi:pandas==2.2.3 --markdown changes.md
```

For a local comparison, use `wheelwindow changes before.json after.json --offline`. Exit **0** means the two lists agree, **1** means a filename or tracked field differs, and **2** means the check could not run. Add `--json changes.json` for the exact records.

In the browser, select a release and open **Files & export**. Save its snapshot, then use **Compare saved snapshot** after a new lookup. The selected file stays in your browser.

</details>

<details>
<summary><strong>Verify what reached PyPI</strong></summary>

Save the build receipt before publishing. Use a reviewed list for your own project.

```sh
wheelwindow snapshot dist/ --offline -o built.json
wheelwindow check built.json --targets wheels.txt --offline
```

Publish with your existing workflow, then check the exact project and version recorded in the receipt.

```sh
wheelwindow check pypi:from-build --built built.json --targets wheels.txt --html after.html
```

A wheel missing from the receipt points to the build or artifact collection. A file in the receipt but absent from PyPI warrants checking the upload. `--built` also compares unexpected files, SHA-256 digests, Python requirements and yank flags.

</details>

## GitHub Action

Try a read-only job after collecting the release files. Replace the example targets with yours. `warn` writes policy failures to the job summary and sets `passed=false`. Invalid inputs and operational errors still fail the step.

```yaml
- name: Check assembled wheels
  id: wheels
  uses: a842869143-source/wheelwindow@v0.4.0
  with:
    mode: warn
    source: dist/
    targets: |
      3.12@manylinux_2_28_aarch64
      3.13@win_amd64
```

[Try a manual check](examples/trial.yml) · [Carry a receipt across jobs](docs/action.md) · [Check upload sizes](docs/method.md#upload-budgets) · [Review a proposed integration](docs/pilots.md)

## More release checks

| Example | What the file list reveals |
| --- | --- |
| [pandas 2.2.3](https://a842869143-source.github.io/wheelwindow/?lang=en#delay) | The CPython 3.12 Linux ARM64 wheel arrived 5 h 53 min after the first upload. |
| [SedonaDB](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#sedonadb) | Two releases each listed 35 files. Eight previously covered targets lost a match. |
| [sgp4](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#sgp4) | A `cp311-abi3` wheel also matches standard CPython 3.14. |

These are examples from public metadata, with no implied affiliation. A match checks wheel tags, `Requires-Python`, upload times and snapshot yank flags. It cannot verify installation, dependencies or native libraries, or reconstruct deleted files and earlier yank states.

[Read the method](docs/method.md) · [Reproduce the 40-project study](study/README.md)

<details>
<summary><strong>Policies, exit codes and exact environments</strong></summary>

- Explicit targets default to `require`. Every listed target must match. A minor version means patch zero. Use `3.12.8@win_amd64` for an exact patch or `3.14t` for free-threaded Python.
- With just a baseline, `preserve` requires a nonempty baseline and zero lost matches. With neither, `any` accepts one match on a modeled target. Add `--require-sdist` if you ship a source archive.
- `check` returns **0** on success, **1** on a policy failure and **2** on an input or operational error. `history` is informational. `demo` returns 0 when it reproduces a saved result, including an expected failure.
- Run `wheelwindow host -o host.json` on the affected system, review the file, then use `wheelwindow check pypi:pandas==2.2.3 --host host.json`. For the current machine use `--target local`.

</details>

[Replay notes](docs/cases.md) · [Contributing](CONTRIBUTING.md) · [Privacy](SECURITY.md) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)
