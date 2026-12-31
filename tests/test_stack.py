import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

from wheelwindow import sources, stack
from wheelwindow.changes import changes
from wheelwindow.cli import main
from wheelwindow.model import FORMAT, Release
from wheelwindow.targets import DEFAULTS, parse_target

WIN = "3.13@win_amd64"
LINUX = "3.13@manylinux_2_17_x86_64"
PURE = "py3-none-any.whl"


def snapshot(name, *suffixes, size=321):
    return {
        "schema": FORMAT,
        "project": name,
        "version": "1.0",
        "origin": "pypi",
        "files": [
            {
                "filename": f"{name}-1.0{suffix if suffix.startswith('.') else '-' + suffix}",
                "requires_python": None,
                "uploaded": f"2026-01-01T00:00:{i:02d}Z",
                "yanked": False,
                "sha256": f"{i + 1:064x}",
                **({"size": size} if size else {}),
            }
            for i, suffix in enumerate(suffixes or (PURE,))
        ],
    }


def bundle(*releases):
    return {"schema": stack.BUNDLE_SCHEMA, "releases": list(releases)}


def invoke(*args):
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = main(["stack", *map(str, args)])
    return code, out.getvalue(), err.getvalue()


class ExactPins(unittest.TestCase):
    def test_first_occurrence_wins_after_canonicalization(self):
        result = stack.parse_pins(
            "\ufeff\t# checked in\n My..Name  == v1.0\t# 备注\r\n"
            "my_name==1.0.0\n\nother==2!1.6RC2\nthird==2.0.post1"
        )
        self.assertEqual(result, ["my-name==1.0", "other==2!1.6rc2", "third==2.0.post1"])

    def test_reject_unsupported_lines_without_disclosing_their_text(self):
        for line in (
            "private",
            "private==*",
            "private==1.*",
            "private===1.0",
            "private==v",
            "private==1.invalid",
            "private==1.0+local",
            "private[fast]==1",
            "private==1 ; python_version<'3.13'",
            "private~=1.0",
            "private>=1,<2",
            "private==1,!=1.2",
            "private==1#fragment",
            "private==1 --hash=sha256:123",
            "--extra-index-url https://private/",
            "-r private.txt",
            "private @ https://example.invalid/f.whl",
            "git+https://private/project.git",
            "${private}==1",
            "private/py==1",
            "private==1\\",
            "# private \\",
            "private-==1",
            "_private==1",
            "privateé==1",
            "private==\x001",
            "private==1\u2028other==1",
            "# comment\rprivate==1",
            "private" * 15 + "==1",
        ):
            with self.subTest(line=line):
                with self.assertRaisesRegex(ValueError, "Line 2") as caught:
                    stack.parse_pins(f"public==1\n{line}")
                self.assertNotIn("private", str(caught.exception))

    def test_conflicting_versions_empty_and_limits(self):
        with self.assertRaisesRegex(ValueError, "conflicting"):
            stack.parse_pins("test.example==1\ntest_example==2")
        for text in ("", "#empty", " " * 65537, "\n".join(f"p{i}==1" for i in range(25))):
            with self.assertRaises(ValueError):
                stack.parse_pins(text)


