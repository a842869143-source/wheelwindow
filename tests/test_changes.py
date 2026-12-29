import json
import tempfile
import unittest
from dataclasses import replace
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

from test_engine import release, wheel
from test_io import invoke

from wheelwindow.changes import changes, format_changes
from wheelwindow.examples import sample
from wheelwindow.sources import json_text


class SameRelease(unittest.TestCase):
    def setUp(self):
        self.common = wheel(when=0)
        self.win = wheel("cp312-cp312-win_amd64", when=100)
        self.mac = wheel("cp312-cp312-macosx_12_0_arm64", when=200)

    def test_additions_without_coverage_changes(self):
        before = release(self.common)
        after = release(self.common, self.mac)
        result = changes(before, after)
        self.assertEqual((result["added"], result["removed"], result["changed"]), (1, 0, 0))
        self.assertEqual(result["rows"][0]["after"], self.mac.as_dict())
        self.assertIsNone(result["rows"][0]["before"])
        self.assertIn(self.mac.filename, format_changes(result, markdown=True))
        self.assertEqual(changes(after, before)["removed"], 1)

    def test_same_count_can_hide_different_files_and_metadata(self):
        other = replace(
            self.common,
            sha256="b" * 64,
            yanked=True,
            requires_python=">=3.11",
            uploaded=self.common.uploaded + timedelta(microseconds=1),
        )
        before, after = release(self.common, self.win), release(other, self.mac)
        result = changes(before, after)
        self.assertEqual((result["added"], result["removed"], result["changed"]), (1, 1, 1))
        changed = next(row for row in result["rows"] if row["kind"] == "changed")
        self.assertEqual(changed["fields"], ["sha256", "requires_python", "uploaded", "yanked"])
        self.assertIn("now yanked", format_changes(result))
        self.assertIn("now unyanked", format_changes(changes(after, before)))

    def test_unchanged_order_and_equivalent_version(self):
        before = release(self.win, self.mac)
        after = replace(release(self.mac, self.win), version="1.0")
        self.assertEqual(changes(before, after)["rows"], [])

    def test_reject_cross_version_or_dist(self):
        a = release(self.common)
        for b in [release(wheel()), release(wheel(v="2", when=1)), sample("pandas-2.2.3")]:
            with self.assertRaises(ValueError):
                changes(a, b)

    @patch("wheelwindow.sources.build_opener")
    def test_offline_and_exit_codes(self, opener):
        with tempfile.TemporaryDirectory() as d:
            before, after = Path(d) / "a.json", Path(d) / "b.json"
            before.write_text(json_text(release(self.common).as_dict()), encoding="utf-8")
            after.write_text(json_text(release(self.win, self.common).as_dict()), encoding="utf-8")
            code, text, _ = invoke("changes", before, after, "--offline", "--json", "-")
            self.assertEqual(code, 1)
            self.assertEqual(json.loads(text)["added"], 1)
            self.assertEqual(invoke("changes", before, before, "--offline")[0], 0)
            self.assertEqual(invoke("changes", before, after, "--markdown", after)[0], 2)
            self.assertEqual(invoke("changes", before, "pypi:model==1", "--offline")[0], 2)
            self.assertEqual(invoke("changes", "pypi:model==1", after)[0], 2)
            opener.assert_not_called()
