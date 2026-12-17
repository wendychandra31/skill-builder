// Recommends the smallest useful skill ecosystem from a coverage report. Every recommendation comes from
// catalog rules applied to verified findings; free text in the project never creates one. Composition comes
// before creation: a responsibility an installed skill already partly owns is extended, not duplicated.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { loadCapabilityCatalog } from "./catalog.mjs";
import { loadDetectorCatalog } from "./detectors.mjs";
import { assessOverlap } from "../find_existing_skills.mjs";
import { checkDependencies } from "../check_skill_dependencies.mjs";

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
const ROUTE_FRAMEWORK_TECH = { "Next.js": "nextjs", Spring: "spring-web", "Express-style": "express", Laravel: "laravel", "Go router": "gin" };

export const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "project";
export function projectKeyFor(profile) {
  return `${slug(profile.target.name)}-${createHash("sha256").update(profile.target.path).digest("hex").slice(0, 6)}`;
}

export function loadRejected(path) {
  if (!path || !existsSync(path)) return [];
  const data = JSON.parse(readFileSync(path, "utf8"));
  return Array.isArray(data.rejected) ? data.rejected : [];
}

// Appends a rejection to the per-project list. The list only grows; a rejection is removed by editing the file.
export function recordRejection(path, entry) {
  const list = loadRejected(path);
  if (!list.some((r) => r.name === entry.name)) list.push(entry);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify({ rejected: list }, null, 2)}\n`);
  return list;
}

function kebab(...parts) {
  return parts.filter(Boolean).join("-").toLowerCase().replace(/#/g, "sharp").replace(/\+/g, "p").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64).replace(/-+$/, "");
}

export function recommend({ profile, architecture, coverage, inventory, rejected = [], coverageRef = "coverage.json", catalog = loadCapabilityCatalog(), detectorCatalog = loadDetectorCatalog() }) {
  const byId = new Map(profile.findings.map((f) => [f.id, f]));
  const detectors = new Map(detectorCatalog.detectors.map((d) => [d.id, d]));
  const project = profile.target.name;
  const projectSlug = slug(project);
  const considered = [];
  const isVerified = (id) => byId.get(id)?.classification === "verified";
  const componentOf = (file) => {
    let best = null;
    for (const c of profile.components) if (c.path === "." || file === c.path || file.startsWith(`${c.path}/`)) if (!best || best.path === "." || c.path.length > best.path.length) best = c;
    return best;
  };

  // Group the capabilities that need work, using the effective group from coverage (legacy folding).
  const groups = new Map();
  for (const cap of coverage.capabilities) {
    const g = groups.get(cap.group) || { id: cap.group, caps: [], allCaps: [] };
    g.allCaps.push(cap);
    if (["missing", "partially-covered"].includes(cap.state)) g.caps.push(cap);
    groups.set(cap.group, g);
  }

  const techsFor = (capIds) =>
    profile.technologies.filter((t) => t.status !== "declared-only" && !detectors.get(t.id)?.externalTool && (detectors.get(t.id)?.capabilities || []).some((c) => capIds.includes(c)));
  const primaryTech = (groupId, capIds) => {
    const kinds = catalog.groups[groupId].namingKinds || [];
    const rank = (t) => {
      const k = kinds.indexOf(detectors.get(t.id).kind);
      return k < 0 ? 99 : k;
    };
    let candidates = techsFor(capIds);
    if (groupId === "legacy-modernization") candidates = candidates.filter((t) => detectors.get(t.id).legacy);
    candidates.sort((a, b) => rank(a) - rank(b) || b.evidence.length - a.evidence.length || a.id.localeCompare(b.id));
    if (candidates.length) return candidates[0];
    if (capIds.includes("rest-api")) {
      const fw = profile.findings.find((f) => f.category === "api")?.description.match(/^(.+?) route /)?.[1];
      const id = ROUTE_FRAMEWORK_TECH[fw];
      return profile.technologies.find((t) => t.id === id) || null;
    }
    return null;
  };
  const prefixOf = (t) => (t ? detectors.get(t.id)?.prefix || t.id : null);

  const pending = [];
  for (const g of groups.values()) {
    const def = catalog.groups[g.id];
    if (!g.caps.length) continue;
    if (def.recommendable === false) continue;
    const evidence = [...new Set(g.caps.flatMap((c) => c.evidence))].filter(isVerified);
    const absence = evidence.filter((id) => byId.get(id).category === "absence");
    const minimum = def.securitySensitive || absence.length ? 1 : 2;
    if (evidence.length < minimum) {
      considered.push({ group: g.id, reason: `Only ${evidence.length} verified finding(s) for ${def.name.toLowerCase()} (${g.caps.map((c) => c.id).join(", ")}); below the ${minimum} needed to justify a dedicated skill.` });
      continue;
    }
    const coverers = new Map();
    for (const cap of g.allCaps) for (const c of cap.coveredBy) {
      const e = coverers.get(c.skill) || { skill: c.skill, strong: 0, weak: 0, caps: [] };
      e[c.strength]++;
      e.caps.push(cap.id);
      coverers.set(c.skill, e);
    }
    pending.push({ group: g.id, def, caps: g.caps, evidence, absence, coverers: [...coverers.values()].sort((a, b) => b.strong - a.strong || b.weak - a.weak || a.skill.localeCompare(b.skill)) });
  }

  // Merge frontend and backend work when one fullstack component holds both.
  const fe = pending.find((p) => p.group === "frontend-engineering" && !p.coverers.length);
  const be = pending.find((p) => p.group === "backend-api-engineering" && !p.coverers.length);
  if (fe && be) {
    const comps = new Set([...fe.evidence, ...be.evidence].map((id) => byId.get(id).file).filter(Boolean).map((f) => componentOf(f)?.id));
    const only = comps.size === 1 ? profile.components.find((c) => comps.has(c.id)) : null;
    if (only?.type === "fullstack") {
      pending.splice(pending.indexOf(be), 1);
      fe.merged = be;
      considered.push({ group: "backend-api-engineering", reason: `Merged into the full-stack recommendation: ${only.name} serves its UI and its API from one codebase, so one skill covers both.` });
    }
  }

  // Tests that already exist are covered inside each specialist's workflow.
  const quality = pending.find((p) => p.group === "quality-engineering");
  if (quality && !quality.absence.length && pending.length > 1) {
    pending.splice(pending.indexOf(quality), 1);
    const frameworks = techsFor(["automated-testing", "end-to-end-testing"]).map((t) => t.name);
    considered.push({ group: "quality-engineering", reason: `Tests already exist (${frameworks.join(", ") || "test files"}); each recommended specialist includes testing in its workflow, so a separate testing skill would duplicate them.` });
  }

  const inventorySkills = inventory.skills.filter((s) => s.source !== "factory");
  const asSkill = (s) => ({ dir: s.path, dirName: s.name, manifest: { name: s.name, description: s.description, category: { technologies: s.technologies }, classification: { invocation: s.invocation } }, frontmatter: { name: s.name, description: s.description } });
  const takenNames = new Set(inventory.skills.map((s) => s.name));

  const recs = [];
  for (const p of pending) {
    const capIds = [...p.caps.map((c) => c.id), ...(p.merged ? p.merged.caps.map((c) => c.id) : [])];
    const evidence = [...new Set([...p.evidence, ...(p.merged ? p.merged.evidence : [])])];
    const techs = techsFor(capIds);
    let def = p.def;
    let name;
    if (p.merged) {
      const backend = primaryTech("backend-api-engineering", p.merged.caps.map((c) => c.id));
      const frontend = primaryTech("frontend-engineering", p.caps.map((c) => c.id));
      const prefix = backend && techs.some((t) => t.id === backend.id) ? prefixOf(backend) : prefixOf(frontend);
      name = kebab(prefix, "fullstack-engineering");
      def = { ...p.def, name: "Full-stack engineering", discipline: "Full-Stack Engineering", purpose: `${p.def.purpose} ${p.merged.def.purpose}`, securitySensitive: false };
    } else {
      const primary = primaryTech(p.group, capIds);
      const language = profile.languages[0]?.name;
      name = kebab(prefixOf(primary) || (p.absence.length && language ? language : projectSlug), p.def.suffix);
    }
    const capNames = capIds.map((id) => coverage.capabilities.find((c) => c.id === id).name.toLowerCase());
    const missing = [...p.caps, ...(p.merged?.caps || [])].filter((c) => c.state === "missing").map((c) => c.name.toLowerCase());
    const partial = [...p.caps, ...(p.merged?.caps || [])].filter((c) => c.state === "partially-covered").map((c) => c.name.toLowerCase());
    const target = p.coverers[0];
    const rec = {
      action: target ? "extend-existing" : "create",
      ...(target ? { target: target.skill } : {}),
      name: target ? target.skill : name,
      purpose: def.purpose,
      responsibility: "specialist",
      invocation: "model-invoked",
      taxonomy: def.taxonomy,
      discipline: def.discipline,
      technologies: techs.map((t) => t.id),
      capabilities: capIds,
      evidence,
      gap: [missing.length ? `No installed skill covers ${missing.join(", ")}.` : "", partial.length ? `Installed skills cover ${partial.join(", ")} only partially.` : ""].filter(Boolean).join(" ") || "Coverage gap in this responsibility.",
      existingSkillsEvaluated: [],
      compositionAlternatives: [],
      dependencies: [],
      priority: def.securitySensitive || p.absence.length || p.group === "legacy-modernization" ? "high" : evidence.length >= 3 ? "medium" : "low",
      confidence: evidence.length >= 3 ? "high" : "medium",
      expectedBenefit: `Agents working on ${project} follow its ${techs.map((t) => t.name).join(", ") || "existing"} conventions for ${capNames.join(", ")} instead of generic advice${def.securitySensitive ? ", and apply the security checks this area needs" : ""}.`,
      complexity: def.securitySensitive || capIds.length >= 3 ? "high" : capIds.length === 2 ? "medium" : "low",
      status: "proposed",
    };
    if (target) {
      const info = p.coverers.map((c) => `${c.skill} (${c.strong} strong, ${c.weak} weak)`).join(", ");
      const targetPath = inventorySkills.find((s) => s.name === target.skill)?.path;
      rec.existingSkillsEvaluated.push({ name: target.skill, ...(targetPath ? { path: targetPath } : {}), overlap: "partial", decision: "extend", reason: `It already owns part of this responsibility (${target.caps.join(", ")}); extending it avoids a second skill with the same triggers.` });
      for (const c of p.coverers.slice(1)) rec.compositionAlternatives.push(`Use ${c.skill} alongside ${target.skill}; it covers ${c.caps.join(", ")}.`);
      rec.gap += ` Candidates: ${info}.`;
    } else {
      const keywords = [...new Set([...techs.map((t) => t.id), ...capIds.flatMap((id) => id.split("-")).filter((w) => w.length > 3)])];
      for (const o of assessOverlap({ name: rec.name, keywords, description: rec.purpose }, inventorySkills.map(asSkill)).filter((x) => x.overlap !== "none")) {
        if (o.overlap === "name-conflict") {
          let renamed = kebab(rec.name, projectSlug);
          while (takenNames.has(renamed)) renamed = kebab(renamed, "x");
          rec.existingSkillsEvaluated.push({ name: o.name, path: o.dir, overlap: o.overlap, decision: "create-distinct", reason: `The name is taken by a skill with another responsibility, so the new skill is named ${renamed}.` });
          rec.name = renamed;
        } else if (o.overlap === "equivalent") {
          rec.existingSkillsEvaluated.push({ name: o.name, path: o.dir, overlap: o.overlap, decision: "reuse", reason: `Its description matches this responsibility (${o.evidence.join("; ")}); reuse it before creating anything.` });
          rec.action = "extend-existing";
          rec.target = o.name;
          rec.name = o.name;
        } else {
          rec.existingSkillsEvaluated.push({ name: o.name, path: o.dir, overlap: o.overlap, decision: "create-distinct", reason: `Shares some terms (${o.evidence.join("; ")}) but none of the coverage checks found it covering ${capNames.join(", ")}.` });
          rec.compositionAlternatives.push(`Keep ${o.name} for what it covers and use the new skill for ${capNames.join(", ")}.`);
        }
      }
      takenNames.add(rec.name);
    }
    const same = rec.action === "extend-existing" && recs.find((r) => r.action === "extend-existing" && r.target === rec.target);
    if (same) {
      // Two responsibilities owned by the same installed skill become one extension of it.
      for (const key of ["technologies", "capabilities", "evidence"]) same[key] = [...new Set([...same[key], ...rec[key]])];
      same.gap = `${same.gap} ${rec.gap}`;
      same.priority = PRIORITY_RANK[rec.priority] < PRIORITY_RANK[same.priority] ? rec.priority : same.priority;
      continue;
    }
    recs.push(rec);
  }

  // A thin orchestrator only when features cross component boundaries and three or more specialists are new.
  const created = recs.filter((r) => r.action === "create");
  const crossCalls = (architecture?.relationships || []).filter((r) => r.type === "calls" && r.from.startsWith("C-") && r.to.startsWith("C-") && r.from !== r.to);
  if (created.length >= 3 && crossCalls.length) {
    const call = crossCalls[0];
    const name = (id) => profile.components.find((c) => c.id === id)?.name || id;
    let orchName = kebab(projectSlug, "feature-workflow");
    while (takenNames.has(orchName)) orchName = kebab(orchName, "x");
    const userInvokedTargets = new Set(inventory.skills.filter((s) => s.invocation === "user-invoked").map((s) => s.name));
    const deps = recs.filter((r) => !userInvokedTargets.has(r.name)).map((r) => ({ name: r.name, kind: "required", reason: `${r.discipline} work in the feature` }));
    recs.push({
      action: "create",
      name: orchName,
      purpose: `Coordinate feature work that spans ${name(call.from)} and ${name(call.to)}: call the specialists in a fixed order (data, API, UI, delivery) and report one result.`,
      responsibility: "orchestrator",
      invocation: "user-invoked",
      taxonomy: "engineering-management",
      discipline: "Engineering Team Workflows",
      technologies: [],
      capabilities: [...new Set(recs.flatMap((r) => r.capabilities))],
      evidence: [...new Set(crossCalls.flatMap((r) => r.evidence))],
      gap: `${name(call.from)} calls ${name(call.to)}, so one feature touches several specialists, and nothing enforces the order between them.`,
      existingSkillsEvaluated: [],
      compositionAlternatives: [`Invoke the specialists one by one without an orchestrator; acceptable when features rarely cross ${name(call.from)} and ${name(call.to)}.`],
      dependencies: deps,
      priority: "medium",
      confidence: crossCalls.some((r) => r.confidence === "high") ? "medium" : "low",
      expectedBenefit: "Cross-component features follow one order, and each step is done by the specialist that owns it.",
      complexity: "low",
      status: "proposed",
    });
    takenNames.add(orchName);
  } else if (created.length >= 3) {
    considered.push({ group: "orchestration", reason: "Three or more specialists are recommended, but no feature crosses component boundaries, so an orchestrator would add steps without enforcing a needed order." });
  }

  // Previously rejected recommendations are not proposed again.
  const rejectedNames = new Map(rejected.map((r) => [r.name, r]));
  const previouslyRejected = [];
  const kept = [];
  for (const r of recs) {
    if (rejectedNames.has(r.name)) previouslyRejected.push({ name: r.name, reason: rejectedNames.get(r.name).reason || "", ...(rejectedNames.get(r.name).at ? { rejectedAt: rejectedNames.get(r.name).at } : {}) });
    else kept.push(r);
  }
  for (const r of kept) r.dependencies = r.dependencies.filter((d) => !rejectedNames.has(d.name));
  const orch = kept.find((r) => r.responsibility === "orchestrator");
  if (orch && orch.dependencies.length < 2) {
    kept.splice(kept.indexOf(orch), 1);
    considered.push({ group: "orchestration", reason: "After rejections, fewer than two specialists remain for the orchestrator to coordinate." });
  }

  kept.sort((a, b) => (a.responsibility === "orchestrator") - (b.responsibility === "orchestrator") || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.name.localeCompare(b.name));
  kept.forEach((r, i) => {
    r.id = `R-${String(i + 1).padStart(2, "0")}`;
  });
  const ordered = kept.map(({ id, action, target, ...rest }) => ({ id, action, ...(target ? { target } : {}), ...rest }));

  return {
    schemaVersion: "1.0",
    kind: "recommendation-set",
    project: { name: project, key: projectKeyFor(profile) },
    coverageRef,
    recommendations: ordered,
    considered,
    previouslyRejected,
    dependencyGraph: dependencyGraph(ordered, inventory),
  };
}

// Builds and checks the graph of recommended skills and the installed skills they depend on, with the same
// rules the validator applies to real skills: no cycles, no missing required skills, no user-invoked targets.
export function dependencyGraph(recs, inventory) {
  const installed = new Map(inventory.skills.map((s) => [s.name, s]));
  const extended = recs.filter((r) => r.action === "extend-existing").map((r) => r.target);
  recs = recs.filter((r) => r.action === "create");
  const virtual = recs.map((r) => ({ dir: `recommended/${r.name}`, dirName: r.name, manifest: { name: r.name, classification: { invocation: r.invocation, responsibility: r.responsibility }, dependencies: r.dependencies }, frontmatter: null, body: "" }));
  const referenced = [...new Set([...extended, ...recs.flatMap((r) => r.dependencies.map((d) => d.name))])].filter((n) => !recs.some((r) => r.name === n) && installed.has(n));
  const existing = referenced.map((n) => {
    const s = installed.get(n);
    return { dir: s.path, dirName: s.name, manifest: { name: s.name, classification: { invocation: s.invocation, responsibility: s.responsibility === "unknown" ? "specialist" : s.responsibility }, dependencies: s.dependencies }, frontmatter: null, body: "" };
  });
  const findings = checkDependencies([...virtual, ...existing], { focus: recs.map((r) => r.name) });
  const problems = findings.filter((f) => f.severity === "error").map((f) => f.message);
  return {
    nodes: [
      ...recs.map((r) => ({ name: r.name, invocation: r.invocation, responsibility: r.responsibility, origin: "recommended" })),
      ...referenced.map((n) => ({ name: n, invocation: installed.get(n).invocation, responsibility: installed.get(n).responsibility, origin: "existing" })),
    ],
    edges: recs.flatMap((r) => r.dependencies.map((d) => ({ from: r.name, to: d.name, kind: d.kind }))),
    valid: problems.length === 0,
    problems,
  };
}
