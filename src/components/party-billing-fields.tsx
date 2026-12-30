import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLanguage } from "@/lib/language";
import { amountOrZero, normalizeGstin, normalizePan, stateFromGstin } from "@/lib/accounts";
import { INDIAN_STATES, stateByCode } from "@/lib/indian-states";

export const EMPTY_PARTY_BILLING = {
  gstin: "",
  pan: "",
  state_code: "",
  pin_code: "",
  billing_address: "",
  shipping_address: "",
  fssai_number: "",
  email: "",
  whatsapp: "",
  opening_balance: "",
  opening_balance_side: "dr",
};
export type PartyBilling = typeof EMPTY_PARTY_BILLING;

export const PARTY_BILLING_COLUMNS =
  "gstin, pan, state_name, state_code, pin_code, billing_address, shipping_address, fssai_number, email, whatsapp, opening_balance, opening_balance_side";

/** The billing part of a party as it sits in the form. */
export function partyBillingFromRow(row: any): PartyBilling {
  return {
    gstin: row?.gstin ?? "",
    pan: row?.pan ?? "",
    state_code: row?.state_code ?? "",
    pin_code: row?.pin_code ?? "",
    billing_address: row?.billing_address ?? "",
    shipping_address: row?.shipping_address ?? "",
    fssai_number: row?.fssai_number ?? "",
    email: row?.email ?? "",
    whatsapp: row?.whatsapp ?? "",
    opening_balance: Number(row?.opening_balance ?? 0) ? String(row.opening_balance) : "",
    opening_balance_side: row?.opening_balance_side === "cr" ? "cr" : "dr",
  };
}

/** The same as the columns to save; throws when the GSTIN, PAN or amount is not valid. */
export function partyBillingValues(form: PartyBilling) {
  const state = stateByCode(form.state_code);
  const text = (value: string) => value.trim() || null;
  return {
    gstin: normalizeGstin(form.gstin),
    pan: normalizePan(form.pan),
    state_name: state?.name ?? null,
    state_code: state?.code ?? null,
    pin_code: text(form.pin_code),
    billing_address: text(form.billing_address),
    shipping_address: text(form.shipping_address),
    fssai_number: text(form.fssai_number),
    email: text(form.email),
    whatsapp: text(form.whatsapp),
    opening_balance: amountOrZero(form.opening_balance),
    opening_balance_side: form.opening_balance_side === "cr" ? "cr" : "dr",
  };
}

const NO_STATE = "none";

export function PartyBillingFields({
  idPrefix,
  value,
  onChange,
}: {
  idPrefix: string;
  value: PartyBilling;
  onChange: (value: PartyBilling) => void;
}) {
  const { t } = useLanguage();
  const set = (changes: Partial<PartyBilling>) => onChange({ ...value, ...changes });
  return (
    <div className="space-y-4 border-t pt-4">
      <div className="text-sm font-semibold">{t("Billing and ledger details")}</div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-gstin`}>{t("GSTIN/UIN")}</Label>
          <Input
            id={`${idPrefix}-gstin`}
            value={value.gstin}
            placeholder="37ABCDE1234F1Z5"
            onChange={(event) => {
              const gstin = event.target.value.toUpperCase();
              set({ gstin, state_code: stateFromGstin(gstin)?.code ?? value.state_code });
            }}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-pan`}>{t("PAN")}</Label>
          <Input
            id={`${idPrefix}-pan`}
            value={value.pan}
            placeholder="ABCDE1234F"
            onChange={(event) => set({ pan: event.target.value.toUpperCase() })}
          />
        </div>
        <div className="space-y-2">
          <Label>{t("State name and code")}</Label>
          <Select
            value={value.state_code || NO_STATE}
            onValueChange={(code) => set({ state_code: code === NO_STATE ? "" : code })}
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
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-pin`}>{t("PIN code")}</Label>
          <Input
            id={`${idPrefix}-pin`}
            inputMode="numeric"
            maxLength={6}
            value={value.pin_code}
            onChange={(event) => set({ pin_code: event.target.value })}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor={`${idPrefix}-billing`}>{t("Billing address (Bill to)")}</Label>
          <Textarea
            id={`${idPrefix}-billing`}
            rows={2}
            value={value.billing_address}
            onChange={(event) => set({ billing_address: event.target.value })}
          />
        </div>
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor={`${idPrefix}-shipping`}>{t("Shipping address (Ship to)")}</Label>
          <Textarea
            id={`${idPrefix}-shipping`}
            rows={2}
            value={value.shipping_address}
            placeholder={t("Leave empty when it is the same as the billing address")}
            onChange={(event) => set({ shipping_address: event.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-whatsapp`}>{t("WhatsApp number")}</Label>
          <Input
            id={`${idPrefix}-whatsapp`}
            inputMode="tel"
            value={value.whatsapp}
            onChange={(event) => set({ whatsapp: event.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-email`}>{t("E-mail")}</Label>
          <Input
            id={`${idPrefix}-email`}
            type="email"
            value={value.email}
            onChange={(event) => set({ email: event.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-fssai`}>{t("FSSAI number")}</Label>
          <Input
            id={`${idPrefix}-fssai`}
            value={value.fssai_number}
            onChange={(event) => set({ fssai_number: event.target.value })}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-opening`}>{t("Opening balance (₹)")}</Label>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Input
              id={`${idPrefix}-opening`}
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0"
              value={value.opening_balance}
              onChange={(event) => set({ opening_balance: event.target.value })}
            />
            <Select
              value={value.opening_balance_side}
              onValueChange={(opening_balance_side) => set({ opening_balance_side })}
            >
              <SelectTrigger aria-label={t("Opening balance side")} className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="dr">{t("Dr — they owe us")}</SelectItem>
                <SelectItem value="cr">{t("Cr — we owe them")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
    </div>
  );
}
