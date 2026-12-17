#!/usr/bin/env node
// Analyzes a project directory without executing anything in it, and writes project-profile.json and
// architecture.json to an output directory that must be outside the project. Both files are validated
// against their schemas before they are written. Exit codes: 0 ok, 1 invalid output, 2 usage, 3 conflict.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli, asList } from "./lib/findings.mjs";
import { validateAgainst } from "./lib/skill.mjs";
import { analyzeProject } from "./lib/analyzer.mjs";
import { isInside, resolveRoot } from "./lib/safe-fs.mjs";

export const EXIT = { ok: 0, invalid: 1, usage: 2, conflict: 3 };

export async function runAnalysis({ target, outDir, limits = {}, detectorPaths = [], replace = false, audit, now = new Date() }) {
  const root = resolveRoot(target);
  const out = resolve(outDir);
  if (isInside(root, out)) return { code: EXIT.conflict, message: `refusing to write inside the analyzed project (${out}); choose an output directory outside ${root}` };
  const files = { profile: join(out, "project-profile.json"), architecture: join(out, "architecture.json") };
  const existing = Object.values(files).filter((p) => existsSync(p));
  if (existing.length && !replace) return { code: EXIT.conflict, message: `refusing to replace ${existing.join(", ")}; pass --replace to regenerate the reports` };
  const { profile, architecture } = analyzeProject(root, { limits, detectorPaths, now });
  const errors = [
    ...(await validateAgainst("project-profile.schema.json", profile)).map((e) => `project-profile ${e.path} ${e.message}`),
    ...(await validateAgainst("architecture-report.schema.json", architecture)).map((e) => `architecture ${e.path} ${e.message}`),
  ];
  if (errors.length) return { code: EXIT.invalid, message: `analysis produced invalid reports (a bug in the analyzer):\n  ${errors.join("\n  ")}` };
  mkdirSync(out, { recursive: true });
  writeFileSync(files.profile, `${JSON.stringify(profile, null, 2)}\n`);
  writeFileSync(files.architecture, `${JSON.stringify(architecture, null, 2)}\n`);
  if (audit) {
    const s = profile.stats;
    appendFileSync(audit, `${JSON.stringify({ timestamp: now.toISOString(), action: "analyze", target: root, out, filesSeen: s.filesSeen, filesRead: s.filesRead, skipped: s.skipped, findings: profile.findings.length, warnings: profile.warnings.length, redactions: s.redactions })}\n`);
  }
  return { code: EXIT.ok, profile, architecture, files, message: `wrote ${files.profile} and ${files.architecture}` };
}

const USAGE = "usage: node analyze_project.mjs <project-dir> --out <dir> [--max-file-bytes n] [--max-depth n] [--max-files n] [--detectors file] [--replace] [--audit file] [--json]";

function positiveInt(v, name) {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a positive integer`);
  return n;
}

async function main(argv) {
  const args = parseArgs(argv, { flags: ["replace", "json"], options: ["out", "max-file-bytes", "max-depth", "max-files", "detectors", "audit"] });
  if (args._.length !== 1 || !args.out) throw new Error("expected one project directory and --out");
  const limits = Object.fromEntries(
    [["maxFileBytes", positiveInt(args["max-file-bytes"], "max-file-bytes")], ["maxDepth", positiveInt(args["max-depth"], "max-depth")], ["maxFiles", positiveInt(args["max-files"], "max-files")]].filter(([, v]) => v !== undefined),
  );
  const r = await runAnalysis({ target: args._[0], outDir: args.out, limits, detectorPaths: asList(args.detectors), replace: args.replace, audit: args.audit });
  if (args.json) {
    console.log(JSON.stringify({ code: r.code, message: r.message, ...(r.profile ? { summary: summary(r) } : {}) }, null, 2));
  } else {
    console.log(r.message);
    if (r.profile) {
      const s = summary(r);
      console.log(`  ${s.scan}`);
      console.log(`  technologies: ${s.technologies.join(", ") || "none recognized"}`);
      console.log(`  components:   ${s.components.join("; ") || "none"}`);
      console.log(`  capabilities: ${s.capabilities.join(", ") || "none"}`);
      console.log(`  facts ${s.facts}, inferences ${s.inferences}, unknowns ${s.unknowns.length}${s.unknowns.length ? ` (${s.unknowns.join("; ")})` : ""}`);
      for (const w of r.profile.warnings) console.log(`  WARNING [${w.code}] ${w.file || ""} ${w.message}`);
    }
  }
  return r.code;
}

function summary({ profile, architecture }) {
  return {
    scan: profile.findings[0].description,
    technologies: profile.technologies.map((t) => `${t.name} (${t.status})`),
    components: profile.components.map((c) => `${c.path} ${c.type}`),
    capabilities: profile.capabilities.map((c) => `${c.id}${c.classification === "verified" ? "" : ` (${c.classification})`}`),
    facts: architecture.facts.length,
    inferences: architecture.inferences.length,
    unknowns: architecture.unknowns.map((u) => u.topic),
    warnings: profile.warnings.length,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
