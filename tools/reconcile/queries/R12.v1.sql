-- R12 v1 (MySQL 8): vouchers and expenses.
SELECT v.type, COUNT(*) AS n, SUM(v.totalAmount) AS total, SUM(v.totalPaidAmount) AS paid, SUM(v.totalDiscountReceived) AS discount
FROM ${V1_LEDGER}.voucher v WHERE v.orgId = :org AND v.deletedAt IS NULL GROUP BY v.type;
SELECT COUNT(*) AS n, SUM(amount) AS amount, SUM(paidAmount) AS paid, SUM(discountReceived) AS discount
FROM ${V1_LEDGER}.expense WHERE orgId = :org AND deletedAt IS NULL;
