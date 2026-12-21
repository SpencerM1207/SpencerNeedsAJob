// Renders the three workspaces from the JSON files in /data.
// Edit the JSON, not this file, to change what the site says.

import { figureMotion, decorate, decorateChrome } from "./details.js";

const FILES = {
  profile: "data/profile.json",
  projects: "data/projects.json",
  now: "data/in-progress.json",
};

const TABS = {
  about: { title: "Spencer Marchant", bar: "spencer@hpu: ~/about" },
  projects: { title: "Projects | Spencer Marchant", bar: "spencer@hpu: ~/projects" },
  "in-progress": { title: "In progress | Spencer Marchant", bar: "spencer@hpu: htop" },
};

export const state = { profile: null, projects: null, now: null };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July",
  "August", "September", "October", "November", "December"];

/* ---------- Small DOM helpers (text only, never innerHTML) ---------- */

export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key === "class") el.className = value;
    else if (key === "style" && typeof value === "object") {
      for (const [prop, v] of Object.entries(value)) el.style.setProperty(prop, v);
    } else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value === true) el.setAttribute(key, "");
    else el.setAttribute(key, String(value));
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false || kid === "") continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function safeUrl(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url, location.href);
    return ["http:", "https:", "mailto:"].includes(parsed.protocol) ? url : null;
  } catch {
    return null;
  }
}

function link(url, text, attrs = {}) {
  const href = safeUrl(url);
  if (!href) return text ? h("span", {}, text) : null;
  return h("a", { href, ...attrs }, text || url);
}

export function formatDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  if (!m) return iso || "";
  return `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}`;
}

function shortDate(text) {
  return String(text || "").replace(/\b(January|February|March|April|June|July|August|September|October|November|December)\b/g, (m) => m.slice(0, 3));
}

// Keep codes like "SY0-701" or "ESP32-S3" from breaking across lines.
function keepCodes(text) {
  return String(text || "").split(/(\S*\d\S*-\S+|\S+-\S*\d\S*)/).map((part, i) =>
    i % 2 ? h("span", { class: "nowrap" }, part) : part);
}

function hash7(text) {
  let x = 2166136261;
  for (const ch of text) x = Math.imul(x ^ ch.charCodeAt(0), 16777619) >>> 0;
  return x.toString(16).padStart(8, "0").slice(0, 7);
}

// A tiled window: a decorative app name and path in the bar, and a real heading for screen readers.
let winIndex = 0;
function win({ app, path, title, span, cls = "", order }, ...body) {
  const id = `w-${++winIndex}`;
  return h("article", {
    class: ["win", span ? `span-${span}` : "", cls].filter(Boolean).join(" "),
    "aria-labelledby": id,
    style: order ? { "--m": order } : null,
  },
    h("header", { class: "win-bar" },
      h("span", { class: "win-app", "aria-hidden": "true" }, app),
      path ? h("span", { class: "win-path", "aria-hidden": "true" }, path) : null),
    h("h2", { class: "visually-hidden", id }, title),
    h("div", { class: "win-body" }, body));
}

function cmd(text) {
  return h("p", { class: "cmd", "aria-hidden": "true" }, h("b", {}, "❯"), text);
}

/* ---------- About ---------- */

