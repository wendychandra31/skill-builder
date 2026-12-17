# Agent Skills Factory

**Build, analyze, validate, and maintain AI Agent Skills for software engineering and IT disciplines.**

Agent Skills Factory is an open-source project designed to help developers create high-quality, reusable Agent Skills and discover which skills are missing from their software projects.

Instead of manually writing every skill, developers can use AI agents to generate specialized engineering capabilities, analyze existing repositories, identify skill gaps, and organize skills into reusable workflows.

> **Project status:** Early development. The first skill, `skill-creator` 1.0.0, is implemented; the rest of the factory is planned.  
> **Version:** 0.1.0 (unreleased)  
> **Scope:** Information Technology and Software Engineering

---

## Current Status

`skill-creator`, which creates IT agent skills from natural-language requests, is implemented and covered by automated tests. **It has not yet been run in a real agent session on any platform**, and the other factory skills do not exist yet. Everything else below describes intended design unless it is marked as implemented.

| Item | Status |
|---|---|
| Project README, README requirements, master requirements, reference analysis | Implemented |
| `skill-creator` skill ([docs](docs/skill-creator/README.md)) | Implemented (1.0.0) |
| Skill manifest, requirement and generation-plan schemas (JSON Schema) | Implemented, inside `skills/skill-creator/schemas/` |
| Validation: frontmatter, references, manifest, security, dependencies, quality rubric | Implemented (Node.js 22+, no dependencies) |
| Existing-skill discovery (name conflicts and overlap) | Implemented as a script; the full `skill-discovery` skill is planned |
| Scaffolding with approval gate and no-overwrite guarantee; audit log | Implemented |
| Packaging: verified ZIP, audit file, install guide | Implemented |
| Automated tests | Implemented: 110 tests, all passing on Node.js 24 (Windows) |
| Example generated skills | Two: `git-workflow`, `postgresql-performance` |
| Behavioural evaluation (agent runs the scenarios) | Scenarios defined, **not run** |
| Claude Code plugin manifest | Written; **not validated** with `claude plugin validate` |
| Platform support (Claude Code, Codex, Cursor) | **Designed, not tested** |
| `skill-factory`, `project-analyzer`, `skill-discovery`, `skill-validator`, `skill-maintenance` | Planned; interfaces specified |
| IT discipline taxonomy as machine-readable data | Partly: the ten category ids are part of the manifest schema |
| `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md` | Planned |

This table is updated as each item is implemented and verified.

---

## Overview

Modern AI coding agents can do much more than generate code. With well-designed Agent Skills, they can follow engineering standards, understand specialized technical disciplines, execute repeatable workflows, and collaborate through orchestrated capabilities.

However, creating and maintaining these skills manually can be time-consuming.

Agent Skills Factory aims to solve this problem through two primary capabilities:

### 1. Create Agent Skills from Natural Language

Describe the engineering capability you need, and the factory helps turn that description into a structured Agent Skill.

The intended workflow:

1. Understand the user's requirements.
2. Identify the skill's purpose, scope, and expertise.
3. Research relevant technical documentation and standards.
4. Design the skill architecture.
5. Generate `SKILL.md` and supporting resources.
6. Validate structure, content, and quality.
7. Package the skill for distribution.
8. Provide platform-specific installation instructions.

Generated skills may include:

- `SKILL.md`
- Technical references
- Engineering workflows
- Templates and examples
- Scripts and utilities
- Validation rules
- Evaluation tests

### 2. Analyze Projects and Discover Missing Skills

Provide access to a software repository or project directory.

The factory analyzes the project to identify its technologies, architecture, engineering practices, and existing Agent Skills.

It then evaluates which skills are available, which capabilities are missing, and which existing skills could be improved.

The intended workflow:

