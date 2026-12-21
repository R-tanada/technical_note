"""Watch MPE exports and refresh the homepage catalog in this workspace."""
import argparse
import json
import os
import re
from pathlib import Path
import subprocess
import sys
import time
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "assets" / "js" / "note-code-copy.js"
MARKER = "<!-- technical-note-copy -->"


def link_table_settings(html: str, source: str) -> str:
    """MPE strips comments during export. Attach only presentation metadata."""
    if '<!-- table-config:' not in source:
        return html
    lines = source.splitlines()
    settings = []
    fence = None
    for i, line in enumerate(lines):
        if fence:
            if line.strip().startswith(fence):
                fence = None
            continue
        match = re.match(r'^ {0,3}(\x60{3,}|~{3,})', line)
        if match:
            fence = match[1]
            continue
        if (not i or '|' not in lines[i-1] or '|' not in line or
                not re.fullmatch(r'\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*', line)):
            continue
        meta = re.fullmatch(r'<!-- table-config: (\{.*\}) -->', lines[i-2]) if i >= 2 else None
        settings.append(meta[1] if meta else None)
    tables = list(re.finditer(r'<table\b[^>]*>\s*<thead\b', html, re.I))
    if len(tables) != len(settings):
        return html
    for table, data in reversed(list(zip(tables, settings))):
        if data:
            try:
                json.loads(data)
            except ValueError:
                continue
            pos = table.start() + len('<table')
            html = html[:pos] + ' data-note-table="' + quote(data, safe='') + '"' + html[pos:]
    return html


def link_script(path: Path) -> None:
    if path.suffix.lower() == ".md":
        path = path.with_suffix(".html")
    path = path.resolve()
    if ROOT not in path.parents or path.suffix.lower() != ".html":
        raise ValueError("Specify an HTML file inside this workspace.")
    html = path.read_text(encoding="utf-8")
    if MARKER in html:
        return
    if "</body>" not in html.lower():
        raise ValueError("The HTML file has no closing body tag.")
    source = path.with_suffix(".md")
    if source.is_file() and source.resolve() == source:
        html = link_table_settings(html, source.read_text(encoding="utf-8"))
    relative = Path(os.path.relpath(SCRIPT, path.parent)).as_posix()
    src = quote(relative, safe="/.")
    tag = f'{MARKER}\n<script defer src="{src}"></script>\n'
    index = html.lower().rfind("</body>")
    path.write_text(html[:index] + tag + html[index:], encoding="utf-8")
    print(f"Updated {path}", flush=True)


def note_files():
    for directory in (ROOT / "notes", ROOT / "examples"):
        if directory.exists():
            yield from directory.rglob("*.html")


def markdown_signature():
    entries = []
    for path in sorted((ROOT / "notes").rglob("*.md")):
        try:
            stat = path.stat()
            entries.append((path.relative_to(ROOT).as_posix(), stat.st_mtime_ns, stat.st_size, path.with_suffix(".html").is_file()))
        except FileNotFoundError:
            continue
    return tuple(entries)


def refresh_catalog():
    result = subprocess.run(
        [sys.executable, "-X", "utf8", str(ROOT / "tools" / "update_catalog.py")],
        cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace",
    )
    if result.returncode:
        print("Catalog update failed: " + result.stderr.strip(), flush=True)
    else:
        if result.stderr.strip():
            print(result.stderr.strip(), flush=True)
        print(result.stdout.strip(), flush=True)


def watch():
    previous = {}
    completed = {}
    pending_catalog = None
    handled_catalog = None
    print(f"Watching MPE HTML exports and note metadata in {ROOT}", flush=True)
    print("Press Ctrl+C to stop.", flush=True)
    while True:
        signature = markdown_signature()
        # Wait for Markdown changes to settle before reading metadata.
        if signature == pending_catalog and signature != handled_catalog:
            refresh_catalog()
            handled_catalog = signature
        pending_catalog = signature

        present = set()
        for path in note_files():
            try:
                stat = path.stat()
                signature = (stat.st_mtime_ns, stat.st_size)
                present.add(path)
                if completed.get(path) == signature:
                    continue
                if previous.get(path) != signature:
                    previous[path] = signature
                    continue
                html = path.read_text(encoding="utf-8")
                if "note-shared-demo.css" not in html:
                    completed[path] = signature
                    continue
                if "</body>" not in html.lower():
                    continue
                link_script(path)
                stat = path.stat()
                completed[path] = (stat.st_mtime_ns, stat.st_size)
            except (OSError, UnicodeError, ValueError) as error:
                print(f"Waiting for {path}: {error}", flush=True)
        for path in set(previous) - present:
            previous.pop(path, None)
            completed.pop(path, None)
        time.sleep(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file", nargs="?", type=Path, help="HTML file or Markdown source")
    parser.add_argument("--watch", action="store_true", help="Watch exports and note metadata")
    args = parser.parse_args()
    if args.watch:
        if args.file:
            parser.error("Use either a file or --watch.")
        try:
            watch()
        except KeyboardInterrupt:
            pass
    elif args.file:
        link_script(args.file)
    else:
        parser.error("Specify a file or --watch.")