// The "fly me!" callout: text plus a hand-drawn arrow pointing at the drone.
function flyMe() {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 64 36");
  svg.setAttribute("width", "54");
  svg.setAttribute("height", "30");
  for (const d of ["M3 28 C 16 6, 38 2, 58 14", "M48 6 L59 14.5 L47 20"]) {
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return h("p", { class: "fly-me", "aria-hidden": "true" }, h("span", {}, "fly me!"), svg);
}

function renderAbout(p) {
  const ed = p.education || {};
  const words = (p.name || "").split(/\s+/);

  const links = [
    ...(p.links || []),
    p.resume ? { label: "Resume", url: p.resume, text: "PDF" } : null,
  ].filter((l) => l && safeUrl(l.url));

  const top = h("header", { class: "hero" },
    h("h1", { class: "hero-name" }, words.map((w, i) =>
      h("span", {}, w, i === words.length - 1 ? h("span", { class: "stop", "aria-hidden": "true" }, ".") : null))),
    p.tagline ? h("p", { class: "hero-sub" }, p.tagline) : null,
    p.status?.text ? h("p", { class: "hero-status" }, p.status.open ? h("span", { class: "dot", "aria-hidden": "true" }) : null, p.status.text) : null,
    links.length ? h("p", { class: "hero-links" }, links.map((l) => h("a", { href: l.url }, h("span", {}, l.label), l.text || l.url))) : null,
    h("div", { class: "whoop-dock" },
      flyMe(),
      h("button", { class: "hero-whoop", type: "button", id: "hero-whoop", title: "Flip SA to arm",
        "aria-label": "Arm the whoop and fly it around the page" },
        h("img", { src: "assets/whoop.svg", alt: "", width: 280, height: 280 })),
      h("p", { class: "whoop-hint", "aria-hidden": "true" }, h("b", {}, "click to arm"), ", then WASD")));

  // fastfetch: quick facts, with the whoop in the distro-logo slot
  const [user, host] = (p.handle || "spencer@hpu").split("@");
  const facts = [...(p.facts || [])];
  if (ed.gpa) facts.push({ label: "GPA", value: ed.gpa });
  if (ed.honors?.length) facts.push({ label: "Honors", value: ed.honors.join(", ") });
  const fastfetch = win({ app: "fastfetch", title: "Quick facts", order: 1 },
    h("div", { class: "ff" },
      h("img", { class: "ff-logo", src: "assets/whoop-still.svg", alt: "", width: 128, height: 128 }),
      h("div", {},
        h("p", { class: "ff-head" }, h("span", { class: "u" }, user), "@", host),
        h("p", { class: "ff-rule", "aria-hidden": "true" }, "─".repeat(28)),
        h("dl", {}, facts.map((f) => h("div", { class: "ff-row" }, h("dt", {}, f.label), h("dd", {}, f.value)))))));

  // nvim: about.md
  const lines = [{ text: "# About", cls: "nv-h" }, { text: "" }];
  (p.intro || []).forEach((t, i) => { lines.push({ text: t, prose: true }); if (i < p.intro.length - 1) lines.push({ text: "" }); });
  const nvim = win({ app: "nvim", path: "about.md", title: "About me", cls: "win-nvim", order: 2 },
    h("div", {},
      lines.map((l, i) => h("div", { class: `nv-line${i === 0 ? " cur" : ""}` },
        h("span", { class: "nv-num", "aria-hidden": "true" }, i + 1),
        h("p", { class: l.cls || (l.prose ? "nv-text" : "") }, l.text || "\u00a0"))),
      h("div", { class: "nv-line", "aria-hidden": "true" }, h("span", { class: "nv-num" }), h("span", { class: "nv-tilde" }, "~"))),
    h("p", { class: "nv-status", "aria-hidden": "true" },
      h("span", { class: "nv-mode" }, "NORMAL"), h("span", {}, "about.md"), h("span", { class: "grow" }), h("span", {}, "utf-8"), h("span", {}, `${lines.length}L`), h("span", { class: "nv-ruler" }, "1:1")));

  // fleet and interests
  const fleet = p.fleet || [];
  const hobbies = win({ app: "ls", path: "~/hobbies", title: "Outside class", order: 3 },
    fleet.length ? [
      cmd("ls ~/fleet"),
      h("ul", { class: "fleet" }, fleet.map((d, k) => {
        const fainted = /fainted/i.test(d.status || "");
        return h("li", { class: `fleet-row${fainted ? " fainted" : ""}` },
          h("span", { class: "fleet-pic", style: { "--k": k }, "aria-hidden": "true" },
            h("img", { src: fainted ? "assets/whoop-still.svg" : "assets/whoop.svg", alt: "", width: 40, height: 40 })),
          h("span", { class: "fleet-name" }, d.name),
          h("span", { class: "fleet-model" }, `${d.model}, ${d.role}`),
          h("span", { class: "fleet-video" }, d.video),
          fainted ? h("span", { class: "fleet-status" }, d.status) : null);
      })),
    ] : null,
    p.interests?.length ? h("ul", { class: "likes" }, p.interests.map((x) => h("li", {}, h("b", {}, x.title.toLowerCase()), h("span", {}, x.text)))) : null);

  // git log: experience
  const jobs = p.experience || [];
  const gitlog = win({ app: "git log", path: "~/career", title: "Experience", order: 4 },
    cmd("git log --graph career"),
    h("ol", {}, jobs.map((job, i) => h("li", { class: "gl-entry" },
      h("span", { class: "gl-dot", "aria-hidden": "true" }, "●"),
      h("div", {},
        h("p", { class: "gl-top" },
          h("span", { class: "gl-hash", "aria-hidden": "true" }, hash7(job.role + job.org)),
          i === 0 ? h("span", { class: "gl-ref", "aria-hidden": "true" }, "(HEAD -> main)") : null,
          job.dates ? h("span", { class: "gl-date" }, shortDate(job.dates)) : null),
        h("h3", { class: "gl-role" }, job.role),
        h("p", { class: "gl-org" }, job.org),
        job.points?.length ? h("ul", { class: "gl-points" }, job.points.map((t) => h("li", {}, t))) : null)))));

  // tree: coursework
  const courses = ed.coursework || [];
  const upcoming = ed.upcoming || [];
  const tree = win({ app: "tree", path: "~/hpu", title: "Coursework", span: 5 },
    cmd("tree ~/hpu/courses"),
    h("p", { class: "tr-root", "aria-hidden": "true" }, "courses/"),
    h("ul", { class: "tr" },
      courses.map((c) => h("li", {},
        h("span", { class: "tr-code" }, c.code), h("span", {}, c.title),
        c.note ? h("p", { class: "tr-note" }, c.note) : null)),
      upcoming.map((c) => h("li", {},
        h("span", { class: "tr-code" }, c.code), h("span", {}, c.title),
        h("span", { class: "tr-up" }, ` (${c.term}, upcoming)`)))),
    h("p", { class: "tr-sum" }, `${courses.length} courses done, ${upcoming.length} to go`));

  // pacman: skills, each linked to the projects that prove it
  const skills = win({ app: "pacman", path: "~/skills", title: "Skills", span: 7 }, renderSkills(p.skills || []));

  // VYNL and clubs
  const vynlRepo = "https://github.com/SpencerM1207/VYNL";
  const vynl = win({ app: "vynl", title: "VYNL, my music widget", order: 5 },
    h("div", { class: "vy" },
      h("div", { class: "record", "aria-hidden": "true" }),
      h("div", {},
        h("p", { class: "vy-title" }, "VYNL"),
        h("p", { class: "vy-sub" }, "The macOS music widget I built for my rice. Hover to spin it."),
        link(vynlRepo, "Source on GitHub"))));
  const clubs = p.activities?.items?.length ? win({ app: "cat", path: "clubs.txt", title: "Activities", order: 6 },
    h("ul", { class: "act" }, p.activities.items.map((a) => h("li", {}, a))),
    p.activities.dates ? h("p", { class: "act-dates" }, shortDate(p.activities.dates)) : null) : null;

  return [
    top,
    h("div", { class: "tiles" },
      h("div", { class: "stack span-7" }, fastfetch, gitlog),
      h("div", { class: "stack span-5" }, nvim, hobbies, vynl, clubs)),
    h("div", { class: "tiles" }, skills, tree),
  ];
}

const norm = (s) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
function pkgName(skill) {
  return norm(skill).replace(/ and /g, "/").replace(/\s+/g, "-");
}

function renderSkills(groups) {
  const projects = state.projects?.projects || [];
  // A tool counts as proof when it appears as a whole word in the skill (so "DNS" doesn't match "dnSpy").
  const word = (needle, hay) => {
    const esc = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9+]|$)`).test(hay);
  };
  const proofFor = (skill) => {
    const s = skill.toLowerCase();
    const n = norm(skill);
    return projects.filter((p) => (p.tools || []).some((t) => {
      const tool = t.toLowerCase();
      return tool.length >= 3 && (word(tool, s) || (n.length >= 3 && word(n, tool)));
    }));
  };
  const withProof = [];
  const rest = [];
  for (const g of groups) {
    const items = g.items.split(/,\s*(?![^()]*\))/).map((x) => x.trim()).filter(Boolean);
    const proven = [];
    for (const item of items) {
      const proof = proofFor(item);
      (proof.length ? proven : rest).push({ item, proof });
    }
    if (proven.length) withProof.push({ group: g.group, proven });
  }
  return [
    cmd("pacman -Qe --with-proof"),
    withProof.map(({ group, proven }) => [
      h("p", { class: "pk-group" }, `# ${group.toLowerCase()}`),
      proven.map(({ item, proof }) => h("p", { class: "pk" },
        h("span", { class: "pk-name" }, pkgName(item)),
        h("span", { class: "pk-arrow", "aria-hidden": "true" }, "->"),
        h("span", { class: "pk-proof" }, proof.map((pr, i) => [i ? ", " : "", h("a", { href: `#project-${pr.id}` }, pr.id)])))),
    ]),
    rest.length ? h("details", { class: "pk-all" },
      h("summary", { class: "cmd" }, h("b", { "aria-hidden": "true" }, "❯"), `pacman -Qe --all (${rest.length} more)`),
      h("p", {}, rest.map((r) => pkgName(r.item)).join("  "))) : null,
  ];
}

