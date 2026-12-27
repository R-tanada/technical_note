"""Build the Windows folder distribution without bundling the workspace."""
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app"
NAME = "Technical Notes"


def build():
    if not (APP / "runtime/public/vendor.js").is_file():
        raise SystemExit("Run Build Technical Notes.bat to prepare app/runtime first.")
    with tempfile.TemporaryDirectory(dir=APP, prefix=".build-") as folder:
        work = Path(folder)
        subprocess.run([
            sys.executable, "-m", "PyInstaller", "--onedir", "--windowed",
            "--name", NAME, "--icon", str(ROOT / "assets/icons/technical-note.ico"),
            "--distpath", str(work / "dist"), "--specpath", str(work),
            "--workpath", str(work / "work"),
            "--hidden-import", "webview.platforms.edgechromium", "tools/desktop.py",
        ], cwd=ROOT, check=True)
        built = work / "dist" / NAME
        internal = APP / "_internal"
        previous = work / "old"
        if internal.exists():
            internal.rename(previous)
        try:
            (built / "_internal").rename(internal)
            (built / (NAME + ".exe")).replace(APP / (NAME + ".exe"))
        except OSError:
            if internal.exists():
                internal.rename(built / "_internal")
            if previous.exists():
                previous.rename(internal)
            raise
    print(f"Built {APP / NAME}.exe. Keep the entire project folder together.")


if __name__ == "__main__":
    build()
