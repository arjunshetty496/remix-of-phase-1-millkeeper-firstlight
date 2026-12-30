import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fmtAmount, fmtDate } from "@/lib/format";
import { INVOICE_KIND_LABEL, isInvoiceKind } from "@/lib/invoice";

export const Route = createFileRoute("/_authenticated/invoices/")({
  head: () => ({ meta: [{ title: "Bills — Rice Mill Ops" }] }),
  component: BillsPage,
});

const PAGE = 100;

function BillsPage() {
  const bills = useQuery({
    queryKey: ["invoices"],
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("invoices")
        .select("id, invoice_number, invoice_date, kind, buyer, total_amount, status", {
          count: "exact",
        })
        .order("created_at", { ascending: false })
        .order("id")
        .range(0, PAGE - 1);
      if (error) throw error;
      return { rows: data ?? [], total: count ?? data?.length ?? 0 };
    },
  });
  const rows = bills.data?.rows ?? [];

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Bills"
        description="Bill of Supply and Tax Invoice for goods sold. Each bill is added to the buyer's ledger."
        actions={
          <Button asChild>
            <Link to="/invoices/new">
              <Plus className="h-4 w-4" /> New bill
            </Link>
          </Button>
        }
      />
      {bills.isError && (
        <Card className="p-4 text-sm text-destructive">
          {bills.error instanceof Error ? bills.error.message : "Could not load the bills."}
        </Card>
      )}
      {bills.isSuccess && rows.length === 0 && (
        <Card className="p-6 text-sm text-muted-foreground">
          No bills yet. Press New bill to make the first one.
        </Card>
      )}
      {rows.length > 0 && (
        <Card className="divide-y divide-border">
          {rows.map((row) => {
            const buyer =
              row.buyer !== null && typeof row.buyer === "object" && !Array.isArray(row.buyer)
                ? String(row.buyer["name"] ?? "—")
                : "—";
            return (
              <Link
                key={row.id}
                to="/invoices/$invoiceId"
                params={{ invoiceId: row.id }}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3 hover:bg-muted/50"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">
                    {row.invoice_number} · {buyer}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {fmtDate(row.invoice_date)} ·{" "}
                    {isInvoiceKind(row.kind) ? INVOICE_KIND_LABEL[row.kind] : row.kind}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {row.status === "cancelled" && <Badge variant="destructive">Cancelled</Badge>}
                  <span className="font-mono text-sm tabular-nums">
                    ₹ {fmtAmount(row.total_amount, 2)}
                  </span>
                </div>
              </Link>
            );
          })}
        </Card>
      )}
      {(bills.data?.total ?? 0) > rows.length && (
        <p className="mt-2 text-xs text-muted-foreground">
          Showing the newest {rows.length} of {bills.data?.total} bills.
        </p>
      )}
    </div>
  );
}
