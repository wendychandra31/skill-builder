# Report formats

Every report is JSON, validated against a schema in `shared/schemas/` (each skill carries a copy in its `schemas/`). Check any file with:

```bash
node skills/skill-validator/scripts/validate_json.mjs <kind> <file>
# kinds: profile, architecture, inventory, coverage, recommendations, run, evaluation-suite, evaluation-result, registry, requirement, plan, manifest, finding
```

## Findings (`evidence.schema.json`)

Every claim about a project is a finding in the project profile. Other reports cite findings by id.

```json
{
  "id": "F-0007",
  "category": "framework",
  "description": "React is imported in App.tsx",
  "source": "source-code",
  "file": "frontend/src/App.tsx",
  "lines": { "start": 1, "end": 1 },
  "snippet": "import { useEffect, useState } from \"react\";",
  "detector": "react",
  "technology": "react",
  "capabilities": ["frontend-ui"],
  "confidence": "high",
  "classification": "verified",
  "explanation": "An import or defining construct in source code is direct evidence that the technology is used."
}
```

- `classification` is `verified` (a file shows it), `inferred` (reasoned, for example a declared-only dependency) or `unknown`.
- A verified finding must name a file, unless it is scan statistics such as the scan summary or an absence ("no tests found among N source files").

## Project profile (`project-profile.schema.json`)

| Field | Content |
|---|---|
| `stats` | Files seen and read, skipped files by reason (excluded, symlink, oversized, binary, unsupported, depth, unreadable), redactions, and whether the file limit was hit |
| `languages` | Counts per language, each with its evidence |
| `technologies` | `status`: used, configured or declared-only. `classification`, `confidence` and evidence ids |
| `unrecognized` | Dependencies and file extensions with no detector. They stay unknown |
| `components` | Folder, type (frontend, backend, fullstack, service, library, infrastructure, unknown), languages and technologies |
| `capabilities` | Engineering capabilities with classification and evidence |
| `existingSkills`, `warnings`, `findings` | Skills found in the project, warnings (untrusted instructions, secret-like values, skipped files), and every finding |

## Architecture report (`architecture-report.schema.json`)

| Field | Rule |
|---|---|
| `facts` | Statements citing **verified** findings only |
| `inferences` | Statements with a `basis` (finding ids), a confidence, and a source (`analyzer`, or `agent` when added with `annotate_architecture.mjs`) |
| `unknowns` | What the evidence cannot settle, with the reason |
| `relationships` | `from` and `to` (component ids or technology ids), type, and classification (`verified` or `inferred`) with evidence |

## Coverage report (`coverage-report.schema.json`)

One entry per catalog capability, in exactly one state: `fully-covered`, `partially-covered`, `missing`, `covered-by-external-tool`, `not-applicable` or `unknown`. Each entry carries evidence ids, the covering skills (strong or weak), external tools and an explanation. `summary` counts the states.

## Recommendation set (`recommendation-set.schema.json`)

Each recommendation has:

| Field | Meaning |
|---|---|
| `id`, `action` | `R-01`; `create`, or `extend-existing` with a `target` |
| `name`, `purpose`, `responsibility`, `invocation` | The proposed skill. A model-invoked orchestrator is rejected by the schema |
| `taxonomy`, `discipline`, `technologies`, `capabilities` | Where it sits in the IT taxonomy and what it covers |
| `evidence`, `gap` | Verified finding ids, and the coverage gap in words |
| `existingSkillsEvaluated`, `compositionAlternatives` | Installed skills considered, with overlap level and decision; ways to compose instead |
| `dependencies`, `priority`, `confidence`, `expectedBenefit`, `complexity`, `status` | As named |

The set also holds:

- `considered`: groups with some evidence that were not recommended, with reasons;
- `previouslyRejected`;
- `dependencyGraph`: nodes, edges, `valid`, and `problems`.

## Run state (`factory-run.schema.json`)

Mode, level, status, stages (each with status, outputs and their sha256, executor and message), approvals (`AP-` ids, scope, decision, who, when), skills (status, recommendation, requirement, plan, approval, path, validation, evaluation, package) and errors.

## Evaluation suite and result

See [behavioral-evaluation.md](behavioral-evaluation.md).
