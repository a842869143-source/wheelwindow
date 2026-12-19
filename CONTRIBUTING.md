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
```

The preview check needs Node.js 20 or later. It compares browser decisions with the Python engine across real and synthetic inventories. To rebuild the website run `python scripts/build_site.py`. Edit the templates in `src/wheelwindow/assets` or the browser preview in `scripts`. Avoid editing the generated `docs/index.html` by hand.

The optional `node scripts/test_viewer.cjs` check expects Playwright for Node and a local Chrome installation. It uses saved responses for the PyPI query. Add `--screenshots` only when refreshing the README images. Ruff can format and lint the Python files using `pyproject.toml`.

## Review guide

- For a new matching rule, include a positive example and a closely related case that must stay rejected.
- Show which fields changed in the JSON report. Keep fixture updates separate from rule changes when practical.
- New automatic targets should be tied to a tag or an explicit support promise. Include an example of a deliberate retirement if a gate could block it.
- Keep the CLI usable offline. Avoid adding a runtime service or collecting user data.
- Run the installed wheel on its own build receipt before releasing. The [release checklist](docs/release.md) includes a controlled omission test.

Changes are contributed under the project's MIT license.
