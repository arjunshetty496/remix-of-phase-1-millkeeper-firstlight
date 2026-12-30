// The Dashboard's money cards, read from the same balances as Accounts & Ledgers and Parties.
import { supabase } from "@/integrations/supabase/client";

type AccountBalance = {
  kind: string | null;
  is_active: boolean | null;
  opening_balance: number | null;
  total_in: number | null;
  total_out: number | null;
  balance: number | null;
};
type MoneyGroup = { opening: number; moneyIn: number; moneyOut: number; balance: number };

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Cash held by the mill and its collection boys, money in bank and UPI, and what is owed. */
export function moneyPosition(
  accounts: AccountBalance[],
  parties: Array<{ balance: number | null }>,
) {
  const group = (kinds: string[]): MoneyGroup => {
    const rows = accounts.filter((row) => row.is_active && kinds.includes(row.kind ?? ""));
    const sum = (pick: (row: AccountBalance) => number | null) =>
      round2(rows.reduce((total, row) => total + Number(pick(row) ?? 0), 0));
    return {
      opening: sum((row) => row.opening_balance),
      moneyIn: sum((row) => row.total_in),
      moneyOut: sum((row) => row.total_out),
      balance: sum((row) => row.balance),
    };
  };
  const balances = parties.map((row) => Number(row.balance ?? 0));
  return {
    cash: group(["cash", "collector"]),
    bank: group(["bank", "upi"]),
    receivable: round2(balances.reduce((total, value) => total + Math.max(0, value), 0)),
    payable: round2(balances.reduce((total, value) => total + Math.max(0, -value), 0)),
  };
}

export async function fetchMoneyPosition() {
  const accounts = await supabase
    .from("account_balances")
    .select("kind, is_active, opening_balance, total_in, total_out, balance");
  if (accounts.error) throw new Error(accounts.error.message);
  const parties: Array<{ balance: number | null }> = [];
  for (;;) {
    const page = await supabase
      .from("party_balances")
      .select("balance")
      .neq("balance", 0)
      .order("party_id")
      .range(parties.length, parties.length + 999);
    if (page.error) throw new Error(page.error.message);
    if (page.data.length === 0) break;
    parties.push(...page.data);
  }
  return moneyPosition(accounts.data, parties);
}
