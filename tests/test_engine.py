import unittest
from datetime import datetime, timedelta, timezone

from wheelwindow.engine import Options, check, match
from wheelwindow.examples import CASES, demo, sample
from wheelwindow.model import File, Release
from wheelwindow.targets import discover, host, parse_target, read_host, targets

BASE_TIME = datetime(2025, 1, 2, tzinfo=timezone.utc)


def wheel(tag="py3-none-any", *, v="1", when=None, yanked=False, spec=None, sha="a"):
    uploaded = None if when is None else BASE_TIME + timedelta(seconds=when)
    return File(f"model-{v}-{tag}.whl", sha * 64, spec, uploaded, yanked)


def release(*files):
    origin = "dist" if files[0].uploaded is None else "pypi"
    return Release("model", str(files[0].version), origin, tuple(files))


class Tags(unittest.TestCase):
    def assert_fit(self, tag, machine, yes=True, spec=None):
        m = match(release(wheel(tag, spec=spec)), parse_target(machine), False)
        self.assertEqual(m["status"] == "ready", yes, (tag, machine, m))

    def test_stable_abi(self):
        self.assert_fit("cp39-abi3-win_amd64", "3.13@win_amd64")
        self.assert_fit("cp314-abi3-win_amd64", "3.13@win_amd64", False)
        self.assert_fit("cp313-cp313-win_amd64", "3.13t@win_amd64", False)
        self.assert_fit("cp313-cp313t-win_amd64", "3.13@win_amd64", False)
        self.assert_fit("cp313-cp313t-win_amd64", "3.13t@win_amd64")
        self.assert_fit("cp39-abi3-win_amd64", "3.14t@win_amd64", False)
        self.assert_fit("cp315-abi3t-win_arm64", "3.15t@win_arm64")
        self.assert_fit("cp315-abi3.abi3t-win_arm64", "3.15@win_arm64")
        self.assert_fit("cp315-abi3.abi3t-win_arm64", "3.15t@win_arm64")

    def test_compressed_pure_and_any(self):
        self.assert_fit("py2.py3-none-any", "3.12@win32")
        self.assert_fit("py310-none-any", "3.14t@macosx_11_0_arm64")
        self.assert_fit("cp313-none-any", "3.12@win32", False)
        self.assert_fit("cp313-none-any", "3.13@win32")
        self.assert_fit("py3-none-win_amd64.win_arm64", "3.12@win_arm64")
        self.assert_fit("py3-none-win_amd64.win_arm64", "3.12@win32", False)

    def test_requires_python(self):
        self.assert_fit("py3-none-any", "3.12@win32", False, ">=3.12.1")
        self.assert_fit("py3-none-any", "3.12.1@win32", True, ">=3.12.1,!=3.13.*")
        self.assert_fit("py3-none-any", "3.13@win32", False, "!=3.13.*")
        self.assert_fit("py3-none-any", "3.15@win32", False, "~=3.14.0")

    def test_linux(self):
        for arch in ("x86_64", "aarch64"):
            self.assert_fit(f"cp312-cp312-manylinux2014_{arch}", f"3.12@manylinux_2_17_{arch}")
            self.assert_fit(
                f"cp312-cp312-manylinux_2_28_{arch}", f"3.12@manylinux_2_17_{arch}", False
            )
            self.assert_fit(
                f"cp312-cp312-manylinux2014_{arch}", f"3.12@musllinux_1_2_{arch}", False
            )
            self.assert_fit(f"cp312-cp312-musllinux_1_1_{arch}", f"3.12@musllinux_1_2_{arch}")
            self.assert_fit(f"py3-none-linux_{arch}", f"3.12@manylinux_2_34_{arch}")
        self.assert_fit("cp310-cp310-manylinux1_x86_64", "3.10@manylinux_2_28_x86_64")
        self.assert_fit("cp310-cp310-manylinux_2_28_x86_64", "3.10@manylinux_2_28_aarch64", False)

    def test_macos(self):
        self.assert_fit("cp310-abi3-macosx_10_9_universal2", "3.12@macosx_11_0_arm64")
        self.assert_fit("cp310-abi3-macosx_10_9_universal2", "3.12@macosx_10_15_x86_64")
        self.assert_fit("cp310-abi3-macosx_12_0_arm64", "3.12@macosx_11_0_arm64", False)
        self.assert_fit("cp310-abi3-macosx_11_0_arm64", "3.12@macosx_14_0_x86_64", False)

    def test_host_roundtrip(self):
        current = host()
        self.assertEqual(current, read_host(current.host_dict()))
        self.assertEqual(set(current.host_dict()), {"schema", "python", "tags"})
        with self.assertRaises(ValueError):
            read_host({**current.host_dict(), "tags": ["<svg>"]})

    def test_invalid_platforms(self):
        for label in (
            "3.12t@win32",
            "3.11@macosx_10_9_arm64",
            "3.11@linux",
            "3.12@manylinux_2_9_aarch64",
            "3.11@macosx_14_2_arm64",
            "3.9@win-x64",
            "pypy@win32",
            "3.9@musllinux_1_9999999_x86_64",
        ):
            with self.subTest(label=label), self.assertRaises(ValueError):
                parse_target(label)
        with self.assertRaises(ValueError):
            targets(["3.10@win32", "3.10@win32"], [])


