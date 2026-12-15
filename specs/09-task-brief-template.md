# 09 - Task brief template (normative for every Jira issue)

Every Jira task is first written as a brief file `jira/tasks/<TASKID>.md` and pushed to Jira unchanged. The brief is
the ONLY thing an implementing AI is guaranteed to see, so it must be enough to implement and verify the task without
guessing. `tools/lint-briefs.js` rejects a brief that violates this template (CI gate for the plan).

## 1. File format

A brief is one Markdown file: a YAML front matter block, then the body sections in the fixed order below.

```
---
id: LG-3                         # unique task id, matches the file name
summary: PostingService single and batch posting with lock order and outbox     # <= 100 chars, imperative, no id prefix
epic: SW2-3                      # Jira epic key of the card's slice (jira/epic-keys.csv; equals jira/plan.csv)
module: ledger                   # platform|identity|ledger|customers|cashbank|invoice|receipts|suppliers|purchasing|payments|
                                 # inventory|billing|agency|servicerequest|notifications|outputs|testing|migration|release
release: 3.0                     # release milestone of specs/sw3-milestones.csv (equals jira/plan.csv)
sprint: W03                      # weekly sprint W01.. (equals jira/plan.csv; DONE for a card done before the plan)
due: 2026-12-30                  # planned finish date (equals jira/plan.csv; DONE for a card done before the plan)
estimate_days: 5                 # ideal engineer-days incl. review; must equal the sum of subtasks if subtasks exist
depends_on: [LG-2]               # equals the card's edges in specs/task-dag.csv (node tools/jira/sync-briefs.js)
blocks: []                       # task ids that wait for this one (may be [])
labels: [v2-rewrite, ledger]
spec: specs/02-ledger.md         # primary spec file (must exist)
spec_sections: ["5.2", "5.3"]    # headings or numbers inside that spec (informational, lint checks the file exists)
contracts: [com.softwater.ledger.api.PostingApi]    # contract symbols: exist in contracts/ or are created by this card or an ancestor
schema_files: [schema/ledger/V1__ledger_core.sql]   # SQL files read or changed ([] if none): exist or created by this card or an ancestor
subtasks:
  - { id: LG-3.1, summary: "Entity + repository for journal tables", estimate_days: 1 }
  - { id: LG-3.2, summary: "Lock-ordered posting algorithm", estimate_days: 2 }
---
```

## 2. Body sections (all mandatory, in this order, with these exact `##` headings)

1. `## Goal` - 2-4 sentences: what exists when this task is DONE and why it matters.
2. `## Read first` - bullet list of exact files with section anchors the implementer must read BEFORE writing code
   (always includes `specs/00-ARCHITECTURE.md`, `specs/00-DECISIONS.md` entries by id, the module spec sections, the
   contract files by path). Implementer must not rely on memory of other sources. Legacy v1 code is read-only at
   `$V1_REPO` (environment variable; default `../softwater-backend`, the sibling of the v2 repository root, D-086):
   list every cited v1 file as `$V1_REPO/src/<path>` - lint checks that each one exists.
3. `## Preconditions` - what must already exist (task ids DONE, files, tables, contract symbols) and the command that
   proves it (for example `bash tools/validate-schema.sh` prints `SCHEMA VALIDATION: PASS`; `bash contracts/compile.sh` exit 0).
4. `## Files to create or modify` - table: path | create/modify | purpose. Paths are exact; packages follow
   `com.softwater.<module>`.
5. `## Behaviour` - numbered, testable statements ("When X then Y"), with exact error codes, HTTP statuses, event names,
   column names. No adjectives without numbers ("fast", "robust", "appropriate").
6. `## Interfaces` - the contract symbols, endpoints (method path permission idempotency), events (class, sync/async),
   tables and columns touched, each with the file they are defined in.
7. `## Acceptance criteria` - checklist of mechanically verifiable items; each states the command or test id that proves
   it. The task is DONE only when all are green.
8. `## Tests to write` - exact test class and method names (or ids from the spec), the layer (unit, integration,
   e2e, property, concurrency, performance), and what each asserts.
9. `## Out of scope` - explicit list of neighbouring things NOT to do in this task (and which task owns them).
10. `## Assumptions and open questions` - each unresolved item with its spec id (A-xxx / D-xxx / OQ-x), the default to
    use, and whether it is STOP-AND-ASK. Rule restated: if an item marked STOP-AND-ASK affects the work, stop and ask
    the human; never choose silently. If nothing applies, write `None - all facts are fixed by the sources above.`
11. `## Rules for the implementer` - the standard block below, copied verbatim.
12. `## Subtasks` - table: id | summary | estimate | acceptance check. A task whose estimate is >= 2 days MUST have
    subtasks; each subtask is 0.5-2 days, independently checkable, in dependency order. Subtask ids are `<TASKID>.<n>`.

### Standard block for section 11 (copy verbatim)

```
- Do not invent class names, method signatures, table or column names, endpoints, error codes, permissions or events.
  Every symbol you use must exist in contracts/, in schema/*.sql, or in the spec sections listed above. If one is
  missing, stop and write the gap into the Jira comment instead of improvising.
- Do not change contracts/ or schema/ unless this brief lists them under "Files to create or modify".
- Follow specs/00-ARCHITECTURE.md module rules: only call another module through its api package.
- Money is BigDecimal scale 2, never double. Time comes from the injected Clock. IDs and tenant context per 06-contracts.md.
- Write the tests listed here before or together with the code; the task is not done while any acceptance item is red.
- If a source contradicts this brief, the order of authority is: contracts/ and schema/ (compiled and validated) >
  specs/00-DECISIONS.md > specs/06-contracts.md > the module spec > this brief. Report the contradiction, do not pick silently.
- Unverified facts about Spring Boot 4 / Jackson 3 / Modulith 2 are PROVISIONAL until task T0-SPIKE is DONE; do not copy
  version-specific code snippets from specs without checking them against the spike result.
```

## 3. Forbidden wording (lint failures)

`etc.`, `and so on`, `TBD`, `TODO`, `as appropriate`, `similar to`, `if needed`, `where applicable`, `or similar`,
`various`, `some `, `appropriate`, `handle errors` (name the errors), `best practice` (name the practice). Use a
concrete list or number instead.

## 4. Dates and sprints

Softwater 3.0 (D-S3-158, spec 27). Sprints are weekly, Monday to Sunday, Asia/Colombo: W01 is 2026-12-14 .. 2026-12-20
and each next sprint starts 7 days later (W02 2026-12-21, W03 2026-12-28, W04 2027-01-04, ...). `specs/plan.js` places
every card of `specs/task-dag.csv` with the capacity in its `CAP` block and the milestone rules of
`specs/sw3-milestones.csv` and `specs/sw3-card-milestones.csv`, and writes `jira/plan.csv`. A brief's `epic`, `release`,
`sprint` and `due` equal its plan row, and its `depends_on` and `blocks` equal the graph; `node tools/jira/sync-briefs.js`
rewrites these front matter fields and never the body. A card's `due` is not earlier than the due of any card it depends
on and not later than its epic's due in `jira/epics.yml`. A path in "Read first", `contracts` or `schema_files` exists in
the repository or is created by this card or one of its ancestors (its "Files to create or modify" table).