/* ---------- Projects ---------- */

function renderProjects(d) {
  const all = d.projects || [];
  const groups = d.groups || [];
  const tagOf = (p) => (groups.find((g) => g.id === p.group)?.tag) || "misc";
  const featured = all.filter((p) => p.featured);
  const rest = all.filter((p) => !p.featured);

  const top = h("header", { class: "hero-small" },
    h("h1", { class: "page-title" }, "Projects"),
    h("p", { class: "page-meta" }, h("b", {}, `${all.length} builds`), `, ${featured.length} featured. Tags: `,
      groups.map((g, i) => [i ? ", " : "", h("span", { class: "tag" }, g.tag), ` ${g.title.toLowerCase()}`]), "."));

  const tiles = featured.map((p) => win({ app: p.id, title: p.title, span: 12, cls: "feat" },
    h("div", { class: "feat-split", id: `project-${p.id}` },
      h("div", {},
        h("p", { class: "pj-top" }, h("span", { class: "tag" }, tagOf(p)), p.date ? h("span", {}, shortDate(p.date)) : null),
        h("h3", { class: "pj-title" }, p.title),
        p.context ? h("p", { class: "pj-context" }, p.context) : null,
        p.summary ? h("p", { class: "pj-summary" }, p.summary) : null,
        p.details?.length ? h("ul", { class: "pj-points" }, p.details.map((t) => h("li", {}, t))) : null,
        p.tools?.length ? h("p", { class: "pj-uses" }, h("b", {}, "uses: "), p.tools.join(", ").toLowerCase()) : null,
        linksRow(p.links)),
      p.figure?.src ? figure(p.figure) : p.checklist?.length ? scoreCard(p.checklist) : null)));

  const certs = d.certifications || [];
  const listing = win({ app: "ls -l", path: "~/projects", title: "More projects and certifications", span: 12, cls: "win-ls" },
    h("div", { class: "ls-head", "aria-hidden": "true" }, h("span", {}), h("span", {}, "date"), h("span", {}, "tag"), h("span", {}, "name"), h("span", {}, "what it is")),
    rest.map((p) => h("details", { class: "ls-row", id: `project-${p.id}` },
      h("summary", { class: "ls-sum" },
        h("span", { class: "ls-caret", "aria-hidden": "true" }, "▸"),
        h("span", { class: "ls-date" }, shortDate(String(p.date || "").split(" to ").pop())),
        h("span", { class: "ls-tag" }, tagOf(p)),
        h("span", { class: "ls-name" }, p.title),
        h("span", { class: "ls-desc" }, p.summary)),
      h("div", { class: "ls-body" },
        p.context ? h("p", { class: "pj-context" }, p.context) : null,
        p.details?.length ? h("ul", { class: "pj-points" }, p.details.map((t) => h("li", {}, t))) : null,
        p.tools?.length ? h("p", { class: "pj-uses" }, h("b", {}, "uses: "), p.tools.join(", ").toLowerCase()) : null,
        linksRow(p.links)))),
    certs.map((c) => h("details", { class: "ls-row", id: `cert-${(c.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-")}` },
      h("summary", { class: "ls-sum" },
        h("span", { class: "ls-caret", "aria-hidden": "true" }, "▸"),
        h("span", { class: "ls-date" }, c.status === "in progress" ? "studying" : shortDate(c.date)),
        h("span", { class: "ls-tag" }, "cert"),
        h("span", { class: "ls-name" }, keepCodes(c.name)),
        h("span", { class: "ls-desc" }, c.status === "in progress" ? "In progress, not earned yet." : `Earned${c.issuer ? ` from ${c.issuer}` : ""}.`)),
      h("div", { class: "ls-body" },
        c.status === "in progress"
          ? h("p", {}, "Tracked on the ", h("a", { href: "#in-progress" }, "In progress"), " page until I pass.")
          : (c.url ? link(c.url, "Verify") : null)))));

  return [top, h("div", { class: "tiles" }, tiles, listing)];
}

