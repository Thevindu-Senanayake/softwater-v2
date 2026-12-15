-- R10a v1 (MySQL 8): ledger-owned counters. The three billing counters live in connection_common_id_store (D-049).
SELECT type, prefix, nextId FROM ${V1_LEDGER}.ledger_service_id_store WHERE orgId = :org AND deletedAt IS NULL
UNION ALL
SELECT type, prefix, nextId FROM ${V1_CONN}.connection_common_id_store
 WHERE orgId = :org AND type IN ('FUND_VOUCHER', 'CREDIT_INVOICE_ID', 'METER_READING_AND_BALANCE_MIGRATOR');
SELECT MAX(CAST(transactionId AS UNSIGNED)) AS max_txn_no FROM ${V1_LEDGER}.ledger WHERE orgId = :org AND deletedAt IS NULL AND isOld = 0 AND transactionId REGEXP '^[0-9]+$';
