-- R8 v2: stock_batch is v1 stock, stock_movement is v1 stock_ledger (05 C5).
-- reads: inventory.stock_batch, inventory.stock_movement
SELECT b.product_id AS "productId", SUM(b.quantity_on_hand) AS qty, SUM(b.returned_qty) AS returned, SUM(b.quantity_on_hand * b.unit_cost) AS stock_value
FROM inventory.stock_batch b WHERE b.org_id = :org GROUP BY b.product_id;
SELECT t.product_id AS "productId", t.product_balance_after AS "productBalance" FROM (
  SELECT m.product_id, m.product_balance_after, ROW_NUMBER() OVER (PARTITION BY m.product_id ORDER BY m.id DESC) AS rn
  FROM inventory.stock_movement m WHERE m.org_id = :org) t
WHERE t.rn = 1;
