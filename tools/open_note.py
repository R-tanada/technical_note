"""Open a generated Markdown file in VS Code."""
from __future__ import annotations

from pathlib import Path
import shutil
import subprocess
import sys


def find_vscode() -> str:
    if sys.platform == "win32":
        executable = shutil.which("Code.exe")
        if executable:
            return executable
        cli = shutil.which("code")
        if cli:
            # Standard Windows installation: <install>/bin/code.cmd
            folder = Path(cli).resolve().parent.parent
            for name in ("Code.exe", "Code - Insiders.exe"):
                executable = folder / name
                if executable.is_file():
                    return str(executable)
    else:
        cli = shutil.which("code")
        if cli:
            return cli
    raise FileNotFoundError("VS Code が見つかりません。code コマンドの PATH 設定を確認してください。")


def open_in_vscode(path: Path, *, workspace: Path | None = None) -> None:
    executable = find_vscode()
    arguments = [executable, "--reuse-window"]
    if workspace is not None:
        arguments.append(str(workspace.resolve()))
    arguments.append(str(path.resolve()))
    subprocess.Popen(arguments)