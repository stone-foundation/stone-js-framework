@AGENTS.md

# Claude Code notes

`AGENTS.md` above is the reference: principles, repository map, commands, and which rules are held by a check
and which are conventions. This file only adds what is specific to Claude Code. The two must not contradict
each other; when they seem to, `AGENTS.md` wins and this file is the one to fix.

## One worktree per task

Several sessions can work at once, and a `git switch` in a shared clone swaps the files under the others. So each
task gets its own worktree and its own branch, created from the current `main` of the remote:

```bash
git fetch origin
git worktree add ../<slug> -b <type>/<slug> origin/main
cd ../<slug> && pnpm install
```

`<type>` is one of the Conventional Commit types (`feat`, `fix`, `docs`, `chore`, `refactor`, `test`, ...), and CI
rejects any other branch name. `node_modules` is per worktree, so each one needs its own `pnpm install`, and
its own build before its tests (`pnpm --filter @stone-js/<pkg>... build`). Commit by named paths
(`git add <paths>`, then `git commit`). Do not push or open a pull request unless the person asked you to.

## Commits and hooks

Commit with the hooks on. The `pre-commit` hook runs lint-staged, which takes a transient stash of your
unstaged changes while it lints the packages you touched, then restores it: that is normal, do not "fix" it.
`commit-msg` runs commitlint: a header of at most 100 characters and every body line at most 100 characters.

## Skills and the reviewer

- The six `contrib-*` skills live in `.claude/skills/`, one folder each (the list, with when to use each, is in
  `AGENTS.md`). Claude Code loads them by name when a task matches; you can also name one yourself.
- The `reviewer` agent (`.claude/agents/reviewer.md`) reviews a change it did not write. Give it a commit range
  and the claim the change makes, never your own verdict, and let it try to break what the change says it holds.
- A session that was open before `.claude/` existed does not see these files: restart it.

## Memory

Claude Code's automatic memory is personal and per machine, and it is not part of this repository. What the
next contributor needs must be written in the repository, in the commit that causes it: a procedure in a skill, a
rule in `AGENTS.md`, a decision in the pull request that makes it. Do not rely on a note only you can read.
