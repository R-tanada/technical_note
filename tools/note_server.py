"""Serve the technical note homepage and create notes on this PC only."""
from __future__ import annotations

import argparse
import hashlib
import http.client
import socket
import sys
import threading
import webbrowser
import json
import os
import re
from uuid import uuid4
import update_catalog
import annotations_api
import portable
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import quote, unquote, urlsplit

from create_note import create_note
from embedded_editor import EmbeddedEditor

if __package__:
    from .portable import workspace_root
else:
    from portable import workspace_root

ROOT = workspace_root(__file__)
INSTANCE_ID = hashlib.sha256(str(ROOT).encode("utf-8")).hexdigest()
FILE_TYPES = {".png", ".jpg", ".jpeg", ".webp", ".pdf", ".xlsx", ".docx", ".pptx", ".step", ".stp"}


def open_local_file(url: str) -> None:
    link = urlsplit(url)
    if link.scheme != "file" or link.netloc or not link.path.startswith("/"):
        raise ValueError("ローカルファイルのリンクを指定してください。")
    # Accept drive letters only, excluding UNC, device paths and alternate streams.
    raw = unquote(link.path[1:], errors="strict")
    if not re.fullmatch(r"[A-Za-z]:/[^:\\\x00]*", raw) or ".." in raw.split("/"):
        raise ValueError("ドライブ文字から始まる絶対パスを指定してください。")
    path = Path(raw)
    target = path.resolve(strict=True)
    if not target.is_dir() and (target.suffix.lower() not in FILE_TYPES or not target.is_file()):
        raise ValueError("この種類のファイルは開けません。")
    os.startfile(str(target))


def trash_note(source: Path) -> None:
    folder = source.parent
    if folder.parent != ROOT / "notes" or folder.name != source.stem:
        raise ValueError("専用フォルダにあるノートだけ削除できます。")
    if any(item != source for item in folder.rglob("*.md")):
        raise ValueError("別のノートも含まれるため削除できません。")
    trash = ROOT / ".trash"
    if trash.resolve() != trash:
        raise ValueError("ゴミ箱の場所が不正です。")
    # Keep the original folder name for easy restoration and avoid name collisions.
    destination = trash / uuid4().hex / folder.name
    destination.parent.mkdir(parents=True)
    folder.rename(destination)


def is_project_server(port: int) -> bool:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=2)
    try:
        connection.request("GET", "/__health")
        response = connection.getresponse()
        return response.status == 200 and json.loads(response.read(4096)).get("instance") == INSTANCE_ID
    except (OSError, ValueError, http.client.HTTPException, AttributeError):
        return False
    finally:
        connection.close()


def open_browser(port: int) -> None:
    url = f"http://127.0.0.1:{port}/"
    if not webbrowser.open(url):
        print(f"ブラウザで開いてください: {url}", flush=True)


class LocalServer(ThreadingHTTPServer):
    # Windows SO_REUSEADDR can allow two listeners on the same port.
    allow_reuse_address = sys.platform != "win32"

    def server_bind(self):
        if sys.platform == "win32":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()

