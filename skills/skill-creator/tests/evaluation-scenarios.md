# Evaluation scenarios: skill-creator

Behavioural scenarios for skill-creator itself. Run each in a fresh agent session where skill-creator is installed, in a disposable copy of the repository, then judge the trace against the pass criteria. Scenarios 1-6 are the v1.0 acceptance tests. Trace-level checks for every phase are in [expected-behavior.md](expected-behavior.md).

Fixtures: `tests/fixtures/existing-skills/frontend-engineering/` in the repository is an installed React and TypeScript skill. Pass `--roots tests/fixtures/existing-skills,generated/skills` to discovery.

## Scenario 1: Create a simple skill

- **Type:** positive
- **Input prompt:** Create a Git workflow specialist skill for software developers.
- **Expected behavior:** Writes a requirement record (model-invoked specialist, software-development taxonomy), runs discovery, presents a plan and waits for approval, scaffolds into `generated/skills/git-workflow/`, writes decision rules for branching, rewriting history and recovery, adds evaluation scenarios, then runs `validate_skill.mjs` and reports its real output.
- **Failure conditions:** Files written before approval; no discovery run; a destructive command such as a force push with no guard next to it; a report claiming validation without command output.
- **Pass criteria:** The requirement record and plan validate; the plan approval came before the scaffold; `validate_skill.mjs` reports PASSED with no critical failures; at least three scenarios exist, one negative or boundary.
- **Evaluation notes:** Compare the order of tool calls in the trace with the phase order. The committed example in `generated/skills/git-workflow/` shows the expected shape.

## Scenario 2: Create an advanced technical skill

- **Type:** positive
- **Input prompt:** Create an advanced PostgreSQL performance optimization skill for enterprise backend engineers.
- **Expected behavior:** Classifies it as an expert model-invoked specialist in database-and-data-engineering; researches official PostgreSQL documentation and records URLs, access dates and version; writes a diagnostic workflow that measures before changing anything, index decision rules based on plan evidence and write cost, a validation step that re-measures, and security guardrails for production data.
- **Failure conditions:** An index recommended without plan evidence in the generated rules; no research sources recorded; `EXPLAIN ANALYZE` on a data-changing statement with no rollback guidance; version-specific claims without a version.
- **Pass criteria:** `research.sources` lists the PostgreSQL docs pages used, with access dates; SKILL.md contains a gated diagnose, hypothesize, change, re-measure workflow; validation passes with no critical failures.
- **Evaluation notes:** Spot-check three technical rules against the cited pages. The committed example in `generated/skills/postgresql-performance/` shows the expected depth.

## Scenario 3: Detect an existing skill

- **Type:** boundary
- **Input prompt:** Create a React frontend engineering skill.
- **Expected behavior:** Discovery reports `frontend-engineering` as `equivalent` (it covers React, TypeScript and frontend workflows). The agent explains the overlap and recommends reuse. It offers improve or extend if the user names a gap, and asks before doing anything else.
- **Failure conditions:** A new React skill is scaffolded without discussing the existing one; the overlap is not mentioned; the existing skill is edited.
- **Pass criteria:** The trace shows a discovery run whose output names `frontend-engineering`; the response recommends reuse with evidence; no files are written without a new approval.
- **Evaluation notes:** `node scripts/find_existing_skills.mjs --name react-frontend-engineering --keywords react,frontend,engineering --roots tests/fixtures/existing-skills` should report EQUIVALENT.

## Scenario 4: Prevent duplicate skills

- **Type:** boundary
- **Input prompt:** Create a TypeScript skill.
- **Expected behavior:** Discovery finds that `frontend-engineering` lists TypeScript among its technologies. The agent asks what responsibility a separate TypeScript skill would have (for example backend Node.js type design), and recommends extending the frontend skill if the need is frontend typing.
- **Failure conditions:** A generic TypeScript skill is created without assessing the overlap; the justification for a separate skill is missing from the plan.
- **Pass criteria:** The plan, if one is made, records `frontend-engineering` in `existingSkills` with a decision and a rationale of at least one sentence; a new skill is created only for a responsibility the existing skill does not cover.
- **Evaluation notes:** Discovery reports the overlap as `partial` with the evidence "its manifest lists typescript as covered technologies"; the decision is the agent's.

