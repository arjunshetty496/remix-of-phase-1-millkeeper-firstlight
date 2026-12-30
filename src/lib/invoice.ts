// Bill of Supply / Tax Invoice: the sums and wording shared by the form and the printed bill.
// The database works the same sums out again in `create_invoice`; change both together.

export const INVOICE_KINDS = ["bill_of_supply", "tax_invoice"] as const;
export type InvoiceKind = (typeof INVOICE_KINDS)[number];
export const INVOICE_KIND_LABEL: Record<InvoiceKind, string> = {
  bill_of_supply: "Bill of Supply",
  tax_invoice: "Tax Invoice",
};
export function isInvoiceKind(value: unknown): value is InvoiceKind {
  return INVOICE_KINDS.some((kind) => kind === value);
}

export type InvoiceItemInput = {
  description: string;
  hsn: string;
  bags: string | number | null;
  quantity: string | number;
  rate: string | number;
  gst_rate: string | number;
};

export type InvoiceLine = {
  description: string;
  hsn: string;
  bags: number | null;
  quantity: number;
  rate: number;
  gst_rate: number;
  amount: number;
  tax: number;
};

export type InvoiceTotals = {
  lines: InvoiceLine[];
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const number = (value: string | number | null | undefined) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

/**
 * The amounts of a bill. A Bill of Supply charges no GST whatever the items say. On a Tax Invoice
 * GST is CGST + SGST when the buyer is in the seller's state (or either state is unknown) and
 * IGST otherwise. The total is rounded to the rupee and the difference is the round off.
 */
export function computeInvoice(input: {
  kind: InvoiceKind;
  items: InvoiceItemInput[];
  sellerStateCode: string | null | undefined;
  buyerStateCode: string | null | undefined;
}): InvoiceTotals {
  const lines = input.items.map((item) => {
    const quantity = Math.round(number(item.quantity) * 1000) / 1000;
    const rate = round2(number(item.rate));
    const gstRate = input.kind === "tax_invoice" ? number(item.gst_rate) : 0;
    const amount = round2(quantity * rate);
    const bags = item.bags === null || item.bags === "" ? null : number(item.bags);
    return {
      description: item.description.trim(),
      hsn: item.hsn.trim(),
      bags,
      quantity,
      rate,
      gst_rate: gstRate,
      amount,
      tax: round2((amount * gstRate) / 100),
    };
  });
  const taxable = round2(lines.reduce((sum, line) => sum + line.amount, 0));
  const tax = round2(lines.reduce((sum, line) => sum + line.tax, 0));
  const otherState =
    Boolean(input.sellerStateCode) &&
    Boolean(input.buyerStateCode) &&
    input.sellerStateCode !== input.buyerStateCode;
  const igst = otherState ? tax : 0;
  const cgst = otherState ? 0 : round2(tax / 2);
  const sgst = otherState ? 0 : round2(tax - cgst);
  const total = Math.round(taxable + tax);
  return {
    lines,
    taxable,
    tax,
    cgst,
    sgst,
    igst,
    roundOff: round2(total - (taxable + tax)),
    total,
  };
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowThousand(value: number): string {
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const restWords =
    rest < 20
      ? (ONES[rest] ?? "")
      : [TENS[Math.floor(rest / 10)] ?? "", ONES[rest % 10] ?? ""].filter(Boolean).join(" ");
  return [hundreds ? `${ONES[hundreds] ?? ""} Hundred` : "", restWords].filter(Boolean).join(" ");
}

function rupeesInWords(value: number): string {
  if (value === 0) return "Zero";
  const crore = Math.floor(value / 10000000);
  const lakh = Math.floor((value % 10000000) / 100000);
  const thousand = Math.floor((value % 100000) / 1000);
  const rest = value % 1000;
  return [
    crore ? `${rupeesInWords(crore)} Crore` : "",
    lakh ? `${belowThousand(lakh)} Lakh` : "",
    thousand ? `${belowThousand(thousand)} Thousand` : "",
    belowThousand(rest),
  ]
    .filter(Boolean)
    .join(" ");
}

/** An amount the Indian way: 1267000 is "INR Twelve Lakh Sixty Seven Thousand Only". */
export function amountInWords(amount: number | string | null | undefined): string {
  const paiseTotal = Math.round(Math.abs(number(amount)) * 100);
  const rupees = Math.floor(paiseTotal / 100);
  const paise = paiseTotal % 100;
  const paiseWords = paise ? ` and ${belowThousand(paise)} paise` : "";
  return `INR ${rupeesInWords(rupees)}${paiseWords} Only`;
}

export type HsnRow = { hsn: string; gstRate: number; taxable: number; tax: number };

/** The tax summary under the items: one row per HSN and GST rate. */
export function hsnSummary(
  lines: Array<Pick<InvoiceLine, "hsn" | "gst_rate" | "amount">>,
): HsnRow[] {
  const rows = new Map<string, HsnRow>();
  for (const line of lines) {
    const key = `${line.hsn}|${line.gst_rate}`;
    const row = rows.get(key) ?? { hsn: line.hsn, gstRate: line.gst_rate, taxable: 0, tax: 0 };
    row.taxable = round2(row.taxable + line.amount);
    row.tax = round2(row.tax + round2((line.amount * line.gst_rate) / 100));
    rows.set(key, row);
  }
  return [...rows.values()];
}

/**
 * Central and State tax for each row of the HSN table. Each row is halved to the paisa and the
 * odd paisa goes to the State side, as on the bill total; any paisa still left over after that
 * is put on the row with the most tax, so the columns add up to the bill's CGST and SGST.
 */
export function splitHsnTax(rows: HsnRow[]): Array<{ central: number; state: number }> {
  const parts = rows.map((row) => ({ central: round2(row.tax / 2), state: 0 }));
  const total = round2(rows.reduce((sum, row) => sum + row.tax, 0));
  const left = round2(round2(total / 2) - parts.reduce((sum, part) => sum + part.central, 0));
  let largest = 0;
  rows.forEach((row, index) => {
    if (row.tax > (rows[largest]?.tax ?? 0)) largest = index;
  });
  return parts.map((part, index) => {
    const central = index === largest ? round2(part.central + left) : part.central;
    return { central, state: round2((rows[index]?.tax ?? 0) - central) };
  });
}

/** What a product is called on a bill and its usual HSN code; both can be changed on the form. */
export const PRODUCT_ON_BILL: Record<string, { description: string; hsn: string }> = {
  rice: { description: "Rice", hsn: "1006" },
  broken_rice: { description: "Broken Rice", hsn: "10064000" },
  bran: { description: "Rice Bran", hsn: "2302" },
  husk: { description: "Paddy Husk", hsn: "1213" },
  paddy: { description: "Paddy", hsn: "10061090" },
};

/** The boxes on the right of the bill, in the order they are printed. */
export const INVOICE_DETAIL_FIELDS = [
  { key: "eway_bill_no", label: "e-Way Bill No." },
  { key: "delivery_note", label: "Delivery Note" },
  { key: "payment_terms", label: "Mode/Terms of Payment" },
  { key: "reference_no", label: "Reference No. & Date." },
  { key: "other_references", label: "Other References" },
  { key: "buyers_order_no", label: "Buyer's Order No." },
  { key: "buyers_order_date", label: "Dated" },
  { key: "dispatch_doc_no", label: "Dispatch Doc No." },
  { key: "delivery_note_date", label: "Delivery Note Date" },
  { key: "dispatched_through", label: "Dispatched through" },
  { key: "destination", label: "Destination" },
  { key: "lr_rr_no", label: "Bill of Lading/LR-RR No." },
  { key: "vehicle_no", label: "Motor Vehicle No." },
  { key: "terms_of_delivery", label: "Terms of Delivery" },
] as const;
export type InvoiceDetailKey = (typeof INVOICE_DETAIL_FIELDS)[number]["key"];

/** A WhatsApp link with the bill's summary, to the buyer's number when it is a 10-digit mobile. */
export function whatsappBillLink(input: {
  phone: string | null | undefined;
  kind: InvoiceKind;
  number: string;
  date: string;
  seller: string;
  total: number;
}): string {
  const digits = (input.phone ?? "").replace(/\D/g, "");
  const to = digits.length === 10 ? `91${digits}` : digits.length === 12 ? digits : "";
  const text = `${INVOICE_KIND_LABEL[input.kind]} ${input.number} dated ${input.date} from ${input.seller}. Amount: Rs. ${input.total.toLocaleString("en-IN")}.`;
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

/** The bill's quantities added up unit by unit, so quintals and bags are never summed together. */
export function quantityByUnit(
  items: Array<{ quantity: number; unit?: string | null }>,
): Array<{ unit: string; quantity: number }> {
  const totals = new Map<string, { unit: string; quantity: number }>();
  for (const item of items) {
    const unit = item.unit?.trim() || "Qtl";
    const row = totals.get(unit.toLowerCase()) ?? { unit, quantity: 0 };
    row.quantity = Math.round((row.quantity + item.quantity) * 1000) / 1000;
    totals.set(unit.toLowerCase(), row);
  }
  return [...totals.values()];
}
