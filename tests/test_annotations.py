import base64
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import annotations_api as api


class AnnotationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.name = "notes/例/画面.png"
        self.path = self.root / self.name
        self.path.parent.mkdir(parents=True)
        self.source = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
        self.path.write_bytes(self.source)
        self.output = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=")
        self.data = {"path": self.name, "version": api.digest(self.source),
                     "state": {"markers": [{"typeName": "FrameMarker"}]},
                     "image": api.PREFIX + base64.b64encode(self.output).decode()}

    def test_reopen_and_conflict(self):
        api.handle(self.root, self.data, True)
        self.assertEqual(self.path.read_bytes(), self.output)
        result = api.handle(self.root, self.data, False)
        self.assertEqual(result["state"], self.data["state"])
        self.assertEqual(base64.b64decode(result["image"].split(",")[1]), self.source)
        with self.assertRaises(ValueError):
            api.handle(self.root, self.data, True)
        self.path.write_bytes(self.source)
        with self.assertRaises(ValueError):
            api.handle(self.root, self.data, False)

    def test_invalid_inputs(self):
        for name in ("notes/../例/a.png", "notes/.annotations/a.png",
                     "assets/例/a.png", "notes/例/a.png:file.png", self.name + ".md"):
            with self.assertRaises(ValueError):
                api.handle(self.root, {"path": name}, False)
        with self.assertRaises(ValueError):
            api.handle(self.root, dict(self.data, image=api.PREFIX + "AAAA"), True)
        self.assertEqual(self.path.read_bytes(), self.source)

    def prepare_rename(self):
        self.doc = self.path.with_suffix(".md")
        self.doc.write_bytes(("例： " + chr(96) + "![例](画面.png)" + chr(96) +
                              "\r\n![画面](画面.png){width=400px}\r\n").encode())
        load = api.handle(self.root, self.data, False)
        return dict(path=self.name, name="設定 1", version=load["version"], references=load["references"])

    def test_rename_without_render(self):
        data = self.prepare_rename()
        html = self.doc.with_suffix(".html")
        html.write_text('<img src="%E7%94%BB%E9%9D%A2.png"><code>画面.png</code>', encoding="utf8")
        result = api.handle(self.root, data, True)
        self.assertEqual(result["path"], "notes/例/設定 1.png")
        self.assertEqual((self.root / result["path"]).read_bytes(), self.source)
        self.assertFalse(self.path.exists())
        self.assertFalse((self.path.parent / ".annotations").exists())
        self.assertIn("![例](画面.png)", self.doc.read_text("utf8"))
        self.assertIn("![画面](設定%201.png){width=400px}\r\n", self.doc.read_bytes().decode())
        self.assertIn('src="設定%201.png"', html.read_text("utf8"))

    def test_rename_with_render_and_reopen(self):
        data = self.prepare_rename()
        result = api.handle(self.root, dict(self.data, **data), True)
        data.update(path=result["path"], name="次", version=result["version"])
        load = api.handle(self.root, data, False)
        self.assertEqual(load["state"], self.data["state"])
        data.update(references=load["references"])
        result = api.handle(self.root, data, True)
        self.assertEqual((self.root / result["path"]).read_bytes(), self.output)
        self.assertEqual(api.handle(self.root, result, False)["image"], load["image"])

    def test_rename_guards(self):
        data = self.prepare_rename()
        for name in ("", "..", "a:b", "CON", "foo/", "abc.", " foo"):
            with self.assertRaises(ValueError):
                api.handle(self.root, dict(data, name=name), True)
        target = self.path.with_name("設定 1.png")
        target.write_bytes(b"keep")
        with self.assertRaises(ValueError):
            api.handle(self.root, data, True)
        self.assertEqual(target.read_bytes(), b"keep")
        for text in ("changed ![a](画面.png)", "~~~\n![a](画面.png)\n~~~"):
            self.doc.write_text(text, encoding="utf8")
            with self.assertRaises(ValueError):
                api.handle(self.root, dict(data, name="別"), True)
            self.assertEqual(self.doc.read_text("utf8"), text)
        self.assertEqual(self.path.read_bytes(), self.source)

    def test_rename_rolls_back_documents(self):
        data = self.prepare_rename()
        second = self.doc.with_name("別.md")
        second.write_bytes(self.doc.read_bytes())
        data["references"] = api.handle(self.root, data, False)["references"]
        before = self.doc.read_bytes()
        replace = api.replace
        calls = []

        def fail_second(path, content):
            calls.append(path)
            if len(calls) == 2:
                raise PermissionError()
            replace(path, content)

        with patch.object(api, "replace", fail_second), self.assertRaises(PermissionError):
            api.handle(self.root, data, True)
        self.assertEqual(self.doc.read_bytes(), before)
        self.assertEqual(second.read_bytes(), before)
        self.assertTrue(self.path.exists())
        self.assertFalse(self.path.with_name("設定 1.png").exists())

    def test_rollback(self):
        replace = api.replace

        def fail_image(path, data):
            if path == self.path:
                raise PermissionError()
            replace(path, data)

        with patch.object(api, "replace", fail_image), self.assertRaises(PermissionError):
            api.handle(self.root, self.data, True)
        self.assertIsNone(api.handle(self.root, self.data, False)["state"])
        self.assertEqual(self.path.read_bytes(), self.source)
