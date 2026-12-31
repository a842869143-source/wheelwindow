# What changed when we checked more platforms?

[Explore 14 examples](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en) · [Get the public metadata](https://github.com/a842869143-source/wheelwindow/releases/download/v0.2.0/WheelWindow-study.zip) · [0.1.0 results](results-0.1.0.csv) · [0.2.0 results](results-0.2.0.csv)

We ran WheelWindow twice on the same **520 releases from 40 projects**. The earlier version sampled a default grid and targets derived from a previous release. The new version models more Linux architectures and also examines the candidate's tags. A target is a combination of interpreter, ABI and platform. A loss means a target matched the earlier version but lacks an eligible match in the later one.

| Measurement on 477 distinct version pairs | 0.1.0 | 0.2.0 |
| --- | ---: | ---: |
| Target comparisons | 49,616 | 57,337 |
| Eligible baseline wheel occurrences with no selected target, out of 17,142 | 5,227 | 2,067 |
| Pairs losing at least one match | 95 | 101 |
| Pairs with no baseline match | 19 | 19 |
| Pairs passing the final comparison with a previous target still waiting at five minutes | 57 | 56 |
| Pairs with equal file counts, zero yanks and at least one lost target | 14 | 14 |

**The new model left 3,160 fewer baseline wheel occurrences unrepresented.** An occurrence is one non-yanked wheel in the baseline of a pair. A wheel can occur in multiple comparisons and can match several targets. These counts measure how much of this file set the model touches. They do not estimate the number of affected users, the accuracy of an installer or the frequency of release failures.

Six pairs gained a loss finding. No pair with a previous loss became clear. The additional pairs were NumKong 7.8.6 → 7.8.7, orjson 3.11.9 → 3.12.0, RapidFuzz 3.14.2 → 3.14.3, rustworkx 0.13.0 → 0.13.1 and 0.13.2 → 0.14.0, and sgp4 2.22 → 2.23. Check support policy before calling a change a bug. In particular, a maintainer can retire a Python minor or a platform on purpose.

## How we selected the files

- We picked projects with platform-specific distributions or relevant public release discussions. This deliberately favors complicated releases. The sample is neither random nor representative of PyPI.
- For each project we took up to 12 recent stable versions by PEP 440 order. Where an incident version was available, we also included up to three neighbors on each side. A prerelease example for scikit-image includes release candidates. The exact windows and Index API serials are in [selection.json](selection.json).
- We used consecutive versions **within** each window and counted overlapping pairs once. We never joined two windows across an unexamined interval. Two attempted versions, minijinja 3.0.2 and vllm-router 0.1.18, lacked recognized files in the listing and contributed no finding.
- We captured public [Index API](https://docs.pypi.org/api/index-api/) data on 2026-12-19 between 17:16 and 17:22 UTC. The archive holds normalized filenames, SHA-256, per-file Python requirements, UTC upload timestamps and yank flags for 19,234 wheels and 420 source archives. The 19,654 records include 364 currently yanked files across the sample, with 16 versions fully yanked. Unsupported filenames were omitted. No third-party distribution code or package binaries are in this archive.
- We compared [31 selected releases](crosscheck.json) against the release-specific [JSON API](https://docs.pypi.org/api/json/). All 1,328 normalized file records matched at capture. This tests agreement between two PyPI endpoints, both of which describe the same index. The two engines used packaging 26.4. We did not install these projects, run their builds, or inspect private logs.

## Reading a row

`probes` is the size of the generated target list. `required` counts matches in the baseline. `lost` and `gained` compare the full available inventories using the captured yank flags. `passes_preserve` requires at least one baseline match and zero losses. Empty baselines therefore fail for a separate reason. `unrepresented` counts eligible baseline wheels that match none of the selected targets. The remaining gaps include older interpreters and platforms outside the CPython model.

`lost_including_yanked` repeats the comparison with yanked files included on both sides. This can change the automatically selected targets. `sdist_disappeared` records loss of an eligible source archive separately from wheel coverage. `later_previous_matches` counts previously covered targets whose first eligible candidate upload came more than 300 seconds after the earliest retained file. In 0.2.0 there are 73 pairs with such a delay, including 56 that pass the final comparison.

The [interactive cases](projects.json) use smaller, fixed [target lists](../examples/targets) and 67 selected releases. Their 511 cells answer focused questions. This differs from automatic discovery, which can select different targets for each pair. For example, checking an unchanged but incomplete immediate predecessor can miss a repeated gap. [See the three pilot examples](../docs/pilots.md).

**From build to upload** · [How 45 SedonaDB wheel filenames in GitHub Actions compare with 35 on PyPI](sedonadb.md). This follow-up uses the release commit's build archives alongside the PyPI snapshot. Its file counts are separate from the target comparisons above.

## Reproduce offline

Check out the [v0.2.0 source](https://github.com/a842869143-source/wheelwindow/tree/v0.2.0). Place `WheelWindow-study.zip` at the repository root and check its digest against the published [SHA256SUMS.txt](https://github.com/a842869143-source/wheelwindow/releases/download/v0.2.0/SHA256SUMS.txt). Use separate clean environments with packaging 26.4 and either the [0.1.0 wheel](https://github.com/a842869143-source/wheelwindow/releases/tag/v0.1.0) or the [0.2.0 wheel](https://github.com/a842869143-source/wheelwindow/releases/tag/v0.2.0). Run the following from the source root in **each** environment.

```sh
python scripts/study.py WheelWindow-study.zip
```

The script reads the ZIP in memory, checks normalized fields and verifies the digest of the uncompressed records in selection order against [inventories.sha256](inventories.sha256). It reruns the installed engine and checks its CSV byte for byte after normalizing line endings. The inventory digest differs from the compressed file digest. Keep `PYTHONPATH` unset when comparing installed wheels.

Releases 0.3.0 through 0.6.0 use the same wheel matching engine. Check out the tag matching the installed wheel. The same offline command compares results directly with `results-0.2.0.csv`.

With 0.2.0 through 0.6.0, also verify the focused examples, the four NumKong globs and 42 Grimp pairs.

```sh
python scripts/build_trials.py --archive WheelWindow-study.zip --check
```

With 0.4.0 through 0.6.0 and Node.js 22 or 24, run `python scripts/check_history.py --archive WheelWindow-study.zip` to compare all 511 cells and 70 wait summaries in the browser engine with the CLI.

For optional **network** checks, run `python scripts/study.py WheelWindow-study.zip --crosscheck` for the 31 JSON endpoints or `python scripts/study.py new-study.zip --live` to fetch all 40 Index API listings into a new file. PyPI records can change. A changed inventory stops the comparison so that a data change cannot masquerade as an engine change.
