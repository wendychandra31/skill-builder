#!/usr/bin/env node
// Inventories the skills under the given roots and writes inventory.json (skill-inventory.schema.json).
// Skill files are read as data. Repository checkouts are reported once instead of as duplicate skills.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli, asList } from "./lib/findings.mjs";
import { SKILL_ROOT, validateAgainst } from "./lib/skill.mjs";
import { buildInventory, projectSkillRoots, userSkillRoots } from "./lib/inventory.mjs";

// The folder holding this skill: installed factory skills live side by side there.
export const FACTORY_ROOT = dirname(SKILL_ROOT);

export async function writeInventory({ roots = [], projectDir, includeUser = false, includeFactory = true, out, replace = false, now = new Date() }) {
  const all = [...roots.map((r) => resolve(r)), ...(projectDir ? projectSkillRoots(resolve(projectDir)) : []), ...(includeUser ? userSkillRoots() : []), ...(includeFactory ? [FACTORY_ROOT] : [])];
  const unique = [...new Set(all)];
  if (!unique.length) return { code: 2, message: "no skill roots to scan: pass --roots, --project or --include-user" };
  if (existsSync(out) && !replace) return { code: 3, message: `refusing to replace ${out}; pass --replace` };
  const inventory = buildInventory(unique, { factoryRoots: includeFactory ? [FACTORY_ROOT] : [], projectDir: projectDir ? resolve(projectDir) : null, now });
  const errors = await validateAgainst("skill-inventory.schema.json", inventory);
  if (errors.length) return { code: 1, message: `inventory does not match its schema: ${errors.map((e) => `${e.path} ${e.message}`).join("; ")}` };
  mkdirSync(dirname(resolve(out)), { recursive: true });
  writeFileSync(out, `${JSON.stringify(inventory, null, 2)}\n`);
  return { code: 0, inventory, message: `inventoried ${inventory.skills.length} skill(s) and ${inventory.checkouts.length} repository checkout(s) into ${out}` };
}

const USAGE = "usage: node inventory_skills.mjs --out inventory.json [--roots dirs] [--project dir] [--include-user] [--no-factory] [--replace] [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["include-user", "no-factory", "replace", "json"], options: ["out", "roots", "project"] });
  if (!args.out) throw new Error("--out is required");
  const r = await writeInventory({ roots: asList(args.roots), projectDir: args.project, includeUser: args["include-user"], includeFactory: !args["no-factory"], out: args.out, replace: args.replace });
  if (args.json) console.log(JSON.stringify({ code: r.code, message: r.message }, null, 2));
  else {
    console.log(r.message);
    for (const s of r.inventory?.skills || []) console.log(`  ${s.name.padEnd(36)} ${s.source.padEnd(8)} ${s.invocation.padEnd(13)} ${s.capabilities.map((c) => `${c.id}${c.strength === "weak" ? "?" : ""}`).join(", ") || "-"}${s.flags.length ? `  [${s.flags.join(", ")}]` : ""}`);
    for (const c of r.inventory?.checkouts || []) console.log(`  checkout ${c.path} (${c.skillsInside} skill(s) inside, not counted)`);
  }
  return r.code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
