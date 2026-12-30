import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, Printer } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { EwayBillCard } from "@/components/eway-bill-card";
import { InvoicePaper } from "@/components/invoice-paper";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { canConfirmEntries } from "@/lib/accounts";
import { useRoles, useSession } from "@/lib/auth";
import { refreshBooks } from "@/lib/books-refresh";
import { fmtDate } from "@/lib/format";
import { whatsappBillLink } from "@/lib/invoice";
import { billFromRow } from "@/lib/invoice-records";

export const Route = createFileRoute("/_authenticated/invoices/$invoiceId")({
  head: () => ({ meta: [{ title: "Bill — Rice Mill Ops" }] }),
  component: BillPage,
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function BillPage() {
  const { invoiceId } = Route.useParams();
  const qc = useQueryClient();
  const { user } = useSession();
  const roles = useRoles(user).data ?? [];
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");

  const bill = useQuery({
    queryKey: ["invoice", invoiceId],
    queryFn: async () => {
      if (!UUID.test(invoiceId)) return null;
      const { data, error } = await supabase
        .from("invoices")
        .select("*")
        .eq("id", invoiceId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const cancel = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("cancel_invoice", {
        p_invoice_id: invoiceId,
        p_reason: reason,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Bill cancelled and removed from the buyer's ledger");
      setCancelling(false);
      void qc.invalidateQueries({ queryKey: ["invoice", invoiceId] });
      refreshBooks(qc);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not cancel"),
  });

  const back = (
    <Link to="/invoices" className="print-hide text-sm text-primary hover:underline">
      ← Bills
    </Link>
  );
  if (bill.isLoading) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  if (bill.isError) {
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        {back}
        <Card className="p-4 text-sm text-destructive">
          {bill.error instanceof Error ? bill.error.message : "Could not load the bill."}
        </Card>
      </div>
    );
  }
  if (!bill.data) {
    return (
      <div className="mx-auto max-w-3xl space-y-3">
        {back}
        <Card className="p-6 text-sm text-muted-foreground">Bill not found.</Card>
      </div>
    );
  }

  const data = billFromRow(bill.data);
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="print-hide grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        {back}
        <div className="flex flex-wrap justify-end gap-2">
          <Button asChild variant="outline">
            <a
              href={whatsappBillLink({
                phone: data.buyer.phone,
                kind: data.kind,
                number: data.number,
                date: fmtDate(data.date),
                seller: data.seller.name ?? "",
                total: data.total,
              })}
              target="_blank"
              rel="noreferrer"
            >
              <MessageCircle className="h-4 w-4" /> WhatsApp
            </a>
          </Button>
          <Button onClick={() => window.print()}>
            <Printer className="h-4 w-4" /> Print / Save as PDF
          </Button>
        </div>
      </div>

      {data.cancelled && (
        <Card className="print-hide p-3 text-sm text-destructive">
          This bill is cancelled{bill.data.cancel_reason ? `: ${bill.data.cancel_reason}` : "."}
        </Card>
      )}

      <div className="overflow-x-auto rounded-md border border-border bg-white p-3 print:border-0 print:p-0">
        <div className="min-w-[700px]">
          <InvoicePaper bill={data} />
        </div>
      </div>

      {!data.cancelled && (
        <div className="print-hide">
          <EwayBillCard key={invoiceId} bill={data} />
        </div>
      )}

      {!data.cancelled && canConfirmEntries(roles) && (
        <div className="print-hide">
          {cancelling ? (
            <Card className="grid gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center">
              <Input
                aria-label="Reason for cancelling"
                placeholder="Why is this bill cancelled?"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <Button
                variant="destructive"
                disabled={cancel.isPending || reason.trim() === ""}
                onClick={() => cancel.mutate()}
              >
                {cancel.isPending ? "Cancelling..." : "Cancel bill"}
              </Button>
              <Button
                variant="outline"
                disabled={cancel.isPending}
                onClick={() => setCancelling(false)}
              >
                Keep
              </Button>
            </Card>
          ) : (
            <Button variant="outline" onClick={() => setCancelling(true)}>
              Cancel this bill
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
