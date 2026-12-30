<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/files.html?lang=en#spacy-3.8.14">
    <picture>
      <source media="(max-width: 680px) and (prefers-color-scheme: dark), (min-width: 768px) and (max-width: 940px) and (prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-en-dark-small.webp?v=5">
      <source media="(max-width: 680px), (min-width: 768px) and (max-width: 940px)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-en-light-small.webp?v=5">
      <source media="(prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/cover-en-dark.webp?v=5">
      <img src="https://a842869143-source.github.io/wheelwindow/images/cover-en-light.webp?v=5" width="100%" alt="WheelWindow compares spaCy 3.8.14 release files. GitHub lists 40, PyPI lists 30. Inspect the differences.">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/files.html?lang=en&amp;check=1">Check your files</a> &ensp; <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&amp;compare=1">Release history</a> &ensp; <a href="https://a842869143-source.github.io/wheelwindow/?lang=en&amp;check=1">Upload replay</a> &ensp; <a href="#quickstart">Install</a> &ensp; <a href="docs/action.md">Actions</a> &ensp; <a href="README.zh-CN.md">中文</a>
</p>

WheelWindow checks Python releases before and after upload. Find a missing wheel in `dist/`, trace when it reached PyPI and compare its SHA-256 with the file on GitHub.

### Three releases you can inspect

| Saved check | GitHub | PyPI | What to look for |
| --- | ---: | ---: | --- |
| [spaCy 3.8.14](https://a842869143-source.github.io/wheelwindow/files.html?lang=en#spacy-3.8.14) | 40 | 30 | Nine wheels and the source archive appeared only on GitHub. |
| [lxml 6.2.1](https://a842869143-source.github.io/wheelwindow/files.html?lang=en#lxml-6.2.1) | 164 | 164 | The CPython 3.10 Linux i686 wheel had the same name and a different SHA-256. |
| [spaCy 3.8.16](https://a842869143-source.github.io/wheelwindow/files.html?lang=en#spacy-3.8.16) | 40 | 40 | All filenames and SHA-256 values matched. |

Select any version to see the [public metadata](docs/channels.md) saved on 30 December 2026. Choose **Recheck** and submit to fetch the current listings. Choose **Export → Offline HTML** to keep a searchable report without installing anything. The browser never downloads or runs a package.

## Quickstart

[Paste a GitHub Release URL and a PyPI version](https://a842869143-source.github.io/wheelwindow/files.html?lang=en&check=1) to compare a public release in your browser. For the CLI, use a Python 3.10+ virtual environment. The only runtime dependency is [packaging](https://packaging.pypa.io/en/stable/).

```sh
python -m pip install https://github.com/a842869143-source/wheelwindow/releases/download/v0.5.0/wheelwindow-0.5.0-py3-none-any.whl
wheelwindow demo files --html files.html
```

Open `files.html` offline. Search for `cp314`, select a wheel and copy a note with the evidence. Try `wheelwindow demo digest` for lxml or `wheelwindow demo synced` for a complete match.

[Release files and checksums](https://github.com/a842869143-source/wheelwindow/releases/tag/v0.5.0) · [Six offline upload replays](https://github.com/a842869143-source/wheelwindow/releases/download/v0.5.0/WheelWindow-offline.html)

### Compare a live release

```sh
wheelwindow reconcile pypi:spacy==3.8.14 --github explosion/spaCy --tag release-v3.8.14 --html files.html
```

This check returned **1** for the saved example. A difference, a missing hash on a shared file or a PyPI yank needs review. The report lists the affected files. [Save both inventories](docs/channels.md#save-the-evidence-once) to rerun the check offline or [allow an intentional GitHub-only file](docs/channels.md#allow-an-intentional-difference) by exact name.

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
  uses: a842869143-source/wheelwindow@v0.5.0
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
- uses: a842869143-source/wheelwindow@v0.5.0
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
