# Installation

Agent Skills Factory ships six skills and nothing to install alongside them. The bundled scripts need **Node.js 22 or later**. Real behavioural evaluation also needs the **Claude Code CLI**; without it, evaluations are reported as blocked.

| Skill | Invocation | What it does |
|---|---|---|
| `skill-factory` | user-invoked | Entry point for both modes; runs and records the stages |
| `project-analyzer` | model-invoked | Read-only, evidence-based project analysis |
| `skill-discovery` | model-invoked | Skill inventory, coverage and recommendations |
| `skill-creator` | model-invoked | Generates skills from requests or approved recommendations |
| `skill-validator` | model-invoked | Validation, evaluation and distribution checks |
| `skill-maintenance` | model-invoked | Maintenance proposals for existing skills |

Install all six together. skill-factory requires project-analyzer, skill-discovery and skill-creator, and validation reports a missing required dependency when they are absent.

## Platform status

No platform has been tested with these skills yet: no agent CLI was available where they were built.

| Platform | Status | What is known |
|---|---|---|
| Claude Code | designed, not tested | The plugin manifest follows the documented `plugin.json` format, and `disable-model-invocation: true` makes skill-factory user-invoked. `claude plugin validate` has not been run |
| OpenAI Codex | designed, not tested | Each skill has `agents/openai.yaml`; skill-factory sets `policy.allow_implicit_invocation: false` |
| Cursor | designed, not tested | Skill locations come from search results, because Cursor's documentation could not be read |
| Other Agent Skills agents | designed, not tested | Standard `SKILL.md` folders. Agents that ignore the user-only control may load skill-factory automatically |

Platform facts were checked on 2026-12-17. The details are in `skills/skill-creator/references/platform-compatibility.md`.

## Claude Code plugin

From a Claude Code session in a clone of this repository:

```text
/plugin marketplace add <path or git URL of this repository>
/plugin install agent-skills-factory@agent-skills-factory
```

The plugin lists all six skills (`.claude-plugin/plugin.json`). Start the factory with `/agent-skills-factory:skill-factory`. The namespace also avoids the name collision between this `skill-creator` and Anthropic's or Codex's skills of the same name.

## Standalone folders

Copy each folder from `skills/` into your agent's skills directory:

| Agent | Project location | Personal location |
|---|---|---|
| Claude Code | `.claude/skills/<name>/` | `~/.claude/skills/<name>/` |
| Codex | `.agents/skills/<name>/` | `~/.agents/skills/<name>/` |
| Cursor (unconfirmed) | `.cursor/skills/<name>/` | none known |

Each folder must sit directly in the skills directory, for example `~/.claude/skills/skill-factory/SKILL.md`. A clone of this whole repository inside a skills directory does not install anything, because its skills are nested two levels deeper. skill-discovery reports such clones as repository checkouts.

## ZIP packages

```bash
npm run package          # dist/<skill>-<version>.zip, .audit.json and .INSTALL.md for each factory skill
node scripts/package-all.mjs --include-generated   # also the skills in generated/skills
```

Each archive holds one folder with the skill's own copy of the shared library, so it runs on its own. The `.audit.json` lists the sha256 of every file. Unzip it into the skills directory from the table above.

## Shell syntax in the guides

The guides use `$F` as shorthand for the run engine and `<run-dir>` for one run's own folder (`generated/.factory/runs/<run-id>`, not the `runs` folder). Set `F` once per shell session:

```bash
# bash, zsh, Git Bash
F=skills/skill-factory/scripts/factory_run.mjs
node $F status --run generated/.factory/runs/<run-id>
```

```powershell
# Windows PowerShell
$F = "skills/skill-factory/scripts/factory_run.mjs"
node $F status --run generated/.factory/runs/<run-id>
```

In PowerShell an unset `$F` is empty, so `node $F advance ...` runs a script named `advance` and fails with `Cannot find module '...\advance'`. List your runs with `ls generated/.factory/runs`.

## After installing

Check an installed skill with its own validator:

```bash
node ~/.claude/skills/skill-validator/scripts/validate_skill.mjs ~/.claude/skills/skill-factory --roots ~/.claude/skills
```

Then follow [Mode A](mode-a-create-a-skill.md) or [Mode B](mode-b-analyze-a-project.md).
