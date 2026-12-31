# Contributing

A good first contribution is one surprising filename and the Python environment you expected it to support. Public examples and small synthetic cases are both useful. Avoid private package names, logs, authentication headers and local paths. English and Chinese reports are welcome.

## Reproduce the decision

1. Give an exact public version or a minimal synthetic wheel name, a target and the observed result.
2. Include a UTC timestamp if the time of publication matters. Explain whether files were yanked at the time you checked.
3. For a host-specific discrepancy, inspect the output of `wheelwindow host` before sharing. Provide just the relevant tags when possible.
4. If the installer behaves differently, include its version and the relevant, sanitized error. Distinguish a missing wheel from a failure installing dependencies.

## Development

Use a virtual environment with Python 3.10+. The dependency lock for website generation and the action is [scripts/packaging.lock](scripts/packaging.lock).

```sh
python -m pip install --require-hashes --only-binary=:all: -r scripts/packaging.lock
python -m pip install --no-deps -e .
python -B -m unittest discover -s tests -v
python scripts/check_preview.py
python scripts/build_site.py --check
python scripts/build_trials.py --check
python scripts/build_files.py --check
python scripts/build_workbench.py --check
node scripts/check_files.cjs
node scripts/check_stack.cjs
node scripts/check_wheel_reader.cjs
node scripts/coverage.cjs --check
```

Use Node.js 22 or 24 for the JavaScript checks. The archive reader needs raw DEFLATE support. It compares browser decisions with the Python engine across real and synthetic inventories. Run `python scripts/build_site.py` to regenerate `docs/index.html` and `python scripts/build_trials.py` for `docs/trials.html`. The templates live in `src/wheelwindow/assets`. The study uses [pinned evidence](study/README.md). Run `python scripts/build_trials.py --archive WheelWindow-study.zip --check` to recompute the matches from release metadata.

To rebuild the file comparison, run `python scripts/build_files.py`. The wheel and website share the [same snapshots](src/wheelwindow/samples/channels). Only use `--refresh` when deliberately updating the evidence from public APIs. Inspect file changes, dates and any affected README artwork before committing. The default build and all checks work without fetching those listings.

Run `python scripts/build_workbench.py` to refresh both `docs/stack.html` and `docs/footprint.html`. The [examples](src/wheelwindow/samples/tools) contain public metadata and a measured file report. The browser and Python parity checks compare all cells and byte counts, including failed cases.

For browser tests, install Google Chrome and use the locked test driver. The suite uses the local Chrome channel. Python tests run with `PYTHON` or `python`.

```sh
npm ci --prefix scripts --ignore-scripts --no-audit --no-fund
npm --prefix scripts test
```

Run `node scripts/test_navigation.cjs` for cross-tool shortcuts and imported-data isolation. `node scripts/test_stack.cjs` covers pin validation, local bundles, failure recovery and exports. `node scripts/test_footprint.cjs` reads synthetic wheels, tests file navigation and budgets and compares browser output with the CLI.

Run `node scripts/test_viewer.cjs`, `node scripts/test_trials.cjs`, `node scripts/test_history.cjs` and `node scripts/test_files.cjs` with Playwright for Node and a local Chrome installation. The first uses saved PyPI responses. The second checks every example cell at three cutoffs, keyboard controls, shared links and offline reports. The third checks two-version comparisons, custom waits, exports, opt-in lookups, browser-only snapshot diffs and mobile layouts. The fourth checks file comparisons, API pagination, evidence export and standalone HTML. It uses `PYTHON` or `python` to generate a report. HTTP requests are intercepted with test fixtures. Add `--screenshots` to the first two commands to refresh their screenshots. Rendering new screenshots also uses Sharp. Ruff can format and lint the Python files using `pyproject.toml`.

For the full history comparison run `python scripts/check_history.py --archive WheelWindow-study.zip`. It exercises the browser's Index API adapter and compares each cell and five cutoffs per project to Python. Hosted form assets are under `scripts/web`. Keep all fetch logic out of standalone exports.

## README artwork

Run `node scripts/coverage.cjs` to draw the comparison from [saved matches](study/matches.json), or add `--check` to verify the eight pairs of SVGs without writing files. The chart compresses upload times and holds the last frame after two cycles. Each `<picture>` selects a `timeline-*.svg` file only when the browser allows motion. The other readers get the five-minute `coverage-*.svg` snapshot. The mobile layout puts platforms in rows.

The README points to the project's own Pages deployment. GitHub proxies those images, so the two states have distinct filenames instead of relying on URL fragments. When introducing new filenames, deploy `docs/images/` first, then check the public URLs before updating the README links.

The cover and sharing image use an original Blender model and the exact six-pin matrix from the Stack page. Regenerate the site first. The size panels are screenshots of the same wheel pair in the live UI. Render to a temporary PNG, then compose the banners with Playwright, Chrome, Sharp, the bundled [Space Grotesk font](docs/type/OFL.txt) and Microsoft YaHei for Chinese. These commands were tested with Blender 5.2 in a separate background session.

```sh
blender --background --factory-startup --python-exit-code 1 --python scripts/dial.py -- /tmp/dial.png
node scripts/brand.cjs /tmp/dial.png
node scripts/showcase.cjs
```

Replace `/tmp/dial.png` with a writable path on your system. The small application icons have a separate vector source. Only add `--icons` when updating [that mark](src/wheelwindow/assets/mark.svg), then rebuild the site.

## Review guide

- For a new matching rule, include a positive example and a closely related case that must stay rejected.
- Show which fields changed in the JSON report. Keep fixture updates separate from rule changes when practical.
- New automatic targets should be tied to a tag or an explicit support promise. Include an example of a deliberate retirement if a gate could block it.
- Keep the CLI usable offline. Avoid adding a runtime service or collecting user data.
- Run the installed wheel on its own build receipt before releasing. The [release checklist](docs/release.md) includes a controlled omission test.

Changes are contributed under the project's MIT license.
