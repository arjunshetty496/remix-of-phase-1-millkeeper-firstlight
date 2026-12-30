## Accounts rules

- Accounts: money posts only through `post_ledger_voucher` (`ledger_vouchers`/`ledger_lines`); balances come from the `account_balances`/`party_balances` views; approval rule is `entry_needs_approval`, mirrored in `src/lib/accounts.ts`. Why: all books agree.
- Collections and Payments record through `record_money_entry` and are confirmed, rejected or cancelled through `decide_money_entry`; the browser never writes `ledger_vouchers` or `ledger_lines`. Why: the approval rule and who may confirm are decided in one place.
