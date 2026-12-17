import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { packageSkill, installGuide } from "../../skills/skill-creator/scripts/package_skill.mjs";
import { readZip, writeZip } from "../../skills/skill-creator/scripts/lib/zip.mjs";
import { freshSkill, edit, tempDir } from "../helpers.mjs";

test("zip round trip preserves names and bytes, and is reproducible", () => {
  const entries = [
    { name: "a/SKILL.md", data: Buffer.from("# A\n".repeat(50)) },
    { name: "a/tiny.txt", data: Buffer.from("x") },
    { name: "a/scripts/run.mjs", data: Buffer.from("console.log(1)\n"), executable: true },
  ];
  const zip = writeZip(entries);
  const back = readZip(zip);
  assert.deepEqual(back.map((e) => e.name), entries.map((e) => e.name));
  back.forEach((e, i) => assert.ok(e.data.equals(entries[i].data)));
  assert.ok(writeZip(entries).equals(zip), "same input gives the same bytes");
});

test("a corrupted archive is rejected", () => {
  const zip = writeZip([{ name: "f.txt", data: Buffer.from("hello world hello world hello world") }]);
  zip[40] ^= 0xff;
  assert.throws(() => readZip(zip));
});

test("packages a valid skill with an audit file and an install guide", async () => {
  const { dir } = freshSkill();
  const out = tempDir();
  const r = await packageSkill(dir, { outDir: out });
  assert.equal(r.ok, true, r.message);
  const zip = readFileSync(join(out, "dockerfile-review-1.0.0.zip"));
  const names = readZip(zip).map((e) => e.name);
  assert.ok(names.includes("dockerfile-review/SKILL.md"));
  assert.ok(names.every((n) => n.startsWith("dockerfile-review/")));
  const audit = JSON.parse(readFileSync(join(out, "dockerfile-review-1.0.0.audit.json"), "utf8"));
  assert.equal(audit.archive.entries, names.length);
  assert.equal(audit.files.length, names.length);
  assert.ok(existsSync(join(out, "dockerfile-review-1.0.0.INSTALL.md")));
});

test("the archive passes the system unzip integrity test when unzip is available", async (t) => {
  const probe = spawnSync("unzip", ["-v"], { encoding: "utf8" });
  if (probe.error || probe.status !== 0) {
    t.skip("unzip is not installed");
    return;
  }
  const { dir } = freshSkill();
  const out = tempDir();
  await packageSkill(dir, { outDir: out });
  const res = spawnSync("unzip", ["-t", join(out, "dockerfile-review-1.0.0.zip")], { encoding: "utf8" });
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.match(res.stdout, /No errors detected/);
});

test("refuses to package a skill that fails validation", async () => {
  const { dir } = freshSkill();
  edit(dir, "SKILL.md", (s) => `${s}\nSee [missing](references/missing.md).\n`);
  const out = tempDir();
  const r = await packageSkill(dir, { outDir: out });
  assert.equal(r.ok, false);
  assert.match(r.message, /broken-reference/);
  assert.equal(existsSync(join(out, "dockerfile-review-1.0.0.zip")), false);
});

test("the install guide states each platform's status and never upgrades it", () => {
  const guide = installGuide("x", "1.0.0", {
    classification: { invocation: "user-invoked" },
    platforms: [{ platform: "claude-code", status: "designed-not-tested" }, { platform: "cursor", status: "unsupported", notes: "needs scripts" }],
  });
  assert.match(guide, /## claude-code\n\nStatus: \*\*designed-not-tested\*\*/);
  assert.match(guide, /## cursor\n\nStatus: \*\*unsupported\*\*/);
  assert.match(guide, /user-invoked/);
  assert.doesNotMatch(guide, /\bverified\b/);
});
