import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Download, Printer } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadText, toCsv } from "@/lib/account-exports";
import { DIFFERENCE_ROW_NAME, profitAndLoss, trialBalance, trialGroup } from "@/lib/books";
import { fetchAgeing, fetchHeadTotals, fetchTrialBalance, type AgeingRow } from "@/lib/books-data";
import { fmtAmount, fmtDate } from "@/lib/format";

const money = (value: number) => (value ? fmtAmount(value, 2) : "");

export function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Input
        type="date"
        aria-label={label}
        className="h-10 w-44"
        value={value}
        onChange={(event) => event.target.value && onChange(event.target.value)}
      />
    </div>
  );
}

export function ReportBar({ children, onCsv }: { children: ReactNode; onCsv?: () => void }) {
  return (
    <div className="print-hide flex flex-wrap items-end gap-3">
      {children}
      <div className="ml-auto flex flex-wrap gap-2">
        {onCsv && (
          <Button variant="outline" onClick={onCsv}>
            <Download className="h-4 w-4" /> Download CSV
          </Button>
        )}
        <Button onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print / Save as PDF
        </Button>
      </div>
    </div>
  );
}

export function LoadState({
  query,
  what,
}: {
  query: { isLoading: boolean; isError: boolean; error: Error | null };
  what: string;
}) {
  if (query.isError) {
    return (
      <Card className="p-4 text-sm text-destructive">
        {what} could not be loaded: {query.error?.message}
      </Card>
    );
  }
  if (query.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return null;
}

const PAPER = "p-4 print:border-0 print:p-0 print:shadow-none";
const TH = "py-2 pr-3 font-medium";
const HEAD_ROW = "border-b border-border text-left text-xs text-muted-foreground";

export function TrialBalanceReport({
  asOf,
  onAsOf,
}: {
  asOf: string;
  onAsOf: (value: string) => void;
}) {
  const query = useQuery({
    queryKey: ["trial-balance", asOf],
    queryFn: () => fetchTrialBalance(asOf),
  });
  const result = trialBalance(query.data ?? []);
  const groups = new Map<string, typeof result.rows>();
  for (const row of result.rows) {
    const group = trialGroup(row);
    groups.set(group, [...(groups.get(group) ?? []), row]);
  }
  const csv = () =>
    downloadText(
      `trial-balance-${asOf}.csv`,
      toCsv(
        ["Group", "Ledger", "Debit", "Credit"],
        [
          ...result.rows.map((row) => [trialGroup(row), row.name, row.debit || "", row.credit || ""]),
          ...(result.difference
            ? [["", DIFFERENCE_ROW_NAME, result.difference.debit || "", result.difference.credit || ""]]
            : []),
          ["", "Total", result.total, result.total],
        ],
      ),
      "text/csv",
    );

  return (
    <div className="space-y-4">
      <ReportBar onCsv={query.isSuccess ? csv : undefined}>
        <DateField label="As on" value={asOf} onChange={onAsOf} />
      </ReportBar>
      <LoadState query={query} what="The Trial Balance" />
      {query.isSuccess && (
        <Card className={PAPER}>
          <h2 className="mb-3 text-lg font-semibold">Trial Balance as on {fmtDate(asOf)}</h2>
          {result.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No balances yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className={HEAD_ROW}>
                    <th className={TH}>Ledger</th>
                    <th className={`${TH} text-right`}>Debit</th>
                    <th className="py-2 text-right font-medium">Credit</th>
                  </tr>
                </thead>
                {[...groups].map(([group, rows]) => (
                  <tbody key={group}>
                    <tr>
                      <td colSpan={3} className="pt-3 pb-1 text-xs font-semibold uppercase">
                        {group}
                      </td>
                    </tr>
                    {rows.map((row) => (
                      <tr key={`${row.kind}:${row.id}`} className="border-b border-border">
                        <td className="py-1.5 pr-3">
                          <Link
                            to="/books"
                            search={{ tab: "statement", kind: row.kind, id: row.id, to: asOf }}
                            className="hover:underline"
                          >
                            {row.name}
                          </Link>
                        </td>
                        <td className="py-1.5 pr-3 text-right font-mono tabular-nums">
                          {money(row.debit)}
                        </td>
                        <td className="py-1.5 text-right font-mono tabular-nums">
                          {money(row.credit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                ))}
                <tfoot className="font-mono tabular-nums">
                  {result.difference && (
                    <tr className="border-b border-border">
                      <td className="py-1.5 pr-3 font-sans italic">{DIFFERENCE_ROW_NAME}</td>
                      <td className="py-1.5 pr-3 text-right">{money(result.difference.debit)}</td>
                      <td className="py-1.5 text-right">{money(result.difference.credit)}</td>
                    </tr>
                  )}
                  <tr className="font-semibold">
                    <td className="py-2 pr-3 font-sans">Total</td>
                    <td className="py-2 pr-3 text-right">{fmtAmount(result.total, 2)}</td>
                    <td className="py-2 text-right">{fmtAmount(result.total, 2)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

export function ProfitLossReport({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (next: { from?: string; to?: string }) => void;
}) {
  const query = useQuery({
    queryKey: ["head-totals", from, to],
    enabled: from <= to,
    queryFn: () => fetchHeadTotals(from, to),
  });
  const result = profitAndLoss(query.data ?? []);
  const csv = () =>
    downloadText(
      `profit-and-loss-${from}-to-${to}.csv`,
      toCsv(
        ["Section", "Ledger", "Amount"],
        [
          ...result.income.map((row) => ["Income", row.name, row.amount]),
          ["Income", "Total income", result.totalIncome],
          ...result.expenses.map((row) => ["Expenses", row.name, row.amount]),
          ["Expenses", "Total expenses", result.totalExpenses],
          ["", result.profit >= 0 ? "Profit" : "Loss", Math.abs(result.profit)],
        ],
      ),
      "text/csv",
    );
  const section = (
    title: string,
    rows: Array<{ key: string; name: string; amount: number }>,
    total: number,
  ) => (
    <div>
      <h3 className="mb-1 text-xs font-semibold uppercase">{title}</h3>
      {rows.length === 0 && <p className="py-1 text-sm text-muted-foreground">Nothing entered.</p>}
      {rows.map((row) => (
        <div
          key={row.key}
          className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-border py-1.5 text-sm"
        >
          <span className="truncate">{row.name}</span>
          <span className="font-mono tabular-nums">{fmtAmount(row.amount, 2)}</span>
        </div>
      ))}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 py-2 text-sm font-semibold">
        <span>Total {title.toLowerCase()}</span>
        <span className="font-mono tabular-nums">{fmtAmount(total, 2)}</span>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <ReportBar onCsv={query.isSuccess ? csv : undefined}>
        <DateField label="From" value={from} onChange={(value) => onChange({ from: value })} />
        <DateField label="To" value={to} onChange={(value) => onChange({ to: value })} />
      </ReportBar>
      {from > to && (
        <Card className="p-4 text-sm text-destructive">The From date is after the To date.</Card>
      )}
      <LoadState query={query} what="Profit & Loss" />
      {query.isSuccess && (
        <Card className={PAPER}>
          <h2 className="mb-3 text-lg font-semibold">
            Profit &amp; Loss · {fmtDate(from)} to {fmtDate(to)}
          </h2>
          <div className="grid gap-6 md:grid-cols-2">
            {section("Income", result.income, result.totalIncome)}
            {section("Expenses", result.expenses, result.totalExpenses)}
          </div>
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-t border-border pt-3 text-base font-semibold">
            <span>{result.profit >= 0 ? "Profit" : "Loss"}</span>
            <span
              className={`font-mono tabular-nums ${result.profit < 0 ? "text-destructive" : ""}`}
            >
              {fmtAmount(Math.abs(result.profit), 2)}
            </span>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Counts only what is in the new books: bills, purchase bills, expenses, freight and
            notes. Stock in hand is not valued here.
          </p>
        </Card>
      )}
    </div>
  );
}

const BUCKETS = [
  { key: "d0_30", label: "0–30 days" },
  { key: "d31_60", label: "31–60 days" },
  { key: "d61_90", label: "61–90 days" },
  { key: "over_90", label: "Over 90 days" },
] as const;

export function AgeingReport({ asOf, onAsOf }: { asOf: string; onAsOf: (value: string) => void }) {
  const query = useQuery({ queryKey: ["party-ageing", asOf], queryFn: () => fetchAgeing(asOf) });
  const rows = query.data ?? [];
  const sides = [
    { title: "To receive (parties owe us)", rows: rows.filter((row) => Number(row.balance) > 0) },
    { title: "To pay (we owe parties)", rows: rows.filter((row) => Number(row.balance) < 0) },
  ];
  const csv = () =>
    downloadText(
      `outstanding-${asOf}.csv`,
      toCsv(
        ["Side", "Party", "Phone", "Balance", ...BUCKETS.map((bucket) => bucket.label)],
        sides.flatMap((side, index) =>
          side.rows.map((row) => [
            index === 0 ? "To receive" : "To pay",
            row.name,
            row.phone,
            Math.abs(Number(row.balance)),
            ...BUCKETS.map((bucket) => Number(row[bucket.key])),
          ]),
        ),
      ),
      "text/csv",
    );
  const total = (list: AgeingRow[], pick: (row: AgeingRow) => number) =>
    list.reduce((sum, row) => sum + Number(pick(row)), 0);

  return (
    <div className="space-y-4">
      <ReportBar onCsv={query.isSuccess ? csv : undefined}>
        <DateField label="As on" value={asOf} onChange={onAsOf} />
      </ReportBar>
      <LoadState query={query} what="The outstanding list" />
      {query.isSuccess &&
        sides.map((side) => (
          <Card key={side.title} className={PAPER}>
            <h2 className="mb-3 text-lg font-semibold">
              {side.title} · {fmtDate(asOf)}
            </h2>
            {side.rows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing outstanding.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className={HEAD_ROW}>
                      <th className={TH}>Party</th>
                      <th className={`${TH} text-right`}>Balance</th>
                      {BUCKETS.map((bucket) => (
                        <th key={bucket.key} className={`${TH} text-right`}>
                          {bucket.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {side.rows.map((row) => (
                      <tr key={row.party_id} className="border-b border-border">
                        <td className="py-1.5 pr-3">
                          <Link
                            to="/books"
                            search={{ tab: "statement", kind: "party", id: row.party_id, to: asOf }}
                            className="hover:underline"
                          >
                            {row.name}
                          </Link>
                          {row.phone && (
                            <span className="ml-2 text-xs text-muted-foreground">{row.phone}</span>
                          )}
                        </td>
                        <td className="py-1.5 pr-3 text-right font-mono font-medium tabular-nums">
                          {fmtAmount(Math.abs(Number(row.balance)), 2)}
                        </td>
                        {BUCKETS.map((bucket) => (
                          <td
                            key={bucket.key}
                            className="py-1.5 pr-3 text-right font-mono tabular-nums"
                          >
                            {money(Number(row[bucket.key]))}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="font-mono font-semibold tabular-nums">
                    <tr>
                      <td className="py-2 pr-3 font-sans">Total</td>
                      <td className="py-2 pr-3 text-right">
                        {fmtAmount(Math.abs(total(side.rows, (row) => row.balance)), 2)}
                      </td>
                      {BUCKETS.map((bucket) => (
                        <td key={bucket.key} className="py-2 pr-3 text-right">
                          {fmtAmount(total(side.rows, (row) => row[bucket.key]), 2)}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>
        ))}
      <p className="print-hide text-xs text-muted-foreground">
        The age is counted from the newest entries backwards: money received or paid is set
        against the oldest amounts first. An opening balance counts as over 90 days.
      </p>
    </div>
  );
}
