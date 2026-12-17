"""Create a Markdown note from the project template."""
from __future__ import annotations

import argparse
from datetime import date
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
RESERVED = {"CON", "PRN", "AUX", "NUL"} | {
    f"{prefix}{number}" for prefix in ("COM", "LPT") for number in range(1, 10)
}


def validate(title: str, category: str) -> tuple[str, str]:
    title, category = title.strip(), category.strip()
    if not title or not category or len(title) > 80 or len(category) > 80:
        raise ValueError("タイトルとカテゴリは1〜80文字で指定してください。")
    if (any(c in '<>:"/\\|?*' or ord(c) < 32 for c in title)
            or title.endswith(".") or title.split(".")[0].upper() in RESERVED):
        raise ValueError("タイトルにファイル名として使えない文字があります。")
    if any(ord(c) < 32 or c in '"\\' for c in category):
        raise ValueError("カテゴリに引用符・バックスラッシュ・制御文字は使えません。")
    return title, category


def create_note(title: str, category: str, *, root: Path = ROOT,
                created: date | None = None) -> Path:
    title, category = validate(title, category)
    template = (root / "templates" / "note-template.md").read_text(encoding="utf-8-sig")
    replacements = {
        "title: ノートのタイトル": "title: " + json.dumps(title, ensure_ascii=False),
        "category: カテゴリ名": "category: " + json.dumps(category, ensure_ascii=False),
        "date: YYYY-MM-DD": "date: " + (created or date.today()).isoformat(),
        "# ノートのタイトル": "# " + title,
    }
    for old, new in replacements.items():
        if old not in template:
            raise ValueError(f"ひな形に必要な項目がありません: {old}")
        template = template.replace(old, new, 1)

    parent = root / "notes"
    parent.mkdir(parents=True, exist_ok=True)
    folder = parent / title
    folder.mkdir(exist_ok=False)
    path = folder / (title + ".md")
    try:
        with path.open("x", encoding="utf-8", newline="\n") as stream:
            stream.write(template)
    except OSError:
        # Remove the directory only if it is still empty.
        try:
            folder.rmdir()
        except OSError:
            pass
        raise
    return path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--title", required=True, help="ノートのタイトル")
    parser.add_argument("--category", required=True, help="カテゴリ")
    parser.add_argument("--open", action="store_true", help="作成後に VS Code で開く")
    args = parser.parse_args()
    try:
        path = create_note(args.title, args.category)
    except (ValueError, OSError) as error:
        print(f"作成できませんでした: {error}", file=sys.stderr)
        return 1
    print(f"Created: {path}")
    if args.open:
        from open_note import open_in_vscode
        try:
            open_in_vscode(path)
        except OSError as error:
            print(f"ノートは作成済みです。VS Code で開けませんでした: {error}", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())