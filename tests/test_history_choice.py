import json
import re
import unittest

from test_engine import BASE_TIME, release, wheel

from wheelwindow.examples import sample
from wheelwindow.history import format_history, history
from wheelwindow.history_view import history_html
from wheelwindow.model import File
from wheelwindow.targets import targets

WIN = "3.12@win_amd64"
MAC = "3.12@macosx_11_0_arm64"


def snapshots(*rows):
    """Every version has a macOS wheel. Model Windows independently."""
    runs = []
    for version, delay in rows:
        files = [wheel("py3-none-macosx_11_0_arm64", v=version, when=0)]
        if delay is not None:
            files.append(
                wheel("py3-none-win_amd64", v=version, when=max(0, delay), yanked=delay < 0)
            )
        runs.append(release(*files))
    return runs


class HistoryChoice(unittest.TestCase):
    def setUp(self):
        self.machines = targets([WIN, MAC], [])

    def test_explicit_order_is_preserved_in_report_and_offline_matrix(self):
        versions = ["1.10", "1.9", "1!0", "1.10rc1", "1.10.post2", "1.10+abc", "1.10.dev1"]
        ordered = ["1.9", "1.10.dev1", "1.10rc1", "1.10", "1.10+abc", "1.10.post2", "1!0"]
        result = history(snapshots(*[(v, 0) for v in versions]), self.machines, after=0)
        self.assertEqual([r["version"] for r in result["rows"]], versions)
        self.assertEqual(result["version_choice"]["versions"], ordered)
        self.assertEqual(result["version_choice"]["common"]["latest"], "1!0")
        payload = re.search(r'id="payload">(.+?)</script>', history_html(result))
        project = json.loads(payload[1])["projects"]["model"]
        self.assertEqual(project["versions"], versions)
        self.assertEqual(project["version_order"], ordered)

    def test_missing_and_late_are_different_and_recovery_uses_the_full_snapshot(self):
        releases = snapshots(("1.10", None), ("1.12", 300.000001), ("1.9", 0), ("1.11", None))
        result = history(releases, self.machines, after=300)
        choice = result["version_choice"]
        self.assertEqual(choice["common"], {"latest": "1.9", "latest_all_uploads": "1.12"})
        self.assertEqual(choice["targets"][MAC]["latest"], "1.12")
        self.assertEqual(choice["targets"][WIN]["late"], ["1.12"])
        self.assertEqual(
            choice["targets"][WIN]["last_gap"],
            {
                "first": "1.10",
                "last": "1.11",
                "count": 2,
                "previous_match": "1.9",
                "recovered_at": "1.12",
            },
        )
        self.assertIn("Latest common file match in selection · +300s 1.9", format_history(result))
        self.assertIn("1.10 … 1.11 (2) → returned 1.12", format_history(result, markdown=True))
        later = history(releases, self.machines, after=301)["version_choice"]
        self.assertEqual(later["common"]["latest"], "1.12")
        self.assertEqual(later["targets"][WIN]["late"], [])
        self.assertEqual(later["targets"][WIN]["last_gap"], choice["targets"][WIN]["last_gap"])

    def test_last_gap_and_yank_do_not_merge_or_imply_recovery(self):
        releases = snapshots(("1", 0), ("2", None), ("3", -1), ("4", None), ("5", -1))
        releases.append(release(wheel(v="6", when=0, yanked=True)))
        result = history(releases, self.machines, after=300)["version_choice"]
        item = result["targets"][WIN]
        self.assertEqual(item["yanked"], ["3", "5", "6"])
        self.assertEqual(item["last_gap"]["count"], 1)
        self.assertEqual(item["last_gap"]["first"], "4")
        self.assertIsNone(item["last_gap"]["recovered_at"])
        self.assertEqual(result["targets"][MAC]["yanked"], ["6"])
        self.assertIsNone(result["targets"][MAC]["last_gap"])
        self.assertEqual(result["common"]["latest_all_uploads"], "1")

    def test_missing_throughout_and_first_appearance_are_not_regressions(self):
        releases = snapshots(("1", None), ("2", None))
        report = history(releases, self.machines, after=0)
        self.assertIn("Missing throughout", format_history(report))
        self.assertEqual(
            report["version_choice"]["common"], {"latest": None, "latest_all_uploads": None}
        )
        found = history(releases + snapshots(("3", 0)), self.machines, after=0)
        gap = found["version_choice"]["targets"][WIN]["last_gap"]
        self.assertIsNone(gap["previous_match"])
        self.assertEqual(gap["recovered_at"], "3")
        self.assertIn("first match 3", format_history(found))

    def test_common_match_respects_source_archive_and_partial_yank(self):
        releases = [
            release(
                wheel(v=v, when=0),
                File(f"model-{v}.tar.gz", "f" * 64, uploaded=BASE_TIME, yanked=v == "2"),
            )
            for v in ("1", "2")
        ]
        result = history(releases, self.machines, after=0, require_sdist=True)["version_choice"]
        self.assertEqual(result["common"]["latest"], "1")
        self.assertEqual(result["targets"][WIN]["latest"], "2")
        self.assertEqual(result["targets"]["sdist"]["yanked"], ["2"])
        self.assertIsNone(result["targets"]["sdist"]["last_gap"])

    def test_selected_nonconsecutive_cargo_releases_only(self):
        releases = [sample("cargo-xwin-" + v) for v in ("0.24.2", "0.23.1", "0.25.0")]
        choice = history(releases, self.machines, after=300)["version_choice"]
        self.assertEqual(choice["targets"][WIN]["last_gap"]["first"], "0.24.2")
        self.assertEqual(choice["targets"][WIN]["last_gap"]["recovered_at"], "0.25.0")
        self.assertNotIn("0.24.1", json.dumps(choice))
