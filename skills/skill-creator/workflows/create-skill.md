# Create a skill: worked procedure

The phase-by-phase procedure behind the SKILL.md workflow, with the files each phase produces and the commands it runs. Paths assume you are in the repository root and that this skill lives at `<skill-dir>`.

## Contents

- [Files produced](#files-produced)
- [Phase 1: requirement record](#phase-1-requirement-record)
- [Phases 2-5: classify, discover, design, research](#phases-2-5-classify-discover-design-research)
- [Phase 6: generation plan and approval](#phase-6-generation-plan-and-approval)
- [Phases 7-10: generate, validate, evaluate, package](#phases-7-10-generate-validate-evaluate-package)
- [Final report](#final-report)

## Files produced

| File | Phase | Validated by |
|---|---|---|
| `<output-dir>/.plans/<name>.requirement.json` | 1 | `node <skill-dir>/scripts/validate_json.mjs requirement <file>` |
| `<output-dir>/.plans/<name>.plan.json` | 6 | `node <skill-dir>/scripts/validate_json.mjs plan <file>` |
| `<output-dir>/<name>/` | 7 | `node <skill-dir>/scripts/validate_skill.mjs <output-dir>/<name>` |
| `<output-dir>/.audit/generation-log.jsonl` | 7 | appended by `scaffold_skill.mjs` |
| `dist/<name>-<version>.zip`, `.audit.json`, `.INSTALL.md` | 10 | written and verified by `package_skill.mjs` |

## Phase 1: requirement record

Fill every required field of `schemas/skill-requirement.schema.json`. Example for "Create a Git workflow specialist skill for software developers":

```json
{
  "schemaVersion": "1.0",
  "request": "Create a Git workflow specialist skill for software developers.",
  "skillName": "git-workflow",
  "purpose": "Guide day-to-day Git work: branching, commits, history rewriting, integration and recovery, safely.",
  "expertise": { "discipline": "Version control", "taxonomy": "software-development", "level": "practitioner", "technologies": ["git"] },
  "targetUsers": ["software developers"],
  "platforms": ["agent-skills-generic"],
  "classification": { "invocation": "model-invoked", "responsibility": "specialist", "rationale": "Git questions arise mid-task; the agent should load the rules without being asked." },
  "workflows": ["start work on a branch", "write commits", "update a branch", "recover lost work"],
  "inputs": ["the user's Git goal", "repository state from git status and git log"],
  "outputs": ["commands with their effect explained", "a recovery path for every history rewrite"],
  "constraints": ["no destructive command without a guard"],
  "assumptions": [{ "assumption": "The team uses a shared remote named origin", "confirmed": false, "materiallyAffectsResult": false }],
  "openQuestions": [],
  "scopeCheck": { "inItScope": true, "reason": "Version control is part of software development." }
}
```

**When to ask.** Ask only about assumptions marked `materiallyAffectsResult: true`: name, classification, platforms, scope boundary, or a technology version the rules depend on. Put all questions in one round and attach a recommended answer to each. Record everything else as an unconfirmed assumption and confirm it in the plan.

## Phases 2-5: classify, discover, design, research

1. Classify with `references/invocation-and-composition.md` and copy the result into the plan.
2. Discover:

   ```bash
   node <skill-dir>/scripts/find_existing_skills.mjs --name git-workflow --keywords git,branching,commits,rebase --json
   ```

   Exit code 3 means a skill with the same name exists. Copy every candidate into `plan.existingSkills` with its decision and reason.
3. Design with `workflows/design-skill-architecture.md`.
4. Research with `workflows/research-expertise.md`; sources go into the manifest's `research.sources` once the skill exists.

## Phase 6: generation plan and approval

Write the plan (`schemas/generation-plan.schema.json`) with `approval.approved: false` and validate it. Then show the user this summary and wait:

```text
Proposed skill: git-workflow (model-invoked specialist, practitioner)
Location: generated/skills/git-workflow/  (nothing exists there)
Existing skills: none overlapping in skills/, generated/skills/, ~/.claude/skills
Files: SKILL.md, references/history-rewriting.md, tests/evaluation-scenarios.md, skill-manifest.json, agents/openai.yaml
Platforms: agent-skills-generic (designed, not tested)
Research: git manual pages for push, rebase, bisect, revert, reflog, hooks
Approve?
```

On approval, set `approved: true`, `approvedBy` (who approved, as the user identified themselves or "user"), and `approvedAt` (ISO time). Then scaffold:

```bash
node <skill-dir>/scripts/scaffold_skill.mjs --plan generated/skills/.plans/git-workflow.plan.json
```

## Phases 7-10: generate, validate, evaluate, package

1. Replace every `{{...}}` placeholder in the skeleton. Write the planned supporting files. Add research sources and covered technologies to the manifest.
2. Validate, fix, repeat (at most three rounds):

   ```bash
   node <skill-dir>/scripts/validate_skill.mjs generated/skills/git-workflow --record
   ```

3. Check that `tests/evaluation-scenarios.md` has at least three complete scenarios, and that `evaluation.scenarios` in the manifest matches the count.
4. Package:

   ```bash
   node <skill-dir>/scripts/package_skill.mjs generated/skills/git-workflow --out dist
   ```

## Final report

Use this shape. Fill every line from this session's output; write "not run" where a step did not happen.

```markdown
## Skill created: <name> <version>

**What it does:** <one sentence>
**Classification:** <invocation> <responsibility>, <expertise level>
**Location:** <path>  (audit: <output-dir>/.audit/generation-log.jsonl)

### Decisions
- Existing skills: <candidate -> decision, or "none found in <locations>">
- Architecture: <single skill / split / orchestrate existing, and why>
- Research: <n sources, accessed <date>, or "not needed because ...">

### Files
<tree of the skill folder>

### Validation (validate_skill.mjs, <timestamp>)
- Result: <PASSED/FAILED>; verdict <verdict>; score <score or "incomplete, automated part N/100">
- Critical failures: <none or list>
- Warnings: <count, with the ones that matter>

### Evaluation
- Scenarios defined: <n> (<types>)
- Runs: <recorded runs, or "not run: needs a fresh agent session with the skill installed">

### Platforms
<platform: status, with evidence or "designed, not tested">

### Package
<zip path, sha256, install guide path, or "not packaged because ...">

### Limitations and next steps
<honest list, including any review the user must do>
```
