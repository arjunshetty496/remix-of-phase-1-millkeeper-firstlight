# Roadmap

## Copied into this project (25 Dec 2026)

Copied unchanged from the GitHub repository narsingk020/remix-of-millkeeper-firstlight, with a new, empty database built from the SQL in the repository.

- [x] Missing database pieces — added on 25 Dec 2026 from the SQL the owner exported from the original database (10 functions, updated batch history / godown arrival functions, and the columns `workflow_id`, `workflow_type` on `godown_arrival_plans`). Not yet taken through the screens with a signed-in account.
- [x] `sync_govt_obligation_for_batch` is connected (25 Dec 2026): it runs when a batch's weighed quantity, agency or owner type is changed (`trg_batch_oblig_sync`). The original trigger definition was never sent, so the name and the columns it watches are rebuilt from what the function does; not tried on a real government batch.
- [ ] Create the real Owner account on the sign-in page (first visit).

## Set up in this project (24 Dec 2026)

Copied from the GitHub repository testsnacklery123/remix-of-mill-control with a new, empty database. Sign-in is a username and password, as in 3-mill-control-room: the first visit creates the Owner account, and the Owner creates everyone else on Users & Roles.

- [ ] Create the real Owner account on the sign-in page (first visit).
- [ ] Walk through the grain workflows with real data — the database starts empty.
- [ ] Check that a second, non-owner person sees only their tabs.
- [ ] Alarm check every minute (1,440 runs a day) is not switched on here — waits on the owner's go-ahead.
- [ ] Staff must press ENABLE ALARM NOTIFICATIONS again in this app — it has its own notification key.

## Carried over from the repository

The notes below were written in the project this was copied from; tests they mention were run there, not here.

Open items from the original GitHub import. Each waits on something only the owner can supply.

- [ ] Import existing records — waits on CSV/JSON exports of the application tables from the old database.
- [ ] Existing staff accounts are not copied — the Owner creates each person again with a username and password.
- [ ] Import existing godown photos and payment proofs — waits on the files from the old storage.
- [ ] Confirm alarm notifications arrive on a real phone or desktop browser after publishing (cannot be exercised in the test browser).
- [ ] Decide when to switch over from the old site (mill-operationss.vercel.app).

## Plant and Silos

Tested in the preview on 19 Dec 2026 with one load taken through dry → cook → dry again; drying and cooking times and analysis stayed with the batch at every step.

- [ ] Verify Loading/Unloading on a live transfer — this remix has no open transfer or PB4 record to check.
- [ ] Polishing, Mill and Production Output screens have not been taken through the same hands-on test.
- [ ] Godown lots: unloading a dryer or cooker into the Godown (with a lot number) was not exercised in the test.

## Mixing rule (several into one, or one into several)

In place on Issue to Dryer, Issue to Cooker and Issue to Boiler; dryer, cooker and boiler unloads already split one machine over several places.

- [ ] Save a real split (one silo into two dryers, and into two cookers or boilers) once a silo holds stock — only picking was checked, on the dryer screen; no silo held grain to issue.
- [ ] Silos transfer window still moves one place into one place — waits on the owner saying whether it should also combine and split there.

## Boilers

Cookers only steam; boilers boil. Boilers reuse the cooker steps (Issue to Boiler, BOILER, Unload to Silo) and appear in Silos and Storage.

- [ ] Add the boilers in Storage (type "Boiler") — the owner chose to create them.
- [ ] Take one load through Issue to Boiler → BOILER → Unload to Silo once a boiler exists; not exercised yet.
- [ ] Unloading a dryer or a cooker straight into a boiler (without a silo in between) is not offered yet.

## Phone layout

Tab bars scroll sideways on a phone and cards keep their size on VIEW BATCH (checked at phone width on every screen, 20 Dec 2026).

- [ ] Other phone layout problems the owner has noticed — waits on screenshots or the screen names.

## Quick badges and Settings

Badges for Moisture %, Deduction %, Bag Size and the +quantity steps are edited in the Settings tab (up to 4 each, or none). Settings can be given to any user.

- [ ] Telugu wording for the Settings screen and the new badge labels.

