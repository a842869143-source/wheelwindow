import io
import json
import tempfile
import unittest
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError, URLError

from test_engine import BASE_TIME, release, wheel
from test_io import invoke

from wheelwindow.channels import fetch_github, format_reconciliation, reconcile
from wheelwindow.model import File
from wheelwindow.sources import json_text

REPO = "org/Model"
TAG = "python/release@v1+rc1"
BASE = f"https://api.github.com/repos/{REPO}/releases"
DIST = wheel(when=0, spec=">=3.13")
SDIST = File("model-1.tar.gz", "b" * 64, uploaded=BASE_TIME)


def snapshot(*files):
    return {
        "schema": "wheelwindow.github/v1",
        "repository": REPO,
        "tag": TAG,
        "release_id": 123,
        "assets": [{"name": f.filename, "sha256": f.sha256} for f in files],
    }


class PublicListings(unittest.TestCase):
    def test_equal_filenames_do_not_prove_equal_digests_or_availability(self):
        other = wheel("cp312-cp312-win_amd64", when=5)
        yanked = replace(DIST, yanked=True)
        gh = snapshot(yanked, SDIST, other)
        gh["assets"][1]["sha256"] = "c" * 64
        gh["assets"][2]["sha256"] = None
        result = reconcile(release(yanked, SDIST, other), gh)
        self.assertEqual(
            result["summary"],
            dict(
                passed=False,
                matched=1,
                github_only=0,
                pypi_only=0,
                mismatch=1,
                unverified=1,
                yanked=1,
                allowed=0,
                ignored=0,
            ),
        )
        text = format_reconciliation(result, markdown=True)
        for expected in ("c" * 64, SDIST.sha256, "No GitHub SHA-256", "yanked", other.filename):
            self.assertIn(expected, text)
        self.assertFalse(reconcile(release(yanked), snapshot(DIST))["summary"]["passed"])
        self.assertTrue(reconcile(release(DIST), snapshot(yanked))["summary"]["passed"])
        missing_hash = snapshot(other)
        missing_hash["assets"][0]["sha256"] = None
        self.assertFalse(reconcile(release(other), missing_hash)["summary"]["passed"])

    def test_same_count_with_different_names_and_intentional_exclusions(self):
        pypi = wheel("cp312-cp312-win_amd64", when=2)
        gh = snapshot(DIST, SDIST)
        result = reconcile(release(DIST, pypi), gh)
        self.assertEqual(result["summary"]["github_only"], 1)
        self.assertEqual(result["summary"]["pypi_only"], 1)
        self.assertFalse(result["summary"]["passed"])
        allowed = [SDIST.filename]
        still_missing = reconcile(release(DIST, pypi), gh, allow_github_only=allowed)
        self.assertFalse(still_missing["summary"]["passed"])
        result = reconcile(release(DIST), gh, allow_github_only=allowed)
        self.assertTrue(result["summary"]["passed"])
        self.assertEqual(result["summary"]["allowed"], 1)
        self.assertEqual(result["summary"]["github_only"], 1)
        self.assertEqual([r["filename"] for r in result["rows"] if r["allowed"]], allowed)
        for invalid in (allowed * 2, ["*.tar.gz"], [DIST.filename], [pypi.filename]):
            with self.subTest(exception=invalid), self.assertRaises(ValueError):
                reconcile(release(DIST, pypi), gh, allow_github_only=invalid)

    def test_nondistributions_and_other_projects_do_not_pollute_the_report(self):
        gh = snapshot(replace(DIST, filename="Model-1.0-py3-none-any.whl"))
        noise = ("README.md", "docs.zip", "other-1.tar.gz", "<details>hidden", "notes`danger")
        gh["assets"].extend({"name": name, "sha256": None} for name in noise)
        result = reconcile(release(DIST), gh)
        self.assertEqual(result["ignored"], sorted(noise))
        self.assertEqual(result["github_files"], 1)
        # Versions normalize for the scope check. Filename comparisons remain exact.
        self.assertEqual(result["summary"]["github_only"], 1)
        self.assertEqual(result["summary"]["pypi_only"], 1)
        text = format_reconciliation(result, markdown=True)
        for name in noise:
            self.assertNotIn(name, text)

    def test_bad_snapshot_fails_closed(self):
        good = snapshot(DIST)
        row = good["assets"][0]
        for bad in (
            {"assets": []},
            {"assets": [row, row]},
            {"assets": [row, {"name": "model-2.zip", "sha256": None}]},
            {"assets": [row, {"name": "bad.whl", "sha256": None}]},
            {"assets": [row, {"name": "notes\n::notice::", "sha256": None}]},
            {"assets": [row, {"name": "../file.zip", "sha256": None}]},
            {"assets": [row, {"name": "notes.txt", "sha256": "garbage"}]},
            {"assets": [row | {"label": "unexpected"}]},
            {"assets": [{"name": "other-1.zip", "sha256": None}]},
            {"schema": "unexpected"},
            {"unexpected": True},
            {"tag": "v1` [link](file)"},
            {"release_id": True},
        ):
            with self.subTest(data=bad), self.assertRaises(ValueError):
                reconcile(release(DIST), good | bad)
        with self.assertRaises(ValueError):
            reconcile(release(wheel()), good)

    def test_summary_is_bounded_but_json_has_all_evidence(self):
        many = [wheel(f"cp312-cp312-os_{k}", when=k) for k in range(90)]
        result = reconcile(release(*many), snapshot(many[0]))
        self.assertEqual(len(result["rows"]), 90)
        self.assertIn("77 more", format_reconciliation(result, markdown=True, compact=True))
        self.assertIn("9 more", format_reconciliation(result))


