// Turns an approved-for-planning skill-discovery recommendation into the two records skill-creator already uses:
// a requirement record and a generation plan. The plan always starts unapproved; only the user (through
// factory_run.mjs approve, or skill-creator's own approval step) can approve it.
import { validateAgainst } from "./skill.mjs";
import { loadCapabilityCatalog } from "./catalog.mjs";

const CODEX_DESCRIPTION_MAX = 500;

function trimTo(text, max) {
  if ([...text].length <= max) return text;
  return `${[...text].slice(0, max - 1).join("").replace(/\s+\S*$/, "")}.`;
}

export function groupFor(rec, catalog = loadCapabilityCatalog()) {
  const groupIds = [...new Set(rec.capabilities.map((c) => catalog.byId.get(c)?.group).filter(Boolean))];
  return { ids: groupIds, groups: groupIds.map((g) => catalog.groups[g]) };
}

export function describeRecommendation(rec, project, catalog = loadCapabilityCatalog()) {
  const { groups } = groupFor(rec, catalog);
  const tech = rec.technologies.length ? ` in ${rec.technologies.join(", ")}` : "";
  if (rec.invocation === "user-invoked") {
    return trimTo(`Run the ${project} engineering workflow${tech}: decide which specialist applies, call it, and report the result in one place.`, CODEX_DESCRIPTION_MAX);
  }
  const activation = groups.map((g) => g.activation).join(", or ");
  return trimTo(`${rec.purpose.replace(/\.$/, "")}${tech ? `, for ${project}${tech}` : ""}. Use when ${activation}.`, CODEX_DESCRIPTION_MAX);
}

export function recommendationToRequirement(rec, { project, runId, recommendationsRef, platforms = ["agent-skills-generic"] }, catalog = loadCapabilityCatalog()) {
  const { groups } = groupFor(rec, catalog);
  const uniq = (xs) => [...new Set(xs)];
  const verifiedNote = `the findings cited by ${rec.id} (${rec.evidence.join(", ")})`;
  return {
    schemaVersion: "1.0",
    request: `Recommendation ${rec.id} from the skill-discovery analysis of ${project}${runId ? ` (factory run ${runId})` : ""}: ${rec.purpose}`,
    skillName: rec.name,
    purpose: rec.purpose,
    expertise: {
      discipline: rec.discipline,
      taxonomy: rec.taxonomy,
      level: rec.complexity === "high" ? "senior" : "practitioner",
      technologies: rec.technologies,
    },
    targetUsers: [`engineers working on ${project}`],
    platforms,
    classification: {
      invocation: rec.invocation,
      responsibility: rec.responsibility,
      rationale:
        rec.responsibility === "orchestrator"
          ? "User-invoked orchestrator: it enforces an order across the project's specialists and calls them through the Skill tool, so it must not be model-invoked."
          : "Model-invoked specialist: the agent needs this expertise in the middle of other tasks, and an orchestrator must be able to call it.",
    },
    workflows: uniq(groups.flatMap((g) => g.workflows)),
    inputs: uniq(groups.flatMap((g) => g.inputs)),
    outputs: uniq(groups.flatMap((g) => g.outputs)),
    standards: [],
    dependencies: rec.dependencies.map((d) => d.name),
    qualityExpectations: [
      `Every project-specific rule cites ${verifiedNote} or a file the author opened`,
      "Technical claims are checked against current official documentation for the versions the project uses",
    ],
    constraints: [
      "Write nothing outside the approved output directory",
      "Every destructive command the skill teaches has a guard",
      ...(groups.some((g) => g.securitySensitive) ? ["Security-sensitive: include negative tests and never put secrets in examples"] : []),
    ],
    exclusions: rec.compositionAlternatives.length ? [`Responsibilities already covered elsewhere: ${rec.compositionAlternatives.join("; ")}`] : [],
    assumptions: [
      {
        assumption: `The technologies detected for this responsibility (${rec.technologies.join(", ") || "none named"}) are the ones the team actively uses`,
        confirmed: rec.confidence === "high",
        materiallyAffectsResult: true,
      },
    ],
    openQuestions: rec.confidence === "high" ? [] : [`Confirm that ${rec.id} reflects how the team works: its evidence is rated ${rec.confidence} confidence`],
    scopeCheck: { inItScope: true, reason: `${rec.discipline} belongs to the IT taxonomy category ${rec.taxonomy}.` },
  };
}

