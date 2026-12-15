#!/usr/bin/env python3
"""Convert notes/<note-folder>/*.md into styled HTML pages and refresh the catalog."""

from __future__ import annotations

import html
import json
import os
import re
import sys
from pathlib import Path

# Keep the parser project-local so the converter never changes another Python
# application's Mistune installation.
VENDOR_DIR = Path(__file__).resolve().parent / "vendor"
if VENDOR_DIR.exists():
    sys.path.insert(0, str(VENDOR_DIR))
try:
    import mistune
except ImportError as error:
    raise SystemExit("Missing Markdown parser. Run: py -m pip install -r requirements.txt") from error

ROOT = Path(__file__).resolve().parents[1]
NOTES_DIR = ROOT / "notes"
CATALOG_FILE = ROOT / "assets" / "js" / "notes-data.js"
MATH_NS = "http://www.w3.org/1998/Math/MathML"

GREEK = {
    "alpha": "α", "beta": "β", "gamma": "γ", "delta": "δ", "epsilon": "ε",
    "theta": "θ", "lambda": "λ", "mu": "μ", "pi": "π", "rho": "ρ",
    "sigma": "σ", "tau": "τ", "phi": "φ", "omega": "ω",
    "Alpha": "Α", "Beta": "Β", "Gamma": "Γ", "Delta": "Δ", "Theta": "Θ",
    "Lambda": "Λ", "Pi": "Π", "Sigma": "Σ", "Phi": "Φ", "Omega": "Ω",
}
MATH_SYMBOLS = {
    "times": "×", "cdot": "·", "pm": "±", "neq": "≠", "le": "≤", "leq": "≤",
    "ge": "≥", "geq": "≥", "approx": "≈", "infty": "∞", "sum": "∑",
    "prod": "∏", "rightarrow": "→", "leftarrow": "←", "to": "→", "partial": "∂",
    "circ": "°",
}
FUNCTIONS = {"sin", "cos", "tan", "log", "ln", "exp", "max", "min", "det"}


def esc(value: str) -> str:
    return html.escape(value, quote=True)


