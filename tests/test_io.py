import base64
import hashlib
import io
import json
import re
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from http.client import IncompleteRead
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError
from zipfile import ZipFile

from wheelwindow import render
from wheelwindow.cli import main
from wheelwindow.examples import demo, sample
from wheelwindow.model import File, Release, timestamp
from wheelwindow.sources import decode, fetch_pypi, load, pypi_release, read_dist


def invoke(*args):
    out = io.StringIO()
    err = io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = main(list(map(str, args)))
    return code, out.getvalue(), err.getvalue()


class LocalFiles(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.folder = Path(self.temp.name)
        self.dist = self.folder / "dist"
        self.dist.mkdir()

    def make(
        self,
        *,
        name="some_pkg-1.0-py3-none-any.whl",
        project="Some.Pkg",
        extras="",
        required=">=3.11",
    ):
        path = self.dist / name
        with ZipFile(path, "w") as wheel:
            wheel.writestr(
                "some_pkg-1.0.dist-info/METADATA",
                (
                    f"Metadata-Version: 2.4\nName: {project}\nVersion: 1.0\n"
                    f"Requires-Python: {required}\n{extras}\nPrivate text should stay private."
                ),
            )
            wheel.writestr("some_pkg/__init__.py", "raise RuntimeError('never import')")
            wheel.writestr("arbitrary.data", "local content that must never enter reports")
        return path

    def test_snapshot_and_coverage_from_headers(self):
        wheel = self.make()
        archive = self.dist / "some_pkg-1.0.tar.gz"
        archive.write_bytes(b"an opaque archive for inventory tests")
        snapshot = self.folder / "receipt.json"
        self.assertEqual(invoke("snapshot", self.dist, "--offline", "-o", snapshot)[0], 0)
        r = load(str(snapshot))
        self.assertEqual(read_dist(self.dist), r)
        self.assertEqual(r.project, "some-pkg")
        self.assertEqual(r.files[0].sha256, hashlib.sha256(wheel.read_bytes()).hexdigest())
        self.assertEqual(r.files[0].requires_python, ">=3.11")
        self.assertNotIn("private", snapshot.read_text("utf8").lower())
        self.assertNotIn(self.folder.name, snapshot.read_text("utf8"))
        self.assertEqual(invoke("check", snapshot, "--target", "3.10@win32")[0], 1)
        self.assertEqual(
            invoke("check", snapshot, "--target", "3.11@win32", "--require-sdist")[0], 0
        )

    def test_empty_and_invalid_files_fail_closed(self):
        self.assertEqual(invoke("check", self.dist)[0], 2)
        for payload in (b"", b"bad zip"):
            (self.dist / "some_pkg-1.0-py3-none-any.whl").write_bytes(payload)
            self.assertEqual(invoke("check", self.dist)[0], 2)

    def test_bad_metadata(self):
        self.make(project="other_project")
        self.assertEqual(invoke("check", self.dist)[0], 2)
        self.make(extras="Requires-Python: >=3.14\n")
        self.assertEqual(invoke("check", self.dist)[0], 2)
        self.make(required="not-a-spec")
        self.assertEqual(invoke("check", self.dist)[0], 2)
        path = self.make()
        with ZipFile(path, "a") as z:
            z.writestr("extra-1.0.dist-info/METADATA", "Name: extra\n")
        self.assertEqual(invoke("check", self.dist)[0], 2)

    def test_mixed_versions_and_packages(self):
        self.make()
        second = self.dist / "some_pkg-1.1.tar.gz"
        second.write_bytes(b"x")
        self.assertEqual(invoke("snapshot", self.dist)[0], 2)
        second.rename(self.dist / "other-1.0.tar.gz")
        self.assertEqual(invoke("snapshot", self.dist)[0], 2)

    def test_roundtrip_and_output_modes(self):
        self.make()
        data, page, md = (self.folder / name for name in ("out.json", "out.html", "out.md"))
        code, text, err = invoke(
            "check",
            self.dist,
            "--target",
            "3.10@win32",
            "--json",
            data,
            "--html",
            page,
            "--markdown",
            md,
        )
        self.assertEqual(code, 1)
        self.assertIn("FAIL", text)
        self.assertFalse(err)
        self.assertFalse(json.loads(data.read_text("utf8"))["summary"]["passed"])
        self.assertIn("Requires-Python", md.read_text("utf8"))
        self.assertIn("connect-src 'none'", page.read_text("utf8"))
        self.assertNotIn("arbitrary.data", page.read_text("utf8"))
        self.assertNotIn(self.folder.name, page.read_text("utf8"))

    def test_protect_inputs_and_duplicate_outputs(self):
        wheel = self.make()
        self.assertEqual(invoke("check", self.dist, "--markdown", wheel)[0], 2)
        self.assertEqual(invoke("check", self.dist, "--markdown", "-", "--json", "-")[0], 2)
        receipt = self.folder / "file.json"
        invoke("snapshot", self.dist, "-o", receipt)
        self.assertEqual(invoke("check", receipt, "--json", receipt)[0], 2)

    def test_targets_and_host_files(self):
        self.make(required=">=3.9")
        tags = self.folder / "host.json"
        self.assertEqual(invoke("host", "-o", tags)[0], 0)
        self.assertEqual(invoke("check", self.dist, "--host", tags)[0], 0)
        selected = self.folder / "machines.txt"
        selected.write_text("# Supported\n3.12@win32 # 32-bit\n3.13t@win_amd64\n")
        code, text, err = invoke("check", self.dist, "--targets", selected, "--json", "-")
        self.assertEqual((code, err), (0, ""))
        r = json.loads(text)
        self.assertEqual(r["policy"], "require")
        self.assertEqual(r["summary"]["covered"], 2)
        selected.write_text("# empty")
        self.assertEqual(invoke("check", self.dist, "--targets", selected)[0], 2)

    def test_build_hash_change(self):
        self.make()
        receipt = self.folder / "file.json"
        invoke("snapshot", self.dist, "-o", receipt)
        self.assertEqual(invoke("check", self.dist, "--built", receipt)[0], 0)
        self.make(required=">=3.8")
        code, text, _ = invoke("check", self.dist, "--built", receipt, "--json", "-")
        self.assertEqual(code, 1)
        self.assertIn("digest", json.loads(text)["differences"][0]["issues"])


class Reports(unittest.TestCase):
    def test_csp_and_embedded_json(self):
        r = demo("delay")
        r["probe"] = "</script><script>window.unexpected = true</script>"
        doc = render.html([r])
        self.assertNotIn(r["probe"], doc)
        data = re.search(r'id="payload">(.*?)</script>', doc, re.S).group(1)
        self.assertEqual(json.loads(data), [r])
        script = re.search(r"<script>(.*?)</script>", doc, re.S).group(1)
        digest = base64.b64encode(hashlib.sha256(script.encode("utf8")).digest()).decode()
        self.assertIn(f"script-src 'sha256-{digest}'", doc)
        self.assertIn("connect-src 'none'", doc)
        self.assertNotIn("fetch(", script)

    def test_cli_demos_return_success_only_for_expected_result(self):
        code, out, err = invoke("demo", "partial", "--json", "-")
        self.assertEqual(code, 0)
        self.assertFalse(json.loads(out)["summary"]["passed"])
        self.assertFalse(err)

    def test_cli_errors(self):
        self.assertEqual(invoke("check", "file-that-does-not-exist-ww.json")[0], 2)
        self.assertEqual(invoke("check", "pypi:example==1", "--offline")[0], 2)
        with patch("wheelwindow.sources.build_opener") as opener:
            for source in ("pypi:x", "pypi:==1.0", "pypi:example==*", "pypi:a/b==1"):
                self.assertEqual(invoke("check", source)[0], 2)
            opener.assert_not_called()


class Index(unittest.TestCase):
    def payload(self):
        return {
            "info": {"name": "my_project", "version": "1.0", "requires_python": ">=3.15"},
            "urls": [
                {
                    "packagetype": "bdist_wheel",
                    "filename": "my_project-1-py3-none-any.whl",
                    "digests": {"sha256": "d" * 64},
                    "requires_python": ">=3.12",
                    "upload_time_iso_8601": "2026-01-01T01:02:03.001234Z",
                    "yanked": False,
                }
            ],
        }

    def test_public_request_is_release_specific(self):
        with patch("wheelwindow.sources.build_opener") as opener:
            response = opener.return_value.open.return_value.__enter__.return_value
            response.status = 200
            response.read.return_value = json.dumps(self.payload()).encode()
            got = fetch_pypi("MY_Project==1.0")
            request = opener.return_value.open.call_args.args[0]
        self.assertEqual(request.full_url, "https://pypi.org/pypi/my-project/1.0/json")
        self.assertEqual(got.files[0].requires_python, ">=3.12")
        self.assertEqual(got.files[0].uploaded.microsecond, 1234)
        self.assertEqual(Release.from_dict(got.as_dict()), got)

    def test_partial_release_is_an_operational_error_even_with_valid_json(self):
        with patch("wheelwindow.sources.build_opener") as opener:
            response = opener.return_value.open.return_value.__enter__.return_value
            for status, error in ((206, None), (200, IncompleteRead(b"{}"))):
                with self.subTest(status=status):
                    response.status = status
                    response.read.return_value = json.dumps(self.payload()).encode()
                    response.read.side_effect = error
                    code, out, err = invoke("snapshot", "pypi:my-project==1.0")
                    self.assertEqual((code, out), (2, ""))
                    self.assertIn("Incomplete PyPI response", err)

    def test_close_http_errors_and_retain_status_for_action_polling(self):
        errors = [
            HTTPError("https://pypi.org/", status, "test", {}, io.BytesIO())
            for status in (503, 404)
        ]
        with (
            patch("wheelwindow.sources.build_opener") as opener,
            patch("wheelwindow.sources.time.sleep") as delay,
        ):
            opener.return_value.open.side_effect = errors
            with self.assertRaisesRegex(ValueError, "PyPI HTTP 404") as failure:
                fetch_pypi("my-project==1.0")
            delay.assert_called_once_with(1)
            self.assertIs(failure.exception.__cause__, errors[1])
            self.assertTrue(all(exc.closed for exc in errors))

    def test_reject_malformed_responses(self):
        for key, value in (
            ("yanked", "false"),
            ("packagetype", "bdist_egg"),
            ("digests", {"sha256": "f"}),
            ("filename", "../target.whl"),
            ("upload_time_iso_8601", "2026-01-01T00:00:00"),
        ):
            d = self.payload()
            d["urls"][0][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                pypi_release(d, "my-project", "1.0")
        with self.assertRaises(ValueError):
            pypi_release(self.payload(), "another", "1.0")
        with self.assertRaises(ValueError):
            pypi_release(self.payload(), "my-project", "1.1")

    def test_reject_duplicate_and_oversized_tags(self):
        with self.assertRaises(ValueError):
            decode(b'{"key":0,"key":1}')
        with self.assertRaises(ValueError):
            File("p-1-" + "a." * 30 + "b-" + "c." * 30 + "d-any.whl", "a" * 64)
        d = sample("rapidfuzz-3.14.4").as_dict()
        d["files"].append(d["files"][0])
        with self.assertRaises(ValueError):
            Release.from_dict(d)
        with self.assertRaises(ValueError):
            timestamp("2026-01-01")
