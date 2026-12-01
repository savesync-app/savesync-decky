"""The plugin's update check, against a fake GitHub release. Run: python3 -m unittest discover tests"""

import hashlib
import http.server
import io
import json
import os
import sys
import threading
import unittest
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(1, os.path.dirname(HERE))

SERVER = http.server.ThreadingHTTPServer(("127.0.0.1", 0), http.server.BaseHTTPRequestHandler)
BASE = f"http://127.0.0.1:{SERVER.server_address[1]}"
os.environ["SAVESYNC_DECKY_RELEASES"] = BASE + "/latest"
os.environ["SAVESYNC_DECKY_DOWNLOADS"] = BASE + "/"
os.environ["DECKY_PLUGIN_VERSION"] = "0.1.0"

import main  # noqa: E402

RELEASE = {}  # what /latest and /zip serve


def plugin_zip(version="0.2.0", flags=(), name="SaveSync", skip=()):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        files = {
            "plugin.json": json.dumps({"name": name, "flags": list(flags)}),
            "package.json": json.dumps({"version": version}),
            "main.py": "",
            "dist/index.js": "",
            "bin/savesync": "",
        }
        for f, text in files.items():
            if f not in skip:
                z.writestr(f"SaveSync/{f}", text)
    return buf.getvalue()


def publish(data, tag="v0.2.0", digest=None, url=None):
    RELEASE["zip"] = data
    RELEASE["json"] = {
        "tag_name": tag,
        "assets": [
            {
                "name": "SaveSync-decky.zip",
                "browser_download_url": url or BASE + "/zip",
                "digest": "sha256:" + hashlib.sha256(data).hexdigest() if digest is None else digest,
            }
        ],
    }


class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        body = json.dumps(RELEASE["json"]).encode() if self.path == "/latest" else RELEASE["zip"]
        self.send_response(200)
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


SERVER.RequestHandlerClass = Handler
threading.Thread(target=SERVER.serve_forever, daemon=True).start()


class UpdateTests(unittest.TestCase):
    def test_versions_compare_as_numbers(self):
        self.assertLess(main.version_key("0.9.0"), main.version_key("v0.10.0"))
        self.assertEqual(main.version_key("1.2"), (1, 2, 0))
        self.assertEqual(main.version_key("v1.2.3-rc1"), (1, 2, 3))

    def test_a_newer_release_is_found(self):
        publish(plugin_zip())
        info = main.check_update()
        self.assertEqual((info["current"], info["latest"], info["available"], info["error"]), ("0.1.0", "0.2.0", True, None))

    def test_the_same_version_is_up_to_date(self):
        publish(plugin_zip("0.1.0"), tag="v0.1.0")
        self.assertFalse(main.check_update()["available"])
        self.assertEqual(main.prepare_update(), {"error": "SaveSync is up to date"})

    def test_a_good_update_is_handed_to_decky(self):
        data = plugin_zip()
        publish(data)
        rel = main.prepare_update()
        self.assertEqual(rel, {"version": "0.2.0", "url": BASE + "/zip", "sha256": hashlib.sha256(data).hexdigest()})

    def test_a_wrong_checksum_never_reaches_decky(self):
        publish(plugin_zip(), digest="sha256:" + "0" * 64)
        with self.assertRaisesRegex(ValueError, "checksum"):
            main.prepare_update()

    def test_a_plugin_asking_for_root_is_refused(self):
        publish(plugin_zip(flags=["root"]))
        with self.assertRaisesRegex(ValueError, "root"):
            main.prepare_update()

    def test_another_plugin_is_refused(self):
        publish(plugin_zip(name="Other"))
        with self.assertRaisesRegex(ValueError, "not the SaveSync plugin"):
            main.prepare_update()

    def test_a_zip_without_the_agent_is_refused(self):
        publish(plugin_zip(skip=["bin/savesync"]))
        with self.assertRaisesRegex(ValueError, "bin/savesync"):
            main.prepare_update()

    def test_the_zip_version_must_match_the_release(self):
        publish(plugin_zip("0.1.5"))
        with self.assertRaisesRegex(ValueError, "version"):
            main.prepare_update()

    def test_a_release_without_checksum_is_not_offered(self):
        publish(plugin_zip(), digest="")
        info = main.check_update()
        self.assertFalse(info["available"])
        self.assertIn("checksum", info["error"])

    def test_a_release_linking_elsewhere_is_not_offered(self):
        publish(plugin_zip(), url="https://example.com/SaveSync-decky.zip")
        info = main.check_update()
        self.assertFalse(info["available"])
        self.assertIn("somewhere else", info["error"])


if __name__ == "__main__":
    unittest.main()