class TexMath:
    """Small, dependency-free TeX subset for common technical-note equations."""

    def __init__(self, source: str, *, lower_radicals: bool = False):
        self.source = source.strip()
        self.pos = 0
        self.lower_radicals = lower_radicals
        self.fraction_depth = 0

    def parse(self) -> str:
        body = self.sequence()
        return f'<math xmlns="{MATH_NS}"><mrow>{body}</mrow></math>'

    def sequence(self, closing: bool = False) -> str:
        parts: list[str] = []
        while self.pos < len(self.source):
            char = self.source[self.pos]
            if char == "}" and closing:
                self.pos += 1
                break
            if char.isspace():
                self.pos += 1
                continue
            if char == "{":
                self.pos += 1
                parts.append(f"<mrow>{self.sequence(closing=True)}</mrow>")
                continue
            if char in "_^":
                self.pos += 1
                script = self.atom()
                if parts:
                    base = parts.pop()
                    if base.startswith("<msub>") or base.startswith("<msup>"):
                        parts.append(base)
                    else:
                        tag = "msub" if char == "_" else "msup"
                        parts.append(f"<{tag}>{base}{script}</{tag}>")
                continue
            if char == "\\":
                command = self.command()
                if command == "frac":
                    self.fraction_depth += 1
                    try:
                        numerator, denominator = self.atom(), self.atom()
                    finally:
                        self.fraction_depth -= 1
                    parts.append(f"<mfrac>{numerator}{denominator}</mfrac>")
                elif command == "sqrt":
                    radicand = self.atom()
                    if self.lower_radicals or self.fraction_depth > 0:
                        parts.append(f'<msqrt><mrow class="radicand-centered">{radicand}</mrow></msqrt>')
                    else:
                        parts.append(f"<msqrt>{radicand}</msqrt>")
                elif command == "begin":
                    environment = self.raw_group()
                    end_marker = f"\\end{{{environment}}}"
                    end = self.source.find(end_marker, self.pos)
                    if end < 0:
                        parts.append(f"<mi>{esc(environment)}</mi>")
                    elif environment in {"matrix", "bmatrix", "pmatrix", "vmatrix", "aligned"}:
                        content = self.source[self.pos:end]
                        self.pos = end + len(end_marker)
                        rows = [row.strip() for row in re.split(r"\\\\", content) if row.strip()]
                        table_rows = []
                        for row in rows:
                            cells = "".join(f"<mtd><mrow>{TexMath(cell).sequence()}</mrow></mtd>" for cell in row.split("&"))
                            table_rows.append(f"<mtr>{cells}</mtr>")
                        columns = "right left" if environment == "aligned" else "center"
                        displaystyle = ' displaystyle="true"' if environment in {"matrix", "bmatrix", "pmatrix", "vmatrix"} else ""
                        table = f'<mtable columnalign="{columns}"{displaystyle} rowspacing="0.35em">{"".join(table_rows)}</mtable>'
                        if environment == "bmatrix":
                            table = f'<mrow><mo fence="true" stretchy="true">[</mo>{table}<mo fence="true" stretchy="true">]</mo></mrow>'
                        elif environment == "pmatrix":
                            table = f'<mrow><mo fence="true" stretchy="true">(</mo>{table}<mo fence="true" stretchy="true">)</mo></mrow>'
                        elif environment == "vmatrix":
                            table = f'<mrow><mo fence="true" stretchy="true">|</mo>{table}<mo fence="true" stretchy="true">|</mo></mrow>'
                        parts.append(table)
                    else:
                        parts.append(f"<mi>{esc(environment)}</mi>")
                elif command in {"mathrm", "text", "operatorname"}:
                    text = self.raw_group()
                    tag = "mtext" if command == "text" else "mi"
                    parts.append(f'<{tag} mathvariant="normal">{esc(text)}</{tag}>')
                elif command == ",":
                    parts.append('<mspace width="0.2em"/>')
                elif command in {"quad", "qquad"}:
                    parts.append(f'<mspace width="{"1em" if command == "quad" else "2em"}"/>')
                elif command in FUNCTIONS:
                    parts.append(f'<mi mathvariant="normal">{command}</mi><mo>⁡</mo>')
                elif command in GREEK:
                    parts.append(f"<mi>{GREEK[command]}</mi>")
                elif command in MATH_SYMBOLS:
                    parts.append(f"<mo>{MATH_SYMBOLS[command]}</mo>")
                elif command in {"left", "right"}:
                    continue
                elif command in {"%", "_", "{", "}"}:
                    parts.append(f"<mo>{esc(command)}</mo>")
                else:
                    parts.append(f"<mi>{esc(command)}</mi>")
                continue
            if char.isalpha():
                end = self.pos + 1
                while end < len(self.source) and self.source[end].isalpha():
                    end += 1
                word = self.source[self.pos:end]
                self.pos = end
                parts.append(f"<mi>{esc(word)}</mi>")
                continue
            if char.isdigit() or (char == "." and self.pos + 1 < len(self.source) and self.source[self.pos + 1].isdigit()):
                end = self.pos + 1
                while end < len(self.source) and (self.source[end].isdigit() or self.source[end] == "."):
                    end += 1
                parts.append(f"<mn>{esc(self.source[self.pos:end])}</mn>")
                self.pos = end
                continue
            if char in "()[]|":
                parts.append(f'<mo fence="true">{esc(char)}</mo>')
            elif char in "+-=<>!,":
                parts.append(f"<mo>{esc(char)}</mo>")
            else:
                parts.append(f"<mo>{esc(char)}</mo>")
            self.pos += 1
        return "".join(parts)

    def atom(self) -> str:
        while self.pos < len(self.source) and self.source[self.pos].isspace():
            self.pos += 1
        if self.pos >= len(self.source):
            return "<mrow></mrow>"
        if self.source[self.pos] == "{":
            self.pos += 1
            return f"<mrow>{self.sequence(closing=True)}</mrow>"
        if self.source[self.pos] == "\\":
            self.pos += 1
            command = self.command(after_slash=False)
            if command == "frac":
                self.fraction_depth += 1
                try:
                    numerator, denominator = self.atom(), self.atom()
                finally:
                    self.fraction_depth -= 1
                return f"<mfrac>{numerator}{denominator}</mfrac>"
            if command == "sqrt":
                radicand = self.atom()
                if self.lower_radicals or self.fraction_depth > 0:
                    return f'<msqrt><mrow class="radicand-centered">{radicand}</mrow></msqrt>'
                return f"<msqrt>{radicand}</msqrt>"
            if command in {"mathrm", "text", "operatorname"}:
                text = self.raw_group()
                tag = "mtext" if command == "text" else "mi"
                return f'<{tag} mathvariant="normal">{esc(text)}</{tag}>'
            if command in GREEK:
                return f"<mi>{GREEK[command]}</mi>"
            if command in FUNCTIONS:
                return f'<mi mathvariant="normal">{command}</mi>'
            return f"<mi>{esc(MATH_SYMBOLS.get(command, command))}</mi>"
        char = self.source[self.pos]
        self.pos += 1
        if char.isdigit():
            return f"<mn>{char}</mn>"
        if char.isalpha():
            return f"<mi>{char}</mi>"
        return f"<mo>{esc(char)}</mo>"

    def raw_group(self) -> str:
        while self.pos < len(self.source) and self.source[self.pos].isspace():
            self.pos += 1
        if self.pos >= len(self.source) or self.source[self.pos] != "{":
            return ""
        self.pos += 1
        start = self.pos
        depth = 1
        while self.pos < len(self.source) and depth:
            if self.source[self.pos] == "{":
                depth += 1
            elif self.source[self.pos] == "}":
                depth -= 1
            self.pos += 1
        return self.source[start:self.pos - 1]

    def command(self, after_slash: bool = True) -> str:
        if after_slash:
            self.pos += 1
        if self.pos < len(self.source) and self.source[self.pos].isalpha():
            end = self.pos + 1
            while end < len(self.source) and self.source[end].isalpha():
                end += 1
            command = self.source[self.pos:end]
            self.pos = end
            return command
        if self.pos < len(self.source):
            char = self.source[self.pos]
            self.pos += 1
            return char
        return ""


