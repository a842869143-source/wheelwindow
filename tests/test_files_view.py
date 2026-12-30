import base64
import hashlib
import json
import re
import unittest
from unittest.mock import patch

from test_channels import DIST, snapshot
from test_engine import release
from test_io import invoke

from wheelwindow.channels import reconcile
from wheelwindow.channels_view import html
from wheelwindow.examples import file_demo


def payload(page):
    return json.loads(
        page.split('<script type="application/json" id="payload">')[1].split("</script>")[0]
    )


class FileReports(unittest.TestCase):
    def test_demos_reproduce_public_observations_without_io(self):
        expected = {
            "files": (40, 30, 30, 0, False),
            "digest": (164, 164, 163, 1, False),
            "synced": (40, 40, 40, 0, True),
        }
        with patch("socket.create_connection", side_effect=AssertionError("network access")):
            for name, counts in expected.items():
                with self.subTest(name=name):
                    status, out, err = invoke("demo", name, "--json", "-")
                    self.assertEqual((status, err), (0, ""))
                    report = json.loads(out)
                    summary = report["summary"]
                    self.assertEqual(
                        (
                            report["github_files"],
                            report["pypi_files"],
                            summary["matched"],
                            summary["mismatch"],
                            summary["passed"],
                        ),
                        counts,
                    )
                    status, page, err = invoke("demo", name, "--html", "-")
                    self.assertEqual((status, err), (0, ""))
                    data = payload(page)
                    self.assertFalse(data["live"])
                    self.assertEqual(data["cases"]["report"]["result"], report)

    def test_report_has_an_exact_script_hash_and_no_api_client(self):
        github = snapshot(DIST)
        other = "notes<svg>&.txt"
        github["assets"].append({"name": other, "sha256": None})
        page = html(reconcile(release(DIST), github))
        self.assertNotIn(other, page)
        self.assertEqual(payload(page)["cases"]["report"]["result"]["ignored"], [other])
        self.assertIn("connect-src 'none'", page)
        self.assertNotIn("fetch(", page)
        self.assertNotIn("api.github.com", page)
        self.assertNotIn("<script src", page)
        (script,) = re.findall(r"<script>(.*?)</script>", page, re.DOTALL)
        digest = base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
        self.assertIn(f"script-src 'sha256-{digest}'", page)

    def test_all_keeps_every_matching_file_and_prioritizes_mismatches(self):
        rows = file_demo("digest")["rows"]
        equal = next(r["filename"] for r in rows if r["kind"] == "matched")
        different = next(r for r in rows if r["kind"] == "mismatch")
        self.assertEqual(different["filename"], "lxml-6.2.1-cp310-cp310-manylinux_2_28_i686.whl")
        for option in ((), ("--markdown", "-")):
            args = ("demo", "digest", *option)
            self.assertNotIn(equal, invoke(*args)[1])
            code, text, err = invoke(*args, "--all")
            self.assertEqual((code, err), (0, ""))
            self.assertLess(text.index(different["filename"]), text.index(equal))
            self.assertEqual(text.count("Matching SHA-256"), 163)
            for site in ("github", "pypi"):
                self.assertIn(different[site + "_sha256"], text)