class StackMatrix(unittest.TestCase):
    def test_columns_aggregate_selected_wheels_and_each_blocking_pin_once(self):
        package = snapshot("native", "cp313-cp313-win_amd64.whl", ".tar.gz")
        report = stack.evaluate(
            bundle(snapshot("pure_pkg", size=100), package),
            [parse_target(WIN), parse_target(LINUX), parse_target("3.12@win_amd64")],
        )
        self.assertEqual(report["schema"], "wheelwindow.stack/v1")
        self.assertEqual(
            report["summary"], {"passed": False, "complete": 1, "blocked": 1, "missing": 2}
        )
        a, b, c = report["targets"]
        self.assertEqual(a, {"target": WIN, "ready": 2, "blocked": [], "size": 421})
        self.assertEqual(b, {"target": LINUX, "ready": 1, "blocked": ["native"], "size": None})
        self.assertEqual(c["blocked"], ["native"])
        p, native = report["packages"]
        self.assertEqual(p["project"], "pure-pkg")
        self.assertFalse(p["sdist"])
        self.assertTrue(native["sdist"])
        ready, platform, abi = native["cells"]
        self.assertEqual(ready["tag"], "cp313-cp313-win_amd64")
        self.assertEqual(platform["status"], "platform")
        self.assertEqual(platform["filename"], package["files"][0]["filename"])
        self.assertEqual(platform["sha256"], ready["sha256"])
        self.assertEqual(abi["status"], "abi")

    def test_file_selection_respects_upload_order_and_excludes_yanked(self):
        package = snapshot("native", "cp313-cp313-win_amd64.whl", PURE, "cp39-abi3-win_amd64.whl")
        first, second, _ = package["files"]
        first["yanked"] = True
        second["size"] = 7001
        package["files"].reverse()
        report = stack.evaluate(bundle(package), [parse_target(WIN)])
        cell = report["packages"][0]["cells"][0]
        self.assertEqual(cell["filename"], second["filename"])
        self.assertEqual(cell["sha256"], second["sha256"])
        self.assertEqual(report["targets"][0]["size"], 7001)
        self.assertTrue(report["summary"]["passed"])

    def test_target_floor_requires_python_source_only_and_yanked_evidence(self):
        high = snapshot("high", "cp313-cp313-manylinux_2_28_x86_64.whl")
        newer, old = snapshot("newer"), snapshot("old")
        newer["files"][0]["requires_python"] = ">=3.14"
        old["files"][0]["yanked"] = True
        source = snapshot("source", ".tar.gz")
        report = stack.evaluate(bundle(high, newer, old, source), [parse_target(LINUX)])
        cells = [p["cells"][0] for p in report["packages"]]
        self.assertEqual(
            [c["status"] for c in cells], ["platform", "requires-python", "yanked", "no-wheel"]
        )
        self.assertEqual(cells[0]["higher_target"], "3.13@manylinux_2_28_x86_64")
        self.assertIsNone(cells[-1]["size"])
        self.assertIsNone(cells[-1]["sha256"])
        self.assertIsNone(cells[-1]["filename"])
        self.assertEqual(report["targets"][0]["blocked"], ["high", "newer", "old", "source"])
        text = stack.format_stack(report, markdown=True)
        for detail in ("3.13@manylinux_2_28_x86_64", "Requires-Python", "yank", "sdist only"):
            self.assertIn(detail, text)

    def test_unknown_and_unsafe_totals_do_not_create_partial_byte_estimates(self):
        for size in (None, 2**53 - 1):
            report = stack.evaluate(
                bundle(snapshot("a"), snapshot("b", size=size)), [parse_target(WIN)]
            )
            self.assertTrue(report["summary"]["passed"])
            self.assertIsNone(report["targets"][0]["size"])

    def test_full_matrix_keeps_the_last_target_in_both_text_views(self):
        releases = bundle(*(snapshot(f"p{i}", size=100) for i in range(stack.MAX_PACKAGES)))
        systems = [parse_target(t) for t in DEFAULTS[: stack.MAX_TARGETS]]
        report = stack.evaluate(releases, systems)
        self.assertEqual(report["summary"]["complete"], 48)
        self.assertEqual(report["targets"][-1]["size"], 2400)
        for markdown in (True, False):
            self.assertIn("T48", stack.format_stack(report, markdown=markdown))

    def test_validate_bundles_and_bounds(self):
        local = snapshot("local")
        local["origin"] = "dist"
        local["files"][0]["uploaded"] = None
        for data in (
            {},
            {"schema": "wrong", "releases": [snapshot("x")]},
            bundle(),
            bundle(snapshot("pkg_a"), snapshot("Pkg_A")),
            bundle(local),
            bundle(*(snapshot(f"p{i}") for i in range(25))),
        ):
            with self.assertRaises(ValueError):
                stack.evaluate(data, [parse_target(WIN)])
        with patch.object(stack, "MAX_FILES", 1), self.assertRaisesRegex(ValueError, "across"):
            stack.evaluate(bundle(snapshot("a"), snapshot("b")), [parse_target(WIN)])
        for systems in ([], [parse_target(WIN)] * 2, [parse_target(WIN)] * 49):
            with self.assertRaises(ValueError):
                stack.evaluate(bundle(snapshot("p")), systems)

    def test_pypi_size_is_optional_but_must_be_a_positive_safe_integer(self):
        row = snapshot("test")["files"][0]
        row["packagetype"] = "bdist_wheel"
        row["digests"] = {"sha256": row.pop("sha256")}
        row["upload_time_iso_8601"] = row.pop("uploaded")
        data = {"info": {"name": "test", "version": "1.0"}, "urls": [row]}
        current = sources.pypi_release(data, "test", "1")
        self.assertEqual(current.files[0].size, 321)
        del row["size"]
        previous = sources.pypi_release(data, "test", "1")
        self.assertIsNone(previous.files[0].size)
        self.assertNotIn("size", previous.as_dict()["files"][0])
        self.assertEqual(changes(Release.from_dict(previous.as_dict()), current)["rows"], [])
        for size in (True, 0, -1, 2**53, "123", 12.5):
            row["size"] = size
            with self.assertRaisesRegex(ValueError, "byte size"):
                sources.pypi_release(data, "test", "1")


