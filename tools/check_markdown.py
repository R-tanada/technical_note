from __future__ import annotations

import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
from markdown_to_html import normalize_gfm_tables, render_markdown


class Tree(HTMLParser):
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = ["root", [], []]
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        clean_attrs = tuple(sorted((key, value or "") for key, value in attrs if not (key == "class" and tag == "code")))
        node = [tag, clean_attrs, []]
        self.stack[-1][2].append(node)
        if tag not in self.VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in self.VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        for pos in range(len(self.stack) - 1, 0, -1):
            if self.stack[pos][0] == tag:
                del self.stack[pos:]
                return

    def handle_data(self, data):
        if not data:
            return
        if any(node[0] in {"pre", "code"} for node in self.stack):
            text = data
        else:
            text = re.sub(r"\s+", " ", data)
            if not text.strip():
                return
        self.stack[-1][2].append(text)


def tree(text):
    parser = Tree()
    parser.feed(text)
    return parser.root


def gfm_extension_examples(path: Path):
    """Read official cmark-gfm fenced examples that declare extensions."""
    state = 0
    extensions = []
    markdown_lines = []
    html_lines = []
    header = ""
    for line in path.read_text(encoding="utf-8").splitlines(keepends=True):
        stripped = line.strip()
        if stripped.startswith("`" * 32 + " example"):
            state = 1
            extensions = stripped[32 + len(" example"):].split()
            markdown_lines, html_lines = [], []
        elif stripped == "`" * 32:
            if extensions:
                yield "".join(markdown_lines).replace("→", "\t"), "".join(html_lines).replace("→", "\t"), header
            state = 0
            extensions = []
        elif stripped == ".":
            state = 2
        elif state == 1:
            markdown_lines.append(line)
        elif state == 2:
            html_lines.append(line)
        elif line.startswith("# "):
            header = line[2:].strip()


spec_path = Path(__file__).with_name("spec-commonmark.json")
cases = json.loads(spec_path.read_text(encoding="utf-8"))
failures = []
for case in cases:
    actual, expected = tree(render_markdown(case["markdown"], gfm=False)), tree(case["html"])
    if actual != expected:
        failures.append(case)

expected_parser_edge_cases: set[int] = set()
found = {case["example"] for case in failures}
if found != expected_parser_edge_cases:
    print(f"CommonMark corpus: {len(cases) - len(failures)}/{len(cases)} exact examples match")
    for case in failures:
        print(f"  unexpected difference #{case['example']} [{case['section']}]")
    raise SystemExit(1)
print(f"CommonMark corpus: {len(cases) - len(failures)}/{len(cases)} exact HTML-tree matches")

gfm_cases = {
    "table": ("| A | B |\n|---|---|\n| 1 | 2 |\n", "<table>", "<td>1</td>"),
    "task list": ("- [x] done\n- [ ] todo\n", 'type="checkbox"', "checked"),
    "strikethrough": ("~~removed~~\n", "<del>removed</del>"),
    "autolink": ("Visit https://example.com\n", 'href="https://example.com"'),
    "raw HTML tag filter": ("<script>alert(1)</script>\n", "&lt;script>alert(1)&lt;/script>"),
}
for name, (source, *fragments) in gfm_cases.items():
    result = render_markdown(source)
    if not all(fragment in result for fragment in fragments):
        raise SystemExit(f"GFM check failed: {name}: {result!r}")
print(f"GFM extension smoke checks: {len(gfm_cases)}/{len(gfm_cases)} passed")

gfm_path = Path(__file__).with_name("spec-gfm.txt")
gfm_examples = list(gfm_extension_examples(gfm_path))
gfm_failures = []
for source, expected_html, section in gfm_examples:
    actual = tree(render_markdown(source, gfm=True))
    expected = tree(expected_html)
    # The site adds one overflow wrapper around GFM tables for narrow screens.
    def unwrap_table(node):
        if isinstance(node, list) and len(node) == 3 and node[0] == "div" and dict(node[1]).get("class") == "table-wrap":
            return unwrap_table(node[2][0]) if node[2] else node
        if isinstance(node, list):
            return [unwrap_table(child) for child in node]
        return node
    if unwrap_table(actual) != unwrap_table(expected):
        gfm_failures.append((section, source, expected_html, render_markdown(source, gfm=True)))
if gfm_failures:
    print(f"GFM extension corpus: {len(gfm_examples) - len(gfm_failures)}/{len(gfm_examples)} exact HTML-tree matches")
    for section, source, expected_html, actual_html in gfm_failures[:8]:
        print(f"  difference [{section}] {source[:80]!r}")
        print("    normalized:", repr(normalize_gfm_tables(source)))
        print("    expected:", repr(tree(expected_html)[2]))
        print("    actual:  ", repr(tree(actual_html)[2]))
    raise SystemExit(1)
print(f"GFM extension corpus: {len(gfm_examples)}/{len(gfm_examples)} exact HTML-tree matches")

math_cases = {
    "inline fraction": ("value $\\frac{a}{b}$", "<math", "<mfrac>", "</p>"),
    "display matrix": ("$$\\begin{bmatrix}a & b\\\\c & d\\end{bmatrix}$$", 'display="block"', "<mtable", "</div>"),
}
for name, (source, *fragments) in math_cases.items():
    result = render_markdown(source)
    if not all(fragment in result for fragment in fragments):
        raise SystemExit(f"Math check failed: {name}: {result!r}")
print(f"Math smoke checks: {len(math_cases)}/{len(math_cases)} passed")
