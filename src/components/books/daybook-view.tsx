import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ACCOUNT_KIND_LABEL, type AccountKind } from "@/lib/accounts";
import { VOUCHER_TYPE_LABEL, shiftDay, todayInIndia } from "@/lib/books";
import { fetchDaybook } from "@/lib/books-data";
import { fmtAmount, fmtDate } from "@/lib/format";

const money = (value: number) => (value ? fmtAmount(value, 2) : "—");

/** One day: every account's opening, money in, money out and closing, and the day's entries. */
export function DaybookView({ day, onDay }: { day: string; onDay: (day: string) => void }) {
  const today = todayInIndia();
  const book = useQuery({
    queryKey: ["daybook", day],
    queryFn: () => fetchDaybook(day, day),
  });
  const accounts = book.data?.accounts ?? [];
  const vouchers = book.data?.vouchers ?? [];
  const sum = (pick: (row: (typeof accounts)[number]) => number) =>
    accounts.reduce((total, row) => total + Number(pick(row)), 0);

  return (
    <div className="space-y-4">
      <div className="print-hide flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous day"
          onClick={() => onDay(shiftDay(day, -1))}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Input
          type="date"
          aria-label="Day"
          className="h-10 w-44"
          value={day}
          max={today}
          onChange={(event) => event.target.value && onDay(event.target.value)}
        />
        <Button
          variant="outline"
          size="icon"
          aria-label="Next day"
          disabled={day >= today}
          onClick={() => onDay(shiftDay(day, 1))}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
        {day !== today && (
          <Button variant="ghost" onClick={() => onDay(today)}>
            Today
          </Button>
        )}
        <Button className="ml-auto" onClick={() => window.print()}>
          <Printer className="h-4 w-4" /> Print / Save as PDF
        </Button>
      </div>

      {book.isError && (
        <Card className="p-4 text-sm text-destructive">
          The Daybook could not be loaded: {book.error.message}
        </Card>
      )}
      {book.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}

      {book.isSuccess && (
        <>
          <Card className="p-4 print:border-0 print:p-0 print:shadow-none">
            <h2 className="mb-3 text-lg font-semibold">Daybook · {fmtDate(day)}</h2>
            {accounts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No accounts yet. Add your cash and bank accounts in Accounts &amp; Ledgers.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Account</th>
                      <th className="py-2 pr-3 text-right font-medium">Opening</th>
                      <th className="py-2 pr-3 text-right font-medium">Money in</th>
                      <th className="py-2 pr-3 text-right font-medium">Money out</th>
                      <th className="py-2 text-right font-medium">Closing</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums">
                    {accounts.map((row) => (
                      <tr key={row.id} className="border-b border-border">
                        <td className="py-2 pr-3 font-sans">
                          {row.name}{" "}
                          <span className="text-xs text-muted-foreground">
                            {ACCOUNT_KIND_LABEL[row.kind as AccountKind] ?? row.kind}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-right">{fmtAmount(row.opening, 2)}</td>
                        <td className="py-2 pr-3 text-right">{money(Number(row.money_in))}</td>
                        <td className="py-2 pr-3 text-right">{money(Number(row.money_out))}</td>
                        <td className="py-2 text-right">{fmtAmount(row.closing, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="font-mono font-medium tabular-nums">
                    <tr>
                      <td className="py-2 pr-3 font-sans">All accounts</td>
                      <td className="py-2 pr-3 text-right">
                        {fmtAmount(sum((row) => row.opening), 2)}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {fmtAmount(sum((row) => row.money_in), 2)}
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {fmtAmount(sum((row) => row.money_out), 2)}
                      </td>
                      <td className="py-2 text-right">{fmtAmount(sum((row) => row.closing), 2)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>

          <Card className="p-4 print:border-0 print:p-0 print:shadow-none">
            <h2 className="mb-3 text-lg font-semibold">Entries of the day ({vouchers.length})</h2>
            {vouchers.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing was entered for this day.</p>
            ) : (
              <div className="divide-y divide-border">
                {vouchers.map((voucher) => (
                  <div
                    key={voucher.id}
                    className="grid gap-2 py-3 sm:grid-cols-[9rem_minmax(0,1fr)]"
                  >
                    <div>
                      <div className="text-sm font-medium">
                        {VOUCHER_TYPE_LABEL[voucher.type] ?? voucher.type}
                      </div>
                      <div className="text-xs text-muted-foreground">No. {voucher.number}</div>
                    </div>
                    <div className="min-w-0">
                      {voucher.lines.map((line, index) => (
                        <div
                          key={index}
                          className="grid grid-cols-[2rem_minmax(0,1fr)_auto] gap-2 text-sm"
                        >
                          <span className="text-xs text-muted-foreground">
                            {Number(line.debit) > 0 ? "Dr" : "Cr"}
                          </span>
                          <span className="truncate">{line.name}</span>
                          <span className="font-mono tabular-nums">
                            {fmtAmount(Number(line.debit) || Number(line.credit), 2)}
                          </span>
                        </div>
                      ))}
                      {(voucher.reference || voucher.narration) && (
                        <div className="mt-1 text-xs text-muted-foreground">
                          {[voucher.reference, voucher.narration].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