## Rate and amount on Pending Unloads

Pending Unloads has an optional Rate / qtl box (carried from New Paddy Intake) with the amount beside it; the saved rate fills Pending Amounts.

## Selling rice and unloading from Silos (22 Dec 2026)

Built: cookers and boilers unload from the Silos tab (completed in Plant); Sales loads from any place chosen in Settings with "Loaded from" on every record; Settings has two lists like Allowed destinations: the places Sales may load from and the places Issue to Production may load into. Every list (and Allowed destinations) offers Godowns, all silos, dryers, cookers and boilers, never Batti or Polisher. The "Sell unpolished rice" switch was removed: whatever is in an allowed place can be sold. Godowns have their own tab in Silos and work like godown silos.

- [ ] Try each of these while signed in with real stock — none could be exercised here (no account or stock in this copy).
- [ ] To move rice into a godown or godown silo, first allow that destination in Settings — Allowed destinations.
- [ ] Paddy put in a Godown at intake is still counted as an intake batch, so it does not show as a lot to sell or move from the Godown until it has been moved there from another place.
- [ ] A load started in Sales is still kept only on the device that started it.
- [ ] Issue to Production into a dryer, cooker or boiler: check once that the load shows in Plant as ready to start after Complete.
- [ ] A sale loaded straight from a dryer, cooker or boiler lowers what the machine holds, but a batch running in it keeps its original quantity in Plant — check once with a real load.

## Mill Batches (MB1, MB2…)

One issue from a Mill paddy silo is one Mill Batch; its rice is stored from Mill → Going to mill into the places allowed "From Mill" in Settings; stock keeps the MB name and opens a report of the paddy batches inside it.

- [ ] Polishing still picks up rice only from the Production Output screen — rice stored as an MB is not offered for polishing yet. Waits on the owner saying whether polishing should take MBs.
- [ ] Production Output no longer receives new batches from the Silos "To the mill" transfer (it now makes an MB). Bran, broken rice and husk quantities are not recorded for an MB — waits on the owner saying whether they should be.

## Deductions and additions on transfers (23 Dec 2026)

Every active batch (Issue to Production, Plant issue and unload for dryers, cookers and boilers, Mill → Going to mill) and the Silos transfer window take deductions and additions per destination, as % or ton, each entry marked Deduction or Addition, with reasons edited in Settings → Deduction and addition reasons. The destination receives what was sent minus deductions plus additions, and the entries show in batch history and the Mill Batch report. Checked with a trial run in the database (undone afterwards) and, in the app, the Settings card and the boxes on a sample Mill Batch.

- [ ] Try the boxes on a real active batch in Issue to Production, Plant and Silos — this copy holds no stock, so those screens had nothing to show.
- [ ] A paddy silo that already holds another lot: a deduction on a new load comes off the oldest lot in that silo.
- [ ] A move from Silos into or out of a dryer, cooker or boiler takes its deductions and additions on the active batch in Plant, not in the Silos window.
- [ ] Sales loads do not take deductions and additions — waits on the owner saying whether they should.
- [x] Units (kg in intake weight boxes, qtl for payable and payments, ton from Issue to Production onward): every screen opened signed in with no errors; Pending Unload deduction boxes tried on a sample truck. The Addition / Deduction selector on a live transfer is still unchecked (no stock).
- [x] Issue to Unload: a running number that never repeats, shown on the New Paddy Intake box and on Pending Unloads (issuing a real truck with it not tried)

## End-to-end test continued after Skydive (24 Dec 2026)

- [ ] Carry on the Intake → Plant test from the Boiler step (boil, unload, Silos features, warnings, time checks), posting each step in chat as it is done.

## Plant and Silos audit fixes (25 Dec 2026)

- [x] 1. Issue to Dryer: block a quantity above the dryer's room.
- [x] 2. Cooker/Boiler unload: one mismatch warning, no browser confirm.
- [x] 3. Silos transfer: check source quantity and destination room before sending.
- [x] 4. Warning wording follows the Owner-alert switches in Settings.
- [x] 5. Silos transfer: dried or cooked grain keeps its process done.
- [x] 6. Before analysis on a waiting Cooker/Boiler load shows on the running card.
- [x] 7. Optional first drying covers only the first drying.
- [x] 8. Batch history, carried times and muted route warnings follow the lineage to its start, with no cut-off after 8 stages (checked on a 12-stage chain).
- [x] Click through the Plant unload route/time warnings and Cooker "Fresh" value.

