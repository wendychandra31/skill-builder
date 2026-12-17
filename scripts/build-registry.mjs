#!/usr/bin/env node
// Generates registry.json from the skill manifests, plugin manifests and validation history (ADR 0007).
// --check writes nothing and exits 1 when the registry is stale or distribution metadata is inconsistent.
import { writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { REGISTRY_FILE, checkRegistry, serialize } from "../shared/scripts/lib/registry.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export async function buildOrCheck({ repo = REPO, check = false } = {}) {
  const { problems, stale, registry } = await checkRegistry(repo);
  if (check) return { ok: !stale && problems.length === 0, stale, problems, registry };
  if (problems.length) return { ok: false, stale, problems, registry };
  if (stale) writeFileSync(join(repo, REGISTRY_FILE), serialize(registry));
  return { ok: true, stale, problems, registry, written: stale };
}

async function main(argv) {
  const unknown = argv.filter((a) => a !== "--check");
  if (unknown.length) {
    console.error(`unknown argument ${unknown[0]}\nusage: node scripts/build-registry.mjs [--check]`);
    return 2;
  }
  const check = argv.includes("--check");
  const r = await buildOrCheck({ check });
  for (const p of r.problems) console.log(`PROBLEM ${p}`);
  if (check) console.log(r.stale ? "registry.json is stale; run `npm run registry`" : "registry.json is up to date");
  else console.log(r.problems.length ? "registry.json not written: fix the problems above" : r.written ? `wrote ${REGISTRY_FILE} (${r.registry.skills.length} skills)` : `${REGISTRY_FILE} already up to date`);
  return r.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
