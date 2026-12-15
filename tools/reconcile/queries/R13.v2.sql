-- R13 v2: plan_installment (kind column) and inventory.invoice_installment (complaint_installment is dropped: R-INV-EMPTY).
-- reads: customers.plan_installment, inventory.invoice_installment
SELECT plan_kind AS kind, status, COUNT(*) AS n, SUM(amount) AS amount FROM customers.plan_installment WHERE org_id = :org GROUP BY plan_kind, status
UNION ALL
SELECT 'INVOICE', status, COUNT(*), SUM(amount) FROM inventory.invoice_installment WHERE org_id = :org GROUP BY status;