Checked by clicking in the preview on 25 Dec 2026: silo over-issue blocked, Silos over-transfer blocked, Dryer unload warnings into Cooker and Boiler, Cooker card "Fresh", Before analysis on the running Cooker card, wording with the route alert off.

- [ ] Not clicked through: dryer over-room block (1), Cooker unload without the browser confirm (2), dried grain's process done in the Silos transfer (5), several dryings before a Cooker-first route (7) — covered by tests or code only.
- Test stock from the check (truck QA-01-T-0001, 20 t in Dryer 1, 10 t cooking in Cooker 1, 10 t in Paddy Silo A) stays: the owner keeps it for testing.
- [ ] New warning sentences have no Telugu wording yet.

## Second Plant audit fixes (25 Dec 2026)

- [x] Cancel on an issue still waiting for Transfer Complete (Dryer, Cooker, Boiler): frees the silos and the machine, removes the waiting batch. Tried on temporary places; the Dryer button clicked in the app.
- [x] A cooked batch records steam or boil when cooking is completed.
- [x] Cancelling a Dryer unload clears the deductions and additions typed for it (not tried live).
- [x] Completing cooking and Cooker Transfer Complete are limited to mill staff.
- Godown lot on Cooker/Boiler unloads needed no fix: the lot typed by the operator is applied when the grain lands.
- Left as is: the Cooker loading record does not name the machine in the older movement list; the newer movement record does.
- [ ] Cancel button on a waiting Cooker/Boiler issue not clicked in the app (its database step was tried).
- This copy (remix) starts with no places, processes, Settings lists or stock.

## Silos audit fixes (25 Dec 2026)

- [x] Storage transfer counts loads on their way into the destination, and grain waiting for Transfer Complete is not free to move, sell or issue to the mill.
- [x] Several lots with a deduction or addition add up exactly to what the destination receives.
- [x] Final Rice Silo "Out of stock" is one database step (`take_stock_out_of_storage`); the unused browser-side rice silo transfer is removed.
- [x] Silos transfer shows the room error before Confirm, also with deductions and additions.
- [x] A second tap during a movement check is ignored.
- [x] Issue to a machine always counts loads on their way in; godown stock read from lots when needed.
- [x] Cooker unload: positive quantity per destination, exact full unload accepted; statuses fall back to what is still moving.
- [x] Silos lists that fail to load say so.
- [x] Places locked in one order when an issue or unload starts.
- [x] "Unloading to mill" adds to and subtracts from what is already leaving.
- Left as designed: one movement does not lock a place against others (several loads may head into one silo and are counted); a place shows the status of its newest movement.
- [ ] Not tried live: Cooker/Boiler unload and mill issue changes (no cooked or mill stock in this copy), the Silos screen clicks.

## Intake audit fixes (25 Dec 2026)

- [x] A Direct to Plant truck no longer shows Drying in Batches: Unloading Pending, Unloading, then Sent to Plant.
- [x] Stored Directly Start Unloading is one database step (`start_stored_unload`) that checks the room and adds the truck to what is arriving.
- [x] Completing or cancelling an unload gives back only that truck's share of what is arriving; a Stored Directly truck that no longer fits is refused at completion.
- [x] Each godown of a split truck gets its weighed share; the lot note covers every godown.
- [x] Staff-only: checking places are free, next input batch name, next Issue to Unload number.
- [x] Intake lists that fail to load say so.
- Left as is: the issued quantity stays the weighed quantity (deductions and additions are kept as their own records); a godown silo takes a lot number but no product/variety plan.
- [ ] Not clicked in the app: Stored Directly Start Unloading and the godown notes (database steps tried in a run that was undone).

## Intake audit fixes, second pass (25 Dec 2026)

