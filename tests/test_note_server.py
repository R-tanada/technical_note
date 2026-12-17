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
            patch.object(note_server, "open_in_vscode"),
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

    def test_open_draft(self):
        from unittest.mock import Mock
        source = create_note("下書き", "制御", root=self.root)
        request = Request(self.base + "/api/open-note", data=json.dumps(
            {"source": source.relative_to(self.root).as_posix()}).encode("utf-8"),
            headers={"Content-Type": "application/json", "Origin": self.base}, method="POST")
        with urlopen(request) as response:
            self.assertEqual(response.status, 200)
        note_server.open_in_vscode.assert_called_once_with(source.resolve(), workspace=self.root)

    def test_open_draft_rejects_outside_notes(self):
        request = Request(self.base + "/api/open-note", data=b'{"source":"templates/note-template.md"}',
            headers={"Content-Type": "application/json", "Origin": self.base}, method="POST")
        with self.assertRaises(HTTPError) as error:
            urlopen(request)
        self.assertEqual(error.exception.code, 400)
        note_server.open_in_vscode.assert_not_called()
    def test_reject_external_origin(self):
        with self.assertRaises(HTTPError) as error:
            self.post("https://example.com")
        self.assertEqual(error.exception.code, 403)
        self.assertFalse((self.root / "notes").exists())


if __name__ == "__main__":
    unittest.main()