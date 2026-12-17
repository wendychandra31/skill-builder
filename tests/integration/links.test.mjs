// Every relative link in the repository's markdown must resolve, point at an existing heading when it has an
// anchor, and never point into the owner's untracked documents, which do not exist in the published repository.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { headings, isExternal, links } from "../../shared/scripts/lib/markdown.mjs";
import { REPO } from "../helpers.mjs";

const UNTRACKED = ["docs/reference-analysis", "docs/requirements"];
const SKIP_DIRS = new Set([".git", "node_modules", "dist", ".factory"]);
const posix = (p) => p.split("\\").join("/");

function markdownFiles(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, e.name);
    const rel = posix(relative(REPO, abs));
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name) || UNTRACKED.includes(rel) || rel === "tests/fixtures/projects") continue;
      markdownFiles(abs, out);
    } else if (e.name.endsWith(".md")) out.push(abs);
  }
  return out;
}

const files = markdownFiles(REPO);

test("the link check covers the README and the docs", () => {
  const rels = files.map((f) => posix(relative(REPO, f)));
  assert.ok(rels.includes("README.md"));
  assert.ok(rels.some((r) => r.startsWith("docs/")));
});

test("every relative markdown link resolves and stays out of untracked documents", () => {
  const problems = [];
  const anchorCache = new Map();
  const slugs = (file) => {
    if (!anchorCache.has(file)) anchorCache.set(file, new Set(headings(readFileSync(file, "utf8")).map((h) => h.slug)));
    return anchorCache.get(file);
  };
  for (const file of files) {
    const rel = posix(relative(REPO, file));
    for (const { target, line } of links(readFileSync(file, "utf8"))) {
      if (isExternal(target)) continue;
      const [pathPart, anchor] = target.split("#");
      const dest = pathPart ? resolve(dirname(file), decodeURIComponent(pathPart)) : file;
      const destRel = posix(relative(REPO, dest));
      if (UNTRACKED.some((u) => destRel === u || destRel.startsWith(`${u}/`))) {
        problems.push(`${rel}:${line} links ${target}, which is not in the published repository`);
        continue;
      }
      if (!existsSync(dest)) {
        problems.push(`${rel}:${line} links ${target}, which does not exist`);
        continue;
      }
      if (anchor && statSync(dest).isFile() && dest.endsWith(".md") && !slugs(dest).has(decodeURIComponent(anchor).toLowerCase())) {
        problems.push(`${rel}:${line} links ${target}, but that heading does not exist`);
      }
    }
  }
  assert.deepEqual(problems, []);
});
