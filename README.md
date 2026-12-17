# Agent Skills Factory

**Build, analyze, validate and maintain AI Agent Skills for software engineering and IT disciplines.**

Agent Skills Factory turns two kinds of request into tested Agent Skills:

- **Mode A, create:** "I need a skill for reviewing Terraform pull requests." The factory plans the skill, waits for your approval, generates it, validates it, evaluates it and packages it.
- **Mode B, analyze:** "Which skills does this repository need?" The factory reads the project without running it and reconstructs its architecture from evidence. It then checks which installed skills already cover its engineering work, and recommends the smallest set of new or extended skills. At level 3 it creates them, after your approval.

> **Version:** 2.0.0 (unreleased) · **Scope:** Information Technology and Software Engineering only · **License:** [MIT](LICENSE)

---

## Current status

| Area | Status |
|---|---|
| Six factory skills (`skill-factory`, `project-analyzer`, `skill-discovery`, `skill-creator`, `skill-validator`, `skill-maintenance`) | Implemented; each passes validation with no errors |
| Mode A through skill-factory | Implemented and integration-tested (without an agent: the tests play skill-creator's part) |
| Mode B: three execution levels, approvals, rejections, resumable runs | Implemented and integration-tested |
| Read-only project analysis with evidence findings | Implemented; tested on 6 committed fixture projects and on generated edge cases |
| Six-state coverage, recommendations, dependency graph | Implemented and tested |
| Structural, security, dependency, suite-consistency and description-drift validation | Implemented and tested |
| Behavioural evaluation runner, with a stub adapter and a Claude Code CLI adapter | Implemented and tested with the stub. **No scenario has been run by a real agent**: the Claude Code CLI was not installed where this was built |
| Maintenance reports | Implemented and tested; they propose changes and never edit a skill |
| Generated registry, plugin consistency checks, standalone ZIP packages | Implemented and tested |
| Platforms (Claude Code, Codex, Cursor, others) | **Designed, not tested** on any platform |
| Automated tests | See [docs/upgrade/IMPLEMENTATION_STATUS.md](docs/upgrade/IMPLEMENTATION_STATUS.md) for the latest recorded run |

---

## Quick start

Requirements: Node.js 22 or later. Nothing else to install.

```bash
npm run check                                   # sync check, registry check, validate every skill, all tests

# Mode B, level 1: analyze a project (the reports go to generated/.factory/runs/<id>/)
node skills/skill-factory/scripts/factory_run.mjs init --mode analyze --target ../your-project --level 1
node skills/skill-factory/scripts/factory_run.mjs advance --run generated/.factory/runs/<id>

# Mode A: start a run for a described skill, then work through skill-creator
node skills/skill-factory/scripts/factory_run.mjs init --mode create --request "Create a skill for reviewing Terraform pull requests."
```

With an agent, install the plugin and type `/agent-skills-factory:skill-factory`, followed by your request. See [installation](docs/guides/installation.md), [Mode A](docs/guides/mode-a-create-a-skill.md) and [Mode B](docs/guides/mode-b-analyze-a-project.md).

---

## How it works

```text
User ─► skill-factory  (user-invoked orchestrator: routing, levels, approvals, run state)
          │ Mode A                               │ Mode B (level 1 / 2 / 3)
          │                                      ▼
          │                   project-analyzer ─► project-profile.json, architecture.json
          │                                      ▼
          │                   skill-discovery  ─► inventory.json, coverage.json, recommendations.json
          ▼                                      ▼ level 2: requirement records + unapproved plans
     skill-creator ◄───────────── level 3: only plans you approved
          ▼
     skill-validator ─► validation/<skill>.json, evaluation/<skill>.json ─► packages ─► report
     skill-maintenance ─► proposals for existing skills (never edits them)
```

| Component | Invocation / responsibility | What it guarantees |
|---|---|---|
| `skill-factory` | user-invoked orchestrator | A deterministic run engine (`factory_run.mjs`) enforces the level. Every approval is recorded with who and when. Every generated skill traces to its approval |
| `project-analyzer` | model-invoked specialist | Reads only, and never executes the project. Each finding has a file, line, confidence and a verified, inferred or unknown classification. Facts and inferences stay apart |
| `skill-discovery` | model-invoked specialist | Composition before creation; recommendations by responsibility, never one per library; rejected recommendations are not proposed again |
| `skill-creator` | model-invoked specialist | Nothing is written before approval; it never overwrites; it validates and packages what it creates |
| `skill-validator` | model-invoked specialist | Reports only what ran. Statuses are `not_run`, `blocked`, `failed` or `passed`; stub results are never behavioural evidence |
| `skill-maintenance` | model-invoked specialist | Finds stale sources, technology drift and regressions, and proposes versioned fixes without editing the skill |
| `registry.json` | generated file | Built from manifests, deterministic, and checked in CI against the plugin and marketplace manifests |

Details: [architecture overview](docs/architecture/overview.md), [agent contracts](docs/architecture/agent-contracts.md) and [security model](docs/architecture/security-model.md).

### Evidence over assumptions

A dependency listed in `package.json` is **declared-only**. It becomes **used** only when source code imports it, and **configured** only when a configuration file for it exists. Ninety-two detectors (`shared/schemas/detector-catalog.json`) cover languages, manifests in ten ecosystems, frameworks, data stores, auth, payments, AI, tests, CI/CD, containers, Kubernetes, infrastructure as code and quality tooling. Anything they do not recognize is reported as unknown.

Real results on the fixture projects:

| Fixture | Recommended ecosystem |
|---|---|
| React + Spring Boot + PostgreSQL | react-frontend, spring-boot-api, postgresql-database and docker-delivery-pipeline specialists, plus a user-invoked feature-workflow orchestrator (the frontend calls the backend) |
| Python RAG service (FastAPI, OpenAI, Qdrant, Terraform) | openai-llm, fastapi-api and aws-platform-infrastructure. A declared but unimported Redis is reported as unknown, not recommended |
| Next.js SaaS (Auth.js, Stripe, Prisma, Redis, Kubernetes) | nextjs-fullstack (UI and API merged), postgresql-database, authjs-auth-security, stripe-payments, kubernetes-platform and docker-delivery-pipeline |
| Legacy PHP + jQuery, with no manifest and no tests | php-legacy-modernization and php-testing |
| A Nim project | none: its files are reported as unrecognized |

---

## Supported disciplines

The factory covers IT and software disciplines only.

| Category | Examples |
|---|---|
| A. Software Development | Frontend, backend, full-stack, APIs, microservices, architecture, legacy modernization |
| B. Programming Languages and Frameworks | Java, TypeScript, Python, Go, C#, PHP, React, Next.js, Spring Boot, Django, FastAPI and others found by evidence |
| C. Database and Data Engineering | SQL, PostgreSQL, MySQL, MongoDB, Redis, migrations, data modeling, pipelines |
| D. AI and Machine Learning | LLM applications, RAG, vector databases, agents, MLOps |
| E. Cloud, Infrastructure and DevOps | CI/CD, Docker, Kubernetes, Terraform, cloud architecture, observability |
| F. Cybersecurity | Application security, authentication and authorization, secure development |
| G. Software Quality and Testing | Unit, integration and end-to-end testing, code review, static analysis |
| H. Software Project and Engineering Management | Requirements, ADRs, technical debt, modernization, team workflows |
| I. IT Operations and Support | Incident and change management, systems administration, backup and recovery |
| J. Developer Productivity and Agent Engineering | Agent skills, agent workflows, developer tooling, repository analysis |

**Out of scope:** electrical, electronics, PCB, circuit, hardware, mechanical and RF engineering, robotics hardware, and embedded hardware design.

---

## Platforms

| Platform | Status (checked 2026-12-17) |
|---|---|
| Claude Code | Designed, not tested. The plugin manifest lists all six skills; `claude plugin validate` has not been run |
| OpenAI Codex | Designed, not tested. Every skill has `agents/openai.yaml`; skill-factory sets `allow_implicit_invocation: false` |
| Cursor | Designed, not tested. Skill locations come from search results only |
| Other Agent Skills agents | Designed, not tested. Agents that ignore user-only invocation may load skill-factory automatically |

Known limitations:

- `skill-creator` shares its name with Anthropic's and Codex's skills. Use the plugin namespace `/agent-skills-factory:skill-creator`.
- Codex is reported to skip skills whose description exceeds 500 characters, and the validator warns above that length.

---

## Security

- Analyzed repositories are **untrusted input**. Nothing in them is executed. Symlinks are not followed, and size, depth and file-count limits apply. Secret-like values are reported by location only. Instruction-like text is flagged, and it can never create a recommendation.
- Permissions are tiered:
  - analysis reads only;
  - reports go inside `<output>/.factory/`;
  - new skills are written only after an approved plan;
  - existing skills are never modified automatically.
- Real agent runs for evaluation need an explicit `--allow-agent-execution`, and the adapter never bypasses the agent's permission prompts.

See [docs/architecture/security-model.md](docs/architecture/security-model.md).

---

## Development

```bash
npm test               # all tests (node:test)
npm run validate       # validate every skill in skills/ and generated/skills/
npm run sync           # copy shared/ into the skills; sync:check detects drift
npm run registry       # regenerate registry.json; registry:check verifies it
npm run package        # verified ZIP, audit file and install guide per factory skill, in dist/
npm run check          # sync:check, registry:check, validate, test
```

Contribution rules (shared library, registry, invocation, claims, security, scope): [CONTRIBUTING.md](CONTRIBUTING.md).

---

## Repository structure

```text
skill-builder/
├── skills/                  the six factory skills (each with its own synced copy of the shared library)
├── shared/                  canonical shared library and schemas, plus sync-map.json
├── scripts/                 sync-shared, build-registry, validate-all, package-all
├── registry.json            generated skill registry; registry/ holds the validation history
├── generated/skills/        skills made with skill-creator (git-workflow, postgresql-performance), plans and audit log
├── tests/                   unit/, integration/, fixtures/ (6 analysis projects, skill fixtures)
├── docs/
│   ├── architecture/        overview, agent contracts, security model
│   ├── guides/              installation, Mode A, Mode B, levels and approvals, report formats, evaluation, troubleshooting
│   ├── adr/                 decisions 0001-0008
│   ├── skill-creator/       skill-creator reference docs
│   └── upgrade/             Phase 0 audit and implementation status
├── .claude-plugin/          plugin.json and marketplace.json
└── .github/workflows/       CI (Node 22 and 24)
```

---

## Roadmap

| Item | Status |
|---|---|
| Run every skill's evaluation scenarios with a real agent, and record the results | Not started: needs the Claude Code CLI |
| Test installation on Claude Code, Codex and Cursor, and record dated evidence | Not started |
| Technical-correctness reviews for the generated skills | Not started |
| More detectors (mobile, data platforms, more clouds) | Planned |
| `CHANGELOG.md` and `SECURITY.md` | Planned |

---

## Reference and inspiration

The project uses [Matt Pocock's skills repository](https://github.com/mattpocock/skills) as an architectural and quality reference. From it come the user-invoked and model-invoked split, thin orchestrators, explicit skill calls and progressive disclosure. Agent Skills Factory adds evidence-based discovery, machine-checked dependencies and consistency, and behavioural evaluation. It does not copy the reference's skill contents, names or branding. The reference is MIT-licensed.

## License

[MIT](LICENSE).
