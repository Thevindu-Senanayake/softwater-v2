# AGENTS.md: rules for every coding agent on the Softwater v2 rewrite

This file is read by Claude Code (through `CLAUDE.md`), Codex, Cursor, Gemini and other coding agents. Follow it
exactly. The human runbook for the orchestrator is `docs/agents/workflow.md`.

## 1. What this repository is

- The design and plan of the v2 rewrite of the Softwater backend: `specs/` (design), `contracts/` (compilable
  cross-module interfaces), `schema/` (Flyway SQL and the v1-to-v2 mapping), `jira/tasks/*.md` (139 task briefs, one per
  Jira task), `golden-master/decisions/diff-decisions.yml` (registry of intentional differences from v1), `tools/`
  (checkers). Application code is added task by task, starting with T0-SPIKE-A.
- The v1 system at `$V1_REPO` (default `../softwater-backend` next to the main checkout, D-086; from a worktree it is the
  absolute path in your prompt) is **read-only for every agent**: read the v1
  files a brief cites, never change, commit to, branch or push the v1 repository.
- **Tasks V1-01..V1-08 (module `v1`, epic SW-1 of the old Jira project SW; not in SW2) are out of scope for agents.** The dispatcher never offers them; if you
  are given one anyway, do not start it and tell the human. No v2 task depends on them.
- Jira project SW2 is the status source. Each task has the label `task-<id in lower case>` and its brief is the source of
  truth for its description. Release candidate: 2026-12-31 (tier 1). Tier 2 is a projection to 2027-03-12.

## 2. Order of authority

`contracts/` and `schema/` (compiled and validated) > `specs/00-DECISIONS.md` > `specs/06-contracts.md` > the module spec >
the task brief > this file > your own judgement. If two sources disagree, report the contradiction (section 6); never
pick one silently.

## 3. One task at a time

1. **Get a task.** You are given a prompt from `tools/agents/out/prompts/<ID>.md`, made by `node tools/agents/ready.js`.
   Work only on that task. A task is ready when its Jira status is To Do, it has no `agent-*` label and every
   `depends_on` task is Done.
2. **Claim it.** Set the Jira issue to **In Progress** and add the label **`agent-claimed`** (Atlassian MCP tools or the
   Jira UI). If the issue is already In Progress or carries an `agent-*` label, stop: someone else has it.
3. **Work in your worktree** on branch `task/<ID>` (made by `ready.js --worktrees`). Never commit to `main`.
4. **Read the whole brief** `jira/tasks/<ID>.md`, then every file in its `## Read first` list. Do not rely on memory of
   other sources. Check every item of `## Preconditions` with its command; if one fails, STOP-AND-ASK (section 6).
5. **Do the subtasks in order** (the `## Subtasks` table). One commit per subtask, message `<ID>.<n>: <subtask summary>`.
   Run the subtask's acceptance check before you start the next one. A task without subtasks is one commit or more,
   each message starting `<ID>: `.
6. **Finish.** Every item of `## Acceptance criteria` is green and every test of `## Tests to write` exists and passes.
7. **Run the checks** in section 8, push the branch, open a pull request (section 9) and move the Jira issue to
   **In Review**.
8. **Never set Done yourself.** The task becomes Done when the reviewer approves and the pull request is merged.

## 4. Rules from the brief template (they apply to every task)

- Do not invent class names, method signatures, table or column names, endpoints, error codes, permissions or events.
  Every symbol you use must exist in `contracts/`, in `schema/*.sql`, or in the spec sections the brief lists. If one is
  missing, stop and write the gap into a Jira comment instead of improvising.
- Follow `specs/00-ARCHITECTURE.md` module rules: only call another module through its `api` package.
- Money is `BigDecimal` scale 2, never `double`. Time comes from the injected `Clock`. Ids and tenant context follow
  `specs/06-contracts.md`.
