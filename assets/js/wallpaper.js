// The desktop wallpaper: contour lines, drawn once per resize on a fixed canvas.
// By default the terrain is seeded noise. To use a real place, put a Terrarium elevation
// PNG in assets/ and set data-terrain and data-label on the canvas in index.html
// (README, "Make the wallpaper a real map").

const canvas = document.getElementById("wallpaper");
const ctx = canvas?.getContext("2d");

const BASE = "#141114";
const LINE = [233, 196, 206]; // a pink-tinted neutral
const SEED = 1207;
const LEVELS = 20;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeNoise(seed) {
  const rand = mulberry32(seed);
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  const values = Float32Array.from({ length: 256 }, () => rand());
  const lattice = (x, y) => values[perm[(perm[x & 255] + y) & 255]];
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = smooth(x - x0), fy = smooth(y - y0);
    const a = lattice(x0, y0), b = lattice(x0 + 1, y0);
    const c = lattice(x0, y0 + 1), d = lattice(x0 + 1, y0 + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}

const noise = makeNoise(SEED);
function fbm(x, y) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let o = 0; o < 5; o++) {
    sum += amp * noise(x * freq, y * freq);
    norm += amp; amp *= 0.5; freq *= 2.03;
  }
  return sum / norm;
}

// Marching squares: which cell edges each corner pattern connects.
// Corners: top-left 8, top-right 4, bottom-right 2, bottom-left 1. Edges: 0 top, 1 right, 2 bottom, 3 left.
const SEGMENTS = [[], [[3, 2]], [[2, 1]], [[3, 1]], [[0, 1]], [[3, 0], [2, 1]], [[0, 2]], [[3, 0]],
  [[3, 0]], [[0, 2]], [[0, 1], [3, 2]], [[0, 1]], [[3, 1]], [[2, 1]], [[3, 2]], []];

// Real terrain, if index.html points at one. Terrarium encoding: elevation = R*256 + G + B/256 - 32768.
let terrain = null;
function loadTerrain() {
  const src = canvas?.dataset.terrain;
  if (!src) return Promise.resolve();
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height).data;
      const elev = new Float32Array(c.width * c.height);
      for (let i = 0; i < elev.length; i++) elev[i] = px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768;
      terrain = { w: c.width, h: c.height, elev };
      const label = document.getElementById("map-label");
      if (label && canvas.dataset.label) { label.textContent = canvas.dataset.label; label.hidden = false; }
      resolve();
    };
    img.onerror = () => resolve();
    img.src = src;
  });
}

// Bilinear sample of the heightmap, scaled to cover the viewport.
function sampleTerrain(x, y, w, h) {
  const scale = Math.max(w / terrain.w, h / terrain.h);
  const u = clampTo((x - (w - terrain.w * scale) / 2) / scale, 0, terrain.w - 1.001);
  const v = clampTo((y - (h - terrain.h * scale) / 2) / scale, 0, terrain.h - 1.001);
  const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
  const at = (i, j) => terrain.elev[j * terrain.w + i];
  const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
  const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}
const clampTo = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function draw() {
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = BASE;
  ctx.fillRect(0, 0, w, h);

  const step = 6;
  const cols = Math.ceil(w / step) + 2;
  const rows = Math.ceil(h / step) + 2;
  const scale = 1 / 300;
  const field = new Float32Array(cols * rows);
  let min = Infinity, max = -Infinity;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const v = terrain ? sampleTerrain(i * step, j * step, w, h) : fbm(i * step * scale + 3.1, j * step * scale + 7.7);
      field[j * cols + i] = v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }

  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (let l = 0; l < LEVELS; l++) {
    const level = min + (max - min) * ((l + 0.5) / LEVELS);
    const index = l % 5 === 4;
    const [r, g, b] = LINE;
    ctx.strokeStyle = `rgba(${r},${g},${b},${index ? 0.2 : 0.085})`;
    ctx.lineWidth = index ? 1.3 : 1;
    ctx.beginPath();
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const tl = field[j * cols + i], tr = field[j * cols + i + 1];
        const br = field[(j + 1) * cols + i + 1], bl = field[(j + 1) * cols + i];
        const c = (tl >= level ? 8 : 0) | (tr >= level ? 4 : 0) | (br >= level ? 2 : 0) | (bl >= level ? 1 : 0);
        if (c === 0 || c === 15) continue;
        const x = i * step, y = j * step;
        const point = (edge) => {
          switch (edge) {
            case 0: return [x + step * ((level - tl) / (tr - tl)), y];
            case 1: return [x + step, y + step * ((level - tr) / (br - tr))];
            case 2: return [x + step * ((level - bl) / (br - bl)), y + step];
            default: return [x, y + step * ((level - tl) / (bl - tl))];
          }
        };
        for (const [e1, e2] of SEGMENTS[c]) {
          const [x1, y1] = point(e1);
          const [x2, y2] = point(e2);
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
        }
      }
    }
    ctx.stroke();
  }

  const vignette = ctx.createRadialGradient(w * 0.5, h * 0.4, Math.min(w, h) * 0.2, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
  vignette.addColorStop(0, "rgba(14,11,14,0)");
  vignette.addColorStop(1, "rgba(14,11,14,0.7)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, w, h);
}

let timer;
let lastWidth = 0;
window.addEventListener("resize", () => {
  // Phones fire resize when the address bar hides; only redraw on real width changes.
  if (Math.abs(window.innerWidth - lastWidth) < 2 && timer) return;
  clearTimeout(timer);
  timer = setTimeout(() => { lastWidth = window.innerWidth; draw(); }, 150);
});
lastWidth = window.innerWidth;
draw();
loadTerrain().then(() => { if (terrain) draw(); });
