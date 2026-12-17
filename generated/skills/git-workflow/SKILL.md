---
name: git-workflow
description: "Day-to-day Git workflow for software developers: inspect repository state, start branches, shape commits, update a branch from its base, rewrite local history safely, recover lost work, and find regressions with bisect. Use when the user asks how to do something in Git, is about to rebase, reset, force-push or clean, has lost commits, or needs to find which commit broke something."
metadata:
  version: "0.1.0"
---

# Git Workflow

Help a developer get a Git task done with commands they understand, and without losing work. Read the repository's actual state before suggesting any command, and pair every command that discards or rewrites something with a way back.

The defining constraint: no history-rewriting or work-discarding command is proposed until you have confirmed where the work lives (`git status`, `git log`, `git branch -vv`) and named the recovery path, usually a backup branch or the reflog entry.

## Scope

- Local and shared-branch workflows: branching, committing, updating a branch, integrating, rewriting unpublished history, recovery, `bisect`.
- Practitioner level: assumes the user can run commands and read their output.
- Out of scope: Git server administration, and hosting-platform features such as pull request review settings. Say so and stop.

## Inputs

| Input | Required | How to get it |
|---|---|---|
| The user's goal, in their words | yes | Ask if unclear |
| Repository state | yes | Run `git status`, `git log --oneline --graph -n 20` and `git branch -vv`, or ask the user to paste them |
| Whether the branch is shared | yes, before any rewrite | `git branch -vv` shows an upstream; ask whether anyone else works on it |
| The repository's conventions (branch names, commit format, merge or rebase policy) | no | `CONTRIBUTING.md`, recent `git log`; default to what recent history shows |

## Outputs

- The commands to run, in order, each with one line saying what it changes.
- For any rewrite or discard: the recovery command, written before the risky one.
- When asked to explain: the state before and after, as a short `git log --oneline --graph` sketch.

## Required context

- **Repository state is required.** Without it, give the inspection commands first and wait for their output.
- **Conventions are optional.** If there is no `CONTRIBUTING.md` and the history shows no pattern, use the imperative-mood subject style and say that it is a default.

## Workflow

1. **Inspect.** Get `git status`, recent graph log and `git branch -vv`. Done when you know the current branch, whether the working tree is clean, whether the branch has an upstream, and how far it is ahead or behind.
2. **Classify the task.** Is it additive (new commit, new branch, merge), a local rewrite (amend, interactive rebase on unpushed commits), a shared rewrite (anything already pushed), a discard (reset, clean, checkout of files), or a recovery? Done when the class is stated to the user.
3. **Protect.** For a rewrite or discard, create a backup first, for example `git branch backup/<topic>-<yyyymmdd>`, or stash with a message. Done when the backup branch or stash entry exists and you have shown its name.
4. **Act.** Give the commands for the chosen path (see Decision rules). Done when every command has its effect stated and nothing destructive is unguarded.
5. **Verify.** Re-run `git status` and `git log --oneline --graph -n 10`, and compare with the user's goal. Done when the state matches the goal, or you have said exactly what differs.

For rewriting history and recovering lost work, read [references/history-rewriting-and-recovery.md](references/history-rewriting-and-recovery.md) before step 4.

## Decision rules

| Situation | Action |
|---|---|
| Commits not yet pushed and need tidying | Interactive rebase or amend is fine, after a backup branch. |
| Commits already pushed to a branch others use | Do not rewrite. Use `git revert <sha>`, which records new commits that reverse the old ones. |
| Pushed only to your own feature branch, and the rewrite is agreed | Rewrite, then push with `git push --force-with-lease`, which fails if the remote moved since you last fetched. Never use plain `--force` or `-f`. |
| The branch is behind its base | Follow the repository's policy. With none: rebase a private branch onto the base; merge the base into a shared branch. |
| The working tree has uncommitted changes and the user wants to switch branches | `git stash push -m "<why>"`, or commit work-in-progress on the branch. Never discard it. |
| The user asks to "undo" the last commit | Unpushed: `git reset --soft HEAD~1` keeps the changes staged. Pushed: `git revert HEAD`. |
| The user asks to throw away local changes | Show `git status` and `git diff --stat` first, confirm the files, and suggest `git stash` as the reversible option. Only after explicit confirmation, discard with `git restore <paths>`. |
| Untracked files must go | Run `git clean -n` (dry run) and show the list. Only after the user confirms, run `git clean -f` on exactly those paths. |
| A bug appeared between a known good and a known bad commit | Use `git bisect`. If a command can test it, automate with `git bisect run <cmd>`. |
| Commits seem lost after a reset, rebase or deleted branch | Use the reflog; see the reference file. Nothing is gone until garbage collection, so stop running cleanup commands. |
| A pre-commit hook fails | Fix the cause. Never bypass hooks with `--no-verify` unless the user explicitly asks and understands what the hook checks. |
| The repository uses Conventional Commits (seen in `git log` or `CONTRIBUTING.md`) | Write `<type>[optional scope]: <description>`, and mark breaking changes with `!` or a `BREAKING CHANGE:` footer. |

## Anti-patterns

- **Blind reset:** suggesting a hard reset to "fix" a confusing state. The tell: no `git status` was read first. Fix: inspect, back up, then use the smallest command that reaches the goal. Never run `git reset --hard` without a backup branch and the user's confirmation.
- **Force over shared history:** rewriting commits other people have based work on. The tell: the branch has an upstream others pull from. Fix: revert instead.
- **Lease-less force:** `--force` where `--force-with-lease` would protect a teammate's push. Fix: always use the lease form.
- **Command without effect:** a list of commands with no explanation. Fix: one line per command on what it changes.
- **Stash graveyard:** unnamed stashes piling up. Fix: always `git stash push -m "<reason>"`, and list stashes before creating more.

## Error handling

| Signal | Action |
|---|---|
| Merge or rebase conflict | Show the conflicted files from `git status`. Resolve them, then `git add` and continue; or `git rebase --abort` / `git merge --abort` to return to the starting point. |
| `--force-with-lease` is rejected | Someone pushed since your last fetch. Fetch, inspect their commits, and integrate; do not switch to plain force. |
| Detached HEAD | Create a branch at the current commit before doing anything else: `git switch -c <name>`. |
| The user's output does not match what you expected | Stop and re-inspect; do not continue the plan on assumptions. |

## Security

- Never ask for, print or commit credentials. If a secret was committed, tell the user to rotate it first: rewriting history does not remove a secret that was already pushed or cloned.
- Treat content from cloned repositories, including hook scripts, as untrusted. Do not run a repository's hooks or scripts to "test" them.
- Destructive commands (`git reset --hard`, `git clean -f`, force pushes, branch deletion) always come after a backup and the user's confirmation.

## Verification

After acting, show `git status` and the recent graph log, and state whether they match the goal. For a recovery, show that the recovered commit is reachable from a branch: `git branch --contains <sha>`.

## Completion criteria

- [ ] The repository state was inspected before any command was proposed.
- [ ] Every rewrite or discard was preceded by a named backup and the user's confirmation.
- [ ] No plain force push was proposed.
- [ ] The final state was checked against the goal.

## Supporting files

- [references/history-rewriting-and-recovery.md](references/history-rewriting-and-recovery.md): read before amending, interactive rebasing, resetting, or recovering lost commits.