let slammed = false; // the "pwned" stamps slam in once per visit, the first time the card is on screen

function scoreCard(targets) {
  const card = h("div", { class: "score", style: { "--n": targets.length } },
    h("p", { class: "score-num" }, targets.length, h("span", {}, `/${targets.length}`)),
    h("p", { class: "score-label" }, "lab targets compromised"),
    h("ul", {}, targets.map((t, i) => h("li", { style: { "--i": i } }, h("b", {}, "pwned"), h("span", {}, t)))));
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!slammed && !still && "IntersectionObserver" in window) {
    card.classList.add("slam-ready");
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      slammed = true;
      card.classList.add("slam-go");
      // Once the last stamp lands, drop the animation classes so a later re-render or print is plain.
      card.addEventListener("animationend", (e) => {
        if (e.target === card) card.classList.remove("slam-ready", "slam-go");
      });
    }, { threshold: 0.6 });
    io.observe(card);
  }
  return card;
}

function linksRow(links) {
  const items = (links || []).map((l) => link(l.url, l.label)).filter(Boolean);
  return items.length ? h("p", { class: "pj-links" }, items) : null;
}

/* Inline SVG figures so they use the page's fonts and colors. Only drawing elements survive. */
const SVG_TAGS = new Set(["svg", "g", "defs", "marker", "rect", "line", "path", "polyline", "polygon",
  "circle", "ellipse", "text", "tspan", "title", "desc"]);
