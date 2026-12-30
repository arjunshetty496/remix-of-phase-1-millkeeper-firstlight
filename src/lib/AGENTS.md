## Accounts rules

- Accounts: money posts only through `post_ledger_voucher` (`ledger_vouchers`/`ledger_lines`); balances come from the `account_balances`/`party_balances` views; approval rule is `entry_needs_approval`, mirrored in `src/lib/accounts.ts`. Why: all books agree.