- Write the listed tests before or together with the code. The task is not done while any acceptance item is red.
- Facts about Spring Boot 4, Jackson 3 and Modulith 2 are PROVISIONAL until the T0-SPIKE tasks are Done; check
  version-specific snippets against `docs/boot4-spike.md` once it exists.
- `specs/00-ARCHITECTURE.md` s8 (definition of done) and s8a (acceptance rule) apply. No TODO or FIXME without a Jira key,
  no commented-out code.
- Do only what the brief asks. Its `## Out of scope` list names the task that owns each neighbouring change.

## 5. Files you may change

- Only files named in the brief's `## Files to create or modify` table, plus test files the brief's tests need.
- **Protected paths** change only when the brief's table names them: `specs/`, `jira/`, `contracts/`, `schema/`,
  `golden-master/`, `.github/`, `AGENTS.md`, `CLAUDE.md`, `docs/agents/`, `tools/agents/`, `tools/jira/`. The pull
  request check `agent-guard` enforces this (`tools/agents/pr-guard.js`). A human may allow an exception with the
  pull request label `spec-change`.
- Never add the labels `spec-change` or `maintenance` yourself; only the maintainer does. `maintenance` marks the
  maintainer's own upkeep pull requests (docs, tools, workflow) that are not a task.
- Never edit a task brief or a spec to make your work pass. If a brief is wrong, STOP-AND-ASK.
- Shared files have one owner each. For example, `.github/workflows/ci.yml` is created by PI-01 and `.gitignore` is
  owned by PI-01 (it already exists, G-91); both are extended only by the tasks whose briefs list them (`ci.yml`: PI-02, PI-08, TM-00, TM-01, TM-09, TM-10, TM-12, TM-13,
  TM-14).
- Secrets: never open, print, copy or commit the value of any `.env*` file, key or token, in either repository.
  Credential rotation is human gate HG-8.

## 5a. Commits

- **No co-author lines.** Never add `Co-Authored-By:`, `Signed-off-by:` for an agent, "Generated with" lines or any other
  trailer or text naming an agent, model or tool. The commit author is the repository's configured git identity; do not
  change `user.name` or `user.email`.
- **Every commit is signed** with the signing key already configured for this repository (`commit.gpgsign=true`).
  Never use `--no-gpg-sign`, `-c commit.gpgsign=false` or any other way to skip signing, and never change the signing
  configuration. If signing fails, stop and tell the human (section 6); do not commit unsigned.
- Do not amend or rebase commits that are already pushed. The one exception: when the human asks you to bring your
  branch up to date, `git fetch` and `git rebase origin/main` (each rebased commit is signed again), then
  `git push --force-with-lease` to your own `task/<ID>` branch. Never force-push anything else, and never use GitHub's
  "Update branch" button.
- `pr-guard` rejects co-author trailers and unsigned commits on your branch. Pull requests are merged with rebase.

## 6. STOP-AND-ASK

Stop and ask instead of guessing when any of these happen: a precondition fails; an item marked STOP-AND-ASK in the
brief's `## Assumptions and open questions` affects your work; a symbol, file or fact you need is missing; two sources
disagree; an acceptance item cannot pass without changing a protected path the brief does not list.

1. Commit and push what you have to `task/<ID>`. If anything is worth reviewing, open the pull request as a **draft**.
2. Add a Jira comment on the task:
   ```
   STOP-AND-ASK <ID>
   Question: <one question, answerable by a person>
   Source: <file and section or assumption id, for example specs/04-billing.md s3.2 / A-BIL-07>
   Default I would use: <the brief's default, or "none">
   State: <what is committed on task/<ID>; which subtask is done>
   ```
3. Replace the label `agent-claimed` with **`agent-blocked`**. Leave the status In Progress. Stop working.
4. The human answers in a Jira comment and removes `agent-blocked`; then continue from the committed state.

## 7. Jira conventions

