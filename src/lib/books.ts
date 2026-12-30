// The books: the kinds of entry an Owner or accountant makes directly, and the sums behind
// Trial Balance and Profit & Loss. The database function `record_book_entry` decides which
// side each ledger goes on; the wording here only describes it.

export const BOOK_ENTRY_KINDS = [
  "contra",
  "party_settlement",
  "debit_note",
  "credit_note",
  "purchase",
  "expense",
] as const;
export type BookEntryKind = (typeof BOOK_ENTRY_KINDS)[number];

export const BOOK_ENTRY_LABEL: Record<BookEntryKind, string> = {
  contra: "Transfer between accounts",
  party_settlement: "Party pays party",
  debit_note: "Debit note",
  credit_note: "Credit note",
  purchase: "Purchase bill",
  expense: "Expense",
};

export const BOOK_ENTRY_HELP: Record<BookEntryKind, string> = {
  contra:
    "Money moved between your own accounts, such as cash deposited in the bank or a collection boy handing over cash.",
  party_settlement:
    "One party paid another directly on your behalf. The party that paid owes you less, and you owe the party that was paid less.",
  debit_note: "The party owes you more, or you owe it less (for example a rate difference in your favour).",
  credit_note: "The party owes you less, or you owe it more (for example a rebate you allow).",
  purchase: "A bill for goods bought. You owe the party the amount until it is paid.",
  expense: "An expense paid from one of your accounts, or still owed to a party.",
};

export const VOUCHER_TYPE_LABEL: Record<string, string> = {
  receipt: "Receipt",
  payment: "Payment",
  contra: "Contra",
  journal: "Journal",
  sale: "Sale",
  purchase: "Purchase",
  freight: "Freight",
  expense: "Expense",
  loan: "Loan",
  party_settlement: "Party settlement",
  debit_note: "Debit note",
  credit_note: "Credit note",
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Today's date in India as YYYY-MM-DD, whatever the device's own time zone. */
export function todayInIndia(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(now);
}

/** The 1st of April that starts the financial year a day falls in. */
export function financialYearStart(day: string): string {
  const year = Number(day.slice(0, 4));
  const month = Number(day.slice(5, 7));
  return `${month >= 4 ? year : year - 1}-04-01`;
}

/** A day moved forward or back by whole days. */
export function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The first and last day of a month written as YYYY-MM. */
export function monthRange(month: string): { from: string; to: string } {
  const year = Number(month.slice(0, 4));
  const index = Number(month.slice(5, 7));
  const last = new Date(Date.UTC(year, index, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}

export function isDay(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export type TrialRow = {
  kind: "account" | "party" | "head";
  id: string;
  name: string;
  group: string;
  /** Above zero is a debit balance, below zero a credit balance. */
  balance: number;
};

export const DIFFERENCE_ROW_NAME = "Difference in opening balances";

const HEAD_GROUP: Record<string, string> = {
  income: "Income",
  expense: "Expenses",
  asset: "Assets",
  liability: "Liabilities",
  equity: "Capital",
};

export function trialGroup(row: Pick<TrialRow, "kind" | "group">): string {
  if (row.kind === "account") return "Cash and bank";
  if (row.kind === "party") return "Parties";
  return HEAD_GROUP[row.group] ?? "Other";
}

/**
 * Trial Balance columns. Every entry has equal debits and credits, so the two totals differ
 * only by opening balances that were entered one-sided; that difference is shown as its own
 * row on the short side, so the totals always agree.
 */
export function trialBalance(rows: TrialRow[]): {
  rows: Array<TrialRow & { debit: number; credit: number }>;
  difference: { debit: number; credit: number } | null;
  total: number;
} {
  const out = rows.map((row) => ({
    ...row,
    debit: row.balance > 0 ? round2(row.balance) : 0,
    credit: row.balance < 0 ? round2(-row.balance) : 0,
  }));
  const debit = round2(out.reduce((sum, row) => sum + row.debit, 0));
  const credit = round2(out.reduce((sum, row) => sum + row.credit, 0));
  const gap = round2(debit - credit);
  return {
    rows: out,
    difference:
      gap === 0 ? null : gap > 0 ? { debit: 0, credit: gap } : { debit: round2(-gap), credit: 0 },
    total: Math.max(debit, credit),
  };
}

export type HeadTotal = {
  key: string;
  name: string;
  nature: string;
  debit: number;
  credit: number;
};

/** Income less expenses for a period. Loans, GST collected and capital are not profit or loss. */
export function profitAndLoss(heads: HeadTotal[]): {
  income: Array<{ key: string; name: string; amount: number }>;
  expenses: Array<{ key: string; name: string; amount: number }>;
  totalIncome: number;
  totalExpenses: number;
  profit: number;
} {
  const income = heads
    .filter((head) => head.nature === "income")
    .map((head) => ({ key: head.key, name: head.name, amount: round2(head.credit - head.debit) }));
  const expenses = heads
    .filter((head) => head.nature === "expense")
    .map((head) => ({ key: head.key, name: head.name, amount: round2(head.debit - head.credit) }));
  const totalIncome = round2(income.reduce((sum, row) => sum + row.amount, 0));
  const totalExpenses = round2(expenses.reduce((sum, row) => sum + row.amount, 0));
  return { income, expenses, totalIncome, totalExpenses, profit: round2(totalIncome - totalExpenses) };
}