const SVG_ATTRS = new Set(["xmlns", "viewBox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy",
  "r", "rx", "ry", "d", "points", "class", "id", "transform", "text-anchor", "dominant-baseline", "role",
  "aria-label", "marker-start", "marker-end", "markerWidth", "markerHeight", "refX", "refY", "orient"]);

function cleanSvg(el) {
  for (const child of [...el.children]) {
    if (SVG_TAGS.has(child.localName)) cleanSvg(child);
    else child.remove();
  }
  for (const attr of [...el.attributes]) {
    const urlRef = /^url\(\s*#[\w-]+\s*\)$/;
    if (!SVG_ATTRS.has(attr.name) || (/^marker-/.test(attr.name) && !urlRef.test(attr.value))) el.removeAttribute(attr.name);
  }
}

function figure(f) {
  const art = h("div", { class: "figure-art" });
  if (safeUrl(f.src)) {
    fetch(f.src, { cache: "no-store" })
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error(res.status))))
      .then((text) => {
        const root = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
        if (root.localName !== "svg") return;
        cleanSvg(root);
        const node = document.importNode(root, true);
        art.append(node);
        try { figureMotion[f.motion]?.(node); } catch { /* decoration only */ }
      })
      .catch(() => art.append(h("p", { class: "empty" }, `Figure ${f.src} didn't load.`)));
  }
  return h("figure", { class: "figure" }, art, f.caption ? h("figcaption", {}, f.caption) : null);
}

