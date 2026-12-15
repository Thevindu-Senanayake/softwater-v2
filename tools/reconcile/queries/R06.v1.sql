-- R6 v1 (MySQL 8): connection receipts per month, status, transaction status and payment method.
SELECT YEAR(createdAt) AS y, MONTH(createdAt) AS m, status, transactionStatus, paymentMethod, COUNT(*) AS n,
       SUM(amount) AS amount, SUM(agentCommission) AS commission, SUM(serviceCharge) AS service_charge
FROM ${V1_LEDGER}.connection_receipt WHERE orgId = :org AND deletedAt IS NULL GROUP BY 1, 2, 3, 4, 5;
