// Runs every structural, content, security and dependency check on one skill, once.
import { dirname } from "node:path";
import { checkFrontmatter } from "../validate_frontmatter.mjs";
import { checkReferences } from "../check_skill_references.mjs";
import { checkManifest } from "../validate_manifest.mjs";
import { checkDependencies, loadCatalog } from "../check_skill_dependencies.mjs";
import { checkSecurity } from "./security.mjs";
import { loadSkill } from "./skill.mjs";
import { checkEvaluationSuite } from "./suite.mjs";
import { checkDescriptionDrift } from "./drift.mjs";

// options.roots: extra skill roots for dependency and duplicate-name checks (the skill's parent is always included).
// options.external: treat a missing manifest as a warning (for skills the factory did not generate).
export async function collectFindings(skillDir, options = {}) {
  const skill = loadSkill(skillDir);
  const findings = [...checkFrontmatter(skill, { external: options.external })];
  if (skill.files.includes("SKILL.md")) {
    findings.push(...checkReferences(skill));
    findings.push(...(await checkManifest(skill, { requireManifest: !options.external })));
    findings.push(...checkSecurity(skill));
    findings.push(...(await checkEvaluationSuite(skill)));
    findings.push(...checkDescriptionDrift(skill));
    const roots = [dirname(skill.dir), ...(options.roots || [])];
    const catalog = loadCatalog(roots);
    if (!catalog.some((s) => s.dir === skill.dir)) catalog.push(skill);
    const name = skill.manifest?.name || skill.frontmatter?.name || skill.dirName;
    findings.push(...checkDependencies(catalog, { focus: [name], base: options.base }));
  }
  return { skill, findings };
}
