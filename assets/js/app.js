// notes-data.js は update_catalog.py が Markdown のメタデータから生成します。
const notes = window.techNotes ?? [];

const list = document.querySelector("#note-list");
const searchInput = document.querySelector("#note-search");
const filters = document.querySelector("#category-filters");
const resultCount = document.querySelector("#result-count");
const emptyState = document.querySelector("#empty-state");
let activeCategory = "all";

const categories = [...new Set(notes.map((note) => note.category))];
for (const category of categories) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "filter-button";
  button.dataset.category = category;
  button.setAttribute("aria-pressed", "false");
  button.textContent = category;
  filters.append(button);
}

function formatDate(date) {
  const [year, month, day] = date.split("-");
  return year + "." + month + "." + day;
}

async function openDraft(note, button) {
  if (location.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(location.hostname)) {
    alert("Open Technical Notes.bat からトップを開いてください。");
    return;
  }
  button.disabled = true;
  try {
    const response = await fetch("/api/open-note", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({source: note.source})
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error || "下書きを開けませんでした。");
  } catch (error) {
    alert("下書きを開けませんでした。 " + String(error));
  } finally {
    button.disabled = false;
  }
}

function renderNotes() {
  const query = searchInput.value.trim().toLocaleLowerCase("ja");
  const visibleNotes = notes
    .filter((note) => activeCategory === "all" || note.category === activeCategory)
    .filter((note) => (note.title + " " + note.description + " " + note.category + " " + note.tags.join(" ")).toLocaleLowerCase("ja").includes(query))
    .sort((a, b) => b.date.localeCompare(a.date));

  list.replaceChildren();
  for (const note of visibleNotes) {
    const card = document.createElement(note.draft ? "button" : "a");
    card.className = "note-card";
    if (note.draft) {
      card.type = "button";
      card.setAttribute("aria-label", note.title + "の下書きを編集する");
      card.addEventListener("click", () => openDraft(note, card));
    } else {
      card.href = note.path;
      card.setAttribute("aria-label", note.title + "を開く");
    }

    const top = document.createElement("div");
    top.className = "card-topline";
    const category = document.createElement("span");
    category.className = "category-label";
    category.textContent = note.category;
    const date = document.createElement("time");
    date.className = "note-date";
    date.dateTime = note.date;
    date.textContent = formatDate(note.date);
    top.append(category, date);

    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = note.title;
    const description = document.createElement("p");
    description.className = "card-description";
    description.textContent = note.description;
    const footer = document.createElement("div");
    footer.className = "card-footer";
    const tags = document.createElement("span");
    tags.className = "tag-list";
    tags.textContent = note.tags.map((tag) => "#" + tag).join("  ");
    const action = document.createElement("span");
    action.className = note.draft ? "draft-label" : "card-arrow";
    action.textContent = note.draft ? "下書き・編集する" : "→";
    if (!note.draft) action.setAttribute("aria-hidden", "true");
    footer.append(tags, action);
    card.append(top, title, description, footer);
    list.append(card);
  }
  resultCount.textContent = visibleNotes.length + " 件";
  emptyState.hidden = visibleNotes.length !== 0;
}

filters.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-category]");
  if (!button) return;
  activeCategory = button.dataset.category;
  filters.querySelectorAll("button").forEach((item) => {
    const isActive = item === button;
    item.classList.toggle("is-active", isActive);
    item.setAttribute("aria-pressed", String(isActive));
  });
  renderNotes();
});

searchInput.addEventListener("input", renderNotes);
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
    event.preventDefault();
    searchInput.focus();
  }
  if (event.key === "Escape" && document.activeElement === searchInput) {
    searchInput.value = "";
    searchInput.blur();
    renderNotes();
  }
});
renderNotes();