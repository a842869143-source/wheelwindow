import base64
import hashlib
import io
import json
import re
import struct
import tempfile
import unittest
import zlib
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile, ZipInfo

from wheelwindow import footprint, footprint_archive
from wheelwindow.cli import main


def invoke(*args):
    out, err = io.StringIO(), io.StringIO()
    with redirect_stdout(out), redirect_stderr(err):
        code = main(["footprint", *map(str, args)])
    return code, out.getvalue(), err.getvalue()


def make(
    folder,
    files=(),
    *,
    name="demo_pkg",
    version="1.0",
    tags="py3-none-any",
    declared=None,
    metadata=None,
    wheel=None,
    root=None,
    omit="",
    compression=ZIP_DEFLATED,
):
    path = folder / f"{name}-{version}-{tags}.whl"
    root = root or f"{name}-{version}.dist-info"
    if metadata is None:
        metadata = (
            f"Metadata-Version: 2.4\r\nName: {name}\r\nVersion: {version}\r\n"
            "\r\nPrivate description\r\nName: not-a-header\r\n"
        )
    if wheel is None:
        wheel = "Wheel-Version: 1.0\nRoot-Is-Purelib: true\n" + "".join(
            f"Tag: {value}\n" for value in (declared or [tags])
        )
    with ZipFile(path, "w", compression=compression) as archive:
        archive.comment = b"ZIP comment"
        for key, value in files:
            archive.writestr(key, value)
        for key, value in (
            ("METADATA", metadata),
            ("WHEEL", wheel),
            ("RECORD", f"{root}/RECORD,,\n"),
        ):
            if key != omit:
                archive.writestr(root + "/" + key, value)
    return path


def builds(folder, extra=()):
    old = make(
        folder,
        [
            ("demo_pkg/item.py", b"plumless"),
            ("demo_pkg-1.0.data/scripts/tool", b"same"),
            ("obsolete/old.txt", b"old"),
            ("demo_pkg/cache", b"0101"),
        ],
        name="demo_pkg",
        tags="py2.py3-none-any",
        declared=["py2-none-any", "py3-none-any"],
        compression=ZIP_STORED,
    )
    new = make(
        folder,
        [
            ("demo_pkg/", b""),
            ("demo_pkg/item.py", b"buckeroo"),
            ("demo_pkg-2.0.data/scripts/tool", b"same"),
            ("demo_pkg/bin.so.1", b"A" * 80),
            ("demo_pkg/副本.pyd", b"A" * 80),
            ("demo_pkg/cache", b""),
            ("empty", b""),
            ("根文件", "试验"),
            *extra,
        ],
        version="2.0",
        tags="py3.py2-none-any",
        declared=["py2-none-any", "py3-none-any"],
    )
    return new, old


def repack(path, *, stream=True, force_zip64=False):
    """Streaming ZIP writers put sizes and CRCs after each compressed file."""

    class Sink(io.BytesIO):
        def seek(self, *args):
            raise io.UnsupportedOperation

    buffer = Sink() if stream else io.BytesIO()
    with ZipFile(path) as original, ZipFile(buffer, "w", compression=ZIP_DEFLATED) as copy:
        for member in original.infolist():
            with copy.open(member.filename, "w", force_zip64=force_zip64) as target:
                target.write(original.read(member))
    path.write_bytes(buffer.getvalue())
    return path


def last_descriptor(path, fmt, signature=b""):
    """Change only the final streaming descriptor, preserving the directory."""
    data = bytearray(path.read_bytes())
    offset = data.index(b"PK\x01\x02")
    fields = struct.unpack_from("<3I", data, offset - 12)
    descriptor = signature + struct.pack(fmt, *fields)
    data[offset - 16 : offset] = descriptor
    struct.pack_into("<I", data, data.rindex(b"PK\x05\x06") + 16, offset + len(descriptor) - 16)
    path.write_bytes(data)
    return path


