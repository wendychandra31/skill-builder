#!/usr/bin/env node
// Packages a validated skill as <name>-<version>.zip with the skill folder at the archive root, verifies the
// archive by reading it back, and writes an audit file (sha256 per file) and an install guide per platform.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli, asList } from "./lib/findings.mjs";
import { listFiles } from "./lib/skill.mjs";
import { readZip, writeZip } from "./lib/zip.mjs";
import { validateSkill } from "./validate_skill.mjs";

const sha256 = (data) => createHash("sha256").update(data).digest("hex");

const INSTALL_PATHS = {
  "claude-code": ["Project: .claude/skills/<name>/", "Personal: ~/.claude/skills/<name>/", "Plugin: <plugin>/skills/<name>/ (invoked as /<plugin>:<name>)"],
  codex: ["Repository: .agents/skills/<name>/", "User: ~/.agents/skills/<name>/", "Explicit invocation: $<name>"],
  cursor: ["Project: .cursor/skills/<name>/ (Cursor is also reported to read .agents/skills and .claude/skills)"],
  "agent-skills-generic": ["Copy the <name>/ folder into the agent's skills directory; check that agent's documentation for the location."],
};

export function installGuide(name, version, manifest) {
  const lines = [`# Installing ${name} ${version}`, "", `Unzip \`${name}-${version}.zip\`. It contains one folder, \`${name}/\`. Copy that folder to the location for your agent. Each platform's status says how far support has been checked.`, ""];
  const platforms = manifest?.platforms?.length ? manifest.platforms : [{ platform: "agent-skills-generic", status: "designed-not-tested" }];
  for (const p of platforms) {
    lines.push(`## ${p.platform}`, "", `Status: **${p.status}**${p.verifiedOn ? ` (checked ${p.verifiedOn})` : ""}`);
    if (p.evidence) lines.push(`Evidence: ${p.evidence}`);
    if (p.notes) lines.push(`Notes: ${p.notes}`);
    lines.push("");
    for (const loc of INSTALL_PATHS[p.platform] || []) lines.push(`- ${loc.replace(/<name>/g, name)}`);
    lines.push("");
  }
  const user = manifest?.classification?.invocation === "user-invoked";
  lines.push("## Invocation", "", user
    ? "This skill is user-invoked: the agent does not load it on its own. Claude Code honours `disable-model-invocation: true` and Codex honours `policy.allow_implicit_invocation: false`; other agents may ignore both and invoke it automatically."
    : "This skill is model-invoked: agents load it when a request matches its description, and you can also invoke it by name.", "");
  return lines.join("\n");
}

export async function packageSkill(skillDir, { outDir = "dist", roots = [], external = false } = {}) {
  const result = await validateSkill(skillDir, { roots, external });
  if (!result.passed) {
    const errors = result.findings.filter((f) => f.severity === "error").map((f) => `  [${f.code}] ${f.file || ""} ${f.message}`);
    return { ok: false, message: `refusing to package: validation failed${result.critical.length ? ` (critical: ${result.critical.join(", ")})` : ""}\n${errors.join("\n")}` };
  }
  const skill = result.skill;
  const name = skill.frontmatter.name;
  const version = skill.manifest?.version || skill.frontmatter.metadata?.version || "0.0.0";
  const files = listFiles(skill.dir);
  const entries = files.map((rel) => ({
    name: `${name}/${rel}`,
    data: readFileSync(join(skill.dir, rel)),
    executable: rel.startsWith("scripts/") && /\.(sh|mjs|py)$/.test(rel),
  }));
  const zip = writeZip(entries);

  // Verify by reading the archive back: same names, same bytes, valid CRCs.
  const back = readZip(zip);
  if (back.length !== entries.length) throw new Error("archive verification failed: entry count differs");
  back.forEach((e, i) => {
    if (e.name !== entries[i].name || !e.data.equals(entries[i].data)) throw new Error(`archive verification failed at ${e.name}`);
  });

  const out = resolve(outDir);
  mkdirSync(out, { recursive: true });
  const base = `${name}-${version}`;
  const zipPath = join(out, `${base}.zip`);
  writeFileSync(zipPath, zip);
  const audit = {
    skill: name,
    version,
    createdAt: new Date().toISOString(),
    source: skill.dir,
    validation: { verdict: result.verdict, score: result.score, automatedScore: result.automatedScore, warnings: result.summary.warnings },
    archive: { file: `${base}.zip`, sha256: sha256(zip), bytes: zip.length, entries: entries.length },
    files: files.map((rel, i) => ({ path: rel, bytes: entries[i].data.length, sha256: sha256(entries[i].data) })),
  };
  writeFileSync(join(out, `${base}.audit.json`), `${JSON.stringify(audit, null, 2)}\n`);
  writeFileSync(join(out, `${base}.INSTALL.md`), installGuide(name, version, skill.manifest));
  return { ok: true, zipPath, audit, message: `packaged ${entries.length} files into ${zipPath} (verified by reading the archive back)` };
}

const USAGE = "usage: node package_skill.mjs <skill-dir> [--out dist] [--roots dirs] [--external]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["external"], options: ["out", "roots"] });
  if (args._.length !== 1) throw new Error("expected one skill directory");
  if (!existsSync(args._[0])) throw new Error(`not found: ${args._[0]}`);
  const r = await packageSkill(args._[0], { outDir: args.out || "dist", roots: asList(args.roots), external: args.external });
  console.log(r.message);
  if (r.ok) {
    console.log(`  audit:   ${r.zipPath.replace(/\.zip$/, ".audit.json")}`);
    console.log(`  install: ${r.zipPath.replace(/\.zip$/, ".INSTALL.md")}`);
    console.log(`  verdict: ${r.audit.validation.verdict}`);
  }
  return r.ok ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