class NoteRenderer(mistune.HTMLRenderer):
    """GFM-oriented HTML renderer, with the site's code/table/task styling."""

    def safe_url(self, url: str) -> str:
        # Preserve CommonMark URI destinations, including custom schemes.
        return esc(url)

    def block_code(self, code: str, info: str | None = None) -> str:
        info = (info or "").strip().split(maxsplit=1)
        language = info[0].lower() if info else ""
        language_class = f' class="language-{esc(language)}"' if re.fullmatch(r"[a-z0-9_-]+", language) else ""
        if code and not code.endswith("\n"):
            code += "\n"
        return f"<pre><code{language_class}>{esc(code)}</code></pre>\n"

    def block_html(self, raw_html: str) -> str:
        # Mistune already includes source line endings in this token.
        return raw_html

    def table(self, text: str) -> str:
        header = re.search(r"<thead>\s*<tr>(.*?)</tr>", text, re.S)
        column_count = len(re.findall(r"<th(?:\s|>)", header.group(1))) if header else 0
        table_class = ' class="wide-table"' if column_count >= 6 else ""
        return f'<div class="table-wrap"><table{table_class}>\n{text}</table></div>\n'

    def table_body(self, text: str) -> str:
        return f"<tbody>\n{text}</tbody>\n" if text.strip() else ""

    def table_cell(self, text: str, align: str | None = None, head: bool = False) -> str:
        tag = "th" if head else "td"
        alignment = f' align="{esc(align)}"' if align else ""
        return f"  <{tag}{alignment}>{text}</{tag}>\n"

    def list_item(self, text: str, **attrs: object) -> str:
        # CommonMark includes a separating space before nested block elements.
        text = re.sub(r"(?<!\s)(?=<(?:ul|ol|blockquote|pre|h[1-6])\b)", " ", text)
        return f"<li>{text}</li>\n"

    def task_list_item(self, text: str, checked: bool = False, **attrs: object) -> str:
        check = " checked" if checked else ""
        text = re.sub(r"(?<!\s)(?=<(?:ul|ol|blockquote|pre|h[1-6])\b)", " ", text)
        return f'<li><input type="checkbox" disabled{check}> {text}</li>\n'