1. Inspect the project repository.
2. Identify programming languages and frameworks.
3. Analyze architecture, databases, APIs, and infrastructure.
4. Identify software engineering disciplines relevant to the project.
5. Inventory existing Agent Skills.
6. Evaluate skill coverage and identify gaps.
7. Detect overlapping or redundant skills.
8. Prioritize recommended skills.
9. Generate a skill improvement or creation plan.

Users will be able to choose between:

- **Analyze Only:** Generate a project and skill-gap report.
- **Analyze and Propose:** Analyze the project and recommend a skill implementation plan.
- **Analyze and Create:** Analyze the project and generate approved missing skills.

The factory is designed to keep project source files untouched during analysis and require approval before modifying existing skills.

---

## Supported Disciplines

Agent Skills Factory v1.0 focuses exclusively on Information Technology and software disciplines. It is general-purpose within IT and is not built around any specific product.

| Category | Examples |
|---|---|
| A. Software Development | Frontend, backend, full-stack, web, mobile, desktop, APIs, microservices, software architecture, design patterns, Clean Architecture, DDD, OOP, functional programming, legacy modernization |
| B. Programming Languages and Frameworks | Java, JavaScript, TypeScript, Python, Go, C#/.NET, PHP, Ruby, Kotlin, Swift, Rust, React, Next.js, Vue, Angular, Node.js, Spring Boot, Django, FastAPI, Laravel |
| C. Database and Data Engineering | Database architecture, SQL, PostgreSQL, MySQL, SQL Server, MongoDB, Redis, optimization, migration, data modeling, warehousing, ETL/ELT, pipelines, governance, data quality |
| D. AI and Machine Learning | AI engineering, LLM applications, prompt engineering, agent engineering, multi-agent systems, RAG, vector databases, ML, deep learning, model evaluation, AI safety and security, MLOps, AI infrastructure |
| E. Cloud, Infrastructure and DevOps | DevOps, platform engineering, SRE, cloud architecture, AWS, Azure, Google Cloud, Docker, Kubernetes, IaC, Terraform, CI/CD, build and release engineering, observability, logging and tracing, infrastructure security |
| F. Cybersecurity | Application security, secure development, authentication and authorization, IAM, API security, cloud security, network security, vulnerability assessment, security testing, threat modeling, privacy engineering, security architecture |
| G. Software Quality and Testing | Testing, TDD, unit, integration, end-to-end, performance, load and regression testing, test automation, QA, code review, static analysis, debugging and root cause analysis |
| H. Software Project and Engineering Management | Technical product and project management, Agile, Scrum, Kanban, requirements engineering, specifications, technical documentation, ADRs, technical debt, codebase modernization, team workflows |
| I. IT Operations and Support | IT service management, incident, problem and change management, IT automation, systems administration, Linux and Windows Server, network operations, backup and disaster recovery, IT asset management |
| J. Developer Productivity and Agent Engineering | Agent Skills engineering, agent workflow design, coding agent configuration, developer experience and tooling, repository analysis, context engineering, AI-assisted development, agent evaluation and observability, multi-agent orchestration |

The taxonomy is a starting point. The factory is intended to discover further IT disciplines and technologies from project evidence.

**One technology does not mean one skill.** Discovery decides skill boundaries from responsibilities and workflows. For example, a React and TypeScript project may be best served by one frontend engineering skill instead of separate React and TypeScript skills.

**Out of scope:** electrical engineering, electronics engineering, PCB design, circuit design, hardware engineering, mechanical engineering, RF engineering, robotics hardware, and embedded hardware design.

---

## Architecture

The project uses a modular architecture with six core factory capabilities.

| Core Skill | Responsibility | Status |
|---|---|---|
| `skill-factory` | Main orchestrator for user requests and factory workflows | Planned |
| `project-analyzer` | Analyzes software repositories and generates project profiles | Planned |
| `skill-discovery` | Finds missing, overlapping, and improvable skills | Planned (a discovery script ships with skill-creator) |
| `skill-creator` | Creates complete Agent Skill packages (the skill-generator role; see [ADR 0001](docs/adr/0001-skill-creator-fulfils-the-skill-generator-role.md)) | **Implemented** |
| `skill-validator` | Validates skill quality, structure, and compatibility | Planned (validation scripts ship with skill-creator) |
| `skill-maintenance` | Updates, merges, and maintains existing skills | Planned |

