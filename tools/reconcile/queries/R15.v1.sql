-- R15 v1 (MySQL 8): migrate verify rule R-RCPT-NULLDATES (D-072). v1 never writes these receipt dates
-- (connection-receipt.entity.ts:81-88; no writer in ledger-service/src). A count > 0 raises the ERROR anomaly
-- RECEIPT_DATE_NOT_NULL, blocks the run and re-opens decision D-072. There is no v2 file: the columns are not migrated.
SELECT COUNT(*) AS rows_with_receipt_date
FROM ${V1_LEDGER}.connection_receipt
WHERE orgId = :org AND (postedAt IS NOT NULL OR rescheduledAt IS NOT NULL OR repostedAt IS NOT NULL);
