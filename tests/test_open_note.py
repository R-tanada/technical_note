import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
from open_note import open_in_vscode


class OpenNoteTests(unittest.TestCase):
    @patch("open_note.subprocess.Popen")
    @patch("open_note.find_vscode", return_value="Code.exe")
    def test_opens_absolute_path_in_existing_window(self, find, popen):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "テスト.md"
            open_in_vscode(path)
            popen.assert_called_once_with(["Code.exe", "--reuse-window", str(path.resolve())])

    @patch("open_note.subprocess.Popen")
    @patch("open_note.find_vscode", side_effect=FileNotFoundError("missing"))
    def test_missing_vscode_does_not_launch(self, find, popen):
        with self.assertRaises(FileNotFoundError):
            open_in_vscode(Path("test.md"))
        popen.assert_not_called()


if __name__ == "__main__":
    unittest.main()