# What made this wheel bigger?

Use **footprint** to answer two questions before publishing. How much more will someone download? Which files account for the change once unpacked?

[Open the wheel inspector](https://a842869143-source.github.io/wheelwindow/footprint.html) · [View the recorded JSON](../src/wheelwindow/samples/tools/footprint.json)

## Try a recorded comparison

```sh
wheelwindow demo footprint --html size.html
```

The saved example compares WheelWindow 0.5.0 with a local build of 0.4.0.

| Measurement | 0.4.0 | 0.5.0 | Change |
| --- | ---: | ---: | ---: |
| Whole archive | 124,294 B | 169,126 B | **+44,832 B** |
| Unpacked contents | 392,689 B | 582,823 B | +190,134 B |
| Files | 46 | 54 | +8 |

The largest addition was the lxml comparison fixture. It contributed 76,669 bytes unpacked and 13,007 compressed. A growth budget of 50 KiB passes, while 40 KiB fails. The deciding number is the 44,832 bytes added to the download.

## In the browser

[Open a local wheel](https://a842869143-source.github.io/wheelwindow/footprint.html?lang=en&check=1) or [查看中文示例](https://a842869143-source.github.io/wheelwindow/footprint.html?lang=zh). Supply a second wheel to enable growth checks. The swap button reverses the comparison.

Select a rectangle to inspect a file, or a legend entry to filter the list by type. **Other files** collects small rectangles. **Change** sizes each area by the absolute difference in unpacked bytes. Equal-size files with different contents appear in the changes list even when they have zero area.

Use **Set budget** for the size and growth limits. **Run locally** provides CLI and GitHub Actions examples with your limits. **Export** includes every file in the report even if the list is filtered. Check internal paths before sharing.

## Check your own build

Pass the candidate first. Keep each wheel's original filename, even if you need separate directories for two builds of the same version.

```sh
wheelwindow footprint dist/widget-2.0-py3-none-any.whl --limit 10MiB

wheelwindow footprint dist/widget-2.0-py3-none-any.whl \
  --base previous/widget-1.9-py3-none-any.whl --max-growth 100KiB \
  --limit 10MiB --json footprint.json --markdown footprint.md --html footprint.html
```

The wheels must have the same normalized project name and identical sets of Python, ABI and platform tags. Tag order may differ. The baseline can be older, newer or another build of the same release. The command always subtracts the baseline from the candidate.

Both budgets use the entire archive size, including ZIP headers and metadata. Use whole numbers in bytes, B, KiB, MiB, GiB, KB, MB or GB. `--limit` must be positive. `--max-growth 0` allows the archive to shrink or stay the same size and requires `--base`. A value exactly on the limit passes.

| Exit | Meaning |
| --- | --- |
| `0` | All configured budgets passed, or the wheel was inspected without a budget. |
| `1` | One or both budgets were exceeded. Reports are still written for review. |
| `2` | Invalid input, incompatible wheels, unsupported archive, configuration or output error. |

For a GitHub Actions job with both wheels already on disk, write the Markdown report directly to the job summary. The command returns the budget result to the runner.

```sh
wheelwindow footprint dist/widget-2.0-py3-none-any.whl \
  --base previous/widget-1.9-py3-none-any.whl --max-growth 100KiB \
  --markdown - >> "$GITHUB_STEP_SUMMARY"
```

Use `-` for one output on stdout. Console and Markdown show up to six directories, ten files and five groups of repeated content, with up to three paths per group. Use `--all` to include unchanged files and remove these display limits. JSON and HTML include every row.

## Read the evidence

The `wheelwindow.footprint/v1` report uses integer bytes. With one wheel the rows show the largest files first. With a baseline the report prioritizes changes by absolute unpacked byte difference. A file whose contents changed without growing still appears as changed.

| Field | Interpretation |
| --- | --- |
| `candidate`, `base` | Filename, version, SHA-256 of the complete archive, archive size, unpacked bytes and regular file count. |
| `summary` | Archive `growth`, `unpacked_growth`, change counts, repeated bytes, configured budgets and failed checks. Missing comparisons and budgets are `null`. |
| `rows` | Each path, its SHA-256 over uncompressed bytes, unpacked `size`, compressed `packed` bytes and matching baseline fields. A missing side has `null` values. Its size counts as zero in `delta`. |
| `groups` | Totals per top-level directory. `/` groups files at the archive root. `.dist-info` and `.data` keep their identity across version changes. |
| `duplicates` | Nonempty candidate files with identical contents. `duplicate_bytes` counts unpacked bytes beyond one copy per group. |

File paths are case-sensitive. The matching step removes the project and version prefix only from the wheel's own metadata and data directories. Other moves appear as a removal and an addition. Recompression alone leaves a file unchanged, even if its packed size differs. Member compression sizes exclude ZIP directory and header overhead.

The file kinds are hints from paths and extensions. For example, `.pyd` and versioned `.so` files are native, and `.py` and `.pyi` files are Python. The analysis never loads them.

**Check the purpose of a repeated file.** In a local comparison of [pip 25.0.1](https://pypi.org/project/pip/25.0.1/#files) and [pip 25.3](https://pypi.org/project/pip/25.3/#files), the newer archive was 62,904 bytes smaller. It also had 64,288 extra unpacked bytes in repeated files, including license texts under both the vendored package and `.dist-info/licenses/`. These signals can coexist. Repeated contents alone never fail a budget.

## Privacy and limits

The CLI reads local files in chunks. The browser reads the chosen files using built-in browser APIs. Neither reader uploads a wheel, unpacks files to disk, runs package code or includes local parent directories in reports. Check the internal member names and hashes before sharing a report. They can reveal private package structure.

| Per wheel | CLI | Browser |
| --- | ---: | ---: |
| Archive | 1 GiB | 128 MiB |
| Total unpacked | 2 GiB | 512 MiB |
| One unpacked member | Subject to the total | 128 MiB |
| Entries including directories | 16,384 | 16,384 |
| ZIP directory | 8 MiB | 8 MiB |
| METADATA or WHEEL | 4 MiB each | 4 MiB each |
| UTF-8 path | 512 bytes | 512 bytes |

Use a recent browser with Web Crypto and raw DEFLATE support. Both readers accept regular files and directories in single-volume ZIP32 archives with stored or DEFLATE compression, including ordinary streaming writers. They reject encrypted members, symlinks, duplicate paths and unsafe paths.

**ZIP64 is unsupported in both readers.** Even a small archive may use ZIP64 in a local member header, an extra field, a streaming data descriptor or the central directory. Check whether the builder forces ZIP64 for small files if you see this error.

The readers check ZIP sizes and CRCs, require one matching `.dist-info` directory with `METADATA`, `WHEEL` and `RECORD`, and check the declared project, version and compatibility tags against the filename. This is a size analysis. It does not verify `RECORD` hashes, authenticate the publisher, assess runtime behavior or estimate final disk usage after installation.

See the [wheel format specification](https://packaging.python.org/en/latest/specifications/binary-distribution-format/) for packaging rules. [check-wheel-contents](https://github.com/jwodder/check-wheel-contents) includes a dedicated duplicate-file check, W002. Related JavaScript tools include [Size Limit](https://github.com/ai/size-limit) for CI budgets and [pkg-size](https://github.com/pkg-size/pkg-size) for package size changes.
