import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { checkReferences } from "../../skills/skill-creator/scripts/check_skill_references.mjs";
import { loadSkill } from "../../skills/skill-creator/scripts/lib/skill.mjs";
import { freshSkill, edit, codes } from "../helpers.mjs";

const run = (dir) => checkReferences(loadSkill(dir));

test("a broken relative link is an error", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => `${s}\nSee [rules](references/rules.md).\n`);
  assert.ok(run(dir).some((f) => f.code === "broken-reference" && f.severity === "error"));
});

test("a working link reaches its file and its anchor is checked", () => {
  const { dir } = freshSkill();
  mkdirSync(join(dir, "references"));
  edit(dir, "references/rules.md", () => "# Rules\n\n## Cache order\n\nText.\n");
  edit(dir, "SKILL.md", (s) => `${s}\nSee [cache](references/rules.md#cache-order) and [bad](references/rules.md#missing).\n`);
  const f = run(dir);
  assert.ok(!f.some((x) => x.code === "orphan-file"));
  assert.equal(f.filter((x) => x.code === "broken-anchor").length, 1);
});

test("a backticked resource path that does not exist is an error in SKILL.md", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => `${s}\nRun \`scripts/check.mjs\` first.\n`);
  assert.ok(codes(run(dir)).includes("broken-reference"));
});

test("links that leave the skill folder are errors", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => `${s}\nSee [other](../other-skill/SKILL.md).\n`);
  assert.ok(codes(run(dir)).includes("link-escapes-skill"));
});

test("an unreferenced file is an orphan, but tests/ and tooling files are not", () => {
  const { dir } = freshSkill();
  mkdirSync(join(dir, "references"));
  edit(dir, "references/unused.md", () => "# Unused\n\nNothing points here.\n");
  const f = run(dir);
  assert.deepEqual(f.filter((x) => x.code === "orphan-file").map((x) => x.file), ["references/unused.md"]);
});

test("a file linked only from an orphan is still an orphan", () => {
  const { dir } = freshSkill();
  mkdirSync(join(dir, "references"));
  edit(dir, "references/a.md", () => "# A\n\nSee [b](b.md).\n");
  edit(dir, "references/b.md", () => "# B\n\nText.\n");
  const orphans = run(dir).filter((x) => x.code === "orphan-file").map((x) => x.file).sort();
  assert.deepEqual(orphans, ["references/a.md", "references/b.md"]);
});

test("links deeper than one level from SKILL.md are warned about", () => {
  const { dir } = freshSkill();
  mkdirSync(join(dir, "references", "deep"), { recursive: true });
  edit(dir, "references/deep/x.md", () => "# X\n");
  edit(dir, "SKILL.md", (s) => `${s}\nSee [x](references/deep/x.md).\n`);
  assert.ok(run(dir).some((f) => f.code === "reference-too-deep" && f.severity === "warning"));
});

test("links inside code blocks are ignored", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => `${s}\n\`\`\`markdown\n[example](references/nowhere.md)\n\`\`\`\n`);
  assert.deepEqual(codes(run(dir)), []);
});
