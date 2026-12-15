-- R4 v2: trial balance from the recomputed stream balances.
-- reads: ledger.account_balance, ledger.account
SELECT a.type AS "accountType", b.is_legacy AS "isOld", SUM(b.balance) AS net
FROM ledger.account_balance b
JOIN ledger.account a ON a.id = b.account_id AND a.org_id = b.org_id
WHERE b.org_id = :org AND a.book = 'GENERAL'
GROUP BY a.type, b.is_legacy;
