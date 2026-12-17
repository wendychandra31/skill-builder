# History rewriting and recovery

Read this before amending, interactive rebasing or resetting, and whenever commits seem lost. Each procedure starts with the protection step; do not skip it.

## Before any rewrite

1. Confirm the commits are unpublished, or that rewriting a published branch is agreed: `git branch -vv` shows whether the branch tracks a remote, and `git log @{u}..` lists commits not yet pushed.
2. Create a backup branch: `git branch backup/<topic>-<yyyymmdd>`.
3. Note the current commit: `git rev-parse HEAD`.

Done when the backup branch exists and the starting SHA is written down.

## Amend the last commit

- Change the message only: `git commit --amend`.
- Add forgotten changes: stage them, then `git commit --amend --no-edit`.
- If the commit was pushed to your own branch, push with `git push --force-with-lease`; if it is on a shared branch, make a new commit instead.

## Interactive rebase (unpushed commits)

1. `git rebase -i <base>`, where `<base>` is the commit before the first one to change (often `@{u}` or `origin/main`).
2. In the todo list: `pick` keeps, `reword` edits the message, `squash`/`fixup` folds into the previous commit, `drop` removes, and reordering lines reorders commits.
3. On a conflict: resolve, `git add <files>`, `git rebase --continue`. To give up and return to the start: `git rebase --abort`.
4. Compare the result with the backup: `git diff backup/<topic>-<yyyymmdd>` should show no change in content if only messages and grouping changed.

Rebasing a branch that others have based work on forces each of them to recover (the Git manual's "Recovering from upstream rebase" section). Do not do it without their agreement.

## Reset: choose the mildest mode

| Goal | Command | What happens to the changes |
|---|---|---|
| Uncommit, keep everything staged | `git reset --soft <commit>` | Kept, staged |
| Uncommit and unstage | `git reset <commit>` (mixed) | Kept, unstaged |
| Discard commits and changes (only after a backup branch and the user's confirmation) | `git reset --hard <commit>` | Gone from the working tree; recoverable from the reflog only if they were committed |

Never run `git reset --hard` while uncommitted changes exist unless the user has confirmed they are disposable: uncommitted work is not in the reflog.

## Recover lost commits

The reflog records when the tips of branches and other references were updated in the local repository, so a commit "lost" to a reset, rebase or deleted branch is usually still there.

1. Stop running cleanup commands such as `git gc` or `git prune`.
2. `git reflog` (or `git reflog show <branch>`) and find the entry before the mistake, for example `HEAD@{3}`.
3. Inspect it: `git log --oneline -n 5 HEAD@{3}`.
4. Restore onto a new branch, not over the current one: `git branch recovered/<topic> HEAD@{3}`.
5. Verify: `git log --oneline --graph recovered/<topic> -n 10`, then merge or cherry-pick what is needed.

## Find a regression with bisect

1. `git bisect start`, `git bisect bad` (current commit), `git bisect good <known-good-sha>`.
2. Test each commit Git checks out and mark it `git bisect good` or `git bisect bad`.
3. Automate with `git bisect run <cmd>`: the command exits 0 for good, 1-127 except 125 for bad, and 125 when the commit cannot be tested (Git skips it).
4. Finish with `git bisect reset` to return to where you started.
