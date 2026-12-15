# 10 - v1 route coverage (generated)

Every live HTTP route of v1 (`softwater-backend/src/**/*.controller.ts`, commented code ignored) and where v2 serves it.
Generated on 2026-11-18 by the lead from the audit scripts kept with this report (`tools/coverage/`): `audit2.js` (routes,
stub detection), `match.js` (same method on the mapped v2 resource in specs 01-05), `report.js` (this file).

Status values: **MATCHED** a v2 endpoint row with the same method exists on the mapped resource; **MAPPED** the v2 spec
serves it through a generic table, a prose paragraph or a changed method (reason given; each was checked by hand);
**STUB** the v1 handler returns the Nest scaffold text, throws `Not implemented` or is empty, so nothing is ported;
**DECIDED** not ported by a recorded decision; **OPEN** no v2 location (must be zero).

Counts: 432 live routes; MATCHED 211; MAPPED 86; STUB 131; DECIDED 4; OPEN 0.

Non-HTTP v1 behaviour, checked separately: Bull queues `water_bill`, `loan_queue`, `fund_queue`, `recovery_queue`,
`invoice_queue` (specs 03, 04, 05 async tasks and the Spring Batch bill run); MySQL triggers `ledger_trigger`,
`ledger_balance_after_insert`, `update_running_balance_agent_ledger` (spec 02), `onCreateConnection`, `onUpdateConnection`
(spec 03), `onCreateComplaint`, `onUpdateComplaint`, `stock_ledger_trigger` (spec 05); no cron jobs exist in v1; all 105 v1
entities are in `schema/mapping/v1-entities.csv` (102 migrate, 3 dropped, `tools/validate-mapping.sh`).

Routes added to the specs by this audit: water meters list and by-ids, connection ids, connection contact numbers, plan
installment add-to-bill (five kinds), new-connection and invoice total lending, id-store reads, fund category by id and
update, agents/suppliers/employees by id and agent/supplier soft delete, the explicit read list of receipts and vouchers,
billing zones with open bill count (DEV-B19, DEV-B20, D-098).