| Moment | Status | Labels | Comment |
|---|---|---|---|
| claimed | In Progress | + `agent-claimed` | `Claimed by <agent name> on branch task/<ID>` |
| blocked | In Progress | `agent-claimed` -> `agent-blocked` | the STOP-AND-ASK block |
| pull request open | **In Review** | keep `agent-claimed` | the pull request link |
| changes requested | In Progress (back from In Review) | keep `agent-claimed` | what you will change |
| merged | Done (set by the human or the Jira GitHub integration) | remove `agent-*` | `Merged: <link>` |

The SW workflow is To Do -> In Progress -> In Review -> Done; every status can move to every other.

Subtasks: move each Jira subtask to Done when its acceptance check passes (their keys are in `jira/subtask-keys.csv`).
Do not edit Jira descriptions, summaries, links, sprints or due dates; they are generated from the briefs.

## 8. Before you open the pull request

Run from the repository root and make sure each exits 0:

```
node tools/lint-briefs.js --quiet
node tools/check-diff-decisions.js
node specs/task-dag.js
bash tools/validate-schema.sh        # needs Docker; prints SCHEMA VALIDATION: PASS
bash tools/validate-mapping.sh       # needs Docker
bash contracts/compile.sh            # needs JDK 21
node tools/agents/pr-guard.js --base origin/main --branch task/<ID>
```

Then run every command in your brief's `## Acceptance criteria`. Once PI-01 is merged, also `./gradlew check` (or the
narrower `./gradlew` tasks your brief names). Paste the result of each into the pull request.

## 9. Pull request

- Title: `<ID> (<Jira key>): <brief summary>`, for example `PI-01 (SW2-19): ...` (the key is in your prompt and in
  `jira/keys.csv`; the Jira GitHub integration links the pull request to the issue through it). Branch: `task/<ID>`.
  Base: `main`.
- Fill in `.github/pull_request_template.md`: acceptance items with the command and result, tests added, deviations
  (each must be a registered `D-*` entry), open questions.
- One task per pull request. Do not combine tasks; do not include unrelated formatting changes.

## 10. Review (a different agent or a human)

The reviewer is never the agent that wrote the code. A Claude Code task is reviewed by another agent (for example
Codex) or a human, and the other way round. The reviewer:

1. Reads the brief and the diff, not the author's summary.
2. Checks each acceptance item by running its command, and checks that each test of `## Tests to write` exists with the
   exact name and fails when the behaviour is wrong.
3. Checks that every symbol used exists in `contracts/`, `schema/` or the cited spec sections, that no protected path
   changed without the brief naming it, and that nothing from `## Out of scope` was done.
4. Submits a GitHub review: "Approve" (or, when GitHub does not allow it because the same account opened the pull
   request, a review comment starting `REVIEW: APPROVE <agent name>`), or requests changes with one comment per problem
   naming the brief line it breaks.

## 11. Things that are not yours to do

Merging to `main`, setting Done, changing the Jira workflow, sprints or dates, editing briefs or specs, rotating
credentials, signing human gates (`docs/signoff/HG-n.md`), committing external inputs (`docs/inputs/EXT-n.md`), and
creating accounts or tokens. Ask the human.

## 12. Orchestrated runs

When your prompt says the run is driven by the orchestrator (`tools/agents/orchestrate.js`), nobody reads your messages
while you work and the orchestrator owns Jira:

- Do not change Jira (status, labels, comments); the orchestrator claimed the task and moves it for you.
- STOP-AND-ASK: do steps 1 of section 6, then end your reply with the block of section 6 step 2, starting with the line
  `STOP-AND-ASK <ID>`. The orchestrator posts it in Jira, sets `agent-blocked`, and resumes you with the answer.
- When the pull request is open, end your reply with `DONE <pull request url>`. You may be resumed with failing checks
  or review comments: fix them on the same branch, push, and end with `DONE` again.
- As a reviewer, do not comment on GitHub or push: end your reply with the line `REVIEW: APPROVE` or `REVIEW: CHANGES`
  followed by one line per problem. The orchestrator posts your verdict on the pull request.
