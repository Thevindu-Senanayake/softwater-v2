-- R4 v1 (MySQL 8): trial balance, net (debit - credit) per account type and isOld.
SELECT accountType, isOld, SUM(debitAmount) - SUM(creditAmount) AS net
FROM ${V1_LEDGER}.ledger WHERE orgId = :org AND deletedAt IS NULL GROUP BY accountType, isOld;
