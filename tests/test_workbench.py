"""Cross-tool invariants for the CLI, offline reports and distribution samples."""

import base64
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from test_io import invoke

from wheelwindow import __version__, workbench
from wheelwindow.examples import footprint_demo, stack_demo

ROOT = Path(__file__).resolve().parents[1]


class WorkbenchTests(unittest.TestCase):
    def test_installed_demos_need_no_network_or_unrelated_inputs(self):
        for name, sample in [("stack", stack_demo), ("footprint", footprint_demo)]:
            with (
                self.subTest(tool=name),
                patch("socket.create_connection", side_effect=AssertionError("unexpected network")),
            ):
                code, out, err = invoke("demo", name, "--json", "-")
                self.assertEqual((code, err), (0, ""))
                self.assertEqual(json.loads(out), sample())
                code, html, err = invoke("demo", name, "--html", "-")
                self.assertEqual((code, err), (0, ""))
                data = json.loads(html.split('type="application/json">')[1].split("</script>")[0])
                self.assertEqual(
                    data,
                    {"version": __version__, "tool": name, "report": sample(), "hosted": False},
                )
                self.assertIn("connect-src 'none'", html)
                self.assertNotIn("fetch(", html)
                self.assertNotIn('standalone":[', html)
                self.assertNotIn("/*INPUTS*/", html)
                script = html.split("<script>")[1].split("</script>")[0]
                sha = base64.b64encode(hashlib.sha256(script.encode("utf8")).digest()).decode()
                self.assertIn(f"script-src 'sha256-{sha}'", html)
                self.assertEqual(
                    len(re.findall(r"\bid=\"[^\"]+\"", html)),
                    len(set(re.findall(r"\bid=\"[^\"]+\"", html))),
                )
                code, markdown, err = invoke("demo", name, "--markdown", "-")
                self.assertEqual((code, err), (0, ""))
                self.assertIn("hdbscan" if name == "stack" else "wheelwindow", markdown.lower())

    def test_script_delimiters_remain_text(self):
        report = footprint_demo()
        path = "</script><p>untrusted & file</p>"
        report["rows"][0]["path"] = path
        html = workbench.footprint_html(report)
        self.assertNotIn(path, html)
        self.assertEqual(html.count("</script>"), 2)
        data = json.loads(html.split('type="application/json">')[1].split("</script>")[0])
        self.assertEqual(data["report"]["rows"][0]["path"], path)

    def test_redirected_output_is_utf8_even_when_locale_is_legacy(self):
        env = dict(os.environ, PYTHONIOENCODING="cp1252", PYTHONPATH=str(ROOT / "src"))
        samples = ROOT / "src" / "wheelwindow" / "samples"
        commands = [
            (
                "history",
                *[str(samples / f"cargo-xwin-{v}.json") for v in ("0.23.1", "0.24.1", "0.25.0")],
                "--offline",
                "--target",
                "3.12@win_amd64",
            ),
            ("demo", "stack", "--html", "-"),
            ("demo", "footprint", "--markdown", "-"),
        ]
        for args in commands:
            with self.subTest(command=args[0:2]):
                run = subprocess.run(
                    [sys.executable, "-B", "-m", "wheelwindow", *args],
                    cwd=ROOT,
                    env=env,
                    capture_output=True,
                    check=False,
                )
                self.assertEqual(run.returncode, 0, run.stderr[:200])
                self.assertTrue(run.stdout.decode("utf-8").strip())

    def test_hard_link_cannot_turn_a_report_into_an_input_overwrite(self):
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "source.json"
            output = Path(folder) / "result.html"
            source.write_text("important", encoding="utf8")
            try:
                output.hardlink_to(source)
            except OSError as exc:
                self.skipTest(f"No hard link support: {exc}")
            code, _, err = invoke("demo", "stack", "--html", output)
            self.assertEqual(code, 2)
            self.assertIn("hard-linked", err)
            self.assertEqual(source.read_text(encoding="utf8"), "important")
