# Discovery based on evidence and responsibilities, not technology names

Status: accepted (2026-12-17, owner approval of the Phase 1 proposal).

A dependency listed in `package.json` does not prove that a project uses it. Recommending one skill per detected technology is the "technology explosion" anti-pattern that skill-creator already names. Project analysis must say what it actually saw, and recommendations must follow responsibilities.

Decision:

- **Findings.** Every finding has an id, category, description, source, file and line range when available, confidence, classification (`verified`, `inferred` or `unknown`) and an explanation (`evidence.schema.json`).
- **Detectors are data, not code paths.** They live in a catalog (`schemas/detector-catalog.json`), which can be extended with a user-supplied catalog. A technology is:
  - `used` (verified) when source code imports or annotates it;
  - `configured` (verified) when a configuration file for it exists;
  - `declared-only` (inferred, low confidence) when only a package manifest lists it.
- **Unknown stays unknown.** Unrecognised file types and dependencies are listed as unrecognised, never guessed.
- **Capabilities and disciplines** come from a capability catalog mapped to the existing IT taxonomy (categories A–J, unchanged). Technologies are evidence for capabilities; they are not skills.
- **Coverage** uses six states:
  - `fully-covered`;
  - `partially-covered`;
  - `missing`;
  - `covered-by-external-tool` (for example a linter configuration);
  - `not-applicable` (no evidence at all);
  - `unknown` (only declared or inferred evidence).

  Every state cites findings. The earlier "redundant" and "needs improvement" labels become flags on inventory entries instead of coverage states.
- **Recommendations.** A recommendation needs a gap backed by verified evidence. It must also fail the composition check: if existing skills already cover the responsibility, the result is "extend existing" or nothing. Capabilities are grouped by responsibility, so one skill covers a group, not one technology.
- **Orchestrators.** One is proposed only when three or more new specialists are recommended *and* the architecture report shows a `calls` relationship between two components, so features cross component boundaries and a fixed order between specialists is worth enforcing. It is always user-invoked, because a model-invoked orchestrator needs a justification no evidence can supply.
- **Rejections.** A per-project rejected list stops a rejected recommendation from being proposed again.
- **Repository checkouts.** A copy of a skills repository found under a skills folder is reported once as a checkout. Its skills are not counted as duplicates.

Alternatives considered:

- **Keyword matching on dependency lists.** Fast, but wrong whenever a dependency is unused or transitive.
- **Leaving every judgement to the agent.** Not reproducible and not testable.

Consequences:

- Detector coverage is limited to the catalog. Anything else is reported as `unknown`, which can mean fewer recommendations than an agent's guess would give.
- The agent can add labelled inferences to the architecture report. They never become facts.

Migration: `find_existing_skills.mjs` moves into the shared library and is reused for overlap checks on every recommendation.
