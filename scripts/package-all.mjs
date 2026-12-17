#!/usr/bin/env node
// Packages every factory skill (and, with --include-generated, every generated skill) as a verified standalone
// ZIP with an audit file and an install guide. Each package carries its own copy of the shared library, so it
// installs and runs on its own.
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { packageSkill } from "../skills/skill-creator/scripts/package_skill.mjs";
import { allSkillDirs } from "./validate-all.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export async function packageAll({ repo = REPO, outDir = join(REPO, "dist"), includeGenerated = false } = {}) {
  const results = [];
  for (const rel of allSkillDirs(repo).filter((r) => includeGenerated || r.startsWith("skills/"))) {
    results.push({ rel, ...(await packageSkill(join(repo, rel), { outDir, roots: [join(repo, "skills")] })) });
  }
  return results;
}

async function main(argv) {
  const args = { includeGenerated: argv.includes("--include-generated"), out: argv.includes("--out") ? argv[argv.indexOf("--out") + 1] : "dist" };
  const results = await packageAll({ outDir: resolve(args.out), includeGenerated: args.includeGenerated });
  for (const r of results) console.log(`${r.ok ? "packaged" : "FAILED  "} ${r.rel}${r.ok ? ` -> ${r.zipPath} (${r.audit.archive.entries} files, sha256 ${r.audit.archive.sha256.slice(0, 12)}...)` : `: ${r.message}`}`);
  return results.every((r) => r.ok) ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
