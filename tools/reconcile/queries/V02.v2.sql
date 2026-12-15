-- V02 v2 only (migrate verify 3.7 item 3): the stored stream balance equals the sum of its lines (D-025). Any row is a failure.
-- reads: ledger.account_balance, ledger.journal_line
SELECT b.account_id, b.is_lending, b.is_legacy, b.balance, COALESCE(s.total, 0) AS lines_total
FROM ledger.account_balance b
LEFT JOIN (SELECT l.org_id, l.account_id, l.is_lending, l.is_legacy, SUM(l.signed_amount) AS total
             FROM ledger.journal_line l WHERE l.org_id = :org GROUP BY 1, 2, 3, 4) s
       ON s.org_id = b.org_id AND s.account_id = b.account_id AND s.is_lending = b.is_lending AND s.is_legacy = b.is_legacy
WHERE b.org_id = :org AND b.balance <> COALESCE(s.total, 0);
