import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  downloadText,
  gstr1,
  tallyLedgerList,
  tallyLedgersXml,
  tallyVouchersXml,
  toCsv,
} from "@/lib/account-exports";
import { monthRange, shiftDay } from "@/lib/books";
import {
  fetchAccounts,
  fetchAllParties,
  fetchBills,
  fetchDaybook,
  fetchHeads,
  fetchTrialBalance,
} from "@/lib/books-data";
import { fmtAmount, fmtDate } from "@/lib/format";
import { DateField, LoadState, ReportBar } from "./account-reports";

const money = (value: number) => (value ? fmtAmount(value, 2) : "");
const TH = "py-2 pr-3 font-medium";
const TD = "py-1.5 pr-3 text-right font-mono tabular-nums";
const HEAD_ROW = "border-b border-border text-left text-xs text-muted-foreground";
const PAPER = "p-4 print:border-0 print:p-0 print:shadow-none";

/** The month's bills arranged for GSTR-1: registered buyers, others, and the HSN summary. */
export function GstReport({ month, onMonth }: { month: string; onMonth: (value: string) => void }) {
  const range = monthRange(month);
  const query = useQuery({
    queryKey: ["gst-bills", month],
    queryFn: () => fetchBills(range.from, range.to),
  });
  const data = gstr1(query.data ?? []);
  const save = (name: string, headers: string[], rows: Array<Array<string | number>>) =>
    downloadText(`gstr1-${name}-${month}.csv`, toCsv(headers, rows), "text/csv");
  const tax = ["Taxable value", "IGST", "CGST", "SGST"];

  return (
    <div className="space-y-4">
      <ReportBar>
        <div className="space-y-1">
          <Label className="text-xs">Month</Label>
          <Input
            type="month"
            aria-label="Month"
            className="h-10 w-44"
            value={month}
            onChange={(event) => event.target.value && onMonth(event.target.value)}
          />
        </div>
      </ReportBar>
      <LoadState query={query} what="The month's bills" />
      {query.isSuccess && (
        <>
          <Card className={PAPER}>
            <h2 className="mb-2 text-lg font-semibold">
              GSTR-1 working · {fmtDate(range.from)} to {fmtDate(range.to)}
            </h2>
            <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Bills issued</dt>
                <dd className="font-mono">{data.documents.issued}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Bills cancelled</dt>
                <dd className="font-mono">{data.documents.cancelled}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Bill numbers</dt>
                <dd className="font-mono">
                  {data.documents.first ? `${data.documents.first} to ${data.documents.last}` : "—"}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Sold without GST (Bill of Supply)</dt>
                <dd className="font-mono">{fmtAmount(data.exempt, 2)}</dd>
              </div>
            </dl>
          </Card>

          <Card className={PAPER}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Bills to GST-registered buyers (B2B)</h3>
              <Button
                variant="outline"
                size="sm"
                className="print-hide"
                disabled={data.b2b.length === 0}
                onClick={() =>
                  save(
                    "b2b",
                    ["GSTIN", "Buyer", "Bill no.", "Date", "Bill value", "Place of supply", "Rate %", ...tax],
                    data.b2b.map((row) => [
                      row.gstin, row.name, row.number, row.date, row.value, row.placeOfSupply,
                      row.rate, row.taxable, row.igst, row.cgst, row.sgst,
                    ]),
                  )
                }
              >
                <Download className="h-4 w-4" /> CSV
              </Button>
            </div>
            {data.b2b.length === 0 ? (
              <p className="text-sm text-muted-foreground">No Tax Invoice to a buyer with a GSTIN.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className={HEAD_ROW}>
                      <th className={TH}>Bill</th>
                      <th className={TH}>Buyer</th>
                      <th className={`${TH} text-right`}>Rate</th>
                      {tax.map((label) => (
                        <th key={label} className={`${TH} text-right`}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.b2b.map((row) => (
                      <tr key={`${row.number}:${row.rate}`} className="border-b border-border">
                        <td className="py-1.5 pr-3">
                          {row.number}
                          <div className="text-xs text-muted-foreground">{fmtDate(row.date)}</div>
                        </td>
                        <td className="py-1.5 pr-3">
                          {row.name}
                          <div className="text-xs text-muted-foreground">{row.gstin}</div>
                        </td>
                        <td className={TD}>{row.rate}%</td>
                        <td className={TD}>{fmtAmount(row.taxable, 2)}</td>
                        <td className={TD}>{money(row.igst)}</td>
                        <td className={TD}>{money(row.cgst)}</td>
                        <td className={TD}>{money(row.sgst)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className={PAPER}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Bills to other buyers (B2C), by state and rate</h3>
              <Button
                variant="outline"
                size="sm"
                className="print-hide"
                disabled={data.b2c.length === 0}
                onClick={() =>
                  save(
                    "b2c",
                    ["Place of supply", "Rate %", ...tax],
                    data.b2c.map((row) => [
                      row.placeOfSupply, row.rate, row.taxable, row.igst, row.cgst, row.sgst,
                    ]),
                  )
                }
              >
                <Download className="h-4 w-4" /> CSV
              </Button>
            </div>
            {data.b2c.length === 0 ? (
              <p className="text-sm text-muted-foreground">No Tax Invoice to a buyer without a GSTIN.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className={HEAD_ROW}>
                      <th className={TH}>Place of supply</th>
                      <th className={`${TH} text-right`}>Rate</th>
                      {tax.map((label) => (
                        <th key={label} className={`${TH} text-right`}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.b2c.map((row) => (
                      <tr key={`${row.placeOfSupply}:${row.rate}`} className="border-b border-border">
                        <td className="py-1.5 pr-3">{row.placeOfSupply || "State not entered"}</td>
                        <td className={TD}>{row.rate}%</td>
                        <td className={TD}>{fmtAmount(row.taxable, 2)}</td>
                        <td className={TD}>{money(row.igst)}</td>
                        <td className={TD}>{money(row.cgst)}</td>
                        <td className={TD}>{money(row.sgst)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <Card className={PAPER}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">HSN summary</h3>
              <Button
                variant="outline"
                size="sm"
                className="print-hide"
                disabled={data.hsn.length === 0}
                onClick={() =>
                  save(
                    "hsn",
                    ["HSN", "Description", "Unit", "Quantity", "Total value", ...tax],
                    data.hsn.map((row) => [
                      row.hsn, row.description, row.unit, row.quantity, row.value,
                      row.taxable, row.igst, row.cgst, row.sgst,
                    ]),
                  )
                }
              >
                <Download className="h-4 w-4" /> CSV
              </Button>
            </div>
            {data.hsn.length === 0 ? (
              <p className="text-sm text-muted-foreground">No bills in this month.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className={HEAD_ROW}>
                      <th className={TH}>HSN</th>
                      <th className={TH}>Goods</th>
                      <th className={`${TH} text-right`}>Quantity</th>
                      <th className={`${TH} text-right`}>Total value</th>
                      {tax.map((label) => (
                        <th key={label} className={`${TH} text-right`}>{label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.hsn.map((row) => (
                      <tr key={`${row.hsn}:${row.unit}`} className="border-b border-border">
                        <td className="py-1.5 pr-3 font-mono">{row.hsn || "—"}</td>
                        <td className="py-1.5 pr-3">{row.description}</td>
                        <td className={TD}>
                          {fmtAmount(row.quantity, 2)} {row.unit}
                        </td>
                        <td className={TD}>{fmtAmount(row.value, 2)}</td>
                        <td className={TD}>{fmtAmount(row.taxable, 2)}</td>
                        <td className={TD}>{money(row.igst)}</td>
                        <td className={TD}>{money(row.cgst)}</td>
                        <td className={TD}>{money(row.sgst)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <p className="print-hide text-xs text-muted-foreground">
            This is a working to enter or check on the GST portal; it is not filed from here.
          </p>
        </>
      )}
    </div>
  );
}

/** Two files Tally can import: the ledgers with opening balances, then the period's entries. */
export function TallyExport({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (next: { from?: string; to?: string }) => void;
}) {
  const [busy, setBusy] = useState<"" | "ledgers" | "entries">("");
  const run = async (what: "ledgers" | "entries", make: () => Promise<string>) => {
    if (busy) return;
    setBusy(what);
    try {
      toast.success(await make());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The file could not be made");
    } finally {
      setBusy("");
    }
  };
  const ledgers = () =>
    run("ledgers", async () => {
      const [parties, accounts, heads, openings] = await Promise.all([
        fetchAllParties(),
        fetchAccounts(),
        fetchHeads(),
        fetchTrialBalance(shiftDay(from, -1)),
      ]);
      const list = tallyLedgerList(
        [
          ...accounts.map((row) => ({ kind: "account" as const, id: row.id, name: row.name, group: row.kind })),
          ...parties.map((row) => ({ kind: "party" as const, id: row.id, name: row.name, group: row.party_category })),
          ...heads.map((row) => ({ kind: "head" as const, id: row.id, name: row.name, group: row.nature, key: row.key })),
        ],
        openings,
      );
      downloadText(`tally-ledgers-${from}.xml`, tallyLedgersXml(list), "application/xml");
      return `${list.length} ledgers written`;
    });
  const entries = () =>
    run("entries", async () => {
      const { vouchers } = await fetchDaybook(from, to);
      if (vouchers.length === 0) throw new Error("There are no entries between these dates.");
      downloadText(
        `tally-entries-${from}-to-${to}.xml`,
        tallyVouchersXml(
          vouchers.map((voucher) => ({
            ...voucher,
            lines: voucher.lines.map((line) => ({
              name: line.name,
              debit: Number(line.debit),
              credit: Number(line.credit),
            })),
          })),
        ),
        "application/xml",
      );
      return `${vouchers.length} entries written`;
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <DateField label="From" value={from} onChange={(value) => onChange({ from: value })} />
        <DateField label="To" value={to} onChange={(value) => onChange({ to: value })} />
      </div>
      {from > to && (
        <Card className="p-4 text-sm text-destructive">The From date is after the To date.</Card>
      )}
      <Card className="space-y-3 p-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0">
            <h3 className="font-semibold">1. Ledgers</h3>
            <p className="text-sm text-muted-foreground">
              Every party, account and ledger head, with its balance on the day before{" "}
              {fmtDate(from)} as the opening balance. Import this first.
            </p>
          </div>
          <Button disabled={busy !== "" || from > to} onClick={ledgers}>
            <Download className="h-4 w-4" />
            {busy === "ledgers" ? "Preparing…" : "Download ledgers"}
          </Button>
        </div>
        <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0">
            <h3 className="font-semibold">2. Entries</h3>
            <p className="text-sm text-muted-foreground">
              Every confirmed entry from {fmtDate(from)} to {fmtDate(to)}: receipts, payments,
              transfers, bills, purchases, freight and notes.
            </p>
          </div>
          <Button disabled={busy !== "" || from > to} onClick={entries}>
            <Download className="h-4 w-4" />
            {busy === "entries" ? "Preparing…" : "Download entries"}
          </Button>
        </div>
      </Card>
      <p className="text-xs text-muted-foreground">
        In Tally: Import → Masters for the first file, then Import → Transactions for the second.
        Bills go across as their totals; stock items are not sent. Two ledgers with the same name
        become one in Tally.
      </p>
    </div>
  );
}
