// Reads for the Books and the accounts reports. The sums are done by database functions
// (`ledger_statement`, `daybook`, `trial_balance`, `ledger_head_totals`, `party_ageing`),
// so every screen agrees with the balances.
import { supabase } from "@/integrations/supabase/client";
import type { GstBill } from "./account-exports";
import type { HeadTotal, TrialRow } from "./books";

export type LedgerKind = "party" | "account" | "head";
export const LEDGER_KINDS: LedgerKind[] = ["party", "account", "head"];
export const LEDGER_KIND_LABEL: Record<LedgerKind, string> = {
  party: "Party",
  account: "Our account",
  head: "Ledger head",
};

export type StatementLine = {
  id: string;
  voucher_id: string;
  date: string;
  number: number;
  type: string;
  narration: string | null;
  reference: string | null;
  debit: number;
  credit: number;
  particulars: string | null;
};

export async function fetchStatement(kind: LedgerKind, id: string, from: string, to: string) {
  const { data, error } = await supabase.rpc("ledger_statement", {
    p_kind: kind,
    p_id: id,
    p_from: from,
    p_to: to,
  });
  if (error) throw new Error(error.message);
  const result = data as unknown as { opening: number; lines: StatementLine[] };
  return { opening: Number(result.opening), lines: result.lines ?? [] };
}

export type DaybookAccount = {
  id: string;
  name: string;
  kind: string;
  opening: number;
  money_in: number;
  money_out: number;
  closing: number;
};
export type DaybookVoucher = {
  id: string;
  number: number;
  date: string;
  type: string;
  narration: string | null;
  reference: string | null;
  amount: number;
  lines: Array<{ name: string; kind: LedgerKind; debit: number; credit: number }>;
};

export async function fetchDaybook(from: string, to: string) {
  const { data, error } = await supabase.rpc("daybook", { p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  const result = data as unknown as { accounts: DaybookAccount[]; vouchers: DaybookVoucher[] };
  return { accounts: result.accounts ?? [], vouchers: result.vouchers ?? [] };
}

export async function fetchTrialBalance(asOf: string): Promise<TrialRow[]> {
  const { data, error } = await supabase.rpc("trial_balance", { p_as_of: asOf });
  if (error) throw new Error(error.message);
  return (data as unknown as TrialRow[]) ?? [];
}

export async function fetchHeadTotals(from: string, to: string): Promise<HeadTotal[]> {
  const { data, error } = await supabase.rpc("ledger_head_totals", { p_from: from, p_to: to });
  if (error) throw new Error(error.message);
  return (data as unknown as HeadTotal[]) ?? [];
}

export type AgeingRow = {
  party_id: string;
  name: string;
  category: string;
  phone: string | null;
  /** Above zero the party owes us, below zero we owe the party. */
  balance: number;
  d0_30: number;
  d31_60: number;
  d61_90: number;
  over_90: number;
};

export async function fetchAgeing(asOf: string): Promise<AgeingRow[]> {
  const { data, error } = await supabase.rpc("party_ageing", { p_as_of: asOf });
  if (error) throw new Error(error.message);
  return (data as unknown as AgeingRow[]) ?? [];
}

const PAGE = 1000;

export type PartyRow = {
  id: string;
  name: string;
  phone: string | null;
  party_category: string;
  is_active: boolean;
  bank_account_holder: string | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  opening_balance: number;
  opening_balance_side: string;
};

/** Every party, read a page at a time so a long list is never cut short. */
export async function fetchAllParties(): Promise<PartyRow[]> {
  const out: PartyRow[] = [];
  for (;;) {
    const { data, error } = await supabase
      .from("parties")
      .select(
        "id, name, phone, party_category, is_active, bank_account_holder, bank_name, bank_account_number, bank_ifsc, opening_balance, opening_balance_side",
      )
      .order("name")
      .order("id")
      .range(out.length, out.length + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data ?? []).length === 0) return out;
  }
}

export async function fetchAccounts() {
  const { data, error } = await supabase
    .from("accounts")
    .select("id, name, kind, is_active, opening_balance")
    .order("name");
  if (error) throw new Error(error.message);
  return data ?? [];
}

export async function fetchHeads() {
  const { data, error } = await supabase
    .from("ledger_heads")
    .select("id, key, name, nature")
    .order("name");
  if (error) throw new Error(error.message);
  return data ?? [];
}

const text = (value: unknown) => (typeof value === "string" ? value : "");
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/** Every bill dated in the period, cancelled ones included, read a page at a time. */
export async function fetchBills(from: string, to: string): Promise<GstBill[]> {
  const out: GstBill[] = [];
  let read = 0;
  for (;;) {
    const { data, error } = await supabase
      .from("invoices")
      .select("id, invoice_number, invoice_date, kind, status, buyer, items, total_amount, igst")
      .gte("invoice_date", from)
      .lte("invoice_date", to)
      .order("invoice_date")
      .order("id")
      .range(read, read + PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    read += rows.length;
    for (const row of rows) {
      const buyer = record(row.buyer);
      const code = text(buyer["state_code"]);
      const state = text(buyer["state_name"]);
      out.push({
        number: row.invoice_number,
        date: row.invoice_date,
        kind: row.kind,
        status: row.status,
        buyerName: text(buyer["name"]),
        buyerGstin: text(buyer["gstin"]),
        placeOfSupply: code || state ? `${code}${code && state ? "-" : ""}${state}` : "",
        total: Number(row.total_amount),
        igst: Number(row.igst),
        items: (Array.isArray(row.items) ? row.items : []).map((entry) => {
          const item = record(entry);
          return {
            description: text(item["description"]),
            hsn: text(item["hsn"]),
            unit: text(item["unit"]) || "Qtl",
            quantity: Number(item["quantity"] ?? 0),
            gstRate: Number(item["gst_rate"] ?? 0),
            amount: Number(item["amount"] ?? 0),
          };
        }),
      });
    }
    if (rows.length === 0) return out;
  }
}
