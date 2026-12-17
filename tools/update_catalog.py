"""Refresh the homepage note catalog without changing note HTML."""
from __future__ import annotations

import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
NOTES_DIR = ROOT / "notes"
CATALOG_FILE = ROOT / "assets" / "js" / "notes-data.js"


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
    catalog = []
    for source in sorted(NOTES_DIR.rglob("*.md")):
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
    catalog.sort(key=lambda item: str(item["date"]), reverse=True)
    CATALOG_FILE.write_text(
        "// update_catalog.py が生成します。直接編集しないでください。\n"
        "window.techNotes = " + json.dumps(catalog, ensure_ascii=False, indent=2) + ";\n",
        encoding="utf-8",
    )
    print(f"Updated: {CATALOG_FILE.relative_to(ROOT).as_posix()} ({len(catalog)} notes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())