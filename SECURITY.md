# Security and privacy

## Reporting a concern

Use [GitHub private vulnerability reporting](https://github.com/a842869143-source/wheelwindow/security/advisories/new) for sensitive details if available. If that channel is unavailable, request a private contact using a minimal issue with no exploit details, credentials or private files. Never attach a real secret or an unredacted CI log. Use the current 0.2 series for fixes.

## Trust boundaries

- Treat release inputs and reports as data from their creator. A report can be edited. Recreate important checks from a trusted build receipt and the expected index.
- The CLI reads ZIP metadata and hashes files. Use a clean, read-only distribution directory with no concurrent writers. The tool is not a sandbox. Use disposable, unprivileged workers and resource limits for unfamiliar archives.
- Public queries use the PyPI release JSON API or the project Index API. This includes the optional storage estimate. Do not use `pypi:` or the hosted lookup for confidential project names. With local inputs, `--offline` refuses index queries.
- JSON reports and snapshots include filenames, project names, versions, hashes and compatibility data. A host profile can reveal platform and interpreter details. History reports may include host tags, filenames and exact timestamps. Review files before sharing. The tool does not intentionally include local absolute paths or credentials in report payloads. Errors printed by the OS can include paths.
- The hosted viewer reads imported files in the browser. Links copied from the public example matrix encode its project, version, target, language and cutoff. Local history reports copy plain text. The public lookup sends the selected name and versions directly to PyPI only on request. GitHub Pages serves the website. There are no analytics or third-party scripts.
- For an untrusted contributor's report prefer opening JSON in your own copy of the viewer. Treat arbitrary HTML attachments as executable content.
- The GitHub Action writes a job summary. Consider who can read logs and artifacts. Give jobs the minimum necessary permissions. Never grant publishing secrets to a job that runs untrusted changes.
- A matching SHA-256 is useful for comparing two inventories. It does not establish publisher identity, prove a binary is safe or replace a signed attestation.
