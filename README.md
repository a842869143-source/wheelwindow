<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/stack.html?lang=en">
    <picture>
      <source media="(max-width: 680px) and (prefers-color-scheme: dark), (min-width: 768px) and (max-width: 940px) and (prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-en-dark-small.webp?v=6">
      <source media="(max-width: 680px), (min-width: 768px) and (max-width: 940px)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-en-light-small.webp?v=6">
      <source media="(prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-en-dark.webp?v=6">
      <img src="https://a842869143-source.github.io/wheelwindow/images/cover-en-light.webp?v=6" width="100%" alt="WheelWindow checks six pinned Python packages across four platforms. Five have wheels on Linux ARM64.">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/stack.html?lang=en">Try&nbsp;the&nbsp;matrix</a>&ensp;·&ensp;<a href="https://a842869143-source.github.io/wheelwindow/footprint.html?lang=en&amp;check=1">Open&nbsp;a&nbsp;wheel</a>&ensp;·&ensp;<a href="#quickstart">Install</a>&ensp;·&ensp;<a href="docs/action.md">Actions</a>&ensp;·&ensp;<a href="README.zh-CN.md">中文</a>
</p>

**WheelWindow checks whether your Python packages have wheels for the environments you ship to.** Select a gap to see the file that failed to match. Trace the last working version, compare two archives or check what reached PyPI.

### One missing wheel out of 24

