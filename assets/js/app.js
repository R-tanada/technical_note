// notes-data.js は update_catalog.py が Markdown のメタデータから生成します。
const notes = window.techNotes ?? [];

const list = document.querySelector("#note-list");
const searchInput = document.querySelector("#note-search");
const filters = document.querySelector("#category-filters");
const resultCount = document.querySelector("#result-count");
const emptyState = document.querySelector("#empty-state");
let activeCategory = "all";

function renderCategories() {
  filters.querySelectorAll('button:not([data-category="all"])').forEach(button=>button.remove());
  const categories = new Set(notes.map(note=>note.category));
  if (!categories.has(activeCategory)) activeCategory = "all";
  filters.firstElementChild.classList.toggle("is-active",activeCategory === "all");
  filters.firstElementChild.setAttribute("aria-pressed",String(activeCategory === "all"));
  for (const category of categories) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "filter-button";
    button.dataset.category = category;
    button.setAttribute("aria-pressed", String(activeCategory === category));
    button.classList.toggle("is-active",activeCategory === category);
    button.textContent = category;
    filters.append(button);
  }
}
renderCategories();

function formatDate(date) {
  const [year, month, day] = date.split("-");
  return year + "." + month + "." + day;
}

async function openNote(note, button) {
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
    if (!notes.some(item => item.category === note.category)) {
      for (const button of filters.querySelectorAll("button")) {
        if (button.dataset.category === note.category && button.dataset.category !== "all") button.remove();
      }
      if (activeCategory === note.category) filters.firstElementChild.click();
    }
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
      card.addEventListener("click", () => openNote(note, card));
    } else {
      card.href = note.path.split("/").map(encodeURIComponent).join("/");
      if (note.htmlOnly && location.protocol === "http:") card.href = "/__reader/" + card.getAttribute("href");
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
      renderCategories();
      renderNotes();
    } catch { /* The local server may be restarting. */ }
    finally { pending = false; }
  }
  setInterval(syncCatalog,1500);
  window.addEventListener("pageshow",syncCatalog);
}