| Method | v1 path | v1 controller | Status | v2 location |
|---|---|---|---|---|
| POST | `/:orgId/agent` | `auth-user-service/src/agent/agent.controller.ts` | MATCHED | POST /agents; POST /agent/report/receipt |
| GET | `/:orgId/agent` | `auth-user-service/src/agent/agent.controller.ts` | MATCHED | GET /agents/{id}; GET /agents |
| GET | `/:orgId/agent/:id` | `auth-user-service/src/agent/agent.controller.ts` | MATCHED | GET /agents/{id} |
| PATCH | `/:orgId/agent/:id` | `auth-user-service/src/agent/agent.controller.ts` | MATCHED | PATCH /agents/{id} |
| DELETE | `/:orgId/agent/:id` | `auth-user-service/src/agent/agent.controller.ts` | MATCHED | DELETE /agents/{id} |
| POST | `/auth/login` | `auth-user-service/src/auth/auth.controller.ts` | MATCHED | POST /auth/login; POST /auth/login |
| POST | `/auth/login/agent` | `auth-user-service/src/auth/auth.controller.ts` | MATCHED | POST /auth/login; POST /auth/login |
| GET | `/auth/user/me` | `auth-user-service/src/auth/auth.controller.ts` | MATCHED | GET /auth/user/me; GET /auth/user/me |
| GET | `/:orgId/customer/search` | `auth-user-service/src/customer/customer.controller.ts` | MATCHED | GET /customers; GET /customers/{cusId} |
| GET | `/:orgId/customer` | `auth-user-service/src/customer/customer.controller.ts` | MATCHED | GET /customers; GET /customers/{cusId} |
| GET | `/:orgId/customer/:id` | `auth-user-service/src/customer/customer.controller.ts` | MATCHED | GET /customers/{cusId} |
| PATCH | `/:orgId/customer/:id` | `auth-user-service/src/customer/customer.controller.ts` | MATCHED | PATCH /customers/{cusId}; PUT /customers/{cusId}/images/{kind} |
| POST | `/:orgId/customer` | `auth-user-service/src/customer/customer.controller.ts` | MATCHED | POST /customers |
| POST | `/:orgId/customer/profile-picture/:id` | `auth-user-service/src/customer/customer.controller.ts` | MAPPED | spec 03 s7: `PUT /customers/{cusId}/images/{kind}` (PUT replaces the four POST uploads) |
| POST | `/:orgId/customer/nic-front/:id` | `auth-user-service/src/customer/customer.controller.ts` | MAPPED | spec 03 s7: `PUT /customers/{cusId}/images/{kind}` (PUT replaces the four POST uploads) |
| POST | `/:orgId/customer/nic-rear/:id` | `auth-user-service/src/customer/customer.controller.ts` | MAPPED | spec 03 s7: `PUT /customers/{cusId}/images/{kind}` (PUT replaces the four POST uploads) |
| POST | `/:orgId/customer/signature/:id` | `auth-user-service/src/customer/customer.controller.ts` | MAPPED | spec 03 s7: `PUT /customers/{cusId}/images/{kind}` (PUT replaces the four POST uploads) |
| DELETE | `/:orgId/customer/profile-picture/:id` | `auth-user-service/src/customer/customer.controller.ts` | MATCHED | DELETE /customers/{cusId}/images/{kind} |
| DELETE | `/:orgId/customer/nic-front/:id` | `auth-user-service/src/customer/customer.controller.ts` | MATCHED | DELETE /customers/{cusId}/images/{kind} |
| DELETE | `/:orgId/customer/nic-rear/:id` | `auth-user-service/src/customer/customer.controller.ts` | MATCHED | DELETE /customers/{cusId}/images/{kind} |
| DELETE | `/:orgId/customer/signature/:id` | `auth-user-service/src/customer/customer.controller.ts` | MATCHED | DELETE /customers/{cusId}/images/{kind} |
| DELETE | `/:orgId/customer/:id` | `auth-user-service/src/customer/customer.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/customer-id-store` | `auth-user-service/src/customer-id-store/customer-id-store.controller.ts` | MAPPED | spec 03 s7: `PUT /customer-id-store` (upsert replaces POST), `GET /customer-id-store` |
| GET | `/:orgId/customer-id-store` | `auth-user-service/src/customer-id-store/customer-id-store.controller.ts` | MATCHED | GET /customer-id-store |
| GET | `/:orgId/customer-log/:id` | `auth-user-service/src/customer-log/customer-log.controller.ts` | MATCHED | GET /customers/{cusId} |
| POST | `/:orgId/employee` | `auth-user-service/src/employee/employee.controller.ts` | MATCHED | POST /users; POST /users/reset-password |
| GET | `/:orgId/employee` | `auth-user-service/src/employee/employee.controller.ts` | MATCHED | GET /users; GET /users/{id} |
| GET | `/:orgId/employee/:id` | `auth-user-service/src/employee/employee.controller.ts` | MATCHED | GET /users/{id}; GET /users/{id} |
| PATCH | `/:orgId/employee/:id` | `auth-user-service/src/employee/employee.controller.ts` | MATCHED | PATCH /users/{id}; PATCH /users/{id} |
| DELETE | `/:orgId/employee/:id` | `auth-user-service/src/employee/employee.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/supplier` | `auth-user-service/src/supplier/supplier.controller.ts` | MATCHED | POST /suppliers |
| GET | `/:orgId/supplier` | `auth-user-service/src/supplier/supplier.controller.ts` | MATCHED | GET /suppliers/{id}; GET /suppliers |
| GET | `/:orgId/supplier/:id` | `auth-user-service/src/supplier/supplier.controller.ts` | MATCHED | GET /suppliers/{id} |
| PATCH | `/:orgId/supplier/:id` | `auth-user-service/src/supplier/supplier.controller.ts` | MATCHED | PATCH /suppliers/{id} |
| DELETE | `/:orgId/supplier/:id` | `auth-user-service/src/supplier/supplier.controller.ts` | MATCHED | DELETE /suppliers/{id} |
| POST | `/observers` | `auth-user-service/src/user/observer.controller.ts` | MATCHED | POST /observers; POST /observers/reset-password |
| PATCH | `/observers/:id` | `auth-user-service/src/user/observer.controller.ts` | MATCHED | PATCH /observers/{id}; PATCH /observers/{id} |
| POST | `/observers/reset-password` | `auth-user-service/src/user/observer.controller.ts` | MATCHED | POST /observers; POST /observers/reset-password |
| GET | `/observers` | `auth-user-service/src/user/observer.controller.ts` | MATCHED | GET /observers; GET /observers/{id} |
| GET | `/observers/:id` | `auth-user-service/src/user/observer.controller.ts` | MATCHED | GET /observers/{id}; GET /observers/{id} |
| POST | `/:orgId/users` | `auth-user-service/src/user/user.controller.ts` | MATCHED | POST /users; POST /users/reset-password |
| PATCH | `/:orgId/users/:id` | `auth-user-service/src/user/user.controller.ts` | MATCHED | PATCH /users/{id}; PATCH /users/{id} |
| POST | `/:orgId/users/reset-password` | `auth-user-service/src/user/user.controller.ts` | MATCHED | POST /users; POST /users/reset-password |
| GET | `/:orgId/users` | `auth-user-service/src/user/user.controller.ts` | MATCHED | GET /users; GET /users/{id} |
| GET | `/:orgId/users/:id` | `auth-user-service/src/user/user.controller.ts` | MATCHED | GET /users/{id}; GET /users/{id} |
| POST | `/:orgId/user-role` | `auth-user-service/src/user-role/user-role.controller.ts` | MATCHED | POST /user-roles; POST /user-roles |
| GET | `/:orgId/user-role` | `auth-user-service/src/user-role/user-role.controller.ts` | MATCHED | GET /user-roles; GET /user-roles/{id} |
| GET | `/:orgId/user-role/:id` | `auth-user-service/src/user-role/user-role.controller.ts` | MATCHED | GET /user-roles/{id}; GET /user-roles/{id} |
| PATCH | `/:orgId/user-role/:id` | `auth-user-service/src/user-role/user-role.controller.ts` | MATCHED | PATCH /user-roles/{id}; PATCH /user-roles/{idB} |
| DELETE | `/:orgId/user-role/:id` | `auth-user-service/src/user-role/user-role.controller.ts` | MATCHED | DELETE /user-roles/{id}; DELETE /user-roles/{id} |
| POST | `/:orgId/committee-member` | `connection-service/src/committee-member/committee-member.controller.ts` | MAPPED | spec 03 s7: `POST/PATCH/DELETE /committee-members`, GET with `COMMITTEE_MEMBER_READ` |
| GET | `/:orgId/committee-member` | `connection-service/src/committee-member/committee-member.controller.ts` | MAPPED | spec 03 s7: `POST/PATCH/DELETE /committee-members`, GET with `COMMITTEE_MEMBER_READ` |
| DELETE | `/:orgId/committee-member/:id` | `connection-service/src/committee-member/committee-member.controller.ts` | MAPPED | spec 03 s7: `POST/PATCH/DELETE /committee-members`, GET with `COMMITTEE_MEMBER_READ` |
| POST | `/:orgId/concession-installment/:installmentId/bills` | `connection-service/src/concession/concession-installment/concession-installment.controller.ts` | MAPPED | spec 03 s7: `POST /plans/concession/installments/{installmentId}/add-to-bill` (CUST-11, DEV-B20) |
| GET | `/:orgId/concession-installment/installments-on-next-bill/:connectionId` | `connection-service/src/concession/concession-installment/concession-installment.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| POST | `/:orgId/concession` | `connection-service/src/concession/concession.controller.ts` | MATCHED | POST /concessions; POST /concessions/{id}/approve |
| GET | `/:orgId/concession` | `connection-service/src/concession/concession.controller.ts` | MATCHED | GET /concessions; GET /concessions/{id} |
| POST | `/:orgId/concession/:id/approve` | `connection-service/src/concession/concession.controller.ts` | MAPPED | spec 03 s7: `POST /concessions/{id}/approve` |
| GET | `/:orgId/concession/:id` | `connection-service/src/concession/concession.controller.ts` | MATCHED | GET /concessions/{id} |
| DELETE | `/:orgId/concession/:id` | `connection-service/src/concession/concession.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/connected-meter` | `connection-service/src/connected-meter/connected-meter.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections |
| GET | `/:orgId/connected-meter` | `connection-service/src/connected-meter/connected-meter.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/connected-meter/connections/:connectionId/active` | `connection-service/src/connected-meter/connected-meter.controller.ts` | MAPPED | spec 03 s7: `GET /connections/{id}/meters/active` (CUST-7) |
| GET | `/:orgId/connected-meter/connections/:connectionId` | `connection-service/src/connected-meter/connected-meter.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| GET | `/:orgId/connected-meter/:id` | `connection-service/src/connected-meter/connected-meter.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/connected-meter/:id` | `connection-service/src/connected-meter/connected-meter.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/connected-meter/:id` | `connection-service/src/connected-meter/connected-meter.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/connection-disconnect-reconnect/:connectionId/disconnect` | `connection-service/src/connection/connection-disconnect-reconnect/connection-disconnect-reconnect.controller.ts` | MAPPED | spec 03 s7: `POST /connections/{id}/disconnect` (CUST-7) |
| POST | `/:orgId/connection-disconnect-reconnect/:connectionId/reconnect` | `connection-service/src/connection/connection-disconnect-reconnect/connection-disconnect-reconnect.controller.ts` | MAPPED | spec 04 s7B: `POST /connections/{connectionId}/reconnect` (BILL-18) |
| GET | `/:orgId/connection-document-log/:id` | `connection-service/src/connection/connection-document-log/connection-document-log.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| POST | `/:orgId/connection-documents/:connectionId` | `connection-service/src/connection/connection-documents/connection-documents.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections/{id}/transfer/{cusId} |
| GET | `/:orgId/connection-documents` | `connection-service/src/connection/connection-documents/connection-documents.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/connection-documents/:id` | `connection-service/src/connection/connection-documents/connection-documents.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/connection-documents/:id` | `connection-service/src/connection/connection-documents/connection-documents.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/connection-documents/:connectionId/:id` | `connection-service/src/connection/connection-documents/connection-documents.controller.ts` | MATCHED | DELETE /connections/{id}/documents; DELETE /connections/{id} |
| POST | `/:orgId/connection-payment-installment/:installmentId/bills` | `connection-service/src/connection/connection-payment-installment/connection-payment-installment.controller.ts` | MAPPED | spec 03 s7: `POST /plans/new-connection/installments/{installmentId}/add-to-bill` (CUST-11, DEV-B20) |
| GET | `/:orgId/connection-payment-installment/installments-on-next-bill/:connectionId` | `connection-service/src/connection/connection-payment-installment/connection-payment-installment.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| GET | `/:orgId/connection-payment-installment/total-lending/:connectionId` | `connection-service/src/connection/connection-payment-installment/connection-payment-installment.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| POST | `/:orgId/connection-report/connection-directory` | `connection-service/src/connection/connection-report/connection-report.controller.ts` | MATCHED | POST /connection-report/*; POST /connection-report/* |
| POST | `/:orgId/connection-report/connection-balance` | `connection-service/src/connection/connection-report/connection-report.controller.ts` | MATCHED | POST /connection-report/*; POST /connection-report/* |
| POST | `/:orgId/connection-report/connection-lending-balance` | `connection-service/src/connection/connection-report/connection-report.controller.ts` | MATCHED | POST /connection-report/*; POST /connection-report/* |
| POST | `/:orgId/connection` | `connection-service/src/connection/connection.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections |
| GET | `/:orgId/connection` | `connection-service/src/connection/connection.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| POST | `/:orgId/connection/with-latest-readings` | `connection-service/src/connection/connection.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections |
| GET | `/:orgId/connection/all/only-id` | `connection-service/src/connection/connection.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| GET | `/:orgId/connection/:id` | `connection-service/src/connection/connection.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| GET | `/:orgId/connection/agent/:id` | `connection-service/src/connection/connection.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| POST | `/:orgId/connection/based-on-criteria/count` | `connection-service/src/connection/connection.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections |
| POST | `/:orgId/connection/based-on-criteria/data` | `connection-service/src/connection/connection.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections |
| PATCH | `/:orgId/connection/:id` | `connection-service/src/connection/connection.controller.ts` | MATCHED | PATCH /connections/{id}; PATCH /connections/{id}/mobile-number |
| PATCH | `/:orgId/connection/update-mobile-number/:id` | `connection-service/src/connection/connection.controller.ts` | MATCHED | PATCH /connections/{id}; PATCH /connections/{id}/mobile-number |
| DELETE | `/:orgId/connection/:id` | `connection-service/src/connection/connection.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/connection/:id/transaction-doc-count` | `connection-service/src/connection/connection.controller.ts` | MAPPED | spec 04 s8A: `GET /connections/{id}/transaction-doc-count` (BILL-31) |
| POST | `/:orgId/connection/:id/transfer/:cusId` | `connection-service/src/connection/connection.controller.ts` | MAPPED | spec 03 s7: `POST /connections/{id}/transfer/{cusId}` (CUST-6) |
| POST | `/:orgId/connection-id-store` | `connection-service/src/connection-id-store/connection-id-store.controller.ts` | MAPPED | spec 03 s7: `PUT /connection-id-store` (upsert replaces POST), `GET /connection-id-store` |
| GET | `/:orgId/connection-id-store` | `connection-service/src/connection-id-store/connection-id-store.controller.ts` | MATCHED | GET /connection-id-store |
| GET | `/:orgId/connection-log/:id` | `connection-service/src/connection-log/connection-log.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| POST | `/:orgId/credit-invoice` | `connection-service/src/credit-invoice/credit-invoice.controller.ts` | MATCHED | POST /credit-invoices |
| GET | `/:orgId/credit-invoice/next-id` | `connection-service/src/credit-invoice/credit-invoice.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/credit-invoice/:id` | `connection-service/src/credit-invoice/credit-invoice.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/credit-invoice/:id` | `connection-service/src/credit-invoice/credit-invoice.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/credit-invoice/:id` | `connection-service/src/credit-invoice/credit-invoice.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/customer-serving-log/:connectionId` | `connection-service/src/customer-serving-log/customer-serving-log.controller.ts` | MAPPED | spec 03 s7: `POST/PATCH/DELETE /serving-logs`, `GET /serving-logs` |
| GET | `/:orgId/customer-serving-log` | `connection-service/src/customer-serving-log/customer-serving-log.controller.ts` | MAPPED | spec 03 s7: `POST/PATCH/DELETE /serving-logs`, `GET /serving-logs` |
| PATCH | `/:orgId/customer-serving-log/:id` | `connection-service/src/customer-serving-log/customer-serving-log.controller.ts` | MAPPED | spec 03 s7: `POST/PATCH/DELETE /serving-logs`, `GET /serving-logs` |
| DELETE | `/:orgId/customer-serving-log/:id` | `connection-service/src/customer-serving-log/customer-serving-log.controller.ts` | MAPPED | spec 03 s7: `POST/PATCH/DELETE /serving-logs`, `GET /serving-logs` |
| POST | `/:orgId/fund-installment/:installmentId/bills` | `connection-service/src/fund/fund-installment/fund-installment.controller.ts` | MAPPED | spec 03 s7: `POST /plans/fund/installments/{installmentId}/add-to-bill` (CUST-11, DEV-B20) |
| GET | `/:orgId/fund-installment/installments-on-next-bill/:connectionId` | `connection-service/src/fund/fund-installment/fund-installment.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| POST | `/:orgId/fund` | `connection-service/src/fund/fund.controller.ts` | MATCHED | POST /funds |
| GET | `/:orgId/fund` | `connection-service/src/fund/fund.controller.ts` | MATCHED | GET /funds; GET /funds/{id} |
| GET | `/:orgId/fund/:id` | `connection-service/src/fund/fund.controller.ts` | MATCHED | GET /funds/{id} |
| PATCH | `/:orgId/fund/:id` | `connection-service/src/fund/fund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/fund/:id` | `connection-service/src/fund/fund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/fund-category` | `connection-service/src/fund-category/fund-category.controller.ts` | MATCHED | POST /fund-categories |
| GET | `/:orgId/fund-category` | `connection-service/src/fund-category/fund-category.controller.ts` | MATCHED | GET /fund-categories; GET /fund-categories/{id} |
| GET | `/:orgId/fund-category/:id` | `connection-service/src/fund-category/fund-category.controller.ts` | MATCHED | GET /fund-categories/{id} |
| PATCH | `/:orgId/fund-category/:id` | `connection-service/src/fund-category/fund-category.controller.ts` | MATCHED | PATCH /fund-categories/{id} |
| DELETE | `/:orgId/fund-category/:id` | `connection-service/src/fund-category/fund-category.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/fund-voucher/:fundCategoryId` | `connection-service/src/fund-category/fund-voucher/fund-voucher.controller.ts` | MATCHED | POST /fund-vouchers/{fundCategoryId} |
| GET | `/:orgId/fund-voucher/:fundCategoryId` | `connection-service/src/fund-category/fund-voucher/fund-voucher.controller.ts` | MATCHED | GET /fund-vouchers/{fundCategoryId} |
| GET | `/:orgId/fund-voucher/:id` | `connection-service/src/fund-category/fund-voucher/fund-voucher.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/fund-voucher/:id` | `connection-service/src/fund-category/fund-voucher/fund-voucher.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/fund-voucher/:id` | `connection-service/src/fund-category/fund-voucher/fund-voucher.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/loan-installment/:installmentId/bills` | `connection-service/src/loan/loan-installment/loan-installment.controller.ts` | MAPPED | spec 03 s7: `POST /plans/loan/installments/{installmentId}/add-to-bill` (CUST-11, DEV-B20) |
| GET | `/:orgId/loan-installment/installments-on-next-bill/:connectionId` | `connection-service/src/loan/loan-installment/loan-installment.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| POST | `/:orgId/loan-installment` | `connection-service/src/loan/loan-installment/loan-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/loan-installment` | `connection-service/src/loan/loan-installment/loan-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/loan-installment/:id` | `connection-service/src/loan/loan-installment/loan-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/loan-installment/:id` | `connection-service/src/loan/loan-installment/loan-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/loan-installment/:id` | `connection-service/src/loan/loan-installment/loan-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/loan` | `connection-service/src/loan/loan.controller.ts` | MATCHED | POST /loans |
| GET | `/:orgId/loan` | `connection-service/src/loan/loan.controller.ts` | MATCHED | GET /loans; GET /loans/{id} |
| GET | `/:orgId/loan/:id` | `connection-service/src/loan/loan.controller.ts` | MATCHED | GET /loans/{id} |
| PATCH | `/:orgId/loan/:id` | `connection-service/src/loan/loan.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/loan/:id` | `connection-service/src/loan/loan.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/meter-reading` | `connection-service/src/meter-reading/meter-reading.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections |
| POST | `/:orgId/meter-reading/by-detailed-dto` | `connection-service/src/meter-reading/meter-reading.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections |
| GET | `/:orgId/meter-reading/connections/:connectionId/with-last-reading` | `connection-service/src/meter-reading/meter-reading.controller.ts` | MAPPED | spec 03 s7: `GET /connections/{id}/readings?page&pageSize` returns `{latest, count, data}` (CUST-7) |
| GET | `/:orgId/meter-reading/:id` | `connection-service/src/meter-reading/meter-reading.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/meter-reading/connections/:connectionId/latest` | `connection-service/src/meter-reading/meter-reading.controller.ts` | MAPPED | spec 03 s7: `GET /connections/{id}/readings/latest` (CUST-7) |
| GET | `/:orgId/meter-reading/connections/:connectionId/latest-three` | `connection-service/src/meter-reading/meter-reading.controller.ts` | MAPPED | spec 03 s7: `GET /connections/{id}/readings/latest-three` (CUST-7) |
| GET | `/:orgId/meter-reading/connections/:connectionId/consumption` | `connection-service/src/meter-reading/meter-reading.controller.ts` | MAPPED | spec 03 s7: `GET /connections/{id}/readings/consumption` (CUST-7) |
| PATCH | `/:orgId/meter-reading/:id` | `connection-service/src/meter-reading/meter-reading.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/meter-reading/:billCode` | `connection-service/src/meter-reading/meter-reading.controller.ts` | MATCHED | DELETE /meter-readings/{billCode}; DELETE /connections/{id}/documents |
| POST | `/:orgId/meter-reading-and-balance-migrator` | `connection-service/src/meter-reading-and-balance-migrator/meter-reading-and-balance-migrator.controller.ts` | MATCHED | POST /meter-reading-and-balance-migrator |
| GET | `/:orgId/meter-reading-and-balance-migrator` | `connection-service/src/meter-reading-and-balance-migrator/meter-reading-and-balance-migrator.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/meter-reading-and-balance-migrator/:id` | `connection-service/src/meter-reading-and-balance-migrator/meter-reading-and-balance-migrator.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/meter-reading-and-balance-migrator/:id` | `connection-service/src/meter-reading-and-balance-migrator/meter-reading-and-balance-migrator.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/meter-reading-and-balance-migrator/:id` | `connection-service/src/meter-reading-and-balance-migrator/meter-reading-and-balance-migrator.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/meter-reading-rate` | `connection-service/src/meter-reading-rate/meter-reading-rate.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/meter-reading-rate` | `connection-service/src/meter-reading-rate/meter-reading-rate.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/meter-reading-rate/:id` | `connection-service/src/meter-reading-rate/meter-reading-rate.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/meter-reading-rate/:id` | `connection-service/src/meter-reading-rate/meter-reading-rate.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/meter-reading-rate/:id` | `connection-service/src/meter-reading-rate/meter-reading-rate.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/recovery-installment/:installmentId/bills` | `connection-service/src/recovery/recovery-installment/recovery-installment.controller.ts` | MAPPED | spec 03 s7: `POST /plans/recovery/installments/{installmentId}/add-to-bill` (CUST-11, DEV-B20) |
| GET | `/:orgId/recovery-installment/installments-on-next-bill/:connectionId` | `connection-service/src/recovery/recovery-installment/recovery-installment.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| POST | `/:orgId/recovery-installment` | `connection-service/src/recovery/recovery-installment/recovery-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/recovery-installment` | `connection-service/src/recovery/recovery-installment/recovery-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/recovery-installment/:id` | `connection-service/src/recovery/recovery-installment/recovery-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/recovery-installment/:id` | `connection-service/src/recovery/recovery-installment/recovery-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/recovery-installment/:id` | `connection-service/src/recovery/recovery-installment/recovery-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/recovery` | `connection-service/src/recovery/recovery.controller.ts` | MATCHED | POST /recoveries |
| GET | `/:orgId/recovery` | `connection-service/src/recovery/recovery.controller.ts` | MATCHED | GET /recoveries; GET /recoveries/{id} |
| GET | `/:orgId/recovery/:id` | `connection-service/src/recovery/recovery.controller.ts` | MATCHED | GET /recoveries/{id} |
| PATCH | `/:orgId/recovery/:id` | `connection-service/src/recovery/recovery.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/recovery/:id` | `connection-service/src/recovery/recovery.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/tariff` | `connection-service/src/tariff/tariff.controller.ts` | MATCHED | POST /tariffs |
| GET | `/:orgId/tariff` | `connection-service/src/tariff/tariff.controller.ts` | MATCHED | GET /tariffs; GET /tariffs/{id} |
| GET | `/:orgId/tariff/:id` | `connection-service/src/tariff/tariff.controller.ts` | MATCHED | GET /tariffs/{id} |
| PATCH | `/:orgId/tariff/:id` | `connection-service/src/tariff/tariff.controller.ts` | MATCHED | PATCH /tariffs/{id} |
| DELETE | `/:orgId/tariff/:id` | `connection-service/src/tariff/tariff.controller.ts` | MATCHED | DELETE /tariffs/{id} |
| POST | `/:orgId/tariff-rate/:tariffId` | `connection-service/src/tariff-rate/tariff-rate.controller.ts` | MAPPED | spec 03 s7: rates are sent as `tariffRates[]` in `POST /tariffs` and `PATCH /tariffs/{id}` |
| GET | `/:orgId/tariff-rate/:tariffId` | `connection-service/src/tariff-rate/tariff-rate.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/tariff-rate/:tariffId/:id` | `connection-service/src/tariff-rate/tariff-rate.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/tariff-rate/:tariffId/:id` | `connection-service/src/tariff-rate/tariff-rate.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/tariff-rate/:tariffId/:id` | `connection-service/src/tariff-rate/tariff-rate.controller.ts` | MATCHED | DELETE /tariffs/{id} |
| GET | `/:orgId/water-meter` | `connection-service/src/water-meter/water-meter.controller.ts` | MATCHED | GET /meters |
| POST | `/:orgId/water-meter/byIds` | `connection-service/src/water-meter/water-meter.controller.ts` | MATCHED | POST /meters/by-ids |
| GET | `/:orgId/water-meter/:id` | `connection-service/src/water-meter/water-meter.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/water-meter/:id` | `connection-service/src/water-meter/water-meter.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/water-meter/:id` | `connection-service/src/water-meter/water-meter.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/complaint-log/:complaintId` | `inventory-service/src/complaint/complaint-log/complaint-log.controller.ts` | MATCHED | GET /complaints/{id}; GET /complaints/{id}/connection-contact-details |
| POST | `/:orgId/complaint` | `inventory-service/src/complaint/complaint.controller.ts` | MATCHED | POST /complaints |
| GET | `/:orgId/complaint` | `inventory-service/src/complaint/complaint.controller.ts` | MATCHED | GET /complaints; GET /complaints/{id} |
| GET | `/:orgId/complaint/:id` | `inventory-service/src/complaint/complaint.controller.ts` | MATCHED | GET /complaints/{id}; GET /complaints/{id}/connection-contact-details |
| GET | `/:orgId/complaint/:id/connection-contact-details` | `inventory-service/src/complaint/complaint.controller.ts` | MAPPED | spec 05 A7: `GET /complaints/{id}/connection-contact-details` (INV-8) |
| PATCH | `/:orgId/complaint/:id/response` | `inventory-service/src/complaint/complaint.controller.ts` | MAPPED | spec 05 A7: `PATCH /complaints/{id}/response` (INV-8) |
| PATCH | `/:orgId/complaint/:id` | `inventory-service/src/complaint/complaint.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/complaint/:id` | `inventory-service/src/complaint/complaint.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/gin` | `inventory-service/src/gin/gin.controller.ts` | MATCHED | POST /gins; POST /gins/{id}/reverse |
| GET | `/:orgId/gin` | `inventory-service/src/gin/gin.controller.ts` | MATCHED | GET /gins; GET /gins/{id} |
| GET | `/:orgId/gin/:id` | `inventory-service/src/gin/gin.controller.ts` | MATCHED | GET /gins/{id} |
| PATCH | `/:orgId/gin/:id` | `inventory-service/src/gin/gin.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/gin/:id` | `inventory-service/src/gin/gin.controller.ts` | MATCHED | POST /gins/{id}/reverse |
| POST | `/:orgId/grn` | `inventory-service/src/grn/grn.controller.ts` | MATCHED | POST /grns; POST /grns/{grnId}/returns |
| GET | `/:orgId/grn` | `inventory-service/src/grn/grn.controller.ts` | MATCHED | GET /grns; GET /grns/{id} |
| GET | `/:orgId/grn/:id` | `inventory-service/src/grn/grn.controller.ts` | MATCHED | GET /grns/{id} |
| GET | `/:orgId/grn/with-po/:supplierId` | `inventory-service/src/grn/grn.controller.ts` | MATCHED | GET /grns/{id} |
| PATCH | `/:orgId/grn/:id` | `inventory-service/src/grn/grn.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/grn/:id` | `inventory-service/src/grn/grn.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/grn-returns/:grnId` | `inventory-service/src/grn-return/grn-return.controller.ts` | MATCHED | POST /grn-returns/{id}/reverse |
| GET | `/:orgId/grn-returns` | `inventory-service/src/grn-return/grn-return.controller.ts` | MATCHED | GET /grn-returns; GET /grn-returns/{id} |
| GET | `/:orgId/grn-returns/:id` | `inventory-service/src/grn-return/grn-return.controller.ts` | MATCHED | GET /grn-returns/{id} |
| PATCH | `/:orgId/grn-returns/:id` | `inventory-service/src/grn-return/grn-return.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/grn-returns/:id` | `inventory-service/src/grn-return/grn-return.controller.ts` | MATCHED | POST /grn-returns/{id}/reverse |
| POST | `/grn-return-detail` | `inventory-service/src/grn-return-detail/grn-return-detail.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/grn-return-detail` | `inventory-service/src/grn-return-detail/grn-return-detail.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/grn-return-detail/:id` | `inventory-service/src/grn-return-detail/grn-return-detail.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/grn-return-detail/:id` | `inventory-service/src/grn-return-detail/grn-return-detail.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/grn-return-detail/:id` | `inventory-service/src/grn-return-detail/grn-return-detail.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/invoice` | `inventory-service/src/invoice/invoice.controller.ts` | MATCHED | POST /invoices |
| GET | `/:orgId/invoice` | `inventory-service/src/invoice/invoice.controller.ts` | MATCHED | GET /invoices; GET /invoices/{idOrCode} |
| GET | `/:orgId/invoice/:id` | `inventory-service/src/invoice/invoice.controller.ts` | MATCHED | GET /invoices/{idOrCode} |
| PATCH | `/:orgId/invoice/:id` | `inventory-service/src/invoice/invoice.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/invoice/:id` | `inventory-service/src/invoice/invoice.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/invoice-installment/:installmentId/bills` | `inventory-service/src/invoice-installment/invoice-installment.controller.ts` | MAPPED | spec 05 A7: `POST /invoice-installments/{id}/add-to-bill` (INV-7) |
| POST | `/:orgId/invoice-installment` | `inventory-service/src/invoice-installment/invoice-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/invoice-installment/installments-on-next-bill/:connectionId` | `inventory-service/src/invoice-installment/invoice-installment.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| GET | `/:orgId/invoice-installment/total-lending/:connectionId` | `inventory-service/src/invoice-installment/invoice-installment.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| GET | `/:orgId/invoice-installment/:id` | `inventory-service/src/invoice-installment/invoice-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/invoice-installment/:id` | `inventory-service/src/invoice-installment/invoice-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/invoice-installment/:id` | `inventory-service/src/invoice-installment/invoice-installment.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/product` | `inventory-service/src/product/product.controller.ts` | MATCHED | POST /products |
| GET | `/:orgId/product` | `inventory-service/src/product/product.controller.ts` | MATCHED | GET /products; GET /products/lookup |
| GET | `/:orgId/product/:id` | `inventory-service/src/product/product.controller.ts` | MATCHED | GET /products/{id} |
| PATCH | `/:orgId/product/:id` | `inventory-service/src/product/product.controller.ts` | MATCHED | PATCH /products/{id} |
| DELETE | `/:orgId/product/:id` | `inventory-service/src/product/product.controller.ts` | MATCHED | DELETE /products/{id} |
| POST | `/:orgId/product-category` | `inventory-service/src/product-category/product-category.controller.ts` | MAPPED | spec 05 A7: `POST/PATCH/DELETE /product-categories[/{id}]` |
| GET | `/:orgId/product-category` | `inventory-service/src/product-category/product-category.controller.ts` | MATCHED | GET /product-categories[/{id}] |
| GET | `/:orgId/product-category/:id` | `inventory-service/src/product-category/product-category.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/product-category/:id` | `inventory-service/src/product-category/product-category.controller.ts` | MAPPED | spec 05 A7: `POST/PATCH/DELETE /product-categories[/{id}]` |
| DELETE | `/:orgId/product-category/:id` | `inventory-service/src/product-category/product-category.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/purchase-order` | `inventory-service/src/purchase-order/purchase-order.controller.ts` | MATCHED | POST /purchase-orders |
| GET | `/:orgId/purchase-order` | `inventory-service/src/purchase-order/purchase-order.controller.ts` | MATCHED | GET /purchase-orders; GET /purchase-orders/{id} |
| PATCH | `/:orgId/purchase-order/:poId/status` | `inventory-service/src/purchase-order/purchase-order.controller.ts` | MAPPED | spec 05 A7: `PATCH /purchase-orders/{id}/status` |
| GET | `/:orgId/purchase-order/:id` | `inventory-service/src/purchase-order/purchase-order.controller.ts` | MATCHED | GET /purchase-orders/{id} |
| PATCH | `/:orgId/purchase-order/:id` | `inventory-service/src/purchase-order/purchase-order.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/purchase-order/:id` | `inventory-service/src/purchase-order/purchase-order.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/purchase-order-detail` | `inventory-service/src/purchase-order-detail/purchase-order-detail.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/purchase-order-detail` | `inventory-service/src/purchase-order-detail/purchase-order-detail.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/purchase-order-detail/:id` | `inventory-service/src/purchase-order-detail/purchase-order-detail.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/purchase-order-detail/:id` | `inventory-service/src/purchase-order-detail/purchase-order-detail.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/purchase-order-detail/:id` | `inventory-service/src/purchase-order-detail/purchase-order-detail.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/stock` | `inventory-service/src/stock/stock.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/stock` | `inventory-service/src/stock/stock.controller.ts` | MATCHED | GET /stock-batches; GET /stock-batches |
| GET | `/:orgId/stock/:id` | `inventory-service/src/stock/stock.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/stock/:id` | `inventory-service/src/stock/stock.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/stock/:id` | `inventory-service/src/stock/stock.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/stock-ledger` | `inventory-service/src/stock-ledger/stock-ledger.controller.ts` | MATCHED | GET /stock-movements; GET /stock-movements |
| POST | `/:orgId/stock-report` | `inventory-service/src/stock-report/stock-report.controller.ts` | MAPPED | spec 05 A7: `GET /reports/stock` (GET replaces the read-only POST) |
| POST | `/unit` | `inventory-service/src/unit/unit.controller.ts` | MAPPED | spec 05 A7: `POST/PATCH/DELETE /v1/units[/{id}]` (global path) |
| GET | `/unit` | `inventory-service/src/unit/unit.controller.ts` | MATCHED | GET /units[/{id}] |
| GET | `/unit/:id` | `inventory-service/src/unit/unit.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/unit/:id` | `inventory-service/src/unit/unit.controller.ts` | MAPPED | spec 05 A7: `POST/PATCH/DELETE /v1/units[/{id}]` (global path) |
| DELETE | `/unit/:id` | `inventory-service/src/unit/unit.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/agent-deposit-receipt` | `ledger-service/src/agent-deposit-receipt/agent-deposit-receipt.controller.ts` | MATCHED | POST /agent-deposits; POST /agent-deposits/{id}/reverse |
| GET | `/:orgId/agent-deposit-receipt` | `ledger-service/src/agent-deposit-receipt/agent-deposit-receipt.controller.ts` | MAPPED | spec 04 s7 read paragraph: `GET /agent-deposits` (BILL-14) |
| GET | `/:orgId/agent-deposit-receipt/:id` | `ledger-service/src/agent-deposit-receipt/agent-deposit-receipt.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/agent-deposit-receipt/:id` | `ledger-service/src/agent-deposit-receipt/agent-deposit-receipt.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/agent-deposit-receipt/:id` | `ledger-service/src/agent-deposit-receipt/agent-deposit-receipt.controller.ts` | MATCHED | POST /agent-deposits/{id}/reverse |
| POST | `/:orgId/agent-deposit-refund` | `ledger-service/src/agent-deposit-refund/agent-deposit-refund.controller.ts` | MATCHED | POST /agent-deposit-refunds |
| GET | `/:orgId/agent-deposit-refund` | `ledger-service/src/agent-deposit-refund/agent-deposit-refund.controller.ts` | MAPPED | spec 04 s7 read paragraph: `GET /agent-deposit-refunds` (BILL-14) |
| GET | `/:orgId/agent-deposit-refund/:id` | `ledger-service/src/agent-deposit-refund/agent-deposit-refund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/agent-deposit-refund/:id` | `ledger-service/src/agent-deposit-refund/agent-deposit-refund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/agent-deposit-refund/:id` | `ledger-service/src/agent-deposit-refund/agent-deposit-refund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/agent-ledger/by-agent-code` | `ledger-service/src/agent-ledger/agent-ledger.controller.ts` | MATCHED | GET /agent-ledger; GET /agent-ledger/by-agent-code |
| GET | `/agent-ledger` | `ledger-service/src/agent-ledger/agent-ledger.controller.ts` | MATCHED | GET /agent-ledger; GET /agent-ledger/by-agent-code |
| GET | `/:orgId/agent-ledger` | `ledger-service/src/agent-ledger/agent-ledger.controller.ts` | MATCHED | GET /agent-ledger; GET /agent-ledger/by-agent-code |
| POST | `/:orgId/agent/report/receipt` | `ledger-service/src/agent-report/agent-report.controller.ts` | MATCHED | POST /agents; POST /agent/report/receipt |
| GET | `/:orgId/bill-month-wise` | `ledger-service/src/bill/bill-month-wise.controller.ts` | MATCHED | GET /bill-month-wise; GET /bill-month-wise/{year}/{month}/{runId} |
| GET | `/:orgId/bill-month-wise/:operationYear/:operationMonth/:taskId` | `ledger-service/src/bill/bill-month-wise.controller.ts` | MATCHED | GET /bill-month-wise/{year}/{month}/{runId} |
| POST | `/:orgId/bill-report/utility-bill` | `ledger-service/src/bill/bill-report/bill-report.controller.ts` | MATCHED | POST /bill-report/utility-bill; POST /bill-report/utility-bill |
| GET | `/:orgId/bill/last/:connectionId` | `ledger-service/src/bill/bill.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| POST | `/:orgId/bill` | `ledger-service/src/bill/bill.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections |
| GET | `/:orgId/bill` | `ledger-service/src/bill/bill.controller.ts` | MATCHED | GET /connections/{id}/balances; GET /connections/agent/{id} |
| POST | `/:orgId/bill/by-billing-zone-ids` | `ledger-service/src/bill/bill.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections |
| POST | `/:orgId/bill/print` | `ledger-service/src/bill/bill.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections |
| POST | `/:orgId/bill/print/:billId` | `ledger-service/src/bill/bill.controller.ts` | MATCHED | POST /connections/{id}/reconnect; POST /connections/{id}/transfer/{cusId} |
| GET | `/:orgId/bill/check-open-bills/:` | `ledger-service/src/bill/bill.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/bill/:id` | `ledger-service/src/bill/bill.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/bill/:id` | `ledger-service/src/bill/bill.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/bill/:id` | `ledger-service/src/bill/bill.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/bill-discount` | `ledger-service/src/bill-discount/bill-discount.controller.ts` | MAPPED | spec 04 s8: `PUT /bill-discounts/{connectionId}` and `PUT /bill-discounts/setting` (upsert replaces POST) |
| GET | `/:orgId/bill-discount` | `ledger-service/src/bill-discount/bill-discount.controller.ts` | MATCHED | GET /bill-discounts |
| POST | `/:orgId/bill-special-note` | `ledger-service/src/bill-special-note/bill-special-note.controller.ts` | MAPPED | spec 04 s8: `PUT /bill-special-note` (upsert replaces POST) |
| GET | `/:orgId/bill-special-note` | `ledger-service/src/bill-special-note/bill-special-note.controller.ts` | MATCHED | GET /bill-special-note |
| GET | `/bill-task/reset-previous-bill-due-amount` | `ledger-service/src/bill-task/bill-task-admin.controller.ts` | DECIDED | not ported by decision D-BIL-05 |
| GET | `/bill-task/reset-bill-adj` | `ledger-service/src/bill-task/bill-task-admin.controller.ts` | DECIDED | not ported by decision D-BIL-05 (admin repair; replaced by reconciliation queries in tools/) |
| GET | `/bill-task/reset-bill-all` | `ledger-service/src/bill-task/bill-task-admin.controller.ts` | DECIDED | not ported by decision D-BIL-05 |
| GET | `/:orgId/bill-task` | `ledger-service/src/bill-task/bill-task.controller.ts` | MATCHED | GET /bill-runs; GET /bill-runs/{id} |
| GET | `/:orgId/bill-task/last` | `ledger-service/src/bill-task/bill-task.controller.ts` | MATCHED | GET /bill-runs; GET /bill-runs/{id} |
| GET | `/:orgId/bill-task/:id` | `ledger-service/src/bill-task/bill-task.controller.ts` | MATCHED | GET /bill-runs/{id} |
| GET | `/:orgId/budget` | `ledger-service/src/budget/budget.controller.ts` | MATCHED | GET /budget |
| POST | `/:orgId/cash-interest` | `ledger-service/src/cash-interest/cash-interest.controller.ts` | MATCHED | POST /cash-interests |
| GET | `/:orgId/cash-interest` | `ledger-service/src/cash-interest/cash-interest.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/cash-interest/:id` | `ledger-service/src/cash-interest/cash-interest.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/cash-interest/:id` | `ledger-service/src/cash-interest/cash-interest.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/cash-interest/:id` | `ledger-service/src/cash-interest/cash-interest.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/cash-transfer` | `ledger-service/src/cash-transfer/cash-transfer.controller.ts` | MATCHED | POST /cash-transfers |
| GET | `/:orgId/cash-transfer` | `ledger-service/src/cash-transfer/cash-transfer.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/cash-transfer/:id` | `ledger-service/src/cash-transfer/cash-transfer.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/cash-transfer/:id` | `ledger-service/src/cash-transfer/cash-transfer.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/cash-transfer/:id` | `ledger-service/src/cash-transfer/cash-transfer.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/chart-of-account` | `ledger-service/src/chart-of-account/chart-of-account.controller.ts` | MATCHED | POST /chart-of-account/query |
| POST | `/:orgId/connection-receipt` | `ledger-service/src/connection-receipt/connection-receipt.controller.ts` | MATCHED | POST /connection-receipts; POST /connection-receipts/{id}/reverse |
| GET | `/:orgId/connection-receipt` | `ledger-service/src/connection-receipt/connection-receipt.controller.ts` | MAPPED | spec 04 s7 read paragraph: `GET /connection-receipts` (BILL-12) |
| GET | `/:orgId/connection-receipt/:id` | `ledger-service/src/connection-receipt/connection-receipt.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/connection-receipt/:id` | `ledger-service/src/connection-receipt/connection-receipt.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/connection-receipt/:id` | `ledger-service/src/connection-receipt/connection-receipt.controller.ts` | MATCHED | POST /connection-receipts/{id}/reverse |
| POST | `/:orgId/receipt-unrecognized` | `ledger-service/src/connection-receipt/receipt-unrecognized.controller.ts` | MATCHED | POST /receipt-unrecognized |
| GET | `/:orgId/receipt-unrecognized/balance` | `ledger-service/src/connection-receipt/receipt-unrecognized.controller.ts` | MATCHED | GET /receipt-unrecognized/balance |
| GET | `/:orgId/dashboard` | `ledger-service/src/dashboard/dashboard.controller.ts` | MATCHED | GET /dashboard; GET /dashboard |
| POST | `/:orgId/expense` | `ledger-service/src/expense/expense.controller.ts` | DECIDED | not ported by decision D-BIL-13 (broken in v1; expenses are created only as voucher lines, spec 04 P9) |
| GET | `/:orgId/expense` | `ledger-service/src/expense/expense.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/expense/:id` | `ledger-service/src/expense/expense.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/expense/:id` | `ledger-service/src/expense/expense.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/expense/:id` | `ledger-service/src/expense/expense.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/income` | `ledger-service/src/income/income.controller.ts` | MATCHED | POST /incomes |
| GET | `/:orgId/income` | `ledger-service/src/income/income.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/income/:id` | `ledger-service/src/income/income.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/ledger/balance/:accountCode` | `ledger-service/src/ledger/ledger-agent.controller.ts` | MATCHED | GET /ledger/connections/{connectionCode}/balance; GET /ledger/balance/{accountCode} |
| GET | `/:orgId/ledger/connections/:connectionId/balance` | `ledger-service/src/ledger/ledger.controller.ts` | MAPPED | spec 02 s7: `GET /v1/orgs/{orgId}/ledger/connections/{connectionCode}/balance` (IT-SEC-LEDG-02) |
| GET | `/:orgId/ledger/financial-year-period` | `ledger-service/src/ledger/ledger.controller.ts` | MATCHED | GET /ledger/entries; GET /ledger/connections/{connectionCode}/balance |
| GET | `/:orgId/ledger` | `ledger-service/src/ledger/ledger.controller.ts` | MATCHED | GET /ledger/entries; GET /ledger/connections/{connectionCode}/balance |
| GET | `/:orgId/ledger/last-entry` | `ledger-service/src/ledger/ledger.controller.ts` | MATCHED | GET /ledger/entries; GET /ledger/connections/{connectionCode}/balance |
| GET | `/:orgId/ledger/by-agent-code` | `ledger-service/src/ledger/ledger.controller.ts` | MATCHED | GET /ledger/entries; GET /ledger/connections/{connectionCode}/balance |
| POST | `/:orgId/operator-ledger` | `ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.controller.ts` | MATCHED | POST /operator-ledger; POST /operator-ledger/preview |
| POST | `/:orgId/operator-ledger/preview` | `ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.controller.ts` | MATCHED | POST /operator-ledger; POST /operator-ledger/preview |
| GET | `/:orgId/operator-ledger` | `ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.controller.ts` | MATCHED | GET /operator-ledger; GET /operator-ledger/{id} |
| GET | `/:orgId/operator-ledger/:id` | `ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.controller.ts` | MATCHED | GET /operator-ledger/{id} |
| POST | `/:orgId/operator-ledger/:id/approve` | `ledger-service/src/ledger/operator-ledger-entry/operator-ledger-entry.controller.ts` | MAPPED | spec 02 s7: `POST /v1/orgs/{orgId}/operator-ledger/{id}/approve` (IT-SEC-LEDG-14) |
| GET | `/:orgId/p-and-l` | `ledger-service/src/p-and-l/p-and-l.controller.ts` | MATCHED | GET /p-and-l; GET /p-and-l/production-cost |
| GET | `/:orgId/p-and-l/production-cost` | `ledger-service/src/p-and-l/p-and-l.controller.ts` | MATCHED | GET /p-and-l; GET /p-and-l/production-cost |
| POST | `/:orgId/subscription-receipt` | `ledger-service/src/subscription-receipt/subscription-receipt.controller.ts` | MATCHED | POST /subscription-receipts |
| GET | `/:orgId/subscription-receipt` | `ledger-service/src/subscription-receipt/subscription-receipt.controller.ts` | MAPPED | spec 04 s7 read paragraph: `GET /subscription-receipts` (BILL-14) |
| GET | `/:orgId/subscription-receipt/:id` | `ledger-service/src/subscription-receipt/subscription-receipt.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/subscription-receipt/:id` | `ledger-service/src/subscription-receipt/subscription-receipt.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/subscription-receipt/:id` | `ledger-service/src/subscription-receipt/subscription-receipt.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/subscription-refund` | `ledger-service/src/subscription-refund/subscription-refund.controller.ts` | MATCHED | POST /subscription-refunds |
| GET | `/subscription-refund` | `ledger-service/src/subscription-refund/subscription-refund.controller.ts` | MAPPED | spec 04 s7 read paragraph: `GET /subscription-refunds` (BILL-14) |
| GET | `/subscription-refund/:id` | `ledger-service/src/subscription-refund/subscription-refund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/subscription-refund/:id` | `ledger-service/src/subscription-refund/subscription-refund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/subscription-refund/:id` | `ledger-service/src/subscription-refund/subscription-refund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/receipt/supplier` | `ledger-service/src/supplier-refund/supplier-refund.controller.ts` | MATCHED | POST /supplier-refunds |
| GET | `/:orgId/receipt/supplier` | `ledger-service/src/supplier-refund/supplier-refund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/:orgId/receipt/supplier/:id` | `ledger-service/src/supplier-refund/supplier-refund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/receipt/supplier/:id` | `ledger-service/src/supplier-refund/supplier-refund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/receipt/supplier/:id` | `ledger-service/src/supplier-refund/supplier-refund.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/voucher-supplier` | `ledger-service/src/voucher/supplier-voucher/supplier-voucher.controller.ts` | MATCHED | POST /supplier-vouchers |
| GET | `/:orgId/voucher-supplier` | `ledger-service/src/voucher/supplier-voucher/supplier-voucher.controller.ts` | MAPPED | spec 04 s7 read paragraph: `GET /supplier-vouchers` (BILL-15) |
| POST | `/:orgId/voucher` | `ledger-service/src/voucher/voucher.controller.ts` | MATCHED | POST /vouchers; POST /vouchers/{id}/reverse |
| GET | `/:orgId/voucher` | `ledger-service/src/voucher/voucher.controller.ts` | MAPPED | spec 04 s7 read paragraph: `GET /vouchers` (BILL-15) |
| GET | `/:orgId/voucher/:id` | `ledger-service/src/voucher/voucher.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/voucher/:id` | `ledger-service/src/voucher/voucher.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/:orgId/voucher/:id` | `ledger-service/src/voucher/voucher.controller.ts` | MATCHED | POST /vouchers/{id}/reverse |
| POST | `/:orgId/areas` | `org-meta-service/src/area/area.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| GET | `/:orgId/areas` | `org-meta-service/src/area/area.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| GET | `/:orgId/areas/:id` | `org-meta-service/src/area/area.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| PATCH | `/:orgId/areas/:id` | `org-meta-service/src/area/area.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| DELETE | `/:orgId/areas/:id` | `org-meta-service/src/area/area.controller.ts` | MATCHED | DELETE /areas[/{id}] |
| POST | `/:orgId/billing-zone` | `org-meta-service/src/billing-zone/billing-zone.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD (`/billing-zones`) |
| GET | `/:orgId/billing-zone` | `org-meta-service/src/billing-zone/billing-zone.controller.ts` | MATCHED | GET /billing-zones/with-open-bill-count |
| GET | `/:orgId/billing-zone/with-open-bill-count` | `org-meta-service/src/billing-zone/billing-zone.controller.ts` | MATCHED | GET /billing-zones/with-open-bill-count |
| GET | `/:orgId/billing-zone/:id` | `org-meta-service/src/billing-zone/billing-zone.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD (`/billing-zones`) |
| PATCH | `/:orgId/billing-zone/:id` | `org-meta-service/src/billing-zone/billing-zone.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD (`/billing-zones`) |
| DELETE | `/:orgId/billing-zone/:id` | `org-meta-service/src/billing-zone/billing-zone.controller.ts` | MATCHED | DELETE /billing-zones[/{id}] |
| GET | `/complaint-all` | `org-meta-service/src/complaint-all/complaint-all.controller.ts` | MATCHED | GET /complaint-all; GET /complaint-all |
| POST | `/complaint-category` | `org-meta-service/src/complaint-category/complaint-category.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/complaint-solution` | `org-meta-service/src/complaint-solution/complaint-solution.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/complaint-work-order-action` | `org-meta-service/src/complaint-work-order-action/complaint-work-order-action.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/complaint-work-order-action/:id` | `org-meta-service/src/complaint-work-order-action/complaint-work-order-action.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/gn-division` | `org-meta-service/src/gn-division/gn-division.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD (`/gn-divisions`) |
| GET | `/:orgId/gn-division` | `org-meta-service/src/gn-division/gn-division.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD (`/gn-divisions`) |
| GET | `/:orgId/gn-division/:id` | `org-meta-service/src/gn-division/gn-division.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD (`/gn-divisions`) |
| PATCH | `/:orgId/gn-division/:id` | `org-meta-service/src/gn-division/gn-division.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD (`/gn-divisions`) |
| DELETE | `/:orgId/gn-division/:id` | `org-meta-service/src/gn-division/gn-division.controller.ts` | MATCHED | DELETE /gn-divisions[/{id}] |
| POST | `/:orgId/post-offices` | `org-meta-service/src/post-office/post-office.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| GET | `/:orgId/post-offices` | `org-meta-service/src/post-office/post-office.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| GET | `/:orgId/post-offices/:id` | `org-meta-service/src/post-office/post-office.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| PATCH | `/:orgId/post-offices/:id` | `org-meta-service/src/post-office/post-office.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| DELETE | `/:orgId/post-offices/:id` | `org-meta-service/src/post-office/post-office.controller.ts` | MATCHED | DELETE /post-offices[/{id}] |
| POST | `/:orgId/states` | `org-meta-service/src/state/state.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| GET | `/:orgId/states` | `org-meta-service/src/state/state.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| GET | `/:orgId/states/:id` | `org-meta-service/src/state/state.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| PATCH | `/:orgId/states/:id` | `org-meta-service/src/state/state.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| DELETE | `/:orgId/states/:id` | `org-meta-service/src/state/state.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| POST | `/:orgId/streets` | `org-meta-service/src/street/street.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| GET | `/:orgId/streets` | `org-meta-service/src/street/street.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| GET | `/:orgId/streets/:id` | `org-meta-service/src/street/street.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| PATCH | `/:orgId/streets/:id` | `org-meta-service/src/street/street.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD |
| DELETE | `/:orgId/streets/:id` | `org-meta-service/src/street/street.controller.ts` | MATCHED | DELETE /streets[/{id}] |
| POST | `/:orgId/valve` | `org-meta-service/src/valve/valve.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD (`/valves`) |
| GET | `/:orgId/valve` | `org-meta-service/src/valve/valve.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD (`/valves`) |
| GET | `/:orgId/valve/:id` | `org-meta-service/src/valve/valve.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD (`/valves`) |
| PATCH | `/:orgId/valve/:id` | `org-meta-service/src/valve/valve.controller.ts` | MAPPED | spec 01 s5.7 geography common CRUD (`/valves`) |
| DELETE | `/:orgId/valve/:id` | `org-meta-service/src/valve/valve.controller.ts` | MATCHED | DELETE /valves[/{id}] |
| POST | `/:orgId/cash-account-service` | `org-service/src/current-asset-account-service/current-asset-account.controller.ts` | MATCHED | POST /cash-accounts; POST /cash-accounts |
| GET | `/:orgId/cash-account-service` | `org-service/src/current-asset-account-service/current-asset-account.controller.ts` | MATCHED | GET /cash-accounts/{id}; GET /cash-accounts/{id} |
| GET | `/:orgId/cash-account-service/:id` | `org-service/src/current-asset-account-service/current-asset-account.controller.ts` | MATCHED | GET /cash-accounts/{id}; GET /cash-accounts/{id} |
| PATCH | `/:orgId/cash-account-service/:id` | `org-service/src/current-asset-account-service/current-asset-account.controller.ts` | MATCHED | PATCH /cash-accounts/{id}; PATCH /cash-accounts/{id} |
| DELETE | `/:orgId/cash-account-service/:id` | `org-service/src/current-asset-account-service/current-asset-account.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/expense-category` | `org-service/src/expense-category/expense-category.controller.ts` | MATCHED | POST /expense-categories; POST /expense-categories |
| GET | `/:orgId/expense-category` | `org-service/src/expense-category/expense-category.controller.ts` | MATCHED | GET /expense-categories; GET /expense-categories |
| GET | `/:orgId/expense-category/:id` | `org-service/src/expense-category/expense-category.controller.ts` | MAPPED | spec 01 s5: `GET /expense-categories/{id}` |
| PATCH | `/:orgId/expense-category/:id` | `org-service/src/expense-category/expense-category.controller.ts` | MATCHED | PATCH /expense-categories/{id}; PATCH /expense-categories/{id} |
| DELETE | `/:orgId/expense-category/:id` | `org-service/src/expense-category/expense-category.controller.ts` | MATCHED | DELETE /expense-categories/{id}; DELETE /expense-categories/{id} |
| POST | `/:orgId/income-account` | `org-service/src/income-account/income-account.controller.ts` | MATCHED | POST /income-accounts; POST /income-accounts |
| GET | `/:orgId/income-account` | `org-service/src/income-account/income-account.controller.ts` | MATCHED | GET /income-accounts; GET /income-accounts |
| GET | `/:orgId/income-account/:id` | `org-service/src/income-account/income-account.controller.ts` | MAPPED | spec 01 s5: `GET /income-accounts/{id}` |
| PATCH | `/:orgId/income-account/:id` | `org-service/src/income-account/income-account.controller.ts` | MATCHED | PATCH /income-accounts/{id}; PATCH /income-accounts/{id} |
| DELETE | `/:orgId/income-account/:id` | `org-service/src/income-account/income-account.controller.ts` | MATCHED | DELETE /income-accounts/{id}; DELETE /income-accounts/{id} |
| POST | `/orgs` | `org-service/src/org/org.controller.ts` | MATCHED | POST /:orgId/mustChargeForNewConnections; POST /orgs |
| PATCH | `/orgs/:orgId` | `org-service/src/org/org.controller.ts` | MATCHED | PATCH /notices; PATCH /orgs/:orgId |
| PATCH | `/orgs/:orgId/notices` | `org-service/src/org/org.controller.ts` | MAPPED | spec 01 s5: `PATCH /v1/orgs/{orgId}/notices` |
| GET | `/orgs/one` | `org-service/src/org/org.controller.ts` | MATCHED | GET /orgs; GET /orgs/one |
| GET | `/orgs` | `org-service/src/org/org.controller.ts` | MATCHED | GET /orgs; GET /orgs/one |
| POST | `/orgs/:orgId/mustChargeForNewConnections` | `org-service/src/org/org.controller.ts` | MAPPED | spec 01 s5: `POST /v1/orgs/{orgId}/settings/must-charge-for-new-connections` |
| POST | `/orgs/:orgId/enableMigration` | `org-service/src/org/org.controller.ts` | MAPPED | spec 01 s5: `POST /v1/orgs/{orgId}/settings/enable-migration` |
| GET | `/orgs/:orgId/mustChargeForNewConnections` | `org-service/src/org/org.controller.ts` | MAPPED | spec 01 s5: `GET /v1/orgs/{orgId}/settings/must-charge-for-new-connections` |
| POST | `/:orgId/org-bill-print` | `org-service/src/org-bill-print/org-bill-print.controller.ts` | MAPPED | spec 01 s5: `PUT /bill-print` (PUT replaces POST) |
| GET | `/:orgId/org-bill-print` | `org-service/src/org-bill-print/org-bill-print.controller.ts` | MATCHED | GET /bill-print; GET /bill-print |
| POST | `/:orgId/notification` | `org-service/src/org-notification/org-notification.controller.ts` | MATCHED | POST /notifications/{id}/retry |
| GET | `/:orgId/notification` | `org-service/src/org-notification/org-notification.controller.ts` | MATCHED | GET /notifications |
| GET | `/:orgId/notification/:id` | `org-service/src/org-notification/org-notification.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/:orgId/notification/:id/retry` | `org-service/src/org-notification/org-notification.controller.ts` | MAPPED | spec 05 B6: `POST /notifications/{id}/retry` (POST replaces PATCH) |
| POST | `/packages` | `org-service/src/package/package.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| GET | `/packages` | `org-service/src/package/package.controller.ts` | MATCHED | GET /packages; GET /packages |
| GET | `/packages/:id` | `org-service/src/package/package.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| PATCH | `/packages/:id` | `org-service/src/package/package.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| DELETE | `/packages/:id` | `org-service/src/package/package.controller.ts` | STUB | v1 handler is a scaffold or not implemented; not ported |
| POST | `/:orgId/sms-sender` | `org-service/src/sms-sender/sms-sender.controller.ts` | MAPPED | spec 05 B6: `PUT /sms-settings` (PUT replaces POST) |
| GET | `/:orgId/sms-sender` | `org-service/src/sms-sender/sms-sender.controller.ts` | MATCHED | GET /sms-settings |
