#!/usr/bin/env node
// Local development server for the site. No dependencies, Node 18 or newer.
//
//   npm start            then open http://localhost:4000
//   npm run lan          also share it with devices on the same Wi-Fi
//   PORT=5000 npm start  to use another port
//
// It serves the site and accepts saves from the In progress editor.
// By default it only listens on 127.0.0.1, so nothing outside your computer can reach it.
// In LAN mode other devices can view the site, but every /api/ address answers 404 to them,
// so only this computer can edit. It only ever writes the two data files listed in WRITABLE.

"use strict";

const http = require("node:http");
const os = require("node:os");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");

const ROOT = __dirname;
const LAN = process.argv.includes("--lan") || process.env.LAN === "1";
const HOST = LAN ? "0.0.0.0" : "127.0.0.1";
const PORT = Number(process.env.PORT) || 4000;
// The friendly name other devices can use in LAN mode (spencer.local). Set SITE_NAME= to turn it off.
const SITE_NAME = (process.env.SITE_NAME ?? "spencer").toLowerCase().replace(/[^a-z0-9-]/g, "");
const MAX_BODY = 256 * 1024;
const KEEP_BACKUPS = 20;
const BACKUP_DIR = path.join(ROOT, "data", ".backups");

const WRITABLE = {
  "in-progress": path.join(ROOT, "data", "in-progress.json"),
  projects: path.join(ROOT, "data", "projects.json"),
};

const STATUSES = new Set(["active", "next", "paused", "idea"]);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/plain; charset=utf-8",
};

const allowedOrigins = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);

// This computer's addresses on the local network, Wi-Fi (en0) first.
function lanAddresses() {
  return Object.entries(os.networkInterfaces())
    .sort(([a], [b]) => (a === "en0" ? -1 : b === "en0" ? 1 : 0))
    .flatMap(([, list]) => list || [])
    .filter((a) => a.family === "IPv4" && !a.internal)
    .map((a) => a.address);
}

const lanIps = LAN ? lanAddresses() : [];
const machineName = os.hostname().toLowerCase();
const lanNames = LAN ? [
  machineName,
  machineName.endsWith(".local") ? null : `${machineName}.local`,
  SITE_NAME ? `${SITE_NAME}.local` : null,
].filter(Boolean) : [];

const allowedHosts = new Set(["localhost", "127.0.0.1", ...lanIps, ...lanNames].map((h) => `${h}:${PORT}`));

function isThisComputer(req) {
  const addr = req.socket.remoteAddress || "";
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}

function send(res, status, body, type = "application/json; charset=utf-8") {
  const payload = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  res.end(payload);
}

/* ---------- Validation for the two writable files ---------- */

function isText(v) {
  return typeof v === "string";
}

function validLinks(links) {
  return links === undefined || (Array.isArray(links) &&
    links.every((l) => l && isText(l.label) && isText(l.url) && /^(https?:|mailto:)/.test(l.url)));
}

function validate(name, data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return "the file must be a JSON object";
  if (name === "in-progress") {
    if (!Array.isArray(data.items)) return "items must be a list";
    for (const [i, item] of data.items.entries()) {
      if (!item || !isText(item.title) || !item.title.trim()) return `item ${i + 1} needs a title`;
      if (!isText(item.id) || !item.id) return `item ${i + 1} needs an id`;
      if (!STATUSES.has(item.status)) return `item ${i + 1} has an unknown status "${item.status}"`;
      if (!validLinks(item.links)) return `item ${i + 1} has a link without a label or with an unsafe address`;
    }
  }
  if (name === "projects") {
    if (!Array.isArray(data.projects) || !Array.isArray(data.groups)) return "projects and groups must be lists";
    for (const [i, p] of data.projects.entries()) {
      if (!p || !isText(p.title) || !p.title.trim()) return `project ${i + 1} needs a title`;
      if (!validLinks(p.links)) return `project ${i + 1} has a link without a label or with an unsafe address`;
    }
  }
  return null;
}

/* ---------- Saving with a backup ---------- */

function stamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
}

