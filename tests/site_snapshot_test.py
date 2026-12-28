"""Snapshot integration tests against a local HTTP server, never the live game."""
from contextlib import closing, redirect_stdout, redirect_stderr
import gzip
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import io
import json
from pathlib import Path
import re
import tempfile
import threading
import unittest
import zipfile

spec = importlib.util.spec_from_file_location("site_snapshot", Path(__file__).resolve().parents[1]/"tools/site_snapshot.py")
site = importlib.util.module_from_spec(spec)
spec.loader.exec_module(site)


class SnapshotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.state = {"version": "1", "broken": False, "move_during_capture": False}
        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_GET(self):
                version = cls.state["version"]
                prefix = f"/game/123-v{version}/"
                path = self.path.split("?")[0]
                if path == "/fallback/index.html":
                    self.send_response(302)
                    self.send_header("Location", prefix+"index.html")
                    self.end_headers()
                    return
                if path == "/entry.html":
                    body = ('<iframe src="'+cls.host+prefix+'index.html"></iframe>').encode()
                    content_type = "text/html"
                elif path == prefix+"index.html":
                    body = b'<script src="js/pack1.js"></script><link rel="stylesheet" href="css/app.css">'
                    content_type = "text/html"
                elif path == prefix+"js/pack1.js":
                    source = "const value="+json.dumps(version)+";new Worker('js/worker.js');fetch('optional.png');"
                    body = ("(function(L){})("+json.dumps([["js/main.js", source]])+");").encode()
                    content_type = "application/javascript"
                    if cls.state["move_during_capture"]:
                        cls.state["version"] = str(int(version)+1)
                elif path == prefix+"mods/index.json":
                    body = json.dumps({"mods": [{"id": "demo", "files": ["data.js", "sounds/a.ogg"]}]}).encode()
                    content_type = "application/json"
                elif path == prefix+"mods/demo/data.js" and not cls.state["broken"]:
                    body, content_type = b"const data=1;", "application/javascript"
                elif path == prefix+"mods/demo/sounds/a.ogg":
                    body, content_type = b"OggS-test", "audio/ogg"
                elif path == prefix+"js/worker.js":
                    body, content_type = b"postMessage('ok');", "application/javascript"
                elif path == prefix+"css/app.css":
                    body, content_type = b'body{background:url(../images/a.png)}', "text/css"
                elif path == prefix+"images/a.png":
                    body, content_type = b"PNG-test", "image/png"
                else:
                    self.send_error(404)
                    return
                self.send_response(200)
                self.send_header("Content-Type", content_type)
                if path.endswith("pack1.js"):
                    body = gzip.compress(body)
                    self.send_header("Content-Encoding", "gzip")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.host = "http://127.0.0.1:"+str(cls.server.server_address[1])
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.state.update(version="1", broken=False, move_during_capture=False)
        self.config = {"entry_url": self.host+"/entry.html", "fallback_game_url": self.host+"/fallback/index.html",
                       "game_url_pattern": re.escape(self.host)+r"/game/123-v[0-9]+/index\.html",
                       "allowed_origins": [self.host], "seed_paths": ["mods/index.json"],
                       "workers": 3, "timeout_seconds": 3, "max_file_bytes": 1_000_000,
                       "max_total_bytes": 10_000_000, "max_resources": 100,
                       "baseline_archive": str(self.root/"baseline.zip"), "snapshot_root": str(self.root/"captures")}
        self.config_path = self.root/"config.json"
        site.write_json(self.config_path, self.config)

    def capture(self, name):
        directory = self.root/name
        with redirect_stdout(io.StringIO()):
            manifest = site.Capture(self.config, directory).run()
        return directory, manifest

    def run_main(self, *args):
        with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
            return site.main(["--config", str(self.config_path), *map(str, args)])

    def test_capture_manifest_dependencies_and_gzip_pack(self):
        path, manifest = self.capture("one")
        self.assertTrue(manifest["complete_declared_graph"])
        keys = {x["key"] for x in manifest["resources"]}
        self.assertIn("game/mods/demo/sounds/a.ogg", keys)
        self.assertIn("game/images/a.png", keys)
        self.assertIn("game/js/worker.js", keys)
        self.assertEqual([x["key"] for x in manifest["modules"]], ["js/main.js"])
        self.assertTrue(any(x["url"].endswith("optional.png") and not x["required"] for x in manifest["failures"]))
        self.assertTrue(all(x["stable"] for x in manifest["consistency_checks"]))
        with closing(site.Snapshot(path)) as snapshot:
            snapshot.verify()

    def test_version_change_compares_logical_paths_and_modules(self):
        old, _ = self.capture("old")
        self.state["version"] = "2"
        new, _ = self.capture("new")
        with closing(site.Snapshot(old)) as a, closing(site.Snapshot(new)) as b:
            report = site.compare(a, b, self.root/"report")
        self.assertEqual([x["key"] for x in report["modules"]["changed"]], ["js/main.js"])
        self.assertIn("game/mods/demo/data.js", report["resources"]["unchanged"])
        self.assertFalse(report["resources"]["added"])
        self.assertFalse(report["resources"]["no_longer_referenced"])
        self.assertTrue((self.root/"report/report.md").exists())

    def test_failed_capture_preserves_latest_and_does_not_call_missing_deleted(self):
        self.assertEqual(self.run_main(), 0)
        pointer = self.root/"captures/latest.json"
        original = pointer.read_bytes()
        self.state.update(version="2", broken=True)
        self.assertEqual(self.run_main(), 2)
        self.assertEqual(pointer.read_bytes(), original)
        captures = sorted((self.root/"captures").glob("*/comparison/comparison.json"))
        report = site.read_json(captures[-1])
        self.assertIn("game/mods/demo/data.js", report["resources"]["not_observed"])
        self.assertNotIn("no_longer_referenced", report["resources"])

    def test_archive_is_portable_verified_and_never_overwritten(self):
        archive = self.root/"baseline.zip"
        exported = self.root/"baseline-manifest.json"
        self.assertEqual(self.run_main("--archive", archive, "--export-manifest", exported), 0)
        with closing(site.Snapshot(archive)) as snapshot:
            snapshot.verify()
        self.assertTrue(site.read_json(exported)["complete_declared_graph"])
        with self.assertRaises(FileExistsError):
            self.run_main("--archive", archive)
        # A new checkout has no latest pointer and automatically uses the repository baseline.
        self.config["snapshot_root"] = str(self.root/"new-machine")
        site.write_json(self.config_path, self.config)
        self.assertEqual(self.run_main(), 0)
        reports = list((self.root/"new-machine").glob("*/comparison/comparison.json"))
        self.assertEqual(len(reports), 1)
        self.assertEqual(site.read_json(reports[0])["before"], str(archive.resolve()))

    def test_integrity_corruption_is_not_silently_accepted(self):
        path, manifest = self.capture("one")
        (path/manifest["modules"][0]["storage"]).write_bytes(b"changed")
        with closing(site.Snapshot(path)) as snapshot, self.assertRaisesRegex(ValueError, "checksum"):
            snapshot.verify()

    def test_resource_limits_mark_incomplete(self):
        self.config["max_resources"] = 5
        _, manifest = self.capture("limited")
        self.assertTrue(manifest["limit_hit"])
        self.assertFalse(manifest["complete_declared_graph"])

    def test_release_moves_during_capture_is_not_complete(self):
        self.state["move_during_capture"] = True
        _, manifest = self.capture("moved")
        self.assertFalse(manifest["complete_declared_graph"])
        self.assertTrue(any(not x["stable"] for x in manifest["consistency_checks"]))

    def test_literal_path_parsing_and_exclusions(self):
        for value in ["mods/a.js", "./a.css", "../fonts/a.woff2", "https://x.test/a.js?v=2"]:
            self.assertTrue(site.static_literal(value), value)
        for value in ["data:image/png;base64,AA", ".png", "js/", "name + '.js'", "a/{id}.png"]:
            self.assertFalse(site.static_literal(value), value)
        for value in ["../x", "/tmp/x", "a/../../x", "a\\b", "C:/secret"]:
            with self.assertRaises(ValueError):
                site.safe_path(value)
        self.assertEqual(site.string_value(r'"mods\/a.js"'), "mods/a.js")
        self.assertEqual(site.string_value("'mods/a.js'"), "mods/a.js")

    def test_pack_parser_never_executes_javascript(self):
        entries = [["js/a.js", "throw Error('not executed');"]]
        self.assertEqual(site.unpack_modules("(function(L){})("+json.dumps(entries)+");"), entries)
        for source in ["eval('x')", '(function(L){})([["../escape.js", "x"]]);']:
            with self.assertRaises(ValueError):
                site.unpack_modules(source)

    def test_lock_does_not_remove_existing_lock(self):
        directory = self.root/"locked"
        directory.mkdir()
        (directory/"capture.lock").write_text("123")
        with self.assertRaises(FileExistsError):
            with site.capture_lock(directory):
                self.fail("lock should not open")
        self.assertEqual((directory/"capture.lock").read_text(), "123")

    def test_latest_manifest_tampering_is_rejected(self):
        self.assertEqual(self.run_main(), 0)
        pointer = site.read_json(self.root/"captures/latest.json")
        manifest = self.root/"captures"/pointer["snapshot"]/"manifest.json"
        manifest.write_bytes(manifest.read_bytes()+b" ")
        with self.assertRaisesRegex(ValueError, "latest manifest checksum"):
            self.run_main()

    def test_minified_diff_has_bounded_context_and_exact_span(self):
        class Reader:
            def __init__(self, body):
                self.body = body

            def read(self, entry):
                return self.body
        prefix, suffix = b"a"*10000, b"z"*10000
        a, b = prefix+b"0"*32+suffix, prefix+b"1"*32+suffix
        output = self.root/"minified.diff"
        detail = site.changed_details(Reader(a), Reader(b), {"key": "bundle.js"}, {"key": "bundle.js"}, output)
        self.assertEqual(detail["first_difference_byte"], len(prefix))
        self.assertEqual(detail["old_changed_span_bytes"], 32)
        self.assertEqual(detail["new_changed_span_bytes"], 32)
        self.assertEqual(detail["diff_format"], "bounded-context")
        self.assertLess(output.stat().st_size, 5000)

    def test_redirect_scope_is_enforced(self):
        request = site.urllib.request.Request(self.host+"/entry.html")
        guard = site.ScopedRedirect({self.host})
        with self.assertRaisesRegex(ValueError, "outside configured"):
            guard.redirect_request(request, None, 302, "Found", {}, "https://outside.invalid/a.js")


if __name__ == "__main__":
    unittest.main()
