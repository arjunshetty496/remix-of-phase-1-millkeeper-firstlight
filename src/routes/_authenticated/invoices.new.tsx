import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { InvoicePaper, type BillParty } from "@/components/invoice-paper";
import { PageHeader } from "@/components/page-header";
import { PartyPicker } from "@/components/party-picker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { todayInIndia } from "@/lib/books";
import { refreshBooks } from "@/lib/books-refresh";
import { tonToQtl } from "@/lib/format";
import { createInFlight } from "@/lib/in-flight";
import { INDIAN_STATES, stateByCode } from "@/lib/indian-states";
import {
  INVOICE_DETAIL_FIELDS,
  INVOICE_KINDS,
  INVOICE_KIND_LABEL,
  PRODUCT_ON_BILL,
  computeInvoice,
  type InvoiceDetailKey,
  type InvoiceKind,
} from "@/lib/invoice";

export const Route = createFileRoute("/_authenticated/invoices/new")({
  validateSearch: (search: Record<string, unknown>): { saleId?: string } => {
    const saleId = search["saleId"];
    return typeof saleId === "string" && saleId !== "" ? { saleId } : {};
  },
  head: () => ({ meta: [{ title: "New bill — Rice Mill Ops" }] }),
  component: NewBillPage,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STATE = "none";
const today = todayInIndia;

type PartyForm = {
  name: string;
  address: string;
  gstin: string;
  pan: string;
  state_code: string;
  phone: string;
  fssai_number: string;
};
const EMPTY_PARTY: PartyForm = {
  name: "",
  address: "",
  gstin: "",
  pan: "",
  state_code: "",
  phone: "",
  fssai_number: "",
};
type SellerForm = PartyForm & {
  email: string;
  bank_account_holder: string;
  bank_name: string;
  bank_account_number: string;
  bank_branch_ifsc: string;
  bank_swift: string;
  declaration: string;
};
const EMPTY_SELLER: SellerForm = {
  ...EMPTY_PARTY,
  email: "",
  bank_account_holder: "",
  bank_name: "",
  bank_account_number: "",
  bank_branch_ifsc: "",
  bank_swift: "",
  declaration: "",
};

type ItemForm = {
  id: number;
  description: string;
  hsn: string;
  bags: string;
  quantity: string;
  unit: string;
  rate: string;
  gst_rate: string;
};
const emptyItem = (id: number): ItemForm => ({
  id,
  description: "",
  hsn: "",
  bags: "",
  quantity: "",
  unit: "Qtl",
  rate: "",
  gst_rate: "0",
});

/** The typed details with the state's name filled in from its code. */
function withState<T extends PartyForm>(party: T) {
  const { state_code, ...rest } = party;
  const state = stateByCode(state_code);
  return { ...rest, state_code: state?.code ?? "", state_name: state?.name ?? "" };
}

function PartyFields({
  value,
  onChange,
  idPrefix,
}: {
  value: PartyForm;
  onChange: (patch: Partial<PartyForm>) => void;
  idPrefix: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor={`${idPrefix}-name`}>Name</Label>
        <Input
          id={`${idPrefix}-name`}
          value={value.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
      </div>
      <div className="space-y-1 sm:col-span-2">
        <Label htmlFor={`${idPrefix}-address`}>Address</Label>
        <Textarea
          id={`${idPrefix}-address`}
          rows={2}
          value={value.address}
          onChange={(e) => onChange({ address: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-gstin`}>GSTIN/UIN</Label>
        <Input
          id={`${idPrefix}-gstin`}
          value={value.gstin}
          onChange={(e) => onChange({ gstin: e.target.value.toUpperCase() })}
        />
      </div>
      <div className="space-y-1">
        <Label>State</Label>
        <Select
          value={value.state_code || NO_STATE}
          onValueChange={(code) => onChange({ state_code: code === NO_STATE ? "" : code })}
        >
          <SelectTrigger aria-label="State">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_STATE}>Not set</SelectItem>
            {INDIAN_STATES.map((state) => (
              <SelectItem key={state.code} value={state.code}>
                {state.code} — {state.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-phone`}>Contact</Label>
        <Input
          id={`${idPrefix}-phone`}
          value={value.phone}
          onChange={(e) => onChange({ phone: e.target.value })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-fssai`}>FSSAI No.</Label>
        <Input
          id={`${idPrefix}-fssai`}
          value={value.fssai_number}
          onChange={(e) => onChange({ fssai_number: e.target.value })}
        />
      </div>
    </div>
  );
}

function NewBillPage() {
  const { saleId } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const inFlight = useRef(createInFlight()).current;
  const nextItemId = useRef(2);

  const [kind, setKind] = useState<InvoiceKind>("bill_of_supply");
  const [date, setDate] = useState(today());
  const [partyId, setPartyId] = useState("");
  const [seller, setSeller] = useState<SellerForm>(EMPTY_SELLER);
  const [buyer, setBuyer] = useState<PartyForm>(EMPTY_PARTY);
  const [sameConsignee, setSameConsignee] = useState(true);
  const [consignee, setConsignee] = useState<PartyForm>(EMPTY_PARTY);
  const [details, setDetails] = useState<Partial<Record<InvoiceDetailKey, string>>>({});
  const [items, setItems] = useState<ItemForm[]>([emptyItem(1)]);
  const [remarks, setRemarks] = useState("");
  const [showSeller, setShowSeller] = useState(false);

  const settings = useQuery({
    queryKey: ["mill-settings", "invoice"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mill_settings")
        .select(
          "business_name, business_address, business_gstin, business_pan, business_state_code, business_phone, business_email, fssai_number, bank_account_holder, bank_name, bank_account_number, bank_branch_ifsc, bank_swift, invoice_declaration, invoice_prefix, invoice_next_number",
        )
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const parties = useQuery({
    queryKey: ["party-options", "billing"],
    queryFn: async () => {
      // Read a page at a time so a long party list is never cut short.
      const read = async (from: number) => {
        const { data, error } = await supabase
          .from("parties")
          .select(
            "id, name, phone, gstin, pan, state_code, billing_address, shipping_address, fssai_number, is_active",
          )
          .order("name")
          .order("id")
          .range(from, from + 999);
        if (error) throw error;
        return data ?? [];
      };
      const all = await read(0);
      for (;;) {
        const page = await read(all.length);
        if (page.length === 0) return all;
        all.push(...page);
      }
    },
  });
  const sale = useQuery({
    queryKey: ["sale-for-bill", saleId],
    enabled: saleId !== undefined,
    queryFn: async () => {
      if (!saleId || !UUID.test(saleId)) return null;
      const { data, error } = await supabase
        .from("sales")
        .select("id, sale_date, product, quantity_qtl, rate, truck_number, party_id")
        .eq("id", saleId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  // Settings fill the seller once; what is typed afterwards is kept.
  const sellerFilled = useRef(false);
  useEffect(() => {
    if (sellerFilled.current || !settings.isSuccess) return;
    sellerFilled.current = true;
    const s = settings.data;
    setSeller({
      name: s?.business_name ?? "",
      address: s?.business_address ?? "",
      gstin: s?.business_gstin ?? "",
      pan: s?.business_pan ?? "",
      state_code: s?.business_state_code ?? "",
      phone: s?.business_phone ?? "",
      fssai_number: s?.fssai_number ?? "",
      email: s?.business_email ?? "",
      bank_account_holder: s?.bank_account_holder ?? "",
      bank_name: s?.bank_name ?? "",
      bank_account_number: s?.bank_account_number ?? "",
      bank_branch_ifsc: s?.bank_branch_ifsc ?? "",
      bank_swift: s?.bank_swift ?? "",
      declaration: s?.invoice_declaration ?? "",
    });
    // A mill that has not set up its profile types the seller here.
    if (!s?.business_name) setShowSeller(true);
  }, [settings.isSuccess, settings.data]);

  const choosePartyRow = (id: string) => {
    setPartyId(id);
    const party = (parties.data ?? []).find((row) => row.id === id);
    if (!party) return;
    setBuyer({
      name: party.name ?? "",
      address: party.billing_address ?? "",
      gstin: party.gstin ?? "",
      pan: party.pan ?? "",
      state_code: party.state_code ?? "",
      phone: party.phone ?? "",
      fssai_number: party.fssai_number ?? "",
    });
    setConsignee({
      name: party.name ?? "",
      address: party.shipping_address || party.billing_address || "",
      gstin: party.gstin ?? "",
      pan: "",
      state_code: party.state_code ?? "",
      phone: party.phone ?? "",
      fssai_number: party.fssai_number ?? "",
    });
    // Set both ways, so an earlier buyer's delivery address is not left behind.
    setSameConsignee(!party.shipping_address || party.shipping_address === party.billing_address);
  };

  // A bill started from a sale takes its buyer, goods and truck once.
  const saleFilled = useRef(false);
  useEffect(() => {
    if (saleFilled.current || !sale.data || !parties.isSuccess) return;
    saleFilled.current = true;
    const s = sale.data;
    const onBill = PRODUCT_ON_BILL[s.product] ?? { description: s.product, hsn: "" };
    setDate(s.sale_date);
    setItems([
      {
        ...emptyItem(1),
        description: onBill.description,
        hsn: onBill.hsn,
        // Sales keep the weight in tons and the rate per quintal.
        quantity: String(tonToQtl(s.quantity_qtl)),
        rate: s.rate ? String(s.rate) : "",
      },
    ]);
    if (s.truck_number) setDetails((d) => ({ ...d, vehicle_no: s.truck_number ?? "" }));
    if (s.party_id) choosePartyRow(s.party_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sale.data, parties.isSuccess]);

  const sellerOut = withState(seller);
  const buyerOut = withState(buyer);
  const consigneeOut = sameConsignee ? buyerOut : withState(consignee);
  const totals = computeInvoice({
    kind,
    items,
    sellerStateCode: sellerOut.state_code,
    buyerStateCode: buyerOut.state_code,
  });
  const nextNumber = `${settings.data?.invoice_prefix ?? ""}${settings.data?.invoice_next_number ?? 1}`;

  const updateItem = (id: number, patch: Partial<ItemForm>) =>
    setItems((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const save = useMutation({
    mutationFn: async () => {
      if (!partyId) throw new Error("Select the buyer.");
      if (!seller.name.trim()) throw new Error("Enter the seller's name.");
      if (!buyer.name.trim()) throw new Error("Enter the buyer's name.");
      if (!sameConsignee && !consignee.name.trim()) throw new Error("Enter the consignee's name.");
      const { data, error } = await supabase.rpc("create_invoice", {
        p_party_id: partyId,
        p_invoice_date: date,
        p_kind: kind,
        p_items: items.map((item) => ({
          description: item.description,
          hsn: item.hsn,
          bags: item.bags,
          quantity: item.quantity,
          unit: item.unit,
          rate: item.rate,
          gst_rate: kind === "tax_invoice" ? item.gst_rate : "0",
        })),
        p_details: details,
        p_seller: sellerOut,
        p_buyer: buyerOut,
        p_consignee: consigneeOut,
        ...(remarks.trim() ? { p_remarks: remarks } : {}),
        ...(sale.data?.id ? { p_sale_id: sale.data.id } : {}),
      });
      if (error) throw new Error(error.message);
      const id =
        data !== null && typeof data === "object" && !Array.isArray(data) ? data["id"] : null;
      if (typeof id !== "string") throw new Error("The bill was not saved.");
      return id;
    },
    onSuccess: (id) => {
      toast.success("Bill saved and added to the buyer's ledger");
      refreshBooks(qc);
      void qc.invalidateQueries({ queryKey: ["mill-settings"] });
      void navigate({ to: "/invoices/$invoiceId", params: { invoiceId: id } });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save"),
  });

  const loadError = settings.error ?? parties.error ?? sale.error;

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <Link to="/invoices" className="text-sm text-primary hover:underline">
        ← Bills
      </Link>
      <PageHeader
        title="New bill"
        description="Everything below can be changed for this bill only. Settings and the party's saved details stay as they are."
      />
      {loadError && (
        <Card className="p-4 text-sm text-destructive">
          {loadError instanceof Error ? loadError.message : "Could not load. Try again."}
        </Card>
      )}

      <Card className="space-y-4 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label>Type of bill</Label>
            <Select value={kind} onValueChange={(value: InvoiceKind) => setKind(value)}>
              <SelectTrigger aria-label="Type of bill">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INVOICE_KINDS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {INVOICE_KIND_LABEL[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {kind === "bill_of_supply"
                ? "No GST is charged on this bill."
                : "GST is charged at each item's rate."}
            </p>
          </div>
          <div className="space-y-1">
            <Label htmlFor="bill-date">Dated</Label>
            <Input
              id="bill-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label>Invoice No.</Label>
            <div className="flex h-9 items-center rounded-md border border-border bg-muted/40 px-3 text-sm">
              {nextNumber}
            </div>
            <p className="text-xs text-muted-foreground">Given when the bill is saved.</p>
          </div>
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Seller</h2>
            <p className="truncate text-xs text-muted-foreground">
              {seller.name || "Not set — fill in below or in Settings"}
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => setShowSeller((open) => !open)}>
            {showSeller ? "Hide" : "Edit"}
          </Button>
        </div>
        {showSeller && (
          <div className="space-y-3">
            <PartyFields
              idPrefix="seller"
              value={seller}
              onChange={(patch) => setSeller((s) => ({ ...s, ...patch }))}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["pan", "PAN"],
                  ["email", "E-Mail"],
                  ["bank_account_holder", "A/c Holder's Name"],
                  ["bank_name", "Bank Name"],
                  ["bank_account_number", "A/c No."],
                  ["bank_branch_ifsc", "Branch & IFS Code"],
                  ["bank_swift", "SWIFT Code"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <Label htmlFor={`seller-${key}`}>{label}</Label>
                  <Input
                    id={`seller-${key}`}
                    value={seller[key]}
                    onChange={(e) => setSeller((s) => ({ ...s, [key]: e.target.value }))}
                  />
                </div>
              ))}
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="seller-declaration">Declaration</Label>
                <Textarea
                  id="seller-declaration"
                  rows={2}
                  value={seller.declaration}
                  onChange={(e) => setSeller((s) => ({ ...s, declaration: e.target.value }))}
                />
              </div>
            </div>
          </div>
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">Buyer (Bill to)</h2>
        <PartyPicker
          parties={parties.data ?? []}
          value={partyId}
          onChange={choosePartyRow}
          label="Buyer"
        />
        {partyId && (
          <PartyFields
            idPrefix="buyer"
            value={buyer}
            onChange={(patch) => setBuyer((b) => ({ ...b, ...patch }))}
          />
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">Consignee (Ship to)</h2>
        <label className="flex items-center gap-2 text-sm">
          <Checkbox
            checked={sameConsignee}
            onCheckedChange={(checked) => setSameConsignee(checked === true)}
          />
          Same as buyer
        </label>
        {!sameConsignee && (
          <PartyFields
            idPrefix="consignee"
            value={consignee}
            onChange={(patch) => setConsignee((c) => ({ ...c, ...patch }))}
          />
        )}
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">Goods</h2>
        {items.map((item, index) => (
          <div key={item.id} className="space-y-2 rounded-md border border-border p-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Item {index + 1}</span>
              {items.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove item ${index + 1}`}
                  onClick={() => setItems((rows) => rows.filter((row) => row.id !== item.id))}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </div>
            <div className="grid gap-2 sm:grid-cols-6">
              <div className="space-y-1 sm:col-span-4">
                <Label htmlFor={`item-${item.id}-description`}>Description of Goods</Label>
                <Input
                  id={`item-${item.id}-description`}
                  value={item.description}
                  onChange={(e) => updateItem(item.id, { description: e.target.value })}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor={`item-${item.id}-hsn`}>HSN/SAC</Label>
                <Input
                  id={`item-${item.id}-hsn`}
                  value={item.hsn}
                  onChange={(e) => updateItem(item.id, { hsn: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`item-${item.id}-bags`}>Bags</Label>
                <Input
                  id={`item-${item.id}-bags`}
                  type="number"
                  min="0"
                  inputMode="numeric"
                  value={item.bags}
                  onChange={(e) => updateItem(item.id, { bags: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`item-${item.id}-quantity`}>Quantity</Label>
                <Input
                  id={`item-${item.id}-quantity`}
                  type="number"
                  min="0"
                  step="0.001"
                  inputMode="decimal"
                  value={item.quantity}
                  onChange={(e) => updateItem(item.id, { quantity: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`item-${item.id}-unit`}>per</Label>
                <Input
                  id={`item-${item.id}-unit`}
                  value={item.unit}
                  onChange={(e) => updateItem(item.id, { unit: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor={`item-${item.id}-rate`}>Rate (₹)</Label>
                <Input
                  id={`item-${item.id}-rate`}
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={item.rate}
                  onChange={(e) => updateItem(item.id, { rate: e.target.value })}
                />
              </div>
              {kind === "tax_invoice" && (
                <div className="space-y-1">
                  <Label htmlFor={`item-${item.id}-gst`}>GST %</Label>
                  <Input
                    id={`item-${item.id}-gst`}
                    type="number"
                    min="0"
                    max="28"
                    step="0.01"
                    inputMode="decimal"
                    value={item.gst_rate}
                    onChange={(e) => updateItem(item.id, { gst_rate: e.target.value })}
                  />
                </div>
              )}
              <div className="space-y-1">
                <Label>Amount (₹)</Label>
                <div className="flex h-9 items-center justify-end rounded-md border border-border bg-muted/40 px-3 font-mono text-sm tabular-nums">
                  {(totals.lines[index]?.amount ?? 0).toLocaleString("en-IN", {
                    minimumFractionDigits: 2,
                  })}
                </div>
              </div>
            </div>
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const id = nextItemId.current;
            nextItemId.current += 1;
            setItems((rows) => [...rows, emptyItem(id)]);
          }}
        >
          <Plus className="h-4 w-4" /> Add item
        </Button>
      </Card>

      <Card className="space-y-3 p-4">
        <h2 className="text-sm font-semibold">Dispatch and reference details</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {INVOICE_DETAIL_FIELDS.map((field) => (
            <div key={field.key} className="space-y-1">
              <Label htmlFor={`detail-${field.key}`}>{field.label}</Label>
              <Input
                id={`detail-${field.key}`}
                value={details[field.key] ?? ""}
                onChange={(e) => setDetails((d) => ({ ...d, [field.key]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        <div className="space-y-1">
          <Label htmlFor="bill-remarks">Remarks</Label>
          <Textarea
            id="bill-remarks"
            rows={2}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
          />
        </div>
      </Card>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold">How the bill will print</h2>
        <div className="overflow-x-auto rounded-md border border-border bg-white p-3">
          <div className="min-w-[700px]">
            <InvoicePaper
              bill={{
                kind,
                number: nextNumber,
                date,
                seller: sellerOut as BillParty,
                buyer: buyerOut as BillParty,
                consignee: consigneeOut as BillParty,
                details,
                items: totals.lines.map((line, index) => ({
                  ...line,
                  unit: items[index]?.unit || "Qtl",
                })),
                taxable: totals.taxable,
                cgst: totals.cgst,
                sgst: totals.sgst,
                igst: totals.igst,
                roundOff: totals.roundOff,
                total: totals.total,
                remarks,
              }}
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0 text-sm">
          Total{" "}
          <span className="font-mono font-semibold tabular-nums">
            ₹ {totals.total.toLocaleString("en-IN")}
          </span>
        </div>
        <Button
          className="thumb-bar"
          disabled={save.isPending}
          onClick={() => inFlight.run("save-bill", () => save.mutateAsync().catch(() => undefined))}
        >
          {save.isPending ? "Saving..." : "Save bill"}
        </Button>
      </div>
    </div>
  );
}
