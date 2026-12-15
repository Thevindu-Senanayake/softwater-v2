-- R13 v1 (MySQL 8): installments by state; one branch per v1 installment table (the five plan kinds plus invoice installments).
SELECT 'LOAN' AS kind, status, COUNT(*) AS n, SUM(amount) AS amount FROM ${V1_CONN}.loan_installment WHERE orgId = :org AND deletedAt IS NULL GROUP BY status
UNION ALL
SELECT 'FUND', status, COUNT(*), SUM(amount) FROM ${V1_CONN}.fund_installment WHERE orgId = :org AND deletedAt IS NULL GROUP BY status
UNION ALL
SELECT 'CONCESSION', status, COUNT(*), SUM(amount) FROM ${V1_CONN}.concession_installment WHERE orgId = :org AND deletedAt IS NULL GROUP BY status
UNION ALL
SELECT 'RECOVERY', status, COUNT(*), SUM(amount) FROM ${V1_CONN}.recovery_installment WHERE orgId = :org AND deletedAt IS NULL GROUP BY status
UNION ALL
SELECT 'NEW_CONNECTION', status, COUNT(*), SUM(amount) FROM ${V1_CONN}.connection_payment_installment WHERE orgId = :org AND deletedAt IS NULL GROUP BY status
UNION ALL
SELECT 'INVOICE', status, COUNT(*), SUM(amount) FROM ${V1_INV}.invoice_installment WHERE orgId = :org AND deletedAt IS NULL GROUP BY status;
