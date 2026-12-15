-- Tenant isolation via the platform helper (no hand-written policies, no ledger-local current_org()).
call platform.enable_tenant_rls('ledger.account');
call platform.enable_tenant_rls('ledger.fiscal_period');
call platform.enable_tenant_rls('ledger.org_sequence');
call platform.enable_tenant_rls('ledger.ledger_transaction');
call platform.enable_tenant_rls('ledger.journal_entry');
call platform.enable_tenant_rls('ledger.journal_line');
call platform.enable_tenant_rls('ledger.account_balance');
call platform.enable_tenant_rls('ledger.reversal_marker');
call platform.enable_tenant_rls('ledger.reference_sequence');
call platform.enable_tenant_rls('ledger.operator_entry_request');
call platform.enable_tenant_rls('ledger.operator_entry_line');
