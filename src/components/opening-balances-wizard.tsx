import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  ACCOUNT_KINDS,
  ACCOUNT_KIND_LABEL,
  stateFromGstin,
  type AccountKind,
} from "@/lib/accounts";
import { todayInIndia } from "@/lib/books";
import { createInFlight } from "@/lib/in-flight";
import { INDIAN_STATES } from "@/lib/indian-states";
import { useLanguage } from "@/lib/language";
import {
  SETUP_PARTY_TYPES,
  SETUP_PRODUCTS,
  millSetupPayload,
  type SetupAccount,
  type SetupBusiness,
  type SetupParty,
} from "@/lib/mill-setup";

const NO_STATE = "none";

export type SavedBusiness = {
  business_name?: string | null;
  business_address?: string | null;
  business_place?: string | null;
  business_pincode?: string | null;
  business_gstin?: string | null;
  business_state_code?: string | null;
  business_phone?: string | null;
};

const businessFrom = (saved: SavedBusiness | null | undefined): SetupBusiness => ({
  name: saved?.business_name ?? "",
  address: saved?.business_address ?? "",
  place: saved?.business_place ?? "",
  pincode: saved?.business_pincode ?? "",
  gstin: saved?.business_gstin ?? "",
  stateCode: saved?.business_state_code ?? "",
  phone: saved?.business_phone ?? "",
});

