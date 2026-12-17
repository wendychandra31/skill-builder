import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join } from "node:path";
import { syncShared, planSync, loadSyncMap } from "../../scripts/sync-shared.mjs";
import { REPO, tempDir } from "../helpers.mjs";

function fakeRepo(map) {
  const repo = tempDir("asf-sync-");
  const w = (rel, text) => {
    mkdirSync(join(repo, rel, ".."), { recursive: true });
    writeFileSync(join(repo, rel), text);
  };
  w("shared/scripts/lib/a.mjs", "export const a = 1;\n");
  w("shared/schemas/one.schema.json", JSON.stringify({ $ref: "two.schema.json#/$defs/x" }));
  w("shared/schemas/two.schema.json", JSON.stringify({ $defs: { x: { type: "string" } } }));
  w("skills/alpha/SKILL.md", "---\nname: alpha\n---\n");
  w("shared/sync-map.json", JSON.stringify(map ?? {
    version: 1,
    groups: { core: ["scripts/lib/a.mjs"], schemas: ["schemas/one.schema.json", "schemas/two.schema.json"] },
    targets: { "skills/alpha": ["core", "schemas"] },
  }));
  return repo;
}

test("the repository's skills hold byte-identical copies of shared/", () => {
  const r = syncShared({ check: true });
  assert.deepEqual(r.problems, []);
  assert.deepEqual(r.drift.map((d) => `${d.state} ${d.target}/${d.file}`), []);
  assert.equal(r.ok, true);
});

test("check reports missing copies and writes nothing; sync then copies them", () => {
  const repo = fakeRepo();
  const before = syncShared({ repo, check: true });
  assert.equal(before.ok, false);
  assert.deepEqual(before.drift.map((d) => d.state), ["missing", "missing", "missing"]);
  assert.equal(existsSync(join(repo, "skills/alpha/scripts/lib/a.mjs")), false, "--check must not write");
  const synced = syncShared({ repo });
  assert.equal(synced.written.length, 3);
  assert.equal(readFileSync(join(repo, "skills/alpha/scripts/lib/a.mjs"), "utf8"), "export const a = 1;\n");
  assert.equal(syncShared({ repo, check: true }).ok, true);
});

test("an edit made to a copy is drift, down to a single byte", () => {
  const repo = fakeRepo();
  syncShared({ repo });
  writeFileSync(join(repo, "skills/alpha/scripts/lib/a.mjs"), "export const a = 1; \n");
  const r = syncShared({ repo, check: true });
  assert.equal(r.ok, false);
  assert.deepEqual(r.drift.map((d) => `${d.state} ${d.file}`), ["different scripts/lib/a.mjs"]);
});

test("a schema whose $ref target is not shipped to the same skill is a problem", () => {
  const repo = fakeRepo({ version: 1, groups: { s: ["schemas/one.schema.json"], t: ["schemas/two.schema.json"] }, targets: { "skills/alpha": ["s"], "skills/beta": ["t"] } });
  mkdirSync(join(repo, "skills/beta"), { recursive: true });
  writeFileSync(join(repo, "skills/beta/SKILL.md"), "---\nname: beta\n---\n");
  const { problems } = planSync(repo, loadSyncMap(repo));
  assert.ok(problems.some((p) => p.includes("one.schema.json refers to two.schema.json")), problems.join("\n"));
  assert.equal(syncShared({ repo }).written.length, 0, "nothing is written while the map has problems");
});

test("unknown groups, missing shared files, unsafe paths and unused shared files are problems", () => {
  const repo = fakeRepo({ version: 1, groups: { core: ["scripts/lib/a.mjs", "scripts/lib/missing.mjs", "../outside.mjs"] }, targets: { "skills/alpha": ["core", "nope"], "skills/ghost": ["core"] } });
  const { problems } = planSync(repo, loadSyncMap(repo));
  const text = problems.join("\n");
  assert.match(text, /shared\/scripts\/lib\/missing\.mjs does not exist/);
  assert.match(text, /unsafe path \.\.\/outside\.mjs/);
  assert.match(text, /unknown group nope/);
  assert.match(text, /skills\/ghost has no SKILL\.md/);
  assert.match(text, /shared\/schemas\/one\.schema\.json is not synced to any target/);
});

test("a copy deleted from a skill is detected and restored by sync", () => {
  const repo = fakeRepo();
  syncShared({ repo });
  rmSync(join(repo, "skills/alpha/schemas/two.schema.json"));
  assert.deepEqual(syncShared({ repo, check: true }).drift.map((d) => d.state), ["missing"]);
  syncShared({ repo });
  assert.equal(syncShared({ repo, check: true }).ok, true);
});

test("the real sync map ships template-specific code only to skill-creator", () => {
  const map = loadSyncMap(REPO);
  const all = Object.values(map.groups).flat();
  assert.ok(!all.some((f) => f.includes("scaffold_skill") || f.startsWith("templates/")), "scaffolding and templates stay in skill-creator");
});
