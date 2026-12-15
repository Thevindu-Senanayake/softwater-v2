-- V01 v2 only (migrate verify 3.7 item 2): every migrated pair balances. A returned row is an unbalanced pair; it is allowed only when the audit report of 02 s10.1(b) carries a decision (D-026).
-- reads: ledger.journal_line
SELECT l.entry_id, l.pair_no, SUM(l.signed_amount) AS diff
FROM ledger.journal_line l
WHERE l.org_id = :org
GROUP BY l.entry_id, l.pair_no
HAVING SUM(l.signed_amount) <> 0;
