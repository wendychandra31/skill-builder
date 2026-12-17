import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, renameSync } from "node:fs";
import { join } from "node:path";
import { checkFrontmatter } from "../../skills/skill-creator/scripts/validate_frontmatter.mjs";
import { loadSkill } from "../../skills/skill-creator/scripts/lib/skill.mjs";
import { freshSkill, edit, editJson, codes, tempDir, FIXTURES } from "../helpers.mjs";

const errorsOf = (dir) => checkFrontmatter(loadSkill(dir)).filter((f) => f.severity === "error");

test("the valid fixture has no frontmatter errors", () => {
  const { dir } = freshSkill();
  assert.deepEqual(errorsOf(dir), []);
});

test("name must follow the spec and match the folder", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => s.replace("name: dockerfile-review", "name: Dockerfile--Review"));
  const c = codes(errorsOf(dir));
  assert.ok(c.includes("name-invalid"));
  assert.ok(c.includes("name-directory-mismatch"));
});

test("a folder name that does not match is reported", () => {
  const root = tempDir();
  cpSync(join(FIXTURES, "valid-skill", "dockerfile-review"), join(root, "docker-review"), { recursive: true });
  assert.ok(codes(errorsOf(join(root, "docker-review"))).includes("name-directory-mismatch"));
});

test("missing description and unknown fields are errors; Claude Code fields are warnings", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => s.replace(/^description: .*$/m, "owner: platform-team\nargument-hint: \"[file]\""));
  const all = checkFrontmatter(loadSkill(dir));
  assert.ok(codes(all.filter((f) => f.severity === "error")).includes("required-field-missing"));
  assert.ok(codes(all.filter((f) => f.severity === "error")).includes("unknown-field"));
  assert.ok(all.some((f) => f.code === "platform-specific-field" && f.severity === "warning"));
});

test("description over 1024 characters is an error, over 500 a Codex warning", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => s.replace(/^description: .*$/m, `description: "Use when reviewing Dockerfiles. ${"x".repeat(1100)}"`));
  assert.ok(codes(errorsOf(dir)).includes("description-too-long"));
  const { dir: d2 } = freshSkill();
  edit(d2, "SKILL.md", (s) => s.replace(/^description: .*$/m, `description: "Use when reviewing Dockerfiles. ${"y".repeat(600)}"`));
  const all = checkFrontmatter(loadSkill(d2));
  assert.ok(!codes(all.filter((f) => f.severity === "error")).includes("description-too-long"));
  assert.ok(codes(all).includes("description-over-codex-limit"));
});

test("unparseable YAML is reported with its line", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => s.replace(/^description: .*$/m, "description: Review a Dockerfile: size and cache"));
  const f = errorsOf(dir).find((x) => x.code === "frontmatter-unparseable");
  assert.ok(f);
  assert.equal(f.line, 3);
});

test("frontmatter must start on line 1", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => `\n${s}`);
  assert.ok(codes(errorsOf(dir)).includes("frontmatter-missing"));
});

test("a missing SKILL.md is reported (filename is case-sensitive)", () => {
  const { dir } = freshSkill();
  renameSync(join(dir, "SKILL.md"), join(dir, "skill.mdx"));
  assert.ok(codes(errorsOf(dir)).includes("skill-md-missing"));
});

test("a model-invoked skill needs activation conditions", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => s.replace(/^description: .*$/m, 'description: "Reviews Dockerfiles for size, cache order and security."'));
  assert.ok(codes(errorsOf(dir)).includes("activation-condition-missing"));
});

test("other activation phrasings are recognised, and external skills only get a warning", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => s.replace(/^description: .*$/m, 'description: "Read this skill before the first step that edits a Dockerfile."'));
  assert.ok(!codes(errorsOf(dir)).includes("activation-condition-missing"));
  edit(dir, "SKILL.md", (s) => s.replace(/^description: .*$/m, 'description: "Reviews Dockerfiles for size, cache order and security."'));
  const external = checkFrontmatter(loadSkill(dir), { external: true }).find((f) => f.code === "activation-condition-missing");
  assert.equal(external.severity, "warning");
});

test("invocation must agree across SKILL.md, openai.yaml and the manifest", () => {
  const { dir } = freshSkill();
  editJson(dir, "skill-manifest.json", (m) => ({ ...m, classification: { invocation: "user-invoked", responsibility: "specialist" } }));
  const errs = errorsOf(dir).filter((f) => f.code === "invocation-metadata-inconsistent");
  assert.equal(errs.length, 2);
});

test("a consistent user-invoked skill passes the invocation check", () => {
  const { dir } = freshSkill("release-cut", { invocation: "user-invoked" });
  assert.deepEqual(codes(errorsOf(dir)), []);
});

test("metadata values must be strings", () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => s.replace('version: "1.0.0"', "version: 1.0"));
  assert.ok(codes(errorsOf(dir)).includes("metadata-value-not-string"));
});
