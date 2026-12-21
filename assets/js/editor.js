// Local edit mode for the In progress page.
// Loaded only on localhost when server.js is running, so it never ships to visitors.
// Edits stay in the browser until you press "Save changes", which writes data/in-progress.json
// (and data/projects.json when you mark something done).

import { h, state, formatDate, renderNowPanel, renderProjectsPanel, safeUrl } from "./app.js";

const STATUSES = [
  ["active", "Working on"],
  ["next", "Up next"],
  ["paused", "Paused"],
  ["idea", "Idea"],
];
const KINDS = ["Certification", "School", "Hardware", "Software", "Security", "Networking", "Personal"];

let dirtyNow = false;
let dirtyProjects = false;
let bar, msg, saveBtn, itemDialog, doneDialog;

export function init() {
  document.documentElement.classList.add("is-local");
  renderNowPanel({ toolbar: toolbar(), decorate });
  window.addEventListener("beforeunload", (e) => {
    if (dirtyNow || dirtyProjects) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
}

/* ---------- Toolbar ---------- */

function toolbar() {
  msg = h("p", { class: "edit-msg", role: "status", "aria-live": "polite" },
    "Only you see this, because the site is running on your computer. Edits stay in this tab until you save.");
  saveBtn = h("button", { type: "button", class: "btn btn-primary", disabled: true, onClick: save }, "Save changes");
  const fileInput = h("input", { type: "file", accept: "application/json,.json", hidden: true, onChange: importFile });
  bar = h("div", { class: "edit-bar" },
    h("p", { class: "edit-title" }, "Local edit mode"),
    msg,
    h("div", { class: "edit-actions" },
      h("button", { type: "button", class: "btn", onClick: () => openItem(null) }, "Add item"),
      saveBtn,
      h("button", { type: "button", class: "btn", onClick: exportJson }, "Export JSON"),
      h("button", { type: "button", class: "btn", onClick: () => fileInput.click() }, "Import JSON"),
      h("button", { type: "button", class: "btn", onClick: copyMarkdown }, "Copy as Markdown"),
      fileInput));
  return bar;
}

function say(text) {
  msg.textContent = text;
}

function markDirty(text) {
  dirtyNow = true;
  saveBtn.disabled = false;
  say(text || "You have unsaved changes.");
  rerender();
}

function rerender() {
  renderNowPanel();
}

/* ---------- Per-item actions ---------- */

function decorate(row, item, index) {
  const sameStatus = state.now.items
    .map((it, i) => ({ it, i }))
    .filter(({ it }) => (it.status || "active") === (item.status || "active"));
  const pos = sameStatus.findIndex(({ i }) => i === index);
  const name = item.title || "item";

  (row.querySelector(".row-main") || row).append(h("div", { class: "item-actions" },
    h("button", { type: "button", class: "text-button", "aria-label": `Edit ${name}`, onClick: () => openItem(index) }, "Edit"),
    pos > 0 ? h("button", { type: "button", class: "text-button", "aria-label": `Move ${name} up`,
      onClick: () => swap(index, sameStatus[pos - 1].i) }, "Move up") : null,
    pos < sameStatus.length - 1 ? h("button", { type: "button", class: "text-button", "aria-label": `Move ${name} down`,
      onClick: () => swap(index, sameStatus[pos + 1].i) }, "Move down") : null,
    h("button", { type: "button", class: "text-button", "aria-label": `Mark ${name} done and move it to Projects`,
      onClick: () => openDone(index) }, "Mark done"),
    h("button", { type: "button", class: "text-button", "aria-label": `Delete ${name}`,
      onClick: () => remove(index) }, "Delete")));
}

function swap(a, b) {
  const items = state.now.items;
  [items[a], items[b]] = [items[b], items[a]];
  markDirty();
}

function remove(index) {
  const item = state.now.items[index];
  if (!confirm(`Delete "${item.title}"? Nothing is written until you press Save changes.`)) return;
  state.now.items.splice(index, 1);
  markDirty(`Deleted "${item.title}". Save to make it permanent.`);
}

/* ---------- Add / edit dialog ---------- */

function field(label, input, hint) {
  const id = `f-${input.name}`;
  input.id = id;
  return h("div", { class: "field" }, h("label", { for: id }, label), input, hint ? h("p", { class: "hint" }, hint) : null);
}

function buildItemDialog() {
  const kinds = h("datalist", { id: "kinds" }, KINDS.map((k) => h("option", { value: k })));
  const form = h("form", { class: "form", method: "dialog" },
    h("h2", { class: "form-title", id: "item-form-title" }, "Add item"),
    field("Title", h("input", { name: "title", required: true, autocomplete: "off" })),
    h("div", { class: "form-row" },
      field("Status", h("select", { name: "status" }, STATUSES.map(([v, l]) => h("option", { value: v }, l)))),
      field("Kind", h("input", { name: "kind", list: "kinds", autocomplete: "off" }), "For example Hardware or School.")),
    field("Start", h("input", { name: "start", autocomplete: "off", placeholder: "December 2026" }), "A month and year, or a term like Spring 2027."),
    field("Summary", h("textarea", { name: "summary", rows: 3 })),
    field("Next step", h("input", { name: "next", autocomplete: "off" }), "Optional. One short sentence."),
    field("Links", h("textarea", { name: "links", rows: 2, placeholder: "Source on GitHub | https://github.com/..." }), "Optional. One per line: label, a bar, then the address."),
    kinds,
    h("div", { class: "form-actions" },
      h("button", { type: "button", class: "btn", onClick: () => itemDialog.close() }, "Cancel"),
      h("button", { type: "submit", class: "btn btn-primary", value: "save" }, "Save item")));

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const title = data.title.trim();
    if (!title) return;
    const links = parseLinks(data.links);
    if (links.bad.length) {
      alert(`These links need a label, a bar, and an http(s) or mailto address:\n\n${links.bad.join("\n")}`);
      return;
    }
    const index = itemDialog.dataset.index === "" ? null : Number(itemDialog.dataset.index);
    const item = {
      id: index == null ? uniqueId(title) : state.now.items[index].id,
      title,
      status: data.status,
      kind: data.kind.trim(),
      start: data.start.trim(),
      summary: data.summary.trim(),
      next: data.next.trim(),
      links: links.good,
    };
    if (index == null) state.now.items.unshift(item);
    else state.now.items[index] = item;
    itemDialog.close();
    markDirty(index == null ? `Added "${title}". Save to keep it.` : `Updated "${title}". Save to keep it.`);
  });

  itemDialog = h("dialog", { "aria-labelledby": "item-form-title" }, form);
  document.body.append(itemDialog);
}

