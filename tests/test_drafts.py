import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import update_catalog
import link_note_copy


class DraftCatalogTests(unittest.TestCase):
    def test_html_only_is_read_only_and_promotes_to_note(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            notes = root / "notes"
            folder = notes / "測定"
            folder.mkdir(parents=True)
            html = folder / "測定.html"
            html.write_text("<title>実験 &amp; 測定</title>", encoding="utf-8")
            catalog = root / "catalog.js"
            def item():
                update_catalog.main()
                data = json.loads(catalog.read_text(encoding="utf-8").split("window.techNotes = ")[1].rstrip(";\n"))
                self.assertEqual(len(data), 1)
                return data[0]
            with patch.multiple(update_catalog, ROOT=root, NOTES_DIR=notes, CATALOG_FILE=catalog), \
                 patch.object(link_note_copy, "ROOT", root):
                first = item()
                self.assertEqual(first["title"], "実験 & 測定")
                self.assertTrue(first["htmlOnly"])
                self.assertIsNone(first["source"])
                self.assertNotIn(html, link_note_copy.note_files())
                before = link_note_copy.markdown_signature()
                html.write_text("<html></html>", encoding="utf-8")
                self.assertNotEqual(before, link_note_copy.markdown_signature())
                self.assertEqual(item()["title"], "測定")
                html.with_suffix(".md").write_text("---\ntitle: Test\ncategory: Test\ndate: 2026-12-18\n---\n", encoding="utf-8")
                self.assertEqual(item()["source"], "notes/測定/測定.md")
                self.assertIn(html, link_note_copy.note_files())

    def test_html_presence_changes_catalog_and_watch_signature(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            notes = root / "notes"
            folder = notes / "test"
            folder.mkdir(parents=True)
            source = folder / "test.md"
            source.write_text("---\ntitle: Test\ncategory: Test\ndate: 2026-12-18\n---\n", encoding="utf-8")
            catalog = root / "catalog.js"
            with patch.multiple(update_catalog, ROOT=root, NOTES_DIR=notes, CATALOG_FILE=catalog), \
                 patch.object(link_note_copy, "ROOT", root):
                before = link_note_copy.markdown_signature()
                update_catalog.main()
                data = json.loads(catalog.read_text(encoding="utf-8").split("window.techNotes = ")[1].rstrip(";\n"))
                self.assertTrue(data[0]["draft"])
                self.assertEqual(data[0]["source"], "notes/test/test.md")
                source.with_suffix(".html").write_text("<html></html>", encoding="utf-8")
                self.assertNotEqual(before, link_note_copy.markdown_signature())
                update_catalog.main()
                data = json.loads(catalog.read_text(encoding="utf-8").split("window.techNotes = ")[1].rstrip(";\n"))
                self.assertFalse(data[0]["draft"])


if __name__ == "__main__":
    unittest.main()
