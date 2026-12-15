-- R1b v1 (MySQL 8): agent ledger totals (agent_ledger has no isOld). A zero-amount row stays one line in v2 (D-024).
SELECT SUM(debitAmount) AS debit, SUM(creditAmount) AS credit,
       SUM(debitAmount > 0) + SUM(creditAmount > 0) + SUM(debitAmount = 0 AND creditAmount = 0) AS line_count
FROM ${V1_LEDGER}.agent_ledger WHERE orgId = :org;
