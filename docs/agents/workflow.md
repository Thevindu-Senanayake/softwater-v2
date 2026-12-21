# Orchestrator runbook: running coding agents on the Softwater v2 tasks

For the person who dispatches agents, reviews pull requests and merges. Agents follow `AGENTS.md`; this file is the
human side of the same loop. Jira is the status source; the Obsidian vault mirrors it one way (Jira -> vault).

## The loop

```
refresh status -> list ready tasks -> make worktrees and prompts -> launch agents -> review PRs -> merge -> mark Done -> repeat
```

### 1. Refresh the Jira status export

Either source writes `tools/agents/out/jira-status.json` (not committed):

- REST (needs a Jira API token in the environment, never on the command line or in a file in the repository):
  ```
  export JIRA_EMAIL=...        # your Atlassian account email
  export JIRA_API_TOKEN=...    # from id.atlassian.com > Security > API tokens
  node tools/jira/status.js --rest
  ```
- From saved search results (for example the Atlassian MCP tool `searchJiraIssuesUsingJql` with
  `project = SW2 AND issuetype = Task ORDER BY key ASC`, fields `summary, status, labels, assignee`, saved page by page):
  ```
  node tools/jira/status.js --from-export page1.json page2.json
  ```

The script reports any task without a Jira issue and any Jira task without a brief, and exits 1 if there is one.

### 2. List ready tasks

```
node tools/agents/ready.js                 # ready tasks, ordered by tier, sprint and plan start; writes prompts
node tools/agents/ready.js --blocked       # every To Do task that waits, and for what
node tools/agents/ready.js --tier 1 --max 4
```

Ready means: Jira status To Do, no `agent-*` label, every `depends_on` task Done, and every external input the task
needs (spec 08, `docs/inputs/EXT-n.md`) committed. Two inputs are needed only part-way (TM-05: EXT-6; INV-9: EXT-1) and
show as a note in the prompt instead. PI-01's prompt says that subtask PI-01.2 waits for T0-SPIKE-C.

### 3. Make worktrees and launch agents

```
node tools/agents/ready.js --worktrees
```

Each ready task gets `../sw-wt/<ID>` on branch `task/<ID>`, made from `main`. Worktrees share this repository's git
configuration, so the signing key and `commit.gpgsign=true` apply to every agent commit. Launch one agent per worktree
with its prompt, for example:

```
cd ../sw-wt/T0-SPIKE-A && claude "$(cat ../../softwater-backend-v2/tools/agents/out/prompts/T0-SPIKE-A.md)"
cd ../sw-wt/T0-SPIKE-B && codex  "$(cat ../../softwater-backend-v2/tools/agents/out/prompts/T0-SPIKE-B.md)"
```

Run as many as are ready. Agents in different worktrees do not share files on disk; conflicts appear only at merge,
and the brief's file ownership keeps them rare.

### 4. Review

- Every pull request runs `agent-guard` (`.github/workflows/agent-guard.yml`): title `<ID> (<Jira key>): ...` with the
  key from `jira/keys.csv`, task id in title and branch, protected paths
  only where the brief names them, brief lint and diff-decision check.
- Ask a **different** agent to review (AGENTS.md section 10). For example, give Codex the prompt
  `Review PR <url> against jira/tasks/<ID>.md following AGENTS.md section 10.` for a Claude Code task, and the other way round.
- Label `spec-change` only when you have decided a spec or brief really changes (then update the brief, re-run
  `node tools/jira/descriptions.js <ID>` and paste the new description into Jira).

### Maintenance pull requests (not a task)

`main` takes changes only through pull requests, so your own upkeep (this runbook, `tools/agents/`, the workflow) goes
through one too: branch `maint/<topic>`, any title without a task id, label **`maintenance`**. With that label
`agent-guard` skips the task id and Jira key checks and allows protected paths; the environment-file and trailer checks,
brief lint, diff-decision check and task graph still run. The label must not be combined with a task branch or title.

