# What happened between the Windows build and PyPI?

[Open the ten-target replay](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en&after=all&v=0.5.0&target=3.12%40win_amd64#sedonadb) · [Inspect the file lists](sedonadb-0.5.0.json) · [Read the upstream discussion](https://github.com/apache/sedona-db/issues/1497)

**Ten wheel filenames in the SedonaDB 0.5.0 build archives were absent from PyPI.** Nine were Windows x64 wheels. The tenth was `sedonadb-0.5.0-cp39-cp39-macosx_12_0_arm64.whl`.

| Platform | Build archive | On PyPI | Missing |
| --- | ---: | ---: | ---: |
| Windows x64 | 9 | 0 | **9** |
| macOS ARM64 | 9 | 8 | **1** |
| macOS x64 | 9 | 9 | 0 |
| Linux ARM64 | 9 | 9 | 0 |
| Linux x64 | 9 | 9 | 0 |
| **Total** | **45** | **35** | **10** |

All 35 shared names had the same byte size. This comparison cannot establish byte-for-byte identity. The ten absent entries totalled 618,776,672 bytes.

## Where the evidence comes from

The [0.5.0 release tag](https://github.com/apache/sedona-db/releases/tag/apache-sedona-db-0.5.0) and the [release-branch run](https://github.com/apache/sedona-db/actions/runs/36963643983) point to [the same commit](https://github.com/apache/sedona-db/commit/751453f04cd6e09842adf3073b2b3dac7d1777bc). The run failed overall. Its [Windows job](https://github.com/apache/sedona-db/actions/runs/36963643983/job/110702560793) built, tested and [archived the core wheels](https://github.com/apache/sedona-db/blob/751453f04cd6e09842adf3073b2b3dac7d1777bc/.github/workflows/python-wheels.yml#L85-L116) successfully.

On 2026-12-20 UTC we read the ZIP directories of the five [`release-wheels-*` artifacts](https://api.github.com/repos/apache/sedona-db/actions/runs/36963643983/artifacts) and the [PyPI release listing](https://pypi.org/pypi/sedonadb/0.5.0/json). We compared wheel names and uncompressed entry sizes. We excluded companion packages. The archived observations contain only metadata. GitHub listed 2026-12-31 as the artifact expiry date.

A maintainer [reported a storage limit](https://github.com/apache/sedona-db/issues/1497#issuecomment-6406487724) and [explained why the release could no longer be amended](https://github.com/apache/sedona-db/issues/1497#issuecomment-6504236575). The directories alone cannot establish which files went to the uploader or why an individual upload was absent.

### Why does the replay show eight losses?

The replay asks which of ten selected environments had matching wheels in 0.4.1 and 0.5.0. Seven Windows environments and the macOS ARM64 environment on Python 3.9 lost matches. The build comparison includes **two more files**, the Windows wheels for Python 3.15 and 3.15t. Those interpreters were outside that ten-target comparison.

## Repeat the file comparison offline

Run this from the repository root with Python 3.10 or later. It uses the saved observations and works after the original artifacts expire.

```python
import json
from pathlib import Path

sample = json.loads(Path("study/sedonadb-0.5.0.json").read_text(encoding="utf-8"))
built = {}
for artifact in sample["artifacts"]:
    files = artifact["files"]
    assert not built.keys() & files.keys()
    built.update(files)

published = sample["pypi_files"]
missing = built.keys() - published.keys()
assert len(built) == 45 and len(published) == 35
assert all(built[name] == size for name, size in published.items())
print(*sorted(missing), sep="\n")
print(len(missing), "files,", sum(built[name] for name in missing), "bytes")
```

## A smaller check for the next release

The team later [adopted the stable ABI](https://github.com/apache/sedona-db/pull/1446) and [raised the Python minimum to 3.10](https://github.com/apache/sedona-db/pull/1539). Counting nine Windows files in the next release would be misleading. A single `cp310-abi3` Windows wheel can cover both regular interpreters below.

```sh
wheelwindow history pypi:sedonadb --versions 0.4.1 0.5.0 --target 3.12@win_amd64 --target 3.13@win_amd64 --target 3.12@manylinux_2_28_x86_64 --target 3.12@macosx_12_0_arm64 --after 300 --html sedonadb.html
```

At five minutes these checks yield **2/4** and **1/4**. Switch to **All uploads** for **4/4** and **2/4**. The Linux and macOS entries make useful controls when checking Windows.

For a trial, follow the [stable release guide](https://github.com/apache/sedona-db/blob/3d1995c3a83d8075fa99a9a93836f0274e60c0cb/dev/release/README.md#L233-L263). Gather just the intended core distributions for one version into a separate flat directory. Save a [build receipt](../docs/action.md) before Twine runs, then compare the exact public version against it. That comparison can also check SHA-256. Keep the [partial nightly builds](https://github.com/apache/sedona-db/blob/3d1995c3a83d8075fa99a9a93836f0274e60c0cb/.github/workflows/python-wheels.yml#L351-L367) separate.

The four checks are a proposed trial. The project has not confirmed this target list or an integration with WheelWindow.
