-- R10c v2: inventory document sequences, identity account-code stores and the org code sequence (last value).
-- reads: inventory.document_sequence, identity.account_code_store, identity.org_code_seq
SELECT type, prefix, next_no FROM inventory.document_sequence WHERE org_id = :org;
SELECT store_type, next_id FROM identity.account_code_store WHERE org_id = :org;
SELECT last_value, is_called FROM identity.org_code_seq;
