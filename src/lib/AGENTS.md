## Accounts rules

- Accounts: money posts only through `post_ledger_voucher` (`ledger_vouchers`/`ledger_lines`); balances come from the `account_balances`/`party_balances` views; approval rule is `entry_needs_approval`, mirrored in `src/lib/accounts.ts`. Why: all books agree.
- Collections and Payments record through `record_money_entry` and are confirmed, rejected or cancelled through `decide_money_entry`; the browser never writes `ledger_vouchers` or `ledger_lines`. Why: the approval rule and who may confirm are decided in one place.
- Freight for an Intake truck or Sale load is saved only through `set_freight_charge` (`src/lib/freight.ts`); trucks needing attention come from the `freight_pending` view. Why: changing a truck's freight must cancel its earlier ledger entry.
- Book entries other than receipts and payments go through `record_book_entry`/`cancel_book_entry`; statements and report sums come from the database functions read in `src/lib/books-data.ts`, and export files are built in `src/lib/account-exports.ts`. Why: every screen and file agrees with the balances.
- After anything that posts to the books is saved or cancelled, the screen calls `refreshBooks` (`src/lib/books-refresh.ts`); a new query that shows a balance or report sum adds its key there. Why: one list keeps every balance and report fresh.
