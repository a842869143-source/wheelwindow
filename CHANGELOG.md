# Changelog

## 0.1.0

- Compare two Python releases by interpreter, ABI, platform and per-file Python requirements. Derive additional targets from the reference wheel tags.
- Capture a build inventory, detect differences after upload and return a failing exit code for missing, unexpected, changed or yanked files.
- Replay a published version at a UTC timestamp or elapsed offset. Export an offline HTML report, JSON or a job summary.
- Export a host's installer tags for a remote maintainer to use without access to the original environment.
- Provide a read-only composite GitHub Action, a public release preview, and five offline replays from eight public inventories.
