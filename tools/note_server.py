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
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from create_note import create_note
from open_note import open_in_vscode

ROOT = Path(__file__).resolve().parents[1]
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

    def do_GET(self):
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
        annotation = self.path in ("/api/annotation/load", "/api/annotation/save")
        if not self.valid_host() or not (annotation or self.path in ("/api/notes", "/api/open-note", "/api/open-file", "/api/trash-note")):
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
            limit = 32 * 1024 * 1024 if self.path == "/api/annotation/save" else 4096
            if not 0 < size <= limit:
                raise ValueError("入力サイズが不正です。")
            data = json.loads(self.rfile.read(size))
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
                open_in_vscode(source, workspace=ROOT)
                self.reply_json(200, {"message": "VS Code に表示を要求しました。"})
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

        opened = True
        message = ""
        try:
            open_in_vscode(path, workspace=ROOT)
        except OSError as error:
            opened = False
            message = f"ノートは作成済みです。VS Code で開けませんでした: {error}"
        self.reply_json(201, {"path": path.relative_to(ROOT).as_posix(), "message": message, "opened": opened})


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
        print(f"Open http://127.0.0.1:{server.server_port}/  (Ctrl+C to stop)", flush=True)
        if args.open:
            timer = threading.Timer(0.2, open_browser, args=(server.server_port,))
            timer.daemon = True
            timer.start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
