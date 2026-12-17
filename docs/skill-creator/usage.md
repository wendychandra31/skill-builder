# Using skill-creator

## Install

Choose one route. None has been tested on the platform yet (see [Platform status](#platform-status)).

| Agent | How |
|---|---|
| Claude Code (plugin) | From the repository root: `/plugin marketplace add <path-or-git-url-of-this-repo>`, then `/plugin install agent-skills-factory@agent-skills-factory`. Invoke as `/agent-skills-factory:skill-creator`. |
| Claude Code (standalone) | Copy `skills/skill-creator/` to `.claude/skills/skill-creator/` (project) or `~/.claude/skills/skill-creator/` (personal). |
| Codex | Copy `skills/skill-creator/` to `.agents/skills/skill-creator/` or `~/.agents/skills/skill-creator/`. Codex bundles its own `skill-creator`; rename your copy (folder and `name`) if both appear. |
| Cursor | Copy to `.cursor/skills/skill-creator/` (location reported by search results; Cursor's documentation could not be read). |
| ZIP | `npm run package` builds `dist/skill-creator-1.0.0.zip`; unzip it into your agent's skills folder. |

The bundled scripts need Node.js 22 or later.

### Name collision

Anthropic publishes a skill named `skill-creator`, and Codex bundles one too. On this development machine, an Anthropic `skill-creator` is synced into `~/.claude/skills`. When two skills share a name, the agent decides which one runs. Use the plugin namespace on Claude Code, or rename your copy elsewhere.

## Invoke

skill-creator is model-invoked: describe the skill you want, and the agent loads it.

```text
Create a senior-level Kubernetes RBAC review skill for platform engineers.
Create a React frontend architecture skill with detailed workflows, testing standards and code review procedures.
Create an API security skill for our backend team, for Claude Code and Codex.
```

Expect, in order: a short requirement summary (with questions only if something material is missing), discovery results, a generation plan to approve, the generated skill, validation output, and a final report.

## Run the scripts yourself

All commands run from the repository root.

```bash
# Is there already a skill like this?
node skills/skill-creator/scripts/find_existing_skills.mjs --name api-security --keywords api,security,authentication

# Check a requirement record or a plan
node skills/skill-creator/scripts/validate_json.mjs plan generated/skills/.plans/api-security.plan.json

# Create the skeleton from an approved plan
node skills/skill-creator/scripts/scaffold_skill.mjs --plan generated/skills/.plans/api-security.plan.json

# Validate (and record the result in the manifest)
node skills/skill-creator/scripts/validate_skill.mjs generated/skills/api-security --record

# Validate a skill the factory did not generate (no manifest needed)
node skills/skill-creator/scripts/validate_skill.mjs ~/.claude/skills/some-skill --external

# Package
node skills/skill-creator/scripts/package_skill.mjs generated/skills/api-security --out dist

# From skill-discovery recommendations: requirement records and unapproved plans
node skills/skill-creator/scripts/plan_from_recommendations.mjs --recommendations <run>/recommendations.json --ids R-01,R-02 --out <run>

# Scaffold every approved plan in a folder (unapproved ones are refused one by one)
node skills/skill-creator/scripts/scaffold_skill.mjs --plans <run>/plans
```

Exit codes: `0` success; `1` check failed; `2` usage error; `3` name or path conflict (nothing written); `4` plan not approved; `5` output outside the repository.

Repository shortcuts: `npm run validate` (every skill), `npm test` (all tests), `npm run package` (every factory skill), `npm run check` (sync check, registry check, validate, test). Through skill-factory, skill-creator is driven by a recorded run; see [Mode A](../guides/mode-a-create-a-skill.md).

## Platform status

| Platform | Status | Basis |
|---|---|---|
| Agent Skills (generic) | designed, not tested | Frontmatter passes this repository's checks of the agentskills.io rules; the official `skills-ref` validator was not run |
| Claude Code | designed, not tested | Plugin manifests follow the documented format; `claude plugin validate` was not run (no `claude` CLI available) |
| Codex | designed, not tested | `agents/openai.yaml` follows the documented keys; no Codex run |
| Cursor | designed, not tested | Documentation could not be read; locations come from search results |

Platform facts were checked on 2026-12-17. The details are in [platform-compatibility.md](../../skills/skill-creator/references/platform-compatibility.md).
