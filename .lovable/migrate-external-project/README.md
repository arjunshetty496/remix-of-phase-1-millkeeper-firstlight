# Rebuilding the database from a clone

Every database change made in this project is saved here as SQL. The live database was built by running these files in this order, each one whole:

1. `sql/01a_schema.sql`
2. `applied/02_b.sql`, `03_c.sql`, `04_d.sql`, `05_e.sql`, `06_f.sql`, `07_timeline_email.sql`
3. `applied/20_variety_names_once.sql`, `21_cancel_cooker_unload_and_input_batch_mute.sql`, `22_process_done_totals_match_history.sql`
4. `applied/30_final_and_accounts.sql`
5. `source-drizzle/0000_silos_plant_sync.sql`, `source-drizzle/0001_issue_to_production_loads.sql`
6. `sql/52_missing_functions_from_source.sql` (functions and `godown_arrival_plans.workflow_id` / `workflow_type` exported from the original database)
7. `sql/55_connect_govt_obligation_sync.sql` (trigger `trg_batch_oblig_sync`)
8. `sql/53_allowed_destinations_and_cancel_mill_batch.sql`
9. `sql/54_silos_plant_functions_from_source.sql` (same file as `drizzle/migrations/0000_silos_plant_functions_from_source.sql`)
10. `sql/56_functions_from_source_export.sql` (same file as `drizzle/migrations/0001_functions_from_source_export.sql`; it replaces the trigger from `sql/55`)
11. `sql/57_starting_processes.sql` (adds the five starting processes when the list is empty; the screens have no built-in list)
12. `sql/58_accounts_foundation.sql` (accounts phase 1: business profile, approval rule, party billing details, own accounts, the double-entry ledger and the Accounts page; same file as `drizzle/migrations/0000_accounts_foundation.sql`)
13. `sql/59_collections_and_payments.sql` (accounts phase 2: recording money received from or paid to a party, and confirming, rejecting or cancelling entries that wait for approval; same file as `drizzle/migrations/0001_collections_and_payments.sql`)
14. `sql/60_freight_charges.sql` (accounts phase 3: who bears a truck's freight, the amount owed to the transporter, and the list of trucks waiting for freight; same file as `drizzle/migrations/0002_freight_charges.sql`)
15. `sql/61_invoices.sql` (accounts phase 4: bills, their numbering, GST and ledger posting, cancelling, and the Bills page in the list of pages; same file as `drizzle/migrations/0003_invoices.sql`)
16. `sql/62_invoice_kind_and_edits.sql` (choice of Bill of Supply or Tax Invoice, and seller/buyer details edited for one bill; same file as `drizzle/migrations/0004_invoice_kind_and_edits.sql`)
17. `sql/63_starting_rows.sql` (the rows a new copy needs: stock totals, the settings row, the five processes and the account heads; safe to run again; same file as `drizzle/migrations/0000_starting_rows.sql`)
18. `sql/64_books_and_reports.sql` (accounts phases 5 and 6: other book entries and their cancelling, statements, Daybook, Trial Balance, head totals, ageing, and the Books page in the list of pages; same file as `drizzle/migrations/0001_books_and_reports.sql`)

A remixed copy of the project arrives with the tables, functions and access rules but no rows, and with only the migrations made in that copy under `drizzle/migrations/`; item 17 is what such a copy must run.

The other files under `sql/` are the original project's SQL kept for reference; they are already contained in the files above and are not run again.

Not stored in the code, set up once per project:

- Private storage buckets `godown-photos` and `payment-proofs`.
- Self sign-up switched off.
- Secret `VAPID_KEY_SEED` (any random 64-character value; used for push notifications).
- Records, accounts and uploaded files: none were copied; the first visit creates the Owner account.

20. `sql/66_books_fixes.sql` — a confirmed receipt or payment can be cancelled with a reason, and an account's opening balance counts only from its opening date.
19. `sql/65_accounts_fixes.sql` — fixes after the accounts check: the mill's town and PIN code in Settings, a consignee's phone and FSSAI number kept on a bill, freight cancelled with its Intake truck or deleted sale, and removal of an unused proof photo. A new copy of the project also needs `sql/63_starting_rows.sql` run again, because a copy arrives with tables but no rows.
21. `sql/67_mill_setup.sql` — "Set Up Your Mill" saves business details, accounts, parties and stock into the new books in one step (`save_mill_setup`, Owner only, once).
22. `sql/68_party_details.sql` — contact person, second phone, bank account, notes, in use or not, and more than one type for a party.