[Six pinned packages](examples/stack/requirements.txt) cover three of four platforms on Python 3.12. Linux ARM64 is missing `hdbscan==0.8.42`. That release has a source archive, so a successful version resolution can still leave a build to do. [See the original report in uv](https://github.com/astral-sh/uv/issues/19372).

[Open the matrix](https://a842869143-source.github.io/wheelwindow/stack.html?lang=en) and try [free-threaded 3.13](https://a842869143-source.github.io/wheelwindow/stack.html?lang=en&python=3.13t) or [Python 3.14](https://a842869143-source.github.io/wheelwindow/stack.html?lang=en&python=3.14). The saved pins now have **5** or **16** gaps. Switching versions uses the same snapshots.

| What are you checking? | Open a tool | Evidence |
| --- | --- | --- |
| Moving to a new platform | [Stack](https://a842869143-source.github.io/wheelwindow/stack.html?lang=en&check=1) | Missing pins and download estimates |
| A wheel got bigger | [Wheel size](https://a842869143-source.github.io/wheelwindow/footprint.html?lang=en) | File changes, duplicates and size limits |
| GitHub and PyPI disagree | [File check](https://a842869143-source.github.io/wheelwindow/files.html?lang=en&check=1) | Missing files, SHA-256 and yank flags |
| Choosing a release | [Release history](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&finder=1#cargo-xwin) | Latest matching version and recovery |
| A lockfile missed an upload | [Upload replay](https://a842869143-source.github.io/wheelwindow/?lang=en#delay) | First matching file on a timeline |

Press **Ctrl K** or **⌘ K** to switch tools. Public lookups send reviewed names and versions to PyPI. A file check also queries GitHub. Local wheels stay on your device.

## Quickstart

Install the [GitHub release](https://github.com/a842869143-source/wheelwindow/releases/tag/v0.6.0) in a Python 3.10+ virtual environment. The only runtime dependency is [packaging](https://packaging.pypa.io/en/stable/).

```sh
python -m pip install https://github.com/a842869143-source/wheelwindow/releases/download/v0.6.0/wheelwindow-0.6.0-py3-none-any.whl
wheelwindow demo stack --html stack.html
wheelwindow demo footprint --html size.html
```

Open either HTML file offline. For your own public pins, use one `name==version` per line. Start with a [reviewed list](examples/stack/requirements.txt) and adapt the target.

```sh
wheelwindow stack requirements.txt --pypi --target 3.12@manylinux_2_28_aarch64 --save-bundle bundle.json --html stack.html
wheelwindow stack bundle.json --offline --target 3.12@win_amd64
```

A gap returns **1** and still writes the report and bundle. Only listed pins are checked. Test dependency resolution, installation and imports separately. [Supported input](docs/stack.md) · [Six offline upload replays](https://github.com/a842869143-source/wheelwindow/releases/download/v0.6.0/WheelWindow-offline.html)

## What made the wheel bigger?

WheelWindow’s own wheel grew by **44,832 bytes** from 0.4.0 to 0.5.0. The largest new file was an lxml release snapshot. It took 76,669 bytes unpacked and 13,007 bytes in the archive.

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/footprint.html?lang=en">
    <picture>
      <source media="(max-width: 680px) and (prefers-color-scheme: dark), (min-width: 768px) and (max-width: 940px) and (prefers-color-scheme: dark)" srcset="docs/images/size-en-dark-small.webp">
      <source media="(max-width: 680px), (min-width: 768px) and (max-width: 940px)" srcset="docs/images/size-en-light-small.webp">
      <source media="(prefers-color-scheme: dark)" srcset="docs/images/size-en-dark.webp">
      <img src="docs/images/size-en-light.webp" width="100%" alt="The wheel grew by 36.1%. Open the treemap to inspect individual file sizes and changes.">
    </picture>
  </a>
</p>

[Select a file](https://a842869143-source.github.io/wheelwindow/footprint.html?lang=en&view=change) to see its previous size and SHA-256. To check your build, replace the example paths with two wheels for the same project and tags.

```sh
wheelwindow footprint dist/widget-2.0-py3-none-any.whl --base previous/widget-1.9-py3-none-any.whl --max-growth 100KiB --html size.html
```

[Size budgets](docs/footprint.md) apply to the full compressed archive. The map shows unpacked bytes. A repeated file may be a required license.

## Did the same files reach PyPI?

**[spaCy&nbsp;3.8.14](https://a842869143-source.github.io/wheelwindow/files.html?lang=en#spacy-3.8.14)** &ensp; GitHub listed 40 files and PyPI listed 30. Nine wheels and one source archive were unique to GitHub.

**[lxml&nbsp;6.2.1](https://a842869143-source.github.io/wheelwindow/files.html?lang=en#lxml-6.2.1)** &ensp; Both sites listed 164 files. The CPython 3.10 Linux i686 wheel had different SHA‑256 values.

**[spaCy&nbsp;3.8.16](https://a842869143-source.github.io/wheelwindow/files.html?lang=en#spacy-3.8.16)** &ensp; All 40 filenames and hashes matched.

These [public records](docs/channels.md) were saved on 30 December 2026. Choose **Recheck** to request fresh listings or **Export → Offline HTML** to save a searchable report. The browser only reads metadata.

<details>
<summary><strong>Compare a live GitHub release with PyPI</strong></summary>

```sh
wheelwindow reconcile pypi:spacy==3.8.14 --github explosion/spaCy --tag release-v3.8.14 --html files.html
```

This check returned **1** for the saved example. A difference, a missing hash on a shared file or a PyPI yank needs review. The report lists the affected files. [Save both inventories](docs/channels.md#save-the-evidence-once) to rerun the check offline or [allow an intentional GitHub-only file](docs/channels.md#allow-an-intentional-difference) by exact name.

</details>

## Late upload or missing build?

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

[Compare PyPI versions](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&compare=1) with your own list of Python and platform pairs. Focus on gaps and delays, then export the full matrix as CSV. In [upload replay](https://a842869143-source.github.io/wheelwindow/?lang=en&check=1), jump straight to the first wheel that matches an environment.

[Find the latest matching version](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&finder=1&target=3.12%40win_amd64#cargo-xwin) for a single platform or the entire target list. In this selection, Windows x64 lost two releases in a row and recovered in 0.25.0. [How versions are ranked](docs/history-choice.md)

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

Use the same action to [check pinned packages](docs/action.md#check-pinned-packages) or [limit wheel growth](docs/action.md#measure-wheel-size-and-growth). The example below checks a complete release directory.

Try a read-only job after collecting the release files. Replace the example targets with yours. `warn` writes policy failures to the job summary and sets `passed=false`. Invalid inputs and operational errors still fail the step.

```yaml
- name: Check assembled wheels
  id: wheels
  uses: a842869143-source/wheelwindow@v0.6.0
  with:
    mode: warn
    source: dist/
    targets: |
      3.12@manylinux_2_28_aarch64
      3.13@win_amd64
```

[Try a manual check](examples/trial.yml) · [Carry a receipt across jobs](docs/action.md) · [Check upload sizes](docs/method.md#upload-budgets) · [Review a proposed integration](docs/pilots.md)

<details>
<summary><strong>Check coverage and both public listings after publication</strong></summary>

In this example the requested environment matched, but the file's SHA-256 differed. Read `check-passed` and `reconciled` separately, or use `passed` for the combined result.

```yaml
- uses: a842869143-source/wheelwindow@v0.6.0
  with:
    source: 'pypi:lxml==6.2.1'
    targets: '3.10@manylinux_2_28_i686'
    github-repository: lxml/lxml
    github-tag: lxml-6.2.1
    mode: warn
```

Enable [`wait-seconds`](docs/action.md#wait-for-an-upload-or-inspect-a-past-cutoff) if PyPI uploads may still be arriving. Polling defaults to off. Run this step once after publication, outside the platform matrix.

</details>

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
