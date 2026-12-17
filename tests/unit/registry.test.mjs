import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { buildRegistry, checkRegistry, serialize } from "../../shared/scripts/lib/registry.mjs";
import { validateAgainst } from "../../shared/scripts/lib/skill.mjs";
import { buildOrCheck } from "../../scripts/build-registry.mjs";
import { packageAll } from "../../scripts/package-all.mjs";
import { readZip } from "../../shared/scripts/lib/zip.mjs";
import { REPO, tempDir, editJson, edit } from "../helpers.mjs";

// A copy of the repository's distribution-relevant files, so tests can break them freely.
function repoCopy() {
  const dir = tempDir("asf-reg-");
  for (const p of ["skills", "generated/skills", ".claude-plugin", "registry", "package.json", "registry.json"]) cpSync(join(REPO, p), join(dir, p), { recursive: true });
  return dir;
}

test("the committed registry is current, schema-valid and consistent with the plugin", async () => {
  const { problems, stale, registry } = await checkRegistry(REPO);
  assert.deepEqual(problems, []);
  assert.equal(stale, false, "run npm run registry");
  assert.deepEqual(await validateAgainst("registry.schema.json", registry), []);
  const plugin = JSON.parse(readFileSync(join(REPO, ".claude-plugin", "plugin.json"), "utf8"));
  const pluginSkills = registry.skills.filter((s) => s.distribution === "plugin").map((s) => `./${s.path}`).sort();
  assert.deepEqual(pluginSkills, [...plugin.skills].sort());
  assert.deepEqual(registry.skills.filter((s) => s.invocation === "user-invoked").map((s) => s.name), ["skill-factory"], "only the orchestrator is user-invoked");
});

test("the registry is deterministic", () => {
  assert.equal(serialize(buildRegistry(REPO).registry), serialize(buildRegistry(REPO).registry));
  assert.ok(!serialize(buildRegistry(REPO).registry).includes(REPO.replace(/\\/g, "\\\\")), "no machine-specific paths");
});

test("check detects a stale registry, an unregistered factory skill, version drift and duplicate names", async () => {
  const dir = repoCopy();
  assert.equal((await buildOrCheck({ repo: dir, check: true })).ok, true);

  editJson(dir, "skills/skill-discovery/skill-manifest.json", (m) => ({ ...m, expertise: { ...m.expertise, summary: `${m.expertise.summary} (edited)` } }));
  let r = await checkRegistry(dir);
  assert.equal(r.stale, false, "a field the registry does not carry does not make it stale");
  editJson(dir, "skills/skill-discovery/skill-manifest.json", (m) => ({ ...m, description: m.description.replace("Inventory", "Catalogue") }));
  r = await checkRegistry(dir);
  assert.equal(r.stale, true);

  editJson(dir, ".claude-plugin/plugin.json", (p) => ({ ...p, skills: p.skills.filter((s) => !s.includes("skill-maintenance")) }));
  editJson(dir, ".claude-plugin/marketplace.json", (m) => ({ ...m, plugins: [{ ...m.plugins[0], version: "9.9.9" }] }));
  edit(dir, "skills/skill-validator/SKILL.md", (s) => s.replace('version: "1.0.0"', 'version: "1.0.1"'));
  cpSync(join(dir, "generated/skills/git-workflow"), join(dir, "generated/skills/git-workflow-copy"), { recursive: true });
  r = await checkRegistry(dir);
  const text = r.problems.join("\n");
  assert.match(text, /skills\/skill-maintenance is not listed in \.claude-plugin\/plugin\.json/);
  assert.match(text, /marketplace\.json lists agent-skills-factory 9\.9\.9/);
  assert.match(text, /metadata\.version 1\.0\.1 differs from manifest version 1\.0\.0/);
  assert.match(text, /skill name "git-workflow" is used by/);
  assert.equal((await buildOrCheck({ repo: dir })).ok, false, "a registry is not written while problems remain");
});

test("validation history is kept per skill, newest five, in date order", () => {
  const dir = repoCopy();
  const lines = Array.from({ length: 7 }, (_, i) => JSON.stringify({ skill: "git-workflow", date: `2026-12-1${i}T00:00:00Z`, status: i === 6 ? "failed" : "passed", errors: i === 6 ? 2 : 0 }));
  mkdirSync(join(dir, "registry"), { recursive: true });
  writeFileSync(join(dir, "registry", "validation-history.jsonl"), `${lines.reverse().join("\n")}\nnot json\n`);
  const h = buildRegistry(dir).registry.skills.find((s) => s.name === "git-workflow").history;
  assert.equal(h.length, 5);
  assert.equal(h[0].date, "2026-12-12T00:00:00Z");
  assert.equal(h.at(-1).status, "failed");
});

test("check_distribution reports the repository as consistent", () => {
  const res = spawnSync(process.execPath, [join(REPO, "skills", "skill-validator", "scripts", "check_distribution.mjs"), "--repo", REPO], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /distribution metadata is consistent/);
});

test("every factory skill packages into a standalone archive that validates itself after installation", async () => {
  const out = tempDir("asf-pkg-");
  const results = await packageAll({ outDir: out });
  assert.equal(results.length, 6);
  for (const r of results) {
    assert.equal(r.ok, true, `${r.rel}: ${r.message}`);
    const entries = readZip(readFileSync(r.zipPath));
    const name = r.audit.skill;
    const names = entries.map((e) => e.name);
    for (const f of ["SKILL.md", "skill-manifest.json", "scripts/validate_json.mjs", "scripts/lib/skill.mjs", "schemas/skill-manifest.schema.json"]) assert.ok(names.includes(`${name}/${f}`), `${name} ships ${f}`);

    // Install it alone: unpack into an empty skills folder, then run a script from the installed copy.
    const installRoot = tempDir("asf-install-");
    for (const e of entries) {
      const p = join(installRoot, e.name);
      mkdirSync(join(p, ".."), { recursive: true });
      writeFileSync(p, e.data);
    }
    const res = spawnSync(process.execPath, [join(installRoot, name, "scripts", "validate_json.mjs"), "manifest", join(installRoot, name, "skill-manifest.json")], { encoding: "utf8" });
    assert.equal(res.status, 0, `${name} installed alone: ${res.stdout}${res.stderr}`);
  }
});
