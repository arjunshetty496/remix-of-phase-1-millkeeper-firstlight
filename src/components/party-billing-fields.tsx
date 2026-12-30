import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import { isPartyOn, normalizeIfsc, partyTypesToSave } from "@/lib/party-types";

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
  contact_person: "",
  alt_phone: "",
  bank_account_holder: "",
  bank_name: "",
  bank_account_number: "",
  bank_ifsc: "",
  notes: "",
  is_active: true,
  /** Types besides the main one. */
  other_types: [] as string[],
};
export type PartyBilling = typeof EMPTY_PARTY_BILLING;

export const PARTY_BILLING_COLUMNS =
  "gstin, pan, state_name, state_code, pin_code, billing_address, shipping_address, fssai_number, email, whatsapp, opening_balance, opening_balance_side, contact_person, alt_phone, bank_account_holder, bank_name, bank_account_number, bank_ifsc, notes, is_active, categories";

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
    contact_person: row?.contact_person ?? "",
    alt_phone: row?.alt_phone ?? "",
    bank_account_holder: row?.bank_account_holder ?? "",
    bank_name: row?.bank_name ?? "",
    bank_account_number: row?.bank_account_number ?? "",
    bank_ifsc: row?.bank_ifsc ?? "",
    notes: row?.notes ?? "",
    is_active: isPartyOn(row ?? {}),
    other_types: (row?.categories ?? []).filter((type: string) => type !== row?.party_category),
  };
}

/** The same as the columns to save; throws when the GSTIN, PAN, IFSC or amount is not valid. */
export function partyBillingValues(form: PartyBilling, mainType: string) {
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
    contact_person: text(form.contact_person),
    alt_phone: text(form.alt_phone),
    bank_account_holder: text(form.bank_account_holder),
    bank_name: text(form.bank_name),
    bank_account_number: text(form.bank_account_number.replace(/\s/g, "")),
    bank_ifsc: normalizeIfsc(form.bank_ifsc),
    notes: text(form.notes),
    is_active: form.is_active,
    categories: partyTypesToSave(mainType, form.other_types),
  };
}

const NO_STATE = "none";

export function PartyBillingFields({
  idPrefix,
  value,
  onChange,
  mainType,
  types,
}: {
  idPrefix: string;
  /** The type chosen above; the others are ticked here. */
  mainType: string;
  types: ReadonlyArray<{ key: string; label: string }>;
  value: PartyBilling;
  onChange: (value: PartyBilling) => void;
}) {
  const { t } = useLanguage();
  const set = (changes: Partial<PartyBilling>) => onChange({ ...value, ...changes });
  const textField = (
    key:
      | "contact_person"
      | "alt_phone"
      | "bank_account_holder"
      | "bank_name"
      | "bank_account_number"
      | "bank_ifsc",
    label: string,
    options: { mode?: "tel" | "numeric"; placeholder?: string } = {},
  ) => (
    <div className="space-y-2">
      <Label htmlFor={`${idPrefix}-${key}`}>{t(label)}</Label>
      <Input
        id={`${idPrefix}-${key}`}
        inputMode={options.mode}
        placeholder={options.placeholder}
        value={value[key]}
        onChange={(event) => set({ [key]: event.target.value })}
      />
    </div>
  );
  return (
    <div className="space-y-4 border-t pt-4">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t("Also deals with us as")}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {types
            .filter((type) => type.key !== mainType)
            .map((type) => (
              <label key={type.key} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={value.other_types.includes(type.key)}
                  onCheckedChange={(checked) =>
                    set({
                      other_types:
                        checked === true
                          ? [...value.other_types, type.key]
                          : value.other_types.filter((key) => key !== type.key),
                    })
                  }
                />
                {t(type.label)}
              </label>
            ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {t("The party keeps one ledger and one balance.")}
        </p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        {textField("contact_person", "Contact person")}
        {textField("alt_phone", "Second phone", { mode: "tel" })}
      </div>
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
      <div className="text-sm font-semibold">{t("Bank details, for paying this party")}</div>
      <div className="grid gap-4 sm:grid-cols-2">
        {textField("bank_account_holder", "A/c holder's name")}
        {textField("bank_name", "Bank name")}
        {textField("bank_account_number", "A/c number", { mode: "numeric" })}
        {textField("bank_ifsc", "IFSC", { placeholder: "SBIN0001234" })}
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-notes`}>{t("Notes")}</Label>
        <Textarea
          id={`${idPrefix}-notes`}
          rows={2}
          value={value.notes}
          onChange={(event) => set({ notes: event.target.value })}
        />
      </div>
      <div className="flex items-start gap-3">
        <Switch
          id={`${idPrefix}-active`}
          checked={value.is_active}
          onCheckedChange={(is_active) => set({ is_active })}
        />
        <div>
          <Label htmlFor={`${idPrefix}-active`}>{t("In use")}</Label>
          <p className="text-xs text-muted-foreground">
            {t(
              "Switch off a party you no longer deal with. It leaves the lists you pick from; its ledger and balance stay.",
            )}
          </p>
        </div>
      </div>
    </div>
  );
}
