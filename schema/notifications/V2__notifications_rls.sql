-- Tenant isolation via the platform helper. processed_event has no org_id (schema/rls-exceptions.txt).
call platform.enable_tenant_rls('notifications.task_notification');
call platform.enable_tenant_rls('notifications.sms_settings');
call platform.enable_tenant_rls('notifications.delivery');
