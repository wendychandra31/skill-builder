// Reconstructs an architecture report from a project profile. Facts cite verified findings only; relationships
// are "verified" only when a file states them directly (an import, a compose dependency, a CI path reference);
// anything joined by reasoning is "inferred", and gaps are listed as unknowns.

const DATA_KINDS = { database: "reads-writes", cache: "caches-in", "message-broker": "publishes-to" };
const SERVICE_KINDS = new Set(["payments", "ai"]);
const IMAGE_TO_TECH = [
  [/^(postgres|postgis\/postgis|pgvector\/pgvector)\b/, "postgresql"],
  [/^(mysql|mariadb)\b/, "mysql"],
  [/^redis\b/, "redis"],
  [/^mongo\b/, "mongodb"],
  [/^qdrant\/qdrant\b/, "qdrant"],
];
const DEPLOY_KINDS = new Set(["orchestration", "infrastructure", "cloud"]);

// Minimal reader for docker compose service blocks: build context, image and depends_on per service.
export function parseCompose(text) {
  const services = {};
  let inServices = false;
  let current = null;
  let inDepends = false;
  for (const raw of text.split(/\r?\n/)) {
    if (/^\s*#/.test(raw) || !raw.trim()) continue;
    const indent = raw.match(/^ */)[0].length;
    const line = raw.trim();
    if (indent === 0) {
      inServices = line === "services:";
      current = null;
      continue;
    }
    if (!inServices) continue;
    const svc = indent === 2 && line.match(/^([\w.-]+):\s*$/);
    if (svc) {
      current = services[svc[1]] = { build: null, image: null, dependsOn: [] };
      inDepends = false;
      continue;
    }
    if (!current) continue;
    let m;
    if ((m = line.match(/^build:\s*["']?([^"'\s]+)["']?\s*$/))) current.build = m[1];
    else if ((m = line.match(/^context:\s*["']?([^"'\s]+)["']?\s*$/))) current.build = m[1];
    else if ((m = line.match(/^image:\s*["']?([^"'\s]+)["']?/))) current.image = m[1];
    else if ((m = line.match(/^depends_on:\s*\[([^\]]*)\]/))) current.dependsOn.push(...m[1].split(",").map((s) => s.trim().replace(/["']/g, "")).filter(Boolean));
    else if (/^depends_on:\s*$/.test(line)) inDepends = true;
    else if (inDepends && (m = line.match(/^-\s*["']?([\w.-]+)["']?\s*$/))) current.dependsOn.push(m[1]);
    else if (inDepends && (m = line.match(/^([\w.-]+):\s*$/)) && indent >= 6) current.dependsOn.push(m[1]);
    else if (indent <= 4) inDepends = false;
  }
  return services;
}

const normPath = (p) => p.replace(/^\.\//, "").replace(/\/$/, "") || ".";

export function reconstructArchitecture(profile, ctx) {
  const findingById = new Map(profile.findings.map((f) => [f.id, f]));
  const verifiedOnly = (ids) => [...new Set(ids)].filter((id) => findingById.get(id)?.classification === "verified");
  const components = profile.components;
  const techById = new Map(profile.technologies.map((t) => [t.id, t]));
  const owner = (file) => {
    let best = null;
    for (const c of components) if (c.path === "." || file === c.path || file.startsWith(`${c.path}/`)) if (!best || best.path === "." || c.path.length > best.path.length) best = c;
    return best;
  };
  const relationships = [];
  const addRel = (r) => {
    const existing = relationships.find((x) => x.from === r.from && x.to === r.to && x.type === r.type);
    if (existing) {
      existing.evidence = [...new Set([...existing.evidence, ...r.evidence])];
      if (r.classification === "verified") existing.classification = "verified";
      return;
    }
    relationships.push(r);
  };
  const facts = [];
  const inferences = [];
  const unknowns = [];

  for (const c of components) {
    const names = c.technologies.map((id) => techById.get(id)?.name || id);
    facts.push({ statement: `${c.name} (${c.path}) is a ${c.type} component${names.length ? ` using ${names.join(", ")}` : ""}${c.languages.length ? `, written in ${c.languages.join(", ")}` : ""}.`, evidence: verifiedOnly(c.evidence) });
  }
  const routesByComp = new Map();
  for (const r of ctx.routes.filter((x) => x.fid)) {
    const c = owner(r.file);
    if (!c) continue;
    routesByComp.set(c.id, [...(routesByComp.get(c.id) || []), r]);
  }
  for (const [cid, rs] of routesByComp) {
    const c = components.find((x) => x.id === cid);
    facts.push({ statement: `${c.name} defines ${rs.length} HTTP route(s), for example ${rs[0].method} ${rs[0].path}.`, evidence: rs.slice(0, 5).map((r) => r.fid) });
  }
  for (const e of ctx.entryFindings) facts.push({ statement: findingById.get(e.fid).description.replace(/^./, (s) => s.toUpperCase()) + ".", evidence: [e.fid] });
  const tests = profile.technologies.filter((t) => t.status !== "declared-only" && ctx.techInternal.get(t.id).detector.capabilities.some((c) => c === "automated-testing" || c === "end-to-end-testing"));
  if (tests.length) facts.push({ statement: `Automated tests exist: ${tests.map((t) => `${t.name} (${ctx.techInternal.get(t.id).fileCount} file(s))`).join(", ")}.`, evidence: verifiedOnly(tests.flatMap((t) => t.evidence)) });
  if (ctx.absenceId) facts.push({ statement: findingById.get(ctx.absenceId).description + ".", evidence: [ctx.absenceId] });

  // Data stores and external services used from code.
  for (const t of profile.technologies) {
    const info = ctx.techInternal.get(t.id);
    const type = DATA_KINDS[info.detector.kind] || (SERVICE_KINDS.has(info.detector.kind) ? "integrates-with" : null);
    if (!type) continue;
    const importIds = info.ids.imports;
    for (const fid of importIds) {
      const c = owner(findingById.get(fid).file);
      if (!c) continue;
      addRel({ from: c.id, to: t.id, type, classification: "verified", confidence: "high", evidence: [fid], explanation: `${c.name} imports ${t.name} in its source code.` });
    }
    if (!importIds.length && info.ids.files.length && DATA_KINDS[info.detector.kind]) {
      const ownerComps = [...new Set(info.ids.files.map((fid) => owner(findingById.get(fid).file)).filter(Boolean))];
      for (const c of ownerComps) addRel({ from: c.id, to: t.id, type, classification: "inferred", confidence: "medium", evidence: info.ids.files, explanation: `${t.name} is configured for ${c.name}, but no driver import was found, so the connection is inferred from configuration.` });
    }
  }

  // Container images.
  const docker = ctx.techInternal.get("docker");
  if (docker) {
    for (const fid of docker.ids.files) {
      const f = findingById.get(fid);
      if (!/(^|\/)Dockerfile/.test(f.file)) continue;
      const c = owner(f.file);
      if (c) addRel({ from: c.id, to: "docker", type: "packaged-by", classification: "verified", confidence: "high", evidence: [fid], explanation: `${c.name} has its own Dockerfile (${f.file}).` });
    }
  }

  // Compose dependencies between services.
  for (const cf of ctx.composeFiles) {
    const fid = docker?.ids.files.find((id) => findingById.get(id).file === cf.file) || docker?.ids.files[0];
    if (!fid) continue;
    const services = parseCompose(cf.text);
    const base = cf.file.includes("/") ? cf.file.slice(0, cf.file.lastIndexOf("/")) : ".";
    const target = (svcName) => {
      const s = services[svcName];
      if (!s) return null;
      if (s.build) {
        const p = normPath(base === "." ? s.build : `${base}/${s.build}`);
        return components.find((c) => c.path === p)?.id || null;
      }
      if (s.image) return IMAGE_TO_TECH.find(([re]) => re.test(s.image))?.[1] || null;
      return null;
    };
    for (const [name, s] of Object.entries(services)) {
      const from = target(name);
      if (!from || !from.startsWith("C-")) continue;
      for (const dep of s.dependsOn) {
        const to = target(dep);
        if (to && to !== from) addRel({ from, to, type: "depends-on", classification: "verified", confidence: "high", evidence: [fid], explanation: `${cf.file} declares service "${name}" depends_on "${dep}".` });
      }
    }
  }

  // CI pipelines and the components they build.
  for (const ci of ctx.ciFiles) {
    const ciTech = ["github-actions", "gitlab-ci", "jenkins", "circleci", "azure-pipelines"].find((id) => ctx.techInternal.get(id)?.hits.files.some((h) => h.file === ci.file));
    if (!ciTech) continue;
    const fid = ctx.techInternal.get(ciTech).ids.files.find((id) => findingById.get(id).file === ci.file);
    if (!fid) continue;
    const named = components.filter((c) => c.path !== "." && new RegExp(`(^|[\\s"'=:/])\\.?/?${c.path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(/|\\b)`, "m").test(ci.text));
    for (const c of named) {
      const type = c.type === "infrastructure" ? "deployed-by" : "built-and-tested-by";
      addRel({ from: c.id, to: ciTech, type, classification: "verified", confidence: "high", evidence: [fid], explanation: `${ci.file} refers to ${c.path}.` });
    }
    // A pipeline that builds without naming a path builds the root component, if there is one.
    const rootApp = components.find((c) => c.path === "." && c.type !== "infrastructure");
    const builds = /\b(npm|pnpm|yarn)\s+(ci|install|run|test)|\bmvnw?\b|\bgradlew?\b|\bpip install|\bpytest\b|\bgo (build|test)|\bdocker build\b/.test(ci.text);
    if (rootApp && builds && !named.some((c) => c.id === rootApp.id)) addRel({ from: rootApp.id, to: ciTech, type: "built-and-tested-by", classification: "inferred", confidence: "medium", evidence: [fid], explanation: `${ci.file} runs build or test commands without naming a component path; they presumably run at the repository root, which is ${rootApp.name}.` });
    else if (!named.length && !rootApp && components.length === 1) addRel({ from: components[0].id, to: ciTech, type: "built-and-tested-by", classification: "inferred", confidence: "medium", evidence: [fid], explanation: `${ci.file} names no component path; with a single component it presumably builds that one.` });
  }

  // Kubernetes deployments whose image names a component.
  const k8s = ctx.techInternal.get("kubernetes");
  for (const img of ctx.k8sImages) {
    const fid = k8s?.ids.files.find((id) => findingById.get(id).file === img.file);
    if (!fid) continue;
    const repo = img.image.split("/").pop().split(":")[0];
    const c = components.find((x) => x.path !== "." && (repo === x.name || repo.endsWith(`-${x.name}`) || repo.startsWith(`${x.name}-`))) || (components.filter((x) => x.type !== "infrastructure").length === 1 ? components.find((x) => x.type !== "infrastructure") : null);
    if (c) addRel({ from: c.id, to: "kubernetes", type: "deployed-by", classification: "inferred", confidence: repo === c.name ? "medium" : "low", evidence: [fid], explanation: `${img.file} deploys image ${img.image}; matching it to ${c.name} by name is an inference.` });
  }

  // Client code calling server routes in another component.
  const callsByComp = new Map();
  for (const call of ctx.clientCalls.filter((x) => x.fid)) {
    const c = owner(call.file);
    if (c) callsByComp.set(c.id, [...(callsByComp.get(c.id) || []), call]);
  }
  const strip = (p) => p.replace(/[:{<[].*$/, "").replace(/\/$/, "");
  for (const [fromId, calls] of callsByComp) {
    for (const [toId, rs] of routesByComp) {
      if (toId === fromId) continue;
      const matched = calls.filter((call) => rs.some((r) => strip(r.path) && call.path.startsWith(strip(r.path))));
      const used = matched.length ? matched : calls;
      const routeIds = rs.filter((r) => used.some((call) => strip(r.path) && call.path.startsWith(strip(r.path)))).map((r) => r.fid);
      addRel({
        from: fromId,
        to: toId,
        type: "calls",
        classification: "inferred",
        confidence: matched.length ? "high" : "low",
        evidence: [...new Set([...used.slice(0, 3).map((x) => x.fid), ...(routeIds.length ? routeIds : rs.slice(0, 1).map((r) => r.fid))])],
        explanation: matched.length
          ? `Client calls such as ${matched[0].path} match routes this component defines; the server that answers at runtime depends on deployment configuration.`
          : "Client code calls /api paths and this component serves HTTP routes, but no path matched exactly.",
      });
    }
  }

  // Declared but unused technologies are inferences about the build, never facts.
  for (const t of profile.technologies.filter((x) => x.status === "declared-only")) {
    inferences.push({ statement: `${t.name} is declared but no source file imports it and no configuration was found; it may be unused, transitive, or used only at build time.`, basis: t.evidence, confidence: "low", source: "analyzer" });
  }
  for (const r of relationships.filter((x) => x.classification === "inferred")) {
    inferences.push({ statement: r.explanation, basis: r.evidence, confidence: r.confidence, source: "analyzer" });
  }

  const has = (cap) => profile.capabilities.some((c) => c.id === cap && c.classification === "verified");
  const kinds = new Set(profile.technologies.filter((t) => t.status !== "declared-only").map((t) => ctx.techInternal.get(t.id).detector.kind));
  if (![...kinds].some((k) => DEPLOY_KINDS.has(k))) unknowns.push({ topic: "deployment target", reason: "No orchestration, infrastructure-as-code or cloud configuration was found, so where the system runs is unknown." });
  if ((has("rest-api") || has("graphql-api")) && !has("authentication-authorization")) unknowns.push({ topic: "endpoint protection", reason: "The project serves HTTP routes, but no authentication or authorization library or configuration was found; whether routes are protected is unknown." });
  if ((has("relational-database") || has("nosql-database")) && !has("database-migrations")) unknowns.push({ topic: "database schema evolution", reason: "A database is used, but no migration tool or migration files were found, so how the schema changes is unknown." });
  if (profile.unrecognized.extensions.length) unknowns.push({ topic: "files in unrecognized formats", reason: `No detector covers ${profile.unrecognized.extensions.map((e) => `${e.extension} (${e.files})`).join(", ")}; their role is unknown.` });
  if (profile.unrecognized.dependencies.length) unknowns.push({ topic: "unrecognized dependencies", reason: `${profile.unrecognized.dependencies.length} declared dependencies have no detector; their purpose was not assessed.` });
  if (profile.stats.truncated || profile.stats.skipped.oversized || profile.stats.skipped.depth) unknowns.push({ topic: "skipped content", reason: `Some files were not read (limit reached: ${profile.stats.truncated}; oversized: ${profile.stats.skipped.oversized}; too deep: ${profile.stats.skipped.depth}).` });
  if (ctx.sourceFiles === 0) unknowns.push({ topic: "application code", reason: "No source files in a recognized language were found." });

  return {
    schemaVersion: "1.0",
    kind: "architecture-report",
    project: { name: profile.target.name },
    profileRef: "project-profile.json",
    components: components.map(({ id, name, type, path, technologies, evidence }) => ({ id, name, type, path, technologies, evidence })),
    relationships,
    facts: facts.filter((f) => f.evidence.length),
    inferences,
    unknowns,
  };
}
