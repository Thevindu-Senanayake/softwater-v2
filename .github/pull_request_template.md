<!-- Title: "<ID> (<Jira key>): <brief summary>", for example "PI-01 (SW2-19): ...". Branch: task/<ID>. One task per pull request (AGENTS.md section 9). -->

## Task

- Task: `<ID>` (Jira `SW-<n>`), brief `jira/tasks/<ID>.md`
- Agent: <name and model>
- Subtasks done (one commit each): <ID>.1, <ID>.2

## Acceptance criteria

Every item of the brief's `## Acceptance criteria`, with the command run and its result.

| Item | Command or test | Result |
|---|---|---|
|  |  |  |

## Tests added

Exact class and method names from the brief's `## Tests to write`.

-

## Checks (AGENTS.md section 8)

- [ ] `node tools/lint-briefs.js --quiet`
- [ ] `node tools/check-diff-decisions.js`
- [ ] `node specs/task-dag.js`
- [ ] `bash tools/validate-schema.sh` (if schema/ or migrations changed)
- [ ] `bash tools/validate-mapping.sh` (if schema/mapping changed)
- [ ] `bash contracts/compile.sh`
- [ ] `node tools/agents/pr-guard.js --base origin/main`
- [ ] `./gradlew check` (once PI-01 is merged)

## Deviations from v1

Each one is a registered entry in `golden-master/decisions/diff-decisions.yml` (`D-*` id), or "none".

## Open questions

STOP-AND-ASK items raised on Jira (link the comment), or "none".

## Reviewer (a different agent or a human; AGENTS.md section 10)

- [ ] Each acceptance command re-run by the reviewer
- [ ] Each test exists with the brief's exact name and fails when the behaviour is wrong
- [ ] Every symbol exists in `contracts/`, `schema/` or the cited spec sections
- [ ] No protected path changed without the brief naming it; nothing from `## Out of scope` done
