-- R6b v1 (MySQL 8): other receipt kinds. receipt_unrecognized is not migrated (D-047): settled unrecognized receipts are connection_receipt rows.
SELECT 'settled_unrecognized' AS kind, '' AS status, COUNT(*) AS n, COALESCE(SUM(amount), 0) AS amount
  FROM ${V1_LEDGER}.connection_receipt WHERE orgId = :org AND deletedAt IS NULL AND unrecognizedReceiptSettleCode IS NOT NULL
UNION ALL
SELECT 'subscription_receipt', '', COUNT(*), COALESCE(SUM(amount), 0)
  FROM ${V1_LEDGER}.subscription_receipt WHERE orgId = :org AND deletedAt IS NULL
UNION ALL
SELECT 'subscription_refund', '', COUNT(*), COALESCE(SUM(amount), 0)
  FROM ${V1_LEDGER}.subscription_refund WHERE orgId = :org AND deletedAt IS NULL
UNION ALL
SELECT 'agent_deposit_receipt', MAX(CAST(transactionStatus AS CHAR)), COUNT(*), COALESCE(SUM(amount), 0)
  FROM ${V1_LEDGER}.agent_deposit_receipt WHERE orgId = :org AND deletedAt IS NULL GROUP BY transactionStatus
UNION ALL
SELECT 'agent_deposit_refund', '', COUNT(*), COALESCE(SUM(amount), 0)
  FROM ${V1_LEDGER}.agent_deposit_refund WHERE orgId = :org AND deletedAt IS NULL;
