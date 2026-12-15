-- R14 v2: identity and customers head counts. role_permission rows are compared separately by the identity mapping test (PI-17).
-- reads: identity.app_user, customers.customer, customers.connection, identity.role, customers.tariff
SELECT 'users' AS k, role AS v, COUNT(*) AS n FROM identity.app_user WHERE org_id = :org AND deleted_at IS NULL GROUP BY role
UNION ALL
SELECT 'customers', '', COUNT(*) FROM customers.customer WHERE org_id = :org AND deleted_at IS NULL
UNION ALL
SELECT 'connections', active_status, COUNT(*) FROM customers.connection WHERE org_id = :org AND deleted_at IS NULL GROUP BY active_status
UNION ALL
SELECT 'roles', '', COUNT(*) FROM identity.role WHERE org_id = :org AND deleted_at IS NULL
UNION ALL
SELECT 'tariffs', '', COUNT(*) FROM customers.tariff WHERE org_id = :org AND deleted_at IS NULL;
