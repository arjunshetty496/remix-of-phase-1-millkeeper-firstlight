import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Pencil, Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { currentUserId } from "@/lib/db";
import { loadedRows } from "@/lib/loaded-rows";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fmtDate, inr } from "@/lib/format";
import { useLanguage } from "@/lib/language";
import {
  ACCOUNT_KINDS,
  ACCOUNT_KIND_LABEL,
  amountOrZero,
  withRunningBalance,
  type AccountKind,
} from "@/lib/accounts";

export const Route = createFileRoute("/_authenticated/accounts")({
  head: () => ({ meta: [{ title: "Accounts & Ledgers — Rice Mill Ops" }] }),
  component: AccountsPage,
});

import { todayInIndia } from "@/lib/books";

const NO_HOLDER = "none";
const today = todayInIndia;

type AccountForm = {
  id: string | null;
  name: string;
  kind: AccountKind;
  bank_name: string;
  account_number: string;
  ifsc: string;
  account_holder: string;
  holder_user_id: string;
  opening_balance: string;
  opening_date: string;
  is_active: boolean;
  notes: string;
};

const emptyForm = (): AccountForm => ({
  id: null,
  name: "",
  kind: "cash",
  bank_name: "",
  account_number: "",
  ifsc: "",
  account_holder: "",
  holder_user_id: NO_HOLDER,
  opening_balance: "",
  opening_date: today(),
  is_active: true,
  notes: "",
});

