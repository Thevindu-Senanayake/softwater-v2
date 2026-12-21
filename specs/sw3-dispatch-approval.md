# Softwater 3.0: release approval (dispatch rule 2, spec 11 section 0)

The user approved release of the 3.0 task graph for dispatch on 2026-12-22 ("Approve release and prepare the PR").

- Approved by: Thevindu Senanayake (user).
- Baseline commit approved: `f4ce603` on `Thevindu-Senanayake/softwater-v2` `main` (23 commits, one root).
- Graph: 242 cards, 406 subtasks, Jira project SW2, weekly sprints W01 to W15; all briefs lint clean; Codex review rounds 1 to 6 agreed.
- Docker validators passed on 2026-12-16 (schema, mapping, contracts, decision registry, Gradle tests).

## Slices approved (17, every row of specs/sw3-slices.csv is WRITTEN)

- platform and identity
- customer master
- ledger foundation
- cash and bank slice
- meter and billing slice
- invoice slice
- receipts slice
- supplier slice
- purchasing slice
- payment voucher slice
- inventory slice
- agency slice
- service request slice
- notifications slice
- outputs slice
- migration slice
- release plan

## Not covered by this approval

- Dispatch rules 3 and 4 still apply: PI3-00 must be merged and Done, and PI3-00R (the PO review environment, hosting chosen by the user) must be Done; `ready.js` checks both in Jira.
- Cards that carry a STOP-AND-ASK stay blocked until the human answers; this approval answers none of them.
