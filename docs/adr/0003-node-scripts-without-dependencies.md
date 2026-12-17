# Node.js scripts with no dependencies

The implementation brief suggested Python scripts (`validate_skill.py` and others). The development machine had no Python interpreter (only the Microsoft Store placeholder answered), and installing one needed the user's permission. Node.js 24 was installed. Scripts that cannot be run cannot be verified, and the brief forbids claiming results that were not executed.

Decision: the tooling is written as Node.js ES modules (`.mjs`) that use only the standard library. The script names mirror the brief (`validate_skill.mjs` for `validate_skill.py`, and so on). The minimum runtime is Node.js 22, which provides `node:test`, `zlib.crc32` and test-file globbing.

Consequences:

- Nothing to install: no `npm install`, no lockfile, no supply-chain surface.
- The YAML parser and JSON Schema validator are small in-repo implementations. Each accepts a strict subset and fails loudly on anything outside it: an unsupported YAML construct is a parse error, and an unsupported schema keyword throws. Neither silently passes input it does not understand.
- A user without Node falls back to the manual checklist in `workflows/validate-generated-skill.md`, and results are labelled as manual.

Revisit if contributors need Python-only tooling. A Python port should reuse the same schemas and finding codes, so both implementations agree.
