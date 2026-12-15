-- R7 v1 (MySQL 8): stored balance per connection stream (current rows).
SELECT lb.accountCode AS connection_id, lb.isLending, lb.balance
FROM ${V1_LEDGER}.ledger_balance lb
JOIN ${V1_CONN}.connection c ON c.id = lb.accountCode
WHERE lb.orgId = :org AND lb.isOld = 0 AND lb.deletedAt IS NULL;
