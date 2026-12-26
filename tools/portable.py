"""Portable workspace and versioned local renderer cache."""
import ctypes
import hashlib
import io
import json
import re
from pathlib import Path
import sys
import tempfile
import zipfile

DEFAULTS = dict(save="Ctrl+S", math="Ctrl+M", table="Ctrl+Alt+T", formatTable="Alt+Shift+F",
                bold="Ctrl+B", italic="Ctrl+I", strike="Alt+S", underline="Alt+U",
                red="Alt+R", yellow="Alt+Y", clear="Alt+Z")


def workspace_root(file):
    if not getattr(sys, "frozen", False):
        return Path(file).resolve().parents[1]
    here = Path(sys.executable).resolve().parent
    if (here.name.lower() == "app" and not (here / "notes").exists()
            and (here.parent / "index.html").is_file()
            and (here.parent / "templates/note-template.md").is_file()):
        return here.parent
    return here


def shortcuts(root):
    try:
        data = json.loads((root / "shortcuts.json").read_text(encoding="utf-8-sig"))
        if isinstance(data, dict) and data.keys() <= DEFAULTS.keys() and all(isinstance(v, str) for v in data.values()):
            result = {}
            for name, spec in {**DEFAULTS, **data}.items():
                if not spec:
                    result[name] = ""
                    continue
                *mods, key = spec.upper().split("+")
                if (not re.fullmatch("[A-Z0-9]", key) or not {"CTRL", "ALT"}.intersection(mods)
                        or set(mods) - {"CTRL", "ALT", "SHIFT"} or len(mods) != len(set(mods))):
                    return None
                binding = "+".join([m.title() for m in ("CTRL", "ALT", "SHIFT") if m in mods] + [key])
                if binding == "Ctrl+P" or binding in result.values():
                    return None
                result[name] = binding
            return result
    except FileNotFoundError:
        return DEFAULTS
    except (OSError, ValueError):
        pass
    return None


def engine_data():
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    ptr = ctypes.c_void_p

    def call(name, *args, result=ptr):
        fn = getattr(kernel, name)
        fn.argtypes = [ptr] * len(args)
        fn.restype = result
        value = fn(*args)
        if not value:
            raise ctypes.WinError(ctypes.get_last_error())
        return value

    module = call("GetModuleHandleW", None)
    ref = call("FindResourceW", module, 401, 10)
    size = call("SizeofResource", module, ref, result=ctypes.c_uint32)
    return ctypes.string_at(call("LockResource", call("LoadResource", module, ref)), size)


# Replace only unchanged gray stylesheets from the previous release.
GRAY_STYLES = {
    "assets/css/top.css": "daced2ecbe2fb8841b4f2b240aae127c327891fbf7e6b5eef80cba931f28f1fb",
    "assets/css/note-shared-demo.css": "750e53528841d82c412bfa0552458c26072996cb3969349ac73c0881701d0c04",
    "assets/editor/editor.css": "1e3d2c4efb2c5fed3570f056953e4af438c4b40c94807c73a315e47495fb0917",
}


def prepare(root, state):
    config = root / "shortcuts.json"
    if not config.exists():
        config.write_text(json.dumps(DEFAULTS, indent=2) + "\n", encoding="utf8")
    if not getattr(sys, "frozen", False):
        return root / "app/runtime"
    bundle = Path(sys._MEIPASS)
    development = (root / "tools/build_desktop.py").is_file()
    with zipfile.ZipFile(bundle / "web.zip") as web:
        for name in web.namelist():
            path = root / name
            if path.exists():
                if development:
                    continue
                if path.suffix == ".css":
                    digest = hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
                    if digest != GRAY_STYLES.get(name):
                        continue
                elif path.suffix not in (".js", ".html") or path.read_bytes() == web.read(name):
                    continue
                backup = state / "backups" / hashlib.sha256(path.read_bytes()).hexdigest()[:16] / name
                backup.parent.mkdir(parents=True, exist_ok=True)
                backup.write_bytes(path.read_bytes())
            path.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
                tmp.write(web.read(name))
            Path(tmp.name).replace(path)
    key = (bundle / "engine.id").read_text(encoding="ascii")
    runtime = state / ("engine-" + key)
    if not runtime.exists():
        data = engine_data()
        if hashlib.sha256(data).hexdigest()[:20] != key:
            raise ValueError("Invalid renderer archive")
        with tempfile.TemporaryDirectory(dir=state) as staging:
            target = Path(staging) / "runtime"
            with zipfile.ZipFile(io.BytesIO(data)) as archive:
                archive.extractall(target)
            try:
                target.rename(runtime)
            except FileExistsError:
                pass
    return runtime

