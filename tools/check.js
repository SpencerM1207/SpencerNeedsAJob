#!/usr/bin/env node
// Checks the site before you publish it:  npm run check
// Errors (exit code 1): broken JSON, missing titles, unsafe links, em or en dashes.
// Reminders: empty optional fields you may want to fill in.

"use strict";

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");
const errors = [];
const reminders = [];

function read(rel) {
  const file = path.join(ROOT, rel);
  try {
    return { text: fs.readFileSync(file, "utf8") };
  } catch {
    errors.push(`${rel}: file is missing`);
    return {};
  }
}

function json(rel) {
  const { text } = read(rel);
  if (text == null) return null;
  try {
    return JSON.parse(text);
  } catch (err) {
    errors.push(`${rel}: not valid JSON (${err.message})`);
    return null;
  }
}

function checkLinks(rel, where, links) {
  for (const l of links || []) {
    if (!l || !l.label) errors.push(`${rel}: ${where} has a link with no label`);
    if (!/^(https?:|mailto:)/.test(l?.url || "")) errors.push(`${rel}: ${where} link "${l?.label}" needs an http(s) or mailto address`);
  }
}

// 1. Data files
const profile = json("data/profile.json");
const projects = json("data/projects.json");
const now = json("data/in-progress.json");

if (profile) {
  if (!profile.name) errors.push("data/profile.json: name is empty");
  checkLinks("data/profile.json", "contact", profile.links);
  if (!profile.photo) reminders.push("profile.json: photo is empty (add a square headshot to assets/ and put its path here)");
  else if (!fs.existsSync(path.join(ROOT, profile.photo))) errors.push(`profile.json: photo ${profile.photo} doesn't exist`);
  if (!profile.resume) reminders.push("profile.json: resume is empty (add a PDF to assets/ to show a download link)");
  else if (!/^https?:/.test(profile.resume) && !fs.existsSync(path.join(ROOT, profile.resume))) errors.push(`profile.json: resume ${profile.resume} doesn't exist`);
  if (!profile.education?.gpa) reminders.push("profile.json: education.gpa is empty (it stays hidden until you fill it in)");
  for (const job of profile.experience || []) if (!job.dates) reminders.push(`profile.json: "${job.role}" has no dates`);
}

if (projects) {
  const groups = new Set((projects.groups || []).map((g) => g.id));
  for (const p of projects.projects || []) {
    if (!p.title) errors.push("data/projects.json: a project has no title");
    if (!groups.has(p.group)) errors.push(`data/projects.json: "${p.title}" uses group "${p.group}", which isn't in groups`);
    checkLinks("data/projects.json", `"${p.title}"`, p.links);
  }
  const ids = (projects.projects || []).map((p) => p.id);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  if (dupes.length) errors.push(`data/projects.json: duplicate ids ${[...new Set(dupes)].join(", ")}`);
}

if (now) {
  const statuses = new Set(["active", "next", "paused", "idea"]);
  for (const item of now.items || []) {
    if (!item.title) errors.push("data/in-progress.json: an item has no title");
    if (!statuses.has(item.status)) errors.push(`data/in-progress.json: "${item.title}" has unknown status "${item.status}"`);
    checkLinks("data/in-progress.json", `"${item.title}"`, item.links);
  }
  const days = Math.round((Date.now() - Date.parse(now.updated)) / 86400000);
  if (days > 45) reminders.push(`in-progress.json: last updated ${days} days ago`);
}

// 2. Em and en dashes anywhere in the site's text
const DASH = /[\u2013\u2014]/;
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(html|css|js|json|md)$/.test(entry.name)) {
      fs.readFileSync(full, "utf8").split("\n").forEach((line, i) => {
        if (DASH.test(line)) errors.push(`${path.relative(ROOT, full)}:${i + 1} has an em or en dash`);
      });
    }
  }
}
walk(ROOT);

// 3. Report
if (reminders.length) {
  console.log("Reminders:");
  for (const r of reminders) console.log(`  - ${r}`);
  console.log("");
}
if (errors.length) {
  console.log("Problems to fix:");
  for (const e of errors) console.log(`  - ${e}`);
  process.exit(1);
}
console.log("All checks passed.");
