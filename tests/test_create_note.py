import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from create_note import create_note


class CreateNoteTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        templates = self.root / "templates"
        templates.mkdir()
        source = Path(__file__).resolve().parents[1] / "templates" / "note-template.md"
        (templates / source.name).write_text(source.read_text(encoding="utf-8-sig"), encoding="utf-8")

    def test_creates_from_template(self):
        path = create_note("モーター制御", "制御", root=self.root, created=date(2026, 12, 17))
        self.assertEqual(path, self.root / "notes" / "モーター制御" / "モーター制御.md")
        text = path.read_text(encoding="utf-8")
        self.assertIn('title: "モーター制御"', text)
        self.assertIn('category: "制御"', text)
        self.assertIn("date: 2026-12-17", text)
        self.assertIn("# モーター制御", text)
        self.assertIn('../../assets/css/note-shared-demo.css', text)

    def test_existing_note_is_preserved(self):
        path = create_note("test", "category", root=self.root)
        original = path.read_bytes()
        with self.assertRaises(FileExistsError):
            create_note("test", "category", root=self.root)
        self.assertEqual(path.read_bytes(), original)

    def test_invalid_titles(self):
        for title in ("../outside", "CON", "a/b", "bad.", ""):
            with self.subTest(title=title), self.assertRaises(ValueError):
                create_note(title, "category", root=self.root)
        self.assertFalse((self.root / "notes").exists())

    def test_invalid_category(self):
        with self.assertRaises(ValueError):
            create_note("valid", "\n", root=self.root)


if __name__ == "__main__":
    unittest.main()