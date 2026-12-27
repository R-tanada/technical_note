import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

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

    def test_executable_uses_parent_project(self):
        exe = self.root / "日本語の フォルダ/app/Technical Notes.exe"
        exe.parent.mkdir(parents=True)
        exe.touch()
        with patch.object(sys, "frozen", True, create=True), patch.object(sys, "executable", str(exe)):
            self.assertEqual(portable.workspace_root(__file__), exe.parents[1].resolve())

    def test_source_uses_project(self):
        self.assertEqual(portable.workspace_root(__file__), Path(__file__).resolve().parents[1])

    def test_preferences_round_trip_and_rejected_changes(self):
        state = portable.preferences(self.root, {"action": "load"})
        theme = dict(state["theme"], size=19, color="#08796F", face="Meiryo")
        keys = dict(state["keys"], math="Ctrl+Q", red="")
        request = dict(action="save", theme=theme, keys=keys)
        portable.preferences(self.root, request)
        self.assertEqual(portable.theme(self.root), theme)
        self.assertEqual(portable.shortcuts(self.root), keys)
        for invalid in (dict(theme=dict(theme, width="url(x)")),
                        dict(keys=dict(keys, math="Ctrl+S")),
                        dict(keys=dict(keys, math="Ctrl+P"))):
            with self.assertRaises(ValueError):
                portable.preferences(self.root, {**request, **invalid})
            self.assertEqual(portable.theme(self.root), theme)
            self.assertEqual(portable.shortcuts(self.root), keys)