async function backup(name, file) {
  await fsp.mkdir(BACKUP_DIR, { recursive: true });
  try {
    await fsp.copyFile(file, path.join(BACKUP_DIR, `${name}-${stamp()}.json`));
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  const old = (await fsp.readdir(BACKUP_DIR)).filter((f) => f.startsWith(`${name}-`)).sort();
  await Promise.all(old.slice(0, Math.max(0, old.length - KEEP_BACKUPS))
    .map((f) => fsp.unlink(path.join(BACKUP_DIR, f)).catch(() => {})));
}

async function writeJson(name, data) {
  const file = WRITABLE[name];
  await backup(name, file);
  const tmp = `${file}.tmp`;
  await fsp.writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await fsp.rename(tmp, file);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("the file is larger than 256 KB"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

async function handleApi(req, res, pathname) {
  // Other devices on the network see the site exactly as a static host would serve it: no editor, no saves.
  if (!isThisComputer(req)) return send(res, 404, "Not found", "text/plain; charset=utf-8");
  if (pathname === "/api/health" && req.method === "GET") {
    return send(res, 200, { ok: true, writable: Object.keys(WRITABLE) });
  }

  const match = /^\/api\/data\/([a-z-]+)$/.exec(pathname);
  if (!match || !WRITABLE[match[1]]) return send(res, 404, { error: "unknown endpoint" });
  if (req.method !== "PUT") return send(res, 405, { error: "use PUT to save" });

  // Browsers always send Origin on cross-site requests; refuse anything that isn't this site.
  const origin = req.headers.origin;
  if (origin && !allowedOrigins.has(origin)) return send(res, 403, { error: "saves are only accepted from this site" });
  if (!(req.headers["content-type"] || "").startsWith("application/json")) {
    return send(res, 415, { error: "send JSON with Content-Type: application/json" });
  }

  try {
    const data = JSON.parse(await readBody(req));
    const problem = validate(match[1], data);
    if (problem) return send(res, 422, { error: problem });
    await writeJson(match[1], data);
    console.log(`  saved data/${match[1]}.json`);
    return send(res, 200, { ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    if (err instanceof SyntaxError) return send(res, 400, { error: "that wasn't valid JSON" });
    return send(res, err.status || 500, { error: err.message });
  }
}

/* ---------- Static files ---------- */

async function handleStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "method not allowed" });

  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return send(res, 400, "Bad request", "text/plain; charset=utf-8");
  }
  if (rel.endsWith("/")) rel += "index.html";

  const file = path.resolve(ROOT, `.${rel}`);
  const inside = file === ROOT || file.startsWith(ROOT + path.sep);
  const hidden = path.relative(ROOT, file).split(path.sep).some((part) => part.startsWith("."));
  if (!inside || hidden || rel.includes("\0")) return send(res, 404, "Not found", "text/plain; charset=utf-8");

  try {
    const info = await fsp.stat(file);
    if (info.isDirectory()) return handleStatic(req, res, `${pathname.replace(/\/?$/, "/")}`);
    res.writeHead(200, {
      "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Content-Length": info.size,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(file).pipe(res);
  } catch {
    send(res, 404, "Not found", "text/plain; charset=utf-8");
  }
}

const server = http.createServer(async (req, res) => {
  // Refuse unexpected Host headers so a web page can't reach this server through DNS rebinding.
  if (!allowedHosts.has(req.headers.host || "")) return send(res, 421, { error: "unexpected host" });

  const { pathname } = new URL(req.url, `http://${req.headers.host}`);
  if (pathname.startsWith("/api/")) return handleApi(req, res, pathname);
  return handleStatic(req, res, pathname);
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Try: PORT=${PORT + 1} npm start`);
    process.exit(1);
  }
  throw err;
});

// Publish spencer.local on the network with macOS's built-in dns-sd, so people can skip the number.
function publishName() {
  if (!SITE_NAME || !lanIps.length || process.platform !== "darwin") return false;
  const child = spawn("dns-sd", ["-P", "Spencer Marchant", "_http._tcp", "local", String(PORT), `${SITE_NAME}.local`, lanIps[0]], { stdio: "ignore" });
  child.on("error", () => {});
  const stop = () => { child.kill(); process.exit(0); };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  return true;
}

server.listen(PORT, HOST, () => {
  console.log(`\n  Spencer Marchant site running at http://localhost:${PORT}`);
  console.log("  The In progress page has an edit mode on this computer while this is running.");
  if (LAN) {
    const named = publishName();
    if (!lanIps.length) {
      console.log("\n  No network connection found, so only this computer can open it.");
    } else {
      console.log("\n  On the same Wi-Fi, other devices can open:");
      console.log(`    http://${lanIps[0]}:${PORT}`);
      if (named) console.log(`    http://${SITE_NAME}.local:${PORT}`);
      for (const ip of lanIps.slice(1)) console.log(`    http://${ip}:${PORT}   (another network on this computer)`);
      console.log("  They can view the site but not edit it.");
      console.log("  If your Mac asks whether node may accept incoming connections, choose Allow.");
    }
  }
  console.log("  Press Ctrl+C to stop.\n");
});
