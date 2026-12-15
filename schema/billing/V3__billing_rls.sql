-- Tenant isolation through the platform helper (no hand-written policies, no billing-local current_org()).
-- Every billing table has org_id uuid not null. Privileges: call platform.grant_app('billing') is in V1 and V2.
call platform.enable_tenant_rls('billing.bill_run');
call platform.enable_tenant_rls('billing.bill_run_item');
call platform.enable_tenant_rls('billing.bill');
call platform.enable_tenant_rls('billing.bill_adjustment');
call platform.enable_tenant_rls('billing.bill_discount_setting');
call platform.enable_tenant_rls('billing.bill_discount');
call platform.enable_tenant_rls('billing.bill_special_note');
call platform.enable_tenant_rls('billing.connection_receipt');
call platform.enable_tenant_rls('billing.agent_deposit_receipt');
call platform.enable_tenant_rls('billing.agent_deposit_refund');
call platform.enable_tenant_rls('billing.subscription_receipt');
call platform.enable_tenant_rls('billing.subscription_refund');
call platform.enable_tenant_rls('billing.voucher');
call platform.enable_tenant_rls('billing.expense');
call platform.enable_tenant_rls('billing.supplier_refund');
call platform.enable_tenant_rls('billing.supplier_refund_detail');
call platform.enable_tenant_rls('billing.cash_transfer');
call platform.enable_tenant_rls('billing.cash_interest');
call platform.enable_tenant_rls('billing.income');
call platform.enable_tenant_rls('billing.fund_voucher');
call platform.enable_tenant_rls('billing.credit_invoice');
call platform.enable_tenant_rls('billing.credit_invoice_detail');
call platform.enable_tenant_rls('billing.meter_reading_balance_migration_log');
