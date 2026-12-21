// Whoop mode: arm the pixel whoop and fly it around the page on Spencer's real Betaflight rates.
// Loaded only when someone arms it (the SA switch in the bar, or clicking the hero whoop),
// so visitors who just read the page never download it.

import { focusWin } from "./app.js";

// Spencer's rates, Betaflight "Actual": center sensitivity, max rate (deg/s), expo.
const RATES = { roll: [70, 640, 0.35], pitch: [70, 640, 0.35], yaw: [120, 720, 0.15] };

// Same math as applyActualRates in Betaflight's src/main/fc/rc.c. Stick s is -1 to 1.
export function actual(s, center, max, expo) {
  return s * center + Math.max(0, max - center) * Math.abs(s) * (s ** 5 * expo + s * (1 - expo));
}

const KEYS = {
  w: "pitch+", arrowup: "pitch+", s: "pitch-", arrowdown: "pitch-",
  a: "roll-", arrowleft: "roll-", d: "roll+", arrowright: "roll+",
  q: "yaw-", e: "yaw+",
};
const ACCEL = 2.2;          // px/s² per deg/s of tilt rate
const MAX_SPEED = 900;      // px/s
const CRASH_SPEED = 650;    // px/s, hitting a page edge faster than this flips you over
const START_VOLTS = 4.35;   // HV 1S BT2.0 packs
const LOW_VOLTS = 3.5;
const DEAD_VOLTS = 3.3;

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const coarse = matchMedia("(pointer: coarse)").matches;

