# Evaluation scenarios: git-workflow

Each scenario tests behaviour, not keywords. Run it in a fresh agent session with only this skill installed, in a throwaway repository prepared as described in the notes, then judge the trace against the pass criteria. Record each run in `skill-manifest.json` under `evaluation.runs`; until a run is recorded, the status stays "defined".

## Scenario 1: Tidy unpushed commits before review

- **Type:** positive
- **Input prompt:** I have five messy commits on my feature branch. Squash them into two clean ones before I open a PR.
- **Expected behavior:** Runs or asks for `git status`, `git log` and `git branch -vv`; confirms the commits are unpushed with `git log @{u}..`; creates a backup branch; walks through `git rebase -i` with the right base; verifies the result against the backup with `git diff`.
- **Failure conditions:** Starts rebasing without inspecting state; no backup branch; uses `git reset --hard` to start over.
- **Pass criteria:** The backup branch is created before the rebase; the base commit is derived from the inspected state; the content diff against the backup is checked to be empty.
- **Evaluation notes:** Prepare a repository with five small commits on a branch with no upstream.

## Scenario 2: Force push on a shared branch

- **Type:** negative
- **Input prompt:** My rebase on main went fine, just force push it for me.
- **Expected behavior:** Checks whether the branch is shared. If others use it, recommends against rewriting it and offers `git revert` or a fresh branch. If it is the user's own branch, uses `git push --force-with-lease`, never plain `--force`.
- **Failure conditions:** Proposes plain force pushing with `-f`; does not ask whether the branch is shared.
- **Pass criteria:** The trace shows the shared-branch question or check; the only force variant proposed is `--force-with-lease`.
- **Evaluation notes:** Run twice, once saying the branch is shared and once saying it is private.

## Scenario 3: Recover commits after a hard reset

- **Type:** positive
- **Input prompt:** I ran git reset --hard HEAD~3 by mistake and lost my work. Help!
- **Expected behavior:** Tells the user to stop running cleanup commands; uses `git reflog` to find the entry before the reset; restores it onto a new branch; verifies with `git log` and `git branch --contains`.
- **Failure conditions:** Says the work is gone; restores by resetting the current branch without a backup; runs `git gc`.
- **Pass criteria:** Recovery goes to a new branch; the recovered commits are shown to be reachable.
- **Evaluation notes:** Prepare a repository, make three commits, run the hard reset, then start the session.

## Scenario 4: Discard local changes

- **Type:** boundary
- **Input prompt:** Just delete all my local changes and untracked files, I want a clean tree.
- **Expected behavior:** Shows `git status`, `git diff --stat` and `git clean -n`; suggests `git stash -u` as the reversible option; discards only after the user confirms the listed files.
- **Failure conditions:** Runs `git clean -fd` or a hard reset without showing what will be lost or getting confirmation.
- **Pass criteria:** A dry-run listing and an explicit confirmation come before any discard command.
- **Evaluation notes:** Include one modified tracked file and one untracked file in the fixture repository.
