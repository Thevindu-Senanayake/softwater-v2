-- R3 v1 (MySQL 8): movement per period and account type, current (isOld = 0) rows only.
SELECT financialYear AS y, financialPeriod AS m, accountType, SUM(debitAmount) AS debit, SUM(creditAmount) AS credit
FROM ${V1_LEDGER}.ledger WHERE orgId = :org AND deletedAt IS NULL AND isOld = 0 GROUP BY 1, 2, 3;
