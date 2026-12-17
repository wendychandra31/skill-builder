# Coverage and recommendation rules

The rules `scripts/lib/coverage.mjs` and `scripts/lib/recommend.mjs` apply, written out so that any result can be checked by hand.

## What an installed skill covers

A skill's name, description, manifest discipline, technologies and activation conditions, and its `SKILL.md` headings, are matched against each capability's keywords in `schemas/capability-catalog.json`:

| Distinct keyword matches | Result |
|---|---|
| 0 or 1 | not counted (one shared word is noise) |
| 2 | weak |
| 3 or more, or 2 including a manifest technology | strong |

Skills from the factory itself (`source: factory`) are inventoried but never count as coverage of a project's engineering work.

## The six coverage states

| State | When |
|---|---|
| fully-covered | Verified evidence, and a strong skill that names the project's technology for this capability (or the capability has no specific technology) |
| partially-covered | Verified evidence, but only weak skills, or strong skills for other technologies |
| missing | Verified evidence, or a verified absence such as "no tests", and no skill covers it |
| covered-by-external-tool | The only evidence is tooling (linters, formatters, dependency bots) |
| not-applicable | No evidence at all. The scan summary finding is cited, so the claim can be checked |
| unknown | Only declared or inferred evidence |

**Legacy folding.** When every verified finding for a capability sits in files that also use deprecated technology, the capability joins the legacy-modernization group. A jQuery UI in a legacy PHP application is modernization work, not a frontend skill.

## From gaps to recommendations

1. Collect the capabilities that are missing or partially covered, grouped by responsibility. Tooling groups are never recommended.
2. **Evidence minimum.** A group needs two verified findings, or one when it is security-sensitive or the evidence is an absence. Otherwise it is listed under "considered".
3. **Composition first.** If any installed skill covers any capability in the group, recommend `extend-existing` for the strongest one. Two groups extending the same skill become one recommendation.
4. **Full-stack merge.** When frontend and backend evidence both sit in one component of type `fullstack`, one full-stack recommendation replaces the two.
5. **Testing.** Existing tests are covered inside each specialist when other specialists are recommended. An absence of tests becomes a high-priority testing recommendation.
6. **Overlap check.** Each new name is checked against the inventory with the same overlap rules as skill-creator:
   - a taken name gets a project suffix;
   - an `equivalent` skill turns the recommendation into `extend-existing`;
   - a `partial` overlap is listed as a composition alternative.
7. **Orchestrator.** Only with three or more new specialists and an inferred or verified `calls` relationship between two components. It is always user-invoked and depends on the specialists.
8. **Rejected list.** Names on the project's rejected list are removed and reported as previously rejected. An orchestrator left with fewer than two specialists is removed too.

## Naming

`<prefix>-<suffix>`:

- The suffix comes from the responsibility group (`frontend-engineering`, `api-engineering`, `database-engineering`, `auth-security`, `payments-integration`, `llm-engineering`, `delivery-pipeline`, `platform-infrastructure`, `testing`, `observability`, `legacy-modernization`).
- The prefix is the primary technology for the group. That is the verified technology whose kind ranks first in the group's `namingKinds`, then the one with the most evidence. A detector's `prefix` overrides its id (for example `spring-web` gives `spring-boot`).
- A testing recommendation without a test framework uses the main language.

## Priority, confidence and complexity

| Field | Rule |
|---|---|
| priority | high for security-sensitive groups, missing tests and legacy modernization; medium with 3 or more findings; otherwise low |
| confidence | high with 3 or more verified findings; otherwise medium (an orchestrator is medium only when the cross-component call is confident) |
| complexity | high for security-sensitive groups or 3 or more capabilities; medium for 2; low for 1 |

## Dependency graph

The graph holds the new skills, the installed skills they extend or depend on, and their edges. It is checked with the same function the validator uses on real skills (`check_skill_dependencies.mjs`). Cycles, missing required skills, duplicate names and dependencies on user-invoked skills make it invalid.
