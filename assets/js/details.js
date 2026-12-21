// Small moving details. Each one is decoration: if it fails or motion is reduced, the page is unchanged.
// Anything that runs a loop only runs while it is on screen.

const NS = "http://www.w3.org/2000/svg";
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

// Runs frame(t) every animation frame while `el` is on screen and attached; stops for good once it's removed.
function loopWhileVisible(el, frame) {
  let raf = 0;
  let start = 0;
  let paused = 0;
  const tick = (now) => {
    if (!el.isConnected) return stop(true);
    if (!start) start = now - paused;
    frame(now - start);
    raf = requestAnimationFrame(tick);
  };
  const stop = (forever) => {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (start) { paused = performance.now() - start; start = 0; }
    if (forever) io.disconnect();
  };
  const io = new IntersectionObserver((entries) => {
    const on = entries.some((e) => e.isIntersecting);
    if (on && !raf) raf = requestAnimationFrame(tick);
    if (!on) stop(false);
  });
  io.observe(el);
}

/* ---------- Two-LAN figure: a request hops to the server and the reply hops back ---------- */

function packet(svg) {
  if (still()) return;
  const boxes = [...svg.querySelectorAll("rect.fig-box")].slice(0, 6);
  if (boxes.length < 6) return;
  const centers = boxes.map((b) => Number(b.getAttribute("x")) + Number(b.getAttribute("width")) / 2);
  const Y = 72;

  // The packet only shows on the cables between devices, so it looks like it passes through each box.
  const clip = svgEl("clipPath", { id: "tl-cables" });
  for (let i = 0; i < 5; i++) {
    const x1 = Number(boxes[i].getAttribute("x")) + Number(boxes[i].getAttribute("width"));
    const x2 = Number(boxes[i + 1].getAttribute("x"));
    clip.append(svgEl("rect", { x: x1, y: 40, width: x2 - x1, height: 64 }));
  }
  const ospf = svgEl("clipPath", { id: "tl-ospf" });
  ospf.append(svgEl("rect", { x: 352, y: 76, width: 156, height: 20 }));
  svg.querySelector("defs")?.append(clip, ospf);

  const dot = svgEl("rect", { class: "pkt", width: 10, height: 6, rx: 1, y: Y - 3, "clip-path": "url(#tl-cables)" });
  const label = svgEl("text", { class: "pkt-label", y: 90, "text-anchor": "middle", "clip-path": "url(#tl-ospf)" });
  const layer = svgEl("g", { "aria-hidden": "true" });
  layer.append(dot, label);
  svg.append(layer);

  // Timeline: travel between device centers, pausing in each device the way a switch or router would.
  const SPEED = 0.3; // px per ms
  const HOP_PAUSE = 240;
  const legs = [];
  let t = 0;
  const leg = (from, to, kind) => {
    for (let i = 0; i < from.length - 1; i++) {
      const dur = Math.abs(from[i + 1] - from[i]) / SPEED;
      legs.push({ t0: t, t1: t + dur, x0: from[i], x1: from[i + 1], kind });
      t += dur;
      if (i < from.length - 2) { legs.push({ t0: t, t1: t + HOP_PAUSE, x0: from[i + 1], x1: from[i + 1], kind }); t += HOP_PAUSE; }
    }
  };
  leg(centers, "req");
  legs.push({ t0: t, t1: t + 700, x0: centers[5], x1: centers[5], kind: "req" }); t += 700;
  leg([...centers].reverse(), "res");
  legs.push({ t0: t, t1: t + 1800, x0: centers[0], x1: centers[0], kind: "res" }); t += 1800;
  const TOTAL = t;

  let lastKind = "";
  loopWhileVisible(svg, (ms) => {
    const now = ms % TOTAL;
    const l = legs.find((g) => now >= g.t0 && now < g.t1) || legs[legs.length - 1];
    const p = l.t1 === l.t0 ? 1 : (now - l.t0) / (l.t1 - l.t0);
    const x = l.x0 + (l.x1 - l.x0) * p;
    dot.setAttribute("x", (x - 5).toFixed(1));
    label.setAttribute("x", x.toFixed(1));
    if (l.kind !== lastKind) {
      lastKind = l.kind;
      svg.dataset.pkt = l.kind;
      label.textContent = l.kind === "req" ? "GET /" : "200 OK";
    }
    boxes.forEach((b, i) => {
      const w = Number(b.getAttribute("width")) / 2;
      b.classList.toggle("is-hit", Math.abs(x - centers[i]) < w);
    });
  });
}

/* ---------- Friend finder figure: a 17-byte LoRa packet every 5 seconds, and the LED ring turning ---------- */

