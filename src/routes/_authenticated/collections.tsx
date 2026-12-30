import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { loadedRows } from "@/lib/loaded-rows";
import { createInFlight } from "@/lib/in-flight";
import { useRoles, useSession } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { PartyPicker } from "@/components/party-picker";
import { ProofLink } from "@/components/proof-link";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fmtDate, fmtDateTime, inr } from "@/lib/format";
import { useLanguage } from "@/lib/language";
import {
  ACCOUNT_KIND_LABEL,
  ENTRY_STATUS_LABEL,
  MONEY_MODES,
  MONEY_MODE_LABEL,
  balanceAfterEntry,
  balanceSide,
  canConfirmEntries,
  proofExtension,
  entryNeedsApproval,
  modeForAccount,
  type AccountKind,
  type ApprovalRule,
  type MoneyDirection,
  type MoneyMode,
} from "@/lib/accounts";
import { useEntryApprovalDefault } from "@/lib/use-entry-approval";
import { PENDING_ENTRY_COUNT_KEY } from "@/lib/use-money-entries";
import { todayInIndia } from "@/lib/books";
import { fetchAllParties } from "@/lib/books-data";
import { refreshBooks } from "@/lib/books-refresh";

export const Route = createFileRoute("/_authenticated/collections")({
  head: () => ({ meta: [{ title: "Collections and Payments — Rice Mill Ops" }] }),
  component: CollectionsAndPayments,
});

const today = todayInIndia;
const ENTRIES_KEY = ["money-entries"] as const;
const ENTRY_COLUMNS =
  "id, voucher_number, voucher_date, voucher_type, status, narration, reference, proof_path, payment_mode, created_by, created_at, decided_by, decided_at, decision_note, ledger_lines(debit, credit, account_id, party_id, accounts(name), parties(name))";

type Entry = {
  id: string;
  number: number;
  date: string;
  direction: MoneyDirection;
  status: string;
  amount: number;
  party: string;
  account: string;
  mode: string | null;
  reference: string | null;
  notes: string | null;
  proof: string | null;
  createdBy: string | null;
  createdAt: string;
  decidedBy: string | null;
  decisionNote: string | null;
};

function toEntry(row: any): Entry {
  const lines: any[] = row.ledger_lines ?? [];
  const partyLine = lines.find((line) => line.party_id);
  const accountLine = lines.find((line) => line.account_id);
  return {
    id: row.id,
    number: row.voucher_number,
    date: row.voucher_date,
    direction: row.voucher_type === "receipt" ? "receive" : "pay",
    status: row.status,
    amount: Number(accountLine?.debit ?? 0) + Number(accountLine?.credit ?? 0),
    party: partyLine?.parties?.name ?? "—",
    account: accountLine?.accounts?.name ?? "—",
    mode: row.payment_mode,
    reference: row.reference,
    notes: row.narration,
    proof: row.proof_path,
    createdBy: row.created_by,
    createdAt: row.created_at,
    decidedBy: row.decided_by,
    decisionNote: row.decision_note,
  };
}

function useInvalidateMoney() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: PENDING_ENTRY_COUNT_KEY });
    refreshBooks(queryClient);
  };
}