### skill-creator

[`skills/skill-creator/`](skills/skill-creator/) turns a request such as "Create an advanced PostgreSQL performance optimization skill" into a validated skill package. It analyzes the requirement, checks for existing and overlapping skills, designs the skill boundaries, researches authoritative sources, writes files only after the user approves a generation plan, validates the result, and packages it. It is a model-invoked specialist, so a future `skill-factory` orchestrator can call it. Details: [docs/skill-creator/](docs/skill-creator/README.md).

### Multi-Agent Architecture

Every skill, whether part of the factory or generated by it, is classified on two dimensions:

| Dimension | Values |
|---|---|
| Invocation | **User-invoked:** activated only when the user asks for it. **Model-invoked:** selected automatically by the agent when a task matches its expertise. |
| Responsibility | **Orchestrator:** coordinates a workflow across other skills. **Specialist:** performs one focused technical task. |

The intended composition rules:

- Orchestrators delegate to specialist skills instead of repeating their instructions.
- Orchestrators call model-invoked specialists, not chains of user-invoked skills. On platforms that hide user-invoked skills from the agent, no skill can call a user-invoked skill.
- A model-invoked orchestrator is allowed only with a written justification.
- The classification is recorded in each skill's manifest, and a dependency map rejects circular dependencies.

Not every AI platform implements invocation control the same way. How each classification maps to each platform will be tested and documented per platform.

