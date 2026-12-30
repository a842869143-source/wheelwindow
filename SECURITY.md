# Security and privacy

## Reporting a concern

Use [GitHub private vulnerability reporting](https://github.com/a842869143-source/wheelwindow/security/advisories/new) for sensitive details if available. If that channel is unavailable, request a private contact using a minimal issue with no exploit details, credentials or private files. Never attach a real secret or an unredacted CI log. Use the current 0.5 series for fixes.

## Trust boundaries

- Treat release inputs and reports as data from their creator. A report can be edited. Recreate important checks from a trusted build receipt and the expected index.
- The CLI reads ZIP metadata and hashes files. Use a clean, read-only distribution directory with no concurrent writers. The tool is not a sandbox. Use disposable, unprivileged workers and resource limits for unfamiliar archives.
- PyPI queries use the release JSON API or the project Index API. This includes the optional storage estimate. Do not use `pypi:` or the hosted lookup for confidential project names. With local inputs, `--offline` refuses PyPI and GitHub lookups.
- JSON reports and snapshots include filenames, project names, versions, hashes and compatibility data. A host profile can reveal platform and interpreter details. History reports may include host tags, filenames and exact timestamps. Review files before sharing. The tool does not intentionally include local absolute paths or credentials in report payloads. Errors printed by the OS can include paths.
- The hosted viewer reads imported files locally in the browser. GitHub Pages serves the app without analytics or third-party scripts. After submission, the history form sends the package name to the PyPI Index API. The replay form sends the name and requested versions to PyPI. The file check sends the project and version to PyPI and the public repository and tag to `api.github.com`, then requests the asset pages by release ID. GitHub lookups use no token. No distribution or asset URLs are followed. Opening the saved examples requires no API requests.
- Share links for examples contain the project, versions, target, language and wait. Live setup links can include the public package, version, target list, repository and release tag in a URL fragment. Opening it only fills in a form. Anyone with the link can read these settings, including from browser history. A fresh lookup can give different results. Snapshot contents stay out of shared URLs.
- Public comparisons keep one index in memory for edits. A manual recheck reads the index again. Local history reports copy plain text or Markdown and can export a CSV. Review those exports, same-version file comparisons and all other evidence before sharing.
- For an untrusted contributor's report prefer opening JSON in your own copy of the viewer. Treat arbitrary HTML attachments as executable content.
- The GitHub Action writes a job summary. Optional polling can repeat PyPI requests. Use `offline: 'true'` with local inputs and the locked Python dependency already installed to avoid checker network access. Consider who can read logs and artifacts. Give jobs the minimum necessary permissions. Never grant publishing secrets to a job that runs untrusted changes.
- A matching SHA-256 is useful for comparing two inventories. It does not establish publisher identity, prove a binary is safe or replace a signed attestation.
