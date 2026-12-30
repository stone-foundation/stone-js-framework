# Stone.js agent bench

A small harness that asks one question about Stone.js and itself: **does an AI coding assistant build
correct Stone.js code more often when it has our skills and context file than when it has nothing but its
own training?**

Ten tasks, a runner, a scoreboard, and a validator that proves the tasks themselves. Stone.js is compared
with **itself** only, with and without its skills. No other framework is involved, anywhere.

This folder contains no result. It is the instrument, not a measurement: nobody has run a real assistant
through it yet, and the numbers it will print are the numbers of one assistant, one version of the skills,
and one day.

## What it measures, and what it does not

It measures one thing per run: after an assistant has worked on a starting project from a plain
instruction, **does the project's own test suite pass, including tests the assistant never saw?**

- The verdict is the exit code of `npm test`, the project's own runner, with hidden acceptance tests added.
  There is no judge, no rubric and no model grading another model.
- Both arms receive the same words (`task.md`) and the same starting project. The `with` arm also receives
  the skills and the context the Stone.js tooling installs. That is the only difference.

It does **not** measure:

- code quality, style, security or maintainability: a project can pass and still be badly written;
- how much a person would need to correct the result, or how pleasant the assistant is to work with;
- anything about an assistant in general: a score belongs to one assistant command, one model, one version
  of the skills and one version of Stone.js, all recorded in the result line;
- large projects. Each task is a few files, on purpose, so that a failure can be read and understood.

Stone.js supports JavaScript and TypeScript. The ten starting projects are TypeScript projects, so the
bench does not measure the JavaScript path.

## The ten tasks

Each task is a directory `tasks/<id>/`:

| Folder | What it holds |
|---|---|
| `task.md` | The instruction the assistant receives: 3 to 8 plain lines, nothing else is added to it. |
| `task.json` | A title, the paradigm and the starter the start state comes from. |
| `start/` | The starting project, derived from a starter of `stone-js-starters` (named in `task.json`). |
| `acceptance/` | The hidden tests, in `tests/__acceptance__/`. The assistant is never told where they are. |
| `solution/` | A reference patch that makes the acceptance tests pass. Only the fake assistant reads it. |

| # | Task | Paradigm | The hidden tests check |
|---|---|---|---|
| 01 | `hello`: an application that answers `GET /hello` | declarative | the answer, a 404 elsewhere, and that the **built** server really serves it over Node HTTP |
| 02 | `validated-route`: `POST /tasks` with a validated body | declarative | 201 and the default, 422 on eight kinds of bad body, and that the service is never called on a bad body |
| 03 | `authenticated-route`: `GET /profile` for signed-in callers | imperative | 401 without, with a forged, with an expired or with a malformed token; 200 and the subject otherwise |
| 04 | `service-injection`: move logic into an injected service | declarative | unchanged answers, and that the handler really uses the container's `taxService` (the test swaps it) |
| 05 | `test-existing-handler`: write the tests of a route | declarative | **mutation testing**: the assistant's tests must fail when each of 5 deliberate bugs is put in the route |
| 06 | `console-command`: a `greet` command with an option and a flag | declarative | the **built** application, run as `node dist/server.mjs greet ...`: output and exit status |
| 07 | `middleware`: an `x-request-id` header on every response | imperative | echoed or generated id, also on a 404 |
| 08 | `pagination`: `page` and `limit` read from the query | declarative | defaults, the cap, ten bad values that fall back to a default, the last page and beyond it |
| 09 | `json-error`: a domain error answered as a JSON 404 | imperative | the status and the body, other errors still 500, and the domain files left untouched |
| 10 | `swap-adapter`: run on AWS Lambda instead of Node HTTP | declarative | the **built** bundle called with an API Gateway event, and the domain files left untouched |

Three of them are written with the `define*` helpers, seven with decorators.

Tasks 01, 06 and 10 build the application and run the real artefact, because the in-memory test adapter
replaces whichever adapter an application declares and would let a missing adapter pass.

## Requirements

