"""Build the standalone Windows executable. Never include notes or local settings."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

root = Path(__file__).resolve().parents[1]
work = root / "build/desktop"
runtime = root / "app/runtime"
work.mkdir(parents=True, exist_ok=True)
engine = work / "engine.zip"
web = work / "web.zip"


def pack_engine():
    # Keep Node's relative package paths, binary dependencies and license files.
    with zipfile.ZipFile(engine, "w", zipfile.ZIP_DEFLATED, compresslevel=4) as archive:
        for directory, _, files in os.walk(runtime):
            for name in sorted(files):
                if name.endswith((".map", ".d.ts", ".d.mts", ".tsbuildinfo")):
                    continue
                path = Path(directory) / name
                archive.write(path, path.relative_to(runtime))
    with engine.open("rb") as stream:
        from hashlib import file_digest
        key = file_digest(stream, "sha256").hexdigest()
    (work / "engine.id").write_text(key[:20], encoding="ascii")
    print(f"Engine: {engine.stat().st_size:,} bytes", flush=True)


def build():
    if "--reuse-engine" not in sys.argv:
        pack_engine()
    if "--engine-only" in sys.argv:
        return
    with zipfile.ZipFile(web, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.write(root / "index.html", "index.html")
        archive.write(root / "templates/note-template.md", "templates/note-template.md")
        for file in sorted((root / "assets").rglob("*")):
            if file.is_file() and file.name != "notes-data.js" and file.resolve() == file:
                archive.write(file, file.relative_to(root))
    subprocess.run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--onefile", "--windowed",
                    "--name", "Technical Notes", "--icon", str(root/"assets/icons/technical-note.ico"),
                    "--distpath", str(work/"dist"), "--specpath", str(work), "--workpath", str(work/"work"),
                    "--resource", f"{engine},10,401", "--add-data", f"{work/'engine.id'};.",
                    "--add-data", f"{web};.", "--hidden-import", "webview.platforms.edgechromium",
                    "tools/desktop.py"], cwd=root, check=True)
    target = root / "app/Technical Notes.exe"
    staged = target.with_suffix(".new")
    shutil.copyfile(work/"dist"/target.name, staged)
    staged.replace(target)
    print(f"Built {target} ({target.stat().st_size:,} bytes)")


if __name__ == "__main__":
    build()