function lora(svg) {
  const paths = [...svg.querySelectorAll("path.fig-line")];
  const toRing = paths.find((p) => p.getAttribute("d")?.startsWith("M480,104"));
  const toRadio = paths.find((p) => p.getAttribute("d")?.startsWith("M482,142"));
  const boxes = [...svg.querySelectorAll("rect.fig-box")];
  const mcu = boxes.find((b) => b.getAttribute("x") === "300");
  const radio = boxes.find((b) => b.getAttribute("x") === "590" && b.getAttribute("y") === "150");
  if (!toRing || !toRadio || !mcu || !radio) return;

  // The 12-LED ring, drawn beside the NeoPixel box. One LED (and a little of its neighbors) points at a friend.
  const ring = svgEl("g", { "aria-hidden": "true" });
  const CX = 812, CY = 42, R = 19;
  ring.append(svgEl("line", { class: "fig-line", x1: 750, y1: 42, x2: CX - R - 8, y2: 42 }));
  const leds = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const c = svgEl("circle", { class: "led", cx: (CX + R * Math.cos(a)).toFixed(1), cy: (CY + R * Math.sin(a)).toFixed(1), r: 3.4 });
    ring.append(c);
    return c;
  });
  svg.append(ring);

  let heading = 70;  // degrees, 0 = up
  let target = 70;
  const paint = () => leds.forEach((c, i) => {
    let d = Math.abs(((i * 30 - heading) % 360 + 540) % 360 - 180);
    c.style.setProperty("--on", Math.max(0, 1 - Math.max(0, d - 10) / 30).toFixed(3));
  });
  paint();
  if (still()) return;

  // The GPS and compass report in first; the XIAO only sends once it has both.
  const gpsLine = paths.find((p) => p.getAttribute("d")?.startsWith("M172,42"));
  const compassLine = [...svg.querySelectorAll("line.fig-line")].find((l) => l.getAttribute("y1") === "122" && l.getAttribute("x1") === "172");
  const gps = boxes.find((b) => b.getAttribute("x") === "2" && b.getAttribute("y") === "18");
  const compass = boxes.find((b) => b.getAttribute("x") === "2" && b.getAttribute("y") === "98");

  const dot = svgEl("rect", { class: "pkt", width: 8, height: 6, rx: 1 });
  const dot2 = svgEl("rect", { class: "pkt", width: 8, height: 6, rx: 1 });
  const layer = svgEl("g", { "aria-hidden": "true" });
  layer.append(dot, dot2);
  svg.append(layer);

  const lengths = new Map();
  const at = (path, p) => {
    if (!lengths.has(path)) lengths.set(path, path.getTotalLength());
    return path.getPointAtLength(Math.max(0, Math.min(1, p)) * lengths.get(path));
  };
  const lerpLine = (line, p) => {
    const n = (a) => Number(line.getAttribute(a));
    const q = Math.max(0, Math.min(1, p));
    return { x: n("x1") + (n("x2") - n("x1")) * q, y: n("y1") + (n("y2") - n("y1")) * q };
  };
  const place = (d, pt, kind, alpha = 1) => {
    d.setAttribute("x", (pt.x - 4).toFixed(1));
    d.setAttribute("y", (pt.y - 3).toFixed(1));
    d.style.opacity = alpha.toFixed(2);
    svg.dataset.pkt = kind;
  };
  const hide = (d) => { d.style.opacity = "0"; };
  const span = (now, a, b) => (now - a) / (b - a);
  const within = (now, a, b) => now >= a && now < b;

  // One 5 second cycle, in ms. The sensor legs are timed so both readings reach the XIAO together.
  const T = {
    gps: [0, 630], compass: [210, 630], think: [610, 860],
    toRadio: [860, 1460], air: [1460, 2260],
    inAir: [2700, 3500], fromRadio: [3500, 4100], toRing: [4100, 4700],
  };

  let lastCycle = -1;
  let lastFrame = 0;
  loopWhileVisible(svg, (ms) => {
    const cycle = Math.floor(ms / 5000);
    const now = ms % 5000;
    const dt = Math.min(64, ms - lastFrame);
    lastFrame = ms;

    // Second dot: only the compass reading uses it.
    if (compassLine && within(now, ...T.compass)) place(dot2, lerpLine(compassLine, span(now, ...T.compass)), "req");
    else hide(dot2);

    if (gpsLine && within(now, ...T.gps)) place(dot, at(gpsLine, span(now, ...T.gps)), "req");          // my position, GPS to XIAO
    else if (within(now, ...T.toRadio)) place(dot, at(toRadio, span(now, ...T.toRadio)), "req");        // XIAO packs both into one packet
    else if (within(now, ...T.air)) { const p = span(now, ...T.air); place(dot, { x: 750 + 108 * p, y: 174 }, "req", 1 - p * p); } // out over the air
    else if (within(now, ...T.inAir)) { const p = span(now, ...T.inAir); place(dot, { x: 858 - 108 * p, y: 174 }, "res", Math.min(1, p * 3)); } // a friend's packet arrives
    else if (within(now, ...T.fromRadio)) place(dot, at(toRadio, 1 - span(now, ...T.fromRadio)), "res"); // radio to XIAO
    else if (within(now, ...T.toRing)) place(dot, at(toRing, span(now, ...T.toRing)), "res");          // new direction to the ring
    else hide(dot);

    gps?.classList.toggle("is-hit", within(now, 0, 220));
    compass?.classList.toggle("is-hit", within(now, 210, 430));
    mcu.classList.toggle("is-hit", within(now, ...T.think) || within(now, 4080, 4300));
    radio.classList.toggle("is-hit", within(now, 1420, 1620) || within(now, 3460, 3660));

    if (now >= T.toRing[1] && cycle !== lastCycle) {
      lastCycle = cycle;
      target = heading + (Math.random() < 0.5 ? -1 : 1) * (25 + Math.random() * 60);
    }
    heading += (target - heading) * (1 - Math.exp(-dt / 260));
    paint();
  });
}

