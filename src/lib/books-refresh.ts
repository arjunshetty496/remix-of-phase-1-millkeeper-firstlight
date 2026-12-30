// Every list and total that a money entry, bill, freight charge or book entry can change.
// Screens call `refreshBooks` after saving so no balance, statement or report stays old.
import type { QueryClient } from "@tanstack/react-query";

export const BOOKS_QUERY_KEYS = [
  ["money-entries"],
  ["money-entries-pending-count"],
  ["book-entries"],
  ["invoices"],
  ["party-balance"],
  ["party-balances"],
  ["account-balances"],
  ["account-ledger"],
  ["ledger-statement"],
  ["daybook"],
  ["trial-balance"],
  ["head-totals"],
  ["party-ageing"],
  ["gst-bills"],
  ["freight-pending"],
  ["freight-entered"],
  ["freight-transporter-balances"],
  ["pending-amounts-count"],
  ["accounts"],
  ["books"],
  ["party-options"],
  ["truck-owners"],
  ["freight-transporters"],
] as const;

export function refreshBooks(queryClient: QueryClient) {
  for (const queryKey of BOOKS_QUERY_KEYS) void queryClient.invalidateQueries({ queryKey });
}