def raw_html_comments(markdown: mistune.Markdown) -> None:
    """Preserve CommonMark's permissive inline HTML comment forms."""
    pattern = r"<!-->|<!--->|<!--[\s\S]*?-->"

    def parse_comment(inline: object, match: re.Match[str], state: object) -> int:
        state.append_token({"type": "raw_html_comment", "raw": match.group(0)})
        return match.end()

    markdown.inline.register("raw_html_comment", pattern, parse_comment, before="inline_html")
    markdown.renderer.register("raw_html_comment", lambda renderer, text: text)


def gfm_autolinks(markdown: mistune.Markdown) -> None:
    """Add GFM's bare www and email autolinks alongside scheme URLs."""
    www_pattern = r"(?<![\w@])www\.[^\s<>]+"
    url_pattern = r"(?i)(?:https?|ftp)://[^\s<>]+"
    email_pattern = r"(?<![A-Za-z0-9.!#$%&'*+/=?^_`{|}~-])[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+(?![A-Za-z0-9_-])"

    def append_link(inline: object, match: re.Match[str], state: object, prefix: str) -> int:
        raw = match.group(0)
        url = raw
        if prefix in {"http://", ""}:
            entity = re.search(r"&(?:[A-Za-z][A-Za-z0-9]+|#\d+|#x[0-9A-Fa-f]+);$", url)
            if entity:
                url = url[:entity.start()]
            while url and url[-1] in ".,:;!?*_~":
                url = url[:-1]
            while url.endswith(")") and url.count(")") > url.count("("):
                url = url[:-1]
        if state.in_link:
            inline.process_text(raw, state)
        else:
            state.append_token({
                "type": "link",
                "children": [{"type": "text", "raw": url}],
                "attrs": {"url": prefix + url},
            })
            if raw[len(url):]:
                inline.process_text(raw[len(url):], state)
        return match.end()

    markdown.inline.register(
        "gfm_www", www_pattern,
        lambda inline, match, state: append_link(inline, match, state, "http://"),
        before="auto_email",
    )
    markdown.inline.register(
        "gfm_url", url_pattern,
        lambda inline, match, state: append_link(inline, match, state, ""),
        before="auto_email",
    )
    markdown.inline.register(
        "gfm_email", email_pattern,
        lambda inline, match, state: append_link(inline, match, state, "mailto:"),
        before="auto_email",
    )


