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
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from create_note import create_note
from open_note import open_in_vscode

ROOT = Path(__file__).resolve().parents[1]
INSTANCE_ID = hashlib.sha256(str(ROOT).encode("utf-8")).hexdigest()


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
        if not self.valid_host() or self.path not in ("/api/notes", "/api/open-note"):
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
            if not 0 < size <= 4096:
                raise ValueError("入力サイズが不正です。")
            data = json.loads(self.rfile.read(size))
            if self.path == "/api/open-note":
                if not isinstance(data, dict) or not isinstance(data.get("source"), str):
                    raise ValueError("ノートのパスを指定してください。")
                source = Path(data["source"])
                if source.is_absolute():
                    raise ValueError("相対パスを指定してください。")
                source = (ROOT / source).resolve()
                if (ROOT / "notes").resolve() not in source.parents or source.suffix.lower() != ".md" or not source.is_file():
                    raise ValueError("有効なノートが見つかりません。")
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
            self.reply_json(500, {"error": f"作成できませんでした: {error}"})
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