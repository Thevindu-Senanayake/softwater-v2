-- R11 v2 only: orphan checks across module boundaries (cross-schema reads are allowed for this read-only tool, 07 s4). Every row is a violation.
-- reads: billing.bill, customers.connection, billing.bill_run, customers.plan_installment, customers.loan, customers.fund, customers.concession, customers.recovery, customers.connection_payment, customers.connection_reconnect, inventory.invoice_installment, inventory.invoice, billing.connection_receipt, identity.cash_account, ledger.journal_line, ledger.account, ledger.journal_entry, customers.meter_reading, customers.connected_meter, billing.bill_adjustment, inventory.stock_movement, inventory.stock_batch
SELECT 'bill_without_connection' AS check_name, b.id::text AS ref FROM billing.bill b LEFT JOIN customers.connection c ON c.id = b.connection_id AND c.org_id = b.org_id WHERE b.org_id = :org AND c.id IS NULL
UNION ALL
SELECT 'bill_with_missing_run', b.id::text FROM billing.bill b LEFT JOIN billing.bill_run r ON r.id = b.run_id WHERE b.org_id = :org AND b.run_id IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'plan_installment_without_plan', i.id::text FROM customers.plan_installment i
  LEFT JOIN customers.loan p1 ON i.plan_kind = 'LOAN' AND p1.id = i.plan_id
  LEFT JOIN customers.fund p2 ON i.plan_kind = 'FUND' AND p2.id = i.plan_id
  LEFT JOIN customers.concession p3 ON i.plan_kind = 'CONCESSION' AND p3.id = i.plan_id
  LEFT JOIN customers.recovery p4 ON i.plan_kind = 'RECOVERY' AND p4.id = i.plan_id
  LEFT JOIN customers.connection_payment p5 ON i.plan_kind = 'NEW_CONNECTION' AND p5.id = i.plan_id
  WHERE i.org_id = :org AND p1.id IS NULL AND p2.id IS NULL AND p3.id IS NULL AND p4.id IS NULL AND p5.id IS NULL
UNION ALL
SELECT 'plan_installment_with_missing_bill', i.id::text FROM customers.plan_installment i LEFT JOIN billing.bill b ON b.id = i.bill_id WHERE i.org_id = :org AND i.bill_id IS NOT NULL AND b.id IS NULL
UNION ALL
SELECT 'plan_installment_with_missing_run', i.id::text FROM customers.plan_installment i LEFT JOIN billing.bill_run r ON r.id = i.bill_run_id WHERE i.org_id = :org AND i.bill_run_id IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'reconnect_with_missing_bill', x.id::text FROM customers.connection_reconnect x LEFT JOIN billing.bill b ON b.id = x.bill_id WHERE x.org_id = :org AND x.bill_id IS NOT NULL AND b.id IS NULL
UNION ALL
SELECT 'invoice_installment_with_missing_bill', i.id::text FROM inventory.invoice_installment i LEFT JOIN billing.bill b ON b.id = i.bill_id WHERE i.org_id = :org AND i.bill_id IS NOT NULL AND b.id IS NULL
UNION ALL
SELECT 'invoice_installment_with_missing_run', i.id::text FROM inventory.invoice_installment i LEFT JOIN billing.bill_run r ON r.id = i.bill_run_id WHERE i.org_id = :org AND i.bill_run_id IS NOT NULL AND r.id IS NULL
UNION ALL
SELECT 'invoice_without_connection', v.id::text FROM inventory.invoice v LEFT JOIN customers.connection c ON c.id = v.connection_id AND c.org_id = v.org_id WHERE v.org_id = :org AND c.id IS NULL
UNION ALL
SELECT 'receipt_with_missing_connection', r.id::text FROM billing.connection_receipt r LEFT JOIN customers.connection c ON c.id = r.connection_id AND c.org_id = r.org_id WHERE r.org_id = :org AND r.connection_id IS NOT NULL AND c.id IS NULL
UNION ALL
SELECT 'receipt_with_missing_cash_account', r.id::text FROM billing.connection_receipt r LEFT JOIN identity.cash_account a ON a.id = r.cash_account_id WHERE r.org_id = :org AND r.cash_account_id IS NOT NULL AND a.id IS NULL
UNION ALL
SELECT 'bill_adjustment_without_connection', j.id::text FROM billing.bill_adjustment j LEFT JOIN customers.connection c ON c.id = j.connection_id AND c.org_id = j.org_id WHERE j.org_id = :org AND c.id IS NULL
UNION ALL
SELECT 'journal_line_without_account', l.id::text FROM ledger.journal_line l LEFT JOIN ledger.account a ON a.id = l.account_id WHERE l.org_id = :org AND a.id IS NULL
UNION ALL
SELECT 'journal_line_without_entry', l.id::text FROM ledger.journal_line l LEFT JOIN ledger.journal_entry e ON e.id = l.entry_id WHERE l.org_id = :org AND e.id IS NULL
UNION ALL
SELECT 'meter_reading_without_connected_meter', m.id::text FROM customers.meter_reading m LEFT JOIN customers.connected_meter c ON c.id = m.connected_meter_id WHERE m.org_id = :org AND c.id IS NULL
UNION ALL
SELECT 'stock_movement_without_batch', s.id::text FROM inventory.stock_movement s LEFT JOIN inventory.stock_batch b ON b.id = s.batch_id WHERE s.org_id = :org AND b.id IS NULL;
