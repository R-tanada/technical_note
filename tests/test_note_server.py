import json
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import note_server
from create_note import create_note


class NoteApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        (root / "templates").mkdir()
        template = Path(__file__).resolve().parents[1] / "templates" / "note-template.md"
        (root / "templates" / template.name).write_text(template.read_text(encoding="utf-8-sig"), encoding="utf-8")
        self.root = root
        self.patches = [
            patch.object(note_server, "ROOT", root),
            patch.object(note_server, "create_note", side_effect=lambda title, category: create_note(title, category, root=root)),
        ]
        for item in self.patches:
            item.start()
            self.addCleanup(item.stop)
        self.server = note_server.ThreadingHTTPServer(("127.0.0.1", 0), note_server.NoteHandler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.server.server_close)
        self.addCleanup(self.thread.join, 3)
        self.addCleanup(self.server.shutdown)
        self.base = f"http://127.0.0.1:{self.server.server_port}"

    def test_viewer_script_replaces_newer_cached_copy(self):
        script = self.root / "assets/js/note-code-copy.js"
        script.parent.mkdir(parents=True)
        script.write_bytes(b"window.print()")
        request = Request(self.base + "/assets/js/note-code-copy.js",
                          headers={"If-Modified-Since": "Thu, 01 Jan 2099 00:00:00 GMT"})
        with urlopen(request) as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(response.headers["Cache-Control"], "no-store")
            self.assertEqual(response.read(), script.read_bytes())

    def post(self, origin=None):
        request = Request(self.base + "/api/notes", data=json.dumps(
            {"title": "テスト", "category": "制御"}).encode("utf-8"),
            headers={"Content-Type": "application/json", "Origin": origin or self.base}, method="POST")
        with urlopen(request) as response:
            return response.status, json.load(response)

    def test_create_and_duplicate(self):
        status, body = self.post()
        self.assertEqual(status, 201)
        self.assertTrue((self.root / body["path"]).is_file())
        with self.assertRaises(HTTPError) as error:
            self.post()
        self.assertEqual(error.exception.code, 409)

    def test_read_only_html_and_catalog_refresh(self):
        folder = self.root / "notes"
        folder.mkdir()
        html = folder / "report.html"
        html.write_text("<title>report</title>", encoding="utf-8")
        with patch.multiple(note_server.update_catalog, ROOT=self.root, NOTES_DIR=folder,
                            CATALOG_FILE=self.root / "catalog.js"):
            note_server.update_catalog.main()
            with urlopen(self.base + "/__catalog?0") as r:
                first = json.load(r)
            with urlopen(self.base + "/__catalog?" + first["version"]) as r:
                self.assertNotIn("notes", json.load(r))
            with urlopen(self.base + "/__reader/notes/report.html") as r:
                self.assertIn('sandbox="allow-scripts"', r.read().decode())
            with urlopen(self.base + "/notes/report.html") as r:
                self.assertIn("sandbox", r.headers["Content-Security-Policy"])
            html.with_suffix(".md").touch()
            with self.assertRaises(HTTPError):
                urlopen(self.base + "/__reader/notes/report.html")

    @patch.object(note_server.os, "startfile", create=True)
    def test_open_local_file(self, launch):
        folder = self.root / "マイドライブ"
        folder.mkdir()
        image = folder / "参考 画像.png"
        image.touch()
        exe = folder / "test.exe"
        exe.touch()

        def request(path, origin=self.base):
            return Request(self.base + "/api/open-file",
                data=json.dumps({"url": path.as_uri()}).encode(),
                headers={"Content-Type": "application/json", "Origin": origin})

        for req, status in [(request(exe), 400), (request(image, "https://example.com"), 403)]:
            with self.assertRaises(HTTPError) as error:
                urlopen(req)
            self.assertEqual(error.exception.code, status)
        launch.assert_not_called()
        for path in (image, self.root):
            with urlopen(request(path)) as response:
                self.assertEqual(response.status, 200)
            launch.assert_called_with(str(path.resolve()))

    @patch.object(note_server.os, "startfile", create=True)
    def test_drive_links(self, launch):
        image = self.root / "test.png"
        image.touch()
        with patch.object(Path, "resolve", autospec=True, return_value=image) as resolve:
            for drive in "CDGZ":
                note_server.open_local_file(f"file:///{drive}:/資料/test.png")
                resolve.assert_called_with(Path(f"{drive}:/資料/test.png"), strict=True)
            self.assertEqual(launch.call_count, 4)
            for url in ("file://server/share/a.png", "file:////server/share/a.png",
                        "file:///C:relative.png", "file:///D:/a.txt:stream.png",
                        "file:///C:/../a.png"):
                with self.assertRaises(ValueError):
                    note_server.open_local_file(url)
            self.assertEqual(resolve.call_count, 4)

    def trash_request(self, source):
        return Request(self.base + "/api/trash-note",
            data=json.dumps({"source": source.relative_to(self.root).as_posix()}).encode(),
            headers={"Content-Type": "application/json", "Origin": self.base})

    def test_trash_keeps_attachments_and_updates_catalog(self):
        notes = self.root / "notes"
        catalog = self.root / "catalog.js"
        other = create_note("残す", "参考", root=self.root)
        with patch.multiple(note_server.update_catalog, ROOT=self.root, NOTES_DIR=notes, CATALOG_FILE=catalog):
            for i in range(2):
                source = create_note("資料", "参考", root=self.root)
                source.with_suffix(".html").touch()
                (source.parent / "画像.png").touch()
                with urlopen(self.trash_request(source)) as response:
                    self.assertTrue(json.load(response)["trashed"])
                self.assertFalse(source.parent.exists())
                self.assertTrue(other.exists())
                self.assertEqual(len(list((self.root / ".trash").glob("*/資料/画像.png"))), i + 1)
        self.assertEqual(len(list((self.root / ".trash").glob("*/資料/資料.md"))), 2)
        self.assertNotIn("資料.md", catalog.read_text(encoding="utf-8"))
        self.assertIn("残す.md", catalog.read_text(encoding="utf-8"))

    def test_trash_rejects_shared_folder_and_non_note(self):
        source = create_note("共有", "参考", root=self.root)
        (source.parent / "別記事.md").touch()
        for path in (source, self.root / "templates/note-template.md"):
            with self.assertRaises(HTTPError) as error:
                urlopen(self.trash_request(path))
            self.assertEqual(error.exception.code, 400)
            self.assertTrue(path.exists())

    def test_open_draft(self):
        from unittest.mock import Mock
        source = create_note("下書き", "制御", root=self.root)
        request = Request(self.base + "/api/open-note", data=json.dumps(
            {"source": source.relative_to(self.root).as_posix()}).encode("utf-8"),
            headers={"Content-Type": "application/json", "Origin": self.base}, method="POST")
        with urlopen(request) as response:
            self.assertEqual(response.status, 200)
            self.assertIn("/assets/editor/index.html", json.load(response)["editorUrl"])

    def test_open_draft_rejects_outside_notes(self):
        request = Request(self.base + "/api/open-note", data=b'{"source":"templates/note-template.md"}',
            headers={"Content-Type": "application/json", "Origin": self.base}, method="POST")
        with self.assertRaises(HTTPError) as error:
            urlopen(request)
        self.assertEqual(error.exception.code, 400)

    def test_reject_external_origin(self):
        with self.assertRaises(HTTPError) as error:
            self.post("https://example.com")
        self.assertEqual(error.exception.code, 403)
        self.assertFalse((self.root / "notes").exists())


if __name__ == "__main__":
    unittest.main()