- [x] New Paddy Intake Save Draft works (the shared mill draft was refused by the database).
- [x] Issue to Unload saves the batch and its truck in one database step (`issue_truck_to_unload`); a truck not yet unloaded is no longer marked drying; the batch number skips numbers already used.
- [x] A truck into a godown needs its lot number (screen and database); its godown details stay with that truck.
- [x] Completing an unload: refused for a cancelled truck, other arriving loads keep their room and status, places locked in one order, no fixed "raw rice" default.
- [x] Stored Directly cannot start into a machine; a Direct to Plant truck's lot number is saved with Start Unloading.
- [x] Government trucks: paddy received and rice due follow the weighed quantity.
- [x] Two Stored Directly trucks can share a lot number (or have none) in one place.
- [x] Screen: double-tap locks, failed lists say so (Intake, Party Details), room check counts other arriving loads, labels translated, removed photos deleted, failed photo links say so.
- [ ] Not clicked in the app (no account in this copy); database steps tried in a run that was undone.
- [x] A Cooker/Boiler unload's arrival record names its machine; no fixed "raw rice" default is left in the database steps or Production Output.
- Look affected, not changed: Issue to Production does not itself refuse a godown arrival with no details (its screen always sends them).

## Silos audit fixes, in sync with Plant (25 Dec 2026)

- [x] Room left counts loads already on their way in; grain waiting for Transfer Complete is not offered as free.
- [x] Moves into a godown from Silos or the Mill keep their own lot, product and variety, and need a lot number.
- [x] Silos moves are refused by the database when Settings does not allow them.
- [x] Arriving grain no longer renames a place that already holds grain.
- [x] Cooker/Boiler unloads from Silos take a batch that is ready and holds enough; a Dryer issue names the lot really used.
- [x] Movement history names the place on both sides, also for a Cooker/Boiler and for moves with deductions.
- [x] Double-tap lock on Transfer, failed lists say so, godown product and variety, search covers godowns, cookers and boilers, labels translated.
- Tried on a throwaway copy of the database and in the Silos screen with made-up data; no account in this copy, so no real sign-in.
- [ ] Not tried on screen: Cooker/Boiler unload and Dryer issue started from Silos, storing rice from Mill.
- Staff and permission checks left alone, as asked.

## Three open gaps closed (25 Dec 2026)

- [x] Settings' allowed destinations are enforced by the database for Dryer, Cooker and Boiler unloads, issues from a silo into a machine, and Direct to Plant trucks (which follow the Issue to Production "Load into" list). Tried in a database run that was undone: default lists, a saved list, and a single unit taken out are each allowed or refused as Settings says.
- [x] Cancel on an issue to the Mill (Mill → Going to mill) until its rice is stored: the grain goes back into the Mill paddy silo and the Mill Batch, its analysis and its records are removed; the MB number is not reused. Tried in a database run that was undone, including the refusals (already cancelled, already stored, silo has no room left).
- [x] Failed list reads say "Some records could not be loaded" instead of showing an empty list: Mill, Production Output, Sales, Dashboard, the accounts screens, Reports, Users, Storage, Inventory, Batches (test: `src/test/loaded-rows.test.ts`).
- [ ] Not clicked in the app: the Mill Cancel button and a refused unload, issue or Direct to Plant truck — this copy has no account, places or stock.
- [x] Lookups made while saving a payment or loan (Pending Amounts, Loans) stop the save when the read fails. Same pattern still open outside accounts: Mill (`mill.tsx:260`) and Production Output batch names (`production-output.tsx:1984`).
- [x] "Cancelling…", "cancelled" and "Failed to cancel the issue" have Telugu wording.
- This copy's database change files were removed when the project was remixed; the database itself has every change.

## Silos and Plant: sent database functions and screen fixes (25 Dec 2026)

- [x] The 9 database functions sent from the original project are applied (Cooker/Boiler unload, Dryer unload start and cancel, issue into a machine, cooking complete and three helpers), with the Settings destination check kept in the two that had it.
- [x] Screen: room left counts arriving loads (Cooker/Boiler unload, Plant dryer defaults and unload split), double-tap locks on Issue to Dryer and Cooker/Boiler buttons, Batch History and godown batches say when they failed to load, Cooker/Boiler and Batch History labels translated, Silos uses the shared failed-list helper.
- Tried in a database run that was undone: a Cooker unload into a place without room is refused, a place holding grain keeps its labels, godown details stay with their unload, cancel removes them, Transfer Complete stores the lot.
- [ ] Not tried: Dryer unload start/cancel and the issue into a machine with the new functions; nothing clicked in the app (no account in this copy).


