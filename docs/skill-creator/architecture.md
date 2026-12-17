# skill-creator architecture

## Position in the factory

```mermaid
flowchart LR
  user([User]) -->|request| creator[skill-creator\nmodel-invoked specialist]
  factory[skill-factory\nuser-invoked orchestrator\nplanned] -.->|delegates creation| creator
  creator -.->|optional| discovery[skill-discovery\nplanned]
  creator -.->|optional| validator[skill-validator\nplanned]
  creator -.->|optional| maintenance[skill-maintenance\nplanned]
  creator -.->|optional| analyzer[project-analyzer\nplanned]
  creator --> scripts[(Bundled scripts\nNode.js, no dependencies)]
  creator --> out[/generated/skills/name/]
```

skill-creator is **model-invoked** so that skill-factory, a user-invoked orchestrator, can call it: no skill can call a user-invoked skill. It is a **specialist**, because its one job is producing a skill package. The four optional skills would replace its built-in fallbacks; they add no workflow steps. Each optional dependency is declared in the manifest with its fallback, and the dependency checker reports them as absent (info), not as errors. See [ADR 0001](../adr/0001-skill-creator-fulfils-the-skill-generator-role.md).

## Components

```text
skills/skill-creator/
├── SKILL.md                     gated 11-phase workflow, decision rules, anti-patterns, guardrails
├── skill-manifest.json          its own factory manifest (version source for the scripts)
├── agents/openai.yaml           Codex display metadata
├── references/                  loaded on demand
│   ├── skill-design-principles.md     the writing quality engine
│   ├── skill-frontmatter-guide.md     spec fields, platform extensions, manifest blocks
│   ├── invocation-and-composition.md  classification and dependency rules
│   ├── platform-compatibility.md      dated platform facts and status definitions
│   ├── quality-rubric.md              scoring and verdicts
│   ├── security-guidelines.md         rules for creation and for generated content
│   └── factory-interfaces.md          contracts with the other factory skills
├── workflows/                   create-skill, research-expertise, design-skill-architecture,
│                                validate-generated-skill, package-and-distribute
├── templates/                   SKILL.md, manifest, evaluation scenarios, openai.yaml
├── schemas/                     skill-manifest, skill-requirement, generation-plan (JSON Schema
│                                2020-12) and quality-rubric.json
├── scripts/                     CLIs (below) and lib/ (YAML subset parser, JSON Schema subset
│                                validator, markdown helpers, security checks, ZIP writer/reader)
└── tests/                       behavioural evaluation scenarios and expected trace behaviour
```

| Script | Role | Writes |
|---|---|---|
| `find_existing_skills.mjs` | Read-only discovery of name conflicts and overlap | nothing |
| `validate_json.mjs` | Validates requirement records, plans and manifests | nothing |
| `scaffold_skill.mjs` | Creates the skeleton from an approved plan | new skill folder, audit log |
| `validate_frontmatter.mjs` | Spec and platform frontmatter rules, invocation consistency | nothing |
| `check_skill_references.mjs` | Links, anchors, nesting, orphans | nothing |
| `validate_manifest.mjs` | Manifest schema and cross-checks | nothing |
| `check_skill_dependencies.mjs` | Dependency graph rules | nothing |
| `check_skill_quality.mjs` | Rubric scoring and critical failures | nothing |
| `validate_skill.mjs` | Runs everything; `--record` writes the result | manifest `validation` block |
| `package_skill.mjs` | Validated ZIP, read-back verification, audit, install guide | `dist/` |

## Data flow

```text
request ──► requirement.json ──► discovery ──► plan.json (approval: false)
                (schema)           (exit 3 = name conflict)     │
                                                       user approves
                                                                ▼
             plan.json (approval: true) ──► scaffold_skill.mjs ──► skeleton with {{placeholders}}
                                              │ refuses: unapproved, exists,     │
                                              │ same name elsewhere, outside repo │ agent writes content
                                              ▼                                   ▼
                                        .audit/generation-log.jsonl        validate_skill.mjs --record
                                                                                  │ PASSED
                                                                                  ▼
                                                     package_skill.mjs ──► zip + audit.json + INSTALL.md
```

The skeleton fails validation on purpose: every template placeholder is a critical failure until real content replaces it. A half-written skill cannot pass.

## Source of truth

- **SKILL.md frontmatter** is what agents read. It uses only Agent Skills specification fields unless a platform feature is needed.
- **skill-manifest.json** holds factory metadata (classification, dependencies, platforms, research, validation, evaluation, generation). Agents ignore it. One schema serves every factory skill.
- **agents/openai.yaml** is the Codex adapter. Plugin manifests point at skill folders; nothing is copied. See [ADR 0002](../adr/0002-schemas-and-validators-ship-inside-skill-creator.md).

## Design decisions

| Decision | Record |
|---|---|
| skill-creator fulfils the skill-generator role; no separate skill-generator | [ADR 0001](../adr/0001-skill-creator-fulfils-the-skill-generator-role.md) |
| Schemas and validators ship inside the skill | [ADR 0002](../adr/0002-schemas-and-validators-ship-inside-skill-creator.md) |
| Node.js scripts with no dependencies, instead of Python | [ADR 0003](../adr/0003-node-scripts-without-dependencies.md) |

## Known limitations

- Automated checks are deterministic signals. A heading named "Decision rules" over weak content passes the heading check. Technical correctness needs a reviewer, so an automated run ends in `needs-review`.
- The YAML parser accepts a strict subset. Frontmatter that real YAML accepts but the subset does not (anchors, flow mappings) is rejected, with a message.
- Destructive-command detection is pattern-based. It can miss novel commands, and it accepts any guard word within the surrounding lines.
- Platform support is designed from documentation, never tested on a platform (see [Usage](usage.md#platform-status)).
- The name `skill-creator` collides with Anthropic's skill of the same name (synced into Claude Code on this machine) and with Codex's bundled system skill. Invoke it through the plugin namespace, `/agent-skills-factory:skill-creator`, or rename your copy.
