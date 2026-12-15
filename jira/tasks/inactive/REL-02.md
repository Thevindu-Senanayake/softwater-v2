---
id: REL-02
summary: RC cut: code freeze, release branch, tag v2.0.0-rc1 and boot jar with checksum
epic: SW-10
module: release
tier: 1
sprint: S7
due: 2026-12-31
estimate_days: 0.5
depends_on: [REL-01]
blocks: [REL-03]
labels: [release]
spec: specs/08-delivery-plan.md
spec_sections: ["2", "3", "9"]
contracts: []
schema_files: []
---

## Goal

At the code freeze (end of 2026-12-29) `main` is frozen, branch `release/2.0.0-rc1` and tag `v2.0.0-rc1` point to the same commit, the boot jar is built from the tag with its SHA-256, and `docs/release/rc1-freeze.md` records the commit and which tier-1 tasks are merged or cut.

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

- REL-01 DONE: `bash scripts/rc-verify-test.sh` exits 0.
- Every task of `docs/release/tier1-scope.md` is merged on `main` or listed by the tech lead as cut (moved to tier 2 per `specs/08-delivery-plan.md` s4).

## Files to create or modify

| Path | Create/modify | Purpose |
|---|---|---|
| `docs/release/rc1-freeze.md` | create | commit SHA, branch, tag, jar SHA-256, merged and cut tier-1 tasks with reasons |
| `build/release/softwater-2.0.0-rc1.jar.sha256` | create | checksum file, attached to the Jira issue, not committed |

## Behaviour

1. `git switch -c release/2.0.0-rc1 <sha>` and `git tag -a v2.0.0-rc1 -m "v2.0.0 release candidate 1"` use the same commit.
2. From the cut until REL-04 ends, `main` receives only fixes that were first merged on the release branch (cherry-pick back).
3. `./gradlew bootJar` on a clean checkout of the tag produces the jar; its `sha256sum` line is written to the checksum file and to `rc1-freeze.md`.
4. A tier-1 task not merged at the freeze is listed under "Cut" with its reason; it becomes tier 2.

## Interfaces

- Git branch `release/2.0.0-rc1` and annotated tag `v2.0.0-rc1`.

## Acceptance criteria

- [ ] `git rev-parse v2.0.0-rc1^{commit}` and `git rev-parse release/2.0.0-rc1` print the same SHA at the time of the cut.
- [ ] `./gradlew bootJar` on the tag exits 0 and `sha256sum -c build/release/softwater-2.0.0-rc1.jar.sha256` exits 0.
- [ ] `test -f docs/release/rc1-freeze.md` exits 0.

## Tests to write

- No code tests: the acceptance commands are the checks of this release task.

## Out of scope

- Running the gates (REL-03).
- Deployment to an environment (tier 2, EXT-5).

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

None: the estimate (0.5 d) is below 2 days (09 s2 item 12); the task is one pull request.
