-- R10c v1 (MySQL 8): inventory and org-service counters.
SELECT type, prefix, nextId FROM ${V1_INV}.inventory_service_id_store WHERE orgId = :org AND deletedAt IS NULL;
SELECT type, prefix, nextId FROM ${V1_ORG}.org_service_id_store WHERE orgId = :org AND deletedAt IS NULL;
SELECT prefix, nextId FROM ${V1_ORG}.org_id_store WHERE deletedAt IS NULL;