function CollectionsAndPayments() {
  const { t } = useLanguage();
  const { user } = useSession();
  const { data: roles } = useRoles(user);
  const canConfirm = canConfirmEntries(roles);
  const [tab, setTab] = useState("new");

  const entries = useQuery({
    queryKey: ENTRIES_KEY,
    refetchInterval: 30000,
    queryFn: async () =>
      loadedRows(
        await supabase
          .from("ledger_vouchers")
          .select(ENTRY_COLUMNS)
          .in("voucher_type", ["receipt", "payment"])
          .order("created_at", { ascending: false })
          .order("id")
          .limit(200),
        "collections",
      ).map(toEntry),
  });
  // Everything still waiting, however many: the latest-200 list above must not hide any.
  const waiting = useQuery({
    queryKey: [...ENTRIES_KEY, "pending"],
    refetchInterval: 30000,
    queryFn: async () => {
      const out: Entry[] = [];
      for (;;) {
        const rows = loadedRows(
          await supabase
            .from("ledger_vouchers")
            .select(ENTRY_COLUMNS)
            .in("voucher_type", ["receipt", "payment"])
            .eq("status", "pending")
            .order("created_at", { ascending: false })
            .order("id")
            .range(out.length, out.length + 199),
          "collections",
        );
        out.push(...rows.map(toEntry));
        if (rows.length === 0) return out;
      }
    },
  });
  const people = useQuery({
    queryKey: ["profiles"],
    queryFn: async () =>
      loadedRows(await supabase.from("profiles").select("*").order("created_at"), "collections"),
  });
  const personName = (id: string | null) => {
    const person = (people.data ?? []).find((row: any) => row.id === id);
    return person ? person.full_name || person.username || person.email : "—";
  };

  const all = entries.data ?? [];
  const pending = waiting.data ?? [];
  const shownPending = canConfirm ? pending : pending.filter((e) => e.createdBy === user?.id);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Collections and Payments"
        description="Record money received from a party or paid to a party. Pick the party to see its balance first."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4 h-auto flex-wrap justify-start">
          <TabsTrigger value="new">{t("New entry")}</TabsTrigger>
          <TabsTrigger value="pending" className="gap-2">
            {t("Pending confirmation")}
            {shownPending.length > 0 && (
              <Badge variant="destructive" className="h-5 px-1.5">
                {shownPending.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="all">{t("All entries")}</TabsTrigger>
        </TabsList>

        {(entries.isError || waiting.isError) && (
          <Card className="mb-4 p-4 text-sm text-destructive" role="alert">
            {t("Entries could not be loaded. Try again.")}
          </Card>
        )}

        <TabsContent value="new">
          <NewEntryForm userId={user?.id ?? null} roles={roles ?? []} />
        </TabsContent>

        <TabsContent value="pending">
          {shownPending.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              {waiting.isLoading ? t("Loading…") : t("Nothing is waiting for approval.")}
            </Card>
          ) : (
            <div className="grid gap-3">
              {shownPending.map((entry) => (
                <EntryCard
                  key={entry.id}
                  entry={entry}
                  recordedBy={personName(entry.createdBy)}
                  decidedBy={personName(entry.decidedBy)}
                  canConfirm={canConfirm}
                  canCancel={canConfirm || entry.createdBy === user?.id}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="all">
          {all.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              {entries.isLoading ? t("Loading…") : t("No collections or payments yet.")}
            </Card>
          ) : (
            <div className="grid gap-3">
              {all.map((entry) => (
                <EntryCard
                  key={entry.id}
                  entry={entry}
                  recordedBy={personName(entry.createdBy)}
                  decidedBy={personName(entry.decidedBy)}
                  canConfirm={canConfirm}
                  canCancel={canConfirm || entry.createdBy === user?.id}
                />
              ))}
              {all.length === 200 && (
                <p className="text-center text-xs text-muted-foreground">
                  {t("Showing the latest 200 entries.")}
                </p>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function NewEntryForm({ userId, roles }: { userId: string | null; roles: string[] }) {
  const { t } = useLanguage();
  const invalidate = useInvalidateMoney();
  const inFlight = useRef(createInFlight()).current;
  const fileInput = useRef<HTMLInputElement>(null);
  const [direction, setDirection] = useState<MoneyDirection>("receive");
  const [partyId, setPartyId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(today());
  const [mode, setMode] = useState<MoneyMode>("cash");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [proof, setProof] = useState<File | null>(null);

  const parties = useQuery({
    queryKey: ["party-options"],
    // Read a page at a time so a long party list is never cut short.
    queryFn: fetchAllParties,
  });
  const accounts = useQuery({
    queryKey: ["accounts", "active"],
    queryFn: async () =>
      loadedRows(
        await supabase
          .from("accounts")
          .select("id, name, kind, holder_user_id")
          .eq("is_active", true)
          .order("name"),
        "collections",
      ),
  });
  // The party's own bank account, shown while paying it.
  const payTo = (parties.data ?? []).find(
    (party) => party.id === partyId && party.bank_account_number,
  );
  const partyBalance = useQuery({
    queryKey: ["party-balance", partyId],
    enabled: partyId !== "",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("party_balances")
        .select("balance")
        .eq("party_id", partyId)
        .maybeSingle();
      if (error) throw error;
      return Number(data?.balance ?? 0);
    },
  });
  const ownRule = useQuery({
    queryKey: ["user-entry-approval", userId],
    enabled: userId !== null,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_entry_approvals")
        .select("rule")
        .eq("user_id", userId ?? "")
        .maybeSingle();
      if (error) throw error;
      return (data?.rule ?? null) as ApprovalRule | null;
    },
  });
  const defaultRule = useEntryApprovalDefault();
  const waits = entryNeedsApproval({
    isOwner: roles.includes("owner"),
    userRule: ownRule.data,
    defaultRule: defaultRule.data,
  });

  const accountRows = accounts.data ?? [];
  // A collection boy starts on the cash account he holds.
  useEffect(() => {
    if (accountId || accountRows.length === 0) return;
    const own = accountRows.find((account: any) => account.holder_user_id === userId);
    const first = own ?? (accountRows.length === 1 ? accountRows[0] : null);
    if (first) {
      setAccountId(first.id);
      setMode(modeForAccount(first.kind));
    }
  }, [accountRows, accountId, userId]);

  const current = partyBalance.data;
  const now = balanceSide(current);
  const after = balanceSide(balanceAfterEntry(current, direction, amount));

  const save = useMutation({
    mutationFn: async () => {
      const value = Number(amount);
      if (!partyId) throw new Error(t("Select party"));
      if (!accountId) throw new Error(t("Select an account"));
      if (!Number.isFinite(value) || value <= 0) {
        throw new Error(t("Amount must be more than zero."));
      }
      let proofPath: string | null = null;
      if (proof) {
        const ext = proofExtension(proof);
        proofPath = `money-entries/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from("payment-proofs")
          .upload(proofPath, proof, {
            contentType: proof.type || "application/octet-stream",
            upsert: false,
          });
        if (uploadError) throw new Error(t("The proof photo could not be uploaded. Try again."));
      }
      const { data, error } = await supabase.rpc("record_money_entry", {
        p_direction: direction,
        p_party_id: partyId,
        p_account_id: accountId,
        p_amount: value,
        p_entry_date: date || today(),
        p_payment_mode: mode,
        p_reference: reference,
        p_notes: notes,
        p_proof_path: proofPath ?? undefined,
      });
      if (error) {
        // The entry was refused, so its photo is not kept.
        if (proofPath) await supabase.storage.from("payment-proofs").remove([proofPath]);
        throw error;
      }
      return data as { status: string; voucher_number: number };
    },
    onSuccess: (result) => {
      toast.success(
        result.status === "pending"
          ? t("Saved. It will update the balances after the accountant confirms it.")
          : t("Saved. The party and account balances are updated."),
      );
      setAmount("");
      setReference("");
      setNotes("");
      setProof(null);
      if (fileInput.current) fileInput.current.value = "";
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Card className="p-4 sm:p-6">
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void inFlight.run("save", () => save.mutateAsync().catch(() => undefined));
        }}
      >
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={t("Type of entry")}>
          <Button
            type="button"
            size="lg"
            variant={direction === "receive" ? "default" : "outline"}
            aria-pressed={direction === "receive"}
            onClick={() => setDirection("receive")}
            className="gap-2"
          >
            <ArrowDownLeft className="h-4 w-4 shrink-0" />
            {t("Receive Money")}
          </Button>
          <Button
            type="button"
            size="lg"
            variant={direction === "pay" ? "default" : "outline"}
            aria-pressed={direction === "pay"}
            onClick={() => setDirection("pay")}
            className="gap-2"
          >
            <ArrowUpRight className="h-4 w-4 shrink-0" />
            {t("Pay Money")}
          </Button>
        </div>

        <div className="space-y-2">
          <Label>{t("Party")}</Label>
          <PartyPicker
            parties={parties.data ?? []}
            value={partyId}
            onChange={setPartyId}
            label={t("Party")}
          />
          {parties.isError && (
            <p className="text-sm text-destructive" role="alert">
              {t("Parties could not be loaded. Try again.")}
            </p>
          )}
        </div>

        {partyId && (
          <div className="rounded-md border bg-muted/40 p-4" aria-live="polite">
            <div className="text-xs text-muted-foreground">{t("Current balance")}</div>
            {partyBalance.isError ? (
              <div className="text-sm text-destructive" role="alert">
                {t("Balance could not be loaded")}
              </div>
            ) : partyBalance.isLoading ? (
              <div className="text-sm text-muted-foreground">{t("Loading…")}</div>
            ) : (
              <>
                <div className="text-2xl font-bold tabular-nums">
                  {inr(now.amount)} {now.side}
                  <span className="ml-2 text-sm font-normal text-muted-foreground">
                    {t(now.meaning)}
                  </span>
                </div>
                {Number(amount) > 0 && (
                  <div className="mt-1 text-sm text-muted-foreground">
                    {t("After this entry")}:{" "}
                    <span className="font-semibold tabular-nums text-foreground">
                      {inr(after.amount)} {after.side}
                    </span>{" "}
                    · {t(after.meaning)}
                  </div>
                )}
              </>
            )}
            {direction === "pay" && payTo && (
              <div className="mt-3 border-t pt-3 text-sm">
                <div className="text-xs text-muted-foreground">{t("Pay into")}</div>
                <div className="font-medium">
                  {[payTo.bank_account_holder, payTo.bank_name].filter(Boolean).join(" · ")}
                </div>
                <div className="font-mono">
                  {payTo.bank_account_number}
                  {payTo.bank_ifsc ? ` · ${payTo.bank_ifsc}` : ""}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="entry-amount">
              {direction === "receive" ? t("Amount Received (₹)") : t("Amount Paid (₹)")}
            </Label>
            <Input
              id="entry-amount"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              className="h-11 text-lg"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>{direction === "receive" ? t("Received into") : t("Paid from")}</Label>
            <Select
              value={accountId}
              onValueChange={(id) => {
                setAccountId(id);
                setMode(modeForAccount(accountRows.find((a: any) => a.id === id)?.kind));
              }}
            >
              <SelectTrigger aria-label={t("Account")} className="h-11">
                <SelectValue placeholder={t("Select an account")} />
              </SelectTrigger>
              <SelectContent>
                {accountRows.map((account: any) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name} · {t(ACCOUNT_KIND_LABEL[account.kind as AccountKind])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {!accounts.isLoading && accountRows.length === 0 && (
              <p className="text-xs text-muted-foreground">
                {t("No accounts yet. Add them in Accounts & Ledgers first.")}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="entry-date">{t("Date")}</Label>
            <Input
              id="entry-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>{t("Payment Mode")}</Label>
            <Select value={mode} onValueChange={(value: MoneyMode) => setMode(value)}>
              <SelectTrigger aria-label={t("Payment Mode")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MONEY_MODES.map((value) => (
                  <SelectItem key={value} value={value}>
                    {t(MONEY_MODE_LABEL[value])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="entry-reference">{t("Reference / UTR / cheque number")}</Label>
            <Input
              id="entry-reference"
              value={reference}
              onChange={(event) => setReference(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="entry-proof">{t("Proof photo (optional)")}</Label>
            <Input
              id="entry-proof"
              ref={fileInput}
              type="file"
              accept="image/*,application/pdf"
              onChange={(event) => setProof(event.target.files?.[0] ?? null)}
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="entry-notes">{t("Notes")}</Label>
            <Textarea
              id="entry-notes"
              rows={2}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
        </div>

        <p className="text-sm text-muted-foreground">
          {waits
            ? t("Your entries wait for the accountant's approval before balances change.")
            : t("Your entries update the balances immediately.")}
        </p>
        <Button type="submit" size="lg" className="w-full" disabled={save.isPending}>
          {save.isPending
            ? t("Saving...")
            : direction === "receive"
              ? t("Save collection")
              : t("Save payment")}
        </Button>
      </form>
    </Card>
  );
}

function EntryCard({
  entry,
  recordedBy,
  decidedBy,
  canConfirm,
  canCancel,
}: {
  entry: Entry;
  recordedBy: string;
  decidedBy: string;
  canConfirm: boolean;
  canCancel: boolean;
}) {
  const { t } = useLanguage();
  const invalidate = useInvalidateMoney();
  const inFlight = useRef(createInFlight()).current;
  const [dialog, setDialog] = useState<"approve" | "reject" | "cancel" | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const decide = useMutation({
    mutationFn: async (action: "approve" | "reject" | "cancel") => {
      const corrected = Number(amount);
      if (action === "approve" && (!Number.isFinite(corrected) || corrected <= 0)) {
        throw new Error(t("Amount must be more than zero."));
      }
      if (action === "reject" && !note.trim()) {
        throw new Error(t("Write why the entry is rejected."));
      }
      if (action === "cancel" && entry.status === "posted" && !note.trim()) {
        throw new Error(t("Write why the entry is cancelled."));
      }
      const { error } = await supabase.rpc("decide_money_entry", {
        p_voucher_id: entry.id,
        p_action: action,
        p_note: note,
        ...(action === "approve" && corrected !== entry.amount ? { p_amount: corrected } : {}),
      });
      if (error) throw error;
      return action;
    },
    onSuccess: (action) => {
      toast.success(
        action === "approve"
          ? t("Confirmed. The balances are updated.")
          : action === "reject"
            ? t("Entry rejected.")
            : t("Entry cancelled."),
      );
      setDialog(null);
      setNote("");
      invalidate();
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const run = (action: "approve" | "reject" | "cancel") =>
    void inFlight.run("decide", () => decide.mutateAsync(action).catch(() => undefined));

  const pending = entry.status === "pending";
  return (
    <Card className="p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={entry.direction === "receive" ? "default" : "secondary"}>
              {entry.direction === "receive" ? t("Received") : t("Paid")}
            </Badge>
            <Badge variant={pending ? "destructive" : "outline"}>
              {t(ENTRY_STATUS_LABEL[entry.status] ?? entry.status)}
            </Badge>
            <span className="text-xs text-muted-foreground">#{entry.number}</span>
          </div>
          <div className="mt-2 truncate font-semibold">{entry.party}</div>
          <div className="text-sm text-muted-foreground">
            {fmtDate(entry.date)} · {entry.account}
            {entry.mode ? ` · ${t(MONEY_MODE_LABEL[entry.mode as MoneyMode] ?? entry.mode)}` : ""}
            {entry.reference ? ` · ${entry.reference}` : ""}
          </div>
          {entry.notes && <div className="mt-1 text-sm">{entry.notes}</div>}
          <div className="mt-1 text-xs text-muted-foreground">
            {t("Recorded by {name} on {time}", {
              name: recordedBy,
              time: fmtDateTime(entry.createdAt),
            })}
          </div>
          {entry.decidedBy && (
            <div className="text-xs text-muted-foreground">
              {t("{status} by {name}", {
                status: t(ENTRY_STATUS_LABEL[entry.status] ?? entry.status),
                name: decidedBy,
              })}
              {entry.decisionNote ? ` — ${entry.decisionNote}` : ""}
            </div>
          )}
          {entry.proof && <ProofLink value={`proof:${entry.proof}`} />}
        </div>
        <div className="shrink-0 text-right text-xl font-bold tabular-nums">
          {inr(entry.amount)}
        </div>
      </div>
      {pending && (canConfirm || canCancel) && (
        <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
          {canConfirm && (
            <>
              <Button
                size="sm"
                onClick={() => {
                  setAmount(String(entry.amount));
                  setNote("");
                  setDialog("approve");
                }}
              >
                {t("Confirm")}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setNote("");
                  setDialog("reject");
                }}
              >
                {t("Reject")}
              </Button>
            </>
          )}
          {canCancel && (
            <Button
              size="sm"
              variant="ghost"
              disabled={decide.isPending}
              onClick={() => {
                if (confirm(t("Cancel this entry? It will not change any balance."))) {
                  run("cancel");
                }
              }}
            >
              {t("Cancel entry")}
            </Button>
          )}
        </div>
      )}

      {entry.status === "posted" && canConfirm && (
        <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setNote("");
              setDialog("cancel");
            }}
          >
            {t("Cancel entry")}
          </Button>
        </div>
      )}

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {dialog === "approve"
                ? t("Confirm this entry")
                : dialog === "cancel"
                  ? t("Cancel this entry")
                  : t("Reject this entry")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {entry.direction === "receive"
                ? t("{amount} received from {party} into {account}.", {
                    amount: inr(entry.amount),
                    party: entry.party,
                    account: entry.account,
                  })
                : t("{amount} paid to {party} from {account}.", {
                    amount: inr(entry.amount),
                    party: entry.party,
                    account: entry.account,
                  })}
            </p>
            {dialog === "cancel" && (
              <p className="text-sm">
                {t("The entry will be taken out of every balance. This cannot be undone.")}
              </p>
            )}
            {dialog === "approve" && (
              <div className="space-y-2">
                <Label htmlFor={`confirm-amount-${entry.id}`}>{t("Amount (₹)")}</Label>
                <Input
                  id={`confirm-amount-${entry.id}`}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  {t("Change the amount here if the money counted is different.")}
                </p>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor={`decision-note-${entry.id}`}>
                {dialog === "approve" ? t("Note (optional)") : t("Reason")}
              </Label>
              <Textarea
                id={`decision-note-${entry.id}`}
                rows={2}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              {t("Back")}
            </Button>
            <Button
              variant={dialog === "approve" ? "default" : "destructive"}
              disabled={decide.isPending}
              onClick={() => dialog && run(dialog)}
            >
              {decide.isPending
                ? t("Saving...")
                : dialog === "approve"
                  ? t("Confirm and update balances")
                  : dialog === "cancel"
                    ? t("Cancel entry")
                    : t("Reject entry")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