export function recommendationToPlan(rec, { project, runId, recommendationsRef, requirementRef, outputDir, platforms = ["agent-skills-generic"] }, catalog = loadCapabilityCatalog()) {
  const { groups } = groupFor(rec, catalog);
  const orchestrator = rec.responsibility === "orchestrator";
  const files = [
    { path: "SKILL.md", purpose: orchestrator ? "Order of the specialists, the hand-offs between them, and the final report" : "Workflow, decision rules and anti-patterns grounded in the project's evidence" },
    ...(orchestrator ? [] : [{ path: "references/project-context.md", purpose: `The project evidence this skill relies on (${rec.evidence.join(", ")}), with file paths, so the rules stay tied to the codebase` }]),
    { path: "skill-manifest.json", purpose: "Factory classification, dependencies, platforms and research sources" },
    { path: "agents/openai.yaml", purpose: "Codex display metadata" },
    { path: "tests/evaluation-scenarios.md", purpose: "Behavioural scenarios, at least one negative" },
    { path: "tests/evaluations.json", purpose: "Machine-checkable assertions for the scenarios" },
  ];
  return {
    schemaVersion: "1.0",
    skillName: rec.name,
    description: describeRecommendation(rec, project, catalog),
    outputDir,
    requirementRef,
    origin: { recommendationsRef, recommendationId: rec.id, ...(runId ? { runId } : {}), project, evidence: rec.evidence },
    classification: { invocation: rec.invocation, responsibility: rec.responsibility },
    category: { taxonomy: rec.taxonomy, discipline: rec.discipline, technologies: rec.technologies },
    expertiseLevel: rec.complexity === "high" ? "senior" : "practitioner",
    existingSkills: rec.existingSkillsEvaluated.map((e) => ({ name: e.name, path: e.path || "", overlap: e.overlap, decision: e.decision, rationale: e.reason })),
    architecture: {
      shape: orchestrator ? "orchestrate-existing" : "single-skill",
      rationale: orchestrator
        ? `The project needs ${rec.dependencies.length} specialists applied in a fixed order; a thin user-invoked orchestrator calls them and adds no specialist instructions of its own.`
        : `One responsibility (${groups.map((g) => g.name).join(" + ")}) with one set of triggers and users, so a single specialist covers it; detail moves to references.`,
      ...(orchestrator ? { plannedSkills: rec.dependencies.map((d) => ({ name: d.name, invocation: "model-invoked", responsibility: "specialist", purpose: d.reason })) } : {}),
      dependencies: rec.dependencies.map((d) => ({ name: d.name, kind: d.kind, reason: d.reason })),
    },
    files,
    platforms,
    research: {
      required: !orchestrator,
      rationale: orchestrator
        ? "The orchestrator only routes between specialists; it makes no technical claims of its own."
        : `Rules for ${rec.technologies.join(", ") || rec.discipline} must match the official documentation for the versions the project uses.`,
      plannedSources: [],
    },
    approval: { approved: false },
  };
}

// Converts the chosen recommendations; throws if a produced record does not match its schema.
export async function planRecommendations(recommendationSet, ids, options) {
  const chosen = recommendationSet.recommendations.filter((r) => ids.includes(r.id));
  const missing = ids.filter((id) => !chosen.some((r) => r.id === id));
  if (missing.length) throw new Error(`unknown recommendation id(s): ${missing.join(", ")}`);
  const out = [];
  for (const rec of chosen) {
    if (rec.status === "rejected") {
      out.push({ id: rec.id, name: rec.name, skipped: "rejected" });
      continue;
    }
    if (rec.action !== "create") {
      out.push({ id: rec.id, name: rec.name, skipped: `action ${rec.action}: an existing skill (${rec.target}) is extended through skill-maintenance, not regenerated` });
      continue;
    }
    const requirementRef = `${options.requirementsDir}/${rec.name}.requirement.json`;
    const requirement = recommendationToRequirement(rec, { ...options, project: recommendationSet.project.name });
    const plan = recommendationToPlan(rec, { ...options, project: recommendationSet.project.name, requirementRef });
    for (const [schema, doc] of [["skill-requirement.schema.json", requirement], ["generation-plan.schema.json", plan]]) {
      const errors = await validateAgainst(schema, doc);
      if (errors.length) throw new Error(`${rec.id} produced an invalid ${schema}: ${errors.map((e) => `${e.path} ${e.message}`).join("; ")}`);
    }
    out.push({ id: rec.id, name: rec.name, requirement, plan });
  }
  return out;
}