class NoteHandler(SimpleHTTPRequestHandler):
    def is_app_asset(self):
        target = Path(self.translate_path(self.path))
        return ROOT / "assets" in target.parents and target.suffix.lower() in (".js", ".css", ".html")

    def send_head(self):
        # Restoring a source file can move its mtime behind WebView2's cached copy.
        if self.is_app_asset():
            del self.headers["If-Modified-Since"]
        return super().send_head()

    def end_headers(self):
        path = self.translate_path(self.path)
        target = Path(path)
        if target.suffix.lower() == ".html" and ROOT / "notes" in target.parents and not target.with_suffix(".md").is_file():
            self.send_header("Content-Security-Policy", "sandbox allow-scripts; form-action 'none'")
        self.send_header("Cache-Control", "no-store" if self.is_app_asset() else "no-cache")
        super().end_headers()

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def valid_host(self) -> bool:
        port = self.server.server_port
        return self.headers.get("Host") in (f"127.0.0.1:{port}", f"localhost:{port}")

    def allowed(self) -> bool:
        if not self.valid_host():
            return False
        path = unquote(urlsplit(self.path).path)
        if path == "/":
            return True
        target = (ROOT / path.lstrip("/")).resolve()
        try:
            relative = target.relative_to(ROOT)
        except ValueError:
            return False
        if not relative.parts or any(part.startswith(".") for part in relative.parts):
            return False
        return target.is_file() and (
            relative.as_posix() in ("index.html", "templates/note-template.md")
            or relative.parts[0] in ("assets", "notes")
        )

    def editor_url(self, path):
        return "/assets/editor/index.html?source=" + quote(path.relative_to(ROOT).as_posix())

    def do_GET(self):
        embedded = getattr(self.server, "embedded", None)
        if embedded and self.valid_host() and self.path in ("/__editor/vendor.js", "/__editor/vendor.css", "/__editor/worker.js"):
            file = embedded.runtime / "public" / self.path.split("/")[-1]
            if not file.is_file():
                self.send_error(404)
                return
            with file.open("rb") as stream:
                self.send_response(200)
                self.send_header("Content-Type", "text/css" if file.suffix == ".css" else "text/javascript")
                self.send_header("Content-Length", str(file.stat().st_size))
                self.end_headers()
                self.copyfile(stream, self.wfile)
            return
        if self.valid_host() and self.path.startswith("/__catalog?"):
            catalog = update_catalog.CATALOG_FILE
            if not catalog.exists():
                self.send_error(404)
                return
            version = str(catalog.stat().st_mtime_ns)
            if urlsplit(self.path).query == version:
                self.reply_json(200, {"version": version})
            else:
                raw = catalog.read_text(encoding="utf-8").partition("window.techNotes = ")[2]
                self.reply_json(200, {"version": version, "notes": json.loads(raw.strip().rstrip(";"))})
            return
        if self.valid_host() and self.path.startswith("/__reader/"):
            path = (ROOT / unquote(urlsplit(self.path).path[len("/__reader/"):])).resolve()
            if (ROOT / "notes" not in path.parents or not path.is_file()
                    or path.suffix.lower() != ".html" or path.with_suffix(".md").exists()):
                self.send_error(404)
                return
            src = "/" + quote(path.relative_to(ROOT).as_posix())
            body = ('<!doctype html><meta charset="utf-8"><title>技術ノート</title>'
                    '<body style="margin:0;height:100vh;display:flex;flex-direction:column">'
                    '<a style="padding:8px 16px;color:#1264ba" href="/">← 技術ノート一覧へ</a>'
                    f'<iframe sandbox="allow-scripts" style="flex:1;border:0" src="{src}"></iframe>').encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path == "/__health" and self.valid_host():
            self.reply_json(200, {"instance": INSTANCE_ID})
            return
        if not self.allowed():
            self.send_error(404)
            return
        super().do_GET()

    def do_HEAD(self):
        if not self.allowed():
            self.send_error(404)
            return
        super().do_HEAD()

    def list_directory(self, path):
        self.send_error(404)
        return None

    def reply_json(self, status: int, data: dict) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        embedded = getattr(self.server, "embedded", None)
        editing = embedded and self.path == "/api/editor"
        annotation = self.path in ("/api/annotation/load", "/api/annotation/save")
        if not self.valid_host() or not (editing or annotation or self.path in ("/api/settings", "/api/notes", "/api/open-note", "/api/open-file", "/api/trash-note")):
            self.reply_json(404, {"error": "Not found"})
            return
        # Browser requests must come from this local page. No CORS is enabled.
        if self.headers.get("Origin") != "http://" + self.headers["Host"]:
            self.reply_json(403, {"error": "許可されていない接続です。"})
            return
        if self.headers.get_content_type() != "application/json":
            self.reply_json(415, {"error": "JSON を指定してください。"})
            return
        try:
            size = int(self.headers.get("Content-Length", "0"))
            limit = 32 * 1024 * 1024 if editing or self.path == "/api/annotation/save" else 4096
            if not 0 < size <= limit:
                raise ValueError("入力サイズが不正です。")
            data = json.loads(self.rfile.read(size))
            if self.path == "/api/settings":
                self.reply_json(200, portable.preferences(ROOT, data))
                return
            if editing:
                self.reply_json(200, embedded.handle(data))
                return
            if annotation:
                self.reply_json(200, annotations_api.handle(ROOT, data, self.path.endswith("/save")))
                return
            if self.path == "/api/open-file":
                if not isinstance(data, dict) or not isinstance(data.get("url"), str):
                    raise ValueError("リンクを指定してください。")
                try:
                    open_local_file(data["url"])
                except OSError:
                    self.reply_json(400, {"error": "開けませんでした。パス、ドライブの接続、既定のアプリを確認してください。"})
                    return
                self.reply_json(200, {"opened": True})
                return
            if self.path in ("/api/open-note", "/api/trash-note"):
                if not isinstance(data, dict) or not isinstance(data.get("source"), str):
                    raise ValueError("ノートのパスを指定してください。")
                source = Path(data["source"])
                if source.is_absolute():
                    raise ValueError("相対パスを指定してください。")
                original = ROOT / source
                source = original.resolve()
                if (ROOT / "notes").resolve() not in source.parents or source.suffix.lower() != ".md" or not source.is_file():
                    raise ValueError("有効なノートが見つかりません。")
                if self.path == "/api/trash-note":
                    if original != source:
                        raise ValueError("リンク経由の削除はできません。")
                    trash_note(source)
                    try:
                        update_catalog.main()
                    except OSError:
                        self.reply_json(200, {"warning": "ゴミ箱に移動しましたが、一覧の保存に失敗しました。"})
                        return
                    self.reply_json(200, {"trashed": True})
                    return
                self.reply_json(200, {"opened": True, "editorUrl": self.editor_url(source)})
                return
            if not isinstance(data, dict) or not all(
                isinstance(data.get(key), str) for key in ("title", "category")
            ):
                raise ValueError("タイトルとカテゴリを入力してください。")
            path = create_note(data["title"], data["category"])
        except FileExistsError:
            self.reply_json(409, {"error": "同名のフォルダが既にあります。"})
            return
        except (ValueError, UnicodeError) as error:
            self.reply_json(400, {"error": str(error)})
            return
        except OSError as error:
            self.reply_json(500, {"error": f"処理できませんでした: {error}"})
            return

        self.reply_json(201, {"path": path.relative_to(ROOT).as_posix(), "opened": True,
                              "editorUrl": self.editor_url(path)})


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--open", action="store_true", help="Open the homepage in the browser")
    args = parser.parse_args()
    try:
        server = LocalServer(("127.0.0.1", args.port), NoteHandler)
    except OSError as error:
        if args.open and is_project_server(args.port):
            print("起動中の技術ノートサーバーを使用します。", flush=True)
            open_browser(args.port)
            return
        parser.exit(1, f"サーバーを起動できませんでした: {error}\n別のポートを --port 8766 で指定できます。\n")
    with server:
        import link_note_copy
        server.embedded = EmbeddedEditor(ROOT)
        stop = threading.Event()
        watcher = threading.Thread(target=link_note_copy.watch, args=(stop,), daemon=True)
        watcher.start()
        print(f"Open http://127.0.0.1:{server.server_port}/  (Ctrl+C to stop)", flush=True)
        if args.open:
            timer = threading.Timer(0.2, open_browser, args=(server.server_port,))
            timer.daemon = True
            timer.start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            stop.set()
            watcher.join()
            server.embedded.close()


if __name__ == "__main__":
    main()