class StackCLI(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.pins = self.root / "public.txt"
        self.pins.write_text("Pkg_A==1\npkg-b==1.0\npkg.a==1.0.0 # comment", "utf-8-sig")
        self.saved = self.root / "bundle.json"
        self.a, self.b = self.root / "a.json", self.root / "b.json"
        self.a.write_text(json.dumps(snapshot("pkg_a")), "utf8")
        self.b.write_text(json.dumps(snapshot("pkg_b", "cp313-cp313-win_amd64.whl")), "utf8")
        request = patch("wheelwindow.sources.fetch_pypi")
        self.fetch = request.start()
        self.addCleanup(request.stop)

    def test_network_requires_explicit_opt_in_and_complete_input_validation(self):
        for opts in (
            (),
            ("--offline",),
            ("--pypi", "--offline"),
            (self.a, "--pypi"),
            ("--pypi", "--target", "bad"),
            ("--pypi", "--target", WIN, "--target", WIN),
            ("--pypi", "--host", self.a),
            ("--pypi", "--save-bundle", self.pins),
            ("--pypi", "--save-bundle", "-", "--json", "-"),
            ("--pypi", "--save-bundle", self.root / "wheel.whl"),
        ):
            with self.subTest(options=opts):
                self.assertEqual(invoke(self.pins, *opts)[0], 2)
        self.pins.write_text("first==1\n--index-url https://sensitive/", "utf8")
        code, out, err = invoke(self.pins, "--pypi")
        self.assertEqual((code, out), (2, ""))
        self.assertNotIn("sensitive", err)
        self.fetch.assert_not_called()

    def test_pins_and_bundle_produce_identical_reports_without_input_text(self):
        self.fetch.side_effect = [Release.from_dict(sources.load_json(p)) for p in (self.a, self.b)]
        code, out, err = invoke(self.pins, "--pypi", "--save-bundle", self.saved, "--json", "-")
        self.assertEqual((code, err), (1, ""))
        self.assertEqual([c.args[0] for c in self.fetch.call_args_list], ["pkg-a==1", "pkg-b==1.0"])
        report = json.loads(out)
        self.assertEqual([t["target"] for t in report["targets"]], list(stack.DEFAULT_TARGETS))
        self.assertEqual(report["summary"]["complete"], 1)
        self.assertNotIn("comment", self.saved.read_text("utf8"))
        self.assertNotIn(self.root.name, out)
        self.fetch.reset_mock()
        self.assertEqual(invoke(self.saved, "--offline", "--json", "-"), (1, out, ""))
        self.assertEqual(invoke(self.a, self.b, "--json", "-"), (1, out, ""))
        self.assertEqual(invoke(self.saved, "--offline", "--target", WIN)[0], 0)
        self.fetch.assert_not_called()

    def test_failed_lookup_does_not_export_a_partial_bundle(self):
        self.fetch.side_effect = [Release.from_dict(snapshot("pkg_a")), ValueError("PyPI error")]
        self.assertEqual(invoke(self.pins, "--pypi", "--save-bundle", self.saved)[0], 2)
        self.assertFalse(self.saved.exists())

    def test_explicit_targets_and_dedicated_stdout(self):
        host = self.root / "host.json"
        host.write_text(json.dumps(parse_target(WIN).host_dict()), "utf8")
        labels = self.root / "labels.txt"
        labels.write_text(f"# one per line\n{LINUX}", "utf8")
        md = self.root / "report.md"
        code, out, err = invoke(
            self.a,
            self.b,
            "--target",
            WIN,
            "--targets",
            labels,
            "--host",
            host,
            "--json",
            "-",
            "--markdown",
            md,
        )
        self.assertEqual((code, err), (1, ""))
        columns = json.loads(out)["targets"]
        self.assertEqual([t["target"] for t in columns[:2]], [WIN, LINUX])
        self.assertTrue(columns[-1]["target"].startswith("host-"))
        self.assertIn("| Pin | T1 | T2 | T3 |", md.read_text("utf8"))
        code, out, err = invoke(self.a, self.b, "--save-bundle", "-")
        self.assertEqual((code, err), (1, ""))
        self.assertEqual(json.loads(out)["schema"], stack.BUNDLE_SCHEMA)
        self.fetch.assert_not_called()

    def test_project_specific_targets_are_not_reused_for_unrelated_pins(self):
        plan = self.root / "plan.txt"
        plan.write_text(f"# wheelwindow-project: pkg-a\n{WIN}", "utf8")
        self.assertEqual(invoke(self.pins, "--pypi", "--targets", plan)[0], 2)
        self.assertEqual(invoke(self.a, "--targets", plan)[0], 0)
        self.assertEqual(invoke(self.b, "--targets", plan)[0], 2)
        self.fetch.assert_not_called()

    def test_local_inputs_never_follow_references_or_retain_unrecognized_fields(self):
        payload = snapshot("published")
        payload["url"] = "https://private.invalid/"
        payload["files"][0]["description"] = "private metadata"
        self.a.write_text(json.dumps(payload), "utf8")
        code, out, err = invoke(self.a, "--save-bundle", "-")
        self.assertEqual((code, err), (0, ""))
        self.assertNotIn("private", out)
        self.saved.write_text(out, "utf8")
        self.assertEqual(invoke(self.saved, self.b)[0], 2)
        self.assertEqual(invoke(self.a, self.b, "--save-bundle", self.b)[0], 2)
        self.assertEqual(invoke(self.a, "--pypi")[0], 2)
        self.fetch.assert_not_called()
