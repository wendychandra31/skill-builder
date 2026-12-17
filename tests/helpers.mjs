import { cpSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const SKILL_CREATOR = join(REPO, "skills", "skill-creator");
export const SCRIPTS = join(SKILL_CREATOR, "scripts");
export const FIXTURES = join(REPO, "tests", "fixtures");

export function tempDir(prefix = "asf-test-") {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function edit(dir, rel, fn) {
  const p = join(dir, rel);
  writeFileSync(p, fn(existsSync(p) ? readFileSync(p, "utf8") : ""));
}

export function editJson(dir, rel, fn) {
  edit(dir, rel, (s) => `${JSON.stringify(fn(JSON.parse(s)), null, 2)}\n`);
}

// Copies the valid fixture skill into root/<name> and renames it. Returns the new skill directory.
export function addSkill(root, name, { invocation = "model-invoked", responsibility = "specialist", dependencies = [], calls = [] } = {}) {
  const dir = join(root, name);
  cpSync(join(FIXTURES, "valid-skill", "dockerfile-review"), dir, { recursive: true });
  edit(dir, "SKILL.md", (s) => {
    let out = s.replace("name: dockerfile-review", `name: ${name}`);
    if (invocation === "user-invoked") {
      out = out.replace(/^description: .*$/m, 'description: "Review a Dockerfile and propose edits for size, cache use and security."\ndisable-model-invocation: true');
    }
    if (calls.length) out = out.replace("## Security", `${calls.map((c) => `Call the Skill tool with "${c}".`).join("\n")}\n\n## Security`);
    return out;
  });
  if (invocation === "user-invoked") edit(dir, "agents/openai.yaml", (s) => `${s}policy:\n  allow_implicit_invocation: false\n`);
  editJson(dir, "skill-manifest.json", (m) => {
    m.name = name;
    m.classification = { invocation, responsibility };
    if (invocation === "user-invoked") m.description = "Review a Dockerfile and propose edits for size, cache use and security.";
    m.dependencies = dependencies;
    return m;
  });
  return dir;
}

// A fresh copy of the valid fixture in its own temporary root.
export function freshSkill(name = "dockerfile-review", options) {
  const root = tempDir();
  return { root, dir: addSkill(root, name, options) };
}

export const codes = (findings) => findings.map((f) => f.code);

// Plays the agent's part after scaffolding: fills a skeleton with real content borrowed from the valid fixture,
// keeping the skeleton's name, description, classification, dependencies and generation (traceability) fields.
export function authorSkeleton(dir) {
  const fixture = join(FIXTURES, "valid-skill", "dockerfile-review");
  const skeleton = JSON.parse(readFileSync(join(dir, "skill-manifest.json"), "utf8"));
  const skeletonMd = readFileSync(join(dir, "SKILL.md"), "utf8");
  const frontmatter = skeletonMd.split("\n---")[0];
  const body = readFileSync(join(fixture, "SKILL.md"), "utf8").replace(/^---[\s\S]*?\n---/, "");
  const calls = skeleton.dependencies.map((d) => `Call the Skill tool with "${d.name}" when its responsibility comes up.`).join("\n");
  writeFileSync(join(dir, "SKILL.md"), `${frontmatter}\n---${calls ? body.replace("## Security", `${calls}\n\n## Security`) : body}`);
  writeFileSync(join(dir, "tests", "evaluation-scenarios.md"), readFileSync(join(fixture, "tests", "evaluation-scenarios.md"), "utf8"));
  const base = JSON.parse(readFileSync(join(fixture, "skill-manifest.json"), "utf8"));
  const manifest = {
    ...base,
    name: skeleton.name,
    version: skeleton.version,
    description: skeleton.description,
    category: skeleton.category,
    classification: skeleton.classification,
    dependencies: skeleton.dependencies,
    platforms: skeleton.platforms,
    generation: skeleton.generation,
  };
  writeFileSync(join(dir, "skill-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}
