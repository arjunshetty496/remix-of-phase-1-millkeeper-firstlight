import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useRoles, useSession } from "@/lib/auth";
import { useLanguage } from "@/lib/language";
import {
  APPROVAL_RULES,
  APPROVAL_RULE_LABEL,
  isPincode,
  normalizeGstin,
  normalizePan,
  stateFromGstin,
  type ApprovalRule,
} from "@/lib/accounts";
import { INDIAN_STATES, stateByCode } from "@/lib/indian-states";
import { ENTRY_APPROVAL_DEFAULT_KEY, useEntryApprovalDefault } from "@/lib/use-entry-approval";

const PROFILE_COLUMNS =
  "business_name, business_address, business_place, business_pincode, business_gstin, business_pan, business_state_name, business_state_code, business_phone, business_email, fssai_number, fssai_valid_till, bank_account_holder, bank_name, bank_account_number, bank_branch_ifsc, bank_swift, invoice_declaration, invoice_prefix, invoice_next_number";

const EMPTY = {
  business_name: "",
  business_address: "",
  business_place: "",
  business_pincode: "",
  business_gstin: "",
  business_pan: "",
  business_state_code: "",
  business_phone: "",
  business_email: "",
  fssai_number: "",
  fssai_valid_till: "",
  bank_account_holder: "",
  bank_name: "",
  bank_account_number: "",
  bank_branch_ifsc: "",
  bank_swift: "",
  invoice_declaration: "",
  invoice_prefix: "",
  invoice_next_number: "1",
};
type ProfileForm = typeof EMPTY;

const NO_STATE = "none";
export const BUSINESS_PROFILE_KEY = ["mill-settings-business-profile"] as const;

function useIsOwner() {
  const { user } = useSession();
  const { data: roles } = useRoles(user);
  return (roles ?? []).includes("owner");
}

async function saveSettings(changes: Record<string, unknown>) {
  const { data, error } = await supabase
    .from("mill_settings")
    .upsert({ id: 1, ...changes } as never, { onConflict: "id" })
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) throw new Error("Settings were not saved");
}

