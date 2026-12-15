// Code blocks: lightweight offline Python highlighting and copy control.
const pythonKeywords = new Set([
  "and", "as", "assert", "async", "await", "break", "class", "continue",
  "def", "del", "elif", "else", "except", "False", "finally", "for",
  "from", "global", "if", "import", "in", "is", "lambda", "nonlocal",
  "not", "or", "pass", "raise", "return", "True", "try", "while", "with", "yield", "None"
]);
const pythonBuiltins = new Set(["abs", "bool", "dict", "float", "int", "len", "list", "max", "min", "print", "range", "round", "str", "sum", "tuple"]);

function escapeHtml(value) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function highlightPython(code) {
  const tokenPattern = /#[^\n]*|'''[\s\S]*?'''|"""[\s\S]*?"""|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|\b[A-Za-z_]\w*\b|\b\d+(?:\.\d+)?\b|(?:==|!=|<=|>=|\+=|-=|\*=|\/=|\*\*|[-+*/%=<>])|[()[\]{},.:]/g;
  let output = "";
  let cursor = 0;
  for (const match of code.matchAll(tokenPattern)) {
    const token = match[0];
    output += escapeHtml(code.slice(cursor, match.index));
    let kind = "";
    if (token.startsWith("#")) kind = "comment";
    else if (/^[\"']/.test(token)) kind = "string";
    else if (pythonKeywords.has(token)) kind = "keyword";
    else if (pythonBuiltins.has(token)) kind = "builtin";
    else if (/^\d/.test(token)) kind = "number";
    else if (/^(?:==|!=|<=|>=|\+=|-=|\*=|\/=|\*\*|[-+*/%=<>])$/.test(token)) kind = "operator";
    else if (/^[A-Za-z_]\w*$/.test(token) && /^\s*\(/.test(code.slice(match.index + token.length))) kind = "function";
    output += kind ? `<span class="syntax-${kind}">${escapeHtml(token)}</span>` : escapeHtml(token);
    cursor = match.index + token.length;
  }
  output += escapeHtml(code.slice(cursor));
  return output;
}

async function copyText(value) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch { /* Try the local-file-compatible fallback below. */ }
  }
  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();
  return copied;
}

document.querySelectorAll("pre > code").forEach((code) => {
  let block = code.closest(".code-block");
  if (!block) {
    block = document.createElement("div");
    block.className = "code-block";
    const pre = code.parentElement;
    pre.before(block);
    block.append(pre);
  }
  const source = code.textContent;
  if (code.classList.contains("language-python")) code.innerHTML = highlightPython(source);

  let toolbar = block.querySelector(".code-toolbar");
  if (!toolbar) {
    toolbar = document.createElement("div");
    toolbar.className = "code-toolbar";
    const language = document.createElement("span");
    language.className = "code-language";
    const languageClass = [...code.classList].find((name) => name.startsWith("language-"));
    language.textContent = languageClass ? languageClass.slice("language-".length).toUpperCase() : "Code";
    toolbar.append(language);
    block.prepend(toolbar);
  }
  const button = document.createElement("button");
  button.className = "copy-code";
  button.type = "button";
  button.setAttribute("aria-label", "コードをコピー");
  button.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><rect x="7" y="6" width="9" height="11" rx="1.5"></rect><path d="M13 6V4.5A1.5 1.5 0 0 0 11.5 3h-7A1.5 1.5 0 0 0 3 4.5v9A1.5 1.5 0 0 0 4.5 15H7"></path></svg><span>コピー</span>';
  button.addEventListener("click", async () => {
    const label = button.querySelector("span");
    const copied = await copyText(source);
    label.textContent = copied ? "コピーしました" : "コピーできません";
    button.setAttribute("aria-label", copied ? "コードをコピーしました" : "コードをコピーできませんでした");
    button.classList.toggle("is-copied", copied);
    window.setTimeout(() => {
      label.textContent = "コピー";
      button.setAttribute("aria-label", "コードをコピー");
      button.classList.remove("is-copied");
    }, 1800);
  });
  toolbar.append(button);
});
