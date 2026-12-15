-- R2 v2: recomputed stream balance (sum of signed_amount, D-025) and balance_after of the newest line of the stream.
-- reads: ledger.account_balance, ledger.account, ledger.journal_line
SELECT a.code AS "accountCode", b.is_lending AS "isLending", b.is_legacy AS "isOld", b.balance AS net,
       (SELECT jl.balance_after FROM ledger.journal_line jl
         WHERE jl.org_id = b.org_id AND jl.account_id = b.account_id
           AND jl.is_lending = b.is_lending AND jl.is_legacy = b.is_legacy
         ORDER BY jl.id DESC LIMIT 1) AS last_line_balance
FROM ledger.account_balance b
JOIN ledger.account a ON a.id = b.account_id AND a.org_id = b.org_id
WHERE b.org_id = :org AND a.book = 'GENERAL';
