# Release evidence

These examples use 14 [normalized PyPI snapshots](../src/wheelwindow/samples), captured on 2026-12-19 UTC. They contain 385 file records, including 378 wheels and seven source archives. No project source, binaries, private logs or issue text are bundled. Live records can change.

The examples exercise specific compatibility questions. They are neither an estimate of how often releases fail nor evidence that the named projects use this tool. No third-party package was installed to produce these findings.

## A missing target can survive the next release

[Compare six versions](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#cargo-xwin) · [Earlier report about 0.23.0](https://github.com/rust-cross/cargo-xwin/issues/222) · [0.24.2 file list](https://pypi.org/project/cargo-xwin/0.24.2/#files)

<p align="center">
  <a href="https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#cargo-xwin">
    <picture>
      <source media="(max-width: 680px) and (prefers-color-scheme: dark), (min-width: 768px) and (max-width: 940px) and (prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/matrix-en-dark-small.webp">
      <source media="(max-width: 680px), (min-width: 768px) and (max-width: 940px)" srcset="https://a842869143-source.github.io/wheelwindow/images/matrix-en-light-small.webp">
      <source media="(prefers-color-scheme: dark)" srcset="https://a842869143-source.github.io/wheelwindow/images/matrix-en-dark.webp">
      <img src="https://a842869143-source.github.io/wheelwindow/images/matrix-en-light.webp" width="100%" alt="Five minutes after the first upload, six cargo-xwin releases cover 3, 3, 8, 5, 5 and 8 of the same eight CPython 3.12 targets. Five more targets match in 0.22.0 after about 45 minutes.">
    </picture>
  </a>
</p>

[中文对照图](images/matrix-zh-light.webp) · [中文交互回放](https://a842869143-source.github.io/wheelwindow/trials.html?lang=zh#cargo-xwin)

Starting from 0.23.1, the 3.12 plan covers eight targets with seven wheels. The macOS universal2 file covers two architectures. Both 0.24.1 and 0.24.2 list four files and cover the same five of eight targets. A comparison against the immediate predecessor therefore passes. The fixed reference catches the three repeated gaps. 0.25.0 covers all eight. The earlier issue concerns 0.23.0 and establishes no cause for these later observations.

```sh
wheelwindow demo repeat --html repeat.html
wheelwindow history src/wheelwindow/samples/cargo-xwin-0.24.1.json src/wheelwindow/samples/cargo-xwin-0.24.2.json src/wheelwindow/samples/cargo-xwin-0.25.0.json --offline --targets examples/targets/cargo-xwin.txt --html history.html
```

## A late upload can look like a missing build

[Replay pandas 2.2.3](https://a842869143-source.github.io/wheelwindow/?lang=en#delay) · [PyPI metadata](https://pypi.org/pypi/pandas/2.2.3/json) · [Frozen values](../src/wheelwindow/samples/pandas-2.2.3.json)

[![pandas upload timeline](https://a842869143-source.github.io/wheelwindow/images/replay-en.png)](https://a842869143-source.github.io/wheelwindow/?lang=en#delay)

[中文回放截图](images/replay-zh.png)

The first retained file has timestamp `2024-09-20T13:08:42.347501Z`. Five minutes later there are 30 files, including an sdist. CPython 3.10 through 3.13 on glibc 2.28 x86-64 have matches. The four corresponding ARM64 uploads come later. The 3.12 ARM64 timestamp is `2024-09-20T19:02:03.880702Z`, an offset of 21,201.533201 seconds. These timestamps cannot show whether anyone tried to install during the interval.

```sh
wheelwindow demo delay --html delay.html
wheelwindow check src/wheelwindow/samples/pandas-2.2.3.json --offline --target 3.12@manylinux_2_28_aarch64 --after 300
```

## Partial release and a follow-up

[Partial upload](https://a842869143-source.github.io/wheelwindow/?lang=en#partial) · [Follow-up](https://a842869143-source.github.io/wheelwindow/?lang=en#recovery) · [Maintainer's account](https://github.com/rapidfuzz/RapidFuzz/issues/478#issuecomment-4197434290)

The [3.14.3](https://pypi.org/pypi/rapidfuzz/3.14.3/json), [3.14.4](https://pypi.org/pypi/rapidfuzz/3.14.4/json) and [3.14.5](https://pypi.org/pypi/rapidfuzz/3.14.5/json) snapshots have 83, 30 and 83 files respectively. All 30 retained files of 3.14.4 carry a yank flag. The partial example explicitly includes those files to compare the upload structure and requires a source archive.

Among CPython 3.11–3.14 on glibc 2.28 x86-64 and Windows x64, the middle version covers three targets when including yanked files. Five previously covered targets and the source archive are absent. The follow-up matches all eight. A [broader comparison](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#rapidfuzz) of the two 83-file releases shows 14 fewer ARMv7 wheels and 14 more RISC-V wheels in 3.14.5. A default comparison with 3.14.3 now reports 14 lost targets. The maintainer describes a failed upload. File metadata alone cannot establish the failure's cause.

## The free-threaded ABI matters

[Replay Autobahn](https://a842869143-source.github.io/wheelwindow/?lang=en#arm) · [Issue and maintainer response](https://github.com/crossbario/autobahn-python/issues/1848#issuecomment-4014124330)

The [25.12.2](https://pypi.org/pypi/autobahn/25.12.2/json) snapshot has matching Linux ARM64 wheels for 3.11 and 3.13 at glibc 2.28. [26.6.1](https://pypi.org/pypi/autobahn/26.6.1/json) adds matches for 3.12 and 3.14t. A `cp314-cp314t` wheel does not cover ordinary `cp314-cp314`. Four of the five selected targets now match. This says nothing about newer releases.

## More files, fewer older macOS targets

[Replay PyArrow](https://a842869143-source.github.io/wheelwindow/?lang=en#floor) · [Deployment target discussion](https://github.com/apache/arrow/issues/44314)

[17.0.0](https://pypi.org/pypi/pyarrow/17.0.0/json) has 36 files and [18.0.0](https://pypi.org/pypi/pyarrow/18.0.0/json) has 42. The focused replay checks CPython 3.11 and 3.12 on macOS 10.15 and 12 x64, and 11 and 12 ARM64. Four of these eight combinations lose a match. A support change may be intentional.

The test `test_a_modern_grid_alone_misses_the_mac_change` compares the same releases under two target selections. The fixed 81-target grid reports zero losses. Adding targets from the baseline produces 97 probes. The 0.2 CLI considers both releases, evaluates 101 targets and identifies eight losses, including 3.9 and 3.10. Seven reference wheels still have no probe. These are different samples, so the focused count of four and the expanded count of eight answer different questions.

```sh
wheelwindow check src/wheelwindow/samples/pyarrow-18.0.0.json --base src/wheelwindow/samples/pyarrow-17.0.0.json --offline --html floor.html
```

This command returns 1 under the default preservation policy. Open the report and filter to **Lost coverage**.

## Recheck the evidence

From a checkout with WheelWindow installed, run `python scripts/refresh_examples.py` to query those 14 release endpoints and compare normalized metadata. It exits 1 on changes and preserves all checked-in files. Review the live records, the examples and test expectations before an intentional refresh with `--write`. The default tests stay offline.
