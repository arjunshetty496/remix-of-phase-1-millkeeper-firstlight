import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const PENDING_ENTRY_COUNT_KEY = ["money-entries-pending-count"] as const;

/** How many collections and payments wait for approval. */
export function usePendingEntryCount(enabled = true) {
  return useQuery({
    queryKey: PENDING_ENTRY_COUNT_KEY,
    enabled,
    refetchInterval: 30000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("ledger_vouchers")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending")
        .in("voucher_type", ["receipt", "payment"]);
      if (error) throw error;
      return count ?? 0;
    },
  });
}