def asset(i, name):
    return {"name": name, "id": i, "digest": "sha256:" + "a" * 64, "state": "uploaded", "size": 5}


def published(items):
    return {
        "id": 123,
        "url": BASE.lower() + "/123",
        "tag_name": TAG,
        "draft": False,
        "assets": items,
        "body": "not retained",
    }


def response(data, *, status=200, link=""):
    body = io.BytesIO(data if isinstance(data, bytes) else json_text(data).encode())
    body.headers = {"Link": link}
    body.status = status
    return body


@patch("wheelwindow.channels.build_opener")
class PublicGitHub(unittest.TestCase):
    def test_asset_pagination_uses_only_known_origin_and_returns_minimal_metadata(self, opener):
        files = [asset(i + 1, f"readme-{i}.txt") for i in range(100)]
        files.append(asset(101, DIST.filename))
        files.append(asset(102, SDIST.filename) | {"digest": None})
        api = opener.return_value.open
        api.side_effect = [
            response(published(files[::-1])),
            response(files[:100], link='<https://other.test/never-follow>; rel="next"'),
            response([f | {"download_count": 12} for f in files[100:]]),
        ]
        saved = fetch_github(REPO, TAG)
        self.assertEqual(saved["release_id"], 123)
        self.assertEqual(len(saved["assets"]), 102)
        self.assertNotIn("not retained", json_text(saved))
        result = reconcile(release(DIST, SDIST), saved)
        self.assertEqual(result["summary"]["matched"], 1)
        self.assertEqual(result["summary"]["unverified"], 1)
        self.assertEqual(result["summary"]["ignored"], 100)
        self.assertEqual(
            [call.args[0].full_url for call in api.call_args_list],
            [
                f"{BASE}/tags/python%2Frelease%40v1%2Brc1",
                f"{BASE}/123/assets?per_page=100&page=1",
                f"{BASE}/123/assets?per_page=100&page=2",
            ],
        )
        for call in api.call_args_list:
            self.assertNotIn("Authorization", call.args[0].headers)

    def test_wrong_repo_tag_or_partial_listing_never_passes(self, opener):
        files = [asset(1, DIST.filename)]
        good = published(files)
        for metadata, page in (
            ({"tag_name": "other"}, files),
            ({"url": BASE + "/other"}, files),
            ({"url": None}, files),
            ({"draft": True}, files),
            ({"id": False}, files),
            ({}, []),
            ({}, files * 2),
            ({}, [files[0] | {"id": 99}]),
            ({}, [files[0] | {"size": 42}]),
            ({}, [files[0] | {"state": "starter"}]),
            ({}, [files[0] | {"digest": "invalid"}]),
            ({}, [files[0] | {"digest": None}]),
        ):
            opener.return_value.open.side_effect = [response(good | metadata), response(page)]
            with self.subTest(metadata=metadata, page=page), self.assertRaises(ValueError):
                fetch_github(REPO, TAG)

    def test_short_next_pages_must_cover_each_asset_exactly_once(self, opener):
        files = [asset(1, DIST.filename), asset(2, SDIST.filename)]
        for final in ([], files, files[1:]):
            opener.return_value.open.side_effect = [
                response(published(files)),
                response(files[:1], link='<ignored>; rel="next"'),
                response(final),
            ]
            if final == files[1:]:
                self.assertEqual(len(fetch_github(REPO, TAG)["assets"]), 2)
            else:
                with self.assertRaises(ValueError):
                    fetch_github(REPO, TAG)

    def test_http_and_parse_errors_are_inconclusive(self, opener):
        for invalid in (
            HTTPError(BASE, 403, "rate limit", {}, None),
            HTTPError(BASE, 302, "redirect", {}, None),
            URLError("offline"),
            response({}, status=206),
            response(b'{"id": 1, "id": 2}'),
            response(b"<html>"),
            response([]),
        ):
            opener.return_value.open.side_effect = [invalid]
            with self.subTest(response=invalid), self.assertRaises(ValueError):
                fetch_github(REPO, TAG)

    def test_arbitrary_hosts_and_ambiguous_paths_are_blocked_before_io(self, opener):
        for repo in ("https://github.com/org/model", "owner/..", "../org", "a/b\n", "a/模型"):
            with self.subTest(repo=repo), self.assertRaises(ValueError):
                fetch_github(repo, TAG)
        for tag in ("", "v1?draft=1", "x/../y", "x//y", "v1\n", "a/.", "v1%3F", "v1\u202e"):
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                fetch_github(REPO, tag)
        opener.assert_not_called()


