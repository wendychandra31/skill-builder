---
name: frontend-engineering
description: "Frontend engineering for React and TypeScript applications: component architecture, state management, typing of props and API data, accessibility, and frontend testing. Use when building, reviewing or restructuring React components or TypeScript frontend code."
metadata:
  version: "1.2.0"
---

# Frontend Engineering

Fixture: an installed frontend skill used by the discovery tests (acceptance tests 3 and 4). It stands in for a real team skill that already covers React and TypeScript frontend work, including component structure, typing and tests.

## Inputs

- The component or feature to build or review.

## Outputs

- Code changes or review findings tied to files.

## Workflow

1. Read the existing component structure and conventions. Done when the folder layout and state approach are known.
2. Separate UI components from domain logic. Done when each new unit has one role.
3. Write or update tests for the changed behaviour. Done when the tests fail before and pass after the change.

## Decision rules

| Condition | Action |
|---|---|
| Logic is shared by two components | Move it to a hook or module outside the components |
| Props come from an API | Type them from the API schema, not by hand |

## Anti-patterns

- **God component:** one component fetching, transforming and rendering.
- **Any escape:** typing API data as `any`.

## Verification

Run the type checker and the affected tests, and report their output.

## Completion criteria

- [ ] Types check and tests pass.
