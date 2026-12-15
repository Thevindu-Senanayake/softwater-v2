---
id: REL-01
summary: RC readiness: rc-verify script running every gate, release checklist and tier-1 scope list
epic: SW-10
module: release
tier: 1
sprint: S7
due: 2026-12-31
estimate_days: 1
depends_on: [TM-00]
blocks: [REL-02]
labels: [release, ci]
spec: specs/08-delivery-plan.md
spec_sections: ["2", "3", "9"]
contracts: []
schema_files: []
---

## Goal

`scripts/rc-verify.sh` runs every release gate of the v2 repository in a fixed order and prints `RC VERIFY: PASS` only when all of them exit 0; `docs/release/rc-checklist.md` and `docs/release/tier1-scope.md` exist. REL-03 runs this script on the RC tag.

## Read first

- `specs/00-ARCHITECTURE.md` s8 (definition of done), s8a (acceptance rule)
- `specs/00-DECISIONS.md` D-038 (release tiers), D-076 (repository gates), D-083 (human gates)
- `specs/08-delivery-plan.md` s2 (tier rule), s3 (S7), s9 (release tasks)
- `specs/09-task-brief-template.md` s4 (sprint windows)
- `tools/lint-briefs.js`
- `tools/validate-schema.sh`
- `tools/validate-mapping.sh`
- `tools/check-diff-decisions.js`

## Preconditions

- TM-00 DONE: `grep -c -E '^\s+(contracts-javac|schema-check|schema-validate|mapping-validate|brief-lint):' .github/workflows/ci.yml` prints 5.
- PI-01 DONE: `./gradlew build` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `scripts/rc-verify.sh` | create | gate runner |
| `scripts/rc-verify-test.sh` | create | self-test with stub gates |
| `docs/release/rc-checklist.md` | create | gate list with owner role per gate, freeze rules of `specs/08-delivery-plan.md` s4 |
| `docs/release/tier1-scope.md` | create | tier-1 rows of `jira/plan.csv`, written by `scripts/rc-verify.sh --scope` |

## Behaviour

1. Gates in this order, each logged as `GATE <n> <name>: PASS|FAIL (exit <code>)`: 1 `bash contracts/compile.sh`; 2 `bash tools/validate-schema.sh`; 3 `bash tools/validate-mapping.sh`; 4 `node tools/check-diff-decisions.js`; 5 `node tools/lint-briefs.js`; 6 `bash tools/ci/check-schema.sh`; 7 `./gradlew build`; 8 `./gradlew test integrationTest`; 9 `./gradlew test --tests '*ModularityTests' --tests '*AllowedEdgesTest' --tests '*ArchitectureTests'`; 10 `./gradlew integrationTest --tests '*TenantIsolationSuite'` when TM-02 has tier 1 in `jira/plan.csv`, otherwise logged as `SKIPPED (tier 2)`.
2. The runner continues after a failing gate, then prints `RC VERIFY: FAIL (<k> gates)` and exits 1; when every gate passes it prints `RC VERIFY: PASS` and exits 0.
3. `--scope` writes `docs/release/tier1-scope.md` with one row per tier-1 line of `jira/plan.csv` (id, epic, sprint, due) and exits 0.
4. `--only <n>` runs gate n alone (used for diagnosis in REL-03; the final REL-03 run is always the full script).

## Interfaces

- CLI `scripts/rc-verify.sh [--scope] [--only <n>]`, exit codes 0 and 1.
- Reads `jira/plan.csv` (columns `task_id,epic,tier,sprint,due,stream,start_day,finish_day`).

## Acceptance criteria

- [ ] `bash scripts/rc-verify-test.sh` exits 0.
- [ ] `bash scripts/rc-verify.sh --scope` exits 0 and `docs/release/tier1-scope.md` has as many task rows as `awk -F, '$3==1' jira/plan.csv | wc -l` prints.
- [ ] `test -f docs/release/rc-checklist.md` exits 0.

## Tests to write

- `scripts/rc-verify-test.sh` (shell, unit; replaces the gate commands by stubs through `RC_VERIFY_GATES_FILE`): `failingGateFailsRun` (exit 1 and `FAIL (1 gates)`), `allPassingGatesPass`, `onlyRunsOneGate`, `tm02SkippedWhenTier2`.

## Out of scope

- Cutting the branch and tag (REL-02).
- Running the gates on the tag (REL-03).
- Fixing a failing gate (the owner task of the failing code).

## Assumptions and open questions

None - all facts are fixed by the sources above.

## Rules for the implementer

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

## Subtasks

None: the estimate (1 d) is below 2 days (09 s2 item 12); the task is one pull request.