/* ---------- In progress (htop) ---------- */

const STATUS = {
  active: { letter: "R", label: "running", start: "Started", c: "var(--cyan)" },
  next: { letter: "S", label: "up next", start: "Starts", c: "var(--text)" },
  paused: { letter: "T", label: "paused", start: "Started", c: "var(--dim)" },
  idea: { letter: "I", label: "idea", start: "Added", c: "var(--pink)" },
};
const STATUS_ORDER = ["active", "next", "paused", "idea"];

function renderNow(d, hooks = {}) {
  const items = (d.items || []).map((item, index) => ({ item, index }))
    .sort((a, b) => STATUS_ORDER.indexOf(a.item.status || "active") - STATUS_ORDER.indexOf(b.item.status || "active"));
  const counts = Object.fromEntries(STATUS_ORDER.map((s) => [s, items.filter(({ item }) => (item.status || "active") === s).length]));
  const total = items.length || 1;

  const top = h("header", { class: "hero-small" },
    h("h1", { class: "page-title" }, "In progress"),
    h("p", { class: "page-meta" }, "What I'm working on right now.",
      d.updated ? [" Last updated ", h("b", {}, formatDate(d.updated)), "."] : ""));

  const meters = h("div", { class: "ht-meters" },
    h("div", {}, STATUS_ORDER.filter((s) => counts[s] || s === "active").map((s) => h("p", { class: "ht-bar", style: { "--c": STATUS[s].c } },
      h("b", {}, STATUS[s].letter),
      h("span", { class: "ht-track", "aria-hidden": "true" }, "[",
        h("span", { class: "ht-fill", style: { width: `${(counts[s] / total) * 100}%` } }),
        h("span", { style: { flex: "1" } }), "]"),
      h("span", { class: "ht-count" }, `${counts[s]}`)))),
    h("div", { class: "ht-info" },
      h("p", {}, "Tasks: ", h("b", {}, items.length), ", ", h("span", { class: "hl" }, `${counts.active} running`)),
      h("p", {}, "Graduating: ", h("b", {}, "May 2027"))));

  const rows = items.length
    ? items.map(({ item, index }, i) => {
        const st = STATUS[item.status] || STATUS.active;
        const row = h("article", { class: "ht-row", id: `now-${item.id}`, style: { "--c": st.c } },
          h("div", { class: "ht-cols" },
            h("span", { class: "ht-pid", "aria-hidden": "true" }, 1207 + i),
            h("span", { class: "ht-s", title: st.label }, h("span", { "aria-hidden": "true" }, st.letter), h("span", { class: "visually-hidden" }, st.label)),
            h("span", { class: "ht-start" }, item.start ? `${st.start} ${shortDate(item.start)}` : ""),
            h("h3", { class: "ht-cmd" }, keepCodes(item.title), item.kind ? h("span", { class: "ht-kind" }, item.kind.toLowerCase()) : null)),
          h("div", { class: "ht-desc row-main" },
            item.summary ? h("p", {}, item.summary) : null,
            item.next ? h("p", { class: "next" }, "next: ", item.next) : null,
            (item.links || []).length ? h("p", { class: "ht-links" }, item.links.map((l) => link(l.url, l.label))) : null));
        hooks.decorate?.(row, item, index);
        return row;
      })
    : [h("p", { class: "empty" }, "Nothing running right now.")];

  const htop = win({ app: "htop", title: "Current work", span: 12 },
    meters,
    h("div", { class: "ht-head", "aria-hidden": "true" }, h("span", {}, "PID"), h("span", {}, "S"), h("span", {}, "STARTED"), h("span", {}, "COMMAND")),
    rows,
    h("p", { class: "ht-keys" }, STATUS_ORDER.map((s) => h("span", {}, h("b", {}, STATUS[s].letter), STATUS[s].label))));

  return [top, h("div", { class: "tiles" }, hooks.toolbar || null, htop)];
}