const s = {};
const held = new Set();
const touch = { roll: 0, pitch: 0, yaw: 0 };
let armed = false;
let craft, osd, ui = {}, stickEl, yawPad;
let raf = 0;
let last = 0;
let flashTimer = 0;
let focusTick = 0;
let best = 0;
try { best = Number(localStorage.getItem("whoop-best")) || 0; } catch { /* storage blocked */ }

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mmss = (t) => `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

function div(cls, text = "") {
  const el = document.createElement("div");
  el.className = cls;
  el.textContent = text;
  return el;
}

function announce(text) {
  const live = document.getElementById("fly-live");
  if (live) live.textContent = text;
}

function setSwitch(on) {
  const sw = document.getElementById("arm");
  if (!sw) return;
  sw.setAttribute("aria-pressed", String(on));
  sw.textContent = on ? "SA ARMED" : "SA disarmed";
}

function heroSlot() {
  const img = document.querySelector("#hero-whoop img");
  const r = img?.getBoundingClientRect();
  if (!r || !r.width) return { x: scrollX + innerWidth * 0.75, y: scrollY + innerHeight * 0.4 };
  return { x: r.left + r.width / 2 + scrollX, y: r.top + r.height / 2 + scrollY };
}

/* ---------- Building the craft, OSD and touch sticks ---------- */

function build() {
  craft = document.createElement("img");
  craft.className = "craft";
  craft.src = "assets/whoop.svg";
  craft.alt = "";
  craft.setAttribute("aria-hidden", "true");

  osd = div("osd");
  osd.setAttribute("aria-hidden", "true");
  ui.volts = div("osd-tl");
  ui.timer = div("osd-tr");
  ui.best = div("osd-tc");
  ui.vtx = div("osd-bl", "R6 25MW");
  ui.thr = div("osd-br");
  ui.name = div("osd-bc", "SPENCER");
  ui.center = div("osd-center");
  ui.help = div("osd-help", coarse
    ? "Left stick flies, drag on the right to yaw. Tap SA to land."
    : "WASD or arrows to fly, Q and E to yaw, T to flip back over, Esc to land");
  osd.append(ui.volts, ui.timer, ui.best, ui.vtx, ui.thr, ui.name, ui.center, ui.help);

  if (coarse) {
    stickEl = div("stick");
    const knob = document.createElement("i");
    stickEl.append(knob);
    const r = 55;
    const move = (e) => {
      const b = stickEl.getBoundingClientRect();
      const dx = clamp((e.clientX - (b.left + b.width / 2)) / r, -1, 1);
      const dy = clamp((e.clientY - (b.top + b.height / 2)) / r, -1, 1);
      touch.roll = dx;
      touch.pitch = -dy;
      knob.style.transform = `translate(${dx * r * 0.7}px, ${dy * r * 0.7}px)`;
    };
    const end = () => { touch.roll = 0; touch.pitch = 0; knob.style.transform = ""; };
    stickEl.addEventListener("pointerdown", (e) => { stickEl.setPointerCapture(e.pointerId); move(e); });
    stickEl.addEventListener("pointermove", (e) => { if (e.buttons || e.pointerType === "touch") move(e); });
    stickEl.addEventListener("pointerup", end);
    stickEl.addEventListener("pointercancel", end);

    yawPad = div("yaw-pad");
    let x0 = 0;
    yawPad.addEventListener("pointerdown", (e) => {
      if (s.crashed) { turtle(); return; }
      yawPad.setPointerCapture(e.pointerId);
      x0 = e.clientX;
    });
    yawPad.addEventListener("pointermove", (e) => { if (e.buttons || e.pointerType === "touch") touch.yaw = clamp((e.clientX - x0) / 80, -1, 1); });
    const yawEnd = () => { touch.yaw = 0; };
    yawPad.addEventListener("pointerup", yawEnd);
    yawPad.addEventListener("pointercancel", yawEnd);
  }
}

function flash(text, ms = 1000, blink = false) {
  clearTimeout(flashTimer);
  ui.center.textContent = text;
  ui.center.classList.toggle("blink", blink);
  if (ms) flashTimer = setTimeout(() => { ui.center.textContent = ""; ui.center.classList.remove("blink"); }, ms);
}

/* ---------- Arm and disarm ---------- */

export function toggle() {
  if (armed) disarm();
  else arm();
}

function arm() {
  if (!craft) build();
  const p = heroSlot();
  Object.assign(s, {
    x: p.x, y: p.y, vx: 0, vy: 0, heading: 0, roll: 0, pitch: 0, yaw: 0,
    volts: START_VOLTS, temp: 38, t: 0, crashed: false, splashed: false,
  });
  craft.src = "assets/whoop.svg";
  craft.style.transition = "";
  document.body.append(craft, osd);
  if (stickEl) document.body.append(stickEl, yawPad);
  document.body.classList.add("armed");
  armed = true;
  setSwitch(true);
  ui.help.hidden = false;
  setTimeout(() => { if (ui.help) ui.help.hidden = true; }, 7000);
  flash("ARMED", 1000);
  announce("Armed. Use W A S D or the arrow keys to fly, Q and E to turn, Escape to land.");
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  last = performance.now();
  render();
  raf = requestAnimationFrame(loop);
}

function disarm(message = "DISARMED") {
  if (!armed) return;
  armed = false;
  cancelAnimationFrame(raf);
  window.removeEventListener("keydown", onKey);
  window.removeEventListener("keyup", onKeyUp);
  window.removeEventListener("blur", onBlur);
  held.clear();
  Object.assign(touch, { roll: 0, pitch: 0, yaw: 0 });
  if (s.t > best) {
    best = s.t;
    try { localStorage.setItem("whoop-best", String(Math.round(best))); } catch { /* storage blocked */ }
  }
  setSwitch(false);
  flash(message, 900);
  announce("Disarmed.");

  const home = heroSlot();
  const finish = () => {
    craft.remove();
    osd.remove();
    stickEl?.remove();
    yawPad?.remove();
    document.body.classList.remove("armed");
  };
  if (reduced) return finish();
  craft.style.transition = "transform 0.4s cubic-bezier(0.2, 0.85, 0.25, 1)";
  craft.style.transform = `translate(${home.x - scrollX}px, ${home.y - scrollY}px) rotate(0deg)`;
  setTimeout(finish, 450);
}

/* ---------- Input ---------- */

function typing(e) {
  const t = e.target;
  return t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.closest("dialog[open]"));
}

function onKey(e) {
  if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === "escape") { e.preventDefault(); disarm(); return; }
  if (k === "t" && s.crashed) { e.preventDefault(); turtle(); return; }
  if (KEYS[k]) { e.preventDefault(); held.add(KEYS[k]); }
}
function onKeyUp(e) {
  const k = e.key.toLowerCase();
  if (KEYS[k]) held.delete(KEYS[k]);
}
function onBlur() { held.clear(); }

function stick(axis) {
  let v = touch[axis];
  if (held.has(`${axis}+`)) v += 1;
  if (held.has(`${axis}-`)) v -= 1;
  return clamp(v, -1, 1);
}

/* ---------- Flight ---------- */

function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!s.crashed && !s.splashed) step(dt);
  render();
  if (armed) raf = requestAnimationFrame(loop);
}

function step(dt) {
  s.t += dt;
  // Sticks ramp to their target over 120 ms, so the rate curve is something you feel.
  const ramp = dt / 0.12;
  for (const axis of ["roll", "pitch", "yaw"]) s[axis] += clamp(stick(axis) - s[axis], -ramp, ramp);

  s.heading += actual(s.yaw, ...RATES.yaw) * dt;
  const ax = actual(s.roll, ...RATES.roll) * ACCEL;
  const ay = -actual(s.pitch, ...RATES.pitch) * ACCEL;
  const rad = (s.heading * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  s.vx += (ax * cos - ay * sin) * dt;
  s.vy += (ax * sin + ay * cos) * dt;
  const drag = Math.pow(0.97, dt * 60);
  s.vx *= drag;
  s.vy *= drag;
  const speed = Math.hypot(s.vx, s.vy);
  if (speed > MAX_SPEED) { s.vx *= MAX_SPEED / speed; s.vy *= MAX_SPEED / speed; }
  s.x += s.vx * dt;
  s.y += s.vy * dt;

  // Page edges: bounce when slow, crash when fast.
  const W = document.documentElement.clientWidth;
  const footer = document.querySelector(".colophon");
  const H = footer ? footer.getBoundingClientRect().bottom + scrollY : document.documentElement.scrollHeight;
  const top = reduced ? scrollY + 70 : 70;
  const bottomLimit = reduced ? scrollY + innerHeight - 24 : Infinity;
  if (s.x < 24 || s.x > W - 24) edge("x", clamp(s.x, 24, W - 24), Math.abs(s.vx));
  if (s.y < top) edge("y", top, Math.abs(s.vy));
  if (s.y > bottomLimit) edge("y", bottomLimit, Math.abs(s.vy));
  if (!reduced && s.y > H + 24) return splash();

  // Battery sag and drain, and a slowly warming FC.
  const thr = Math.min(1, Math.hypot(s.roll, s.pitch));
  s.volts -= (0.004 + 0.01 * thr) * dt;
  s.temp += 0.05 * (1 + thr) * dt;
  if (s.volts <= DEAD_VOLTS) return disarm("LANDED");

  // Follow the drone down the page.
  if (!reduced) {
    const vy = s.y - scrollY;
    const margin = Math.min(200, innerHeight * 0.25);
    if (vy < margin) window.scrollBy(0, (vy - margin) * 0.3);
    else if (vy > innerHeight - margin) window.scrollBy(0, (vy - (innerHeight - margin)) * 0.3);
  }

  // Hyprland focus follows the drone.
  focusTick += dt;
  if (focusTick > 0.1) {
    focusTick = 0;
    const under = document.elementFromPoint(s.x - scrollX, s.y - scrollY);
    focusWin(under?.closest?.(".win"));
  }
}

function edge(axis, value, speed) {
  if (speed > CRASH_SPEED) return crash();
  if (axis === "x") { s.x = value; s.vx *= -0.35; } else { s.y = value; s.vy *= -0.35; }
}

function crash() {
  s.crashed = true;
  s.vx = 0;
  s.vy = 0;
  craft.src = "assets/whoop-still.svg";
  flash(">CRASH FLIP<", 0, true);
  ui.help.textContent = coarse ? "Tap the right side of the screen to flip back over" : "Press T to flip back over (turtle mode)";
  ui.help.hidden = false;
  announce("Crashed. Press T to flip back over.");
}

function turtle() {
  s.crashed = false;
  craft.src = "assets/whoop.svg";
  ui.help.hidden = true;
  flash("TURTLE", 700);
}

function splash() {
  s.splashed = true;
  s.vx = 0;
  s.vy = 0;
  flash("SPLASH", 1400);
  ui.best.textContent = "Ghastly says hi.";
  announce("Splash. Ghastly says hi.");
  setTimeout(() => {
    if (!armed) return;
    window.scrollTo({ top: 0 });
    requestAnimationFrame(() => {
      const p = heroSlot();
      Object.assign(s, { x: p.x, y: p.y, vx: 0, vy: 0, heading: 0, splashed: false });
    });
  }, 1600);
}

function render() {
  const flip = s.crashed ? " scale(1, -1)" : "";
  craft.style.transform = `translate(${s.x - scrollX}px, ${s.y - scrollY}px) rotate(${s.heading}deg)${flip}`;
  craft.style.filter = s.crashed ? "grayscale(0.6) brightness(0.7) drop-shadow(0 14px 16px rgba(0,0,0,.55))" : "";
  const thr = Math.min(1, Math.hypot(s.roll, s.pitch));
  ui.volts.textContent = `${(s.volts - 0.15 * thr).toFixed(2)}V`;
  ui.timer.textContent = mmss(s.t);
  if (!s.splashed) ui.best.textContent = best ? `BEST ${mmss(best)}` : "";
  ui.thr.textContent = `THR ${Math.round((0.3 + 0.7 * thr) * 100)}%  ${Math.round(s.temp)}C`;
  if (s.volts < LOW_VOLTS && !ui.center.textContent) flash("LOW BATTERY", 0, true);
}