def normalize_gfm_tables(source: str) -> str:
    """Normalize GFM's optional table edge pipes and uneven row cell counts."""
    lines = source.splitlines()
    output: list[str] = []
    i = 0
    fence_char = ""
    fence_size = 0

    def cells(line: str) -> list[str]:
        value = line.strip()
        if value.startswith("|"):
            value = value[1:]
        if value.endswith("|") and not value.endswith("\\|"):
            value = value[:-1]
        result: list[str] = []
        start = 0
        code_ticks = 0
        j = 0
        while j < len(value):
            if value[j] == "`":
                end = j + 1
                while end < len(value) and value[end] == "`":
                    end += 1
                run = end - j
                code_ticks = 0 if code_ticks == run else (run if not code_ticks else code_ticks)
                j = end
                continue
            if value[j] == "|" and not code_ticks:
                backslashes = 0
                k = j - 1
                while k >= 0 and value[k] == "\\":
                    backslashes += 1
                    k -= 1
                if backslashes % 2 == 0:
                    result.append(value[start:j].strip())
                    start = j + 1
            j += 1
        result.append(value[start:].strip())
        return result

    delimiter_cell = re.compile(r"^:?-{1,}:?$")
    block_start = re.compile(r"^(?: {0,3}(?:>|#{1,6}\s|`{3,}|~{3,}|[-+*]\s|\d+[.)]\s)| {0,3}(?:\*\s*){3,}$)")
    while i < len(lines):
        line = lines[i]
        fence = re.match(r"^\s{0,3}(`{3,}|~{3,})", line)
        if fence_char:
            output.append(line)
            if re.match(rf"^\s{{0,3}}{re.escape(fence_char)}{{{fence_size},}}\s*$", line):
                fence_char, fence_size = "", 0
            i += 1
            continue
        if fence:
            fence_char, fence_size = fence.group(1)[0], len(fence.group(1))
            output.append(line)
            i += 1
            continue
        if i + 1 >= len(lines):
            output.append(line)
            break
        header_cells = cells(line)
        delimiter_cells = cells(lines[i + 1])
        if ("|" not in line or len(header_cells) != len(delimiter_cells)
                or len(header_cells) < 1
                or not all(delimiter_cell.fullmatch(cell.replace(" ", "")) for cell in delimiter_cells)):
            output.append(line)
            i += 1
            continue

        column_count = len(header_cells)
        output.append("| " + " | ".join(header_cells) + " |")
        output.append("| " + " | ".join(delimiter_cells) + " |")
        i += 2
        while i < len(lines) and lines[i].strip() and not block_start.match(lines[i]):
            row_cells = cells(lines[i])
            row_cells = row_cells[:column_count] + [""] * max(0, column_count - len(row_cells))
            output.append("| " + " | ".join(row_cells) + " |")
            i += 1
        continue
    return "\n".join(output)


def protect_inline_math(line: str, math_map: dict[str, tuple[str, bool]]) -> str:
    """Replace $...$ outside inline code so the Markdown parser leaves it alone."""
    output: list[str] = []
    i = 0
    while i < len(line):
        if line[i] == "`":
            run_end = i + 1
            while run_end < len(line) and line[run_end] == "`":
                run_end += 1
            delimiter = line[i:run_end]
            close = line.find(delimiter, run_end)
            if close >= 0:
                output.append(line[i:close + len(delimiter)])
                i = close + len(delimiter)
                continue
        if line[i] == "$" and (i == 0 or line[i - 1] != "\\") and not line.startswith("$$", i):
            close = i + 1
            while close < len(line):
                close = line.find("$", close)
                if close < 0:
                    break
                if line[close - 1] != "\\":
                    break
                close += 1
            if close >= 0 and close < len(line) and close > i + 1:
                token = f"ZZTECHMATH{len(math_map):06d}TOKENZZ"
                math_map[token] = (line[i + 1:close], False)
                output.append(token)
                i = close + 1
                continue
        output.append(line[i])
        i += 1
    return "".join(output)