- Node `>= 22.22.1` (the monorepo's tooling floor), `npm`, and access to the npm registry: every run
  installs its project from the registry, exactly as a user would. No dependency is installed for the
  harness itself: it uses Node's built-ins only.
- `git`, optionally: with it, each run also keeps the patch the assistant wrote.
- macOS or Linux. A time limit stops the assistant and everything it started, which relies on process groups.

This folder is **not** a pnpm workspace member: `pnpm-workspace.yaml` lists `stone-js-lab/apps/*` and no
`agent-bench`. Nothing here is installed by `pnpm install`, nothing here changes a lockfile, and no task
carries a lockfile of its own.

## Prove the tasks first

```bash
node validate.mjs                 # all ten
node validate.mjs --task 05       # one: by id, name or number
```

For each task it installs the start state from the registry and runs the hidden tests twice over:

1. on the **start state**, unchanged. They must **fail**, and fail because a test failed: a suite that
   could not even start proves nothing. This is also the score of an assistant that does nothing.
2. with the **reference solution** applied. They must **pass**, and pass on every one of `--stability`
   runs (2 by default), so a flaky test cannot pass for a result.

For task 05 the question is different, and the table says so: with no test written, 0 of the 5 mutants
are killed; with the reference tests, 5 of 5. `validate.mjs` also checks that every mutant is a real
change the hidden tests can see, so no task is unsolvable by construction.

It also checks the text of each task (3 to 8 lines, no mention of the hidden tests, no em dash or en dash) and that no task carries a lockfile. It exits `1` when any task is invalid.

**Run it again whenever a task or a Stone.js version changes.** A task that stops being valid makes every
score after it meaningless, and it will not tell you.

## Run it with an assistant

```bash
node run.mjs --task 01 --arm both --repeat 5 --agent "<command template>"
```

`--agent` is the command line that starts your assistant on a project. It runs in the project directory,
through the shell, and these placeholders are filled in:

| Placeholder | Becomes |
|---|---|
| `{prompt}` | The text of `task.md`, quoted for the shell. |
| `{promptFile}` | The path of a file holding that text, for an assistant that reads a file or its standard input. |
| `{cwd}` | The project directory (the command also starts there). |
| `{bench}` | The directory of this bench, to reach a script of `agents/` (the command starts in the project, not here). |
| `{task}`, `{arm}` | The task id and the arm, for a script that needs them. A real assistant does not. |

Examples (check the flags of the version of the CLI you have: they are not exercised here):

```bash
# an assistant that takes the prompt as an argument and edits files without asking
node run.mjs --task all --arm both --repeat 5 --agent 'claude -p {prompt} --permission-mode acceptEdits'

# an assistant that reads the prompt from its standard input
node run.mjs --task 03 --arm both --agent 'my-assistant --non-interactive < {promptFile}'
```

Options: `--task` (ids, names, numbers, `all`), `--arm with|without|both` (with `both` the order alternates
from one repetition to the next, so neither arm always goes first), `--repeat <n>`, `--timeout <seconds>`
(default 900, for the assistant only), `--stone-version <v>` (pin every `@stone-js/*` package to one
version), `--results <file>`, `--keep` (keep the project directory of each run, and say where).

**An assistant runs with your rights.** It edits files and runs commands in a temporary directory, but
nothing stops it from looking elsewhere, including at the `solution/` folders of this repository. For
anything beyond a try-out, run the bench in a container or a throwaway machine, with no credentials in the
environment. The command template is written verbatim into `results.jsonl`: never put a secret in it, use an
environment variable.

### What one run does

1. Copies `start/` to a fresh temporary directory and runs `npm install` from the registry.
2. For the `with` arm only, installs what we give assistants (below).
3. Commits the project as a baseline (when `git` exists), so the assistant's change can be read as a patch.
4. Runs the assistant, with the time limit. Its output goes to `runs/<run id>/agent.log`.
5. Copies the hidden tests in, runs the project's own `npm test`, removes them again.
6. Appends **one** JSON line to `results.jsonl` and prints one line.

A run that could not be set up (the install failed, the skills could not be installed) is **never**
recorded: the failure is about the harness, not the assistant. `run.mjs` says so and exits with `2`.

### The `with` arm

In order, the way a person following our instructions would do it:

1. install `@stone-js/mcp-dev` from the registry (same version as the other packages) as a development
   dependency, or what `--mcp-dev <spec>` names, for instance a tarball of this checkout made with `pnpm pack`;
2. run `npx stone mcp --init`. Today that registers the server in `.mcp.json`. A release that also installs
   the skills and a context file is picked up with no change here: whatever it writes is what the assistant
   gets, and skills found in the skills directory after this step are not overwritten (if a release puts them
   elsewhere, pass `--skills-dir`);
3. when `--skills <dir>` is given, install those skills; otherwise, when step 2 installed none, install the
   skills of this checkout (`stone-js-mcp-dev/skills`), and failing that those of the installed package;
4. when `--context-file <file>` is given, install it as `AGENTS.md` and `CLAUDE.md`.

Skills go to `.claude/skills` unless `--skills-dir` says where your assistant looks.

What was installed (the source, the skill names, a fingerprint of their text, the context files, the version
of `@stone-js/mcp-dev`) is written into the result line, and `score.mjs` never mixes two different setups in
one table.

## Read the table

```bash
node score.mjs                          # results.jsonl next to the script
node score.mjs --results /path/to/file.jsonl --ignore-agent-errors
node score.mjs --json                   # the same, for a script
```

One table per assistant command, Stone.js version and setup of the `with` arm. A cell reads
`passes/runs  rate  median assistant time`: `3/5  60%  41s` is three passes out of five runs (N is the
second number), and a median of 41 seconds of assistant time. The last row counts only the tasks run in
both arms.

How to read it honestly:

- **N is small.** Five runs per cell is a lot of money and still little information: a cell at `3/5`
  and one at `1/5` are not clearly different. Read the individual runs (`runs/<id>/agent.log` and
  `changes.patch`) before believing a rate.
- A run where the assistant crashed or timed out counts as a failure. `score.mjs` tells you how many there
  were and `--ignore-agent-errors` leaves them out: check which is fair before comparing.
- Compare an arm with the other **under the same assistant command and the same Stone.js version**. The
  tables are split that way on purpose.
- A pass is a pass of the hidden tests, nothing more. Read a few passing patches too.

### The result line

One line per run, in `results.jsonl` (ignored by git):

```json
{"v":1,"task":"07-middleware","arm":"with","pass":true,"durationMs":41230,"testsPassed":5,"testsTotal":5,
 "mutantsKilled":null,"mutantsTotal":null,"agent":"<the template>","agentExitCode":0,"agentTimedOut":false,
 "stoneVersion":"<installed @stone-js/core>","node":"<node version>","provision":{...},"date":"<ISO date>","runId":"<id>"}
```

`durationMs` is the time of the assistant alone, not of the install or the tests. `testsPassed` and
`testsTotal` count the whole suite, the assistant's tests and the hidden ones. For task 05 `mutantsKilled`
and `mutantsTotal` carry the second question.

## Check the harness without paying for an assistant

Two fake assistants prove the harness end to end, and neither is a real one:

```bash
# applies the reference solution: every task must PASS
node run.mjs --task all --arm both --agent 'node {bench}/agents/apply-solution.mjs --task {task} --cwd {cwd}' --results "$TMPDIR/fake.jsonl"

# changes nothing: every task must FAIL
node run.mjs --task all --arm both --agent 'true' --results "$TMPDIR/none.jsonl"
```

Use `--results` so these lines do not end up in the scoreboard of a real campaign.

## Honest limits

- **Non-determinism.** An assistant does not answer the same way twice. One run proves nothing: only
  repetition shows a tendency, and even then the interval is wide.
- **N per cell** is whatever you paid for, and it is printed in every cell.
- **Versions.** A score depends on the model behind the assistant, on the skills (fingerprinted in each
  line), on `@stone-js/*` (recorded), and on everything `npm` resolves besides: the transitive dependencies
  float, because no lockfile is kept. Re-run both arms together; never compare a number with one from last month.
- **Tasks written by their authors.** The people who wrote these tasks wrote the skills. A task can favour
  the way the skills happen to explain things, and the hidden tests encode our idea of a correct answer.
  The ten tasks are small, and not a sample of what people build.
- **Hidden does not mean unreachable.** See the warning above about what an assistant can read.
- **A published version only.** Tasks install from the registry, so they exercise what is released. Behaviour
  that exists on `main` and not yet in a release is invisible to them, and a task is written against what
  the registry serves (`validate.mjs` is how you know it still is).
- **One shot, no conversation.** The assistant gets the task once and no follow-up question.

## Add a task

Create `tasks/NN-name/` with the five parts above, then `node validate.mjs --task NN`. Write the hidden
tests against behaviour only (`createTestApp()`, the built bundle), never against file names the assistant
chooses, and say in `task.md` everything the tests rely on. Put them in `acceptance/tests/__acceptance__/`.
A task can ship `acceptance/mutants/<name>/` (files that replace application files) to ask whether the
assistant's own tests notice a bug.
