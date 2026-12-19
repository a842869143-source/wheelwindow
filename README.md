# WheelWindow

**Find out who lost a Python wheel, when it arrived, and whether it left your build directory.**

[Check a public release](https://a842869143-source.github.io/wheelwindow/?lang=en) · [中文文档](README.zh-CN.md) · [Offline replays](https://github.com/a842869143-source/wheelwindow/releases/download/v0.1.0/WheelWindow-offline.html) · [GitHub Action](#github-action) · [Method](docs/method.md)

Five minutes after the first recorded pandas 2.2.3 upload, Linux x86-64 already had a CPython 3.12 wheel. The corresponding ARM64 wheel is timestamped **5 h 53 min 21 s** after that first file. A maintainer looking at the finished release could easily miss that gap. [Replay the eight selected targets](https://a842869143-source.github.io/wheelwindow/?lang=en#delay) or [inspect the PyPI file records](https://pypi.org/pypi/pandas/2.2.3/json).

[![Replay of pandas 2.2.3 showing four Linux targets ready and four waiting for ARM64 uploads](docs/images/replay-en.png)](https://a842869143-source.github.io/wheelwindow/?lang=en#delay)

WheelWindow compares three inventories. Start with whichever ones you have.

| Evidence | Question it answers |
| --- | --- |
| Previous release | Which Python and platform combinations had a compatible wheel? |
| Assembled `dist/` | Did we build and collect those wheels before publishing? |
| Published release | Did the expected files arrive with the same hashes? Was a matching wheel uploaded later? |

If a target disappears from the build, check the build matrix and collection step. If the build contains a wheel that PyPI lacks, check the upload. With no build receipt, the cause stays open. The tool never uploads packages.

## Try a known failure

Use Python 3.10+ in a virtual environment. The CLI has one runtime dependency, [packaging](https://packaging.pypa.io/en/stable/).

```sh
python -m pip install https://github.com/a842869143-source/wheelwindow/releases/download/v0.1.0/wheelwindow-0.1.0-py3-none-any.whl
wheelwindow demo delay --html delay.html
```

Open `delay.html` and move from **At check** to **Last file**. Select a row to copy an issue note with its filename, upload time and target. There is no server to run. The standalone report works offline.

| Frozen replay | What to inspect |
| --- | --- |
| [`delay`](https://a842869143-source.github.io/wheelwindow/?lang=en#delay) | Four of eight Linux targets at five minutes, all eight by the last upload. |
| [`partial`](https://a842869143-source.github.io/wheelwindow/?lang=en#partial) | RapidFuzz 3.14.4 has three of eight selected matches, counting currently yanked files for inspection. The source archive is absent. |
| [`recovery`](https://a842869143-source.github.io/wheelwindow/?lang=en#recovery) | 3.14.5 restores those eight matches relative to 3.14.3. |
| [`arm`](https://a842869143-source.github.io/wheelwindow/?lang=en#arm) | The selected Autobahn release adds a free-threaded 3.14 ARM64 wheel. Standard 3.14 still lacks a match. |
| [`floor`](https://a842869143-source.github.io/wheelwindow/?lang=en#floor) | PyArrow 18 has more files than 17. The minimum macOS tags still move up. |

These replays use [frozen public metadata and linked maintenance discussions](docs/cases.md). They exercise the checker without installing those packages. The projects have no implied affiliation with WheelWindow.

## Check a real release

```sh
wheelwindow check pypi:rapidfuzz==3.14.5 --base pypi:rapidfuzz==3.14.3 --require-sdist
wheelwindow check pypi:pandas==2.2.3 --target 3.12@manylinux_2_28_aarch64 --after 300 --html arm.html
```

The second command should exit **1** against the recorded file set. Use `--at 2024-09-20T13:13:42Z` for a specific incident time. A later matching file is labeled `later`. The timeline uses upload order and shows actual elapsed time separately.

### Before and after your own upload

Replace `widget` and the versions below. Put a single release in a flat `dist/` directory. Gather all platform jobs before taking the snapshot.

```sh
wheelwindow snapshot dist/ --offline -o built.json
wheelwindow check built.json --base pypi:widget==1.3.0 --require-sdist --html before.html
```

Publish with your existing workflow. Keep `built.json` outside `dist/` and pass the exact receipt to the next check.

```sh
wheelwindow check pypi:widget==1.4.0 --base pypi:widget==1.3.0 --built built.json --json after.json --markdown summary.md --html after.html
```

`--built` compares the file set, SHA-256 digests, wheel `Requires-Python` and current yank flags even when target coverage is unchanged. `--base` can point to a directory or a saved snapshot. Use `--offline` to reject all `pypi:` inputs.

### Reproduce an environment

```sh
wheelwindow host -o target.json
wheelwindow check pypi:pandas==2.2.3 --host target.json
```

The host file contains the Python version and ordered installer tags. Review it before sharing. For a one-off local check, use `--target local`. For a support contract, repeat `--target` or use `--targets targets.txt`. [Example targets](examples/targets.txt) include free-threaded Python, Windows ARM, macOS, glibc and musl. A minor version means patch zero. Use `3.12.8@win_amd64` to specify a patch.

## GitHub Action

Run after gathering your files. Python 3.10+ with pip and Bash must be on the runner. For reproducible use, pin the action to a reviewed commit from the [release](https://github.com/a842869143-source/wheelwindow/releases/tag/v0.1.0).

```yaml
- name: Check the assembled release
  id: wheels
  uses: a842869143-source/wheelwindow@v0.1.0
  with:
    source: dist/
    targets: |
      3.12@manylinux_2_28_aarch64
      3.13@win_amd64
    require-sdist: 'true'
```

The action writes a job summary and exposes `receipt`, `report`, `html`, `passed` and `lost`. Files live on the current runner. To compare across jobs, carry the receipt as a private build artifact when appropriate. [Complete two-stage example and offline mode](docs/action.md).

## Read the result

| Default when running `check` | Policy | Passing condition |
| --- | --- | --- |
| Explicit targets or host file | `require` | Every selected target has a wheel. |
| `--base`, no explicit targets | `preserve` | At least one baseline match and none lost. Adds platform floors from reference wheels to the grid. |
| Neither | `any` | At least one modeled target has a wheel. This is a quick inventory check. |

Override with `--policy`. Receipt and sdist requirements are additional conditions. **0** means the chosen policy passed, **1** means a check failed, **2** means input or operation error. `demo` returns 0 when it reproduces the saved outcome, including expected failures.

A wheel match only checks tags and the file's Python requirement. It cannot prove that native libraries load, dependencies resolve or an sdist builds. Snapshot yank flags apply throughout the replay. Deleted files, previous yank states and mirror delays are unknown. Read the [scope and failure codes](docs/method.md) before making a check mandatory.

## Contribute

Found a discrepancy? Share a public version and a target, ideally with the smallest pair of filenames that exposes it. [Contribution guide](CONTRIBUTING.md) · [Security and privacy](SECURITY.md) · [Release history](CHANGELOG.md) · [MIT license](LICENSE)
