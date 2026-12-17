#!/usr/bin/env node
// Computes capability coverage and the recommended skill ecosystem from a project profile and a skill
// inventory, and writes coverage.json and recommendations.json. Exit codes: 0 ok, 1 invalid input or output,
// 2 usage, 3 refusing to replace existing reports.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli } from "./lib/findings.mjs";
import { validateAgainst } from "./lib/skill.mjs";
import { computeCoverage } from "./lib/coverage.mjs";
import { loadRejected, projectKeyFor, recommend } from "./lib/recommend.mjs";

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));

export async function discover({ profilePath, inventoryPath, architecturePath, outDir, rejectedPath, replace = false }) {
  const profile = readJson(profilePath);
  const inventory = readJson(inventoryPath);
  const archPath = architecturePath || join(dirname(profilePath), "architecture.json");
  const architecture = existsSync(archPath) ? readJson(archPath) : null;
  for (const [schema, doc, label] of [["project-profile.schema.json", profile, "profile"], ["skill-inventory.schema.json", inventory, "inventory"], ...(architecture ? [["architecture-report.schema.json", architecture, "architecture"]] : [])]) {
    const errors = await validateAgainst(schema, doc);
    if (errors.length) return { code: 1, message: `${label} is invalid: ${errors.slice(0, 5).map((e) => `${e.path} ${e.message}`).join("; ")}` };
  }
  const out = resolve(outDir);
  const files = { coverage: join(out, "coverage.json"), recommendations: join(out, "recommendations.json") };
  if (!replace && Object.values(files).some((p) => existsSync(p))) return { code: 3, message: `refusing to replace reports in ${out}; pass --replace` };
  const coverage = computeCoverage(profile, inventory);
  const rejected = loadRejected(rejectedPath);
  const set = recommend({ profile, architecture, coverage, inventory, rejected });
  const errors = [...(await validateAgainst("coverage-report.schema.json", coverage)), ...(await validateAgainst("recommendation-set.schema.json", set))];
  if (errors.length) return { code: 1, message: `discovery produced invalid reports (a bug): ${errors.slice(0, 5).map((e) => `${e.path} ${e.message}`).join("; ")}` };
  mkdirSync(out, { recursive: true });
  writeFileSync(files.coverage, `${JSON.stringify(coverage, null, 2)}\n`);
  writeFileSync(files.recommendations, `${JSON.stringify(set, null, 2)}\n`);
  return { code: set.dependencyGraph.valid ? 0 : 1, coverage, set, files, message: `wrote ${files.coverage} and ${files.recommendations}${set.dependencyGraph.valid ? "" : " (the dependency graph has problems)"}` };
}

const USAGE = "usage: node discover_skills.mjs --profile project-profile.json --inventory inventory.json --out <dir> [--architecture file] [--rejected rejected.json] [--replace] [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["replace", "json"], options: ["profile", "inventory", "architecture", "out", "rejected"] });
  if (!args.profile || !args.inventory || !args.out) throw new Error("--profile, --inventory and --out are required");
  const r = await discover({ profilePath: args.profile, inventoryPath: args.inventory, architecturePath: args.architecture, outDir: args.out, rejectedPath: args.rejected, replace: args.replace });
  if (args.json) {
    console.log(JSON.stringify({ code: r.code, message: r.message, summary: r.coverage?.summary, recommendations: r.set?.recommendations.map(({ id, action, name, priority }) => ({ id, action, name, priority })) }, null, 2));
    return r.code;
  }
  console.log(r.message);
  if (r.coverage) {
    console.log(`  coverage: ${Object.entries(r.coverage.summary).map(([k, v]) => `${v} ${k}`).join(", ")}`);
    for (const rec of r.set.recommendations) console.log(`  ${rec.id} ${rec.action.padEnd(15)} ${rec.name} (${rec.invocation}, ${rec.responsibility}; priority ${rec.priority}, confidence ${rec.confidence})`);
    for (const c of r.set.considered) console.log(`  not recommended: ${c.group}: ${c.reason}`);
    for (const p of r.set.previouslyRejected) console.log(`  previously rejected: ${p.name}`);
    for (const p of r.set.dependencyGraph.problems) console.log(`  GRAPH PROBLEM ${p}`);
    if (r.set) console.log(`  project key: ${projectKeyFor(JSON.parse(readFileSync(args.profile, "utf8")))}`);
  }
  return r.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
