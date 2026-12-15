-- R1 v2 (Postgres 16): ledger totals per org and legacy flag, GENERAL book. Placeholders: :org (uuid).
-- reads: ledger.journal_line
SELECT l.is_legacy AS "isOld",
       COALESCE(SUM(l.amount) FILTER (WHERE l.side = 'D'), 0) AS debit,
       COALESCE(SUM(l.amount) FILTER (WHERE l.side = 'C'), 0) AS credit,
       COUNT(*) AS line_count
FROM ledger.journal_line l
WHERE l.org_id = :org AND l.book = 'GENERAL'
GROUP BY l.is_legacy;
