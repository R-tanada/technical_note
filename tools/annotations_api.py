"""Local PNG annotation storage. Only the flattened PNG is served publicly."""
import base64
import hashlib
import json
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
import image_rename

_lock = Lock()
PREFIX = "data:image/png;base64,"


def image_path(root, name):
    if not isinstance(name, str) or any(c in name for c in "\\:\0"):
        raise ValueError("画像パスが不正です。")
    parts = name.split("/")
    if len(parts) < 3 or parts[0] != "notes" or any(
        not p or p.startswith(".") or p.endswith((" ", ".")) for p in parts
    ):
        raise ValueError("notes 内の画像を指定してください。")
    path = root.joinpath(*parts)
    if (path.suffix.lower() != ".png" or path.is_reserved() or
            path.resolve() != path or not path.is_file()):
        raise ValueError("ノート内の PNG が見つかりません。")
    return path


def replace(path, content):
    with NamedTemporaryFile(dir=path.parent, delete=False) as stream:
        temp = Path(stream.name)
        try:
            stream.write(content)
            stream.close()
            temp.replace(path)
        finally:
            stream.close()
            temp.unlink(missing_ok=True)


def digest(content):
    return hashlib.sha256(content).hexdigest()


def handle(root: Path, data: dict, save: bool, *, buffer_reference=False):
    if not isinstance(data, dict):
        raise ValueError("画像を指定してください。")
    with _lock:
        path = image_path(root, data.get("path"))
        folder = path.parent / ".annotations"
        original = folder / (path.stem + ".original.png")
        meta = folder / (path.stem + ".json")
        if any(p.resolve() != p or p.is_symlink() for p in (folder, original, meta)):
            raise ValueError("注釈フォルダのリンクは使用できません。")
        current = path.read_bytes()
        if not current.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("PNG ファイルを指定してください。")
        version = digest(current)
        source = original.read_bytes() if original.exists() else current
        record = json.loads(meta.read_text("utf-8")) if meta.exists() else {}
        if record.get("output", version) != version or record.get("original", digest(current)) != digest(source):
            raise ValueError("画像が外部で変更されています。原本と注釈を確認してください。")
        if not save:
            return {"version": version, "state": record.get("state"),
                    "references": image_rename.versions(root, image_rename.documents(root, path)),
                    "image": PREFIX + base64.b64encode(source).decode("ascii")}
        if version != data.get("version"):
            raise ValueError("別の画面で保存されました。開き直してください。")
        new = image_rename.destination(path, data["name"]) if "name" in data else path
        if new != path and "image" not in data and "state" not in data:
            return rename(root, data, path, new, original, meta, current,
                          source if original.exists() else None,
                          meta.read_bytes() if meta.exists() else None, buffer_reference)
        state = data.get("state")
        image = data.get("image")
        if (not isinstance(state, dict) or not isinstance(state.get("markers"), list)
                or not isinstance(image, str) or not image.startswith(PREFIX)):
            raise ValueError("注釈データが不正です。")
        output = base64.b64decode(image[len(PREFIX):], validate=True)
        if output[:24] != source[:24] or not output.endswith(b"IEND\xaeB\x60\x82"):
            raise ValueError("PNG の形式または画像サイズが不正です。")
        info = json.dumps({"state": state, "original": digest(source), "output": digest(output)})
        if new != path:
            return rename(root, data, path, new, original, meta, output, source, info.encode(), buffer_reference)
        folder.mkdir(exist_ok=True)
        if not original.exists():
            replace(original, source)
        replace(meta, info.encode())
        try:
            replace(path, output)
        except OSError:
            replace(meta, json.dumps(record).encode())
            raise
        return {"version": digest(output)}


def rename(root, data, path, new, original, meta, output, source, info, buffer_reference):
    files = [(path, new, output),
             (original, original.with_name(new.stem + ".original.png"), source),
             (meta, meta.with_name(new.stem + ".json"), info)]
    image_rename.commit(root, path, new, files, data.get("references"), replace, buffer_reference=buffer_reference)
    return {"version": digest(output), "path": new.relative_to(root).as_posix()}
