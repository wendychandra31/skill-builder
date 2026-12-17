import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { validateSkill } from "../../skills/skill-creator/scripts/validate_skill.mjs";
import { readZip } from "../../skills/skill-creator/scripts/lib/zip.mjs";
import { REPO, SCRIPTS, tempDir } from "../helpers.mjs";

const cli = (script, args) => spawnSync(process.execPath, [join(SCRIPTS, script), ...args], { cwd: REPO, encoding: "utf8" });

for (const rel of ["skills/skill-creator", "generated/skills/git-workflow", "generated/skills/postgresql-performance"]) {
  test(`${rel} passes validation with no errors or critical failures`, async () => {
    const r = await validateSkill(join(REPO, rel));
    const errors = r.findings.filter((f) => f.severity === "error").map((f) => `${f.code} ${f.file || ""} ${f.message}`);
    assert.deepEqual(errors, []);
    assert.deepEqual(r.critical, []);
    assert.equal(r.verdict, "needs-review", "no reviewer score is committed, so the verdict must not claim more");
  });
}

test("validate_skill CLI exits 0 for a valid skill and 1 for a broken one", () => {
  assert.equal(cli("validate_skill.mjs", ["skills/skill-creator"]).status, 0);
  const res = cli("validate_skill.mjs", ["tests/fixtures/does-not-exist"]);
  assert.equal(res.status, 1);
});

test("validate_json CLI checks requirement and plan files", () => {
  const ok = cli("validate_json.mjs", ["plan", "generated/skills/.plans/postgresql-performance.plan.json"]);
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.equal(cli("validate_json.mjs", ["requirement", "package.json"]).status, 1);
  assert.equal(cli("validate_json.mjs", ["nonsense", "package.json"]).status, 2);
});

test("the Claude Code plugin manifest points at real skill folders", () => {
  const plugin = JSON.parse(readFileSync(join(REPO, ".claude-plugin", "plugin.json"), "utf8"));
  assert.match(plugin.name, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  for (const p of plugin.skills) {
    assert.ok(p.startsWith("./"), `${p} must start with ./`);
    assert.ok(existsSync(join(REPO, p, "SKILL.md")), `${p}/SKILL.md exists`);
  }
  const market = JSON.parse(readFileSync(join(REPO, ".claude-plugin", "marketplace.json"), "utf8"));
  assert.ok(market.name && market.owner?.name && Array.isArray(market.plugins));
  assert.equal(market.plugins[0].name, plugin.name);
  assert.equal(market.plugins[0].version, plugin.version);
});

test("skill-creator packages into a verified archive", () => {
  const out = tempDir();
  const res = cli("package_skill.mjs", ["skills/skill-creator", "--out", out]);
  assert.equal(res.status, 0, res.stdout + res.stderr);
  const { version } = JSON.parse(readFileSync(join(REPO, "skills/skill-creator/skill-manifest.json"), "utf8"));
  const zip = readFileSync(join(out, `skill-creator-${version}.zip`));
  const names = readZip(zip).map((e) => e.name);
  for (const required of ["skill-creator/SKILL.md", "skill-creator/scripts/validate_skill.mjs", "skill-creator/schemas/skill-manifest.schema.json", "skill-creator/templates/SKILL.md.template"]) {
    assert.ok(names.includes(required), required);
  }
  assert.ok(!names.some((n) => n.includes("/.audit/")));
});

test("no skill in the repository claims a platform verification it cannot back", () => {
  for (const rel of ["skills/skill-creator", "generated/skills/git-workflow", "generated/skills/postgresql-performance"]) {
    const m = JSON.parse(readFileSync(join(REPO, rel, "skill-manifest.json"), "utf8"));
    for (const p of m.platforms) assert.equal(p.status, "designed-not-tested", `${rel} ${p.platform}`);
    assert.ok(!["passed", "partial", "failed"].includes(m.evaluation.status) || m.evaluation.runs?.length);
  }
});
