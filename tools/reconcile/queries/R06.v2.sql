-- R6 v2: created_at is converted to the migration source zone (:zone, Asia/Colombo, D-033) before year/month.
-- reads: billing.connection_receipt
SELECT date_part('year', created_at AT TIME ZONE :zone)::int AS y, date_part('month', created_at AT TIME ZONE :zone)::int AS m,
       status, transaction_status, payment_method, COUNT(*) AS n,
       SUM(amount) AS amount, SUM(agent_commission) AS commission, SUM(service_charge) AS service_charge
FROM billing.connection_receipt WHERE org_id = :org GROUP BY 1, 2, 3, 4, 5;
