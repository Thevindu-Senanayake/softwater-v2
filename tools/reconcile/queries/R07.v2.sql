-- R7 v2: recomputed balance per connection stream. connection.id is text and equals the ledger account code.
-- reads: ledger.account_balance, ledger.account, customers.connection
SELECT a.code AS connection_id, b.is_lending AS "isLending", b.balance
FROM ledger.account_balance b
JOIN ledger.account a ON a.id = b.account_id AND a.org_id = b.org_id
JOIN customers.connection c ON c.id = a.code AND c.org_id = a.org_id
WHERE b.org_id = :org AND a.book = 'GENERAL' AND NOT b.is_legacy;
