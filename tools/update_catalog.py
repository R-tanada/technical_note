"""Refresh the homepage note catalog without changing note HTML."""
from __future__ import annotations

import json
from datetime import date
from html.parser import HTMLParser
import threading
from uuid import uuid4
from pathlib import Path
import sys

if __package__:
    from .portable import workspace_root
else:
    from portable import workspace_root

ROOT = workspace_root(__file__)
NOTES_DIR = ROOT / "notes"
CATALOG_FILE = ROOT / "assets" / "js" / "notes-data.js"
LOCK = threading.Lock()


class Title(HTMLParser):
    def __init__(self):
        super().__init__()
        self.active = False
        self.value = ""

    def handle_starttag(self, tag, attrs):
        self.active = tag == "title" and not self.value

    def handle_endtag(self, tag):
        self.active = False

    def handle_data(self, data):
        if self.active:
            self.value += data


def visible(path):
    return (not any(part.startswith(".") for part in path.relative_to(NOTES_DIR).parts)
            and path.is_file() and path.resolve() == path)


def html_entry(path):
    parser = Title()
    with path.open(encoding="utf-8-sig", errors="replace") as stream:
        parser.feed(stream.read(65536))
    return dict(title=parser.value.strip() or path.stem, category="未分類",
                date=date.fromtimestamp(path.stat().st_mtime).isoformat(),
                description="", tags=[], path=path.relative_to(ROOT).as_posix(),
                source=None, draft=False, htmlOnly=True)


def read_front_matter(path: Path) -> dict[str, object]:
    lines = path.read_text(encoding="utf-8-sig").splitlines()
    if not lines or lines[0].strip() != "---":
        raise ValueError(f"Missing YAML front matter: {path}")
    try:
        end = next(i for i in range(1, len(lines)) if lines[i].strip() == "---")
    except StopIteration as error:
        raise ValueError(f"Unclosed YAML front matter: {path}") from error

    data: dict[str, object] = {}
    for row in lines[1:end]:
        if not row or row[0].isspace() or row.lstrip().startswith("#") or ":" not in row:
            continue
        key, value = row.split(":", 1)
        key, value = key.strip(), value.strip()
        if key == "tags":
            data[key] = [item.strip().strip("\"'") for item in value.strip("[]").split(",") if item.strip()]
        else:
            data[key] = value.strip("\"'")
    for key in ("title", "category", "date"):
        if not data.get(key):
            raise ValueError(f"Missing {key}: in {path}")
    data.setdefault("description", "")
    data.setdefault("tags", [])
    return data


def main() -> int:
    with LOCK:
        return write_catalog()


def write_catalog() -> int:
    catalog = []
    for source in sorted(NOTES_DIR.rglob("*.md")):
        if not visible(source):
            continue
        try:
            if source.parent == NOTES_DIR:
                raise ValueError(f"Put each note in its own folder: {source}")
            metadata = read_front_matter(source)
        except (ValueError, UnicodeError, OSError) as error:
            print(f"Skipped: {source.relative_to(ROOT).as_posix()} ({error})", file=sys.stderr)
            continue
        html = source.with_suffix(".html")
        catalog.append({
            "title": metadata["title"],
            "category": metadata["category"],
            "date": metadata["date"],
            "description": metadata["description"],
            "tags": metadata["tags"],
            "path": html.relative_to(ROOT).as_posix(),
            "source": source.relative_to(ROOT).as_posix(),
            "draft": not html.is_file(),
        })
    for html in sorted(NOTES_DIR.rglob("*.html")):
        try:
            if visible(html) and not html.with_suffix(".md").exists():
                catalog.append(html_entry(html))
        except (ValueError, OSError, AssertionError) as error:
            print(f"Skipped: {html} ({error})", file=sys.stderr)
    catalog.sort(key=lambda item: str(item["date"]), reverse=True)
    content = (
        "// update_catalog.py が生成します。直接編集しないでください。\n"
        "window.techNotes = " + json.dumps(catalog, ensure_ascii=False, indent=2) + ";\n"
    )
    if CATALOG_FILE.exists() and CATALOG_FILE.read_text(encoding="utf-8", errors="replace") == content:
        return 0
    temp = CATALOG_FILE.with_suffix(f".{uuid4().hex}.tmp")
    try:
        temp.write_text(content, encoding="utf-8")
        temp.replace(CATALOG_FILE)
    finally:
        temp.unlink(missing_ok=True)
    print(f"Updated: {CATALOG_FILE.relative_to(ROOT).as_posix()} ({len(catalog)} notes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
