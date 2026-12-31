# WheelWindow in GitHub Actions

Run the check in a separate job with Python 3.10+, pip and Bash. For public releases, use `permissions: {}` and skip checkout. Keep publishing credentials out of this job. The action writes a [job summary](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#adding-a-job-summary) and saves reports under the runner's temporary directory.

| `command` | Use it to | `source` |
| --- | --- | --- |
| `check` (default) | Check one release, compare build receipts or reconcile two channels | Distribution directory, snapshot, `pypi:project==version` or `pypi:from-build` |
| [`stack`](#check-pinned-packages) | Find the pins missing a wheel on each target | One saved bundle, one PyPI snapshot or one public pins file with `pypi: 'true'` |
| [`footprint`](#measure-wheel-size-and-growth) | Inspect a wheel and track its archive size | One local `.whl` file |

Use `mode: warn` for an advisory run. A failed policy emits a warning and sets `passed=false`. The default `mode: enforce` fails the step for that result. Both modes stop on invalid input, a network error or a failed dependency install.

For `stack` and `footprint`, local inputs must be regular files under [`GITHUB_WORKSPACE` or `RUNNER_TEMP`](https://docs.github.com/en/actions/reference/workflows-and-actions/variables). Relative paths start at the workspace. Supply exact paths without glob patterns, symbolic links or `..`. Use `permissions: { contents: read }` and checkout with `persist-credentials: false` if the files are in your repository. Pin third-party actions to [reviewed commit SHAs](https://docs.github.com/en/actions/reference/security/secure-use#using-third-party-actions) in production.

## Check pinned packages

Assuming `ci/releases.json` is a [saved stack bundle](stack.md#recheck-without-a-network) in the checkout, this step checks two deployment environments. The public metadata in the bundle stays fixed.

```yaml
- name: Check pins on Linux x64 and ARM64
  id: pins
  uses: a842869143-source/wheelwindow@v0.6.0
  with:
    command: stack
    source: ci/releases.json
    mode: warn
    targets: |
      3.12@manylinux_2_28_x86_64
      3.12@manylinux_2_28_aarch64
```

To refresh metadata, replace `source: ci/releases.json` with `source: ci/public-pins.txt` and add `pypi: 'true'`. **Review every name in that file first.** This authorizes requests to public PyPI for the specified names and versions. With the default `pypi: 'false'`, the command accepts only local JSON. The action's own [dependency setup](#outputs-and-installation) is separate.

Use `targets-file` to share a target list. Omitting both target inputs checks the [three CLI defaults](stack.md#recheck-without-a-network). The `receipt` output is the normalized bundle for offline replay, including on a coverage failure. The gate requires a matching active wheel for every pin on every selected target. The checker never installs the listed pins or resolves their dependencies.

## Measure wheel size and growth

Run after a build or artifact retrieval. Supply the actual candidate and baseline filenames for your project. Both wheels must belong to the same project and have the same compatibility tags.

```yaml
- name: Detect unexpected growth in the published archive
  id: size
  uses: a842869143-source/wheelwindow@v0.6.0
  with:
    command: footprint
    source: dist/widget-1.1-py3-none-any.whl
    base: previous/widget-1.0-py3-none-any.whl
    file-limit: 8MiB
    max-growth: 128KiB
```

`file-limit` caps the actual archive bytes. `max-growth` requires `base` and allows zero to forbid any increase. Omit both limits to inspect contents without a size gate. The report compares uncompressed paths and lists repeated content. No wheel is imported or extracted. Target coverage, publishing checks and channel comparisons belong in separate steps.

## Try it without changing a release

Copy the [manual workflow](../examples/trial.yml) to `.github/workflows/wheelwindow-trial.yml` on the default branch. In **Actions**, select **Inspect a public PyPI release** and choose **Run workflow**. Try the defaults first.

| Release | Target | GitHub repository and tag | Expected finding |
| --- | --- | --- | --- |
| `cargo-xwin==0.24.2` | `3.12@win_amd64` | Leave blank | One missing wheel |
| `cargo-xwin==0.25.0` | `3.12@win_amd64` | Leave blank | Covered |
| `spacy==3.8.14` | `3.14@win_amd64` | `explosion/spaCy` · `release-v3.8.14` | Ten GitHub-only files, including the Windows wheel |

Live results can change. See the [cargo-xwin snapshots](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#cargo-xwin), [spaCy on PyPI](https://pypi.org/project/spacy/3.8.14/) and [the corresponding GitHub Release](https://github.com/explosion/spaCy/releases/tag/release-v3.8.14).

Keep the trial out of a publishing job's required dependencies until the team has reviewed the results.

## Check GitHub Release assets against PyPI

Add both GitHub inputs to compare a public release tag with the **same** PyPI version used for the target check. Use a published tag whose uploads have finished.

```yaml
- name: Check the wheel and compare public files
  id: compare
  uses: a842869143-source/wheelwindow@v0.6.0
  with:
    mode: warn
    source: 'pypi:spacy==3.8.14'
    targets: '3.14@win_amd64'
    github-repository: explosion/spaCy
    github-tag: release-v3.8.14

- name: Save the comparison for offline review
  if: always() && steps.compare.outputs.reconciliation != ''
  uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
  with:
    name: public-release-comparison
    path: |
      ${{ steps.compare.outputs.receipt }}
      ${{ steps.compare.outputs.github-receipt }}
      ${{ steps.compare.outputs.reconciliation }}
      ${{ steps.compare.outputs.reconciliation-html }}
    if-no-files-found: error
```

The summary separates target coverage from filename and SHA-256 comparison. A matching target can pass while a different file, missing digest or yank fails the comparison. Without targets or a baseline, the coverage policy defaults to `any` and still requires one usable wheel. For a file-only audit, use [`wheelwindow reconcile`](channels.md).

If some files intentionally ship only on GitHub, set `allow-github-only` to one exact filename per line. [PyAV's RISC-V wheels](channels.md#allow-an-intentional-difference) are one example. A duplicate, stale or unmatched exception stops the action. Exceptions never waive a hash mismatch, an unverified common file, a yank or a required target.

GitHub metadata requests are public and [rate limited by IP](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api#primary-rate-limit-for-unauthenticated-users). Run once per release, outside the build matrix.

To review the saved result, extract `public-release-comparison` and open `reconciliation.html`. To repeat the comparison, use the paths to `receipt.json` and `github-receipt.json` as `source` and `github-snapshot`, and omit the repository and tag. Set `offline: 'true'` with the locked dependency installed to avoid all checker requests.

## Before publishing

Add these steps after assembling one release in `dist/`. Replace the support targets with the project's contract. [Pin actions to reviewed full commit SHAs](https://docs.github.com/en/actions/reference/security/secure-use#using-third-party-actions) in production, including WheelWindow.

```yaml
- name: Inspect the release candidate
  id: before
  uses: a842869143-source/wheelwindow@v0.6.0
  with:
    source: dist/
    mode: warn
    targets: |
      3.12@manylinux_2_28_aarch64
      3.13@win_amd64
    require-sdist: 'true'

- name: Retain the receipt and the report
  if: always() && steps.before.outputs.receipt != ''
  uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
  with:
    name: checked-build
    path: |
      ${{ steps.before.outputs.receipt }}
      ${{ steps.before.outputs.report }}
      ${{ steps.before.outputs.html }}
    if-no-files-found: error
```

Use `base: 'pypi:widget==1.3.0'` to add a prior release. Replace the example name and version. Omitting explicit targets with a baseline chooses the preservation policy. `targets-file` reads the same format as [this example](../examples/targets.txt).

## After publishing

In a subsequent job that depends on your existing upload job, reuse the saved receipt. The action reads its project and version, so concurrent releases cannot change which version is checked.

```yaml
- name: Retrieve the earlier receipt
  uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
  with:
    name: checked-build
    path: checked-build/

- name: Compare public release with the build
  id: after
  uses: a842869143-source/wheelwindow@v0.6.0
  with:
    source: pypi:from-build
    mode: warn
    built: checked-build/receipt.json
    wait-seconds: '60'
    targets: |
      3.12@manylinux_2_28_aarch64
      3.13@win_amd64
    require-sdist: 'true'
```

After publication a failed check can alert the maintainer or prevent further rollout. It cannot undo a publication.

### Wait for an upload or inspect a past cutoff

| Input | Use it for | Behavior |
| --- | --- | --- |
| `wait-seconds: '60'` | An upload that just finished | Recheck the live PyPI version for missing files or a version that still returns HTTP 404. Stop as soon as the checks pass. |
| `after: '300'` | A five-minute availability target | Evaluate the recorded inventory at a cutoff measured from its first upload. No waiting. Run separately from GitHub comparison or polling. |

Polling is off by default. Use 0–300 whole seconds with an exact `pypi:` source or `pypi:from-build`. The backoff starts at five seconds and doubles up to 30 seconds, shortened to fit the remaining time. The last request may finish after the window, so give the job a separate timeout. The build, baseline and GitHub inventory stay fixed.

An unavailable version at the deadline is an operational error even in advisory mode. For a partial release, the final inventory determines the policy result.

If a build receipt or GitHub comparison is present, polling needs evidence of a missing PyPI file. A complete receipt with no wheel for a required target fails immediately. When both inventories are present they must agree on the missing names and SHA-256 values. A digest mismatch, missing GitHub digest, invalid configuration or GitHub API failure ends the check without further polling. Retries read only PyPI metadata.

Prefer a [build receipt](#before-publishing) when you have one. GitHub assets do not include `Requires-Python`. With GitHub alone, the action may wait for a missing wheel even if its Python requirements will ultimately exclude the target.

## Upload budgets

A staged `source` can use `file-limit` alone, or `project-limit` with `project-used`. All are optional. Set your own limits. A numeric `project-used` is the amount already consumed. The value `pypi` estimates it from a public index request. The [budget rules](method.md#upload-budgets) describe retries and units. Limits apply to local builds only.

## Outputs and installation

All outputs are strings. Use `steps.compare.outputs.passed == 'true'` with a step named `id: compare`. Operational errors may leave outputs empty. Outputs that do not apply to the chosen command are empty.

| Outputs | Meaning |
| --- | --- |
| `passed`, `check-passed`, `attempts` | Combined decision, decision before optional GitHub reconciliation and number of checks including the first |
| `report`, `html` | Paths to the full JSON result and standalone HTML for all commands |
| `receipt` | Snapshot path for `check` or bundle path for `stack` |
| `lost`, `missing`, `differences` | For `check`, previously covered targets lost, required targets absent and differing filenames against the build receipt |
| `complete`, `blocked`, `missing` | For `stack`, fully covered targets, distinct blocking projects and failed package/target matches |
| `archive-bytes`, `unpacked-bytes`, `growth-bytes` | For `footprint`, candidate archive size, total uncompressed bytes and signed archive change in bytes when a baseline exists |
| `reconciled`, `github-receipt` | GitHub comparison decision and GitHub snapshot path |
| `reconciliation`, `reconciliation-html` | Paths to the file comparison JSON and its standalone HTML |
| `github-only`, `allowed`, `pypi-only` | Counts by side. GitHub-only includes approved exceptions, also counted separately under `allowed` |
| `mismatch`, `unverified`, `yanked` | Counts of different SHA-256 values, unverified common files and current PyPI yanks |

For `check`, supply at least one target selection, baseline, build receipt, explicit policy, size limit or GitHub reference. Use `passed` for the complete decision. A zero count under `missing` alone does not cover the source distribution, byte limits or file comparisons.

By default the adapter uses isolated pip to install the pinned, hash-checked `packaging` wheel under the runner's temporary directory. Set `offline: 'true'` to require a preinstalled packaging 26.4 visible to `python -I` and block live PyPI and GitHub inputs. This setting controls the checker. GitHub still retrieves the action itself. See the [repository workflow](../.github/workflows/check.yml) for an offline build check and controlled failures.

Filter artifact contents before sharing. Receipts include projects, filenames, versions, hashes and timestamps. Footprint reports and job summaries expose internal wheel paths and byte counts. In a public repository, people with read access to the run may be able to download its artifacts.