const VOUCHER_LABEL: Record<string, string> = {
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

function AccountsPage() {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<AccountForm | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const accounts = useQuery({
    queryKey: ["accounts"],
    queryFn: async () =>
      loadedRows(await supabase.from("accounts").select("*").order("name"), "accounts"),
  });
  const balances = useQuery({
    queryKey: ["account-balances"],
    queryFn: async () =>
      loadedRows(
        await supabase.from("account_balances").select("account_id, total_in, total_out, balance"),
        "accounts",
      ),
  });
  const people = useQuery({
    queryKey: ["profiles"],
    queryFn: async () =>
      loadedRows(await supabase.from("profiles").select("*").order("created_at"), "accounts"),
  });

  const balanceOf = (id: string) =>
    (balances.data ?? []).find((row: any) => row.account_id === id) ?? null;
  const personName = (id: string | null) => {
    const person = (people.data ?? []).find((row: any) => row.id === id);
    return person ? person.full_name || person.username || person.email : null;
  };
  const rows = accounts.data ?? [];
  const total = rows
    .filter((account: any) => account.is_active)
    .reduce((sum: number, account: any) => sum + Number(balanceOf(account.id)?.balance ?? 0), 0);
  const selected = rows.find((account: any) => account.id === selectedId) ?? null;

  const save = useMutation({
    mutationFn: async (input: AccountForm) => {
      const name = input.name.trim();
      if (!name) throw new Error(t("Account name required"));
      if (input.kind === "collector" && input.holder_user_id === NO_HOLDER) {
        throw new Error(t("Choose the person who holds this cash"));
      }
      const isBank = input.kind === "bank" || input.kind === "upi";
      const values = {
        name,
        kind: input.kind,
        bank_name: isBank ? input.bank_name.trim() || null : null,
        account_number: isBank ? input.account_number.trim() || null : null,
        ifsc: isBank ? input.ifsc.trim().toUpperCase() || null : null,
        account_holder: isBank ? input.account_holder.trim() || null : null,
        holder_user_id:
          input.kind === "collector" && input.holder_user_id !== NO_HOLDER
            ? input.holder_user_id
            : null,
        opening_balance: amountOrZero(input.opening_balance),
        opening_date: input.opening_date || today(),
        is_active: input.is_active,
        notes: input.notes.trim() || null,
        updated_at: new Date().toISOString(),
      };
      const result = input.id
        ? await supabase.from("accounts").update(values).eq("id", input.id).select("id")
        : await supabase
            .from("accounts")
            .insert({ ...values, created_by: await currentUserId() })
            .select("id");
      if (result.error) {
        if (result.error.code === "23505") {
          throw new Error(t("An account with this name already exists"));
        }
        throw result.error;
      }
      if (!result.data || result.data.length === 0) throw new Error(t("Account was not saved"));
    },
    onSuccess: () => {
      toast.success(t("Account saved"));
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["account-balances"] });
      setForm(null);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Accounts & Ledgers"
        description="Your own cash, bank, UPI and collection boy accounts. Each has an opening balance and its own ledger."
        actions={
          <Button onClick={() => setForm(emptyForm())} className="gap-2">
            <Plus className="h-4 w-4" />
            {t("Add account")}
          </Button>
        }
      />

      {(accounts.isError || balances.isError) && (
        <Card className="mb-4 p-4 text-sm text-destructive" role="alert">
          {t("Accounts could not be loaded. Try again.")}
        </Card>
      )}

      <Card className="mb-4 grid gap-1 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0 text-sm text-muted-foreground">{t("Total in active accounts")}</div>
        <div className="text-2xl font-bold tabular-nums">{inr(total)}</div>
      </Card>

      {accounts.isLoading ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">{t("Loading…")}</Card>
      ) : rows.length === 0 && !accounts.isError ? (
        <Card className="p-8 text-center">
          <div className="font-semibold">{t("No accounts yet")}</div>
          <p className="mt-1 text-sm text-muted-foreground">
            {t(
              "Add your cash in hand, each bank account and a cash account for each collection boy, with the balance each one starts with.",
            )}
          </p>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((account: any) => {
            const balance = balanceOf(account.id);
            const holder = personName(account.holder_user_id);
            return (
              <Card
                key={account.id}
                className={`p-4 ${selectedId === account.id ? "border-primary" : ""}`}
              >
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{account.name}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      <Badge variant="secondary">
                        {t(ACCOUNT_KIND_LABEL[account.kind as AccountKind] ?? account.kind)}
                      </Badge>
                      {!account.is_active && <Badge variant="outline">{t("Not in use")}</Badge>}
                    </div>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="shrink-0"
                    aria-label={t("Edit {name}", { name: account.name })}
                    onClick={() =>
                      setForm({
                        id: account.id,
                        name: account.name,
                        kind: account.kind,
                        bank_name: account.bank_name ?? "",
                        account_number: account.account_number ?? "",
                        ifsc: account.ifsc ?? "",
                        account_holder: account.account_holder ?? "",
                        holder_user_id: account.holder_user_id ?? NO_HOLDER,
                        opening_balance: String(account.opening_balance ?? ""),
                        opening_date: account.opening_date ?? today(),
                        is_active: account.is_active,
                        notes: account.notes ?? "",
                      })
                    }
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                </div>
                {(account.bank_name || account.account_number || holder) && (
                  <div className="mt-2 truncate text-xs text-muted-foreground">
                    {holder ??
                      [account.bank_name, account.account_number].filter(Boolean).join(" · ")}
                  </div>
                )}
                <div className="mt-3 text-2xl font-bold tabular-nums">
                  {inr(balance?.balance ?? account.opening_balance)}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {t("Opening {opening} · In {in} · Out {out}", {
                    opening: inr(account.opening_balance),
                    in: inr(balance?.total_in ?? 0),
                    out: inr(balance?.total_out ?? 0),
                  })}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 w-full"
                  onClick={() => setSelectedId(selectedId === account.id ? null : account.id)}
                >
                  {selectedId === account.id ? t("Hide ledger") : t("View ledger")}
                </Button>
              </Card>
            );
          })}
        </div>
      )}

      {selected && <AccountLedger account={selected} />}

      <Dialog open={form !== null} onOpenChange={(open) => !open && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{form?.id ? t("Edit account") : t("Add account")}</DialogTitle>
          </DialogHeader>
          {form && (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                save.mutate(form);
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="account-name">{t("Account name")}</Label>
                  <Input
                    id="account-name"
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    placeholder={t("e.g. Cash in Hand, Union Bank CC A/c")}
                    maxLength={80}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t("Type")}</Label>
                  <Select
                    value={form.kind}
                    onValueChange={(kind: AccountKind) => setForm({ ...form, kind })}
                  >
                    <SelectTrigger aria-label={t("Type")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ACCOUNT_KINDS.map((kind) => (
                        <SelectItem key={kind} value={kind}>
                          {t(ACCOUNT_KIND_LABEL[kind])}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {(form.kind === "bank" || form.kind === "upi") && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="account-bank">{t("Bank name")}</Label>
                      <Input
                        id="account-bank"
                        value={form.bank_name}
                        onChange={(event) => setForm({ ...form, bank_name: event.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="account-number">{t("Account number / UPI ID")}</Label>
                      <Input
                        id="account-number"
                        value={form.account_number}
                        onChange={(event) =>
                          setForm({ ...form, account_number: event.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="account-ifsc">{t("Branch & IFSC")}</Label>
                      <Input
                        id="account-ifsc"
                        value={form.ifsc}
                        onChange={(event) => setForm({ ...form, ifsc: event.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="account-holder">{t("Account holder")}</Label>
                      <Input
                        id="account-holder"
                        value={form.account_holder}
                        onChange={(event) =>
                          setForm({ ...form, account_holder: event.target.value })
                        }
                      />
                    </div>
                  </>
                )}
                {form.kind === "collector" && (
                  <div className="space-y-2 sm:col-span-2">
                    <Label>{t("Held by")}</Label>
                    <Select
                      value={form.holder_user_id}
                      onValueChange={(holder_user_id) => setForm({ ...form, holder_user_id })}
                    >
                      <SelectTrigger aria-label={t("Held by")}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_HOLDER}>{t("Choose a person")}</SelectItem>
                        {(people.data ?? []).map((person: any) => (
                          <SelectItem key={person.id} value={person.id}>
                            {person.full_name || person.username || person.email}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {t("Money this person collects or pays in cash is kept in this account.")}
                    </p>
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="account-opening">{t("Opening balance (₹)")}</Label>
                  <Input
                    id="account-opening"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={form.opening_balance}
                    onChange={(event) => setForm({ ...form, opening_balance: event.target.value })}
                    placeholder="0"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="account-opening-date">{t("Opening balance as on")}</Label>
                  <Input
                    id="account-opening-date"
                    type="date"
                    value={form.opening_date}
                    onChange={(event) => setForm({ ...form, opening_date: event.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="account-notes">{t("Notes")}</Label>
                  <Textarea
                    id="account-notes"
                    rows={2}
                    value={form.notes}
                    onChange={(event) => setForm({ ...form, notes: event.target.value })}
                  />
                </div>
                {form.id && (
                  <div className="flex items-center gap-3 sm:col-span-2">
                    <Switch
                      id="account-active"
                      checked={form.is_active}
                      onCheckedChange={(is_active) => setForm({ ...form, is_active })}
                    />
                    <Label htmlFor="account-active">{t("In use")}</Label>
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setForm(null)}>
                  {t("Cancel")}
                </Button>
                <Button type="submit" disabled={save.isPending}>
                  {save.isPending ? t("Saving...") : t("Save account")}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AccountLedger({ account }: { account: any }) {
  const { t } = useLanguage();
  const lines = useQuery({
    queryKey: ["account-ledger", account.id],
    queryFn: async () => {
      const rows = loadedRows(
        await supabase
          .from("ledger_lines")
          .select(
            "id, debit, credit, note, ledger_vouchers!inner(voucher_number, voucher_date, voucher_type, narration, reference, status)",
          )
          .eq("account_id", account.id)
          .eq("ledger_vouchers.status", "posted"),
        "accounts",
      );
      return rows.sort(
        (a: any, b: any) =>
          String(a.ledger_vouchers.voucher_date).localeCompare(
            String(b.ledger_vouchers.voucher_date),
          ) || Number(a.ledger_vouchers.voucher_number) - Number(b.ledger_vouchers.voucher_number),
      );
    },
  });
  const opening = Number(account.opening_balance ?? 0);
  const rows = withRunningBalance(opening, lines.data ?? []);
  const closing = rows.length > 0 ? rows[rows.length - 1].balance : opening;

  return (
    <Card className="mt-4">
      <div className="grid gap-1 border-b p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0">
          <div className="truncate font-semibold">
            {t("Ledger — {name}", { name: account.name })}
          </div>
          <div className="text-xs text-muted-foreground">
            {t("Money in is shown under Debit, money out under Credit.")}
          </div>
        </div>
        <div className="text-sm">
          {t("Closing balance")}: <span className="font-bold tabular-nums">{inr(closing)}</span>
        </div>
      </div>
      {lines.isError ? (
        <p className="p-4 text-sm text-destructive" role="alert">
          {t("This ledger could not be loaded. Try again.")}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("Date")}</TableHead>
                <TableHead>{t("Voucher")}</TableHead>
                <TableHead>{t("Particulars")}</TableHead>
                <TableHead className="text-right">{t("Debit (₹)")}</TableHead>
                <TableHead className="text-right">{t("Credit (₹)")}</TableHead>
                <TableHead className="text-right">{t("Balance (₹)")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>{fmtDate(account.opening_date)}</TableCell>
                <TableCell>—</TableCell>
                <TableCell className="font-medium">{t("Opening balance")}</TableCell>
                <TableCell className="text-right tabular-nums">—</TableCell>
                <TableCell className="text-right tabular-nums">—</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {inr(opening)}
                </TableCell>
              </TableRow>
              {rows.map((row: any) => (
                <TableRow key={row.id}>
                  <TableCell>{fmtDate(row.ledger_vouchers.voucher_date)}</TableCell>
                  <TableCell>
                    {t(
                      VOUCHER_LABEL[row.ledger_vouchers.voucher_type] ??
                        row.ledger_vouchers.voucher_type,
                    )}{" "}
                    #{row.ledger_vouchers.voucher_number}
                  </TableCell>
                  <TableCell>
                    {row.note || row.ledger_vouchers.narration || "—"}
                    {row.ledger_vouchers.reference && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {row.ledger_vouchers.reference}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {Number(row.debit) > 0 ? inr(row.debit) : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {Number(row.credit) > 0 ? inr(row.credit) : "—"}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {inr(row.balance)}
                  </TableCell>
                </TableRow>
              ))}
              {lines.isLoading && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    {t("Loading…")}
                  </TableCell>
                </TableRow>
              )}
              {!lines.isLoading && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground">
                    {t("No entries yet after the opening balance.")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );
}
