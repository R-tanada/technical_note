"""Windows shell for the existing site. All documents and assets stay external."""
from __future__ import annotations

import ctypes
from ctypes import wintypes
import json
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import sys
import threading
import time
from urllib.parse import urlsplit
import webbrowser

import link_note_copy
import note_server
from embedded_editor import EmbeddedEditor
import portable

def write_json(path, data):
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    temp.replace(path)

TITLE = "Technical Notes"
ROOT = note_server.ROOT
STATE = Path(os.environ["LOCALAPPDATA"]) / "TechnicalNotes"
PORT = int(os.environ.get("TECHNICAL_NOTES_PORT","8765"))
ORIGIN = f"http://127.0.0.1:{PORT}"
IDENTITY = "TechnicalNotes." + note_server.INSTANCE_ID
user = ctypes.windll.user32
kernel = ctypes.windll.kernel32
kernel.CreateMutexW.restype = wintypes.HANDLE
user.GetPropW.restype = wintypes.HANDLE


def message(body, flags=0x40):
    return user.MessageBoxW(None, body, TITLE, flags | 0x10000)


def activate_existing():
    # The window property guards against stale files and recycled HWNDs.
    for _ in range(60):
        try:
            handle = wintypes.HWND(int((STATE / "window.id").read_text()))
            if user.GetPropW(handle, IDENTITY):
                if user.IsIconic(handle):
                    user.ShowWindowAsync(handle, 9)
                user.SetForegroundWindow(handle)
                return
        except (OSError, ValueError):
            pass
        time.sleep(.1)


def shell(server):
    import webview
    window = webview.create_window(TITLE, ORIGIN + "/", width=1180, height=820, min_size=(520,400))
    geometry = STATE / "window.json"
    quitting = threading.Event()
    ready = threading.Event()

    def navigate(sender, args):
        url = str(args.Uri)
        if url.startswith(ORIGIN + "/") or url == "about:blank":
            return
        args.Cancel = True
        if urlsplit(url).scheme in ("https","http","mailto"):
            webbrowser.open(url)

    def setup():
        from System.Drawing import Rectangle
        from System.Windows.Forms import Screen, FormStartPosition, FormWindowState
        form = window.native
        handle = form.Handle.ToInt64()
        user.SetPropW(wintypes.HWND(handle), IDENTITY, 1)
        (STATE / "window.id").write_text(str(handle))
        form.webview.NavigationStarting += navigate
        if geometry.exists():
            try:
                saved = json.loads(geometry.read_text())
                bounds = Rectangle(*saved["bounds"])
                if any(s.WorkingArea.IntersectsWith(Rectangle(bounds.X,bounds.Y,80,32))
                       for s in Screen.AllScreens):
                    form.StartPosition = FormStartPosition.Manual
                    form.Bounds = bounds
                if saved["maximized"]:
                    form.WindowState = FormWindowState.Maximized
            except Exception:
                logging.exception("Cannot restore window")

    def finish():
        try:
            if urlsplit(window.get_current_url() or "").path == "/assets/editor/index.html":
                window.evaluate_js("if (window.prepareExit) window.prepareExit()")
                while True:
                    answer = window.evaluate_js("window.prepareExit ? window.exitDecision : true")
                    if answer is not None:
                        break
                    time.sleep(.15)
                if not answer:
                    return
            if urlsplit(window.get_current_url() or "").path == "/assets/editor/index.html":
                if not window.evaluate_js("window.finishExit ? window.finishExit() : true"):
                    return
            ready.set()
            window.destroy()
        except Exception:
            logging.exception("Close failed")
            message("終了処理に失敗しました。ノートを保存してもう一度お試しください。",0x10)
        finally:
            if not ready.is_set():
                quitting.clear()

    def closing():
        if not ready.is_set():
            if not quitting.is_set():
                quitting.set()
                threading.Thread(target=finish,daemon=True).start()
            return False
        form = window.native
        normal = str(form.WindowState) == "Normal"
        r = form.Bounds if normal else form.RestoreBounds
        try:
            write_json(geometry, {"bounds":[r.X,r.Y,r.Width,r.Height],
                                  "maximized":str(form.WindowState)=="Maximized"})
        except OSError:
            logging.exception("Window state not saved")
        return True

    window.events.before_show += setup
    window.events.closing += closing
    # Route new-window requests through the same navigation policy.
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = False
    webview.start(gui="edgechromium",private_mode=False,storage_path=str(STATE/"WebView2"))


def run():
    if getattr(sys, "frozen", False) and (ROOT / "index.html").exists() and not (ROOT / "assets/js/app.js").exists():
        message("別の index.html があるため起動を中止しました。専用の空フォルダに exe を置いてください。", 0x30)
        return
    runtime = portable.prepare(ROOT, STATE)
    required = (
                "assets/editor/index.html", "assets/editor/editor.js", "assets/editor/assist.js",
                "assets/editor/editor.css", "templates/note-template.md")
    missing = [name for name in required if not (ROOT / name).is_file()]
    missing.extend(name for name in ("node.exe", "render.cjs", "node_modules/crossnote/package.json",
                                    "public/vendor.js", "public/vendor.css", "public/worker.js")
                   if not (runtime / name).is_file())
    if missing:
        message("編集用ファイルが見つかりません。フォルダのコピーを確認してください。\n" + "\n".join(missing), 0x10)
        return
    (ROOT / "notes").mkdir(exist_ok=True)
    try:
        server = note_server.LocalServer(("127.0.0.1",PORT),note_server.NoteHandler)
    except OSError:
        message(f"ポート {PORT} は使用中です。従来の起動用バッチや別のサーバーを閉じてから起動してください。",0x30)
        return
    with server:
        server.embedded = EmbeddedEditor(ROOT)
        server.embedded.runtime = runtime
        stop = threading.Event()
        note_server.update_catalog.main()
        http = threading.Thread(target=server.serve_forever,args=(.15,),daemon=True)
        watch = threading.Thread(target=link_note_copy.watch,args=(stop,),kwargs={"include_examples": False},daemon=True)
        http.start()
        watch.start()
        try:
            shell(server)
        finally:
            server.shutdown()
            server.embedded.close()
            http.join()
            stop.set()
            watch.join()


if __name__ == "__main__":
    mutex = kernel.CreateMutexW(None,False,"Local\\"+IDENTITY)
    if kernel.GetLastError() == 183:
        activate_existing()
        sys.exit()
    STATE.mkdir(parents=True,exist_ok=True)
    logging.basicConfig(handlers=[RotatingFileHandler(STATE/"desktop.log",maxBytes=500000,
                                                      backupCount=2,encoding="utf-8")])
    if sys.stderr is None:
        sys.stderr = sys.stdout = open(os.devnull,"w")
    try:
        run()
    except Exception:
        logging.exception("Desktop error")
        message(f"起動に失敗しました。WebView2 とログを確認してください。\n{STATE / 'desktop.log'}",0x10)
    finally:
        if mutex:
            kernel.CloseHandle(wintypes.HANDLE(mutex))

