-- R10b v2: customers id stores. Pass: next_id >= nextId and > the max numeric suffix of existing codes of the prefix.
-- reads: customers.customer_id_store, customers.connection_id_store, customers.common_id_store
SELECT 'customer_id_store' AS store, '' AS type, prefix, next_id FROM customers.customer_id_store WHERE org_id = :org
UNION ALL
SELECT 'connection_id_store', '', prefix, next_id FROM customers.connection_id_store WHERE org_id = :org
UNION ALL
SELECT 'common_id_store', type, prefix, next_id FROM customers.common_id_store WHERE org_id = :org;
