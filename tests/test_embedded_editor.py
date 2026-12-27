import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import annotations_api
from embedded_editor import EmbeddedEditor


class EmbeddedEditorTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name).resolve()
        self.editor = EmbeddedEditor(root)
        self.md = root / "notes/試験/試験.md"
        self.md.parent.mkdir(parents=True)
        self.original = b"\xef\xbb\xbf# Old\r\n"
        self.md.write_bytes(self.original)
        self.html = self.md.with_suffix(".html")
        self.editor.convert = Mock(return_value={"html": "<head></head><body>New</body>"})
        self.data = dict(source=self.md.relative_to(root).as_posix(), action="load")
        loaded = self.editor.handle(self.data)
        self.data.update(action="save", text="# New\n", revision=loaded["revision"])

    def test_preview_does_not_write(self):
        self.editor.handle(dict(self.data, action="preview"))
        self.assertEqual(self.md.read_bytes(), self.original)
        self.assertFalse(self.html.exists())

    def test_export(self):
        result = self.editor.handle(self.data)
        self.assertNotEqual(self.data["revision"], result["revision"])
        self.assertEqual(self.md.read_bytes(), b"\xef\xbb\xbf# New\r\n")
        html = self.html.read_text(encoding="utf8")
        self.assertIn("../../assets/js/note-code-copy.js", html)
        self.assertIn("../../assets/css/note-shared-demo.css", html)

    def test_external_change(self):
        self.md.write_bytes(b"changed")
        with self.assertRaises(ValueError):
            self.editor.handle(self.data)
        self.editor.convert.assert_not_called()
        self.assertEqual(self.md.read_bytes(), b"changed")

    def test_failed_export_restores_markdown(self):
        self.html.mkdir()
        with self.assertRaises(OSError):
            self.editor.handle(self.data)
        self.assertEqual(self.md.read_bytes(), self.original)

    def paste(self):
        image = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwC"
                 "AAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
        result = self.editor.handle(dict(self.data, action="paste", image=image))
        self.assertRegex(result["name"], r"^images/image-[a-f0-9]{12}\.png$")
        return self.md.parent / result["name"]

    def test_paste_and_rename_before_first_save(self):
        image = self.paste()
        self.assertTrue(image.is_file())
        self.assertNotEqual(image, self.paste())
        name = image.relative_to(self.editor.root).as_posix()
        loaded = annotations_api.handle(self.editor.root, {"path": name}, False)
        fields = dict(path=name, name="画面", references=loaded["references"], version=loaded["version"])
        text = f"# New\n\n![alt](images/{image.name}){{width=250px}}\n\n図: Test\n"
        result = self.editor.handle(dict(self.data, action="rename", text=text, fields=fields))
        self.assertFalse(image.exists())
        self.assertTrue(image.with_name("画面.png").is_file())
        self.assertEqual(self.md.read_bytes(), self.original)
        self.assertEqual(result["text"], text.replace(image.name, "画面.png"))
        self.editor.handle(dict(self.data, text=result["text"], revision=result["revision"]))
        self.assertIn("画面.png", self.md.read_text(encoding="utf8"))

    def test_rename_keeps_unsaved_edits_out_of_disk_copy(self):
        image = self.paste()
        first = f"# Old\n\n![](images/{image.name})\n"
        saved = self.editor.handle(dict(self.data, text=first))
        name = image.relative_to(self.editor.root).as_posix()
        loaded = annotations_api.handle(self.editor.root, {"path": name}, False)
        fields = dict(path=name, name="変更", references=loaded["references"], version=loaded["version"])
        result = self.editor.handle(dict(self.data, action="rename", text=first + "Draft",
                                         revision=saved["revision"], fields=fields))
        self.assertIn("Draft", result["text"])
        self.assertNotIn("Draft", result["saved"])
        self.assertEqual(result["saved"], self.md.read_bytes().decode("utf-8-sig"))
        self.assertIn("変更.png", result["saved"])
        self.editor.handle(dict(self.data, text=result["text"], revision=result["revision"]))

    def test_path_suggestions_are_local_and_exclude_private_files(self):
        def entries(directory):
            return self.editor.handle(dict(self.data, action="paths", directory=directory))["entries"]
        (self.md.parent / "画像 A.png").touch()
        (self.md.parent / ".annotations").mkdir()
        (self.md.parent / "資料").mkdir()
        self.assertEqual(set(entries("")), {"../", "画像 A.png", "資料/"})
        self.assertIn("試験/", entries("../"))
        for directory in ["../../", "%2e%2e/%2e%2e/", "/notes/", ".annotations/", "C:/", "資料\\"]:
            self.assertEqual(entries(directory), [])

    def test_reject_non_note(self):
        with self.assertRaises(ValueError):
            self.editor.handle(dict(self.data, source="notes/../README.md"))
