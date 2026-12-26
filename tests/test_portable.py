import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import zipfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import portable


class PortableTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.config = self.root / "shortcuts.json"

    def test_bindings(self):
        self.config.write_text('{"math":"shift+ctrl+q","red":""}')
        keys = portable.shortcuts(self.root)
        self.assertEqual(keys["math"], "Ctrl+Shift+Q")
        self.assertEqual(keys["red"], "")
        self.assertEqual(keys["save"], "Ctrl+S")
        for value in ("Ctrl+P", "Ctrl+S", "Q", "Ctrl+Space"):
            self.config.write_text(json.dumps({"math": value}))
            self.assertIsNone(portable.shortcuts(self.root))

    def test_workspace_upgrade(self):
        root = self.root
        (root / "engine.id").write_text("sample")
        (root / "engine-sample").mkdir()
        with zipfile.ZipFile(root / "web.zip", "w") as bundle:
            bundle.writestr("index.html", "bundled")
            bundle.writestr("assets/site.css", "white")
        with patch.object(sys, "frozen", True, create=True), patch.object(sys, "_MEIPASS", str(root), create=True):
            portable.prepare(root, root)
            (root / "assets/site.css").write_text("custom")
            self.config.write_text("{}")
            page = root / "index.html"
            page.write_text("old")
            portable.prepare(root, root)
            self.assertEqual(page.read_text(), "bundled")
            self.assertEqual((root / "assets/site.css").read_text(), "custom")
            self.assertEqual(self.config.read_text(), "{}")
            (root / "tools").mkdir()
            (root / "tools/build_desktop.py").touch()
            page.write_text("development")
            portable.prepare(root, root)
            self.assertEqual(page.read_text(), "development")

