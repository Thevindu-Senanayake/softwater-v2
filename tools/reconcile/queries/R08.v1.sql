-- R8 v1 (MySQL 8): stock on hand per product, and the last running product balance per product.
SELECT s.productId, SUM(s.quantity) AS qty, SUM(s.returnedQuantity) AS returned, SUM(s.quantity * s.cost) AS stock_value
FROM ${V1_INV}.stock s WHERE s.orgId = :org AND s.deletedAt IS NULL GROUP BY s.productId;
SELECT t.productId, t.productBalance FROM (
  SELECT s.productId, sl.productBalance, ROW_NUMBER() OVER (PARTITION BY s.productId ORDER BY sl.id DESC) AS rn
  FROM ${V1_INV}.stock_ledger sl JOIN ${V1_INV}.stock s ON s.id = sl.stockId WHERE sl.orgId = :org) t
WHERE t.rn = 1;
