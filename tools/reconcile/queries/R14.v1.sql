-- R14 v1 (MySQL 8): identity and customers head counts.
SELECT 'users' AS k, role AS v, COUNT(*) AS n FROM ${V1_AUTH}.user WHERE orgId = :org AND deletedAt IS NULL GROUP BY role
UNION ALL
SELECT 'customers', '', COUNT(*) FROM ${V1_AUTH}.customer WHERE orgId = :org AND deletedAt IS NULL
UNION ALL
SELECT 'connections', CAST(activeStatus AS CHAR), COUNT(*) FROM ${V1_CONN}.connection WHERE orgId = :org AND deletedAt IS NULL GROUP BY activeStatus
UNION ALL
SELECT 'roles', '', COUNT(*) FROM ${V1_AUTH}.user_role WHERE orgId = :org AND deletedAt IS NULL
UNION ALL
SELECT 'tariffs', '', COUNT(*) FROM ${V1_CONN}.tariff WHERE orgId = :org AND deletedAt IS NULL;
