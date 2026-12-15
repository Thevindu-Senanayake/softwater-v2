-- R3 v2: the period lives on the line (02 DDL); the account type is ledger.account.type.
-- reads: ledger.journal_line, ledger.account
SELECT l.period_year AS y, l.period_month AS m, a.type AS "accountType",
       SUM(l.amount) FILTER (WHERE l.side = 'D') AS debit, SUM(l.amount) FILTER (WHERE l.side = 'C') AS credit
FROM ledger.journal_line l
JOIN ledger.account a ON a.id = l.account_id
WHERE l.org_id = :org AND l.book = 'GENERAL' AND NOT l.is_legacy
GROUP BY 1, 2, 3;
