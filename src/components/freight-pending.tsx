import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { balanceSide } from "@/lib/accounts";
import { refreshBooks } from "@/lib/books-refresh";
import { fmtAmount, fmtDate } from "@/lib/format";
import {
  FREIGHT_BORNE_BY_LABEL,
  freightChoices,
  isFreightBorneBy,
  readFreightChoice,
  saveFreightCharge,
  type FreightSource,
} from "@/lib/freight";

type Transporter = { id: string; name: string; is_active?: boolean | null };

type FreightTruck = {
  source: FreightSource;
  sourceId: string;
  date: string | null;
  truckNumber: string | null;
  label: string | null;
  otherParty: string | null;
  borneBy: string | null;
  transporterPartyId: string | null;
  amount: number | null;
};

const PAGE = 100;

function errorText(error: unknown) {
  return error instanceof Error ? error.message : "Could not load. Try again.";
}

/** Pending Amounts → Transport / Freight: trucks waiting, what transporters are owed, recent freight. */
export function FreightTab() {
  const waiting = useQuery({
    queryKey: ["freight-pending"],
    queryFn: async () => {
      const { data, error, count } = await supabase
        .from("freight_pending")
        .select("*", { count: "exact" })
        .order("created_at", { ascending: false })
        .order("source_id")
        .range(0, PAGE - 1);
      if (error) throw error;
      return { rows: data ?? [], total: count ?? data?.length ?? 0 };
    },
  });
  const transporters = useQuery({
    queryKey: ["freight-transporters"],
    queryFn: async () => {
      // Read a page at a time so a long list of truck owners is never cut short.
      const all: Transporter[] = [];
      for (;;) {
        const { data, error } = await supabase
          .from("parties")
          .select("id, name, is_active")
          .contains("categories", ["truck_owner"])
          .order("name")
          .order("id")
          .range(all.length, all.length + 999);
        if (error) throw error;
        if (!data || data.length === 0) return all;
        all.push(...data);
      }
    },
  });
  const balances = useQuery({
    queryKey: ["freight-transporter-balances"],
    queryFn: async () => {
      type Owed = { party_id: string | null; name: string | null; balance: number | null };
      const all: Owed[] = [];
      for (;;) {
        const { data, error } = await supabase
          .from("party_balances")
          .select("party_id, name, balance")
          .contains("categories", ["truck_owner"])
          .neq("balance", 0)
          .order("balance")
          .order("party_id")
          .range(all.length, all.length + 999);
        if (error) throw error;
        all.push(...(data ?? []));
        if (!data || data.length === 0) return all;
      }
    },
  });
  const entered = useQuery({
    queryKey: ["freight-entered"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("freight_charges")
        .select(
          "id, borne_by, amount, transporter_party_id, intake_id, sale_id, updated_at, voucher_id, paddy_intakes(truck_number, intake_date), sales(truck_number, sale_date, product), parties(name)",
        )
        .order("updated_at", { ascending: false })
        .order("id")
        .limit(30);
      if (error) throw error;
      // Trucks still waiting for an amount are in the list above.
      return (data ?? []).filter((row) => !(row.borne_by === "us" && row.voucher_id === null));
    },
  });
  const [editing, setEditing] = useState<string | null>(null);

  const waitingTrucks: FreightTruck[] = (waiting.data?.rows ?? []).flatMap((row) =>
    row.source_id && (row.source === "intake" || row.source === "sale")
      ? [
          {
            source: row.source,
            sourceId: row.source_id,
            date: row.entry_date,
            truckNumber: row.truck_number,
            label: row.label,
            otherParty: row.other_party_name,
            borneBy: row.borne_by,
            transporterPartyId: row.transporter_party_id,
            amount: null,
          },
        ]
      : [],
  );

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Trucks waiting for freight</h2>
        {waiting.isError && (
          <Card className="p-4 text-sm text-destructive">{errorText(waiting.error)}</Card>
        )}
        {transporters.isError && (
          <Card className="p-4 text-sm text-destructive">{errorText(transporters.error)}</Card>
        )}
        {waiting.isSuccess && waitingTrucks.length === 0 && (
          <Card className="p-6 text-sm text-muted-foreground">
            No trucks waiting — every truck's freight is settled.
          </Card>
        )}
        {waitingTrucks.map((truck) => (
          <FreightRow
            key={`${truck.source}-${truck.sourceId}`}
            truck={truck}
            transporters={transporters.data ?? []}
          />
        ))}
        {(waiting.data?.total ?? 0) > waitingTrucks.length && (
          <p className="text-xs text-muted-foreground">
            Showing the newest {waitingTrucks.length} of {waiting.data?.total}. The rest appear as
            these are settled.
          </p>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Transporter balances</h2>
        {balances.isError && (
          <Card className="p-4 text-sm text-destructive">{errorText(balances.error)}</Card>
        )}
        {balances.isSuccess && balances.data.length === 0 && (
          <Card className="p-6 text-sm text-muted-foreground">
            Nothing owed to any transporter.
          </Card>
        )}
        {(balances.data ?? []).length > 0 && (
          <Card className="divide-y divide-border">
            {(balances.data ?? []).map((row) => {
              const side = balanceSide(row.balance);
              return (
                <div
                  key={row.party_id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{row.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {side.meaning === "Payable" ? "We owe" : "Owes us"} ₹{" "}
                      {fmtAmount(side.amount, 2)} {side.side}
                    </div>
                  </div>
                  <Button asChild size="sm" variant="outline" className="shrink-0">
                    <Link to="/collections">Pay / Receive</Link>
                  </Button>
                </div>
              );
            })}
          </Card>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold">Freight entered recently</h2>
        {entered.isError && (
          <Card className="p-4 text-sm text-destructive">{errorText(entered.error)}</Card>
        )}
        {entered.isSuccess && entered.data.length === 0 && (
          <Card className="p-6 text-sm text-muted-foreground">No freight entered yet.</Card>
        )}
        {(entered.data ?? []).map((row) => {
          const source: FreightSource = row.intake_id ? "intake" : "sale";
          const sourceId = row.intake_id ?? row.sale_id;
          if (!sourceId) return null;
          const truck: FreightTruck = {
            source,
            sourceId,
            date: row.paddy_intakes?.intake_date ?? row.sales?.sale_date ?? null,
            truckNumber: row.paddy_intakes?.truck_number ?? row.sales?.truck_number ?? null,
            label: source === "intake" ? "Intake" : `Sale of ${row.sales?.product ?? ""}`,
            otherParty: null,
            borneBy: row.borne_by,
            transporterPartyId: row.transporter_party_id,
            amount: row.amount,
          };
          if (editing === row.id) {
            return (
              <FreightRow
                key={row.id}
                truck={truck}
                transporters={transporters.data ?? []}
                onDone={() => setEditing(null)}
              />
            );
          }
          return (
            <Card
              key={row.id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-3"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">
                  {truck.truckNumber || "—"} · {truck.label}
                </div>
                <div className="text-xs text-muted-foreground">
                  {fmtDate(truck.date)} · Borne by{" "}
                  {isFreightBorneBy(row.borne_by) ? FREIGHT_BORNE_BY_LABEL[row.borne_by] : "—"}
                  {row.borne_by === "us"
                    ? ` · ₹ ${fmtAmount(row.amount, 2)} to ${row.parties?.name ?? "—"}`
                    : " · nothing owed"}
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0"
                onClick={() => setEditing(row.id)}
              >
                Change
              </Button>
            </Card>
          );
        })}
      </section>
    </div>
  );
}

function FreightRow({
  truck,
  transporters,
  onDone,
}: {
  truck: FreightTruck;
  transporters: Transporter[];
  onDone?: () => void;
}) {
  const qc = useQueryClient();
  const [borneBy, setBorneBy] = useState(truck.borneBy ?? "us");
  const [transporterId, setTransporterId] = useState(truck.transporterPartyId ?? "");
  const [amount, setAmount] = useState(truck.amount ? String(truck.amount) : "");

  const save = useMutation({
    mutationFn: async () => {
      const choice = readFreightChoice({
        source: truck.source,
        borneBy,
        amount,
        hasTransporter: transporterId !== "",
      });
      if (!choice) throw new Error("Choose who bears the freight.");
      if (choice.borneBy === "us" && choice.amount <= 0) {
        throw new Error("Enter the freight amount.");
      }
      await saveFreightCharge({
        source: truck.source,
        sourceId: truck.sourceId,
        choice,
        transporterPartyId: transporterId || null,
      });
      return choice;
    },
    onSuccess: (choice) => {
      toast.success(
        choice.borneBy === "us"
          ? "Freight added to the transporter's ledger"
          : "Saved — nothing owed for this truck",
      );
      refreshBooks(qc);
      onDone?.();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  return (
    <Card className="p-4">
      <div className="mb-3 min-w-0">
        <div className="truncate text-sm font-medium">
          {truck.truckNumber || "—"}
          {truck.otherParty ? ` · ${truck.otherParty}` : ""}
        </div>
        <div className="text-xs text-muted-foreground">
          {fmtDate(truck.date)} · {truck.source === "intake" ? "Intake" : "Sale"}
          {truck.label ? ` · ${truck.label}` : ""}
        </div>
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-4">
        <div className="space-y-1">
          <Label className="text-xs">Freight borne by</Label>
          <Select value={borneBy} onValueChange={setBorneBy}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {freightChoices(truck.source).map((choice) => (
                <SelectItem key={choice} value={choice}>
                  {FREIGHT_BORNE_BY_LABEL[choice]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {borneBy === "us" ? (
          <>
            <div className="space-y-1">
              <Label className="text-xs">Transporter</Label>
              <Select value={transporterId} onValueChange={setTransporterId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select transporter" />
                </SelectTrigger>
                <SelectContent>
                  {transporters
                    .filter((party) => party.is_active !== false || party.id === transporterId)
                    .map((party) => (
                      <SelectItem key={party.id} value={party.id}>
                        {party.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Freight amount (₹)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
          </>
        ) : (
          <p className="text-xs text-muted-foreground sm:col-span-2">
            Not the mill's to pay — nothing is added to any ledger.
          </p>
        )}
        <div className="flex gap-2">
          <Button
            size="sm"
            className="flex-1"
            onClick={() => save.mutate()}
            disabled={save.isPending}
          >
            {save.isPending ? "Saving..." : "Save"}
          </Button>
          {onDone && (
            <Button size="sm" variant="outline" onClick={onDone} disabled={save.isPending}>
              Close
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
