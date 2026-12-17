// Capability coverage: places every catalog capability in exactly one of six states, from the project's
// findings and the inventory's skills, and cites the findings behind each decision.
import { loadCapabilityCatalog } from "./catalog.mjs";
import { loadDetectorCatalog } from "./detectors.mjs";

export const STATES = ["fully-covered", "partially-covered", "missing", "covered-by-external-tool", "not-applicable", "unknown"];

export function computeCoverage(profile, inventory, { profileRef = "project-profile.json", inventoryRef = "inventory.json", catalog = loadCapabilityCatalog(), detectorCatalog = loadDetectorCatalog() } = {}) {
  const byId = new Map(profile.findings.map((f) => [f.id, f]));
  const detectors = new Map(detectorCatalog.detectors.map((d) => [d.id, d]));
  const scanId = profile.findings.find((f) => f.category === "scan").id;
  const legacyFiles = new Set(profile.findings.filter((f) => f.detector && detectors.get(f.detector)?.legacy && f.classification === "verified").map((f) => f.file));
  const techTokens = new Map();
  for (const t of profile.technologies) {
    if (t.status === "declared-only") continue;
    const d = detectors.get(t.id);
    for (const cap of d?.capabilities || []) {
      const set = techTokens.get(cap) || new Set();
      for (const tok of [t.id, t.name.toLowerCase(), d.prefix].filter(Boolean)) set.add(tok);
      techTokens.set(cap, set);
    }
  }
  const coverers = inventory.skills.filter((s) => s.source !== "factory" && !s.flags.includes("invalid"));

  const capabilities = catalog.capabilities.map((cap) => {
    const pc = profile.capabilities.find((c) => c.id === cap.id);
    const absence = profile.findings.filter((f) => f.category === "absence" && (f.capabilities || []).includes(cap.id)).map((f) => f.id);
    const verified = (pc?.evidence || []).filter((id) => byId.get(id)?.classification === "verified");
    const inferred = (pc?.evidence || []).filter((id) => byId.get(id)?.classification !== "verified");
    let group = cap.group;
    if (cap.id !== "legacy-modernization" && verified.length && legacyFiles.size && verified.every((id) => legacyFiles.has(byId.get(id).file))) group = "legacy-modernization";
    const g = catalog.groups[group];
    const tools = verified.filter((id) => detectors.get(byId.get(id).detector)?.externalTool);
    const projectTech = techTokens.get(cap.id) || new Set();
    const covering = coverers
      .map((s) => ({ s, c: s.capabilities.find((x) => x.id === cap.id) }))
      .filter((x) => x.c)
      .map(({ s, c }) => ({ skill: s.name, strength: c.strength, techMatch: projectTech.size === 0 || s.technologies.some((t) => projectTech.has(t)) || c.matched.some((k) => projectTech.has(k)) }));

    const entry = { id: cap.id, name: cap.name, taxonomy: g.taxonomy, discipline: g.discipline, group, coveredBy: [], externalTools: [] };
    const toolList = () => {
      const names = new Map();
      for (const id of tools) {
        const d = detectors.get(byId.get(id).detector);
        names.set(d.name, [...(names.get(d.name) || []), id]);
      }
      return [...names.entries()].map(([name, evidence]) => ({ name, evidence }));
    };
    const withCoverage = () => covering.map(({ skill, strength }) => ({ skill, strength }));

    if (cap.toolOnly) {
      if (tools.length) return { ...entry, state: "covered-by-external-tool", evidence: tools, externalTools: toolList(), explanation: `Handled by tooling (${toolList().map((t) => t.name).join(", ")}); tooling is not a skill gap.` };
      return { ...entry, state: "not-applicable", evidence: [scanId], explanation: "No configuration for this kind of tool was found; the factory does not recommend skills for tool setup." };
    }
    if (absence.length && !verified.length) {
      const strong = covering.filter((c) => c.strength === "strong");
      if (strong.length) return { ...entry, state: "fully-covered", evidence: absence, coveredBy: withCoverage(), explanation: `The project has no ${cap.name.toLowerCase()} yet, and ${strong.map((c) => c.skill).join(", ")} covers how to add them.` };
      if (covering.length) return { ...entry, state: "partially-covered", evidence: absence, coveredBy: withCoverage(), explanation: `The project has no ${cap.name.toLowerCase()}; ${covering.map((c) => c.skill).join(", ")} touches the subject only weakly.` };
      return { ...entry, state: "missing", evidence: absence, explanation: `${byId.get(absence[0]).description}, and no installed skill covers adding them.` };
    }
    if (!verified.length && !inferred.length) {
      return { ...entry, state: "not-applicable", evidence: [scanId], explanation: `No detector found evidence of ${cap.name.toLowerCase()} in the scanned files.` };
    }
    if (!verified.length) {
      return { ...entry, state: "unknown", evidence: inferred, coveredBy: withCoverage(), explanation: "Only declared in a package manifest; no source import or configuration shows it is used, so whether the project needs this capability is unknown." };
    }
    if (tools.length === verified.length) {
      return { ...entry, state: "covered-by-external-tool", evidence: verified, externalTools: toolList(), explanation: `Evidence comes only from tooling (${toolList().map((t) => t.name).join(", ")}).` };
    }
    const full = covering.filter((c) => c.strength === "strong" && c.techMatch);
    if (full.length) return { ...entry, state: "fully-covered", evidence: verified, coveredBy: withCoverage(), explanation: `${full.map((c) => c.skill).join(", ")} covers ${cap.name.toLowerCase()} for the technologies this project uses.` };
    if (covering.length) {
      const why = covering.map((c) => `${c.skill} (${c.strength}${c.techMatch ? "" : ", other technologies"})`).join(", ");
      return { ...entry, state: "partially-covered", evidence: verified, coveredBy: withCoverage(), explanation: `Installed skills touch ${cap.name.toLowerCase()} but not fully: ${why}.` };
    }
    return { ...entry, state: "missing", evidence: verified, explanation: `The project uses ${cap.name.toLowerCase()} (verified) and no installed skill covers it.` };
  });

  const summary = Object.fromEntries(STATES.map((s) => [s, capabilities.filter((c) => c.state === s).length]));
  return { schemaVersion: "1.0", kind: "coverage-report", project: { name: profile.target.name }, profileRef, inventoryRef, capabilities, summary };
}
