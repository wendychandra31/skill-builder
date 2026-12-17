#!/usr/bin/env node
// Read-only discovery: finds installed or repository skills that conflict with or overlap a requested skill.
// It reports evidence and an overlap level; deciding reuse, improve, extend or create-distinct is the agent's job.
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs, runCli, asList } from "./lib/findings.mjs";
import { findSkillDirs, loadSkill } from "./lib/skill.mjs";

export function defaultRoots(cwd = process.cwd(), home = homedir()) {
  const local = ["skills", "generated/skills", ".claude/skills", ".agents/skills", ".cursor/skills", ".codex/skills"].map((p) => join(cwd, p));
  const user = [".claude/skills", ".agents/skills", ".codex/skills", ".cursor/skills"].map((p) => join(home, p));
  return [...local, ...user].filter((p) => existsSync(p));
}

const STOP = new Set(["skill", "skills", "the", "and", "for", "with", "a", "an", "of", "to", "in", "on", "use", "when", "user", "agent"]);
const tokens = (text) => new Set(String(text || "").toLowerCase().split(/[^a-z0-9+#.]+/).map((t) => t.replace(/\.$/, "")).filter((t) => t.length > 1 && !STOP.has(t)));

function profile(skill) {
  const m = skill.manifest || {};
  const fm = skill.frontmatter || {};
  return {
    name: m.name || fm.name || skill.dirName,
    dir: skill.dir,
    description: fm.description || m.description || "",
    invocation: m.classification?.invocation || (fm["disable-model-invocation"] === true ? "user-invoked" : "model-invoked"),
    technologies: (m.category?.technologies || []).map((t) => t.toLowerCase()),
    discipline: m.category?.discipline || "",
    text: [m.name, fm.name, fm.description, m.description, m.category?.discipline, ...(m.category?.technologies || []), ...(m.expertise?.activationConditions || [])].join(" "),
  };
}

// request: { name, keywords: [], description }
export function assessOverlap(request, skills) {
  const wantedName = request.name || "";
  const nameTokens = tokens(wantedName.replace(/-/g, " "));
  const keywords = [...new Set([...request.keywords.flatMap((k) => [...tokens(k.replace(/-/g, " "))]), ...tokens(request.description)])];
  const results = [];
  for (const s of skills) {
    const p = profile(s);
    const hay = tokens(p.text);
    const matched = keywords.filter((k) => hay.has(k) || p.technologies.includes(k));
    const theirNameTokens = tokens(p.name.replace(/-/g, " "));
    const shared = [...nameTokens].filter((t) => theirNameTokens.has(t));
    const nameSimilarity = nameTokens.size ? shared.length / new Set([...nameTokens, ...theirNameTokens]).size : 0;
    const coverage = keywords.length ? matched.length / keywords.length : 0;
    let overlap = "none";
    if (wantedName && p.name === wantedName) overlap = "name-conflict";
    else if (coverage >= 0.75 && matched.length >= 2) overlap = "equivalent";
    // One shared generic word ("performance") is noise when the request has several terms.
    else if (matched.length >= (keywords.length >= 3 ? 2 : 1) || nameSimilarity >= 0.5) overlap = "partial";
    const evidence = [];
    if (overlap === "name-conflict") evidence.push(`same name "${p.name}"`);
    if (matched.length) evidence.push(`matches ${matched.length}/${keywords.length} requested terms: ${matched.join(", ")}`);
    const techHits = keywords.filter((k) => p.technologies.includes(k));
    if (techHits.length) evidence.push(`its manifest lists ${techHits.join(", ")} as covered technologies`);
    if (shared.length) evidence.push(`shares name words: ${shared.join(", ")}`);
    results.push({ ...p, overlap, coverage: Number(coverage.toFixed(2)), nameSimilarity: Number(nameSimilarity.toFixed(2)), evidence });
  }
  const rank = { "name-conflict": 3, equivalent: 2, partial: 1, none: 0 };
  return results.sort((a, b) => rank[b.overlap] - rank[a.overlap] || b.coverage - a.coverage);
}

export const NEXT_STEP = {
  "name-conflict": "Do not write to this name. Offer: improve the existing skill through skill-maintenance (or a side-by-side proposal), or pick a different name for a distinct skill.",
  equivalent: "Recommend reuse. Offer improve or extend if the user names a gap the existing skill does not cover.",
  partial: "Compare responsibilities. Extend the existing skill when the request fits its boundary; create a distinct skill only for a separate responsibility, with the boundary written down.",
  none: "No overlap found in the scanned locations.",
};

const USAGE = "usage: node find_existing_skills.mjs --name <skill-name> [--keywords a,b,c] [--description text] [--roots dirs] [--all] [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["json", "all"], options: ["name", "keywords", "description", "roots"] });
  if (!args.name && !args.keywords && !args.description) throw new Error("give --name, --keywords or --description");
  const roots = args.roots ? asList(args.roots).map((r) => resolve(r)) : defaultRoots();
  const skills = findSkillDirs(roots).map((d) => loadSkill(d));
  const results = assessOverlap({ name: args.name, keywords: asList(args.keywords), description: args.description || "" }, skills);
  const shown = args.all ? results : results.filter((r) => r.overlap !== "none");
  if (args.json) {
    console.log(JSON.stringify({ roots, scanned: skills.length, candidates: shown.map(({ text, ...r }) => ({ ...r, nextStep: NEXT_STEP[r.overlap] })) }, null, 2));
  } else {
    console.log(`Scanned ${skills.length} skill(s) in: ${roots.join(", ") || "(no roots exist)"}`);
    if (!shown.length) console.log(NEXT_STEP.none);
    for (const r of shown) {
      console.log(`\n${r.overlap.toUpperCase()}: ${r.name} (${r.invocation})\n  path: ${r.dir}\n  evidence: ${r.evidence.join("; ") || "none"}\n  next step: ${NEXT_STEP[r.overlap]}`);
    }
  }
  return results.some((r) => r.overlap === "name-conflict") ? 3 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