function openItem(index) {
  if (!itemDialog) buildItemDialog();
  const form = itemDialog.querySelector("form");
  const item = index == null ? {} : state.now.items[index];
  const f = form.elements;
  form.reset();
  f.namedItem("title").value = item.title || "";
  f.namedItem("status").value = item.status || "active";
  f.namedItem("kind").value = item.kind || "";
  f.namedItem("start").value = item.start || "";
  f.namedItem("summary").value = item.summary || "";
  f.namedItem("next").value = item.next || "";
  f.namedItem("links").value = (item.links || []).map((l) => `${l.label} | ${l.url}`).join("\n");
  itemDialog.querySelector(".form-title").textContent = index == null ? "Add item" : "Edit item";
  itemDialog.dataset.index = index == null ? "" : String(index);
  itemDialog.showModal();
  f.namedItem("title").focus();
}

function parseLinks(text) {
  const good = [];
  const bad = [];
  for (const line of (text || "").split("\n").map((l) => l.trim()).filter(Boolean)) {
    const at = line.lastIndexOf("|");
    const label = at > 0 ? line.slice(0, at).trim() : "";
    const url = at > 0 ? line.slice(at + 1).trim() : "";
    if (label && /^(https?:|mailto:)/.test(url) && safeUrl(url)) good.push({ label, url });
    else bad.push(line);
  }
  return { good, bad };
}

function uniqueId(title) {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
  const taken = new Set(state.now.items.map((i) => i.id));
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

/* ---------- Mark done: move an item to Projects ---------- */

function thisMonth() {
  return new Date().toLocaleString("en-US", { month: "long", year: "numeric" });
}

function buildDoneDialog() {
  const form = h("form", { class: "form", method: "dialog" },
    h("h2", { class: "form-title", id: "done-form-title" }, "Move to Projects"),
    h("p", { class: "hint", id: "done-form-intro" }),
    field("Project group", h("select", { name: "group" })),
    h("div", { class: "form-row" },
      field("Finished", h("input", { name: "date", autocomplete: "off" })),
      field("Context", h("input", { name: "context", autocomplete: "off", placeholder: "Personal project" }), "A course or Personal project.")),
    field("Summary", h("textarea", { name: "summary", rows: 3 }), "Write it as finished work."),
    field("Tools", h("input", { name: "tools", autocomplete: "off" }), "Optional. Separate with commas."),
    h("div", { class: "form-actions" },
      h("button", { type: "button", class: "btn", onClick: () => doneDialog.close() }, "Cancel"),
      h("button", { type: "submit", class: "btn btn-primary" }, "Move to Projects")));

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const index = Number(doneDialog.dataset.index);
    const item = state.now.items[index];
    const data = Object.fromEntries(new FormData(form));
    const projects = state.projects.projects || (state.projects.projects = []);
    const ids = new Set(projects.map((p) => p.id));
    let id = item.id;
    for (let n = 2; ids.has(id); n++) id = `${item.id}-${n}`;
    const project = {
      id,
      group: data.group,
      featured: false,
      title: item.title,
      context: data.context.trim() || "Personal project",
      date: data.date.trim(),
      summary: data.summary.trim(),
      details: [],
      tools: data.tools.split(",").map((t) => t.trim()).filter(Boolean),
      links: item.links || [],
    };
    const firstInGroup = projects.findIndex((p) => p.group === project.group);
    projects.splice(firstInGroup < 0 ? projects.length : firstInGroup, 0, project);
    state.now.items.splice(index, 1);
    dirtyProjects = true;
    doneDialog.close();
    renderProjectsPanel();
    markDirty(`Moved "${item.title}" to Projects. Save to write both files.`);
  });

  doneDialog = h("dialog", { "aria-labelledby": "done-form-title" }, form);
  document.body.append(doneDialog);
}

