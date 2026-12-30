import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PartyPicker } from "@/components/party-picker";
import { Badge } from "@/components/ui/badge";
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
import { Textarea } from "@/components/ui/textarea";
import {
  BOOK_ENTRY_HELP,
  BOOK_ENTRY_KINDS,
  BOOK_ENTRY_LABEL,
  todayInIndia,
  type BookEntryKind,
} from "@/lib/books";
import { fetchAccounts, fetchAllParties, fetchHeads } from "@/lib/books-data";
import { refreshBooks } from "@/lib/books-refresh";
import { fmtAmount, fmtDate } from "@/lib/format";
import { createInFlight } from "@/lib/in-flight";
import { loadedRows } from "@/lib/loaded-rows";

const ENTRIES_KEY = ["book-entries"] as const;

function AccountSelect({
  id,
  label,
  value,
  onChange,
  accounts,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  accounts: Array<{ id: string; name: string }>;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-11">
          <SelectValue placeholder="Select account" />
        </SelectTrigger>
        <SelectContent>
          {accounts.map((account) => (
            <SelectItem key={account.id} value={account.id}>
              {account.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Contra, party-to-party settlement, notes, purchase bills and expenses: the form and the list. */
export function BookEntries({ canEnter }: { canEnter: boolean }) {
  const queryClient = useQueryClient();
  const inFlight = useRef(createInFlight()).current;
  const [kind, setKind] = useState<BookEntryKind>("contra");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayInIndia);
  const [accountId, setAccountId] = useState("");
  const [toAccountId, setToAccountId] = useState("");
  const [partyId, setPartyId] = useState("");
  const [toPartyId, setToPartyId] = useState("");
  const [headKey, setHeadKey] = useState("");
  const [expenseFrom, setExpenseFrom] = useState<"account" | "party">("account");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [cancelId, setCancelId] = useState("");
  const [reason, setReason] = useState("");

  const parties = useQuery({ queryKey: ["books", "parties"], queryFn: fetchAllParties });
  const accounts = useQuery({ queryKey: ["books", "accounts"], queryFn: fetchAccounts });
  const heads = useQuery({ queryKey: ["books", "heads"], queryFn: fetchHeads });
  const activeAccounts = (accounts.data ?? []).filter((account) => account.is_active);
  const headOptions = (heads.data ?? []).filter(
    (head) => kind !== "expense" || head.nature === "expense",
  );

  const entries = useQuery({
    queryKey: ENTRIES_KEY,
    queryFn: async () =>
      loadedRows(
        await supabase
          .from("ledger_vouchers")
          .select(
            "id, voucher_number, voucher_date, voucher_type, status, narration, reference, decision_note, ledger_lines(line_no, debit, credit, accounts(name), parties(name), ledger_heads(name))",
          )
          .in("voucher_type", [...BOOK_ENTRY_KINDS])
          .is("source_table", null)
          .order("created_at", { ascending: false })
          .order("id")
          .range(0, 99),
        "books",
      ),
  });

  // What each kind of entry must have picked before it can be saved.
  const paidFromAccount = kind === "expense" && expenseFrom === "account";
  const picked =
    kind === "contra"
      ? accountId !== "" && toAccountId !== "" && accountId !== toAccountId
      : kind === "party_settlement"
        ? partyId !== "" && toPartyId !== "" && partyId !== toPartyId
        : kind === "expense"
          ? headKey !== "" && (paidFromAccount ? accountId !== "" : partyId !== "")
          : partyId !== "";

  const refresh = () => {
    refreshBooks(queryClient);
  };

  const save = useMutation({
    mutationFn: async () => {
      const usesAccount = kind === "contra" || (kind === "expense" && expenseFrom === "account");
      const usesParty =
        kind !== "contra" && !(kind === "expense" && expenseFrom === "account");
      const { error } = await supabase.rpc("record_book_entry", {
        p_kind: kind,
        p_amount: Number(amount),
        p_entry_date: date,
        ...(usesAccount && accountId ? { p_account_id: accountId } : {}),
        ...(kind === "contra" && toAccountId ? { p_to_account_id: toAccountId } : {}),
        ...(usesParty && partyId ? { p_party_id: partyId } : {}),
        ...(kind === "party_settlement" && toPartyId ? { p_to_party_id: toPartyId } : {}),
        ...((kind === "expense" || kind === "debit_note" || kind === "credit_note") && headKey
          ? { p_head_key: headKey }
          : {}),
        ...(reference.trim() ? { p_reference: reference } : {}),
        ...(notes.trim() ? { p_notes: notes } : {}),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(`${BOOK_ENTRY_LABEL[kind]} saved`);
      setAmount("");
      setReference("");
      setNotes("");
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const cancel = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("cancel_book_entry", {
        p_voucher_id: cancelId,
        p_reason: reason,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Entry cancelled");
      setCancelId("");
      setReason("");
      refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const partyField = (label: string, value: string, onChange: (value: string) => void) => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <PartyPicker parties={parties.data ?? []} value={value} onChange={onChange} label={label} />
    </div>
  );
  const listError = parties.error ?? accounts.error ?? heads.error;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      {canEnter ? (
        <Card className="space-y-3 p-4">
          <div className="space-y-1">
            <Label htmlFor="book-entry-kind">Kind of entry</Label>
            <Select
              value={kind}
              onValueChange={(value) => {
                setKind(value as BookEntryKind);
                setHeadKey("");
              }}
            >
              <SelectTrigger id="book-entry-kind" className="h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BOOK_ENTRY_KINDS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {BOOK_ENTRY_LABEL[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs leading-5 text-muted-foreground">{BOOK_ENTRY_HELP[kind]}</p>
          </div>
          {listError && (
            <p className="text-sm text-destructive">
              Some lists could not be loaded: {listError.message}
            </p>
          )}

          {kind === "contra" && (
            <>
              <AccountSelect
                id="book-from-account"
                label="Money leaves"
                value={accountId}
                onChange={setAccountId}
                accounts={activeAccounts}
              />
              <AccountSelect
                id="book-to-account"
                label="Money goes into"
                value={toAccountId}
                onChange={setToAccountId}
                accounts={activeAccounts.filter((account) => account.id !== accountId)}
              />
            </>
          )}
          {kind === "party_settlement" && (
            <>
              {partyField("Party that paid", partyId, setPartyId)}
              {partyField("Party that was paid", toPartyId, setToPartyId)}
            </>
          )}
          {(kind === "debit_note" || kind === "credit_note") &&
            partyField("Party", partyId, setPartyId)}
          {kind === "purchase" && partyField("Bought from", partyId, setPartyId)}
          {(kind === "expense" || kind === "debit_note" || kind === "credit_note") && (
            <div className="space-y-1">
              <Label htmlFor="book-head">
                {kind === "expense" ? "Expense for" : "The note is for"}
              </Label>
              <Select value={headKey} onValueChange={setHeadKey}>
                <SelectTrigger id="book-head" className="h-11">
                  <SelectValue
                    placeholder={kind === "expense" ? "Select" : "Rate difference and rebates"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {headOptions.map((head) => (
                    <SelectItem key={head.key} value={head.key}>
                      {head.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {kind === "expense" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={expenseFrom === "account" ? "default" : "outline"}
                  onClick={() => setExpenseFrom("account")}
                >
                  Paid now
                </Button>
                <Button
                  type="button"
                  variant={expenseFrom === "party" ? "default" : "outline"}
                  onClick={() => setExpenseFrom("party")}
                >
                  Owed to a party
                </Button>
              </div>
              {expenseFrom === "account" ? (
                <AccountSelect
                  id="book-expense-account"
                  label="Paid from"
                  value={accountId}
                  onChange={setAccountId}
                  accounts={activeAccounts}
                />
              ) : (
                partyField("Owed to", partyId, setPartyId)
              )}
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="book-amount">Amount (₹)</Label>
              <Input
                id="book-amount"
                className="h-11"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="book-date">Date</Label>
              <Input
                id="book-date"
                type="date"
                className="h-11"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="book-reference">Reference or bill number</Label>
            <Input
              id="book-reference"
              className="h-11"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="book-notes">Notes</Label>
            <Textarea
              id="book-notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          <Button
            className="h-11 w-full"
            disabled={save.isPending || !(Number(amount) > 0) || !date || !picked}
            onClick={() => void inFlight.run("save-book-entry", () => save.mutateAsync().catch(() => undefined))}
          >
            {save.isPending ? "Saving…" : "Save entry"}
          </Button>
        </Card>
      ) : (
        <Card className="p-4 text-sm text-muted-foreground">
          Only the Owner or an accountant can make these entries. You can see the ones already
          made.
        </Card>
      )}

      <Card className="p-4">
        <h2 className="mb-2 text-lg font-semibold">Recent entries</h2>
        {entries.isError && (
          <p className="text-sm text-destructive">
            The entries could not be loaded: {entries.error.message}
          </p>
        )}
        {entries.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
        {entries.isSuccess && entries.data.length === 0 && (
          <p className="text-sm text-muted-foreground">No entries yet.</p>
        )}
        {entries.isSuccess && entries.data.length === 100 && (
          <p className="mb-2 text-xs text-muted-foreground">
            Showing the latest 100 entries. Older ones are in the Daybook and in each ledger's
            statement.
          </p>
        )}
        <div className="divide-y divide-border">
          {(entries.data ?? []).map((row: any) => {
            const lines: any[] = [...(row.ledger_lines ?? [])].sort(
              (a, b) => a.line_no - b.line_no,
            );
            const nameOf = (line: any) =>
              line?.accounts?.name ?? line?.parties?.name ?? line?.ledger_heads?.name ?? "—";
            const debit = lines.find((line) => Number(line.debit) > 0);
            const credit = lines.find((line) => Number(line.credit) > 0);
            const cancelled = row.status === "cancelled";
            return (
              <div key={row.id} className="py-3">
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">
                      {BOOK_ENTRY_LABEL[row.voucher_type as BookEntryKind] ?? row.voucher_type}{" "}
                      <span className="font-normal text-muted-foreground">
                        · No. {row.voucher_number} · {fmtDate(row.voucher_date)}
                      </span>
                    </div>
                    <div className="truncate text-sm">
                      {nameOf(credit)} → {nameOf(debit)}
                    </div>
                    {(row.reference || row.narration) && (
                      <div className="text-xs text-muted-foreground">
                        {[row.reference, row.narration].filter(Boolean).join(" · ")}
                      </div>
                    )}
                    {cancelled && row.decision_note && (
                      <div className="text-xs text-destructive">Cancelled: {row.decision_note}</div>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <div
                      className={`font-mono text-sm tabular-nums ${cancelled ? "line-through text-muted-foreground" : ""}`}
                    >
                      ₹ {fmtAmount(Number(debit?.debit ?? 0), 2)}
                    </div>
                    {cancelled ? (
                      <Badge variant="destructive">Cancelled</Badge>
                    ) : (
                      canEnter &&
                      cancelId !== row.id && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setCancelId(row.id);
                            setReason("");
                          }}
                        >
                          Cancel entry
                        </Button>
                      )
                    )}
                  </div>
                </div>
                {cancelId === row.id && (
                  <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                    <Input
                      aria-label="Reason for cancelling"
                      placeholder="Why is this entry cancelled?"
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                    />
                    <Button
                      variant="destructive"
                      disabled={cancel.isPending || reason.trim() === ""}
                      onClick={() =>
                        void inFlight.run("cancel-book-entry", () =>
                          cancel.mutateAsync().catch(() => undefined),
                        )
                      }
                    >
                      {cancel.isPending ? "Cancelling…" : "Cancel entry"}
                    </Button>
                    <Button variant="outline" onClick={() => setCancelId("")}>
                      Keep
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