/* ---------- Panels, tabs, focus ---------- */

const panel = (name) => document.getElementById(`panel-${name}`);
let nowHooks = {};
let current = "about";

function fill(el, nodes) {
  el.replaceChildren(...[nodes].flat(Infinity).filter(Boolean));
  try { decorate(el); } catch { /* decoration only */ }
  el.querySelectorAll(".win, .hero > *, .hero-small > *").forEach((w, i) => w.style.setProperty("--i", Math.min(i, 14)));
}

export function renderNowPanel(hooks) {
  if (hooks) nowHooks = hooks;
  if (state.now) fill(panel("in-progress"), renderNow(state.now, nowHooks));
}

export function renderProjectsPanel() {
  if (state.projects) fill(panel("projects"), renderProjects(state.projects));
  if (state.profile) fill(panel("about"), renderAbout(state.profile));
}

// Hyprland-style focus: the window under the pointer, or holding keyboard focus, gets the border.
export function focusWin(w) {
  if (!w || w.classList.contains("is-focused")) return;
  document.querySelectorAll(".win.is-focused").forEach((x) => x.classList.remove("is-focused"));
  w.classList.add("is-focused");
}
function setUpFocus() {
  const main = document.getElementById("main");
  main.addEventListener("pointerover", (e) => focusWin(e.target.closest(".win")));
  main.addEventListener("focusin", (e) => focusWin(e.target.closest(".win")));
}

function loadError(file, err) {
  const fromDisk = location.protocol === "file:";
  return h("div", { class: "load-error", role: "alert" },
    h("p", {}, h("b", {}, `Couldn't load ${file}. `), fromDisk
      ? "Browsers block data files when a page is opened straight from the folder. In the project folder, run npm start and open http://localhost:4000."
      : `The server said: ${err.message}. Check that the file exists and is valid JSON (npm run check finds the problem).`));
}

const tabButtons = () => [...document.querySelectorAll('[role="tab"]')];

function selectTab(name, { focus = false, push = false, animate = false } = {}) {
  if (!TABS[name]) name = "about";
  for (const tab of tabButtons()) {
    const on = tab.dataset.tab === name;
    tab.setAttribute("aria-selected", String(on));
    tab.tabIndex = on ? 0 : -1;
    if (on && focus) tab.focus();
  }
  for (const key of Object.keys(TABS)) panel(key).hidden = key !== name;
  document.title = TABS[name].title;
  document.getElementById("bar-title").textContent = TABS[name].bar;
  if (animate && name !== current) {
    const p = panel(name);
    p.classList.remove("is-entering");
    void p.offsetWidth;
    p.classList.add("is-entering");
    setTimeout(() => p.classList.remove("is-entering"), 900);
  }
  current = name;
  if (push && location.hash !== `#${name}`) history.pushState(null, "", `#${name}`);
  window.dispatchEvent(new CustomEvent("workspace-change", { detail: name }));
}

