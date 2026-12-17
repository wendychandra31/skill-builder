#!/usr/bin/env node
// Checks that every relative link and backticked resource path in a skill resolves inside the skill, that
// anchors exist, that SKILL.md links stay one level deep, and that no shipped file is unreachable.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { finding, printFindings, parseArgs, runCli } from "./lib/findings.mjs";
import { loadSkill, toPosix } from "./lib/skill.mjs";
import { headings, isExternal, links, maskCode } from "./lib/markdown.mjs";

const CHECK = "references";
// Files that are reached by tooling rather than by a link, so they are never orphans.
const TOOLING_FILES = new Set(["SKILL.md", "skill-manifest.json", "agents/openai.yaml", "LICENSE", "LICENSE.txt", "LICENSE.md"]);
const RESOURCE_DIRS = ["references", "workflows", "templates", "scripts", "tests", "schemas", "assets", "agents"];
const BACKTICK_PATH = new RegExp(`\`((?:${RESOURCE_DIRS.join("|")})/[A-Za-z0-9._/-]+)\``, "g");

function anchorExists(filePath, anchor, cache) {
  if (!cache.has(filePath)) cache.set(filePath, new Set(headings(readFileSync(filePath, "utf8")).map((h) => h.slug)));
  return cache.get(filePath).has(decodeURIComponent(anchor).toLowerCase());
}

export function checkReferences(skill) {
  const out = [];
  if (!skill.files.length || !skill.files.includes("SKILL.md")) return out;
  const anchorCache = new Map();
  const edges = new Map();
  const edge = (from, to) => {
    if (!edges.has(from)) edges.set(from, new Set());
    edges.get(from).add(to);
  };
  const mdFiles = skill.files.filter((f) => f.endsWith(".md"));

  for (const file of mdFiles) {
    const abs = join(skill.dir, file);
    const text = readFileSync(abs, "utf8");
    const add = (severity, code, message, line) => out.push(finding(CHECK, severity, code, message, { file, line }));

    for (const link of links(text)) {
      const { target, line } = link;
      if (isExternal(target)) continue;
      if (target.startsWith("#")) {
        if (!anchorExists(abs, target.slice(1), anchorCache)) add("error", "broken-anchor", `anchor ${target} does not match any heading in this file`, line);
        continue;
      }
      if (target.startsWith("/")) {
        add("error", "absolute-path-link", `link ${target} is absolute; use a path relative to the file`, line);
        continue;
      }
      const [pathPart, anchor] = target.split("#");
      const resolved = resolve(dirname(abs), decodeURIComponent(pathPart));
      const rel = toPosix(relative(skill.dir, resolved));
      if (rel.startsWith("..")) {
        add("error", "link-escapes-skill", `link ${target} points outside the skill directory and will not ship with it`, line);
        continue;
      }
      if (!existsSync(resolved)) {
        add("error", "broken-reference", `link ${target} does not resolve (looked for ${rel})`, line);
        continue;
      }
      if (statSync(resolved).isFile()) {
        edge(file, rel);
        if (anchor && resolved.endsWith(".md") && !anchorExists(resolved, anchor, anchorCache)) {
          add("error", "broken-anchor", `anchor #${anchor} not found in ${rel}`, line);
        }
      } else {
        for (const f of skill.files) if (f.startsWith(`${rel}/`)) edge(file, f);
      }
      if (file === "SKILL.md" && rel.split("/").length > 2) {
        add("warning", "reference-too-deep", `SKILL.md links ${rel}; the Agent Skills spec recommends references one level deep`, line);
      }
    }

    // Backticked resource paths, e.g. `references/decision-rules.md`, count as references too.
    maskCode(text)
      .split("\n")
      .forEach((lineText, i) => {
        let m;
        BACKTICK_PATH.lastIndex = 0;
        while ((m = BACKTICK_PATH.exec(lineText))) {
          const rel = toPosix(normalize(m[1]));
          if (rel.includes("<") || rel.includes("*")) continue;
          const isDirRef = rel.endsWith("/");
          const key = rel.replace(/\/$/, "");
          const exists = skill.files.includes(key) || skill.files.some((f) => f.startsWith(`${key}/`));
          if (!exists) {
            // Only flag a path written relative to the skill root when it looks like a concrete file.
            if (!isDirRef && /\.[a-z0-9]+$/i.test(key) && file === "SKILL.md") {
              add("error", "broken-reference", `\`${m[1]}\` is named as a resource but does not exist`, i + 1);
            }
            continue;
          }
          if (skill.files.includes(key)) edge(file, key);
          else for (const f of skill.files) if (f.startsWith(`${key}/`)) edge(file, f);
        }
      });
  }

  // Reachability: walk the reference graph from SKILL.md.
  const reached = new Set(["SKILL.md"]);
  const queue = ["SKILL.md"];
  while (queue.length) {
    for (const next of edges.get(queue.shift()) || []) {
      if (!reached.has(next)) {
        reached.add(next);
        queue.push(next);
      }
    }
  }

  for (const f of skill.files) {
    // tests/ holds evaluation material for reviewers and harnesses, not instructions for the agent.
    if (reached.has(f) || TOOLING_FILES.has(f) || f.startsWith("tests/")) continue;
    if (f.startsWith("scripts/lib/") && [...reached].some((r) => r.startsWith("scripts/"))) continue;
    out.push(finding(CHECK, "warning", "orphan-file", "no link or backticked path reaches this file, so an agent will never read it", { file: f }));
  }
  return out;
}

const USAGE = "usage: node check_skill_references.mjs <skill-dir> [--json]";

async function main(argv) {
  const args = parseArgs(argv, { flags: ["json"] });
  if (args._.length !== 1) throw new Error("expected one skill directory");
  const findings = checkReferences(loadSkill(args._[0]));
  printFindings(`Reference check for ${args._[0]}`, findings, { json: args.json });
  return findings.some((f) => f.severity === "error") ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) runCli(main, USAGE);