/** The first-time set-up: everything typed here goes into the new books in one save. */
export function OpeningBalancesWizard({
  open,
  onOpenChange,
  saved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Business details already in Settings, shown as the starting values. */
  saved?: SavedBusiness | null;
}) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const inFlight = useRef(createInFlight()).current;
  const nextId = useRef(1);
  const newId = () => nextId.current++;

  const [date, setDate] = useState(todayInIndia());
  const [businessEdits, setBusinessEdits] = useState<Partial<SetupBusiness>>({});
  const [accountRows, setAccountRows] = useState<SetupAccount[] | null>(null);
  const [parties, setParties] = useState<SetupParty[]>([]);
  const [stock, setStock] = useState<Record<string, string>>({});

  const existing = useQuery({
    queryKey: ["accounts", "setup"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("accounts").select("name").order("name");
      if (error) throw new Error(error.message);
      return data.map((row) => row.name);
    },
  });
  const people = useQuery({
    queryKey: ["profiles", "setup"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email")
        .order("created_at");
      if (error) throw new Error(error.message);
      return data;
    },
  });

  const business = { ...businessFrom(saved), ...businessEdits };
  const setBusiness = (changes: Partial<SetupBusiness>) =>
    setBusinessEdits((current) => ({ ...current, ...changes }));
  // A mill with no account yet starts with one for cash.
  const accounts =
    accountRows ??
    (existing.isSuccess && existing.data.length === 0
      ? [{ id: 0, name: "Cash in hand", kind: "cash" as AccountKind, holderId: "", amount: "" }]
      : []);
  const changeAccount = (id: number, changes: Partial<SetupAccount>) =>
    setAccountRows(accounts.map((row) => (row.id === id ? { ...row, ...changes } : row)));
  const changeParty = (id: number, changes: Partial<SetupParty>) =>
    setParties((rows) => rows.map((row) => (row.id === id ? { ...row, ...changes } : row)));

  const save = useMutation({
    mutationFn: async () => {
      const payload = millSetupPayload({ date, business, accounts, parties, stock });
      const { error } = await supabase.rpc("save_mill_setup", { p_setup: payload });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success(t("Your mill is set up. The opening figures are in the books."));
      void queryClient.invalidateQueries();
      onOpenChange(false);
    },
    onError: (error: Error) => toast.error(t(error.message)),
  });

  const businessField = (key: keyof SetupBusiness, label: string, placeholder?: string) => (
    <div className="space-y-1">
      <Label htmlFor={`setup-${key}`}>{t(label)}</Label>
      <Input
        id={`setup-${key}`}
        value={business[key]}
        placeholder={placeholder}
        onChange={(event) => setBusiness({ [key]: event.target.value })}
      />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90vh] max-w-2xl overflow-y-auto"
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t("Welcome — Set Up Your Mill")}</DialogTitle>
          <DialogDescription>
            {t(
              "Enter how things stand on your starting date. This is saved once; afterwards change it in Accounts & Ledgers, Parties and Settings. Leave out anything that is zero.",
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <Card className="space-y-3 p-4">
            <div className="space-y-1">
              <Label htmlFor="setup-date">{t("These figures are for")}</Label>
              <Input
                id="setup-date"
                type="date"
                className="sm:w-56"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>
          </Card>

          <Card className="space-y-3 p-4">
            <div>
              <h3 className="text-sm font-semibold">{t("Business details")}</h3>
              <p className="text-xs text-muted-foreground">
                {t("Printed on your bills. Bank details for the bill are in Settings.")}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {businessField("name", "Business name")}
              {businessField("phone", "Contact numbers")}
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="setup-address">{t("Address")}</Label>
                <Textarea
                  id="setup-address"
                  rows={2}
                  value={business.address}
                  onChange={(event) => setBusiness({ address: event.target.value })}
                />
              </div>
              {businessField("place", "Town or city")}
              {businessField("pincode", "PIN code", "522001")}
              <div className="space-y-1">
                <Label htmlFor="setup-gstin">{t("GSTIN/UIN")}</Label>
                <Input
                  id="setup-gstin"
                  value={business.gstin}
                  placeholder="37ABCDE1234F1Z5"
                  onChange={(event) => {
                    const gstin = event.target.value.toUpperCase();
                    setBusiness({
                      gstin,
                      stateCode: stateFromGstin(gstin)?.code ?? business.stateCode,
                    });
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label>{t("State name and code")}</Label>
                <Select
                  value={business.stateCode || NO_STATE}
                  onValueChange={(code) =>
                    setBusiness({ stateCode: code === NO_STATE ? "" : code })
                  }
                >
                  <SelectTrigger aria-label={t("State name and code")}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_STATE}>{t("Choose a state")}</SelectItem>
                    {INDIAN_STATES.map((state) => (
                      <SelectItem key={state.code} value={state.code}>
                        {state.name} ({state.code})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </Card>

          <Card className="space-y-3 p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">
                  {t("Cash, bank, UPI and collection boys")}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {t("Each one becomes an account with its own ledger.")}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setAccountRows([
                    ...accounts,
                    { id: newId(), name: "", kind: "bank", holderId: "", amount: "" },
                  ])
                }
              >
                <Plus className="h-3 w-3" /> {t("Add account")}
              </Button>
            </div>
            {existing.isError && (
              <p className="text-sm text-destructive" role="alert">
                {t("Your accounts could not be loaded. Close this and try again.")}
              </p>
            )}
            {existing.isSuccess && existing.data.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {t("Already added: {names}", { names: existing.data.join(", ") })}
              </p>
            )}
            {accounts.map((row) => (
              <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_9rem]">
                  <Input
                    aria-label={t("Account name")}
                    placeholder={t("Account name")}
                    value={row.name}
                    onChange={(event) => changeAccount(row.id, { name: event.target.value })}
                  />
                  <Select
                    value={row.kind}
                    onValueChange={(kind: AccountKind) => changeAccount(row.id, { kind })}
                  >
                    <SelectTrigger aria-label={t("Type of account")}>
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
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    aria-label={t("Money in it (₹)")}
                    placeholder={t("Money in it (₹)")}
                    value={row.amount}
                    onChange={(event) => changeAccount(row.id, { amount: event.target.value })}
                  />
                  {row.kind === "collector" && (
                    <div className="sm:col-span-3">
                      <Select
                        value={row.holderId}
                        onValueChange={(holderId) => changeAccount(row.id, { holderId })}
                      >
                        <SelectTrigger aria-label={t("Who holds this cash")}>
                          <SelectValue placeholder={t("Who holds this cash")} />
                        </SelectTrigger>
                        <SelectContent>
                          {(people.data ?? []).map((person) => (
                            <SelectItem key={person.id} value={person.id}>
                              {person.full_name || person.email}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={t("Remove account")}
                  onClick={() => setAccountRows(accounts.filter((item) => item.id !== row.id))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </Card>

          <Card className="space-y-3 p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold">{t("Who owes you, and whom you owe")}</h3>
                <p className="text-xs text-muted-foreground">
                  {t("Each one becomes a party with this opening balance.")}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setParties((rows) => [
                    ...rows,
                    { id: newId(), name: "", category: "customer", amount: "", side: "dr" },
                  ])
                }
              >
                <Plus className="h-3 w-3" /> {t("Add party")}
              </Button>
            </div>
            {parties.map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-t border-border pt-3"
              >
                <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                  <Input
                    aria-label={t("Party Name")}
                    placeholder={t("Party Name")}
                    value={row.name}
                    onChange={(event) => changeParty(row.id, { name: event.target.value })}
                  />
                  <Select
                    value={row.category}
                    onValueChange={(category) =>
                      changeParty(row.id, {
                        category,
                        // Customers usually owe the mill; everyone else is usually owed.
                        side: category === "customer" ? "dr" : "cr",
                      })
                    }
                  >
                    <SelectTrigger aria-label={t("Party Category")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SETUP_PARTY_TYPES.map((type) => (
                        <SelectItem key={type.key} value={type.key}>
                          {t(type.label)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    aria-label={t("Amount (₹)")}
                    placeholder={t("Amount (₹)")}
                    value={row.amount}
                    onChange={(event) => changeParty(row.id, { amount: event.target.value })}
                  />
                  <Select
                    value={row.side}
                    onValueChange={(side: "dr" | "cr") => changeParty(row.id, { side })}
                  >
                    <SelectTrigger aria-label={t("Opening balance side")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dr">{t("They owe us")}</SelectItem>
                      <SelectItem value="cr">{t("We owe them")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={t("Remove party")}
                  onClick={() => setParties((rows) => rows.filter((item) => item.id !== row.id))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </Card>

          <Card className="space-y-3 p-4">
            <div>
              <h3 className="text-sm font-semibold">{t("Stock on hand (in tons)")}</h3>
              <p className="text-xs text-muted-foreground">
                {t(
                  "This sets the totals on the Dashboard and Inventory. It does not put grain into a silo or godown.",
                )}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {SETUP_PRODUCTS.map((product) => (
                <div key={product.key} className="space-y-1">
                  <Label htmlFor={`setup-stock-${product.key}`}>{t(product.label)}</Label>
                  <Input
                    id={`setup-stock-${product.key}`}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.001"
                    placeholder="0"
                    value={stock[product.key] ?? ""}
                    onChange={(event) =>
                      setStock((current) => ({ ...current, [product.key]: event.target.value }))
                    }
                  />
                </div>
              ))}
            </div>
          </Card>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("Skip for now")}
          </Button>
          <Button
            disabled={save.isPending || !existing.isSuccess}
            onClick={() =>
              void inFlight.run("mill-setup", () => save.mutateAsync().catch(() => undefined))
            }
          >
            {save.isPending ? t("Saving…") : t("Save & start")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