// "#projects" and "#in-progress" switch workspaces; "#project-x" opens Projects at that project.
function route(hash, { push = false, animate = true } = {}) {
  const name = decodeURIComponent(String(hash || "").replace(/^#/, ""));
  if (name === "now") return selectTab("in-progress", { push, animate });
  if (TABS[name] || !name) {
    selectTab(name || "about", { push, animate });
    window.scrollTo({ top: 0 });
    return;
  }
  const target = document.getElementById(name);
  const ws = target?.closest(".workspace");
  if (!target || !ws) return selectTab("about", { push, animate });
  selectTab(ws.id.replace("panel-", ""), { animate });
  if (push) history.pushState(null, "", `#${name}`);
  if (target.tagName === "DETAILS") target.open = true;
  requestAnimationFrame(() => {
    target.scrollIntoView({ block: "center" });
    focusWin(target.closest(".win"));
  });
}

function setUpTabs() {
  const list = document.querySelector('[role="tablist"]');
  list.addEventListener("click", (e) => {
    const tab = e.target.closest('[role="tab"]');
    if (!tab) return;
    selectTab(tab.dataset.tab, { push: true, animate: true });
    window.scrollTo({ top: 0 });
  });
  list.addEventListener("keydown", (e) => {
    const tabs = tabButtons();
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const moves = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    let next = null;
    if (e.key in moves) next = (i + moves[e.key] + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next == null) return;
    e.preventDefault();
    selectTab(tabs[next].dataset.tab, { focus: true, push: true, animate: true });
  });
  document.addEventListener("click", (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.closest('[role="tablist"]') || a.classList.contains("skip")) return;
    e.preventDefault();
    route(a.getAttribute("href"), { push: true });
  });
  window.addEventListener("popstate", () => route(location.hash));
}

/* ---------- Whoop mode: loaded only when someone arms it ---------- */

let flight = null;
async function toggleFlight() {
  try {
    flight ||= await import("./fly.js");
    flight.toggle();
  } catch (err) {
    console.error("Whoop mode failed to load", err);
  }
}
function setUpArm() {
  document.getElementById("arm").addEventListener("click", toggleFlight);
  document.addEventListener("click", (e) => {
    if (e.target.closest("#hero-whoop, .fly-me")) toggleFlight();
  });
}

function setUpPrint() {
  let opened = [];
  window.addEventListener("beforeprint", () => {
    opened = [...document.querySelectorAll("details:not([open])")];
    opened.forEach((d) => (d.open = true));
  });
  window.addEventListener("afterprint", () => opened.forEach((d) => (d.open = false)));
  document.getElementById("print-all").addEventListener("click", () => window.print());
}

async function getJson(path) {
  const res = await fetch(path, { cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`.trim());
  return res.json();
}

async function maybeStartEditor() {
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  if (!local) return;
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    const body = res.ok ? await res.json() : null;
    if (!body?.ok) return;
    const editor = await import("./editor.js");
    editor.init();
  } catch {
    /* Plain static server (for example python -m http.server): view only. */
  }
}

async function start() {
  setUpTabs();
  try { decorateChrome(); } catch { /* decoration only */ }
  setUpFocus();
  setUpPrint();
  setUpArm();

  const [profile, projects, now] = await Promise.allSettled([
    getJson(FILES.profile), getJson(FILES.projects), getJson(FILES.now),
  ]);

  // Projects load first in the state, because the skills list on About links to them.
  if (projects.status === "fulfilled") state.projects = projects.value;
  if (profile.status === "fulfilled") state.profile = profile.value;

  if (state.profile) fill(panel("about"), renderAbout(state.profile));
  else fill(panel("about"), loadError(FILES.profile, profile.reason));

  if (state.projects) fill(panel("projects"), renderProjects(state.projects));
  else fill(panel("projects"), loadError(FILES.projects, projects.reason));

  if (now.status === "fulfilled") {
    state.now = now.value;
    renderNowPanel();
  } else fill(panel("in-progress"), loadError(FILES.now, now.reason));

  route(location.hash, { animate: false });
  const first = panel(current);
  first.classList.add("is-entering");
  setTimeout(() => first.classList.remove("is-entering"), 900);
  if (state.now) maybeStartEditor();
}

start();
