import { useQuery } from "@tanstack/react-query";
import { Download, Printer } from "lucide-react";
import { PartyPicker } from "@/components/party-picker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { downloadText, toCsv } from "@/lib/account-exports";
import { balanceSide, withRunningBalance } from "@/lib/accounts";
import { VOUCHER_TYPE_LABEL } from "@/lib/books";
import {
  LEDGER_KINDS,
  LEDGER_KIND_LABEL,
  fetchAccounts,
  fetchAllParties,
  fetchHeads,
  fetchStatement,
  type LedgerKind,
} from "@/lib/books-data";
import { fmtAmount, fmtDate } from "@/lib/format";

const money = (value: number) => (value ? fmtAmount(value, 2) : "");
const withSide = (value: number) => {
  const { amount, side } = balanceSide(value);
  return `${fmtAmount(amount, 2)}${side ? ` ${side}` : ""}`;
};

/** A party's, an account's or a ledger head's statement between two dates. */
export function LedgerStatement({
  kind,
  id,
  from,
  to,
  onChange,
}: {
  kind: LedgerKind;
  id: string;
  from: string;
  to: string;
  onChange: (next: { kind?: LedgerKind; id?: string; from?: string; to?: string }) => void;
}) {
  const parties = useQuery({ queryKey: ["books", "parties"], queryFn: fetchAllParties });
  const accounts = useQuery({ queryKey: ["books", "accounts"], queryFn: fetchAccounts });
  const heads = useQuery({ queryKey: ["books", "heads"], queryFn: fetchHeads });
  const statement = useQuery({
    queryKey: ["ledger-statement", kind, id, from, to],
    enabled: id !== "" && from <= to,
    queryFn: () => fetchStatement(kind, id, from, to),
  });

  const options =
    kind === "account"
      ? (accounts.data ?? []).map((row) => ({ id: row.id, name: row.name }))
      : kind === "head"
        ? (heads.data ?? []).map((row) => ({ id: row.id, name: row.name }))
        : (parties.data ?? []).map((row) => ({ id: row.id, name: row.name }));
  const name = options.find((option) => option.id === id)?.name ?? "";
  const listError = parties.error ?? accounts.error ?? heads.error;

  const opening = statement.data?.opening ?? 0;
  const rows = withRunningBalance(opening, statement.data?.lines ?? []);
  const totalDebit = rows.reduce((sum, row) => sum + Number(row.debit), 0);
  const totalCredit = rows.reduce((sum, row) => sum + Number(row.credit), 0);
  const closing = rows.length > 0 ? (rows[rows.length - 1]?.balance ?? opening) : opening;
  const closingSide = balanceSide(closing);

  const download = () => {
    const lines = rows.map((row) => [
      row.date,
      row.number,
      VOUCHER_TYPE_LABEL[row.type] ?? row.type,
      [row.particulars, row.reference, row.narration].filter(Boolean).join(" - "),
      Number(row.debit) || "",
      Number(row.credit) || "",
      row.balance,
    ]);
    downloadText(
      `statement-${name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${from}-to-${to}.csv`,
      toCsv(
        ["Date", "Entry no.", "Type", "Particulars", "Debit", "Credit", "Balance"],
        [[from, "", "", "Opening balance", "", "", opening], ...lines],
      ),
      "text/csv",
    );
  };

  return (
    <div className="space-y-4">
      <Card className="print-hide grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[10rem_minmax(0,1fr)_10rem_10rem]">
        <div className="space-y-1">
          <Label htmlFor="statement-kind">Statement of</Label>
          <Select
            value={kind}
            onValueChange={(value) => onChange({ kind: value as LedgerKind, id: "" })}
          >
            <SelectTrigger id="statement-kind" className="h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {LEDGER_KINDS.map((option) => (
                <SelectItem key={option} value={option}>
                  {LEDGER_KIND_LABEL[option]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="statement-ledger">{LEDGER_KIND_LABEL[kind]}</Label>
          {kind === "party" ? (
            <PartyPicker
              parties={parties.data ?? []}
              value={id}
              onChange={(value) => onChange({ id: value })}
              label="Party"
              showSwitchedOff
            />
          ) : (
            <Select value={id} onValueChange={(value) => onChange({ id: value })}>
              <SelectTrigger id="statement-ledger" className="h-11">
                <SelectValue placeholder="Select" />
              </SelectTrigger>
              <SelectContent>
                {options.map((option) => (
                  <SelectItem key={option.id} value={option.id}>
                    {option.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="space-y-1">
          <Label htmlFor="statement-from">From</Label>
          <Input
            id="statement-from"
            type="date"
            className="h-11"
            value={from}
            max={to}
            onChange={(event) => event.target.value && onChange({ from: event.target.value })}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="statement-to">To</Label>
          <Input
            id="statement-to"
            type="date"
            className="h-11"
            value={to}
            min={from}
            onChange={(event) => event.target.value && onChange({ to: event.target.value })}
          />
        </div>
      </Card>

      {listError && (
        <Card className="p-4 text-sm text-destructive">
          Some lists could not be loaded: {listError.message}
        </Card>
      )}
      {id === "" && !listError && (
        <Card className="p-6 text-sm text-muted-foreground">
          Choose a {LEDGER_KIND_LABEL[kind].toLowerCase()} to see its statement.
        </Card>
      )}
      {id !== "" && from > to && (
        <Card className="p-4 text-sm text-destructive" role="alert">
          The From date is after the To date. Change one of them to see the statement.
        </Card>
      )}
      {statement.isError && (
        <Card className="p-4 text-sm text-destructive">
          The statement could not be loaded: {statement.error.message}
        </Card>
      )}
      {id !== "" && statement.isLoading && (
        <p className="text-sm text-muted-foreground">Loading…</p>
      )}

      {id !== "" && statement.isSuccess && (
        <Card className="p-4 print:border-0 print:p-0 print:shadow-none">
          <div className="mb-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold">{name || "Statement"}</h2>
              <p className="text-sm text-muted-foreground">
                {fmtDate(from)} to {fmtDate(to)} · Closing balance{" "}
                <span className="font-medium text-foreground">{withSide(closing)}</span>
                {kind === "party" && closingSide.side
                  ? closingSide.side === "Dr"
                    ? " (the party owes you)"
                    : " (you owe the party)"
                  : ""}
              </p>
            </div>
            <div className="print-hide flex flex-wrap gap-2">
              <Button variant="outline" onClick={download}>
                <Download className="h-4 w-4" /> CSV
              </Button>
              <Button onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print / Save as PDF
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 pr-3 font-medium">No.</th>
                  <th className="py-2 pr-3 font-medium">Particulars</th>
                  <th className="py-2 pr-3 text-right font-medium">Debit</th>
                  <th className="py-2 pr-3 text-right font-medium">Credit</th>
                  <th className="py-2 text-right font-medium">Balance</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                <tr className="border-b border-border">
                  <td className="py-2 pr-3">{fmtDate(from)}</td>
                  <td />
                  <td className="py-2 pr-3 font-medium">Opening balance</td>
                  <td />
                  <td />
                  <td className="py-2 text-right font-mono">{withSide(opening)}</td>
                </tr>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-border align-top">
                    <td className="py-2 pr-3 whitespace-nowrap">{fmtDate(row.date)}</td>
                    <td className="py-2 pr-3">{row.number}</td>
                    <td className="py-2 pr-3">
                      <div>
                        {row.particulars ?? "—"}{" "}
                        <span className="text-xs text-muted-foreground">
                          ({VOUCHER_TYPE_LABEL[row.type] ?? row.type})
                        </span>
                      </div>
                      {(row.reference || row.narration) && (
                        <div className="text-xs text-muted-foreground">
                          {[row.reference, row.narration].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono">{money(Number(row.debit))}</td>
                    <td className="py-2 pr-3 text-right font-mono">{money(Number(row.credit))}</td>
                    <td className="py-2 text-right font-mono">{withSide(row.balance)}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-4 text-center text-muted-foreground">
                      No entries between these dates.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="tabular-nums">
                <tr className="font-medium">
                  <td colSpan={3} className="py-2 pr-3">
                    Total and closing balance
                  </td>
                  <td className="py-2 pr-3 text-right font-mono">{fmtAmount(totalDebit, 2)}</td>
                  <td className="py-2 pr-3 text-right font-mono">{fmtAmount(totalCredit, 2)}</td>
                  <td className="py-2 text-right font-mono">{withSide(closing)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
