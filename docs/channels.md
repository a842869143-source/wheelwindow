# Compare GitHub Releases with PyPI

Did every wheel attached to a public GitHub Release reach PyPI with the same SHA-256? `wheelwindow reconcile` compares one release across the two services. It reads public metadata and never downloads a distribution.

[Explore three saved comparisons in the browser](https://a842869143-source.github.io/wheelwindow/files.html)

## Start offline

Install [WheelWindow](../README.md#quickstart) once. These examples read the same saved records as the hosted page, with no API requests.

```sh
wheelwindow demo files --html spacy.html
wheelwindow demo digest --html lxml.html
wheelwindow demo synced --json synced.json
```

Open either HTML file, filter filenames and select a row to compare both hashes. The examples return 0 when the recorded outcome is reproduced, including an expected difference. Use `reconcile` to enforce a release policy.

## Check a release

Use the exact PyPI version and the actual release tag. Tags do not have to start with `v`.

```sh
wheelwindow reconcile pypi:spacy==3.8.14 --github explosion/spaCy --tag release-v3.8.14
```

On 30 December 2026 this example returned **1**. All 30 files on [PyPI](https://pypi.org/project/spacy/3.8.14/#files) had matching SHA-256 values on [GitHub](https://github.com/explosion/spaCy/releases/tag/release-v3.8.14). GitHub also listed eight CPython 3.14 wheels, a CPython 3.13 Windows ARM64 wheel and the source archive. The metadata alone cannot tell us why. The same check on [version 3.8.16](../src/wheelwindow/samples/channels/spacy-3.8.16.json) matched all 40 files.

### Save the evidence once

Save both inventories from a single run and share a self-contained HTML report. All output options accept `-` for stdout. Choose a different destination for each output.

```sh
wheelwindow reconcile pypi:lxml==6.2.1 --github lxml/lxml --tag lxml-6.2.1 --save-pypi pypi.json --save-github github.json --html files.html
wheelwindow reconcile pypi.json --github-snapshot github.json --offline --json files.json --markdown files.md
```

This example had 164 files on each service on 30 December 2026. One filename had different SHA-256 values, `lxml-6.2.1-cp310-cp310-manylinux_2_28_i686.whl`. Inspect the [release assets](https://github.com/lxml/lxml/releases/tag/lxml-6.2.1), the [PyPI listing](https://pypi.org/project/lxml/6.2.1/#files) and the original build receipt before inferring a cause.

The second command replays the saved inputs without network access. For a fresh comparison, omit `--offline` and replace either snapshot with its live source. Snapshots are observations supplied by the caller. They do not authenticate the publisher.

## Read the result

| Exit | Meaning | Next step |
| --- | --- | --- |
| `0` | All required names and SHA-256 values agree, no PyPI file is yanked. | Run `check` separately for target coverage. |
| `1` | A one-sided file, different or unavailable digest, or yank needs review. | Inspect the named files and the release policy. Reports are still written. |
| `2` | Input, configuration or API error, including an incomplete or changing listing. | Fix the inputs or repeat after publication settles. |

`--json` returns `wheelwindow.reconcile/v1`. The `rows` array includes every compared filename and both advertised hashes. Console and Markdown output show up to 80 findings, with digest discrepancies first. Add `--all` to include all rows, including matches. HTML and JSON always contain the full comparison.

| `rows[].kind` | Interpretation |
| --- | --- |
| `matched` | Both listings have the same exact filename and SHA-256. |
| `github_only` | Only GitHub lists this file. Check intentional platform exclusions and upload selection. |
| `pypi_only` | Only PyPI lists this file. Check the tag and the assets attached to that release. |
| `mismatch` | The names agree but the advertised SHA-256 values differ. |
| `unverified` | The name is shared and GitHub supplies no SHA-256. Matching names or sizes alone are insufficient. |

`yanked` is independent of the filename and digest. A file can be both `matched` and yanked. The `summary.github_only` count includes `summary.allowed` exceptions. The `ignored` list records other GitHub asset names.

## Allow an intentional difference

[PyAV documents a GitHub-only policy for RISC-V wheels](https://github.com/PyAV-Org/PyAV/pull/2512). For this particular release, allowing exactly those four filenames preserved all 19 shared checks.

```sh
wheelwindow reconcile pypi:av==19.1.0 --github PyAV-Org/PyAV --tag v19.1.0 \
  --allow-github-only av-19.1.0-cp312-abi3-manylinux_2_39_riscv64.whl \
  --allow-github-only av-19.1.0-cp312-abi3-musllinux_1_2_riscv64.whl \
  --allow-github-only av-19.1.0-cp314-cp314t-manylinux_2_39_riscv64.whl \
  --allow-github-only av-19.1.0-cp314-cp314t-musllinux_1_2_riscv64.whl
```

Each exception stays visible in the report. Wildcards, duplicates, unknown names and exceptions that are now on PyPI are invalid. An exception cannot suppress a digest mismatch, an unavailable digest on a shared file, or a yank.

## In the browser

Paste a [public Release URL and PyPI project](https://a842869143-source.github.io/wheelwindow/files.html?check=1). You can also paste a PyPI version URL or a pin such as `spacy==3.8.14`. The page requests both listings only when you submit. **Copy setup link** shares the inputs. Choose **Export → Offline HTML** for a searchable copy of this comparison, even with a filename filter active. It keeps all rows and the observation time, leaves out other checks and has no network client. Use **GitHub snapshot** and **PyPI snapshot** to keep the two source inventories from a live check.

When a wheel identifies a modeled CPython and platform pair, open **Compare releases** or **Replay uploads** to prefill that environment. The file suggests a starting point. An `abi3` or universal wheel may match more environments. Check the target explicitly.

## Scope and trust

- The [PyPI release API](https://docs.pypi.org/api/json/#get-a-release) supplies the published inventory. The [GitHub tag API](https://docs.github.com/en/rest/releases/releases#get-a-release-by-tag-name) supplies the release ID. WheelWindow reads the [release assets API](https://docs.github.com/en/rest/releases/assets#list-release-assets) in pages of 100 and cross-checks IDs, names, byte sizes, upload state and digests against the embedded listing. Repeated or inconsistent records stop the check.
- GitHub requests are anonymous, use `api.github.com` and do not follow redirects, asset URLs or user-provided URLs. Supply an ASCII `OWNER/REPO` and a published tag such as `v1.2.3` or `python/v1.2.3`. Private repositories and drafts are unsupported. On [rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api), wait for the reset or reuse saved inputs.
- Only wheels and recognizable `.tar.gz` or `.zip` source archives for the requested project are compared. Other packages, generic archives and sidecars are listed as ignored. An invalid wheel, a different version of the same project or no comparable GitHub distributions stops the check. Project and version checks use Python packaging normalization. File matching remains case-sensitive and exact.
- `--save-github` produces `wheelwindow.github/v1` with repository, tag, release ID and asset names and digests. `--save-pypi` produces the usual `wheelwindow.snapshot/v1`. A GitHub listing does not provide `Requires-Python` and cannot stand in for a build receipt.
- Use [the Action](action.md) for release jobs, [`check --built`](method.md) for original build evidence and `changes` for two observations of one PyPI release. A channel comparison cannot establish installability, provenance, the cause of a difference or a platform support promise.
