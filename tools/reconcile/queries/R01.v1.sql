-- R1 v1 (MySQL 8): ledger totals per org and isOld. Placeholders: :org (v1 org id 'ORG<n>'), ${V1_LEDGER}.
SELECT isOld, SUM(debitAmount) AS debit, SUM(creditAmount) AS credit,
       SUM(debitAmount > 0) + SUM(creditAmount > 0) AS line_count
FROM ${V1_LEDGER}.ledger WHERE orgId = :org AND deletedAt IS NULL GROUP BY isOld;
