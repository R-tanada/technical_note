// notes-data.js は update_catalog.py が Markdown のメタデータから生成します。
const notes = window.techNotes ?? [];

const list = document.querySelector("#note-list");
const searchInput = document.querySelector("#note-search");
const filters = document.querySelector("#category-filters");
const resultCount = document.querySelector("#result-count");
const emptyState = document.querySelector("#empty-state");
const sortBy = document.querySelector("#note-sort");
let activeCategory = null;
let draftsOnly = false;

function renderCategories() {
  const categories = new Set(notes.map(note=>note.category));
  if (!categories.has(activeCategory)) activeCategory = null;
  const hasDrafts = notes.some(note=>note.draft);
  if (!hasDrafts) draftsOnly = false;
  filters.replaceChildren(filters.firstElementChild);
  for (const category of categories) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "filter-button";
    button.dataset.category = category;
    button.textContent = category;
    filters.append(button);
  }
  if (hasDrafts) {
    const draft = document.createElement("button");
    draft.type = "button";
    draft.className = "filter-button";
    draft.dataset.drafts = "";
    draft.textContent = "下書き";
    filters.append(draft);
  }
  updateFilters();
}

function updateFilters() {
  for (const button of filters.children) {
    const active = draftsOnly ? button.hasAttribute("data-drafts")
      : activeCategory === null ? button === filters.firstElementChild
      : button !== filters.firstElementChild && button.dataset.category === activeCategory;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  document.querySelector("#notes-heading").textContent =
    draftsOnly ? "下書き" : activeCategory ?? "ノート一覧";
}
renderCategories();

function formatDate(date) {
  const [year, month, day] = date.split("-");
  return year + "." + month + "." + day;
}

async function openNote(note, button) {
  if (location.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(location.hostname)) {
    alert("app フォルダの Technical Notes.exe を起動してください。");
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
    if (!response.ok) throw Error(result.error || "ノートを開けませんでした。");
    if (result.editorUrl) return location.assign(result.editorUrl);
  } catch (error) {
    alert("ノートを開けませんでした。 " + String(error));
  } finally {
    button.disabled = false;
  }
}

const trashDialog = document.querySelector("#trash-dialog");
const trashSubmit = document.querySelector("#trash-submit");
const trashCancel = document.querySelector("#trash-cancel");
let selectedNote;
trashCancel.onclick = () => trashDialog.close();
trashDialog.oncancel = event => { if (trashSubmit.disabled) event.preventDefault(); };
trashSubmit.onclick = async () => {
  const note = selectedNote;
  trashSubmit.disabled = trashCancel.disabled = true;
  try {
    const response = await fetch("/api/trash-note", {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({source: note.source})
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    notes.splice(notes.indexOf(note), 1);
    trashDialog.close();
    renderCategories();
    renderNotes();
    if (result.warning) alert(result.warning);
  } catch (error) {
    alert("削除できませんでした。 " + error.message);
  } finally {
    trashSubmit.disabled = trashCancel.disabled = false;
  }
};

document.addEventListener("click", event => {
  const menu = list.querySelector("details[open]");
  if (menu && !menu.contains(event.target)) menu.open = false;
});

function noteOptions(note) {
  const menu = document.createElement("details");
  menu.className = "note-options";
  menu.innerHTML = `<summary>•••</summary><div>
    <button><svg viewBox="0 0 24 24"><path d="M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4"/></svg>編集</button>
    <button><svg viewBox="0 0 24 24"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg>削除</button>
  </div>`;
  const trigger = menu.querySelector("summary");
  trigger.setAttribute("aria-label", note.title + "の操作");
  menu.onkeydown = event => {
    if (event.key === "Escape") {
      menu.open = false;
      trigger.focus();
    }
  };
  const [edit, remove] = menu.querySelectorAll("button");
  edit.onclick = () => {
    menu.open = false;
    trigger.focus();
    openNote(note, edit);
  };
  remove.onclick = () => {
    menu.open = false;
    trigger.focus();
    selectedNote = note;
    document.querySelector("#trash-title").textContent = note.title;
    trashDialog.showModal();
  };
  return menu;
}

function renderNotes() {
  const query = searchInput.value.trim().toLocaleLowerCase("ja");
  const visibleNotes = notes
    .filter((note) => draftsOnly ? note.draft : activeCategory === null || note.category === activeCategory)
    .filter((note) => (note.title + " " + note.description + " " + note.category + " " + note.tags.join(" ")).toLocaleLowerCase("ja").includes(query))
    .sort((a, b) => sortBy.value === "title" ? a.title.localeCompare(b.title, "ja") : b.date.localeCompare(a.date));

  list.replaceChildren();
  for (const note of visibleNotes) {
    const card = document.createElement(note.draft ? "button" : "a");
    card.className = "note-card";
    if (note.draft) {
      card.type = "button";
      card.setAttribute("aria-label", note.title + "の下書きを編集する");
      card.addEventListener("click", () => openNote(note, card));
    } else {
      card.href = note.path.split("/").map(encodeURIComponent).join("/");
      if (note.htmlOnly && location.protocol === "http:") card.href = "/__reader/" + card.getAttribute("href");
      card.setAttribute("aria-label", note.title + "を開く");
    }

    const icon = document.createElement("span");
    icon.className = "note-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = '<svg width="20" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 2H14L20 8V22H4ZM14 2V8H20M8 12H16M8 16H14"/></svg>';
    const category = document.createElement("span");
    category.className = "category-label";
    category.textContent = note.category;
    const date = document.createElement("time");
    date.className = "note-date";
    date.dateTime = note.date;
    date.textContent = formatDate(note.date);


    const title = document.createElement("h3");
    title.className = "card-title";
    title.textContent = note.title;
    const description = document.createElement("p");
    description.className = "card-description";
    description.textContent = note.description;
    const text = document.createElement("div");
    text.className = "note-text";
    if (note.draft) {
      const badge = document.createElement("span");
      badge.className = "draft-label";
      badge.textContent = "下書き";
      title.append(badge);
    }
    text.append(title, description);
    if (note.tags.length) {
      const tags = document.createElement("small");
      tags.textContent = note.tags.map(tag => "#" + tag).join("　");
      text.append(tags);
    }
    card.append(icon, text, category, date);
    const row = document.createElement("div");
    row.className = "note-row";
    row.append(card);
    if (!note.htmlOnly) row.append(noteOptions(note));
    list.append(row);
  }
  resultCount.textContent = visibleNotes.length + " 件";
  emptyState.hidden = visibleNotes.length !== 0;
}

filters.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  draftsOnly = button.hasAttribute("data-drafts");
  activeCategory = button === filters.firstElementChild ? null : button.dataset.category ?? null;
  updateFilters();
  renderNotes();
});

sortBy.addEventListener("change", renderNotes);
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

if (location.protocol === "http:" && ["127.0.0.1","localhost"].includes(location.hostname)) {
  let version = "", pending = false;
  async function syncCatalog() {
    if (pending || document.hidden) return;
    pending = true;
    try {
      const response = await fetch("/__catalog?" + version, {cache:"no-store"});
      if (!response.ok) return;
      const data = await response.json();
      if (document.querySelector("dialog[open],details[open]")) return;
      version = data.version;
      if (!data.notes || JSON.stringify(notes) === JSON.stringify(data.notes)) return;
      notes.splice(0,notes.length,...data.notes);
      window.dispatchEvent(new Event("note-catalog-updated"));
      renderCategories();
      renderNotes();
    } catch { /* The local server may be restarting. */ }
    finally { pending = false; }
  }
  setInterval(syncCatalog,1500);
  window.addEventListener("pageshow",syncCatalog);
}
