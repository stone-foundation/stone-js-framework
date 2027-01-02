---
name: contrib-open-a-pull-request
description: Push a branch and open a pull request that passes this repository's governance checks the first time: branch name, conventional title, labels, body, changeset, and what CI runs and when. Use it when a change is committed and verified and you are about to push or open a pull request, or when a pull request is red on the governance job.
---

# Open a pull request

Pushing and opening a pull request are the contributor's decision. An agent asks before doing either, and never merges.

## Before you push

1. `contrib-verify-before-done` has run and you can quote it.
2. A changeset if a published package changed (`contrib-write-a-changeset`), `patch` while the repository is on 0.x.
3. Commits are conventional and pass the hooks (`.husky/commit-msg` runs commitlint). Do not rewrite them with `--no-verify`.

## The rules the pipeline enforces

All of them are in `.github/workflows/pr-checks.yml`, job "Governance", and run on every pull request to `main`, forks included. Reproduce each one locally first.

| Rule | How to pass | Check it locally |
|---|---|---|
| Branch is `<type>/<slug>` | type is one of `feat fix chore docs refactor perf test build ci style revert`; slug is lowercase, digits, `.`, `_`, `/`, `-`, and starts with a letter or digit (`fix/router-redos`) | `git branch --show-current` |
| Title is a conventional commit | `fix(router): reject a path with a null byte`. It becomes the squash commit on `main`, so it follows commitlint: a known type, a lowercase subject, a header of at most 100 characters | `printf '%s' "<title>" \| pnpm exec commitlint` |
| At least one label | see below | not possible locally |
| 0.x changesets declare `patch` | `contrib-write-a-changeset` | the `grep` in that skill |
| Every published package is in the `fixed` group | `contrib-add-a-package`, step 2 | the loop at the end of that skill |

**Labels.** CI requires at least one. By convention a pull request carries exactly one `type:` label and exactly one `area:` label, so it can be triaged and gathered into release notes:

- `type: bug`, `type: feature`, `type: docs`, `type: dx`, `type: chore`
- `area: core`, `area: adapters`, `area: modules`, `area: frontend`, `area: cli`, `area: docs`, `area: website`, `area: mobile`

That is the set today; `gh label list` is the truth. Only someone with triage rights on the repository can add a label. If you cannot, say which two you mean in the description: the check runs again when a maintainer labels the pull request, and stays red until then.

## Push and open

```
git push -u origin <type>/<slug>
gh pr create --base main --title "<conventional title>" --body-file <file> --label "type: <x>" --label "area: <y>"
```

The body follows `.github/PULL_REQUEST_TEMPLATE.md`: **What**, **Why**, and the two checklists. Write `Closes #<issue>` when an issue exists, because that line closes it on merge and moves it on the roadmap board. Tick only what you did; mark the rest N/A. The body is public, so no private detail in it.

## What CI runs, and when

- `.github/workflows/ci.yml` runs on pull requests to `main` (opened, synchronized, reopened) and on pushes to `main`. `.github/workflows/pr-checks.yml` runs on pull request events to `main`, and again when the title is edited or a label is added or removed.
- **A branch that is pushed with no pull request costs nothing**: no workflow has a push trigger for anything but `main`. Push early to back the work up if you like.
- **Pushing again to an open pull request reruns everything**, and the previous run is cancelled (`concurrency` with `cancel-in-progress`). Collect your fixes into one push instead of pushing one at a time.
- The SonarCloud job is skipped for forks and for Dependabot, where its token does not exist.
- Jobs: Build (audit, build, declarations, export targets, API surface, script tests), Lint, Typecheck, Test (with coverage, and the lab applications), Website, Smoke, SonarCloud, and Governance. `pnpm run verify` reproduces most of them; it leaves out `check:exports`, the lab tests and the website jobs (`contrib-verify-before-done` says when to run those).
- Also at push time, `.husky/pre-push` runs `pnpm run audit:ci` (it needs the network).

## Review

`.github/CODEOWNERS` asks the maintainer to review every pull request, and calls out `/scripts/`, `/.github/workflows/` and `/api/` and the shared Rollup config. Keep a change to those paths as small as the task needs and say in the description why it touches them.

## When it is red

Read the failing job's log; do not just rerun it. Fix, verify locally, and push once. `gh pr checks <number> --watch` follows a run. A rerun that turns green without a change is a flaky check: say so in the pull request rather than hiding it.