def zip64_cases(folder):
    # force_zip64 can mark just the local headers of tiny files while the
    # directory still uses ordinary ZIP32 lengths.
    for stream in (False, True):
        yield repack(make(folder), stream=stream, force_zip64=True)
    with patch("zipfile.ZIP_FILECOUNT_LIMIT", 1):
        path = make(folder)
    yield path
    member = ZipInfo("tiny")
    member.extra = struct.pack("<HHQQ", 1, 16, 1, 1)
    path = make(folder, [(member, b"x")])
    yield path
    # Retain a ZIP64 extra in the local header only, without sentinel lengths.
    data = bytearray(path.read_bytes())
    struct.pack_into("<H", data, data.index(b"PK\x01\x02") + 46 + len(member.filename), 0x9999)
    path.write_bytes(data)
    yield path
    for signature in (b"PK\x07\x08", b""):
        yield last_descriptor(repack(make(folder)), "<IQQ", signature)


def prefix_only(path):
    """Simulate a damaged DEFLATE member whose directory describes only a prefix."""
    data = bytearray(path.read_bytes())
    central = data.index(b"PK\x01\x02")
    for crc, length in ((14, 22), (central + 16, central + 24)):
        struct.pack_into("<I", data, crc, zlib.crc32(b"abc"))
        struct.pack_into("<I", data, length, 3)
    path.write_bytes(data)


def browser_fixtures():
    """Give the Node and browser tests the same wheel bytes and actual CLI verdicts."""

    def encoded(path):
        return [path.name, base64.b64encode(path.read_bytes()).decode("ascii")]

    def result_for(*args, expected=0):
        status, out, error = invoke(*args, "--offline", "--json", "-")
        if status != expected or error:
            raise AssertionError(f"Unexpected footprint CLI result {status}, {error}")
        return json.loads(out)

    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        new, old = builds(
            folder,
            [
                ("=formula.csv", b"unpublished browser input"),
                ("demo_pkg/</script><img>.txt", b"private-fixture-marker"),
                ("demo_pkg/" + "long" * 45 + ".js", b"one very long member name"),
            ],
        )
        actual = new.stat().st_size
        growth = actual - old.stat().st_size
        result = {
            "candidate": encoded(new),
            "base": encoded(old),
            "single": result_for(new),
            "single_over": result_for(new, "--limit", 1, expected=1),
            "clean": result_for(new, "--base", old),
            "pair": result_for(
                new, "--base", old, "--limit", "1KiB", "--max-growth", 0, expected=1
            ),
            "inclusive": result_for(new, "--base", old, "--limit", actual, "--max-growth", growth),
            "different": encoded(make(folder, name="other")),
            "tags": encoded(make(folder, tags="py3-none-win_amd64")),
            "invalid": [
                encoded(make(folder, [("../oops", b"")])),
                encoded(make(folder, [("file", b"x"), ("file/unexpected", b"")])),
                encoded(make(folder, omit="RECORD")),
                encoded(make(folder, declared=["cp310-none-any"])),
                encoded(make(folder, metadata="Name: demo_pkg\nVersion: 2.0\n")),
            ],
        }
        unicode_names = make(folder, [("𠮷.bin", b"same"), ("龍.bin", b"same"), ("［x］", b"same")])
        last_descriptor(repack(unicode_names), "<3I")
        result["unicode"] = encoded(unicode_names)
        result["unicode_report"] = result_for(unicode_names)
        corrupt = make(folder, [("code.py", b"abcdef")])
        prefix_only(corrupt)
        result["invalid"].append(encoded(corrupt))
        result["zip64"] = [encoded(path) for path in zip64_cases(folder)]
        return result