/** The mill's own details as they print on a Bill of Supply or Tax Invoice. */
export function BusinessProfileCard() {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const isOwner = useIsOwner();
  const [form, setForm] = useState<ProfileForm>(EMPTY);

  const profile = useQuery({
    queryKey: BUSINESS_PROFILE_KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mill_settings")
        .select(PROFILE_COLUMNS)
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    const saved = profile.data;
    if (!saved) return;
    setForm({
      business_name: saved.business_name ?? "",
      business_address: saved.business_address ?? "",
      business_place: saved.business_place ?? "",
      business_pincode: saved.business_pincode ?? "",
      business_gstin: saved.business_gstin ?? "",
      business_pan: saved.business_pan ?? "",
      business_state_code: saved.business_state_code ?? "",
      business_phone: saved.business_phone ?? "",
      business_email: saved.business_email ?? "",
      fssai_number: saved.fssai_number ?? "",
      fssai_valid_till: saved.fssai_valid_till ?? "",
      bank_account_holder: saved.bank_account_holder ?? "",
      bank_name: saved.bank_name ?? "",
      bank_account_number: saved.bank_account_number ?? "",
      bank_branch_ifsc: saved.bank_branch_ifsc ?? "",
      bank_swift: saved.bank_swift ?? "",
      invoice_declaration: saved.invoice_declaration ?? "",
      invoice_prefix: saved.invoice_prefix ?? "",
      invoice_next_number: String(saved.invoice_next_number ?? 1),
    });
  }, [profile.data]);

  const save = useMutation({
    mutationFn: async () => {
      const nextNumber = Number(form.invoice_next_number);
      if (!Number.isInteger(nextNumber) || nextNumber < 1) {
        throw new Error(t("Next invoice number must be 1 or more"));
      }
      const pincode = form.business_pincode.replace(/\s/g, "");
      if (pincode && !isPincode(pincode)) throw new Error(t("PIN code must be 6 digits"));
      const state = stateByCode(form.business_state_code);
      const text = (value: string) => value.trim() || null;
      await saveSettings({
        business_name: text(form.business_name),
        business_address: text(form.business_address),
        business_place: text(form.business_place),
        business_pincode: text(pincode),
        business_gstin: normalizeGstin(form.business_gstin),
        business_pan: normalizePan(form.business_pan),
        business_state_name: state?.name ?? null,
        business_state_code: state?.code ?? null,
        business_phone: text(form.business_phone),
        business_email: text(form.business_email),
        fssai_number: text(form.fssai_number),
        fssai_valid_till: form.fssai_valid_till || null,
        bank_account_holder: text(form.bank_account_holder),
        bank_name: text(form.bank_name),
        bank_account_number: text(form.bank_account_number),
        bank_branch_ifsc: text(form.bank_branch_ifsc),
        bank_swift: text(form.bank_swift),
        invoice_declaration: text(form.invoice_declaration),
        invoice_prefix: text(form.invoice_prefix),
        invoice_next_number: nextNumber,
      });
    },
    onSuccess: () => {
      toast.success(t("Business profile saved"));
      void queryClient.invalidateQueries({ queryKey: BUSINESS_PROFILE_KEY });
      void queryClient.invalidateQueries({ queryKey: ["mill-settings"] });
    },
    onError: (error: Error) => toast.error(t(error.message)),
  });

  const field = (
    key: keyof ProfileForm,
    label: string,
    options: { type?: string; placeholder?: string; wide?: boolean } = {},
  ) => (
    <div className={`space-y-2 ${options.wide ? "sm:col-span-2" : ""}`}>
      <Label htmlFor={`business-${key}`}>{t(label)}</Label>
      <Input
        id={`business-${key}`}
        type={options.type ?? "text"}
        value={form[key]}
        placeholder={options.placeholder}
        disabled={!isOwner}
        onChange={(event) => setForm({ ...form, [key]: event.target.value })}
      />
    </div>
  );

  return (
    <Card className="mt-4 p-4">
      <h2 className="text-lg font-semibold">{t("Business profile and invoice set-up")}</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        {t("These details are printed on every Bill of Supply and Tax Invoice.")}
      </p>
      {profile.isError && (
        <p className="mb-3 text-sm text-destructive" role="alert">
          {t("The business profile could not be loaded. Try again.")}
        </p>
      )}
      <form
        className="space-y-6"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {field("business_name", "Business name", { wide: true })}
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="business-address">{t("Address")}</Label>
            <Textarea
              id="business-address"
              rows={3}
              value={form.business_address}
              disabled={!isOwner}
              onChange={(event) => setForm({ ...form, business_address: event.target.value })}
            />
          </div>
          {field("business_place", "Town or city (for the e-Way Bill)")}
          {field("business_pincode", "PIN code", { placeholder: "500001" })}
          <div className="space-y-2">
            <Label htmlFor="business-gstin">{t("GSTIN/UIN")}</Label>
            <Input
              id="business-gstin"
              value={form.business_gstin}
              placeholder="37ABCDE1234F1Z5"
              disabled={!isOwner}
              onChange={(event) => {
                const business_gstin = event.target.value.toUpperCase();
                const state = stateFromGstin(business_gstin);
                setForm({
                  ...form,
                  business_gstin,
                  business_state_code: state?.code ?? form.business_state_code,
                });
              }}
            />
          </div>
          {field("business_pan", "PAN", { placeholder: "ABCDE1234F" })}
          <div className="space-y-2">
            <Label>{t("State name and code")}</Label>
            <Select
              value={form.business_state_code || NO_STATE}
              disabled={!isOwner}
              onValueChange={(code) =>
                setForm({ ...form, business_state_code: code === NO_STATE ? "" : code })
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
          {field("business_phone", "Contact numbers")}
          {field("business_email", "E-mail", { type: "email" })}
          {field("fssai_number", "FSSAI number")}
          {field("fssai_valid_till", "FSSAI valid till", { type: "date" })}
        </div>

        <div>
          <h3 className="mb-3 text-sm font-semibold">{t("Bank details printed on the bill")}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {field("bank_account_holder", "A/c holder's name")}
            {field("bank_name", "Bank name")}
            {field("bank_account_number", "A/c number")}
            {field("bank_branch_ifsc", "Branch & IFS code")}
            {field("bank_swift", "SWIFT code")}
          </div>
        </div>

        <div>
          <h3 className="mb-3 text-sm font-semibold">{t("Invoice numbering")}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            {field("invoice_prefix", "Invoice number prefix", { placeholder: "SRT/26-27/" })}
            {field("invoice_next_number", "Next invoice number", { type: "number" })}
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="business-declaration">{t("Declaration")}</Label>
              <Textarea
                id="business-declaration"
                rows={3}
                value={form.invoice_declaration}
                disabled={!isOwner}
                placeholder={t(
                  "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.",
                )}
                onChange={(event) => setForm({ ...form, invoice_declaration: event.target.value })}
              />
            </div>
          </div>
        </div>

        {isOwner ? (
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? t("Saving...") : t("Save business profile")}
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t("Only the Owner can change the business profile.")}
          </p>
        )}
      </form>
    </Card>
  );
}

/** Whether money entries update balances at once or wait for approval, unless a person has their own rule. */
export function EntryApprovalCard() {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const isOwner = useIsOwner();
  const current = useEntryApprovalDefault();
  const save = useMutation({
    mutationFn: (rule: ApprovalRule) => saveSettings({ entry_approval_default: rule }),
    onSuccess: () => {
      toast.success(t("Approval setting saved"));
      void queryClient.invalidateQueries({ queryKey: ENTRY_APPROVAL_DEFAULT_KEY });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Card className="mt-4 p-4">
      <h2 className="text-lg font-semibold">{t("Collections and payments approval")}</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        {t(
          "When someone records money received or paid, it can update the party and account balances at once, or wait until the accountant confirms it. You can set a different rule for each person in Users & Roles.",
        )}
      </p>
      {current.isError && (
        <p className="mb-3 text-sm text-destructive" role="alert">
          {t("The approval setting could not be loaded. Try again.")}
        </p>
      )}
      <div className="max-w-sm space-y-2">
        <Label>{t("Default for everyone")}</Label>
        <Select
          value={current.data ?? "approve_first"}
          disabled={!isOwner || save.isPending || current.isLoading}
          onValueChange={(rule: ApprovalRule) => save.mutate(rule)}
        >
          <SelectTrigger aria-label={t("Default for everyone")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {APPROVAL_RULES.map((rule) => (
              <SelectItem key={rule} value={rule}>
                {t(APPROVAL_RULE_LABEL[rule])}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {!isOwner && (
        <p className="mt-3 text-sm text-muted-foreground">{t("Only the Owner can change this.")}</p>
      )}
    </Card>
  );
}