/* ---------- nvim: a block cursor that follows the line you point at ---------- */

function nvimCursor(win) {
  const lines = [...win.querySelectorAll(".nv-line")].filter((l) => l.querySelector("p"));
  const ruler = win.querySelector(".nv-ruler");
  if (!lines.length) return;
  let curP = null;
  let original = "";
  const moveTo = (line) => {
    const p = line.querySelector("p");
    if (!p || p === curP) return;
    if (curP) curP.textContent = original;
    lines.forEach((l) => l.classList.toggle("cur", l === line));
    original = p.textContent;
    const cursor = document.createElement("span");
    cursor.className = "nv-cursor";
    cursor.textContent = original.charAt(0) || "\u00a0";
    p.replaceChildren(cursor, original.slice(1));
    curP = p;
    if (ruler) ruler.textContent = `${lines.indexOf(line) + 1}:1`;
  };
  moveTo(lines[0]);
  win.addEventListener("pointerover", (e) => {
    const line = e.target.closest?.(".nv-line");
    if (line && lines.includes(line)) moveTo(line);
  });
}

/* ---------- fastfetch: the logo's props spin up while you hover it ---------- */

function propSpin(img) {
  const idle = img.getAttribute("src");
  const spinning = idle.replace("whoop-still.svg", "whoop.svg");
  const host = img.closest(".win") || img;
  host.addEventListener("pointerenter", () => { img.src = spinning; });
  host.addEventListener("pointerleave", () => { img.src = idle; });
}

/* ---------- Bar: my local time ---------- */

function clock(el) {
  const fmt = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short" });
  const tick = () => {
    const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, p.value]));
    el.textContent = `${parts.hour}:${parts.minute} ${parts.timeZoneName}`;
    el.dateTime = new Date().toISOString();
  };
  tick();
  setTimeout(() => { tick(); setInterval(tick, 60000); }, 60000 - (Date.now() % 60000) + 50);
}

/* ---------- Workspaces: the highlight slides to the selected workspace ---------- */

function workspacePill(list) {
  const pill = document.createElement("span");
  pill.className = "ws-pill";
  pill.setAttribute("aria-hidden", "true");
  list.prepend(pill);
  list.classList.add("has-pill");
  const place = (animate) => {
    const tab = list.querySelector('[aria-selected="true"]');
    if (!tab) return;
    if (!animate) pill.style.transition = "none";
    pill.style.width = `${tab.offsetWidth}px`;
    pill.style.transform = `translateX(${tab.offsetLeft}px)`;
    if (!animate) { void pill.offsetWidth; pill.style.transition = ""; }
  };
  place(false);
  window.addEventListener("workspace-change", () => place(true));
  new ResizeObserver(() => place(false)).observe(list);
}

/* ---------- ls -l: the rows fade in one after another, the first time the list is on screen ---------- */

let rowsShown = false;

function revealRows(win) {
  if (rowsShown || still() || !("IntersectionObserver" in window)) return;
  const rows = [...win.querySelectorAll(".ls-row")];
  if (!rows.length) return;
  rows.forEach((r, i) => r.style.setProperty("--r", i));
  win.classList.add("reveal-ready");
  const io = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    io.disconnect();
    rowsShown = true;
    win.classList.add("reveal-go");
    rows[rows.length - 1].addEventListener("animationend", () => win.classList.remove("reveal-ready", "reveal-go"), { once: true });
  }, { rootMargin: "0px 0px -15% 0px" });
  io.observe(win);
}

/* ---------- Wiring ---------- */

export const figureMotion = { packet, lora };

export function decorate(root = document) {
  const nv = root.querySelector(".win-nvim");
  if (nv && !nv.dataset.cursor) { nv.dataset.cursor = "1"; nvimCursor(nv); }
  const ls = root.querySelector(".win-ls");
  if (ls) revealRows(ls);
  const logo = root.querySelector(".ff-logo");
  if (logo && !logo.dataset.spin) { logo.dataset.spin = "1"; propSpin(logo); }
}

export function decorateChrome() {
  const time = document.getElementById("bar-clock");
  if (time) clock(time);
  const list = document.querySelector(".workspaces");
  if (list) workspacePill(list);
}
