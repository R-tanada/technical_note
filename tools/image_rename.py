"""Rename a note image, preserving source formatting and recoverable originals."""
from contextlib import ExitStack
from hashlib import sha256
import os
from pathlib import Path
import re
from urllib.parse import quote, unquote

# Match only local image destinations. Consume examples and scripts as opaque text.
HTML = r"""<!--.*?-->|<(script|style|pre|code|textarea)\b[^>]*>.*?</\1\s*>|<img\b[^>]*?\s+src\s*=\s*(?P<quote>["'])(?P<src>[^"']+)(?P=quote)"""
MD = (r"^ {0,3}(?P<fence>\x60{3,}|~{3,})[^\n]*\n.*?(?:^ {0,3}(?P=fence)[\x60~]*[ \t]*\r?$|\Z)"
      r"|^(?:    |\t)[^\n]*"
      r"|(?P<ticks>\x60+)[^\n]*?(?P=ticks)"
      r"|(?<!\\)!\[(?:\\.|[^\]\\\n])*\]\([ \t]*(?:<(?P<angle>[^>\n]+)>|"
      r"(?P<dest>(?:[^()\s]|\([^()\n]*\))+))(?=[ \t]*(?:[\"'][^\n]*?[\"'])?[ \t]*\))")
HTML_PATTERN = re.compile(HTML, re.I | re.S)
MD_PATTERN = re.compile(HTML + "|" + MD, re.M | re.S | re.I)


def destination(path, stem):
    if (not isinstance(stem, str) or not stem or stem.strip() != stem
            or stem.startswith(".") or stem.endswith(".")
            or re.search(r'[<>:"/\\|?*\x00-\x1f]', stem)
            or re.fullmatch(r"(?i)(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?", stem)
            or len(stem.encode("utf-16-le")) > 480):
        raise ValueError("拡張子を除いた有効なファイル名を入力してください。")
    new = path.with_name(stem + ".png")
    if new == path and stem != path.stem:
        raise ValueError("大文字・小文字だけの変更はできません。いったん別の名前に変更してください。")
    return new


def rewrite(text, doc, old, new):
    pattern = HTML_PATTERN if doc.suffix.lower() == ".html" else MD_PATTERN
    # Keep Japanese readable while escaping Markdown and URL delimiters.
    name = re.sub(r"[^\w.-]", lambda m: quote(m[0], safe=""), new.name)

    def change(match):
        for key in ("src", "angle", "dest"):
            raw = match.groupdict().get(key)
            if raw is not None:
                break
        else:
            return match[0]
        url = re.split(r"[?#]", raw, 1)[0]
        local = unquote(url.replace("\\", "/"))
        if not local or ":" in local or local.startswith(("/", "\\")):
            return match[0]
        if Path(os.path.normpath(doc.parent / local)) != old:
            return match[0]
        offset = match.start(key) - match.start()
        prefix = url[:max(url.rfind("/"), url.rfind("\\")) + 1]
        return match[0][:offset] + prefix + name + match[0][offset + len(url):]

    return pattern.sub(change, text)


def documents(root, old, new=None):
    changes = {}
    for doc in (root / "notes").rglob("*"):
        suffix = doc.suffix.lower()
        if suffix != ".md" and not (new and suffix == ".html"):
            continue
        if any(p.startswith(".") for p in doc.relative_to(root).parts):
            continue
        if doc.resolve() != doc or not doc.is_file():
            continue
        before = doc.read_bytes()
        text = before.decode("utf-8")
        after = rewrite(text, doc, old, new or old.with_name(".probe"))
        if text != after:
            changes[doc] = (before, after.encode("utf-8"))
    return changes


def versions(root, changes):
    return {p.relative_to(root).as_posix(): sha256(before).hexdigest()
            for p, (before, _) in changes.items() if p.suffix.lower() == ".md"}


def create(path, content):
    with path.open("xb") as file:
        try:
            file.write(content)
            file.flush()
        except OSError:
            file.close()
            path.unlink()
            raise


def commit(root, old, new, files, references, replace, *, buffer_reference=False):
    changes = documents(root, old, new)
    current = versions(root, changes)
    if not current and not buffer_reference:
        raise ValueError("保存済みの画像参照がありません。Markdown を保存し、画像を開き直してください。")
    if current != references:
        raise ValueError("Markdown が変更されました。保存して画像を開き直してください。")
    for _, target, _ in files:
        if target.exists() or target.is_symlink():
            raise ValueError("同じ名前の画像または注釈が存在します。別の名前を入力してください。")

    # Publish new files first. Keep the old copies until all references are updated.
    with ExitStack() as undo:
        for _, target, content in files:
            if content is not None:
                target.parent.mkdir(exist_ok=True)
                create(target, content)
                undo.callback(target.unlink)
        for doc, (before, after) in changes.items():
            if doc.read_bytes() != before:
                raise ValueError("保存中にノートが変更されました。開き直してください。")
            replace(doc, after)
            undo.callback(replace, doc, before)
        for source, _, _ in files:
            if source.exists():
                content = source.read_bytes()
                source.unlink()
                undo.callback(create, source, content)
        undo.pop_all()
