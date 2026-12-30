// Transporter freight for an Intake truck or a Sale load: who bears it and what it costs.
// The database decides what is posted (`set_freight_charge`); these are the screen-side checks.
import { supabase } from "@/integrations/supabase/client";

export type FreightSource = "intake" | "sale";
export const FREIGHT_BORNE_BY = ["us", "supplier", "buyer"] as const;
export type FreightBorneBy = (typeof FREIGHT_BORNE_BY)[number];

export const FREIGHT_BORNE_BY_LABEL: Record<FreightBorneBy, string> = {
  us: "Us (the mill)",
  supplier: "Supplier",
  buyer: "Buyer",
};

/** Who can bear the freight: an Intake truck is us or the supplier, a Sale load us or the buyer. */
export function freightChoices(source: FreightSource): FreightBorneBy[] {
  return source === "intake" ? ["us", "supplier"] : ["us", "buyer"];
}

export function isFreightBorneBy(value: unknown): value is FreightBorneBy {
  return FREIGHT_BORNE_BY.some((choice) => choice === value);
}

export type FreightChoice = {
  borneBy: FreightBorneBy;
  /** Only when we bear it; 0 means the amount is entered later in Pending Amounts. */
  amount: number;
};

/**
 * The freight choice typed on a form, checked. Null when nothing was chosen (decided later in
 * Pending Amounts). Freight is only owed to a transporter when the mill bears it.
 */
export function readFreightChoice(input: {
  source: FreightSource;
  borneBy: string | null | undefined;
  amount: string | number | null | undefined;
  hasTransporter: boolean;
}): FreightChoice | null {
  if (!input.borneBy) return null;
  if (!isFreightBorneBy(input.borneBy) || !freightChoices(input.source).includes(input.borneBy)) {
    throw new Error("Choose who bears the freight.");
  }
  if (input.borneBy !== "us") return { borneBy: input.borneBy, amount: 0 };
  const amount = Math.round(Number(input.amount || 0) * 100) / 100;
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Freight amount cannot be negative.");
  if (amount > 0 && !input.hasTransporter) {
    throw new Error("Enter the truck owner the freight is owed to.");
  }
  return { borneBy: "us", amount };
}

/** Saves the freight of one truck. Throws with the database's message when it is refused. */
export async function saveFreightCharge(input: {
  source: FreightSource;
  sourceId: string;
  choice: FreightChoice;
  transporterPartyId: string | null | undefined;
  notes?: string | null;
}) {
  const { data, error } = await supabase.rpc("set_freight_charge", {
    p_source: input.source,
    p_source_id: input.sourceId,
    p_borne_by: input.choice.borneBy,
    ...(input.transporterPartyId ? { p_transporter_party_id: input.transporterPartyId } : {}),
    ...(input.choice.amount > 0 ? { p_amount: input.choice.amount } : {}),
    ...(input.notes ? { p_notes: input.notes } : {}),
  });
  if (error) throw new Error(error.message);
  return data;
}
