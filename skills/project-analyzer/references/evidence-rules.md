# Evidence rules

How project-analyzer turns files into findings, and how to extend it. The rules are implemented in `scripts/lib/analyzer.mjs` and `scripts/lib/architecture.mjs`; this page explains them so a result can be checked by hand.

## Technology status

| Status | Evidence | Classification | Confidence |
|---|---|---|---|
| used | An import or defining construct in a source file (`from "react"`, `@RestController`, `import psycopg`) | verified | high |
| configured | A configuration file for the technology exists (`Dockerfile`, `.github/workflows/*.yml`, `jdbc:postgresql:` in `application.properties`, `provider = "postgresql"` in `schema.prisma`) | verified | high |
| declared-only | Only a package manifest lists it | inferred | low |

A declared dependency that is also used or configured gets a verified "declared" finding as well, so the manifest line is still cited.

## Finding sources

| Source | Meaning |
|---|---|
| `source-code` | A line in a source file |
| `configuration` | A configuration file, or a line in one |
| `package-manifest` | A dependency declaration |
| `directory-structure` | File counts by extension |
| `documentation` | A line in a README or other document (used for untrusted-content and secret warnings) |
| `skill-file` | An installed agent skill's `SKILL.md` |
| `scan-statistics` | Counts over the whole scan, such as the scan summary or an absence finding |
| `agent` | Reserved for reasoning an agent adds through `annotate_architecture.mjs` |

## Absence

"No tests" is a verified finding when the project has source files and every scanned file failed every test detector. Its confidence drops to medium when the scan hit the file limit, because unread files might hold tests.

## Components

- A component is a directory holding a package manifest. Infrastructure folders (Kubernetes, Terraform and similar) are components too.
- A monorepo root with workspaces is not a component itself.
- The component type follows its verified evidence:
  - `fullstack`: both UI and server evidence;
  - `frontend`: UI evidence only;
  - `backend`: routes, an API framework, or server-side code using a data store;
  - `infrastructure`: infrastructure files only;
  - `library`: a manifest with no application evidence.

## Relationships

| Relationship | Verified when | Otherwise |
|---|---|---|
| reads-writes / caches-in / publishes-to | The component imports the database, cache or broker client | inferred from configuration |
| integrates-with | The component imports a payment or AI provider SDK | none |
| packaged-by | The component has its own Dockerfile | none |
| depends-on | A compose file declares `depends_on` between the services | none |
| built-and-tested-by / deployed-by | A CI file names the component's path | inferred when the pipeline builds at the root |
| calls | never; matching client calls to routes is always an inference | inferred (high confidence when paths match) |
| deployed-by (Kubernetes) | never; matching an image name to a component is an inference | inferred |

## Unknowns the analyzer always checks

Deployment target, endpoint protection, database schema evolution, unrecognized file types and dependencies, skipped content, and the absence of recognized application code.

## Writing an extra detector

Create a JSON file with the same shape as `schemas/detector-catalog.json`, holding only a `detectors` array, and pass it with `--detectors <file>`:

```json
{
  "detectors": [
    {
      "id": "nim",
      "name": "Nim",
      "kind": "language-runtime",
      "capabilities": [],
      "files": [{ "path": "\\.nim(ble)?$" }]
    }
  ]
}
```

- `id` must be kebab-case and new.
- `kind` must be one of the catalog's kinds, and every capability must exist in `schemas/capability-catalog.json`.
- Patterns are JavaScript regular expressions. An invalid pattern stops the analysis with an error instead of being ignored.