def protect_math(source: str) -> tuple[str, dict[str, tuple[str, bool]]]:
    lines = source.splitlines()
    output: list[str] = []
    math_map: dict[str, tuple[str, bool]] = {}
    fence_char = ""
    fence_size = 0
    i = 0
    while i < len(lines):
        line = lines[i]
        fence = re.match(r"^\s{0,3}(`{3,}|~{3,})", line)
        if fence_char:
            output.append(line)
            if re.match(rf"^\s{{0,3}}{re.escape(fence_char)}{{{fence_size},}}\s*$", line):
                fence_char, fence_size = "", 0
            i += 1
            continue
        if fence:
            fence_char, fence_size = fence.group(1)[0], len(fence.group(1))
            output.append(line)
            i += 1
            continue
        stripped = line.strip()
        if stripped.startswith("$$"):
            token = f"ZZTECHMATH{len(math_map):06d}TOKENZZ"
            same_line = re.match(r"^\$\$(.*?)\$\$\s*$", stripped)
            if same_line:
                formula = same_line.group(1)
                i += 1
            else:
                formula_lines = [stripped[2:]] if stripped[2:].strip() else []
                i += 1
                while i < len(lines) and "$$" not in lines[i]:
                    formula_lines.append(lines[i])
                    i += 1
                if i < len(lines):
                    before, _, after = lines[i].partition("$$")
                    if before.strip():
                        formula_lines.append(before)
                    if after.strip():
                        output.append(protect_inline_math(after, math_map))
                    i += 1
                formula = " ".join(formula_lines)
            math_map[token] = (formula, True)
            output.extend(["", token, ""])
            continue
        output.append(protect_inline_math(line, math_map))
        i += 1
    return "\n".join(output), math_map



def render_aligned_equation(formula: str) -> str | None:
    match = re.fullmatch(r"\s*\\begin\{aligned\}(.*?)\\end\{aligned\}\s*", formula, re.S)
    if not match:
        return None
    rows = [row.strip() for row in re.split(r"\\\\", match.group(1)) if row.strip()]
    rendered_rows = []
    for row in rows:
        cells = row.split("&")
        if len(cells) != 2:
            return None
        label = TexMath(cells[0]).sequence()
        expression = TexMath(cells[1]).sequence()
        rendered_rows.append(
            '<div class="aligned-equation-row">'
            f'<span class="aligned-equation-label"><math xmlns="{MATH_NS}"><mstyle displaystyle="true"><mrow>{label}</mrow></mstyle></math></span>'
            f'<span class="aligned-equation-expression"><math xmlns="{MATH_NS}"><mstyle displaystyle="true"><mrow>{expression}</mrow></mstyle></math></span>'
            '</div>'
        )
    return '<div class="aligned-equation">' + "".join(rendered_rows) + '</div>'


def render_markdown(source: str, *, gfm: bool = True) -> str:
    protected, math_map = protect_math(source)
    if gfm:
        protected = normalize_gfm_tables(protected)
    renderer = NoteRenderer(escape=False)
    plugins: list[object] = [raw_html_comments]
    if gfm:
        plugins.extend(["table", "task_lists", "strikethrough", gfm_autolinks])
    parser = mistune.create_markdown(
        renderer=renderer,
        plugins=plugins,
    )
    rendered = parser(protected)
    for token, (formula, display) in math_map.items():
        aligned_html = render_aligned_equation(formula)
        math_html = aligned_html or TexMath(formula, lower_radicals=not display).parse()
        if display:
            if aligned_html is None:
                math_html = math_html.replace("<math ", '<math display="block" ', 1)
            rendered = rendered.replace(f"<p>{token}</p>", f'<div class="equation">{math_html}</div>')
        else:
            rendered = rendered.replace(token, math_html)
    if gfm:
        # GFM's tag filter disarms the small set of dangerous raw HTML elements.
        rendered = re.sub(
            r"(?i)</?(?:title|textarea|style|xmp|iframe|noembed|noframes|plaintext|script)(?=[\s/>])",
            lambda match: "&lt;" + match.group(0)[1:],
            rendered,
        )
        rendered = re.sub(
            r"(?s)<table\b.*?</table>",
            lambda match: re.sub(r"<code>\\\|</code>", "<code>|</code>", match.group(0)),
            rendered,
        )
    return rendered


