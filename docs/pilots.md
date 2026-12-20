# Trying WheelWindow on an existing release process

Start with a question the team can answer in one release. Keep the current builder and uploader. Compare a public version that had a reported problem with a known-good version. Use only the subset of targets the team still intends to support.

These are suggested experiments based on [public file records](../study/README.md) and the linked workflow revisions. They do not imply the maintainers tried the tool. The selected environments are ours. A link to an issue gives context, and timestamps alone cannot establish causation.

## Three small trials

### [Grimp](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#grimp) · Keep Python 3.15 and 3.15t separate

[The original discussion](https://github.com/python-grimp/grimp/issues/327#issuecomment-6414370046) records a backfill deadline. [The fix](https://github.com/python-grimp/grimp/pull/329) addressed a real packaging problem. In the full 3.17 record, the selected free-threaded macOS wheels match but ordinary 3.15 on Intel and Apple silicon does not. The selected Linux ARM64 3.15 and 3.15t targets also lack matches. The full result improves from 4/8 in 3.17 to 8/8 in 3.18.

Run after gathering `wheels-*` into `dist/` in a separate read-only job. Start with the two ordinary macOS targets and their two free-threaded controls. Keep the project's publishing job separate.

```sh
wheelwindow history pypi:grimp --versions 3.16 3.17 3.18 3.19 --targets examples/targets/grimp.txt --html grimp.html
wheelwindow check pypi:grimp==3.18 --targets examples/targets/grimp.txt --json tags.json
```

One additional finding in [3.18](https://pypi.org/project/grimp/3.18/#files) is worth a look. Out of 148 listed files, 84 wheels form 42 pairs with reversed platform tag order, the same build number and Python requirement, and different SHA-256 digests. For example, compare these two archives.

```text
grimp-3.18-cp310-cp310-manylinux2014_aarch64.manylinux_2_17_aarch64.whl
grimp-3.18-cp310-cp310-manylinux_2_17_aarch64.manylinux2014_aarch64.whl
```

The order of those two platform tags makes no difference to the modeled set of compatible environments. A different archive digest need not mean a different compiled library. The observation is advisory. The 3.17 and 3.19 records contain zero such groups.

[Discussion](https://github.com/python-grimp/grimp/issues/327) · [Workflow](https://github.com/python-grimp/grimp/blob/058037822cd84a2a2ea0cd1fe611348263c30121/.github/workflows/release.yml#L231-L249) · [Targets](../examples/targets/grimp.txt)

### [cargo-xwin](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#cargo-xwin) · Avoid inheriting a previous omission

The issue discusses 0.23.0. In a separate comparison, 0.24.1 and 0.24.2 each have four wheels. A previous-version check on 0.24.2 passes. The [eight-target plan](../examples/targets/cargo-xwin.txt) from 0.23.1 catches both Windows targets and Linux ARMv7 in both versions. Seven files cover all eight targets in 0.25.0 because a macOS universal2 file covers two architectures.

An optional job can download the same `wheels-*` artifacts to an empty directory and pass that path to the action. The reviewed publish step uploads a wildcard from its working directory. Keep extra files and any source checkout out of that directory.

```sh
wheelwindow plan pypi:cargo-xwin==0.23.1 --python 3.12 -o cargo.txt
wheelwindow history pypi:cargo-xwin --versions 0.23.1 0.24.1 0.24.2 0.25.0 --targets cargo.txt --html cargo.html
```

[Discussion](https://github.com/rust-cross/cargo-xwin/issues/222) · [Workflow](https://github.com/rust-cross/cargo-xwin/blob/586b4489fc2c5f0d1b9779301ff094a31b547b8e/.github/workflows/Release.yml#L233-L249) · [Targets](../examples/targets/cargo-xwin.txt)

### [NumKong](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#numkong) · Add two interpreter checks to an existing platform test

The [maintainer's update](https://github.com/ashvardanian/NumKong/issues/394#issuecomment-6880361614) describes a new guard on core platforms. We applied its four filename patterns to the older 7.8.5 public listing. There are 3 glibc x64 matches, 6 glibc ARM64, 8 macOS and 4 Windows x64. Each pattern succeeds. The two CPython 3.13 Linux x64 targets below still have no match. Both match in 7.8.4 and 7.8.6.

```sh
wheelwindow history pypi:numkong --versions 7.8.4 7.8.5 7.8.6 --target 3.13@manylinux_2_28_x86_64 --target 3.13@musllinux_1_2_x86_64
```

This is a retrospective pattern comparison. We did not run the upstream workflow or assume that its current guard existed at release time. Keep the platform patterns. Review whether these two interpreter and platform pairs should always ship.

[Discussion](https://github.com/ashvardanian/NumKong/issues/394) · [Workflow](https://github.com/ashvardanian/NumKong/blob/de20ea8b63476a5e701fd4f266bcf6405bd7edb1/.github/workflows/release-python.yml#L40-L56) · [Targets](../examples/targets/numkong.txt)

## Other release questions

The middle column counts selected requirements that match at five minutes and at the end of the retained record. A source archive counts once when the example asks for it. Each project name opens the matching data and a ready-to-copy command.

| Project and focus version | +5 min → full | Smallest useful check |
| --- | --- | --- |
| [GSEApy](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#gseapy) 1.2.1 | 1/7 → 7/7 | Keep upload errors visible. Compare the published inventory to a receipt of dist/ in a separate job. [Targets](../examples/targets/gseapy.txt) · [Issue](https://github.com/zqfang/GSEApy/issues/355) · [Workflow](https://github.com/zqfang/GSEApy/blob/b24c6a5df9a362b14b3697e28a9444af851577a0/.github/workflows/wheels.yml#L84-L102) |
| [Apache SedonaDB](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#sedonadb) 0.5.0 | 1/10 → 2/10 | [Compare 45 build entries with 35 PyPI files](../study/sedonadb.md). Try four checks on a stable release after the ABI change. [Historical targets](../examples/targets/sedonadb.txt) · [Issue](https://github.com/apache/sedona-db/issues/1497) · [Nightly workflow](https://github.com/apache/sedona-db/blob/3d1995c3a83d8075fa99a9a93836f0274e60c0cb/.github/workflows/python-wheels.yml#L351-L367) |
| [Tombi](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#tombi) 1.8.2 | 8/15 → 15/15 | Check project storage before starting the upload. Verify the exact build receipt after a retry. [Targets](../examples/targets/tombi.txt) · [Issue](https://github.com/tombi-toml/tombi/issues/2300) · [Workflow](https://github.com/tombi-toml/tombi/blob/2bf509698a02d193abcc312d699c7dd5080dc88f/.github/workflows/release_pypi.yml#L280-L309) |
| [LanceDB](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#lancedb) 0.39.0 | 3/4 → 4/4 | For stable tags, compare the gathered target/wheels directory to the published files. Confirm the current file limit before setting a budget. [Targets](../examples/targets/lancedb.txt) · [Issue](https://github.com/lancedb/lancedb/issues/4239) · [Workflow](https://github.com/lancedb/lancedb/blob/fb5f4a0f70353626b584fc7a764374c7b7cc1dc4/.github/workflows/pypi-publish.yml#L344-L411) |
| [Grafana MCP](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#mcp-grafana) 1.6.1 | 5/8 → 8/8 | A post-release check can run independently of the Go build and PyPI publishing credentials. [Targets](../examples/targets/mcp-grafana.txt) · [Issue](https://github.com/grafana/mcp-grafana/issues/1256) · [Workflow](https://github.com/grafana/mcp-grafana/blob/bcf087c4fed4e91889d76d81a54f5e70d4884b42/.github/workflows/release.yml#L84-L120) |
| [DracoPy](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#dracopy) 2.1.0 | 4/7 → 7/7 | Use the CLI on the assembled local folder. The reviewed GitHub workflow builds only x86-64 on macOS. [Targets](../examples/targets/dracopy.txt) · [Issue](https://github.com/seung-lab/DracoPy/issues/68) · [Workflow](https://github.com/seung-lab/DracoPy/blob/e1fbba6fcf78029b327b1fc3d0c00f611ddeb7d3/.github/workflows/build_wheel.yml#L9-L37) |
| [Headroom](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#headroom-ai) 0.32.0 | 4/6 → 4/6 | Verify the public version after publishing, including the sdist. Keep the dependency smoke test. [Targets](../examples/targets/headroom-ai.txt) · [Issue](https://github.com/headroomlabs-ai/headroom/issues/2361) · [Workflow](https://github.com/headroomlabs-ai/headroom/blob/af6d75592d3ebf090f50c09d621efabb9b0f5ff0/.github/workflows/release.yml#L763-L787) |
| [Doppler DSP](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#doppler-dsp) 0.79.0 | 2/6 → 6/6 | Estimate the project budget before publishing. Use the existing post-release smoke tests for runtime coverage. [Targets](../examples/targets/doppler-dsp.txt) · [Issue](https://github.com/doppler-dsp/doppler/issues/2767) · [Workflow](https://github.com/doppler-dsp/doppler/blob/b7f5d1f81363438e2dce7da8964ed7ec10d00006/.github/workflows/release.yml#L1146-L1168) |
| [ArcticDB](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#arcticdb) 6.20.0 | 0/7 → 7/7 | Compare the assembled production wheels with the final version after Twine finishes. [Targets](../examples/targets/arcticdb.txt) · [Issue](https://github.com/man-group/ArcticDB/issues/3262) · [Workflow](https://github.com/man-group/ArcticDB/blob/71cd8c8523dce375739b90974fd73e8a5546bd5c/.github/workflows/publish.yml#L73-L91) |
| [RapidFuzz](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#rapidfuzz) 3.14.5 | 5/7 → 5/7 | The [build matrix changed](https://github.com/rapidfuzz/RapidFuzz/compare/v3.14.3...v3.14.5). Confirm which architectures are required before enforcing. [Targets](../examples/targets/rapidfuzz.txt) · [Issue](https://github.com/rapidfuzz/RapidFuzz/issues/478) · [Workflow](https://github.com/rapidfuzz/RapidFuzz/blob/3dc7f25a085e8230c88d65e80139a2c83494d6a5/.github/workflows/releasebuild.yml#L187-L204) |
| [sgp4](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#sgp4) 2.26 | 5/5 → 5/5 | Use this as a compatibility control when consolidating several wheels into a stable ABI build. [Targets](../examples/targets/sgp4.txt) · [Issue](https://github.com/brandon-rhodes/python-sgp4/issues/167) |

## Decide whether to keep it

1. Agree on a small set of supported targets. Document any deliberate retirements. Include a known-good control.
2. Try [a public release](../examples/trial.yml) without changing the publish job. If the report explains an actionable difference, run the [advisory check](action.md) alongside one real release.
3. Record the missing targets, warnings dismissed as intentional, extra runtime and what a maintainer would do differently. A warning alone is not adoption.
4. Enforce only agreed targets. Keep wider discovery and equivalent tags advisory. If the check duplicates an existing decision, remove the step and use the one-off HTML report for investigations.

Please [report a discrepancy](https://github.com/a842869143-source/wheelwindow/issues/new?template=compatibility.yml) with a public package, exact version and target. For feedback about workflow fit, use the [short feedback form](https://github.com/a842869143-source/wheelwindow/issues/new?template=maintenance.yml).
