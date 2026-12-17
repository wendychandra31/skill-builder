# Contributing

Thanks for helping. This guide covers how the repository is organized, the rules that keep it consistent, and how to verify a change.

## Setup

Requirements: Node.js 22 or later and Git. There is nothing to install: every script uses only the Node.js standard library ([ADR 0003](docs/adr/0003-node-scripts-without-dependencies.md)). Do not add runtime dependencies without discussing them in an issue first.

```bash
npm run check   # sync:check, registry:check, validate (all skills), test
```

`npm run check` must pass before a pull request. CI runs the same steps on Node 22 and 24.

## Layout

| Path | What lives there |
|---|---|
| `skills/<name>/` | The six factory skills. Each holds SKILL.md, a manifest, `agents/openai.yaml`, references, tests, and its own copy of the shared library in `scripts/` and `schemas/` |
| `shared/` | The **canonical** shared library and schemas ([ADR 0006](docs/adr/0006-canonical-shared-library-synced-into-skills.md)) |
| `shared/sync-map.json` | Which shared files each skill receives |
| `scripts/` | Repository tooling: `sync-shared.mjs`, `build-registry.mjs`, `validate-all.mjs`, `package-all.mjs` |
| `registry.json`, `registry/` | The generated skill registry and validation history ([ADR 0007](docs/adr/0007-generated-skill-registry.md)) |
| `generated/skills/` | Skills produced with skill-creator, with their plans and audit log |
| `tests/` | `node:test` suites; `tests/fixtures/projects/` holds the analysis fixtures |
| `docs/` | Architecture, guides, ADRs, and the upgrade record |

## Rules

1. **Edit `shared/`, never a synced copy.** Then run `npm run sync`. `npm run sync:check` fails on any byte that differs. Code that only one skill uses lives in that skill's `scripts/` folder, outside `scripts/lib/`.
2. **Regenerate the registry** after any manifest or plugin change: `npm run registry`. To record fresh validation results in manifests and history, run `npm run validate:record`.
3. **Keep the invocation rule.** Only `skill-factory` is user-invoked. A specialist that an orchestrator calls must be model-invoked. Declare every dependency in the manifest, and call it in SKILL.md as `call the Skill tool with "<name>"`.
4. **Skills must pass validation** with no errors and no critical failures. Each needs at least three evaluation scenarios, one of them negative or boundary, and should ship `tests/evaluations.json`.
5. **Claim only what ran.** Platform statuses stay `designed-not-tested` until a platform is actually tested, with a date and evidence. Evaluation results count only when a real agent ran them.
6. **Security.** Analysis code never executes target content; `tests/unit/analyzer-security.test.mjs` checks this. Never commit credential-shaped strings, even fake ones: build them at runtime in tests.
7. **IT scope only.** No skills, detectors or capabilities for electrical, electronics, PCB, mechanical or other non-IT engineering.
8. **Record decisions.** A change to architecture or to a rule above needs an ADR in `docs/adr/`.

## Common changes

| Change | Steps |
|---|---|
| A new technology detector | Add it to `shared/schemas/detector-catalog.json` (id, name, kind, capabilities, and declared, imports or files patterns), sync, and add a fixture assertion in `tests/unit/analyzer.test.mjs` |
| A new capability or responsibility group | Edit `shared/schemas/capability-catalog.json`, keeping taxonomy ids from the existing ten IT categories. Then sync, and add a discovery test |
| A new check in the validator | Add it under `shared/scripts/`, wire it into `lib/pipeline.mjs`, sync, and test it with a broken fixture copy (`tests/helpers.mjs` `freshSkill`) |
| A new factory skill | Write SKILL.md, the manifest and the tests; add a sync target in `shared/sync-map.json` and the folder to `.claude-plugin/plugin.json`; then run `npm run sync`, `npm run registry` and `npm run check` |

## Pull requests

Describe what changed and why, list the commands you ran with their result lines, and note anything you could not verify (for example, a platform you could not run).