### 5. Merge and mark Done

Merge with **Rebase and merge** (the only method the `main` ruleset allows): every `<ID>.<n>:` subtask commit lands on
`main` one by one. GitHub rewrites them when it rebases and does not sign the copies, so commits on `main` show as
unverified; the signed originals are the branch commits `pr-guard` checked. If the pull request is behind `main`
(the status check is strict), ask the agent to rebase its branch locally and push with `--force-with-lease`; do not use
GitHub's "Update branch" button, which makes unsigned commits that `pr-guard` rejects. Then set the Jira task to Done and
remove its `agent-*` label. The Jira GitHub integration (GitHub for Atlassian app; it was connected for the old repository
`Thevindu-Senanayake/softwater` on 2026-12-08 and must also be connected for `Thevindu-Senanayake/softwater-v2`) shows the branch, pull request and merge on the issue's Development panel because
the pull request title carries the Jira key; it does not change the status by itself (that would need a Jira automation
rule). Remove the worktree:

```
git worktree remove ../sw-wt/<ID>
```

### 6. Answer STOP-AND-ASK

Find them with the Jira filter `project = SW2 AND labels = agent-blocked`. Answer in a Jira comment, change the brief or
spec if the answer changes them (and record the decision in `specs/00-DECISIONS.md` or `jira/brief-gaps.md`), then
remove `agent-blocked` and tell the agent to continue.

### 7. Refresh the Obsidian vault

After a status refresh, run in the vault folder `99 Vault tools`:

```
node sync-status.js          # copies the status of every task from jira-status.json into the vault task notes
python verify.py
```

The `Softwater tasks` base shows the status column and a board grouped by status.

## The orchestrator (automatic loop)

`node tools/agents/orchestrate.js watch` runs the loop above by itself: it starts builders for ready tasks (Codex CLI by
default, at most `--max` at a time) in their worktrees, claims them in Jira, sends failing checks and review comments
back to the builder, starts a reviewer of the other agent (Claude Code CLI by default) once the checks are green, posts
the verdict on the pull request, and after you merge sets Done, cleans the worktrees and starts the next ready tasks.

It stops and prints `EVENT {...}` only when a person is needed:

| Event | What to do |
|---|---|
| `blocked` | answer the STOP-AND-ASK: `node tools/agents/orchestrate.js answer <ID> --file answer.md` (posts in Jira, resumes the builder) |
| `ready-to-merge` | reviewer approved and checks are green: rebase-merge the pull request |
| `ci-failed`, `review-stuck`, `no-pull-request`, `review-unreadable`, `conflict`, `error` | read the log it names and decide |

A short network failure (Jira or GitHub unreachable, such as `fetch failed`) is retried on the next poll; `error` is
raised only after five failures in a row.

A pull request that conflicts with `main` is never reported ready: the builder is resumed to rebase it, before the
review and again if `main` moves after the approval. Rebasing changes the head, so the reviewer runs again.

Then start `watch` again. In this project Claude Code in the desktop app plays the maintainer side: it runs `watch` in the
background, answers brief gaps with one clear answer (maintenance pull request plus the Jira answer), and brings you
everything else and every merge. `status` shows the tracked tasks; `check` shows whether the agent CLIs run. State and
logs are in `tools/agents/out/orchestrator/` (not committed). Builders need the Codex CLI (`npm install -g @openai/codex`,
then `codex login`); tasks started elsewhere (for example in the Codex desktop app) are followed once their pull request
is open, but their failures come back to you because the orchestrator cannot resume them.

### Watching the agents

Agents run hidden (no console windows) under `tools/agents/stamp.js`, which writes every log line with its time. To watch
a task, open its session view:

```
node tools/agents/orchestrate.js show <ID>      one task
node tools/agents/orchestrate.js show --all     every task the orchestrator tracks
```