class Gates(unittest.TestCase):
    def setUp(self):
        self.machines = targets(["3.12@win_amd64", "3.13@win_amd64"], [])
        self.a = wheel("cp312-cp312-win_amd64", when=0)
        self.b = wheel("cp313-cp313-win_amd64", when=125.25)
        self.live = release(self.b, self.a)
        self.built = release(wheel("cp312-cp312-win_amd64"), wheel("cp313-cp313-win_amd64"))

    def test_exact_clock_boundary_and_order(self):
        for offset, passed in ((0, False), (125.249999, False), (125.25, True), (190, True)):
            opts = Options(after=offset)
            r = check(self.live, self.machines, options=opts)
            self.assertEqual(r["summary"]["passed"], passed)
            self.assertEqual(r["summary"]["later"], 0 if passed else 1)
            at = Options(at=BASE_TIME + timedelta(seconds=offset))
            self.assertEqual(r, check(self.live, self.machines, options=at))
        before = Options(at=BASE_TIME - timedelta(seconds=1))
        self.assertEqual(check(self.live, self.machines, options=before)["summary"]["observed"], 0)

    def test_earliest_eligible_not_preferred(self):
        generic = wheel(when=1)
        native = wheel("cp312-cp312-win_amd64", when=2)
        metric = match(release(native, generic), self.machines[0], False)
        self.assertEqual(metric["filename"], generic.filename)

    def test_invalid_time(self):
        for bad in (float("inf"), float("nan"), -1):
            with self.assertRaises(ValueError):
                check(self.live, self.machines, options=Options(after=bad))
        with self.assertRaises(ValueError):
            check(self.built, self.machines, options=Options(after=1))

    def test_preserve_and_require(self):
        baseline = release(wheel("cp312-cp312-win_amd64", v="0"))
        candidate = release(self.a)
        self.assertFalse(check(candidate, self.machines, base=baseline)["summary"]["passed"])
        relaxed = Options("preserve")
        self.assertTrue(
            check(candidate, self.machines, base=baseline, options=relaxed)["summary"]["passed"]
        )
        none = check(candidate, self.machines[1:], base=baseline, options=relaxed)
        self.assertIn("empty-baseline", none["summary"]["failures"])
        with self.assertRaises(ValueError):
            check(candidate, self.machines, options=relaxed)

    def test_timing_and_receipt_are_independent(self):
        r = check(self.live, self.machines, built=self.built, options=Options(after=10))
        self.assertEqual(r["differences"][0]["issues"], ["missing"])
        self.assertEqual(r["rows"][1]["inspect"], "timing")
        self.assertEqual(r["summary"]["failures"], ["required-targets", "artifact-drift"])
        self.assertTrue(check(self.live, self.machines, built=self.built)["summary"]["passed"])

    def test_locate_collection_or_publication(self):
        lost = check(release(self.a), self.machines, built=self.built)
        self.assertEqual(lost["rows"][1]["inspect"], "upload")
        omitted = check(release(self.a), self.machines, built=release(self.built.files[0]))
        self.assertEqual(omitted["rows"][1]["inspect"], "build")
        self.assertEqual(omitted["differences"], [])

    def test_matching_coverage_does_not_mask_drift(self):
        live = release(wheel(when=1, sha="b", spec=">=3.9"), self.a)
        r = check(live, self.machines, built=release(wheel()))
        self.assertEqual(r["summary"]["covered"], 2)
        self.assertFalse(r["summary"]["passed"])
        self.assertEqual(
            [d["issues"] for d in r["differences"]], [["unexpected"], ["digest", "requires-python"]]
        )

    def test_stable_abi_consolidation(self):
        collapsed = release(wheel("cp39-abi3-win_amd64", v="2"))
        r = check(collapsed, self.machines, base=self.built, options=Options("preserve"))
        self.assertTrue(r["summary"]["passed"])
        self.assertEqual(r["summary"]["lost"], 0)

    def test_mismatched_artifacts_fail(self):
        with self.assertRaises(ValueError):
            check(self.live, self.machines, built=release(wheel(v="2")))
        with self.assertRaises(ValueError):
            check(self.live, self.machines, built=self.live)
        with self.assertRaises(ValueError):
            check(self.live, self.machines, base=sample("pyarrow-17.0.0"))

    def test_yank_policy_and_requires_python(self):
        actual = release(wheel(when=0, yanked=True))
        r = check(actual, self.machines, built=release(wheel()))
        self.assertEqual(r["rows"][0]["release"]["status"], "yanked")
        counted = check(
            actual, self.machines, built=release(wheel()), options=Options(include_yanked=True)
        )
        self.assertEqual(counted["summary"]["covered"], 2)
        self.assertIn("artifact-drift", counted["summary"]["failures"])
        blocked = release(wheel(when=1, spec=">=3.13"))
        self.assertEqual(check(blocked, self.machines)["rows"][0]["inspect"], "python")

    def test_sdist_does_not_count_as_wheel(self):
        source = File("model-1.tar.gz", "1" * 64, uploaded=BASE_TIME)
        r = check(release(source), self.machines, options=Options("any", require_sdist=True))
        self.assertEqual(r["summary"]["failures"], ["no-coverage"])
        self.assertEqual(r["rows"][0]["release"]["status"], "no-wheel")
        r = check(self.live, self.machines, options=Options(require_sdist=True))
        self.assertEqual(r["summary"]["failures"], ["missing-sdist"])


