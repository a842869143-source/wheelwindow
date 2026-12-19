# Releasing WheelWindow

The release job is intentionally separate from publication. The checked-in test workflow has read-only repository permissions.

1. Review open reports, supported Python versions and the build backend constraint. Update `CHANGELOG.md`, the package version in `pyproject.toml` and `src/wheelwindow/__init__.py`, the install command in `viewer.js`, and versioned links in both READMEs and `docs/action.md`.
2. Run the [development checks](../CONTRIBUTING.md). When the packaging dependency changes, review the pinned digest, installed-version check, browser catalog, tag tests and any changed decisions.
3. Build from a clean checkout with uv 0.12.19 and packaging 26.4. Put only this release's distribution files in `dist/`. Keep reports elsewhere.

```sh
uv build --offline --no-sources
wheelwindow snapshot dist/ --offline -o receipt.json
wheelwindow check dist/ --targets examples/targets.txt --require-sdist --offline --html build-report.html
python scripts/acceptance.py dist receipt.json
python scripts/build_site.py --check --offline WheelWindow-offline.html
```

4. Install the wheel in a fresh environment and run the offline demos. Make sure the wheel and sdist contain no local configuration. Inspect the source diff and run the public repository's check workflow on the exact release commit.
5. Prepare SHA-256 sums of the wheel, sdist and offline HTML. Tag the reviewed commit and attach the files and sums to the corresponding GitHub release. Verify the published assets by digest.
6. Check the site and links, record known limitations in the notes and preserve any real discrepancies as regression tests. Publishing to package indexes is a separate decision.
