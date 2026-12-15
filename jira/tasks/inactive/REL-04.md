---
id: REL-04
summary: RC go/no-go meeting and human gate HG-9 sign-off
epic: SW-10
module: release
tier: 1
sprint: S7
due: 2026-12-31
estimate_days: 0.5
depends_on: [REL-03]
blocks: []
labels: [release, human-gate]
spec: specs/08-delivery-plan.md
spec_sections: ["2", "3", "9"]
contracts: []
schema_files: []
---

## Goal

The product owner and the tech lead decide on 2026-12-31 whether `v2.0.0-rc1` is accepted, from the verification report, the tier-1 scope, the open decisions and the risks, and record it in `docs/signoff/HG-9.md` (human gate HG-9). The tier-2 plan and target date are confirmed in the same meeting.

## Read first

- `specs/00-ARCHITECTURE.md` s8 (definition of done), s8a (acceptance rule)
- `specs/00-DECISIONS.md` D-038 (release tiers), D-076 (repository gates), D-083 (human gates)
- `specs/08-delivery-plan.md` s2 (tier rule), s3 (S7), s9 (release tasks)
- `specs/09-task-brief-template.md` s4 (sprint windows)
- `tools/lint-briefs.js`
- `tools/validate-schema.sh`
- `tools/validate-mapping.sh`
- `tools/check-diff-decisions.js`
- `specs/08-delivery-plan.md` s5 (risks), s6 (gates), s7 (decisions), s10 (tier 2)

## Preconditions

- REL-03 DONE: `test -f docs/release/rc1-verification.md` exits 0.

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `docs/signoff/HG-9.md` | create | decision line, conditions, approvers, dates |
| `docs/release/rc1-go-no-go.md` | create | agenda, inputs, minutes, actions with owner roles and dates |

## Behaviour

1. Inputs presented: `docs/release/rc1-verification.md`, `docs/release/tier1-scope.md` with cut tasks, the decisions table of 08 s7 with every answer still open, the risk table of 08 s5, the tier-2 projection of 08 s2.
2. The outcome is exactly one of `GO`, `GO WITH CONDITIONS` (each condition with owner role and date) or `NO-GO` (with the date of the next verification run).
3. `docs/signoff/HG-9.md` contains the line `HG-9 <outcome>: product owner <ISO date>, tech lead <ISO date>`.

## Interfaces

- Human gate HG-9 (proposed by decision PLAN-2 in `specs/08-delivery-plan.md` s7).

## Acceptance criteria

- [ ] `grep -E "^HG-9 (GO|GO WITH CONDITIONS|NO-GO): product owner [0-9]{4}-[0-9]{2}-[0-9]{2}, tech lead [0-9]{4}-[0-9]{2}-[0-9]{2}$" docs/signoff/HG-9.md` exits 0.
- [ ] `test -f docs/release/rc1-go-no-go.md` exits 0.

## Tests to write

- No code tests: the acceptance commands check the sign-off record.

## Out of scope

- Production cutover (HG-7, TM-15, tier 2).
- Changing tier assignments after the meeting without re-running `node specs/plan.js --write`.

## Assumptions and open questions

- A-REL-04: HG-9 is a gate proposed by this plan (decision PLAN-2, owner tech lead). Default: registered. Not STOP-AND-ASK.

Rule: if an item marked STOP-AND-ASK affects the work, stop and ask the human; never choose silently.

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

None: the estimate (0.5 d) is below 2 days (09 s2 item 12); the task is one pull request.
