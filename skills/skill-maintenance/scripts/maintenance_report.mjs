#!/usr/bin/env node
// Writes maintenance-report.json and maintenance-report.md for an existing skill into an output directory
// outside the skill. It never modifies the skill. Exit codes: 0 report written, 1 invalid report, 2 usage,
// 3 output inside the skill or report already present.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli } from "./lib/findings.mjs";
import { validateAgainst } from "./lib/skill.mjs";
import { maintenanceReport, reportMarkdown } from "./maintenance.mjs";

const inside = (parent, child) => {
  const rel = relative(resolve(parent), resolve(child));
  return rel === "" || (!rel.startsWith("..") && !rel.startsWith(sep) && !/^[A-Za-z]:/.test(rel));
};

export async function writeMaintenanceReport({ skillDir, outDir, replace = false, ...options }) {
  if (!existsSync(join(skillDir, "SKILL.md"))) return { code: 2, message: `${skillDir} is not a skill folder (no SKILL.md)` };
  if (inside(skillDir, outDir)) return { code: 3, message: "refusing to write the report inside the skill; choose an output directory outside it" };
  const files = { json: join(outDir, "maintenance-report.json"), md: join(outDir, "maintenance-report.md") };
  if (!replace && (existsSync(files.json) || existsSync(files.md))) return { code: 3, message: `a maintenance report already exists in ${outDir}; pass --replace` };
  const report = await maintenanceReport({ skillDir, ...options });
  const errors = await validateAgainst("maintenance-report.schema.json", report);
  if (errors.length) return { code: 1, message: `invalid maintenance report (a bug): ${errors.map((e) => `${e.path} ${e.message}`).join("; ")}` };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(files.json, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(files.md, reportMarkdown(report));
  return { code: 0, report, files, message: `${report.skill.name}: ${report.status}, ${report.proposals.length} proposal(s); wrote ${files.json} and ${files.md}` };
}

const USAGE = "usage: node maintenance_report.mjs <skill-dir> --out <dir> [--audit <package .audit.json>] [--history <validation-history.jsonl>] [--profile <project-profile.json>] [--previous-evaluation file] [--current-evaluation file] [--max-source-age-days 365] [--replace] [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["replace", "json"], options: ["out", "audit", "history", "profile", "previous-evaluation", "current-evaluation", "max-source-age-days"] });
  if (args._.length !== 1 || !args.out) throw new Error("expected one skill directory and --out");
  const maxAge = args["max-source-age-days"] ? Number(args["max-source-age-days"]) : 365;
  if (!Number.isInteger(maxAge) || maxAge < 1) throw new Error("--max-source-age-days must be a positive integer");
  const r = await writeMaintenanceReport({ skillDir: resolve(args._[0]), outDir: resolve(args.out), replace: args.replace, auditPath: args.audit, historyPath: args.history, profilePath: args.profile, previousEvaluationPath: args["previous-evaluation"], currentEvaluationPath: args["current-evaluation"], maxSourceAgeDays: maxAge });
  if (args.json) console.log(JSON.stringify(r.report ?? { message: r.message }, null, 2));
  else {
    console.log(r.message);
    for (const p of r.report?.proposals || []) console.log(`  [${p.kind}] ${p.summary}`);
  }
  return r.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
