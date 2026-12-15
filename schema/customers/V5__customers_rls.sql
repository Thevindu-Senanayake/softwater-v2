-- customers V5: row level security for every table of the module, only through the platform helper
-- (platform.enable_tenant_rls enables + forces RLS and creates policy tenant_isolation on platform.current_org()).
-- Hand-written policies are forbidden (06-contracts s6.3). Spec: specs/03-customers.md s2.5.
-- Every table created in V1..V4 is listed; the integration test RlsCoverageIT fails if a customers table is missing here.

call platform.enable_tenant_rls('customers.customer_id_store');
call platform.enable_tenant_rls('customers.connection_id_store');
call platform.enable_tenant_rls('customers.common_id_store');
call platform.enable_tenant_rls('customers.customer');
call platform.enable_tenant_rls('customers.customer_log');
call platform.enable_tenant_rls('customers.agent');
call platform.enable_tenant_rls('customers.employee');
call platform.enable_tenant_rls('customers.supplier');
call platform.enable_tenant_rls('customers.committee_member');

call platform.enable_tenant_rls('customers.tariff');
call platform.enable_tenant_rls('customers.tariff_rate');
call platform.enable_tenant_rls('customers.connection');
call platform.enable_tenant_rls('customers.connection_log');
call platform.enable_tenant_rls('customers.beneficiary');
call platform.enable_tenant_rls('customers.connection_document');
call platform.enable_tenant_rls('customers.connection_document_log');
call platform.enable_tenant_rls('customers.customer_serving_log');

call platform.enable_tenant_rls('customers.water_meter');
call platform.enable_tenant_rls('customers.connected_meter');
call platform.enable_tenant_rls('customers.meter_reading');
call platform.enable_tenant_rls('customers.meter_reading_rate');
call platform.enable_tenant_rls('customers.connection_reconnect');

call platform.enable_tenant_rls('customers.fund_category');
call platform.enable_tenant_rls('customers.loan');
call platform.enable_tenant_rls('customers.fund');
call platform.enable_tenant_rls('customers.concession');
call platform.enable_tenant_rls('customers.recovery');
call platform.enable_tenant_rls('customers.connection_payment');
call platform.enable_tenant_rls('customers.plan_installment');

call platform.grant_app('customers');
