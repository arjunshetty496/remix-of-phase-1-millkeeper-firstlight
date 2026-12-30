// Reading a saved bill back into the shape the printed bill needs.
import type { Tables } from "@/integrations/supabase/types";
import type { BillData, BillItem, BillParty } from "@/components/invoice-paper";
import { isInvoiceKind } from "./invoice";

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function textFields(value: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, field] of Object.entries(record(value))) {
    if (typeof field === "string" && field !== "") out[key] = field;
  }
  return out;
}

function items(value: unknown): BillItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => {
    const item = record(entry);
    return {
      description: String(item["description"] ?? ""),
      hsn: typeof item["hsn"] === "string" ? item["hsn"] : "",
      bags: item["bags"] === null || item["bags"] === undefined ? null : Number(item["bags"]),
      quantity: Number(item["quantity"] ?? 0),
      unit: typeof item["unit"] === "string" ? item["unit"] : "Qtl",
      rate: Number(item["rate"] ?? 0),
      gst_rate: Number(item["gst_rate"] ?? 0),
      amount: Number(item["amount"] ?? 0),
    };
  });
}

export function billFromRow(row: Tables<"invoices">): BillData {
  return {
    kind: isInvoiceKind(row.kind) ? row.kind : "bill_of_supply",
    number: row.invoice_number,
    date: row.invoice_date,
    seller: textFields(row.seller) as BillParty,
    buyer: textFields(row.buyer) as BillParty,
    consignee: textFields(row.consignee) as BillParty,
    details: textFields(row.details),
    items: items(row.items),
    taxable: Number(row.taxable_value),
    cgst: Number(row.cgst),
    sgst: Number(row.sgst),
    igst: Number(row.igst),
    roundOff: Number(row.round_off),
    total: Number(row.total_amount),
    remarks: row.remarks,
    cancelled: row.status === "cancelled",
  };
}
