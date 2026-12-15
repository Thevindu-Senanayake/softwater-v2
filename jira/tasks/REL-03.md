---
id: REL-03
summary: RC verification run of all gates on a clean checkout of tag v2.0.0-rc1
epic: SW-10
module: release
tier: 1
sprint: S7
due: 2026-12-31
estimate_days: 1
depends_on: [REL-02]
blocks: [REL-04]
labels: [release, verification]
spec: specs/08-delivery-plan.md
spec_sections: ["2", "3", "9"]
contracts: []
schema_files: []
---

## Goal

`bash scripts/rc-verify.sh` passes on a clean checkout of the RC tag and `docs/release/rc1-verification.md` records every gate with its exit code. Failures are fixed only on the release branch and re-verified with a full run; a failure left at the end of the window goes to the go/no-go meeting as a known issue.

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

- REL-02 DONE: `git rev-parse v2.0.0-rc1` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `docs/release/rc1-verification.md` | create | gate table (gate, exit code, tag), run date, fixes applied, known issues with owner and target date |

## Behaviour

1. The run uses a fresh clone (`git clone --branch v2.0.0-rc1`), Docker running and JDK 21; the full console output is attached to the Jira issue.
2. When a gate fails, the stream of the owner task fixes it on `release/2.0.0-rc1`, tag `v2.0.0-rc1.<n>` (n = 1, 2, ...) is created and the full script runs again.
3. The final table lists gates 1..10 with exit code and the tag they ran on; the last row states `RC VERIFY: PASS` or `RC VERIFY: FAIL (<k> gates)`.

## Interfaces

- Uses `scripts/rc-verify.sh` (REL-01).

## Acceptance criteria

- [ ] On the final RC tag `bash scripts/rc-verify.sh` prints `RC VERIFY: PASS` and exits 0, or `docs/release/rc1-verification.md` lists each failing gate under "Known issues" with owner role and target date.
- [ ] `test -f docs/release/rc1-verification.md` exits 0.

## Tests to write

- No new tests: the gates run the existing suites of the tier-1 tasks.

## Out of scope

- The go/no-go decision (REL-04).
- Tier-2 suites: golden master, performance, security, resilience (TM-09, TM-12, TM-13, TM-14).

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