def parse_front_matter(source: str) -> tuple[dict[str, str | list[str]], str]:
    if not source.startswith("---\n"):
        raise ValueError("Markdownファイルの先頭にYAML形式のメタデータ(--- ... ---)が必要です")
    end = source.find("\n---", 4)
    if end < 0:
        raise ValueError("メタデータの終端 --- が見つかりません")
    metadata: dict[str, str | list[str]] = {}
    for row in source[4:end].splitlines():
        if not row.strip() or row.lstrip().startswith("#") or ":" not in row:
            continue
        key, value = row.split(":", 1)
        key, value = key.strip(), value.strip()
        if key == "tags":
            value = value.strip("[]")
            metadata[key] = [item.strip().strip("\"'") for item in value.split(",") if item.strip()]
        else:
            metadata[key] = value.strip("\"'")
    body = source[end + len("\n---"):].lstrip("\r\n")
    for key in ("title", "category", "date"):
        if not metadata.get(key):
            raise ValueError(f"メタデータに {key}: が必要です")
    metadata.setdefault("description", "")
    metadata.setdefault("tags", [])
    return metadata, body


def render_page(metadata: dict[str, str | list[str]], body_html: str, target: Path) -> str:
    title = str(metadata["title"])
    category = str(metadata["category"])
    note_date = str(metadata["date"])
    tags = metadata.get("tags", [])
    if isinstance(tags, str):
        tags = [tag.strip() for tag in tags.split(",") if tag.strip()]
    tags_text = "　".join(f"#{tag}" for tag in tags)
    date_display = note_date.replace("-", ".")
    root_link = Path(os.path.relpath(ROOT, target.parent)).as_posix()
    css_link = f"{root_link}/assets/css/style.css"
    script_link = f"{root_link}/assets/js/article.js"
    home_link = f"{root_link}/index.html"
    return f'''<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="{esc(str(metadata.get("description", "")))}">
  <title>{esc(title)} | 技術ノート</title>
  <link rel="stylesheet" href="{esc(css_link)}">
  <script src="{esc(script_link)}" defer></script>
</head>
<body>
  <header class="site-header"><div class="header-inner"><a class="brand" href="{esc(home_link)}"><span class="brand-mark">技</span><span>技術ノート</span></a></div></header>
  <main class="article-shell">
    <nav class="breadcrumb" aria-label="パンくず"><a href="{esc(home_link)}">ノート一覧</a>　/　{esc(category)}</nav>
    <header class="article-header"><span class="category-label">{esc(category)}</span><h1>{esc(title)}</h1><div class="article-meta"><time datetime="{esc(note_date)}">{esc(date_display)}</time><span>{esc(tags_text)}</span></div></header>
    <article class="article-content">
{body_html}
    </article>
    <a class="back-link" href="{esc(home_link)}">← ノート一覧に戻る</a>
  </main>
  <footer class="site-footer"><p>技術ノート</p></footer>
</body>
</html>
'''


def main() -> int:
    markdown_files = sorted(NOTES_DIR.rglob("*.md"))
    if not markdown_files:
        print("No Markdown files found in notes/.")
        return 1
    catalog = []
    for source_path in markdown_files:
        try:
            if source_path.parent == NOTES_DIR:
                raise ValueError("each Markdown note must be inside its own notes/<note-name>/ folder")
            metadata, body = parse_front_matter(source_path.read_text(encoding="utf-8"))
            html_body = render_markdown(body)
            target = source_path.with_suffix(".html")
            target.write_text(render_page(metadata, html_body, target), encoding="utf-8")
            catalog.append({
                "title": metadata["title"], "category": metadata["category"], "date": metadata["date"],
                "description": metadata["description"], "tags": metadata["tags"],
                "path": target.relative_to(ROOT).as_posix(),
            })
            print(f"Generated: {target.relative_to(ROOT).as_posix()}")
        except (OSError, ValueError) as error:
            print(f"Failed: {source_path.name}. Check its front matter and Markdown syntax.")
            return 1
    catalog.sort(key=lambda item: str(item["date"]), reverse=True)
    CATALOG_FILE.write_text(
        "// markdown_to_html.py が生成します。直接編集しないでください。\n"
        "window.techNotes = " + json.dumps(catalog, ensure_ascii=False, indent=2) + ";\n",
        encoding="utf-8",
    )
    print(f"Updated: {CATALOG_FILE.relative_to(ROOT).as_posix()} ({len(catalog)} notes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())