function openDone(index) {
  if (!state.projects) {
    alert("data/projects.json didn't load, so items can't be moved there right now.");
    return;
  }
  if (!doneDialog) buildDoneDialog();
  const form = doneDialog.querySelector("form");
  const item = state.now.items[index];
  const f = form.elements;
  form.reset();
  f.namedItem("group").replaceChildren(...(state.projects.groups || []).map((g) => h("option", { value: g.id }, g.title)));
  doneDialog.querySelector("#done-form-intro").textContent = `"${item.title}" leaves In progress and is added to the top of its group on the Projects page.`;
  f.namedItem("date").value = thisMonth();
  f.namedItem("context").value = item.kind === "School" ? "" : "Personal project";
  f.namedItem("summary").value = item.summary || "";
  doneDialog.dataset.index = String(index);
  doneDialog.showModal();
}

/* ---------- Save, export, import, markdown ---------- */

function today() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

async function put(name, data) {
  const res = await fetch(`/api/data/${name}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: `${JSON.stringify(data, null, 2)}\n`,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `the server returned ${res.status}`);
}

async function save() {
  saveBtn.disabled = true;
  say("Saving.");
  const previous = state.now.updated;
  state.now.updated = today();
  try {
    await put("in-progress", state.now);
    if (dirtyProjects) {
      state.projects.updated = today();
      await put("projects", state.projects);
    }
    const wrote = dirtyProjects ? "data/in-progress.json and data/projects.json" : "data/in-progress.json";
    dirtyNow = dirtyProjects = false;
    rerender();
    say(`Saved ${wrote} at ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}. Commit and push to update the live site.`);
  } catch (err) {
    state.now.updated = previous;
    saveBtn.disabled = false;
    say(`Couldn't save: ${err.message}. Your edits are still in this tab. Try again, or use Export JSON to keep a copy.`);
  }
}

function exportJson() {
  const blob = new Blob([`${JSON.stringify(state.now, null, 2)}\n`], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: "in-progress.json" });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  say("Exported in-progress.json to your downloads.");
}

async function importFile(e) {
  const file = e.target.files?.[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.items) || data.items.some((i) => typeof i?.title !== "string" || !i.title.trim())) {
      throw new Error("it needs an items list where every item has a title");
    }
    for (const item of data.items) {
      if (!STATUSES.some(([s]) => s === item.status)) item.status = "active";
      if (!item.id) item.id = uniqueId(item.title);
    }
    state.now = { updated: data.updated || state.now.updated, items: data.items };
    markDirty(`Imported ${data.items.length} items from ${file.name}. Save to keep them.`);
  } catch (err) {
    say(`Couldn't import ${file.name}: ${err.message}.`);
  }
}

function toMarkdown() {
  const lines = [`## In progress`, "", `Last updated ${formatDate(state.now.updated)}`, ""];
  for (const [status, label] of STATUSES) {
    const items = state.now.items.filter((i) => (i.status || "active") === status);
    if (!items.length) continue;
    lines.push(`### ${status === "idea" ? "Ideas" : label}`, "");
    for (const i of items) {
      const meta = [i.kind, i.start].filter(Boolean).join(", ");
      let line = `- **${i.title}**${meta ? ` (${meta})` : ""}`;
      if (i.summary) line += `: ${i.summary}`;
      if (i.next) line += ` Next step: ${i.next}`;
      lines.push(line);
      for (const l of i.links || []) lines.push(`  - [${l.label}](${l.url})`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

async function copyMarkdown() {
  const text = toMarkdown();
  try {
    await navigator.clipboard.writeText(text);
    say("Copied the list as Markdown.");
  } catch {
    const area = h("textarea", { class: "visually-hidden" });
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    say(ok ? "Copied the list as Markdown." : "Your browser blocked copying. Use Export JSON instead.");
  }
}
