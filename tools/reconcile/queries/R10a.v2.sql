-- R10a v2: reference sequences and the transaction counter. Pass: next_id >= nextId; org_sequence.last_txn_no = max(txn_no).
-- reads: ledger.reference_sequence, ledger.org_sequence, ledger.ledger_transaction
SELECT type, prefix, next_id FROM ledger.reference_sequence WHERE org_id = :org;
SELECT s.book, s.last_txn_no, (SELECT MAX(t.txn_no) FROM ledger.ledger_transaction t WHERE t.org_id = s.org_id AND t.book = s.book) AS max_txn_no
FROM ledger.org_sequence s WHERE s.org_id = :org;
