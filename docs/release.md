# Releasing WheelWindow

The release job is intentionally separate from publication. The checked-in test workflow has read-only repository permissions.

1. Review open reports, supported Python versions and the build backend constraint. Update `CHANGELOG.md`, the package version in `pyproject.toml` and `src/wheelwindow/__init__.py`, the current series in `SECURITY.md`, the study version list and test matrix, the install command in `viewer.js`, and versioned links in both READMEs and `docs/action.md`, plus `examples/trial.yml` and the compatibility issue form.
2. Run the [development checks](../CONTRIBUTING.md). When the packaging dependency changes, review the pinned digest, installed-version check, browser catalog, tag tests and any changed decisions.
3. Build from a clean checkout with uv 0.12.19 and packaging 26.4. Match the workflow's `SOURCE_DATE_EPOCH` when comparing digests. Put only this release's distribution files in `dist/`. Keep reports elsewhere.

```sh
uv build --offline --no-sources
wheelwindow snapshot dist/ --offline -o receipt.json
wheelwindow check dist/ --targets examples/targets.txt --require-sdist --offline --html build-report.html
python scripts/acceptance.py dist receipt.json
python scripts/build_site.py --check --offline WheelWindow-offline.html
python scripts/build_trials.py --check
python scripts/build_files.py --check
python scripts/build_workbench.py --check
node scripts/check_files.cjs
node scripts/check_stack.cjs
node scripts/check_wheel_reader.cjs
node scripts/coverage.cjs --check
python scripts/release_assets.py dist WheelWindow-offline.html receipt.json SHA256SUMS.txt
```

4. Install the wheel in a fresh environment and run the offline demos, including `stack`, `footprint`, `files`, `digest` and `synced`. Check the stack, local wheel comparison and file pairs in the installed wheel against the hosted results. Test the two new action modes using saved inputs. Verify all five Pages tools and the read-only browser job. Make sure the wheel and sdist contain no local configuration. Inspect the source diff and run the public repository's check workflow on the exact release commit.
5. For releases with the frozen evidence bundle, verify the [study results](../study/README.md) and regenerate the final manifest with `WheelWindow-study.zip` as the last argument to `scripts/release_assets.py`. This checks the archive's contents and includes its own file digest. The four ordinary build artifacts should be identical to CI.
6. Compare the local SHA-256 sums with the CI log. Resolve any differences. Tag the reviewed commit and attach the wheel, sdist, offline HTML, receipt, study archive if applicable, and sums to the corresponding GitHub release. Verify all published asset digests.
7. Check the site and links, record known limitations in the notes and preserve any real discrepancies as regression tests. Publishing to package indexes is a separate decision.
