# A release check in GitHub Actions

The composite action needs Python 3.10+, pip and Bash. It reads the provided files and writes a job summary and reports in the runner's temporary directory. The check itself needs no write permissions on the repository and no PyPI token. Keep publishing credentials out of this job.

## Before publishing

Add these steps after assembling one release in `dist/`. Replace the support targets with the project's contract. Pin third-party actions to reviewed commits when deploying.

```yaml
- name: Inspect the release candidate
  id: before
  uses: a842869143-source/wheelwindow@v0.1.0
  with:
    source: dist/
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

Use `base: 'pypi:widget==1.3.0'` to add a prior release. Omitting explicit targets with a baseline chooses the preservation policy. `targets-file` reads the same format as [this example](../examples/targets.txt).

## After publishing

In a subsequent job that depends on your existing upload job, reuse the saved receipt. Replace both example versions and the project name. A missing version, unreadable metadata or network failure produces an operational error. If the index is still catching up, recheck when the upload is complete.

```yaml
- name: Retrieve the earlier receipt
  uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2
  with:
    name: checked-build
    path: checked-build/

- name: Compare public release with the build
  id: after
  uses: a842869143-source/wheelwindow@v0.1.0
  with:
    source: 'pypi:widget==1.4.0'
    base: 'pypi:widget==1.3.0'
    built: checked-build/receipt.json
    targets: |
      3.12@manylinux_2_28_aarch64
      3.13@win_amd64
    require-sdist: 'true'
```

After publication a failed check can alert the maintainer or prevent further rollout. It cannot undo a publication. To measure early availability separately, set `after: '300'` in a check against the public version. This inspects a five-minute cutoff and does not sleep or poll.

## Outputs and installation

- `receipt` contains the normalized input inventory. For a `dist/` input, this is the receipt to carry forward.
- `report` and `html` point to full JSON and standalone HTML reports.
- `passed` and `lost` are strings. A failing policy sets the outputs before the step fails. Input errors can occur before outputs exist.
- The action requires at least one of a baseline, target selection, build receipt or explicit policy. A source by itself is ambiguous in CI.

By default the adapter uses isolated pip to install the pinned, hash-checked `packaging` wheel under the runner's temporary directory. Set `offline: 'true'` to require a preinstalled packaging 26.4 visible to `python -I` and block `pypi:` inputs. This setting controls the checker, not GitHub's own action downloads. See the [repository workflow](../.github/workflows/check.yml) for an offline build check and controlled failures.

Filter artifact contents before sharing. The JSON receipt includes project, filenames, versions, hashes and timestamps. In a public repository, people with read access to the run may be able to download its artifacts.