class History(unittest.TestCase):
    def test_all_frozen_outcomes(self):
        for key in CASES:
            with self.subTest(key=key):
                self.assertEqual(demo(key)["example"], key)

    def test_delayed_arm(self):
        report = demo("delay")
        self.assertEqual(report["summary"]["observed"], 30)
        row = next(r for r in report["rows"] if r["target"] == "3.12@manylinux_2_28_aarch64")
        self.assertEqual(row["release"]["uploaded"], "2024-09-20T19:02:03.880702Z")
        self.assertEqual(len(report["summary"]["sdists"]), 1)

    def test_a_modern_grid_alone_misses_the_mac_change(self):
        a, b = sample("pyarrow-17.0.0"), sample("pyarrow-18.0.0")
        probes = discover(a)
        opts = Options("preserve")
        modern = check(b, [t for t in probes if t.source == "grid"], base=a, options=opts)
        self.assertEqual(modern["summary"]["lost"], 0)
        full = check(b, probes, base=a, options=opts)
        self.assertEqual(full["summary"]["lost"], 8)
        self.assertIn("3.12@macosx_11_0_arm64", full["summary"]["missing_targets"])

    def test_universal2_discovery(self):
        a = release(wheel("cp312-cp312-macosx_10_9_universal2"))
        witnesses = {t.label for t in discover(a) if t.source == "wheel"}
        self.assertEqual(witnesses, {"3.12@macosx_10_9_x86_64", "3.12@macosx_11_0_arm64"})

    def test_by_architecture_then_lowest_matching_floor(self):
        r = release(
            wheel("cp311-abi3-manylinux_2_24_x86_64", when=0, spec=">=3.14"),
            wheel("cp311-abi3-manylinux_2_25_x86_64", when=0, yanked=True),
            wheel("cp311-abi3-manylinux_2_28_x86_64", when=1),
            wheel("cp311-abi3-manylinux_2_26_x86_64", when=2),
        )
        m = match(r, parse_target("3.12@manylinux_2_17_x86_64"), False)
        self.assertEqual(m["higher_target"], "3.12@manylinux_2_26_x86_64")
        self.assertNotIn(
            "higher_target", match(r, parse_target("3.12@musllinux_1_2_x86_64"), False)
        )
        row = demo("floor")["rows"][0]
        self.assertEqual(row["release"]["higher_target"], "3.12@macosx_12_0_x86_64")
        self.assertIn("x86_64", row["release"]["filename"])

    def test_rapidfuzz_follow_up_restores_sample_but_changes_architectures(self):
        a, b = sample("rapidfuzz-3.14.3"), sample("rapidfuzz-3.14.5")
        outcome = check(
            b, discover(a, candidate=b), base=a, options=Options("preserve", require_sdist=True)
        )
        self.assertTrue(demo("recovery")["summary"]["passed"])
        self.assertEqual(outcome["summary"]["failures"], ["required-targets"])
        self.assertEqual(outcome["summary"]["lost"], 14)
        self.assertEqual(outcome["summary"]["gained"], 14)
        self.assertTrue(all(t.endswith("_armv7l") for t in outcome["summary"]["missing_targets"]))
        self.assertTrue(
            all(
                r["target"].endswith("_riscv64") for r in outcome["rows"] if r["change"] == "gained"
            )
        )
        self.assertEqual(len(a.files), len(b.files))
        self.assertTrue(all(f.yanked for f in sample("rapidfuzz-3.14.4").files))
