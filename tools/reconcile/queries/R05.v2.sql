-- R5 v2: same aggregates on billing.bill (snake_case columns).
-- reads: billing.bill
SELECT operation_year, operation_month, status, is_red_bill, is_old, COUNT(*) AS bills,
       SUM(consumption_charge) AS consumption_charge, SUM(current_reading_fixed_charge) AS fixed_charge,
       SUM(penalty_amount) AS penalty, SUM(red_bill_penalty_amount) AS red_penalty,
       SUM(previous_bill_due_amount) AS prev_due, SUM(running_balance) AS running_balance,
       SUM(total_loan_amount) AS loan, SUM(total_fund_amount) AS fund, SUM(total_concession_amount) AS concession,
       SUM(recovery_amount) AS recovery, SUM(invoice_amount) AS invoice, SUM(bill_adjustment) AS adjustment,
       SUM(bill_discount) AS discount, SUM(posted_receipt_amount) AS posted_receipt
FROM billing.bill WHERE org_id = :org GROUP BY 1, 2, 3, 4, 5;
