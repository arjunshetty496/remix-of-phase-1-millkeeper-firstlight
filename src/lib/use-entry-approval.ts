import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { ApprovalRule } from "./accounts";

export const ENTRY_APPROVAL_DEFAULT_KEY = ["mill-settings-entry-approval"] as const;

/** The default approval rule from Settings; "approve first" until one is saved. */
export function useEntryApprovalDefault() {
  return useQuery({
    queryKey: ENTRY_APPROVAL_DEFAULT_KEY,
    queryFn: async (): Promise<ApprovalRule> => {
      const { data, error } = await supabase
        .from("mill_settings")
        .select("entry_approval_default")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      return data?.entry_approval_default === "post_immediately"
        ? "post_immediately"
        : "approve_first";
    },
  });
}
