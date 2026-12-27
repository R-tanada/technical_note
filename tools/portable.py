"""Resolve the portable project folder and read editor settings."""
import json
from pathlib import Path
import re
import sys
import threading
from uuid import uuid4

DEFAULTS = dict(save="Ctrl+S", math="Ctrl+M", table="Ctrl+Alt+T", formatTable="Alt+Shift+F",
                bold="Ctrl+B", italic="Ctrl+I", strike="Alt+S", underline="Alt+U",
                red="Alt+R", yellow="Alt+Y", clear="Alt+Z")


def workspace_root(file):
    if not getattr(sys, "frozen", False):
        return Path(file).resolve().parents[1]
    # The executable always lives in <project>/app/.
    return Path(sys.executable).resolve().parents[1]


def shortcuts(root):
    try:
        data = json.loads((root / "shortcuts.json").read_text(encoding="utf-8-sig"))
        return normalize_keys(data)
    except FileNotFoundError:
        return DEFAULTS
    except (OSError, ValueError):
        pass
    return None


def normalize_keys(data):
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

THEME = dict(color="#315EAC", level=1, face="BIZ UDPGothic", size=16, width="1080px")
_lock = threading.Lock()


def valid_theme(v):
    return (isinstance(v, dict) and v.keys() == THEME.keys()
            and isinstance(v["color"], str) and re.fullmatch(r"#[0-9A-Fa-f]{6}", v["color"])
            and type(v["level"]) is int and 0 <= v["level"] <= 2
            and v["face"] in ("BIZ UDPGothic", "Yu Gothic Medium", "Meiryo")
            and type(v["size"]) is int and 13 <= v["size"] <= 22
            and v["width"] in ("846px", "980px", "1080px", "1150px", "none"))


def theme(root):
    try:
        v = json.loads((root / "settings.json").read_text(encoding="utf-8-sig"))
        if valid_theme(v):
            return v
    except (OSError, ValueError):
        pass
    return THEME


def _replace(path, content):
    tmp = path.with_suffix("." + uuid4().hex + ".tmp")
    try:
        tmp.write_bytes(content)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def preferences(root, data):
    if not isinstance(data, dict) or data.get("action") not in ("load", "save"):
        raise ValueError("設定の操作が不正です。")
    with _lock:
        if data["action"] == "save":
            appearance = data.get("theme")
            bindings = normalize_keys(data.get("keys"))
            if not valid_theme(appearance) or not bindings or len(data["keys"]) != len(DEFAULTS):
                raise ValueError("外観設定またはショートカットの重複を確認してください。")
            changed = []
            try:
                for name, value in (("settings.json", appearance), ("shortcuts.json", bindings)):
                    path = root / name
                    previous = path.read_bytes() if path.exists() else None
                    raw = (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()
                    if previous != raw:
                        _replace(path, raw)
                        changed.append((path, previous))
            except OSError:
                for path, previous in changed:
                    if previous is None:
                        path.unlink(missing_ok=True)
                    else:
                        _replace(path, previous)
                raise
        return dict(theme=theme(root), keys=shortcuts(root) or DEFAULTS,
                    defaults=dict(theme=THEME, keys=DEFAULTS))
