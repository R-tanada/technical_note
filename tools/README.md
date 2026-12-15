# Markdown converter and checks

- `markdown_to_html.py` converts note Markdown into the site's shared HTML layout.
- `vendor/` contains Mistune 3.3.4 and its Python 3.9 typing compatibility dependency; no global pip installation is needed.
- `check_markdown.py` compares the CommonMark 0.31.2 official example corpus and checks this site's GFM and math extensions.
- `spec-commonmark.json` is the official test corpus from <https://spec.commonmark.org/0.31.2/spec.json>.
- `spec-gfm.txt` is the official GFM 0.29 specification and its extension examples from <https://github.com/github/cmark-gfm/blob/master/test/spec.txt> (CC BY-SA 4.0).

Run the checks from the project root with `python tools\check_markdown.py`.

The vendored libraries include their license files in their respective `.dist-info/licenses/` folders.
