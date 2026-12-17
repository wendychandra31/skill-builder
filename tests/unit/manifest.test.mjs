import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { checkManifest } from "../../skills/skill-creator/scripts/validate_manifest.mjs";
import { loadSkill, validateAgainst } from "../../skills/skill-creator/scripts/lib/skill.mjs";
import { freshSkill, editJson, codes, REPO } from "../helpers.mjs";

const errorCodes = async (dir, opts) => codes((await checkManifest(loadSkill(dir), opts)).filter((f) => f.severity === "error"));

test("the valid fixture manifest passes", async () => {
  const { dir } = freshSkill();
  assert.deepEqual(await errorCodes(dir), []);
});

test("a missing manifest is an error for factory skills and a warning for external ones", async () => {
  const { dir } = freshSkill();
  rmSync(join(dir, "skill-manifest.json"));
  assert.deepEqual(await errorCodes(dir), ["manifest-invalid"]);
  const all = await checkManifest(loadSkill(dir), { requireManifest: false });
  assert.deepEqual(codes(all), ["manifest-missing"]);
});

test("a platform marked verified without evidence is an unsupported claim", async () => {
  const { dir } = freshSkill();
  editJson(dir, "skill-manifest.json", (m) => ({ ...m, platforms: [{ platform: "cursor", status: "verified" }] }));
  assert.ok((await errorCodes(dir)).includes("unsupported-platform-claim"));
});

test("an evaluation marked passed without recorded runs is an unsupported claim", async () => {
  const { dir } = freshSkill();
  editJson(dir, "skill-manifest.json", (m) => ({ ...m, evaluation: { status: "passed", scenarios: 3 } }));
  assert.ok((await errorCodes(dir)).includes("unsupported-evaluation-claim"));
});

test("required research without sources is reported", async () => {
  const { dir } = freshSkill();
  editJson(dir, "skill-manifest.json", (m) => ({ ...m, research: { required: true, sources: [] } }));
  assert.ok((await errorCodes(dir)).includes("missing-research-sources"));
});

test("a model-invoked orchestrator needs a justification", async () => {
  const { dir } = freshSkill();
  editJson(dir, "skill-manifest.json", (m) => ({ ...m, classification: { invocation: "model-invoked", responsibility: "orchestrator" } }));
  assert.ok((await errorCodes(dir)).includes("manifest-invalid"));
});

test("an optional dependency needs a fallback", async () => {
  const { dir } = freshSkill();
  editJson(dir, "skill-manifest.json", (m) => ({ ...m, dependencies: [{ name: "x-skill", kind: "optional", reason: "helps sometimes" }] }));
  assert.ok((await errorCodes(dir)).includes("manifest-invalid"));
});

test("a validation status other than not-run needs a run time and validator version", async () => {
  const { dir } = freshSkill();
  editJson(dir, "skill-manifest.json", (m) => ({ ...m, validation: { status: "passed" } }));
  assert.ok((await errorCodes(dir)).includes("manifest-invalid"));
});

test("a scenario count that does not match the file is a warning", async () => {
  const { dir } = freshSkill();
  editJson(dir, "skill-manifest.json", (m) => ({ ...m, evaluation: { status: "defined", scenarios: 9 } }));
  assert.ok(codes(await checkManifest(loadSkill(dir))).includes("scenario-count-drift"));
});

test("the committed requirement records and plans validate against their schemas", async () => {
  for (const name of ["git-workflow", "postgresql-performance"]) {
    const plans = join(REPO, "generated", "skills", ".plans");
    const req = JSON.parse(readFileSync(join(plans, `${name}.requirement.json`), "utf8"));
    const plan = JSON.parse(readFileSync(join(plans, `${name}.plan.json`), "utf8"));
    assert.deepEqual(await validateAgainst("skill-requirement.schema.json", req), [], `${name} requirement`);
    assert.deepEqual(await validateAgainst("generation-plan.schema.json", plan), [], `${name} plan`);
  }
});

test("an approved plan must say who approved it and when", async () => {
  const plan = JSON.parse(readFileSync(join(REPO, "generated", "skills", ".plans", "git-workflow.plan.json"), "utf8"));
  plan.approval = { approved: true };
  const errors = await validateAgainst("generation-plan.schema.json", plan);
  assert.ok(errors.some((e) => /approvedBy/.test(e.message)));
});
