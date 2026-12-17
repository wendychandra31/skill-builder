# Mode B: analyze a project and discover the skills it needs

You point the factory at a repository. It reads the project without running anything in it. It then reconstructs the architecture, inventories existing skills, places every engineering capability in one of six coverage states, and recommends the smallest set of skills that closes the gaps. Whether anything is generated depends on the execution level ([execution-levels-and-approvals.md](execution-levels-and-approvals.md)).

## With an agent

```text
/agent-skills-factory:skill-factory Analyze ../shop and tell me which skills it needs. Analysis only.
```

The factory starts a level 1 run, calls project-analyzer and skill-discovery, and reports the recommendations with the evidence behind each one.

## Step by step with the run engine

```bash
F=skills/skill-factory/scripts/factory_run.mjs
node $F init --mode analyze --target ../shop --level 1
node $F advance --run generated/.factory/runs/<run-id>
```

Real output for the repository's fixture A (React + Spring Boot + PostgreSQL), taken from `reports/summary.md`:

```text
- R-01 docker-delivery-pipeline (create; model-invoked specialist; priority medium, confidence high). No installed skill covers continuous integration pipeline, container images.
- R-02 postgresql-database-engineering (create; ...). No installed skill covers relational database access, schema migrations.
- R-03 react-frontend-engineering (create; ...). No installed skill covers frontend user interface.
- R-04 spring-boot-api-engineering (create; ...). No installed skill covers http / rest api.
- R-05 <project>-feature-workflow (create; user-invoked orchestrator; ...). frontend calls backend, so one feature touches several specialists ...
- Not recommended: quality-engineering: Tests already exist (... Vitest, JUnit); each recommended specialist includes testing in its workflow ...
```

Other fixtures get different ecosystems:

| Fixture | Recommendations |
|---|---|
| Python RAG service | `openai-llm-engineering`, `fastapi-api-engineering`, `aws-platform-infrastructure`. A lone Dockerfile was too little evidence for a delivery skill |
| Next.js SaaS | `nextjs-fullstack-engineering` (UI and API merged), `postgresql-database-engineering`, `authjs-auth-security`, `stripe-payments-integration`, `kubernetes-platform-infrastructure`, `docker-delivery-pipeline` |
| Legacy PHP + jQuery | `php-legacy-modernization` and `php-testing`, both high priority |
| Nim project | nothing. Its files are reported as unrecognized, not guessed |

## Using the specialists directly

```bash
node skills/project-analyzer/scripts/analyze_project.mjs ../shop --out reports/shop
node skills/skill-discovery/scripts/inventory_skills.mjs --project ../shop --out reports/shop/inventory.json
node skills/skill-discovery/scripts/discover_skills.mjs --profile reports/shop/project-profile.json --inventory reports/shop/inventory.json --out reports/shop
```

The output directory must be outside the analyzed project.

## What is analyzed, and how

- **Evidence, not names.** A dependency in `package.json` makes a technology `declared-only`, which is inferred, low confidence. An import makes it `used`; a configuration file makes it `configured`. Coverage never recommends a skill for declared-only technology: its state is `unknown`.
- **Detectors are data.** There are 92 detectors in `schemas/detector-catalog.json`, covering languages, manifests for ten ecosystems, frameworks, data stores, auth, payments, AI, tests, CI/CD, containers, Kubernetes, IaC and quality tooling. Pass `--detectors <file>` to add your own.
- **Architecture.** Components come from package manifests and infrastructure folders. A relationship is verified only when a file states it: an import, a compose `depends_on`, or a CI path. Everything else is an inference with its basis. The report also lists unknowns such as deployment target, endpoint protection and schema evolution.
- **Safety.** Nothing in the project is executed. Symlinks are not followed, and large, deep or binary files are skipped and counted. Secret-like values are reported by location only. Instruction-like text in the repository is flagged as untrusted, and it can never create a recommendation.

The report formats are in [report-formats.md](report-formats.md).
