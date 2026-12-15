-- V03 v2 only (migrate verify 3.7 item 4): the transaction counter is not behind the highest migrated txn_no. Any row is a failure.
-- reads: ledger.org_sequence, ledger.ledger_transaction
SELECT s.book, s.last_txn_no, m.max_txn_no
FROM ledger.org_sequence s
JOIN (SELECT t.org_id, t.book, MAX(t.txn_no) AS max_txn_no FROM ledger.ledger_transaction t WHERE t.org_id = :org GROUP BY 1, 2) m
  ON m.org_id = s.org_id AND m.book = s.book
WHERE s.org_id = :org AND s.last_txn_no < m.max_txn_no;
