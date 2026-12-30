import gzip
import io
import json
import tempfile
import unittest
from dataclasses import replace
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

from test_engine import BASE_TIME, release, wheel
from test_io import invoke

from wheelwindow.budget import assess, byte_count
from wheelwindow.engine import Options, check, match
from wheelwindow.examples import sample
from wheelwindow.history import format_history, history, read_history
from wheelwindow.history_view import history_html, matrix
from wheelwindow.model import File, Release
from wheelwindow.plan import plan
from wheelwindow.sources import fetch_index, json_text
from wheelwindow.targets import discover, parse_target, targets


def entries(text):
    return [line for line in text.splitlines() if not line.startswith("#")]


class SupportPlan(unittest.TestCase):
    def test_extra_architecture_floors_and_aliases(self):
        for arch in ("armv7l", "s390x", "ppc64le", "ppc64", "riscv64", "loongarch64", "i686"):
            with self.subTest(arch=arch):
                label = "3.12@manylinux_2_17_" + arch
                ref = release(wheel("cp312-cp312-manylinux_2_17_" + arch))
                self.assertIn(label, [t.label for t in discover(ref)])
                self.assertEqual(entries(plan(ref, [])), [label])
                self.assertNotEqual(
                    match(ref, parse_target("3.12@manylinux_2_28_aarch64"), False)["status"],
                    "ready",
                )
                self.assertNotEqual(
                    match(ref, parse_target("3.12@musllinux_1_2_" + arch), False)["status"], "ready"
                )
        ref = release(wheel("py3-none-manylinux1_i686"))
        self.assertEqual(entries(plan(ref, ["3.12"])), ["3.12@manylinux_2_5_i686"])
        with self.assertRaises(ValueError):
            parse_target("3.13@manylinux_2_5_s390x")

    def test_narrowing_removes_only_redundant_floors(self):
        release_a = release(
            wheel("cp310-abi3-macosx_10_12_universal2"),
            wheel("cp310-abi3-manylinux2014_x86_64"),
            wheel("cp310-abi3-musllinux_1_2_x86_64"),
        )
        selected = entries(plan(release_a, ["3.12"]))
        self.assertEqual(
            set(selected),
            {
                "3.12@macosx_10_12_x86_64",
                "3.12@macosx_11_0_arm64",
                "3.12@manylinux_2_17_x86_64",
                "3.12@musllinux_1_2_x86_64",
            },
        )
        self.assertTrue(check(release_a, targets(selected, []))["summary"]["passed"])

    def test_no_silent_empty_minor_or_yanked_reference(self):
        for versions in (["3.9"], ["3.14t"], ["3.9", "3.12"], ["3.12", "3.12"], ["3.90"]):
            with self.subTest(versions=versions), self.assertRaises(ValueError):
                plan(release(wheel("cp312-cp312-win32")), versions)
        with self.assertRaises(ValueError):
            plan(release(wheel(when=0, yanked=True)), [])
        self.assertTrue(entries(plan(release(wheel()), ["3.9"])))

    def test_fixed_reference_catches_the_second_omission(self):
        good, one, two, restored = [
            sample("cargo-xwin-" + v) for v in ("0.23.1", "0.24.1", "0.24.2", "0.25.0")
        ]
        machines = targets(entries(plan(good, ["3.12"])), [])
        self.assertEqual(len(machines), 8)
        self.assertTrue(
            check(two, discover(one), base=one, options=Options("preserve"))["summary"]["passed"]
        )
        results = history([good, one, two, restored], machines, after=300)
        self.assertEqual([r["state"] for r in results["rows"]], ["ready", "gap", "gap", "ready"])
        self.assertEqual([r["ready_at_cutoff"] for r in results["rows"]], [8, 5, 5, 8])
        self.assertEqual(
            set(results["rows"][2]["missing"]),
            {"3.12@win32", "3.12@win_amd64", "3.12@manylinux_2_17_armv7l"},
        )

    def test_bound_plan_and_output_protection(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "input.json"
            path.write_text(json_text(sample("cargo-xwin-0.23.1").as_dict()), encoding="utf8")
            out = Path(td) / "targets.txt"
            self.assertEqual(invoke("plan", path, "--python", "3.12", "--offline", "-o", out)[0], 0)
            self.assertEqual(invoke("plan", path, "-o", path)[0], 2)
            self.assertEqual(invoke("history", path, "--targets", out, "--json", path)[0], 2)
            code, text, _ = invoke("history", path, "--offline", "--targets", out, "--json", "-")
            self.assertEqual(code, 0)
            self.assertEqual(json.loads(text)["requirements"], 8)
            other = Path(td) / "other.json"
            other.write_text(json_text(sample("pandas-2.2.3").as_dict()), encoding="utf8")
            for kind in ("check", "history"):
                self.assertEqual(invoke(kind, other, "--targets", out)[0], 2)

    def test_advisory_ignores_order_and_respects_build_tag_and_time(self):
        first = wheel("cp312-cp312-manylinux2014_aarch64.manylinux_2_17_aarch64", when=0)
        second = wheel("cp312-cp312-manylinux_2_17_aarch64.manylinux2014_aarch64", when=1, sha="b")
        selected = [parse_target("3.12@manylinux_2_17_aarch64")]
        report = check(release(first, second), selected)
        self.assertTrue(report["summary"]["passed"])
        self.assertEqual(
            report["equivalent_tags"],
            [{"filenames": [first.filename, second.filename], "same_digest": False}],
        )
        for other in (
            replace(second, yanked=True),
            replace(second, requires_python=">=3.10"),
            replace(second, filename=second.filename.replace("1-cp", "1-2-cp")),
        ):
            self.assertFalse(check(release(first, other), selected)["equivalent_tags"])
        self.assertFalse(
            check(release(first, second), selected, options=Options(after=0))["equivalent_tags"]
        )


class Histories(unittest.TestCase):
    def test_offline_matrix_tracks_first_uploads_and_never_loads_remote_content(self):
        releases = [sample("cargo-xwin-" + v) for v in ("0.22.0", "0.24.2", "0.25.0")]
        result = history(releases, [parse_target("3.12@win_amd64")], after=15, require_sdist=True)
        view = matrix(result)
        self.assertEqual(view["targets"], ["3.12@win_amd64", "sdist"])
        cells = [r["cells"] for r in view["releases"].values()]
        self.assertTrue(cells[0][0][0].endswith("win_amd64.whl"))
        self.assertEqual(cells[1], [[None, "platform"], [None, "missing-sdist"]])
        self.assertEqual(cells[2][0][0], "cargo_xwin-0.25.0-py3-none-win_amd64.whl")
        page = history_html(result)
        self.assertIn("connect-src 'none'", page)
        self.assertIn("font-src 'none'", page)
        self.assertIn("data:image/webp;base64,", page)
        self.assertNotIn('src="https:', page)
        self.assertNotIn("fetch(", page)
        self.assertNotIn("og:image", page)
        self.assertIn('"after":15', page)
        result["project"] = "</script><script>throw 0</script>"
        self.assertNotIn(result["project"], history_html(result))

    def test_one_source_archive_counts_at_first_eligible_timestamp(self):
        demo = sample("pandas-2.2.3")
        result = history([demo], [parse_target("3.12@win_amd64")], after=0, require_sdist=True)
        source = matrix(result)["releases"]["2.2.3"]["cells"][1]
        self.assertTrue(source[0].endswith(".tar.gz"))
        self.assertTrue(source[1].endswith("Z"))

    def setUp(self):
        self.selected = targets(["3.12@win_amd64"], [])
        self.win = wheel("cp312-cp312-win_amd64", when=300)
        self.mac = wheel("cp312-cp312-macosx_11_0_arm64", when=0)
        self.sdist = File("model-1.tar.gz", "1" * 64, uploaded=BASE_TIME + timedelta(seconds=301))
        self.all = release(self.mac, self.win, self.sdist)

    def test_exact_boundary_and_completion_ignore_unrequested_late_files(self):
        row = history([self.all], self.selected, after=300)["rows"][0]
        self.assertEqual(
            (row["state"], row["complete_seconds"], row["files_at_cutoff"]), ("ready", 300, 2)
        )
        row = history([self.all], self.selected, after=300, require_sdist=True)["rows"][0]
        self.assertEqual(
            (row["state"], row["complete_seconds"], row["later"]),
            ("late", 301, {"sdist": self.sdist.filename}),
        )
        result = history([self.all], self.selected, after=299)
        self.assertIn("00:05:00", format_history(result, markdown=True))
        self.assertEqual(result["rows"][0]["ready_at_cutoff"], 0)

    def test_wait_milestones_use_ceil_and_group_ties_even_at_zero(self):
        def pair(v, delay):
            return release(
                wheel("cp312-cp312-macosx_11_0_arm64", v=v, when=0),
                wheel("cp312-cp312-win_amd64", v=v, when=delay),
            )

        releases = [pair("1", 300.000001), pair("2", 0), pair("3", 301)]
        result = history(releases, self.selected, after=300)
        window = result["readiness"]
        self.assertEqual((window["ready"], window["late"]), (1, 2))
        self.assertEqual(
            window["milestones"],
            [
                {"after": 0, "versions": ["2"], "complete": 1},
                {"after": 301, "versions": ["1", "3"], "complete": 3},
            ],
        )
        self.assertIn("--after 301", format_history(result, markdown=True))
        later = history(releases, self.selected, after=301)
        self.assertEqual(later["readiness"]["ready"], 3)
        self.assertNotIn("Next whole-second", format_history(later))

    def test_recurring_gaps_exclude_delays_and_withdrawn_matches(self):
        def mac(v):
            return wheel("cp312-cp312-macosx_11_0_arm64", v=v, when=0)

        releases = [
            release(self.mac, self.win),
            release(mac("2")),
            release(wheel(when=0, v="3", yanked=True)),
            release(mac("4"), wheel(when=4, v="4", yanked=True)),
            release(mac("5")),
        ]
        result = history(releases, self.selected, after=0)
        window = result["readiness"]
        self.assertEqual(window["recurring_gaps"], {"3.12@win_amd64": ["2", "5"]})
        self.assertEqual(
            (window["ready"], window["late"], window["gap"], window["yanked"]), (0, 1, 3, 1)
        )
        self.assertIn("3.12@win_amd64 · 2, 5", format_history(result))

    def test_historical_wait_keeps_last_fraction_of_a_second(self):
        versions = ("0.22.0", "0.23.0", "0.23.1", "0.24.1", "0.24.2", "0.25.0")
        releases = [sample("cargo-xwin-" + v) for v in versions]
        machines = targets(entries(plan(releases[2], ["3.12"])), [])
        result = history(releases, machines, after=2702)
        self.assertEqual(result["readiness"]["ready"], 2)
        self.assertEqual(result["readiness"]["milestones"][-1]["after"], 2703)
        later = history(releases, machines, after=2703)
        self.assertEqual(later["readiness"]["ready"], 3)
        self.assertEqual(later["readiness"]["gap"], 3)

    def test_missing_and_yanked(self):
        a = release(self.win)
        b = release(wheel(when=1, yanked=True, v="2"))
        result = history([a, b], self.selected, after=0, require_sdist=True)
        self.assertEqual([r["state"] for r in result["rows"]], ["gap", "yanked"])
        self.assertEqual(result["rows"][0]["missing"], {"sdist": "missing-sdist"})
        self.assertIsNone(result["rows"][0]["complete_seconds"])
        self.assertIn("currently yanked", format_history(result))

    def test_invalid_inputs_and_offline(self):
        for releases in (
            [self.all, self.all],
            [self.all, sample("pandas-2.2.3")],
            [release(wheel())],
        ):
            with self.assertRaises(ValueError):
                history(releases, self.selected, after=1)
        with patch("wheelwindow.sources.build_opener") as opener:
            for args in (
                ["pypi:model", "--offline"],
                ["pypi:model", "--last", "0"],
                ["pypi:model", "--versions", "1", "1.0"],
                ["pypi:model==1", "--offline"],
            ):
                self.assertEqual(invoke("history", *args, "--target", "3.12@win32")[0], 2)
            self.assertEqual(invoke("history", "pypi:model")[0], 2)
            opener.assert_not_called()

    def payload(self):
        rows = []
        for v in ("1.9", "1.10", "1.11rc1", "1.0", "1.11"):
            rows.append(
                {
                    "filename": f"model-{v}-py3-none-any.whl",
                    "requires-python": ">=3.12",
                    "upload-time": "2026-01-01T00:00:00Z",
                    "yanked": "" if v == "1.11" else False,
                    "hashes": {"sha256": "a" * 64},
                }
            )
        return {"name": "model", "files": rows + [{"filename": "old.egg"}]}

    def test_one_index_request_pep440_selection_and_yank_reasons(self):
        with patch("wheelwindow.sources.build_opener") as client:
            handle = client.return_value.open
            response = handle.return_value.__enter__.return_value
            response.status = 200
            response.read.return_value = json.dumps(self.payload()).encode()
            got, skipped = read_history(["pypi:Model"], offline=False, last=2, versions=None)
            self.assertEqual(handle.call_count, 1)
            request = handle.call_args.args[0]
            self.assertEqual(request.full_url, "https://pypi.org/simple/model/")
            self.assertEqual(request.get_header("Accept"), "application/vnd.pypi.simple.v1+json")
            self.assertEqual([r.version for r in got], ["1.10", "1.11"])
            self.assertEqual(skipped, 1)
            self.assertTrue(got[-1].files[0].yanked)
            self.assertEqual(fetch_index("model")["name"], "model")
            with self.assertRaises(ValueError):
                fetch_index("wrong")

    def test_compressed_index(self):
        with patch("wheelwindow.sources.build_opener") as client:
            body = io.BytesIO(gzip.compress(json.dumps(self.payload()).encode()))
            body.status = 200
            body.headers = {"Content-Encoding": "gzip"}
            client.return_value.open.return_value.__enter__.return_value = body
            got, _ = read_history(
                ["pypi:model"], offline=False, last=None, versions=["1.11rc1", "1.0"]
            )
            self.assertEqual([r.version for r in got], ["1.11rc1", "1.0"])

    def test_missing_requested_version_fails(self):
        with (
            patch("wheelwindow.history.fetch_index", return_value=self.payload()),
            self.assertRaises(ValueError),
        ):
            read_history(["pypi:model"], offline=False, last=None, versions=["1.1"])


class Budget(unittest.TestCase):
    def setUp(self):
        self.a = replace(wheel(), size=110)
        self.b = File("model-1.tar.gz", "c" * 64, size=90)
        self.build = release(self.a, self.b)
        self.data = {
            "files": [
                {"filename": self.a.filename, "hashes": {"sha256": self.a.sha256}, "size": 110},
                {"filename": "model-0.1.egg", "yanked": True, "size": 21},
            ]
        }

    def test_bytes_and_validation(self):
        self.assertEqual(byte_count("2GB"), 2000000000)
        self.assertEqual(byte_count("2GiB"), 2 * 1024**3)
        for label in (
            "",
            "0",
            "-2",
            "100M",
            "2.5GB",
            "-1B",
            "3.124e9",
            "1Gi",
            "3g",
            "1" + "0" * 20,
        ):
            with self.subTest(label=label), self.assertRaises(ValueError):
                byte_count(label)
        for n in (False, -2, "4", 0, 2**53):
            with self.assertRaises(ValueError):
                replace(self.a, size=n)
        self.assertEqual(Release.from_dict(self.build.as_dict()), self.build)

    def test_budget_inclusive_and_structured_failure(self):
        with tempfile.TemporaryDirectory() as td:
            path = Path(td) / "receipt.json"
            path.write_text(json_text(self.build.as_dict()), encoding="utf8")
            args = ("check", path, "--target", "3.12@win32", "--offline", "--project-used", "10B")
            self.assertEqual(invoke(*args, "--file-limit", "110", "--project-limit", "210B")[0], 0)
            code, text, _ = invoke(
                *args, "--file-limit", "109B", "--project-limit", "209B", "--json", "-"
            )
            result = json.loads(text)
            self.assertEqual(code, 1)
            self.assertEqual(result["summary"]["failures"], ["file-limit", "project-limit"])
            self.assertEqual(result["budget"]["remaining"], -1)
            self.assertEqual(result["budget"]["oversized"], [self.a.filename])
            self.assertEqual(invoke(*args)[0], 2)

    def test_public_retry_counts_identical_files_once(self):
        with patch("wheelwindow.budget.fetch_index", return_value=self.data):
            info = assess(
                self.build, file_limit="90", project_limit="221", project_used="pypi", offline=False
            )
            self.assertEqual((info["used"], info["pending"], info["remaining"]), (131, 90, 0))
            self.assertEqual(info["already_present"], [self.a.filename])
            self.assertEqual(info["oversized"], [])
            self.data["files"][0]["hashes"]["sha256"] = "3" * 64
            info = assess(
                self.build, file_limit=None, project_limit="300", project_used="pypi", offline=False
            )
            self.assertEqual(info["conflicts"], [self.a.filename])
            self.assertEqual(info["pending"], 200)

    def test_no_network_when_offline_and_no_guesses_on_old_receipts(self):
        with patch("wheelwindow.budget.fetch_index") as fetch:
            for r in (self.build, release(wheel()), sample("pandas-2.2.3")):
                with self.assertRaises(ValueError):
                    assess(
                        r, file_limit=None, project_limit="1GiB", project_used="pypi", offline=True
                    )
            fetch.assert_not_called()
        with self.assertRaises(ValueError):
            assess(
                release(wheel()),
                file_limit="100MiB",
                project_limit=None,
                project_used=None,
                offline=True,
            )

    def test_exact_lookup_from_build_and_offline_rejection(self):
        with tempfile.TemporaryDirectory() as td, patch("wheelwindow.sources.fetch_pypi") as fetch:
            path = Path(td) / "build.json"
            path.write_text(json_text(self.build.as_dict()), encoding="utf8")
            args = ("check", "pypi:from-build", "--built", path, "--target", "3.12@win32")
            self.assertEqual(invoke(*args, "--offline")[0], 2)
            self.assertEqual(invoke("check", "pypi:from-build")[0], 2)
            fetch.assert_not_called()
            fetch.return_value = release(replace(self.a, uploaded=BASE_TIME))
            code, text, _ = invoke(*args, "--json", "-")
            fetch.assert_called_once_with("model==1")
            self.assertEqual(code, 1)
            self.assertEqual(json.loads(text)["differences"][0]["filename"], self.b.filename)
