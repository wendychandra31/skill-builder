# Frontmatter, platform metadata and manifest

How to write the three metadata files of a generated skill. Facts here were checked on 2026-12-17 against the sources listed in `skill-manifest.json`. Re-check them when a platform releases a new version.

## Contents

- [SKILL.md frontmatter (portable)](#skillmd-frontmatter-portable)
- [Platform extension fields](#platform-extension-fields)
- [Writing the description](#writing-the-description)
- [agents/openai.yaml](#agentsopenaiyaml)
- [skill-manifest.json](#skill-manifestjson)
- [YAML pitfalls](#yaml-pitfalls)

## SKILL.md frontmatter (portable)

Frontmatter opens on line 1 with `---` and closes with `---`. These are the Agent Skills specification fields:

| Field | Required | Rule |
|---|---|---|
| `name` | yes | 1-64 characters: `a-z`, `0-9`, single hyphens, no leading or trailing hyphen; must equal the folder name |
| `description` | yes | 1-1024 characters; says what the skill does and when to use it |
| `license` | no | A short license name or the name of a bundled license file |
| `compatibility` | no | 1-500 characters of environment requirements (runtime, network, tools); most skills omit it |
| `metadata` | no | Map of string keys to string values; quote numbers and booleans |
| `allowed-tools` | no | Space-separated pre-approved tools; experimental, support varies by agent |

Any other key is either a documented platform extension (next section) or an error. Custom data belongs in `metadata` or in `skill-manifest.json`, never in a new top-level key.

## Platform extension fields

Claude Code also reads extension fields, among them `disable-model-invocation`, `user-invocable`, `argument-hint`, `arguments`, `when_to_use`, `model`, `effort`, `context`, `agent`, `paths`, `hooks` and `shell`. Claude Code ignores unknown keys, but claude.ai uploads and the Skills API accept only the specification fields and reject the rest. The validator therefore reports each extension field as a portability warning.

Use an extension field only when the skill needs that behaviour:

- `disable-model-invocation: true` is required for a user-invoked skill on Claude Code.
- `argument-hint` helps a user-invoked skill that takes an argument.
- Leave out `model`, `effort`, `context` and `agent` unless the plan justifies them: they change cost and behaviour in ways the user should approve.

## Writing the description

The description is the only text an agent sees before it decides to load a skill.

- **Model-invoked:** state what the skill does, then the triggers: "Use when the user asks to ..., mentions ..., or ...". One trigger per distinct situation; synonyms for one situation count as one.
- **User-invoked:** a one-line summary for a person browsing commands. Leave out trigger phrasing, because the agent never selects the skill on its own.
- Front-load the words a user would type. Name the technology and the task.
- Keep it under 500 characters: Codex is reported to skip skills whose description exceeds 500 characters, and Claude Code truncates the combined `description` and `when_to_use` at 1,536 characters in its skill listing.
- Keep the manifest `description` identical to the SKILL.md description.

## agents/openai.yaml

Codex reads optional UI and policy metadata from `agents/openai.yaml` beside SKILL.md. Allowed top-level keys are `interface`, `policy` and `dependencies`.

```yaml
interface:
  display_name: "PostgreSQL Performance"
  short_description: "Diagnose and fix slow PostgreSQL queries"
```

A user-invoked skill adds:

```yaml
policy:
  allow_implicit_invocation: false
```

With that policy, Codex does not select the skill from a prompt; an explicit `$skill-name` mention still works. Keep the two invocation controls in step: `disable-model-invocation: true` in SKILL.md and `allow_implicit_invocation: false` here, or neither.

## skill-manifest.json

Factory metadata lives in `skill-manifest.json` beside SKILL.md and validates against `schemas/skill-manifest.schema.json`. Agents do not read it, so the specification fields stay the source of truth for platforms, and the manifest records what the factory needs:

| Block | What to record |
|---|---|
| `category` | Taxonomy category id, discipline, covered technologies (discovery matches against these) |
| `classification` | Invocation and responsibility; a justification for any model-invoked orchestrator |
| `expertise` | Level, one-sentence summary, target users, activation conditions |
| `dependencies` | Each skill it calls: `required` or `optional`, the reason, and a fallback for optional ones |
| `platforms` | One entry per target platform with an honest status; `verified` and `partially-verified` need `verifiedOn` and `evidence` |
| `context` | Required and optional project context, with what happens when each is missing |
| `research` | Whether research was needed and every source with its URL and access date |
| `validation` | Written by `validate_skill.mjs --record`; leave it at `not-run` until then |
| `evaluation` | `defined` with the scenario count until a recorded run exists |
| `generation` | Generator, version, creation time, approver |

## YAML pitfalls

The validator parses frontmatter strictly. These break it:

- A plain value containing `: `. Quote the whole value: `description: "Diagnose slow queries: plans, indexes, statistics"`.
- Tabs used for indentation.
- Unquoted values starting with `@`, a backtick, `%`, `|` or `>` when you did not mean a block scalar.
- Anchors, aliases, tags and multiple documents. None of them are needed in a skill.
- Numbers or booleans under `metadata`. Write `version: "1.0.0"`, not `version: 1.0`.