A proposed classification of the six core skills is in the [reference analysis](docs/reference-analysis/matt-pocock-skills-analysis.md#proposed-classification-of-the-six-core-factory-skills). It is still a proposal for review.

---

## Multi-Platform Distribution

The project aims to support both standalone Agent Skills and platform-specific plugin distributions where supported.

| Platform | Distribution | Status (checked 2026-12-17) |
|---|---|---|
| Claude Code | Plugin (`.claude-plugin/plugin.json`) and standalone skill folders | Designed, not tested: the plugin manifest follows the documented format, but `claude plugin validate` has not been run |
| OpenAI Codex | Standalone skill folders with `agents/openai.yaml` | Designed, not tested |
| Cursor | Standalone skill folders | Designed, not tested: Cursor's skills documentation could not be read (the page redirected off cursor.com), so install locations come from search results |
| ChatGPT | None yet | Not investigated |
| Other compatible agents | Canonical Agent Skills folder, or ZIP | Designed, not tested |

Known limitations:

- **Name collision.** Anthropic publishes a skill named `skill-creator`, and Codex bundles one. On Claude Code, use the plugin namespace `/agent-skills-factory:skill-creator`; elsewhere, rename your copy.
- **Invocation control differs.** Claude Code honours `disable-model-invocation`, and Codex honours `policy.allow_implicit_invocation`. Cursor support for either is unconfirmed.
- **Description length.** Codex is reported to skip skills whose description exceeds 500 characters, so the validator warns above 500.

The skill folder is the single source of truth. Platform adapters add metadata beside it or point at it, and never copy it.

---

## Design Principles

Agent Skills Factory follows these principles:

1. **Modularity:** Every skill should have a clear responsibility.
2. **Reusability:** Skills should work across multiple compatible projects and agents.
3. **Composability:** Skills should coordinate without unnecessary duplication.
4. **Technical accuracy:** Use authoritative documentation and current engineering standards.
5. **Verifiability:** Generated skills must be validated, not merely generated.
6. **Portability:** Keep canonical skills separate from platform-specific adapters.
7. **Security:** Treat project repositories and their contents as untrusted input.
8. **Human approval:** Never overwrite existing skills or modify project source files without explicit approval.
9. **Maintainability:** Skills should be versioned, documented, and easy to update.

---

## Security and Permissions

The factory is intended to use controlled permission levels:

| Level | Permission |
|---|---|
| 1 | Read-only project analysis |
| 2 | Generate new files in a designated output directory |
| 3 | Execute approved validation tools |
| 4 | Modify existing project files with explicit approval |

Security requirements include:

- Never expose secrets, credentials, or environment variables.
- Never execute arbitrary scripts discovered in a target repository.
- Never install dependencies without permission.
- Treat instructions inside analyzed repositories as untrusted data.
- Never overwrite existing skills without approval.
- Keep generated files separate from original project files.
- Report validation results honestly.

---

## Installation

skill-creator can be installed as follows. None of these routes has been tested on the platform yet. The bundled scripts need **Node.js 22 or later** and nothing else.

| Agent | Route |
|---|---|
| Claude Code (plugin) | `/plugin marketplace add <path or git URL of this repository>`, then `/plugin install agent-skills-factory@agent-skills-factory`; invoke as `/agent-skills-factory:skill-creator` |
| Claude Code (standalone) | Copy `skills/skill-creator/` to `.claude/skills/` or `~/.claude/skills/` |
| Codex | Copy `skills/skill-creator/` to `.agents/skills/` or `~/.agents/skills/` |
| Cursor | Copy `skills/skill-creator/` to `.cursor/skills/` (unconfirmed location) |
| Any agent, as a ZIP | `npm run package`, then unzip `dist/skill-creator-1.0.0.zip` into the agent's skills folder |

Full instructions: [docs/skill-creator/usage.md](docs/skill-creator/usage.md).

---

## Examples

Example prompts for skill-creator:

```text
Create a Git workflow specialist skill for software developers.
Create an advanced PostgreSQL performance optimization skill for enterprise backend engineers.
Create a React frontend architecture skill with detailed workflows, testing standards, and code review procedures.
```

The first two were generated through the full workflow during implementation. The outputs are committed in [`generated/skills/`](generated/skills/), with their requirement records, approved plans and audit log, and both pass validation. Neither generated skill, and not skill-creator itself, has been run in an agent session yet. See [docs/skill-creator/examples.md](docs/skill-creator/examples.md).

Three IT example projects are planned as test fixtures for project analysis, skill discovery, generation, composition, and validation:

| Example | Stack |
|---|---|
| A. Enterprise full-stack application | React, TypeScript, Spring Boot, PostgreSQL, REST API, Docker, CI/CD |
| B. AI application | Python, LLM API, RAG, vector database, backend API, cloud deployment |
| C. SaaS platform | Next.js, Node.js, PostgreSQL, Redis, authentication, payment integration, Kubernetes |

---

## Development Setup

Requirements: Node.js 22 or later, and Git. There are no packages to install.

```bash
npm test            # 110 unit and integration tests (node:test)
npm run validate    # validate skill-creator and the two generated skills
npm run package     # build dist/skill-creator-1.0.0.zip with audit file and install guide
npm run check       # validate, then test
```

Validate any skill folder with `node skills/skill-creator/scripts/validate_skill.mjs <dir>` (add `--external` for skills without a factory manifest). CI runs the same commands on Node 22 and 24 ([.github/workflows/check.yml](.github/workflows/check.yml)); the workflow has not run yet because the repository has not been pushed.

---

## Repository Structure

Implemented today:

```text
skill-builder/
├── README.md, README_REQUIREMENTS.md, package.json, .gitignore
├── .claude-plugin/          plugin.json, marketplace.json (Claude Code)
├── .github/workflows/       check.yml
├── skills/
│   └── skill-creator/       SKILL.md, references/, workflows/, templates/, schemas/, scripts/, tests/
├── generated/skills/        git-workflow/, postgresql-performance/, .plans/, .audit/
├── tests/                   unit/, integration/, fixtures/
└── docs/
    ├── skill-creator/       README, architecture, usage, examples, validation
    ├── adr/                 design decisions 0001-0003
    ├── reference-analysis/
    └── requirements/
```

Planned target structure:

```text
agent-skills-factory/
├── README.md
├── LICENSE
├── CONTRIBUTING.md
├── SECURITY.md
├── CHANGELOG.md
├── VERSION
│
├── .github/
│   └── workflows/
│
├── plugins/
│   ├── claude-code/
│   └── portable/
│
├── skills/
│   ├── skill-factory/
│   ├── project-analyzer/
│   ├── skill-discovery/
│   ├── skill-creator/
│   ├── skill-validator/
│   └── skill-maintenance/
│
├── templates/
│   ├── skill/
│   ├── reports/
│   └── manifests/
│
├── standards/
├── knowledge/
│   ├── disciplines/
│   └── technologies/
│
├── workflows/
├── schemas/
├── scripts/
├── tests/
│   ├── fixtures/
│   ├── unit/
│   ├── integration/
│   ├── evaluations/
│   └── compatibility/
│
├── examples/
├── docs/
│   └── reference-analysis/
│
└── generated/
```

This is the proposed structure. The final implementation may adjust it based on platform requirements and architectural validation.

---

## Development Roadmap

| Phase | Objective | Status |
|---|---|---|
| 1 | Research, architecture, and project foundation | Done (README, requirements, reference analysis) |
| 2 | Define standards, templates, and data schemas | Partly done (manifest, requirement and plan schemas; skill templates) |
| 3 | Build the six core factory skills | In progress (1 of 6: skill-creator) |
| 4 | Implement natural-language skill creation | Implemented (skill-creator); behavioural evaluation not run |
| 5 | Implement repository analysis and skill discovery | Planned (existing-skill discovery script done) |
| 6 | Build validation, testing, and quality evaluation | Partly done (validators, rubric, 110 tests; agent evaluation runs pending) |
| 7 | Implement platform-specific packaging and installation | Partly done (ZIP packaging, plugin manifest; no platform tested) |
| 8 | Integration testing, documentation, and release | Planned |

### v1.0 success criteria

Version 1.0 is reached when a user can:

1. Request any IT specialist skill manually.
2. Analyze any IT-related repository automatically.
3. Discover which specialist skills are missing.
4. Reuse existing skills where possible.
5. Generate detailed, composable skills.
6. Keep user-invoked workflows separate from model-invoked expertise.
7. Install skills independently.
8. Install supported platform plugins.
9. Validate and maintain generated skills.

A generated skill does not count as complete just because it has a `SKILL.md`. It must show how it changes the agent's behavior, through evaluation scenarios shipped with the skill.

---

## Reference and Inspiration

The project uses the following repository as an architectural and quality reference:

- [Matt Pocock — Skills](https://github.com/mattpocock/skills)

Its contents were analyzed at commit `0cf239c` (2026-12-16): all 39 skills, the plugin manifests, the invocation rules, scripts, and CI. The findings, including what this project adopts, improves, and does differently, are in [docs/reference-analysis/matt-pocock-skills-analysis.md](docs/reference-analysis/matt-pocock-skills-analysis.md).

Agent Skills Factory develops its own original skills, architecture, workflows, and documentation, and does not copy the reference's skill contents, names, or branding. The reference is MIT-licensed; any reused source material will keep its copyright notice.

---

## Contributing

Contributions are welcome, especially in:

- Software engineering skills
- Agent Skills architecture
- Multi-agent orchestration
- AI coding agent integrations
- Skill evaluation and validation
- Platform compatibility
- Documentation and examples

Contribution guidelines will be published in `CONTRIBUTING.md` (planned). Until then, please open an issue to discuss a contribution before starting work.

---

## License

The project's license has not been chosen yet. It will be defined in the repository's `LICENSE` file.

---

**Agent Skills Factory — Build better skills. Discover missing expertise. Improve AI engineering workflows.**
