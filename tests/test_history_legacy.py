"""Old archive names in the public index must not invalidate unrelated releases."""

import unittest
from unittest.mock import patch

from wheelwindow.history import read_history
from wheelwindow.model import File, Release, timestamp
from wheelwindow.targets import BROWSER_PLATFORMS, DEFAULTS, PLATFORMS, parse_target


def row(filename):
    return {
        "filename": filename,
        "hashes": {"sha256": "a" * 64},
        "requires-python": None,
        "upload-time": "2026-12-01T00:00:00Z",
        "yanked": False,
    }


def read(project, data, *, versions=None, last=None):
    with patch("wheelwindow.history.fetch_index", return_value=data) as request:
        result = read_history([f"pypi:{project}"], offline=False, last=last, versions=versions)
        request.assert_called_once_with(project)
        return result


class ArchiveNames(unittest.TestCase):
    def test_legacy_sources_do_not_supply_evidence_for_a_different_version(self):
        # The second column is the actual spelling in PyPI's version list.
        for name, old, filename in (
            ("aiohttp", "2.0.6", "aiohttp-2.0.6-1.tar.gz"),
            ("autobahn", "0.8.4-2", "autobahn-0.8.4-2.zip"),
            ("debugpy", "1.4.2", "debugpy-1.4.2-1.zip"),
            ("pymupdf", "1.14.19", "PyMuPDF-1.14.19.post-2.tar.gz"),
            ("regex", "2013-02-16", "regex-2013-02-16.tar.gz"),
            ("selenium", "2.0-dev-9138", "selenium-2.0-dev-9138.tar.gz"),
            ("with-dash", "1.2", "With_Dash-1.2-7.tar.gz"),
        ):
            with self.subTest(filename=filename):
                wheel = name.replace("-", "_") + "-3.0-py3-none-any.whl"
                data = {"versions": [old, "3.0"], "files": [row(filename), row(wheel)]}
                for args in ({"last": 1}, {"versions": ["3.0"]}):
                    releases, skipped = read(name, data, **args)
                    self.assertEqual(skipped, 1)
                    self.assertEqual([r.version for r in releases], ["3.0"])
                    self.assertEqual([f.filename for f in releases[0].files], [wheel])
                if name != "regex":  # A dashed calendar date is not a PEP 440 version.
                    with self.assertRaisesRegex(ValueError, "ambiguous"):
                        read(name, data, versions=[old])

    def test_do_not_report_partial_or_silently_substitute_an_older_release(self):
        data = {
            "versions": ["1.0", "1.1"],
            "files": [row("model-1.0.tar.gz"), row("model-1.1-2.zip")],
        }
        with self.assertRaisesRegex(ValueError, "ambiguous"):
            read("model", data, last=1)
        data["files"].append(row("model-1.1-py3-none-any.whl"))
        with self.assertRaisesRegex(ValueError, "ambiguous"):
            read("model", data, versions=["1.1.0"])

    def test_explicit_post_release_does_not_taint_the_base_release(self):
        data = {
            "versions": ["0.8.4", "0.8.4-2"],
            "files": [row("autobahn-0.8.4.zip"), row("autobahn-0.8.4-2.zip")],
        }
        releases, skipped = read("autobahn", data, versions=["0.8.4"])
        self.assertEqual((len(releases[0].files), skipped), (1, 1))
        with self.assertRaisesRegex(ValueError, "ambiguous"):
            read("autobahn", data, versions=["0.8.4.post2"])

    def test_foreign_projects_and_unconfirmed_lookalikes_still_fail(self):
        for filename in (
            "else-1.0.zip",
            "else-1.0-2.tar.gz",
            "modelx-1.0-2.zip",
            "model-extra-1.0-2.zip",
            "model-2.0-2.zip",
            "model-1.0-dev-2.zip",
            "model-2013-02-16.tar.gz",
            "else-1.0-2-py3-none-any.whl",
        ):
            with (
                self.subTest(filename=filename),
                self.assertRaisesRegex(ValueError, "Unexpected package"),
            ):
                read(
                    "model",
                    {
                        "versions": ["1.0", "3.0"],
                        "files": [row(filename), row("model-3.0.tar.gz")],
                    },
                    last=1,
                )

    def test_no_relaxation_for_snapshots_or_absent_version_list(self):
        filename = "model-1.0-2.zip"
        with self.assertRaisesRegex(ValueError, "Unexpected package"):
            read("model", {"files": [row(filename), row("model-3.0.tar.gz")]}, last=1)
        for versions in (None, "1.0", [None]):
            with (
                self.subTest(versions=versions),
                self.assertRaisesRegex(ValueError, "Invalid index version list"),
            ):
                read("model", {"versions": versions, "files": [row(filename)]}, last=1)
        file = File(filename, "a" * 64, uploaded=timestamp("2020-01-01T00:00:00Z"))
        with self.assertRaisesRegex(ValueError, "Mixed packages"):
            Release("model", "1.0", "pypi", (file,))

    def test_numeric_suffix_of_the_project_name_still_belongs_to_the_project(self):
        data = {"versions": ["1"], "files": [row("Suite-1.2-1.tar.gz")]}
        releases, skipped = read("suite-1-2", data, last=1)
        self.assertEqual((releases[0].version, skipped), ("1", 0))


class BrowserTargets(unittest.TestCase):
    def test_optional_platforms_leave_the_standard_grid_unchanged(self):
        self.assertEqual((len(PLATFORMS), len(DEFAULTS)), (9, 81))
        self.assertEqual(len(BROWSER_PLATFORMS), len(set(BROWSER_PLATFORMS)))
        self.assertTrue(set(PLATFORMS).issubset(BROWSER_PLATFORMS))
        for system in (
            "macosx_10_15_x86_64",
            "macosx_14_0_arm64",
            "macosx_14_0_x86_64",
            "macosx_15_0_arm64",
            "manylinux_2_28_i686",
            "manylinux_2_35_x86_64",
            "manylinux_2_35_aarch64",
            "manylinux_2_39_x86_64",
            "manylinux_2_39_aarch64",
        ):
            with self.subTest(system=system):
                self.assertIn(system, BROWSER_PLATFORMS)
                self.assertNotIn("3.12@" + system, DEFAULTS)
                self.assertEqual(parse_target("3.12@" + system).ordered[0].platform, system)
