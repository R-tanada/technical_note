"""Desktop Markdown editing and Crossnote conversion."""
import base64
from hashlib import sha256
import json
import os
from pathlib import Path
from portable import shortcuts, DEFAULTS
import subprocess
import tempfile
import threading
import time
from urllib.parse import quote, unquote
from uuid import uuid4

import annotations_api
import image_rename
import link_note_copy


def revision(raw):
    return sha256(raw).hexdigest()


def replace(path, raw):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        temp = Path(f.name)
        try:
            f.write(raw)
            f.close()
            os.replace(temp, path)
        finally:
            f.close()
            temp.unlink(missing_ok=True)


class EmbeddedEditor:
    def __init__(self, root):
        self.root = root
        self.runtime = root / "app/runtime"
        self.lock = threading.Lock()
        self.proc = None
        self.deadline = 0
        self.guard = threading.Condition()
        self.closed = False

    def _stop(self):
        if self.proc is not None:
            self.proc.kill()
            self.proc.wait()
            self.proc.stdin.close()
            self.proc.stdout.close()
            self.proc = None
        self.guard.notify_all()

    def close(self):
        with self.guard:
            self.closed = True
            self._stop()

    def _watch(self, proc):
        # One watchdog per running converter, rather than a timer per keystroke.
        with self.guard:
            while self.proc is proc:
                remaining = self.deadline - time.monotonic()
                if remaining <= 0:
                    self._stop()
                    return
                self.guard.wait(remaining)

    def convert(self, **request):
        with self.guard:
            if self.closed:
                raise ValueError("アプリを終了しています。")
            self.deadline = time.monotonic() + 60
            if not self.proc or self.proc.poll() is not None:
                self._stop()
                self.proc = subprocess.Popen(
                    [str(self.runtime / "node.exe"), "render.cjs", str(self.root)],
                    cwd=self.runtime, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                    stderr=subprocess.DEVNULL, encoding="utf-8",
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
                threading.Thread(target=self._watch, args=(self.proc,), daemon=True).start()
            self.guard.notify_all()
            p = self.proc
        try:
            p.stdin.write(json.dumps(request, ensure_ascii=False) + "\n")
            p.stdin.flush()
            line = p.stdout.readline()
            if not line:
                raise ValueError("変換処理が停止しました。もう一度お試しください。")
            reply = json.loads(line)
            if "error" in reply:
                raise ValueError(reply["error"])
            return reply
        finally:
            with self.guard:
                if p is self.proc:
                    self.deadline = time.monotonic() + 300
                    self.guard.notify_all()

    def suggestions(self, path, directory):
        """List one visible directory inside notes, relative to this document."""
        if not isinstance(directory, str) or len(directory) > 1024:
            return {"entries": []}
        directory = unquote(directory)
        if ":" in directory or "\\" in directory or "\x00" in directory or directory.startswith("/"):
            return {"entries": []}
        root = self.root / "notes"
        current = path.parent
        for part in directory.split("/"):
            if part in ("", "."):
                continue
            if part == "..":
                if current == root:
                    return {"entries": []}
                current = current.parent
            else:
                if part.startswith(".") or part.endswith((" ", ".")):
                    return {"entries": []}
                current = current / part
                if current.resolve() != current:
                    return {"entries": []}
        if not current.is_dir():
            return {"entries": []}
        entries = []
        if current != root:
            entries.append("../")
        for item in current.iterdir():
            if item.name.startswith(".") or item.resolve() != item:
                continue
            if item.is_dir():
                entries.append(item.name + "/")
            elif item.is_file() and item != path:
                entries.append(item.name)
        return {"entries": sorted(entries, key=str.casefold)}

    def handle(self, data):
        if not isinstance(data, dict) or not isinstance(data.get("source"), str):
            raise ValueError("ノートを指定してください。")
        rel = Path(data["source"])
        path = self.root / rel
        out = path.with_suffix(".html") if path.name else path
        if (rel.anchor or ".." in rel.parts or ":" in str(rel)
                or self.root / "notes" not in path.parents or path.suffix.lower() != ".md"
                or path.resolve() != path or out.resolve() != out or not path.is_file()):
            raise ValueError("有効なノートが見つかりません。")
        action = data.get("action")
        if action == "paths":
            return self.suggestions(path, data.get("directory", ""))
        with self.lock:
            if action == "preview":
                text = data.get("text")
                if not isinstance(text, str):
                    raise ValueError("編集内容が不正です。")
                result = self.convert(file=rel.as_posix(), text=text, action=action,
                                      theme=data.get("theme") is True)
                result["html"] = link_note_copy.link_table_settings(result["html"], text)
                return result
            raw = path.read_bytes()
            if action == "load":
                keys = shortcuts(self.root)
                return dict(text=raw.decode("utf-8-sig"), revision=revision(raw), hasHtml=out.is_file(),
                            shortcuts=keys or DEFAULTS, shortcutWarning=keys is None)
            if action == "paste":
                image = data.get("image")
                if not isinstance(image, str) or not image.startswith(annotations_api.PREFIX):
                    raise ValueError("PNG 画像を指定してください。")
                png = base64.b64decode(image[len(annotations_api.PREFIX):], validate=True)
                if not png.startswith(b"\x89PNG\r\n\x1a\n") or not png.endswith(b"IEND\xaeB\x60\x82"):
                    raise ValueError("PNG 画像を読み込めません。")
                folder = path.parent / "images"
                if folder.resolve() != folder:
                    raise ValueError("画像の保存先が不正です。")
                folder.mkdir(exist_ok=True)
                target = folder / ("image-" + uuid4().hex[:12] + ".png")
                image_rename.create(target, png)
                return {"name": target.relative_to(path.parent).as_posix()}
            text = data.get("text")
            if action == "rename" and isinstance(text, str):
                if data.get("revision") != revision(raw):
                    raise ValueError("Markdown が外部で変更されました。開き直してください。")
                fields = data.get("fields")
                if not isinstance(fields, dict):
                    raise ValueError("画像を指定してください。")
                old = annotations_api.image_path(self.root, fields.get("path"))
                new = image_rename.destination(old, fields.get("name"))
                updated = image_rename.rewrite(text, path, old, new)
                if updated == text:
                    raise ValueError("変更対象の画像を Markdown で確認できません。")
                disk = image_rename.rewrite(raw.decode("utf8"), path, old, new).encode("utf8")
                result = annotations_api.handle(self.root, fields, True, buffer_reference=True)
                result.update(text=updated, revision=revision(disk), saved=disk.decode("utf-8-sig"))
                return result
            if action != "save" or not isinstance(text, str):
                raise ValueError("編集内容が不正です。")
            conflict = "外部で変更されています。編集内容をコピーしてから開き直してください。"
            if data.get("revision") != revision(raw):
                raise ValueError(conflict)
            result = self.convert(file=rel.as_posix(), text=text, action=action,
                                  theme=data.get("theme") is True)
            html = link_note_copy.link_table_settings(result["html"], text)
            assets = quote(Path(os.path.relpath(self.root / "assets", path.parent)).as_posix())
            if "note-shared-demo.css" not in html.partition("</head>")[0]:
                html = html.replace("</head>", f'<link rel="stylesheet" href="{assets}/css/note-shared-demo.css">\n</head>', 1)
            html = link_note_copy.decorate_export(html, assets + "/js/note-code-copy.js")
            text = text.replace("\r\n", "\n")
            if b"\r\n" in raw:
                text = text.replace("\n", "\r\n")
            new = text.encode("utf-8-sig" if raw.startswith(b"\xef\xbb\xbf") else "utf-8")
            if path.read_bytes() != raw:
                raise ValueError(conflict)
            replace(path, new)
            try:
                replace(out, html.encode())
            except OSError:
                replace(path, raw)
                raise
            return dict(revision=revision(new), hasHtml=True)
