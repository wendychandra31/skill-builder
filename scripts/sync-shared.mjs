#!/usr/bin/env node
// Copies the canonical shared library (shared/) into every skill listed in shared/sync-map.json, byte for byte.
// With --check it writes nothing and exits 1 if any copy is missing or differs, so CI catches edits made to a
// copy instead of to shared/. It also checks that every cross-file $ref in a skill's schemas resolves inside
// that skill, because an installed skill can only read its own files.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function listShared(dir, base = dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, e.name);
    if (e.isDirectory()) listShared(abs, base, out);
    else out.push(abs.slice(base.length + 1).split("\\").join("/"));
  }
  return out;
}

export function loadSyncMap(repo = REPO) {
  const path = join(repo, "shared", "sync-map.json");
  const map = JSON.parse(readFileSync(path, "utf8"));
  if (map.version !== 1 || typeof map.groups !== "object" || typeof map.targets !== "object") throw new Error(`${path}: expected version 1 with groups and targets`);
  return map;
}

// Returns { entries: [{ target, file, src, dest, state }], problems: [string] }. state: same | different | missing.
export function planSync(repo = REPO, map = loadSyncMap(repo)) {
  const problems = [];
  const entries = [];
  const sharedDir = join(repo, "shared");
  const used = new Set();
  for (const [group, files] of Object.entries(map.groups)) {
    for (const f of files) {
      if (f.includes("..") || f.startsWith("/")) problems.push(`group ${group}: unsafe path ${f}`);
      else if (!existsSync(join(sharedDir, f))) problems.push(`group ${group}: shared/${f} does not exist`);
    }
  }
  for (const [target, groups] of Object.entries(map.targets)) {
    const targetDir = join(repo, target);
    if (!existsSync(join(targetDir, "SKILL.md"))) {
      problems.push(`target ${target} has no SKILL.md`);
      continue;
    }
    const files = new Set();
    for (const g of groups) {
      if (!map.groups[g]) problems.push(`target ${target}: unknown group ${g}`);
      else for (const f of map.groups[g]) files.add(f);
    }
    for (const file of [...files].sort()) {
      used.add(file);
      const src = join(sharedDir, file);
      if (!existsSync(src)) continue;
      const dest = join(targetDir, file);
      let state = "missing";
      if (existsSync(dest)) state = readFileSync(src).equals(readFileSync(dest)) ? "same" : "different";
      entries.push({ target, file, src, dest, state });
    }
    problems.push(...checkSchemaRefs(sharedDir, target, files));
  }
  for (const f of listShared(sharedDir)) {
    if (f === "sync-map.json" || f === "README.md") continue;
    if (!used.has(f)) problems.push(`shared/${f} is not synced to any target; add it to a group or remove it`);
  }
  return { entries, problems };
}

// Every "other.schema.json#/..." reference in a target's schemas must point at a schema the target also receives.
function checkSchemaRefs(sharedDir, target, files) {
  const problems = [];
  const schemas = [...files].filter((f) => f.startsWith("schemas/") && f.endsWith(".json"));
  const names = new Set(schemas.map((f) => f.slice("schemas/".length)));
  for (const f of schemas) {
    const text = readFileSync(join(sharedDir, f), "utf8");
    for (const m of text.matchAll(/"\$ref"\s*:\s*"([^"#]+)#/g)) {
      if (!names.has(m[1])) problems.push(`target ${target}: ${f} refers to ${m[1]}, which the target does not receive`);
    }
  }
  return problems;
}

export function applySync(entries) {
  const written = [];
  for (const e of entries) {
    if (e.state === "same") continue;
    mkdirSync(dirname(e.dest), { recursive: true });
    copyFileSync(e.src, e.dest);
    written.push(e);
  }
  return written;
}

export function syncShared({ repo = REPO, check = false } = {}) {
  const { entries, problems } = planSync(repo);
  const drift = entries.filter((e) => e.state !== "same");
  if (problems.length) return { ok: false, problems, drift, written: [] };
  if (check) return { ok: drift.length === 0, problems, drift, written: [] };
  return { ok: true, problems, drift, written: applySync(entries) };
}

const USAGE = "usage: node scripts/sync-shared.mjs [--check] [--json]";

function main(argv) {
  const unknown = argv.filter((a) => !["--check", "--json"].includes(a));
  if (unknown.length) {
    console.error(`unknown argument ${unknown[0]}\n${USAGE}`);
    return 2;
  }
  const check = argv.includes("--check");
  let result;
  try {
    result = syncShared({ check });
  } catch (err) {
    console.error(`error: ${err.message}`);
    return 2;
  }
  const rel = (p) => p.slice(REPO.length + 1).split("\\").join("/");
  if (argv.includes("--json")) {
    console.log(JSON.stringify({ ok: result.ok, problems: result.problems, drift: result.drift.map((e) => ({ target: e.target, file: e.file, state: e.state })), written: result.written.map((e) => rel(e.dest)) }, null, 2));
  } else {
    for (const p of result.problems) console.log(`PROBLEM ${p}`);
    if (check) {
      for (const e of result.drift) console.log(`DRIFT   ${e.state.padEnd(9)} ${rel(e.dest)} (canonical: shared/${e.file})`);
      console.log(result.ok ? "shared library copies are in sync" : "shared library copies differ from shared/; edit shared/ and run `npm run sync`");
    } else {
      for (const e of result.written) console.log(`synced  ${rel(e.dest)}`);
      console.log(result.ok ? `${result.written.length} file(s) written` : "nothing written: fix the problems above");
    }
  }
  if (result.problems.length) return 2;
  return result.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
