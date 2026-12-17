#!/usr/bin/env node
// Converts skill-discovery recommendations (recommendation-set.schema.json) into requirement records and
// generation plans for skill-creator. Every plan is written unapproved. Nothing is overwritten: if any target
// file exists, nothing is written and the exit code is 3.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli, asList } from "./lib/findings.mjs";
import { toPosix, validateAgainst } from "./lib/skill.mjs";
import { planRecommendations } from "./lib/requirements.mjs";

export const EXIT = { ok: 0, invalid: 1, usage: 2, conflict: 3 };

export async function writePlans({ recommendationsPath, ids, all = false, outDir, outputDir = "generated/skills", repoRoot = process.cwd(), platforms, runId }) {
  const set = JSON.parse(readFileSync(recommendationsPath, "utf8"));
  const errors = await validateAgainst("recommendation-set.schema.json", set);
  if (errors.length) return { code: EXIT.invalid, message: `not a valid recommendation set:\n${errors.map((e) => `  ${e.path} ${e.message}`).join("\n")}` };
  const chosen = all ? set.recommendations.map((r) => r.id) : ids;
  if (!chosen.length) return { code: EXIT.usage, message: "choose recommendations with --ids R-01,R-02 or --all" };
  const root = resolve(repoRoot);
  const rel = (p) => toPosix(relative(root, resolve(p)));
  const out = resolve(outDir);
  const results = await planRecommendations(set, chosen, {
    runId,
    platforms: platforms?.length ? platforms : undefined,
    recommendationsRef: rel(recommendationsPath),
    requirementsDir: rel(join(out, "requirements")),
    outputDir,
  });
  const writes = [];
  for (const r of results.filter((x) => x.plan)) {
    writes.push([join(out, "requirements", `${r.name}.requirement.json`), r.requirement]);
    writes.push([join(out, "plans", `${r.name}.plan.json`), r.plan]);
  }
  const existing = writes.filter(([p]) => existsSync(p)).map(([p]) => rel(p));
  if (existing.length) return { code: EXIT.conflict, results, message: `refusing to overwrite: ${existing.join(", ")}. Nothing was written.` };
  for (const [p, doc] of writes) {
    mkdirSync(join(p, ".."), { recursive: true });
    writeFileSync(p, `${JSON.stringify(doc, null, 2)}\n`, { flag: "wx" });
  }
  return { code: EXIT.ok, results, written: writes.map(([p]) => rel(p)), message: `wrote ${writes.length / 2} requirement record(s) and unapproved plan(s)` };
}

const USAGE = "usage: node plan_from_recommendations.mjs --recommendations <file> (--ids R-01,R-02 | --all) --out <dir> [--output-dir generated/skills] [--repo-root dir] [--platforms a,b] [--run-id id] [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["all", "json"], options: ["recommendations", "ids", "out", "output-dir", "repo-root", "platforms", "run-id"] });
  if (!args.recommendations || !args.out) throw new Error("--recommendations and --out are required");
  const r = await writePlans({
    recommendationsPath: args.recommendations,
    ids: asList(args.ids),
    all: args.all,
    outDir: args.out,
    outputDir: args["output-dir"],
    repoRoot: args["repo-root"],
    platforms: asList(args.platforms),
    runId: args["run-id"],
  });
  if (args.json) console.log(JSON.stringify({ code: r.code, message: r.message, written: r.written || [], skipped: (r.results || []).filter((x) => x.skipped).map(({ id, name, skipped }) => ({ id, name, skipped })) }, null, 2));
  else {
    console.log(r.message);
    for (const p of r.written || []) console.log(`  + ${p}`);
    for (const s of (r.results || []).filter((x) => x.skipped)) console.log(`  skipped ${s.id} ${s.name}: ${s.skipped}`);
    if (r.code === EXIT.ok && r.written?.length) console.log("Next: present each plan to the user; only an explicit approval may set approval.approved.");
  }
  return r.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
