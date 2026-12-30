import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { currentUserId } from "@/lib/db";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { APPROVAL_RULES, APPROVAL_RULE_LABEL, type ApprovalRule } from "@/lib/accounts";
import { useLanguage } from "@/lib/language";

export const USE_DEFAULT_RULE = "default";
export type ApprovalChoice = ApprovalRule | typeof USE_DEFAULT_RULE;

/** Saves one person's rule; "default" removes it so the Settings default applies. */
export async function saveUserApprovalRule(userId: string, choice: ApprovalChoice) {
  if (choice === USE_DEFAULT_RULE) {
    const { error } = await supabase.from("user_entry_approvals").delete().eq("user_id", userId);
    if (error) throw error;
    return;
  }
  const { data, error } = await supabase
    .from("user_entry_approvals")
    .upsert(
      {
        user_id: userId,
        rule: choice,
        updated_by: await currentUserId(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    )
    .select("user_id");
  if (error) throw error;
  if (!data || data.length === 0) throw new Error("Approval rule was not saved");
}

export function ApprovalChoiceSelect({
  value,
  onChange,
  defaultRule,
  disabled = false,
  label,
}: {
  value: ApprovalChoice;
  onChange: (choice: ApprovalChoice) => void;
  defaultRule: ApprovalRule;
  disabled?: boolean;
  label: string;
}) {
  const { t } = useLanguage();
  return (
    <Select
      value={value}
      onValueChange={(choice: ApprovalChoice) => onChange(choice)}
      disabled={disabled}
    >
      <SelectTrigger aria-label={label} className="min-w-52">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={USE_DEFAULT_RULE}>
          {t("Use default ({rule})", { rule: t(APPROVAL_RULE_LABEL[defaultRule]) })}
        </SelectItem>
        {APPROVAL_RULES.map((rule) => (
          <SelectItem key={rule} value={rule}>
            {t(APPROVAL_RULE_LABEL[rule])}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** One person's approval rule in the Users list; saves as soon as it is changed. */
export function UserApprovalSelect({
  userId,
  name,
  rule,
  defaultRule,
  isOwner,
}: {
  userId: string;
  name: string;
  rule: ApprovalRule | null;
  defaultRule: ApprovalRule;
  isOwner: boolean;
}) {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (choice: ApprovalChoice) => saveUserApprovalRule(userId, choice),
    onSuccess: () => {
      toast.success(t("Approval rule saved"));
      void queryClient.invalidateQueries({ queryKey: ["user-entry-approvals"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  if (isOwner) {
    return <span className="text-sm text-muted-foreground">{t("Owner — no approval needed")}</span>;
  }
  return (
    <ApprovalChoiceSelect
      value={rule ?? USE_DEFAULT_RULE}
      onChange={(choice) => save.mutate(choice)}
      defaultRule={defaultRule}
      disabled={save.isPending}
      label={t("Money entries by {name}", { name })}
    />
  );
}