Each opens a new console window (a Windows Terminal tab when it is the default terminal) with `start`, running
`tools/agents/view.js <ID>` from the repository root, so `node` must be on `PATH`. The view follows
the task live: every builder and reviewer run under its own header, what the agent says, each command on one line
(output only for failed commands), files edited (long runs grouped), and the orchestrator's status lines such as
`pull request #11 open` or `approved · ready for the maintainer to merge`. `watch` opens the view of each builder it
launches; `--no-show` turns that off. The view only reads the logs: closing it never stops an agent, and `show` reopens
it with the whole history. `node tools/agents/view.js <ID> --once` prints the session in the current terminal.

## Scope: v1 tasks

V1-01..V1-08 (epic SW-1 of the old Jira project SW, not in SW2; they change the v1 repository) are out of scope for agents: `ready.js` never offers them and
`pr-guard` rejects them. No v2 task depends on them. They stay To Do in Jira until you decide what to do with them.
Agents still read v1 files that briefs cite (`$V1_REPO`, read-only). CI has no v1 checkout (the v1 repository is
private and the variable `V1_REPOSITORY` is not set), so `agent-guard` skips the v1 citation check of brief lint with a
warning. Run `node tools/lint-briefs.js` locally, where the sibling `softwater-backend` folder exists, before you merge a
pull request that changes a brief.

## Commits

No co-author or agent trailers (`pr-guard` rejects `Co-authored-by`, `Signed-off-by`, `Generated with ...`), and every
commit is signed with the key in your git config (SSH signing key `~/.ssh/github_signing.pub`, `gpg.format=ssh`,
`commit.gpgsign=true`). Add that public key to GitHub as a **signing key** (Settings > SSH and GPG keys > New SSH key >
Key type: Signing Key), or the ruleset rejects the commits as unverified.

## The main branch ruleset

`docs/agents/ruleset-main.json`: import it at Settings > Rules > Rulesets > New ruleset > Import a ruleset. It applies to
the default branch and has no bypass:

| Rule | Effect |
|---|---|
| Restrict deletions | `main` cannot be deleted |
| Block force pushes | no history rewrite on `main` |
| Require linear history | no merge commits |
| Require a pull request | no direct push; rebase merge only; dismiss stale approvals on push; all review threads resolved |
| Required status check `agent-guard` | the guard job must pass on the latest `main` (strict) |
| Code scanning | CodeQL results must not block (CodeQL default setup is on) |
| Copilot code review | Copilot reviews each pull request |

"Require signed commits" is off on purpose: GitHub cannot rebase-merge into a branch that requires signatures, because
it does not sign the rebased copies. Signing is enforced one step earlier instead: `pr-guard` rejects any unsigned commit
on the pull request branch.

Required approvals is 0 because agents open pull requests from your own account and GitHub does not let an account
approve its own pull request. The cross-agent review is the `REVIEW: APPROVE` comment (AGENTS.md section 10) and you
merging. If a second GitHub account or a bot reviews, raise `required_approving_review_count` to 1.

## Jira statuses and labels

The SW workflow is To Do -> In Progress -> **In Review** -> Done (In Review added 2026-12-08 as a board column, status id
10047, category In Progress; every status can move to every other). A task is In Review while its pull request is open.
Labels: `agent-claimed` (an agent owns the task) and `agent-blocked` (STOP-AND-ASK waiting for you). Find reviews with
`project = SW2 AND status = "In Review"`.

## Tools

| Command | What it does |
|---|---|
| `node tools/jira/status.js` | exports Jira task statuses to `tools/agents/out/jira-status.json` |
| `node tools/agents/ready.js` | lists ready tasks, writes prompts, makes worktrees |
| `node tools/agents/pr-guard.js` | the pull request guard (also run by CI) |
| `node tools/jira/descriptions.js` | rebuilds Jira descriptions from the briefs; `--check` compares with a Jira export |
