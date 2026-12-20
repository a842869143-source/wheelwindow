# A release check in GitHub Actions

The composite action needs Python 3.10+, pip and Bash. It reads the provided files and writes a job summary and reports in the runner's temporary directory. The check itself needs no write permissions on the repository and no PyPI token. Keep publishing credentials out of this job.

## Try it without changing a release

The [manual workflow](../examples/trial.yml) runs on demand with no checkout and no publish permissions. The defaults inspect `cargo-xwin==0.24.2` for `3.12@win_amd64`. Expect a warning and one missing target against the frozen evidence. Try `cargo-xwin==0.25.0` as a passing control. The action requests only public file metadata. [Compare the snapshots](https://a842869143-source.github.io/wheelwindow/trials.html?lang=en#cargo-xwin) if the public files have changed.

Use `mode: warn` for a trial in a separate job. A failed policy emits a warning and sets `passed=false`. The default `mode: enforce` fails the step for that result. Both modes stop on invalid input, a network error or a failed dependency install. Keep the trial out of a publishing job's required dependencies until the team has reviewed the results.

## Before publishing

Add these steps after assembling one release in `dist/`. Replace the support targets with the project's contract. Pin third-party actions to reviewed commits when deploying.

```yaml
- name: Inspect the release candidate
  id: before
  uses: a842869143-source/wheelwindow@v0.2.0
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

In a subsequent job that depends on your existing upload job, reuse the saved receipt. The action reads its project and version, so concurrent releases cannot change which version is checked. A missing version, unreadable metadata or network failure produces an operational error. If the index is still catching up, recheck when the upload is complete.

```yaml
- name: Retrieve the earlier receipt
  uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
  with:
    name: checked-build
    path: checked-build/

- name: Compare public release with the build
  id: after
  uses: a842869143-source/wheelwindow@v0.2.0
  with:
    source: pypi:from-build
    mode: warn
    built: checked-build/receipt.json
    targets: |
      3.12@manylinux_2_28_aarch64
      3.13@win_amd64
    require-sdist: 'true'
```

After publication a failed check can alert the maintainer or prevent further rollout. It cannot undo a publication. To measure early availability separately, set `after: '300'` in a check against the public version. This inspects a five-minute cutoff and does not sleep or poll.

## Upload budgets

A staged `source` can use `file-limit` alone, or `project-limit` with `project-used`. All are optional. Set your own limits. A numeric `project-used` is the amount already consumed. The value `pypi` estimates it from a public index request. The [budget rules](method.md#upload-budgets) describe retries and units. Limits apply to local builds only.

## Outputs and installation

- `receipt` contains the normalized input inventory. For a `dist/` input, this is the receipt to carry forward.
- `report` and `html` point to full JSON and standalone HTML reports.
- `passed` is the policy decision. `lost` counts previously matched targets lost, `missing` counts required wheel targets absent at the cutoff and `differences` counts filenames differing from the receipt. The sdist check and byte limits are separate, so zero missing targets alone does not imply success. Outputs are strings. Input errors can occur before outputs exist.
- The action requires at least one of a baseline, target selection, build receipt, explicit policy or size limit. A source by itself is ambiguous in CI.

By default the adapter uses isolated pip to install the pinned, hash-checked `packaging` wheel under the runner's temporary directory. Set `offline: 'true'` to require a preinstalled packaging 26.4 visible to `python -I` and block `pypi:` inputs. This setting controls the checker. GitHub still retrieves the action itself. See the [repository workflow](../.github/workflows/check.yml) for an offline build check and controlled failures.

Filter artifact contents before sharing. The JSON receipt includes project, filenames, versions, hashes and timestamps. In a public repository, people with read access to the run may be able to download its artifacts.
