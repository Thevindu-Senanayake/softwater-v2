-- R5 v1 (MySQL 8): bills per period, status and flags.
SELECT operationYear, operationMonth, status, isRedBill, isOld, COUNT(*) AS bills,
       SUM(consumptionCharge) AS consumption_charge, SUM(currentReadingFixedCharge) AS fixed_charge,
       SUM(penaltyAmount) AS penalty, SUM(redBillPenaltyAmount) AS red_penalty,
       SUM(previousBillDueAmount) AS prev_due, SUM(runningBalance) AS running_balance,
       SUM(totalLoanAmount) AS loan, SUM(totalFundAmount) AS fund, SUM(totalConcessionAmount) AS concession,
       SUM(recoveryAmount) AS recovery, SUM(invoiceAmount) AS invoice, SUM(billAdjustment) AS adjustment,
       SUM(billDiscount) AS discount, SUM(postedReceiptAmount) AS posted_receipt
FROM ${V1_LEDGER}.bill WHERE orgId = :org AND deletedAt IS NULL GROUP BY 1, 2, 3, 4, 5;