class ReconciliationCLI(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        self.py = base / "pypi.json"
        self.gh = base / "github.json"
        self.md = base / "summary.md"
        self.args = ("reconcile", self.py, "--github-snapshot", self.gh, "--offline")

    @patch("wheelwindow.channels.build_opener")
    @patch("wheelwindow.sources.build_opener")
    def test_capture_once_then_replay_offline(self, pypi, github):
        live = ("reconcile", "pypi:model==1", "--github", REPO, "--tag", TAG)
        with (
            patch("wheelwindow.sources.fetch_pypi", return_value=release(DIST)) as py,
            patch("wheelwindow.cli.fetch_github", return_value=snapshot(DIST, SDIST)) as gh,
        ):
            record = ("--save-pypi", self.py, "--save-github", self.gh)
            code, text, _ = invoke(*live, *record, "--json", "-", "--markdown", self.md)
            py.assert_called_once_with("model==1")
            gh.assert_called_once_with(REPO, TAG)
        self.assertEqual(code, 1)
        self.assertEqual(json.loads(text)["summary"]["github_only"], 1)
        self.assertIn(SDIST.filename, self.md.read_text(encoding="utf8"))
        self.assertEqual(invoke(*self.args, "--json", "-")[:2], (1, text))
        self.assertEqual(invoke(*self.args, "--allow-github-only", SDIST.filename)[0], 0)
        self.assertEqual(invoke(*self.args, "--tag", TAG)[0], 2)
        self.assertEqual(invoke(*live, "--offline")[0], 2)
        self.assertEqual(invoke("reconcile", self.py, "--github", REPO)[0], 2)
        self.assertEqual(
            invoke("reconcile", "pypi:x==1", "--github-snapshot", self.gh, "--offline")[0], 2
        )
        pypi.assert_not_called()
        github.assert_not_called()

    def test_no_input_output_collision_or_overwriting_distributions(self):
        self.gh.write_text(json_text(snapshot(DIST)), encoding="utf8")
        self.py.write_text(json_text(release(DIST).as_dict()), encoding="utf8")
        for flags in (
            ("--json", self.gh),
            ("--markdown", self.py),
            ("--html", self.gh),
            ("--save-pypi", self.py),
            ("--save-pypi", self.gh),
            ("--save-github", self.md),
            ("--json", "-", "--markdown", "-"),
            ("--json", self.md, "--save-pypi", self.md),
            ("--markdown", self.md.with_suffix(".whl")),
        ):
            with self.subTest(options=flags):
                self.assertEqual(invoke(*self.args, *flags)[0], 2)
        self.assertEqual(invoke(*self.args)[0], 0)
        self.assertFalse(self.md.exists())