## Database brought in line with the original project (25 Dec 2026)

- [x] Every database function and trigger was compared with the export of the original project (194 functions, 76 triggers). The 28 functions that differed are applied from that export (`sql/56_functions_from_source_export.sql`), the government obligation trigger has its "only when changed" condition, and four old unused versions are removed (`start_cooking` with one argument, `cancel_pending_issue_to_dryer`, the old `land_intake_in_place` and `start_direct_to_plant_unload`).
- Kept as they are here because they are newer: `assert_transfer_allowed`, `cancel_mill_batch`, `complete_cooking`, `guard_cooker_destination_metadata`, `sync_completed_dryer_unload_metadata`, `sync_cooker_issue_destination_activity`, and the Settings check inside `create_clean_issue_holding`, `start_unload_batch`, `start_unload_cooker`, `start_direct_to_plant_unload`. After the change these are the only differences left.
- Tried in a database run that was undone: a Direct to Plant truck starts with its lot number and completes; cancelling a second truck gives back only its own reserved room; a cancelled truck can be neither started nor completed.
- [ ] Not tried: Transfer Complete with adjustments, the Mill transfer, a rice sale against reserved stock; nothing clicked in the app.
- [x] No process name is built into the screens; the five starting processes are rows in `mill_processes` (`sql/57_starting_processes.sql`).


## Accounts upgrade (Tally-style), started 30 Dec 2026

Decisions: start fresh with opening balances; old finance records stay as reference; approval of money entries is a Settings default plus a per-person rule; transporter amounts go in Pending Amounts.

- [x] Phase 1 — Foundation: business profile and invoice set-up in Settings, approval default in Settings and per person in Users & Roles, party GST/state/billing/shipping/opening balance (new types Farmer and Broker), Accounts & Ledgers page with cash, bank, UPI and collection boy accounts and opening balances, the double-entry ledger in the database (`sql/58_accounts_foundation.sql`).
  - Tried in a database run that was undone: an entry by someone who needs approval stays pending and changes no balance; with "updates immediately" the account and party balances move; an unbalanced entry, an unknown head and a single stray line are refused; an Owner never needs approval.
  - [ ] Not clicked in the app (no sign-in available to me): Accounts page, Settings cards, Users approval choice, party form.
  - [ ] Telugu and Hindi wording for the new screens — left for later, as asked.
- [x] Phase 2 — Collections and Payments: tab renamed, Receive/Pay form with the party's current balance, account picker, proof photo, Pending confirmation queue with a count in the side menu (confirm with corrected amount, reject with reason, cancel). Not yet clicked through signed in: no account exists in this database.
- [x] Phase 3 — Freight: "Freight borne by" (Us / Supplier on Intake, Us / Buyer on Sales, or decide later) with an optional amount; Transport / Freight tab in Pending Amounts (trucks waiting, transporter balances, recent freight with Change); borne by us posts Freight inward/outward against the transporter, otherwise nothing is posted (`sql/60_freight_charges.sql`).
  - Tried in a database run that was undone: undecided trucks are listed; borne by us without an amount stays listed and owes nothing; 1500 then changed to 1800 leaves the transporter owed 1800 with the first entry cancelled; switching to buyer clears it; an amount with no transporter and "supplier" on a sale are refused.
  - [ ] Not clicked in the app (no sign-in available). Cancelling an Intake truck after its freight was posted does not remove the freight; change it to "Supplier" from the recent list.
- [x] Phase 4 — Bill of Supply / Tax Invoice: Bills list, new-bill form (type choice; seller, buyer and consignee editable for that bill), bill page with Print / Save as PDF, WhatsApp and Cancel, a link from a sale. Database rules tried in an undone run.
  - [ ] Not clicked through signed in (no account exists yet). The sample photo was not available to compare the printed layout against; it follows the earlier description.
  - WhatsApp sends a text message with the bill number and total, not the PDF file.
