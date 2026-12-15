-- R10b v1 (MySQL 8): customers-owned counters (auth stores and connection stores; the three billing types are excluded, see R10a).
SELECT 'customer_id_store' AS store, '' AS type, prefix, nextId FROM ${V1_AUTH}.customer_id_store WHERE orgId = :org AND deletedAt IS NULL
UNION ALL
SELECT 'auth_service_id_store', type, prefix, nextId FROM ${V1_AUTH}.auth_service_id_store WHERE orgId = :org AND deletedAt IS NULL
UNION ALL
SELECT 'connection_id_store', '', prefix, nextId FROM ${V1_CONN}.connection_id_store WHERE orgId = :org AND deletedAt IS NULL
UNION ALL
SELECT 'connection_common_id_store', type, prefix, nextId FROM ${V1_CONN}.connection_common_id_store
 WHERE orgId = :org AND type NOT IN ('FUND_VOUCHER', 'CREDIT_INVOICE_ID', 'METER_READING_AND_BALANCE_MIGRATOR');
