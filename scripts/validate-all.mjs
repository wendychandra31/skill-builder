#!/usr/bin/env node
// Validates every skill in skills/ and generated/skills/ with skill-validator's copy of the shared validator.
// --record writes each result into its manifest; --history appends to registry/validation-history.jsonl.
// Exit 1 if any skill fails.
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { appendHistory, historyEntry, recordResult, validateSkill } from "../skills/skill-validator/scripts/validate_skill.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function allSkillDirs(repo = REPO) {
  const out = [];
  for (const base of ["skills", "generated/skills"]) {
    const abs = join(repo, base);
    if (!existsSync(abs)) continue;
    for (const e of readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.isDirectory() && !e.name.startsWith(".") && existsSync(join(abs, e.name, "SKILL.md"))) out.push(`${base}/${e.name}`);
    }
  }
  return out;
}

async function main(argv) {
  const record = argv.includes("--record");
  const history = argv.includes("--history");
  const unknown = argv.filter((a) => !["--record", "--history"].includes(a));
  if (unknown.length) {
    console.error(`unknown argument ${unknown[0]}\nusage: node scripts/validate-all.mjs [--record] [--history]`);
    return 2;
  }
  let failed = 0;
  const now = new Date();
  for (const rel of allSkillDirs()) {
    const r = await validateSkill(join(REPO, rel));
    if (record) recordResult(r.skill, r);
    if (history) appendHistory(join(REPO, "registry", "validation-history.jsonl"), historyEntry(r.skill, r, now));
    const errors = r.findings.filter((f) => f.severity === "error");
    console.log(`${r.passed ? "PASSED" : "FAILED"}  ${rel.padEnd(42)} verdict ${r.verdict}, ${r.summary.errors} error(s), ${r.summary.warnings} warning(s)${r.critical.length ? `, critical: ${r.critical.join(", ")}` : ""}`);
    for (const e of errors) console.log(`    [${e.code}] ${e.file || ""} ${e.message}`);
    if (!r.passed) failed++;
  }
  console.log(failed ? `RESULT: ${failed} skill(s) failed` : "RESULT: all skills passed (no errors, no critical failures)");
  return failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
