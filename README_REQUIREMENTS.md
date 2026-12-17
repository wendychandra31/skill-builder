# README Requirements

Requirements for the root `README.md` of Agent Skills Factory. Check the README against this list whenever it changes.

## Required content

The README must:

- [ ] Explain the project's purpose and its two primary operating modes:
  1. Create Agent Skills from natural language.
  2. Analyze projects and discover missing skills (Analyze Only, Analyze and Propose, Analyze and Create).
- [ ] Describe the IT-only scope, the IT discipline taxonomy, and the excluded disciplines, as defined in sections 2 and 3 of the owner's IT scope requirements (kept outside the published repository).
- [ ] Explain the two skill classification dimensions (invocation and responsibility) from section 5 of that document.
- [ ] Name the reference repository and summarise what the factory adopts from it. Do not link to the owner's analysis document, which is not published.
- [ ] Explain the six core factory skills: `skill-factory`, `project-analyzer`, `skill-discovery`, `skill-creator` (the skill-generator role, ADR 0001), `skill-validator`, `skill-maintenance`.
- [ ] Explain the multi-agent architecture (user-invoked and model-invoked skills, orchestration, composability).
- [ ] Document supported platforms and their actual, tested compatibility limitations.
- [ ] Include architecture, security principles, installation instructions, examples, development setup, contribution guidelines, and roadmap.

## Accuracy rules

- [ ] Clearly distinguish implemented features from planned features.
- [ ] Never claim that an integration, skill, test, or installation method works unless it has been implemented and verified.
- [ ] Mark every platform as "Not yet tested" until it has been tested, and list its known limitations once it has.
- [ ] Run every command and example before publishing it.
- [ ] Do not link to files that do not exist yet; mark them as planned.

## Maintenance

Update `README.md` as implementation progresses, in the same change that:

- implements or verifies a skill, integration, or installation method;
- adds, tests, or drops a platform;
- finds a new compatibility limitation;
- changes security principles, contribution guidelines, or the roadmap.