- [x] Phase 5 — Books: `/books` with Ledgers and statements, Daybook, Other entries (transfer between accounts, party pays party, debit and credit notes, purchase bills, expenses; Owner or accountant only, cancellable with a reason) and Old records; Cashbook and Bankbook links go to Books (`sql/64_books_and_reports.sql`). Database rules tried in an undone run.
- [x] Phase 6 — Reports: `/reports/accounts` (needs the Books page) with Trial Balance, Profit & Loss, Outstanding by age, GSTR-1 / HSN working with CSV sheets, Tally export (ledgers file, entries file); e-Way Bill file on a bill. Tests: `src/test/books.test.ts`.
  - [ ] Not clicked through signed in (no account exists in this copy). The Tally and e-Way Bill files were not tried against Tally or the portal.
  - Profit & Loss counts only the new books and does not value stock; the GST working is not filed from the app.

## Fixes after the check of the accounts work (30 Dec 2026)

- [x] Starting lists added again to this copy's database (stock totals, Settings row, five processes, 24 account heads).
- [x] Saving or cancelling a bill, a Collections and Payments entry, freight or a Books entry refreshes balances, statements, Daybook and every accounts report (`src/lib/books-refresh.ts`).
- [x] Sales: freight borne by us accepts a truck owner already chosen. Bills: a separate consignee keeps phone and FSSAI number; the HSN table's Central/State tax adds up to the bill's CGST and SGST. Tally ledgers file writes 0.00, not -0.00. New Bill, Collections and Payments and Accounts start on today's date in India.
- [x] Cancelling an Intake truck or deleting a sale cancels the freight entered for it (tried in a database run that was undone: owed 2200, then 700, then 0).
- [x] Party and truck-owner pickers read every party, not only the first 1,000. Settings has the mill's town and PIN code, which fill the e-Way Bill card. A proof photo of an entry that failed to save is removed.
- [ ] Still not clicked through signed in (no account exists in this copy). Telugu and Hindi wording for the accounts screens is still to do.

## Fixes after the deep check (30 Dec 2026)

- [x] Confirmed collections and payments can be cancelled with a reason; an account's opening balance counts from its opening date (`sql/66_books_fixes.sql`; tried in a database run that was undone).
- [x] Every waiting entry is listed; an account's ledger shows every line; Daybook opens future dates; From after To is explained; Other entries need their picks before saving; every transporter balance is listed.
- [x] e-Way Bill file keeps buyer and delivery place apart, takes the main HSN code from the item worth the most and starts empty for each bill. New Bill keeps the consignee's FSSAI number and resets the consignee with the buyer. The bill's Total row adds each unit on its own. A sale that has a bill links to it. PIN code must be 6 digits.
- [x] Batch Payments, Expenses and Loans stay under "Old screens" with a warning (the user's choice).
- [x] Repairs and Packing can be saved on a party and an expense.
- [x] Starting lists added again to this copy. Screens clicked through in a browser with made-up data, not with real entries.
- [ ] Deferred by the user: any staff account can call `post_ledger_voucher` directly.
- [ ] Telugu and Hindi wording for the accounts screens.

## Asked on 30 Dec 2026 (after the fix round)

- [x] Mill set-up reviewed: its money figures go to the old records, and paddy entered as stock and as a batch counts twice.
- [x] Party creation compared with Trader-Software (the linked repo has only set-up files; read from grain-deal-ledger, which its README names).
- [x] Mill set-up window rebuilt (user chose "Rebuild it"): start date, business details, accounts, parties and stock, all saved together into the new books, once; no batches. The Dashboard money cards read the new books (`sql/67_mill_setup.sql`). Rules tried in a database run that was undone; window clicked through with made-up data.
- [x] Party form, as the user chose: bank details (shown when paying), contact person and second phone, notes, switching a party off, more than one type with one balance (`sql/68_party_details.sql`).
- [ ] Dashboard "Recent Transactions" and All Transactions still list only the old screens' entries.
- [ ] Stock typed in the set-up is a total only; it does not fill a silo or godown.
