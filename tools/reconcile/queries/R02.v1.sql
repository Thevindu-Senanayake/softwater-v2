-- R2 v1 (MySQL 8): net per account stream (accountCode, isLending, isOld) and the stored v1 balance.
SELECT l.accountCode, l.isLending, l.isOld, SUM(l.debitAmount) - SUM(l.creditAmount) AS net, lb.balance AS stored_balance
FROM ${V1_LEDGER}.ledger l
LEFT JOIN ${V1_LEDGER}.ledger_balance lb ON lb.orgId = l.orgId AND lb.accountCode = l.accountCode
     AND lb.isLending = l.isLending AND lb.isOld = l.isOld AND lb.deletedAt IS NULL
WHERE l.orgId = :org AND l.deletedAt IS NULL
GROUP BY l.accountCode, l.isLending, l.isOld, lb.balance;
