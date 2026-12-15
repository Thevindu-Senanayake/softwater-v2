-- R6b v2: other receipt kinds.
-- reads: billing.connection_receipt, billing.subscription_receipt, billing.subscription_refund, billing.agent_deposit_receipt, billing.agent_deposit_refund
SELECT 'settled_unrecognized' AS kind, '' AS status, COUNT(*) AS n, COALESCE(SUM(amount), 0) AS amount
  FROM billing.connection_receipt WHERE org_id = :org AND unrecognized_receipt_settle_code IS NOT NULL
UNION ALL
SELECT 'subscription_receipt', '', COUNT(*), COALESCE(SUM(amount), 0) FROM billing.subscription_receipt WHERE org_id = :org
UNION ALL
SELECT 'subscription_refund', '', COUNT(*), COALESCE(SUM(amount), 0) FROM billing.subscription_refund WHERE org_id = :org
UNION ALL
SELECT 'agent_deposit_receipt', transaction_status, COUNT(*), COALESCE(SUM(amount), 0)
  FROM billing.agent_deposit_receipt WHERE org_id = :org GROUP BY transaction_status
UNION ALL
SELECT 'agent_deposit_refund', '', COUNT(*), COALESCE(SUM(amount), 0) FROM billing.agent_deposit_refund WHERE org_id = :org;
