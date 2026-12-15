-- Integrity guards (spec 02 s6): pair balance, immutability, append-only privileges.

-- (a) every (entry_id, pair_no) inserted in one statement must balance. Exempt: migrated entries and entries flagged
--     compat_unbalanced (D-026). AGENT zero pairs sum to 0 and pass. Statement-level trigger with a transition table
--     (constraint triggers cannot be statement-level); both lines of one pair are always inserted by one statement.
create function ledger.check_pairs_balanced() returns trigger language plpgsql as $$
declare
  bad record;
begin
  select nl.entry_id, nl.pair_no,
         sum(case nl.side when 'D' then nl.amount else -nl.amount end) as diff
    into bad
    from new_lines nl
    join ledger.journal_entry e on e.id = nl.entry_id
   where not e.is_migrated and not e.compat_unbalanced
   group by nl.entry_id, nl.pair_no
  having sum(case nl.side when 'D' then nl.amount else -nl.amount end) <> 0
   limit 1;
  if found then
    raise exception 'ledger pair % of entry % is unbalanced by %', bad.pair_no, bad.entry_id, bad.diff
      using errcode = '23514';
  end if;
  return null;
end $$;

create trigger trg_pairs_balanced after insert on ledger.journal_line
  referencing new table as new_lines for each statement execute function ledger.check_pairs_balanced();

-- (b) immutability: journal tables are append-only (platform.forbid_change raises on UPDATE/DELETE)
create trigger trg_line_immutable   before update or delete on ledger.journal_line       for each row execute function platform.forbid_change();
create trigger trg_entry_immutable  before update or delete on ledger.journal_entry      for each row execute function platform.forbid_change();
create trigger trg_txn_immutable    before update or delete on ledger.ledger_transaction for each row execute function platform.forbid_change();
create trigger trg_marker_immutable before update or delete on ledger.reversal_marker    for each row execute function platform.forbid_change();

-- (c) privileges: the app role cannot mutate journal tables even if a trigger is dropped.
--     Runs after the grant_app calls of V1 and V2 (grant_app re-grants update/delete on every table).
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'softwater_app') then
    revoke update, delete, truncate on ledger.journal_entry, ledger.journal_line,
                                       ledger.ledger_transaction, ledger.reversal_marker from softwater_app;
  end if;
end $$;
