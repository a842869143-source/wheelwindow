"""Exercise the composite action without installing packages or querying a service."""

import io
import json
import os
import re
import stat
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import call, patch
from urllib.error import HTTPError
from zipfile import ZipFile

from test_engine import release, wheel

from scripts import action
from wheelwindow.channels import GITHUB_FORMAT
from wheelwindow.sources import json_text


def github(*files):
    return {
        "schema": GITHUB_FORMAT,
        "repository": "example/model",
        "tag": "v1",
        "release_id": 10,
        "assets": [{"name": item.filename, "sha256": item.sha256} for item in files],
    }


def missing_version():
    error = ValueError("PyPI HTTP 404")
    error.__cause__ = HTTPError("https://pypi.org/", 404, "Not found", {}, io.BytesIO())
    error.__cause__.close()
    return error


class ReleaseAction(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.output = self.root / "github-output"
        self.summary = self.root / "github-summary"
        self.win = wheel("cp312-cp312-win_amd64", when=1)
        self.mac = wheel("cp312-cp312-macosx_11_0_arm64", when=0)
        self.source = self.save("release.json", release(self.win).as_dict())
        self.environment = {
            "RUNNER_TEMP": temp.name,
            "GITHUB_WORKSPACE": temp.name,
            "GITHUB_OUTPUT": str(self.output),
            "GITHUB_STEP_SUMMARY": str(self.summary),
            "WW_SOURCE": self.source,
            "WW_TARGETS": "3.12@win_amd64",
            "WW_OFFLINE": "true",
        }
        for key, target in (
            ("fetch", "wheelwindow.sources.fetch_pypi"),
            ("github", "wheelwindow.channels.fetch_github"),
            ("sleep", "scripts.action.time.sleep"),
            ("pip", "scripts.action.subprocess.run"),
        ):
            mocked = patch(target)
            setattr(self, key, mocked.start())
            self.addCleanup(mocked.stop)

    def save(self, name, body):
        path = self.root / name
        path.write_text(json_text(body), encoding="utf8")
        return str(path)

    def check(self, **settings):
        environment = {**self.environment, **{"WW_" + k.upper(): v for k, v in settings.items()}}
        self.output.write_text("", encoding="utf8")
        self.summary.write_text("", encoding="utf8")
        log = io.StringIO()
        with (
            patch.dict(os.environ, environment, clear=True),
            patch.object(sys, "path", sys.path.copy()),
            redirect_stdout(log),
        ):
            code = action.run()
        self.log = log.getvalue()
        self.markdown = self.summary.read_text(encoding="utf8")
        lines = self.output.read_text(encoding="utf8").splitlines()
        self.values = dict(line.split("=", 1) for line in lines)
        self.assertEqual(len(lines), len(self.values))
        return code

    def test_default_outputs_and_action_metadata(self):
        self.assertEqual(self.check(), 0)
        self.assertEqual(self.values["passed"], "true")
        self.assertEqual(self.values["attempts"], "1")
        self.assertNotIn("reconciled", self.values)
        for key in ("receipt", "report", "html"):
            self.assertTrue(Path(self.values[key]).is_file())
        self.pip.assert_not_called()
        self.github.assert_not_called()
        self.fetch.assert_not_called()
        self.sleep.assert_not_called()
        yaml = (action.ROOT / "action.yml").read_text(encoding="utf8")
        inputs, outputs = yaml.split("\noutputs:\n")
        inputs = inputs.partition("\ninputs:\n")[2]
        self.assertEqual(
            set(re.findall(r"^  ([\w-]+):", inputs, re.M)),
            set(re.findall(r"inputs\.([\w-]+)", outputs)),
        )
        self.assertFalse(any("inputs." in s for s in yaml.splitlines() if "run:" in s))

    def test_channel_failure_and_output_wiring(self):
        path = self.save("github.json", github(self.mac, replace(self.win, sha256="b" * 64)))
        self.assertEqual(self.check(github_snapshot=path), 1)
        self.assertEqual(self.values["check-passed"], "true")
        self.assertEqual(self.values["passed"], "false")
        self.assertEqual(self.values["reconciled"], "false")
        self.assertEqual(self.values["github-only"], "1")
        self.assertEqual(self.values["mismatch"], "1")
        self.assertEqual(self.values["differences"], "0")
        self.assertIn("### WheelWindow · FAIL", self.markdown)
        self.assertIn("Different SHA-256", self.markdown)
        self.assertIn(self.mac.filename, self.markdown)
        self.assertIn("::error::", self.log)
        for key in ("github-receipt", "reconciliation"):
            data = json.loads(Path(self.values[key]).read_text(encoding="utf8"))
            self.assertEqual(data["repository"], "example/model")
        page = Path(self.values["reconciliation-html"]).read_text(encoding="utf8")
        self.assertIn("connect-src 'none'", page)
        self.assertIn(self.mac.filename, page)
        self.assertNotIn("fetch(", page)
        yaml = (action.ROOT / "action.yml").read_text(encoding="utf8")
        new_outputs = {"blocked", "complete", "archive-bytes", "unpacked-bytes", "growth-bytes"}
        self.assertEqual(
            set(self.values) | new_outputs, set(re.findall(r"steps.check.outputs\.([\w-]+)", yaml))
        )
        self.assertEqual(self.check(github_snapshot=path, mode="warn"), 0)
        self.assertEqual(self.values["passed"], "false")
        self.assertIn("::warning::", self.log)
        self.assertIn("Advisory", self.markdown)
        self.github.assert_not_called()

    def test_github_exception_is_exact_and_cannot_override_coverage(self):
        path = self.save("github.json", github(self.win, self.mac))
        kwargs = {"github_snapshot": path, "allow_github_only": "\n" + self.mac.filename + "\n"}
        self.assertEqual(self.check(targets="", **kwargs), 0)
        self.assertEqual(self.values["allowed"], "1")
        self.assertEqual(self.values["github-only"], "1")
        self.assertEqual(self.values["passed"], "true")
        self.assertEqual(self.check(targets="3.12@macosx_11_0_arm64", **kwargs), 1)
        self.assertEqual(self.values["reconciled"], "true")
        self.assertEqual(self.values["check-passed"], "false")
        self.assertEqual(self.values["missing"], "1")
        for invalid in ("*.whl", self.win.filename, (self.mac.filename + "\n") * 2):
            with self.assertRaises(ValueError):
                self.check(github_snapshot=path, allow_github_only=invalid, mode="warn")

    def test_invalid_inputs_never_trigger_wait_or_network(self):
        ref = {"github_repository": "example/model", "github_tag": "v1"}
        wait = {"source": "pypi:model==1", "offline": "false", "wait_seconds": "1"}
        for kwargs in (
            {"github_repository": "example/model"},
            {"github_tag": "v1"},
            ref,
            {**ref, "offline": "false", "github_snapshot": "local.json"},
            {"github_snapshot": "local.json", "after": "0"},
            {"allow_github_only": self.win.filename},
            {"wait_seconds": "1"},
            {"targets": ""},
            {"policy": "##[warning] invalid"},
            {"after": "::warning::invalid"},
            {**wait, "after": "0"},
            {**wait, "targets": "--help"},
            {**wait, "policy": "preserve"},
            *({"wait_seconds": value} for value in ("-1", "60.0", "301", "NaN", "1\n2")),
        ):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                self.check(mode="warn", **kwargs)
        self.fetch.assert_not_called()
        self.github.assert_not_called()
        self.sleep.assert_not_called()

    def test_one_reference_across_version_404_partial_and_complete_uploads(self):
        build = release(replace(self.win, uploaded=None), replace(self.mac, uploaded=None))
        self.fetch.side_effect = [missing_version(), release(self.mac), release(self.mac, self.win)]
        self.github.return_value = github(self.mac, self.win)
        code = self.check(
            source="pypi:from-build",
            built=self.save("build.json", build.as_dict()),
            offline="false",
            github_repository="example/model",
            github_tag="v1",
            wait_seconds="60",
        )
        self.assertEqual(code, 0)
        self.fetch.assert_has_calls([call("model==1")] * 3)
        self.github.assert_called_once_with("example/model", "v1")
        self.assertEqual(self.sleep.call_args_list, [call(5), call(10)])
        self.assertEqual(self.values["passed"], "true")
        self.assertEqual(self.values["attempts"], "3")
        self.assertIn("3 attempts", self.markdown)
        self.pip.assert_called_once()
        self.assertIn("--require-hashes", self.pip.call_args.args[0])

    def test_bad_github_reference_stops_before_waiting_for_a_version(self):
        self.fetch.side_effect = missing_version()
        for snapshot, allowed in (
            ({}, ""),
            (github(wheel(v="2")), ""),
            (github(self.win), "*.whl"),
            (github(self.win), self.mac.filename),
            (github(self.win), (self.win.filename + "\n") * 2),
        ):
            with self.subTest(allowed=allowed), self.assertRaises(ValueError):
                self.check(
                    source="pypi:model==1",
                    offline="false",
                    github_snapshot=self.save("gh.json", snapshot),
                    allow_github_only=allowed,
                    wait_seconds="60",
                )
        self.fetch.assert_not_called()
        self.sleep.assert_not_called()

    def test_bounded_wait_for_github_only_file_and_no_wait_by_default(self):
        self.fetch.return_value = release(self.win)
        self.github.return_value = github(self.mac, self.win)
        args = {
            "source": "pypi:model==1",
            "offline": "false",
            "github_repository": "example/model",
            "github_tag": "v1",
        }
        self.assertEqual(self.check(**args), 1)
        self.sleep.assert_not_called()
        with patch("scripts.action.time.monotonic", return_value=0):
            self.assertEqual(self.check(**args, wait_seconds="17"), 1)
        self.assertEqual(self.sleep.call_args_list, [call(5), call(10), call(2)])
        self.assertEqual(self.values["attempts"], "4")
        self.assertEqual(self.values["github-only"], "1")

    def test_wait_freezes_the_baseline_and_targets_file(self):
        path = self.root / "targets.txt"
        path.write_text("# wheelwindow-project: model\n3.12@win_amd64\n", encoding="utf8")
        self.sleep.side_effect = lambda _: path.write_text("3.14@win32", encoding="utf8")
        self.fetch.side_effect = [
            release(wheel("cp312-cp312-win_amd64", v="0", when=0)),
            release(self.mac),
            release(self.win),
        ]
        code = self.check(
            source="pypi:model==1",
            base="pypi:model==0",
            wait_seconds="60",
            offline="false",
            targets="",
            list=str(path),
        )
        self.assertEqual(code, 0)
        self.assertEqual(
            self.fetch.call_args_list, [call("model==0"), call("model==1"), call("model==1")]
        )
        self.assertEqual(self.values["attempts"], "2")
        self.assertEqual(self.values["lost"], "0")

    def test_any_can_recover_when_one_interpreter_stays_excluded(self):
        first = wheel("cp313-cp313-win_amd64", spec=">=3.13.1", when=0)
        later = wheel("cp314-cp314-win_amd64", spec=">=3.13.1", when=1)
        build = release(replace(first, uploaded=None), replace(later, uploaded=None))
        for options in (
            {"targets": "", "built": self.save("build.json", build.as_dict())},
            {"targets": "3.13@win_amd64\n3.14@win_amd64", "policy": "any"},
        ):
            self.fetch.side_effect = [release(first), release(first, later)]
            code = self.check(source="pypi:model==1", offline="false", wait_seconds="60", **options)
            self.assertEqual(code, 0)
            self.assertEqual(self.values["attempts"], "2")

    def test_skip_wait_if_fixed_inventories_cannot_be_satisfied_by_uploading_more(self):
        self.fetch.return_value = release(self.win)
        build = release(replace(self.win, uploaded=None))
        partial = release(*build.files, replace(self.mac, uploaded=None))
        both = self.save("two.json", partial.as_dict())
        conflict = github(self.win, replace(self.mac, sha256="b" * 64))
        for options in (
            {"built": self.save("one.json", build.as_dict())},
            {"github_snapshot": self.save("one-gh.json", github(self.win))},
            {"built": both},
            {
                "built": both,
                "github_snapshot": self.save("conflict.json", conflict),
                "targets": "3.12@win_amd64",
            },
        ):
            code = self.check(
                source="pypi:model==1",
                offline="false",
                wait_seconds="60",
                **{"targets": "3.12@win_arm64", **options},
            )
            self.assertEqual(code, 1)
            self.assertEqual(self.values["attempts"], "1")
        self.sleep.assert_not_called()

    def test_request_time_counts_against_wait_window(self):
        self.fetch.return_value = release(self.mac)
        with patch("scripts.action.time.monotonic", side_effect=[10, 45]):
            code = self.check(source="pypi:model==1", offline="false", wait_seconds="30")
        self.assertEqual(code, 1)
        self.assertEqual(self.values["attempts"], "1")
        self.sleep.assert_not_called()

    def test_skip_wait_for_nonrecoverable_results_and_baseline_404(self):
        args = {"source": "pypi:model==1", "offline": "false", "wait_seconds": "60"}
        self.fetch.return_value = release(self.win)
        for ref in (github(replace(self.win, sha256="b" * 64)), github(self.mac)):
            self.assertEqual(self.check(**args, github_snapshot=self.save("gh.json", ref)), 1)
        for bad in (replace(self.win, yanked=True), replace(self.win, requires_python=">=3.13")):
            self.fetch.return_value = release(bad)
            self.assertEqual(self.check(**args), 1)
        self.fetch.side_effect = missing_version()
        with self.assertRaisesRegex(ValueError, "404"):
            self.check(**args, base="pypi:model==0")
        self.fetch.side_effect = ValueError("malformed metadata")
        with self.assertRaisesRegex(ValueError, "malformed"):
            self.check(**args, mode="warn")
        self.sleep.assert_not_called()

    def test_missing_release_at_deadline_stays_an_operational_error_in_warn_mode(self):
        self.fetch.side_effect = missing_version()
        with (
            patch("scripts.action.time.monotonic", return_value=0),
            self.assertRaisesRegex(ValueError, "404"),
        ):
            self.check(source="pypi:model==1", offline="false", wait_seconds="2", mode="warn")
        self.sleep.assert_called_once_with(2)
        self.assertEqual(self.fetch.call_count, 2)
        self.assertFalse(self.output.read_text(encoding="utf8"))

    def test_stack_summary_exports_an_offline_replay_even_on_policy_failure(self):
        targets = self.root / "targets.txt"
        targets.write_text("3.12@macosx_12_0_arm64", encoding="utf8")
        code = self.check(command="stack", source="release.json", list="targets.txt")
        self.assertEqual(code, 1)
        self.assertEqual(self.values["passed"], "false")
        self.assertEqual(self.values["check-passed"], "false")
        for key in ("blocked", "missing", "complete", "attempts"):
            self.assertEqual(self.values[key], "1")
        self.assertIn("::error::", self.log)
        self.assertIn("1/2 targets complete", self.markdown)
        self.assertIn("model==1", self.markdown)
        self.assertNotIn("lost", self.values)
        self.assertNotIn("archive-bytes", self.values)
        receipt = Path(self.values["receipt"])
        saved = json.loads(receipt.read_text(encoding="utf8"))
        self.assertEqual(saved["schema"], "wheelwindow.stack-bundle/v1")
        self.assertEqual(saved["releases"], [release(self.win).as_dict()])
        self.assertIn("connect-src 'none'", Path(self.values["html"]).read_text("utf8"))
        self.assertEqual(self.check(command="stack", source=str(receipt)), 0)
        self.assertEqual(self.values["passed"], "true")
        self.assertEqual(self.values["blocked"], "0")
        self.assertEqual(
            self.check(command="stack", mode="warn", source=str(receipt), list="targets.txt"), 0
        )
        self.assertEqual(self.values["passed"], "false")
        self.assertIn("Advisory", self.markdown)
        self.assertIn("::warning::", self.log)
        self.fetch.assert_not_called()
        self.pip.assert_not_called()
        self.github.assert_not_called()

    def test_workbench_summary_stays_under_the_runner_limit_with_multibyte_paths(self):
        report = "### Title\n\n" + ("- 文件名\n" * 150_000)
        result = action.job_summary(report, "warn")
        self.assertLessEqual(len(result.encode("utf8")), 1024**2)
        self.assertIn("Summary shortened", result)
        self.assertIn("Advisory", result)

    def test_linked_parent_is_rejected_before_opening_the_child(self):
        env = {**self.environment, "WW_SOURCE": "linked/private.txt"}
        with (
            patch.dict(os.environ, env, clear=True),
            patch.object(
                Path, "lstat", return_value=SimpleNamespace(st_mode=stat.S_IFLNK)
            ) as probe,
            self.assertRaisesRegex(ValueError, "Linked"),
        ):
            action.input_file("SOURCE")
        probe.assert_called_once()

    def test_stack_pins_are_sent_only_with_explicit_consent(self):
        pins = self.root / "public list.txt"
        pins.write_text("MODEL==1  # local note\nmodel==1.0", "utf8")
        args = {"command": "stack", "source": pins.name}
        with self.assertRaisesRegex(ValueError, "public pins"):
            self.check(**args, offline="false")
        self.pip.assert_called_once()
        self.fetch.assert_not_called()
        with self.assertRaisesRegex(ValueError, "offline"):
            self.check(**args, pypi="true")
        self.fetch.assert_not_called()
        self.fetch.return_value = release(self.win)
        self.assertEqual(self.check(**args, pypi="true", offline="false"), 0)
        self.fetch.assert_called_once_with("model==1")
        self.assertNotIn("local note", self.markdown)
        self.assertNotIn("local note", Path(self.values["receipt"]).read_text("utf8"))
        self.assertNotIn(self.root.name, self.markdown)
        self.github.assert_not_called()

    def test_new_commands_reject_unrelated_controls_and_path_escapes(self):
        for command, options in (
            ("other", {}),
            ("check", {"pypi": "true"}),
            ("check", {"max_growth": "10"}),
            ("footprint", {"pypi": "true"}),
            ("footprint", {"max_growth": "0"}),
            ("footprint", {"targets": "3.12@win32"}),
            ("footprint", {"github_snapshot": self.source}),
            ("footprint", {"base": "../other.whl"}),
            ("stack", {"base": self.source}),
            ("stack", {"file_limit": "100MiB"}),
            ("stack", {"wait_seconds": "1"}),
            ("stack", {"github_repository": "sample/model", "github_tag": "v1"}),
            ("stack", {"built": self.source}),
            ("stack", {"require_sdist": "true"}),
            ("stack", {"policy": "any"}),
            ("stack", {"list": "../outside.txt"}),
            ("stack", {"source": "pypi:model==1"}),
            ("stack", {"source": "https://example.invalid/bundle.json"}),
            ("stack", {"source": "//remote.example/input"}),
            ("stack", {"source": self.source + "\nRUNNER_TEMP=unexpected"}),
            ("stack", {"source": str(action.ROOT / "action.yml")}),
            ("stack", {"source": str(self.root)}),
        ):
            settings = {"command": command, "offline": "false", "targets": "", **options}
            with self.subTest(settings=settings), self.assertRaises(ValueError):
                self.check(mode="warn", **settings)
        self.pip.assert_not_called()
        self.fetch.assert_not_called()
        self.github.assert_not_called()
        self.sleep.assert_not_called()
        self.assertFalse(self.output.read_text(encoding="utf8"))

    def make_wheel(self, version, content):
        root = f"model-{version}.dist-info"
        path = self.root / f"model-{version}-py3-none-any.whl"
        with ZipFile(path, "w") as wheel_file:
            wheel_file.writestr(f"{root}/METADATA", f"Name: model\nVersion: {version}\n")
            wheel_file.writestr(f"{root}/WHEEL", "Wheel-Version: 1.0\nTag: py3-none-any\n")
            wheel_file.writestr(f"{root}/RECORD", "")
            wheel_file.writestr("model/module.py", content)
        return path

    def test_footprint_counts_and_budget_decision(self):
        old = self.make_wheel("1", b"x")
        new = self.make_wheel("2", b"private code")
        args = {"command": "footprint", "source": new.name, "targets": ""}
        self.assertEqual(self.check(**args, file_limit="1MiB"), 0)
        self.assertEqual(self.values["passed"], "true")
        self.assertEqual(self.values["archive-bytes"], str(new.stat().st_size))
        self.assertNotIn("receipt", self.values)
        self.assertNotIn("growth-bytes", self.values)
        self.assertNotIn("missing", self.values)
        self.assertIn("connect-src 'none'", Path(self.values["html"]).read_text("utf8"))
        self.assertEqual(self.check(**args, base=old.name, max_growth="0"), 1)
        self.assertEqual(self.values["passed"], "false")
        self.assertEqual(self.values["growth-bytes"], str(new.stat().st_size - old.stat().st_size))
        self.assertIn("max-growth", self.markdown)
        report = json.loads(Path(self.values["report"]).read_text("utf8"))
        self.assertEqual(report["schema"], "wheelwindow.footprint/v1")
        self.assertEqual(self.values["unpacked-bytes"], str(report["candidate"]["unpacked"]))
        self.assertNotIn("private code", self.markdown + self.log + str(report))
        self.assertEqual(self.check(**args, mode="warn", file_limit="1"), 0)
        self.assertEqual(self.values["passed"], "false")
        self.assertIn("::warning::", self.log)
        with self.assertRaises(ValueError):
            self.check(**args, mode="warn", file_limit="invalid")
        self.fetch.assert_not_called()
        self.pip.assert_not_called()
        self.github.assert_not_called()