class Footprint(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)

    def test_single_without_execution_or_metadata_disclosure(self):
        payload = b"raise RuntimeError('never execute')\n" * 10000
        path = make(self.folder, [("demo_pkg/__init__.py", payload)])
        with (
            patch("socket.create_connection", side_effect=AssertionError),
            patch("zipfile.ZipFile.extract", side_effect=AssertionError),
            patch("zipfile.ZipFile.extractall", side_effect=AssertionError),
        ):
            code, out, err = invoke(path, "--offline", "--json", "-")
        self.assertEqual((code, err), (0, ""))
        self.assertNotIn("never execute", out)
        self.assertNotIn("Private description", out)
        self.assertNotIn(self.folder.name, out)
        report = json.loads(out)
        self.assertEqual(report["project"], "demo-pkg")
        self.assertEqual(report["schema"], "wheelwindow.footprint/v1")
        self.assertIsNone(report["base"])
        self.assertIsNone(report["summary"]["growth"])
        self.assertEqual(
            report["candidate"]["sha256"], hashlib.sha256(path.read_bytes()).hexdigest()
        )
        self.assertEqual(report["candidate"]["size"], path.stat().st_size)
        self.assertEqual(report["candidate"]["files"], 4)
        self.assertTrue(
            all(row["change"] == "present" and row["delta"] is None for row in report["rows"])
        )
        largest = report["rows"][0]
        self.assertEqual(largest["kind"], "python")
        self.assertEqual(largest["sha256"], hashlib.sha256(payload).hexdigest())
        self.assertLess(largest["packed"], largest["size"])
        self.assertEqual(largest["size"], len(payload))
        self.assertEqual(report["groups"][0]["name"], "demo_pkg")
        self.assertEqual(list(self.folder.iterdir()), [path])

    def test_comparison_sha256_aggregation_and_metadata_pairing(self):
        new, old = builds(self.folder)
        report = footprint.analyze(new, old)
        summary = report["summary"]
        self.assertEqual(summary["growth"], new.stat().st_size - old.stat().st_size)
        self.assertEqual(summary["duplicate_bytes"], 80)
        self.assertEqual(
            report["duplicates"][0]["paths"], ["demo_pkg/bin.so.1", "demo_pkg/副本.pyd"]
        )
        self.assertEqual(
            [summary[k] for k in ("added", "removed", "changed", "unchanged")], [4, 1, 4, 2]
        )
        rows = {row["path"]: row for row in report["rows"]}
        self.assertEqual(zlib.crc32(b"plumless"), zlib.crc32(b"buckeroo"))
        item = rows["demo_pkg/item.py"]
        self.assertEqual((item["change"], item["delta"]), ("changed", 0))
        self.assertNotEqual(item["sha256"], item["base_sha256"])
        self.assertEqual(rows["demo_pkg-2.0.data/scripts/tool"]["change"], "unchanged")
        self.assertEqual(rows["demo_pkg-2.0.dist-info/WHEEL"]["kind"], "metadata")
        self.assertEqual(
            rows["demo_pkg-2.0.dist-info/METADATA"]["base_path"], "demo_pkg-1.0.dist-info/METADATA"
        )
        self.assertIsNone(rows["obsolete/old.txt"]["size"])
        self.assertEqual(rows["demo_pkg/cache"]["size"], 0)
        self.assertEqual(rows["demo_pkg/cache"]["delta"], -4)
        self.assertEqual(report["rows"][0]["kind"], "native")
        self.assertEqual(report["rows"][-1]["change"], "unchanged")
        for items in (report["rows"], report["groups"]):
            self.assertEqual(sum(row["delta"] for row in items), summary["unpacked_growth"])
            self.assertEqual(
                sum(row["size"] or 0 for row in items), report["candidate"]["unpacked"]
            )
        groups = {g["name"]: g for g in report["groups"]}
        self.assertEqual(groups["/"]["files"], 2)
        self.assertEqual(groups[".dist-info"]["files"], 3)
        self.assertEqual(groups["obsolete"]["delta"], -3)
        self.assertEqual(groups[".data"]["delta"], 0)

    def test_same_contents_recompressed_and_inclusive_budgets(self):
        files = [("data", b"M" * 10000)]
        base = make(self.folder, files)
        other = self.folder / "other"
        other.mkdir()
        path = make(other, files, compression=ZIP_STORED)
        actual = path.stat().st_size
        growth = actual - base.stat().st_size
        self.assertGreater(growth, 0)
        code, out, err = invoke(
            path, "--base", base, "--limit", actual, "--max-growth", growth, "--json", "-"
        )
        self.assertEqual((code, err), (0, ""))
        summary = json.loads(out)["summary"]
        self.assertIn("Identical file contents", invoke(path, "--base", base)[1])
        self.assertEqual(
            (summary["changed"], summary["unchanged"], summary["unpacked_growth"]), (0, 4, 0)
        )
        code, out, _ = invoke(
            path, "--base", base, "--limit", actual - 1, "--max-growth", growth - 1, "--json", "-"
        )
        self.assertEqual(code, 1)
        self.assertEqual(json.loads(out)["summary"]["failures"], ["limit", "max-growth"])
        self.assertEqual(invoke(base, "--base", path, "--max-growth", 0)[0], 0)
        self.assertEqual(invoke(base, "--base", base, "--max-growth", 0)[0], 0)

    def test_bounded_markdown_neutralizes_paths_and_all_retains_rows(self):
        files = [(f"pkg/file{i:02}.txt", b"shared") for i in range(16)]
        files.append(("pkg/<img>![a](x)|#.txt", b"longer than any other"))
        path = make(self.folder, files)
        output = self.folder / "report.md"
        code, out, _ = invoke(path, "--markdown", output)
        self.assertEqual(code, 0)
        self.assertIn("Use --all", out)
        markdown = output.read_text("utf8")
        self.assertIn("Repeated content", markdown)
        self.assertIn("&#60;img&#62;", markdown)
        self.assertNotIn("<img>", markdown)
        self.assertNotIn("![a]", markdown)
        self.assertNotIn("file15.txt", markdown)
        code, full, err = invoke(path, "--base", path, "--markdown", "-", "--all")
        self.assertEqual((code, err), (0, ""))
        self.assertIn("file15.txt", full)
        self.assertNotIn("Use --all", full)
        self.assertEqual(full.count("### WheelWindow"), 1)

    def test_cli_invalid_options_and_incompatible_wheels(self):
        path = make(self.folder)
        for args in [
            ("--max-growth", "0"),
            ("--limit", "0"),
            ("--limit", "1.5MiB"),
            ("--limit", "9999999999999999GB"),
            ("--json", path),
            ("--markdown", "-", "--json", "-"),
            ("--base", make(self.folder, name="other")),
            ("--base", make(self.folder, tags="cp311-cp311-win_amd64")),
        ]:
            with self.subTest(args=args):
                code, out, err = invoke(path, *args)
                self.assertEqual((code, out), (2, ""))
                self.assertNotIn(self.folder.name, err)
        self.assertEqual(invoke(path)[0], 0)

    def test_invalid_headers_and_layout(self):
        for options in (
            {"omit": "METADATA"},
            {"omit": "WHEEL"},
            {"omit": "RECORD"},
            {"metadata": "Name: demo_pkg\nVersion: 1\nName: demo_pkg\n"},
            {"metadata": "Name: invalid/project\nVersion: 1\n"},
            {"metadata": "Name: demo_pkg\nVersion: private body\n"},
            {"wheel": "Wheel-Version: 2.0\nTag: py3-none-any\n"},
            {"declared": ["py2-none-any"]},
            {"declared": ["1-py3-none-any"]},
            {"root": "wrong-1.0.dist-info"},
            {"files": [("other-1.0.dist-info/WHEEL", b"x")]},
            {"files": [("file/data.bin", b""), ("file", b"alias")]},
        ):
            with self.subTest(options=options):
                code, out, err = invoke(make(self.folder, **options))
                self.assertEqual((code, out), (2, ""))
                self.assertNotIn("private body", err)
                self.assertNotIn(self.folder.name, err)

    def test_reject_non_wheels_and_unsafe_paths(self):
        for path in (
            self.folder,
            self.folder / "demo_pkg-1-py3-none-any.whl",
            self.folder / "demo_pkg-1.tar.gz",
            self.folder / "fake.whl",
        ):
            code, out, err = invoke(path)
            self.assertEqual((code, out), (2, ""))
            self.assertNotIn(self.folder.name, err)
        for name in (
            "../a",
            "/absolute",
            "a//b",
            "bad\nheader",
            "C:/file",
            "x/\u202econfig",
            "x" * 513,
        ):
            with self.subTest(name=name):
                self.assertEqual(invoke(make(self.folder, [(name, b"x")]))[0], 2)
        symlink = ZipInfo("link")
        symlink.create_system = 3
        symlink.external_attr = 0o120777 << 16
        self.assertEqual(invoke(make(self.folder, [(symlink, b"target")]))[0], 2)
        with self.assertWarns(UserWarning):
            path = make(self.folder, [("entry", b"abc"), ("entry", b"def")])
        self.assertEqual(invoke(path)[0], 2)

    def test_bounds_before_reading_payloads(self):
        path = make(self.folder, [("payload", b"large" * 100)])
        for name in ("MAX_ARCHIVE", "MAX_UNPACKED", "MAX_ENTRIES", "MAX_DIRECTORY", "MAX_METADATA"):
            with self.subTest(name=name), patch.object(footprint_archive, name, 1):
                self.assertEqual(invoke(path)[0], 2)
        with patch.object(footprint_archive, "CHUNK", 1):
            self.assertEqual(invoke(path)[0], 0)

    def test_corrupt_archives_fail_without_partial_reports(self):
        path = make(self.folder, [("payload", b"demo data")], compression=ZIP_STORED)
        original = path.read_bytes()
        central = original.index(b"PK\x01\x02")
        for payload in (
            b"",
            b"not a zip",
            original[:-5],
            original + b"trailing",
            original.replace(b"demo data", b"more data"),
            original.replace(b"payload", b"pay\x00oad"),
            original[: central + 8] + b"\x01" + original[central + 9 :],
            original[: central + 10] + b"\x0c" + original[central + 11 :],
        ):
            path.write_bytes(payload)
            code, out, err = invoke(path, "--json", "-")
            self.assertEqual((code, out), (2, ""))
            self.assertNotIn(self.folder.name, err)

    def test_deflate_size_cannot_hide_another_payload(self):
        path = make(self.folder, [("code.py", b"abcdef")])
        prefix_only(path)
        self.assertEqual(invoke(path)[0], 2)

    def test_streaming_builders_and_corrupt_descriptors(self):
        path = repack(make(self.folder, [("code.py", b"data")]))
        self.assertEqual(invoke(path)[0], 0)
        self.assertEqual(invoke(last_descriptor(path, "<3I"))[0], 0)
        data = bytearray(path.read_bytes())
        data[data.index(b"PK\x07\x08") + 4] ^= 1
        path.write_bytes(data)
        self.assertEqual(invoke(path)[0], 2)

    def test_zip64_is_explicitly_unsupported_even_for_tiny_wheels(self):
        for i, path in enumerate(zip64_cases(self.folder)):
            with self.subTest(case=i):
                code, out, err = invoke(path, "--json", "-")
                self.assertEqual((code, out), (2, ""))
                self.assertIn("Unsupported ZIP64", err)

    def test_standalone_html_preserves_reports_and_escapes_member_names(self):
        path = make(self.folder, [("pkg/</script><img>.txt", b"hidden-content")])
        code, html, err = invoke(path, "--limit", 1, "--html", "-")
        self.assertEqual((code, err), (1, ""))
        self.assertNotIn("</script><img>", html)
        self.assertNotIn("hidden-content", html)
        self.assertNotIn(self.folder.name, html)
        payload = re.search(r'<script id="payload"[^>]*>(.*?)</script>', html, re.S).group(1)
        self.assertEqual(json.loads(payload)["report"], footprint.analyze(path, limit="1"))
        self.assertIn("connect-src 'none'", html)
        script = re.search(r"<script>(.*?)</script>", html, re.S).group(1)
        digest = base64.b64encode(hashlib.sha256(script.encode("utf8")).digest()).decode()
        self.assertIn(f"script-src 'sha256-{digest}'", html)
