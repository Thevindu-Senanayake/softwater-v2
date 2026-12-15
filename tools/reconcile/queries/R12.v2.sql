-- R12 v2: vouchers and expenses.
-- reads: billing.voucher, billing.expense
SELECT v.type, COUNT(*) AS n, SUM(v.total_amount) AS total, SUM(v.total_paid_amount) AS paid, SUM(v.total_discount_received) AS discount
FROM billing.voucher v WHERE v.org_id = :org GROUP BY v.type;
SELECT COUNT(*) AS n, SUM(amount) AS amount, SUM(paid_amount) AS paid, SUM(discount_received) AS discount
FROM billing.expense WHERE org_id = :org;
