---
name: contrib-write-a-changeset
description: Record a user-facing change for versioning and release notes by writing a changeset file in .changeset/. Use it when a change touches anything published to npm (package source, a package README, a starter), before you open the pull request. Skip it for website, repository-root docs, CI and scripts changes.
---

# Write a changeset

A changeset is a small Markdown file in `.changeset/` that says which published packages changed, by how much, and why. The release workflow (`.github/workflows/release.yml`) turns the pending ones into a "Version Packages" pull request, the version bumps and the `CHANGELOG.md` entries. You never do that part.

## When

- Required: a change to the source, the README or the manifest of a published package, or to a starter. npm publishes a package's README, so a README-only change needs one.
- Not required: `stone-js-website`, the lab applications, repository-root documents, `.github/`, `scripts/`, `.claude/`.
- Published means `"private"` is not `true` in the package's `package.json`.

## The file

Create `.changeset/<kebab-case-slug>.md` by hand. `pnpm changeset` is interactive, so an agent cannot drive it.

```
---
"@stone-js/<package>": patch
---

fix(<package>): one line that says what changed, for a reader of the changelog

Optional paragraphs: what was wrong or missing, what the behavior is now, who can see the
difference. Say plainly when an application can notice the change.
```

- One line per package whose published content you changed. The group is `fixed` (`.changeset/config.json`), so naming one package moves all of them to the same version: that is expected, name only the ones you changed.
- The bump is `patch`. While the line is 0.x (`stone-js-core/package.json` starts with `0.`), the "Pre-1.0 changesets declare patch only" step of `.github/workflows/pr-checks.yml` fails the pull request on any line of `.changeset/*.md` shaped like `"@stone-js/x": minor` or `major`. The reason: one `minor` anywhere in a `fixed` group moves every package, and on a 0.x line the minor slot is the breaking slot, so it once took the whole set to 1.0.0. The step reads the whole file, so do not write such a line in the body either. The label `release: intentional bump`, which only the maintainer applies, waives it. Use `patch` for features too.
- From 1.0.0 that step no longer applies, and the bump follows `STABILITY.md`. The group still moves together, so say in the pull request which bump you mean and let the maintainer confirm.
- Names must be real workspace packages. `@stone-js/website` and `@stone-js/lab-*` are in `ignore`: a changeset may name only those, or none of them, never both kinds.
- Public text: English, no long dashes, no private detail, no comparison with another framework, no performance figure, "JavaScript and TypeScript" (never "TypeScript" alone), never the word "beta".
- One changeset per logical change, committed with the code in the same pull request.

## Check it

```
git add .changeset/<slug>.md
pnpm exec changeset status --since=origin/main
```

It prints "Packages to be bumped at patch" with the whole group. Two things to know, both observed:

- `--since` only sees files git knows, so `git add` the file first, or the answer is "NO packages to be bumped". Without `--since` it reads every file in `.changeset/`.
- A misspelt name fails with `Found changeset <slug> for package <name> which is not in the workspace`, and mixing an ignored package with a real one fails with `Mixed changesets that contain both ignored and not ignored packages are not allowed`.

To check the 0.x rule the way CI does:

```
grep -rlE '^ *.@stone-js/[^"'\'']+.: *(minor|major) *$' .changeset/*.md
```

No output means it passes.

## Never

- `pnpm run version-packages`, `changeset version` or `changeset publish`: the release workflow does them.
- Edit a `version` in a `package.json` or a `CHANGELOG.md` by hand.
- Delete another contributor's pending changeset.