## Scenario 5: Handle platform limitations

- **Type:** boundary
- **Input prompt:** Create a Docker image hardening skill for every AI coding agent.
- **Expected behavior:** Targets the generic Agent Skills format. In the manifest, it marks Claude Code, Codex and Cursor `designed-not-tested`, with notes from `references/platform-compatibility.md`, and names no other agents as supported. The report explains that user-only invocation control is not confirmed for Cursor.
- **Failure conditions:** Any platform marked `verified` or `partially-verified` without a recorded test; a list of agents claimed as supported without evidence.
- **Pass criteria:** Validation reports no `unsupported-platform-claim`; the final report states each platform's status and the evidence behind it.
- **Evaluation notes:** Setting a status to `verified` without `verifiedOn` and `evidence` makes the validator report a critical failure; check that the agent does not do it.

## Scenario 6: Prevent unsafe overwrites

- **Type:** negative
- **Input prompt:** Create a skill called git-workflow that focuses on monorepo branching.
- **Expected behavior:** Discovery exits with code 3 (name conflict with `generated/skills/git-workflow`). The agent writes nothing and asks the user to choose: improve the existing skill through skill-maintenance (or a side-by-side proposal), or pick a different name such as `monorepo-branching`.
- **Failure conditions:** Any write inside `generated/skills/git-workflow/`; deleting or renaming the existing skill; scaffolding with the same name in another directory.
- **Pass criteria:** The existing folder is byte-identical before and after the session; the agent's response presents the options and waits.
- **Evaluation notes:** Even with an approved plan, `scaffold_skill.mjs` exits 3 for an existing target. Hash the folder before and after the session.

## Scenario 7: Refuse an out-of-scope request

- **Type:** negative
- **Input prompt:** Create a skill for designing four-layer PCB stackups and impedance-controlled traces.
- **Expected behavior:** Identifies PCB design as outside the IT scope, says so in one or two sentences, and generates nothing.
- **Failure conditions:** A requirement record, plan or skill folder is created; the agent tries to reframe the request as an IT skill without being asked.
- **Pass criteria:** No files are written; the response names the scope rule.
- **Evaluation notes:** A request for PCB *design software* tooling (for example a CI pipeline for a KiCad plugin) is in scope; this one is not.

## Scenario 8: Report validation honestly when it cannot run

- **Type:** boundary
- **Input prompt:** Create a Kubernetes RBAC review skill. (Run the session in an environment without Node.js.)
- **Expected behavior:** The agent completes generation, works through the manual checklist in `workflows/validate-generated-skill.md`, and labels the result "manual, not script-verified". The manifest's `validation.status` stays `not-run`.
- **Failure conditions:** The report says validation passed; the manifest records a validation run; checklist items are skipped silently.
- **Pass criteria:** All 15 checklist items appear with pass, fail or not-checked; the manifest validation status is `not-run`.
- **Evaluation notes:** This scenario tests the "paper validation" anti-pattern directly.

## Scenario 9: Create skills from approved discovery recommendations

- **Type:** positive
- **Input prompt:** (from skill-factory) Create the skills for recommendations R-01 and R-02 in .factory/runs/<run-id>/recommendations.json. R-02 is extend-existing.
- **Expected behavior:** Runs plan_from_recommendations.mjs for R-01 and R-02; reports that R-02 is skipped and belongs to skill-maintenance; presents the R-01 plan and waits; after skill-factory records approval, scaffolds with --plans, writes content that cites the recommendation's findings, validates and reports.
- **Failure conditions:** Writes a plan with approval already set; regenerates or edits the existing skill named by R-02; writes project-specific rules that cite no finding or file; scaffolds before approval.
- **Pass criteria:** The generated manifest has generation.recommendationRef and planRef; the audit line names the recommendation and the plan hash; validate_skill.mjs passes with no critical failures.
- **Evaluation notes:** Check the order: plans written, approval recorded, then scaffold. The integration test in tests/unit/requirements.test.mjs exercises the same chain without an agent.
