-- identity V2: seed of global reference data (spec 01 s3.2). The values are the v1 lazy seeds
-- (org-meta-service complaint-category/solution/work-order-action services, findAll() -> initData).
-- Ids are fixed so that every environment is identical; the migration keeps v1 rows whose names differ (spec 01 s1.4).
-- Seed scope also covers D-040: role-to-permission grants for v1 screens without permissions are DATA of the migration
-- (tools/migrate mapping identity.yml), not of this file; no role is seeded here.

insert into identity.complaint_category (id, name) values
  (1, 'Billing'),
  (2, 'Maintenances'),
  (3, 'Other');

insert into identity.complaint_solution (id, name) values
  ('0198a000-0000-7000-8000-000000000001', 'The bypass pipeline to the domestic entrance was repaired'),
  ('0198a000-0000-7000-8000-000000000002', 'The main pipeline was repaired');

insert into identity.complaint_work_order_action (id, name) values
  ('0198a000-0000-7000-8000-000000000011', 'Referred to the Maintenance Division'),
  ('0198a000-0000-7000-8000-000000000012', 'Referred to the Executive Committee for approval'),
  ('0198a000-0000-7000-8000-000000000013', 'The information is still being checked'),
  ('0198a000-0000-7000-8000-000000000014', 'Further details are requested');
