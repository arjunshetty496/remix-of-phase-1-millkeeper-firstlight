// Files made from the books: CSV sheets, the GSTR-1 working, the e-Way Bill JSON and the
// Tally import files. All of it is worked out here from rows already read; nothing is sent anywhere.
import { isPincode } from "./accounts";
import type { TrialRow } from "./books";

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export type CsvValue = string | number | null | undefined;

export function toCsv(headers: string[], rows: CsvValue[][]): string {
  const cell = (value: CsvValue) => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}

/** Hands a file made in the browser to the person. */
export function downloadText(filename: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- GSTR-1 ------------------------------------------------------------------------------

export type GstBill = {
  number: string;
  date: string;
  kind: string;
  status: string;
  buyerName: string;
  buyerGstin: string;
  /** The buyer's state as "37-Andhra Pradesh", or "" when it is not known. */
  placeOfSupply: string;
  total: number;
  igst: number;
  items: Array<{
    description: string;
    hsn: string;
    unit: string;
    quantity: number;
    gstRate: number;
    amount: number;
  }>;
};

export type Gstr1 = {
  b2b: Array<{
    gstin: string;
    name: string;
    number: string;
    date: string;
    value: number;
    placeOfSupply: string;
    rate: number;
    taxable: number;
    igst: number;
    cgst: number;
    sgst: number;
  }>;
  b2c: Array<{
    placeOfSupply: string;
    rate: number;
    taxable: number;
    igst: number;
    cgst: number;
    sgst: number;
  }>;
  hsn: Array<{
    hsn: string;
    description: string;
    unit: string;
    quantity: number;
    value: number;
    taxable: number;
    igst: number;
    cgst: number;
    sgst: number;
  }>;
  /** Goods sold on a Bill of Supply: no GST is charged on them. */
  exempt: number;
  documents: { first: string; last: string; issued: number; cancelled: number };
};

/**
 * The month's bills arranged the way GSTR-1 asks for them: bills to GST-registered buyers one
 * by one, the rest added up by state and rate, and everything by HSN code. Cancelled bills are
 * left out of the amounts and only counted. GST is IGST when the bill charged IGST, otherwise
 * half CGST and half SGST.
 */
export function gstr1(bills: GstBill[]): Gstr1 {
  const out: Gstr1 = {
    b2b: [],
    b2c: [],
    hsn: [],
    exempt: 0,
    documents: { first: "", last: "", issued: 0, cancelled: 0 },
  };
  const b2c = new Map<string, Gstr1["b2c"][number]>();
  const hsn = new Map<string, Gstr1["hsn"][number]>();
  const sorted = [...bills].sort((a, b) =>
    a.number.localeCompare(b.number, "en", { numeric: true }),
  );
  out.documents.first = sorted[0]?.number ?? "";
  out.documents.last = sorted[sorted.length - 1]?.number ?? "";

  for (const bill of sorted) {
    if (bill.status === "cancelled") {
      out.documents.cancelled += 1;
      continue;
    }
    out.documents.issued += 1;
    const taxed = bill.kind === "tax_invoice";
    const interState = bill.igst > 0;
    const byRate = new Map<number, number>();
    for (const item of bill.items) {
      const rate = taxed ? item.gstRate : 0;
      const tax = round2((item.amount * rate) / 100);
      const half = round2(tax / 2);
      byRate.set(rate, round2((byRate.get(rate) ?? 0) + item.amount));
      const key = `${item.hsn}|${item.unit}`;
      const row = hsn.get(key) ?? {
        hsn: item.hsn,
        description: item.description,
        unit: item.unit,
        quantity: 0,
        value: 0,
        taxable: 0,
        igst: 0,
        cgst: 0,
        sgst: 0,
      };
      row.quantity = round2(row.quantity + item.quantity);
      row.taxable = round2(row.taxable + item.amount);
      row.value = round2(row.value + item.amount + tax);
      row.igst = round2(row.igst + (interState ? tax : 0));
      row.cgst = round2(row.cgst + (interState ? 0 : half));
      row.sgst = round2(row.sgst + (interState ? 0 : tax - half));
      hsn.set(key, row);
    }
    if (!taxed) {
      out.exempt = round2(out.exempt + bill.items.reduce((sum, item) => sum + item.amount, 0));
      continue;
    }
    for (const [rate, taxable] of byRate) {
      const tax = round2((taxable * rate) / 100);
      const half = round2(tax / 2);
      const split = {
        igst: interState ? tax : 0,
        cgst: interState ? 0 : half,
        sgst: interState ? 0 : round2(tax - half),
      };
      if (bill.buyerGstin) {
        out.b2b.push({
          gstin: bill.buyerGstin,
          name: bill.buyerName,
          number: bill.number,
          date: bill.date,
          value: bill.total,
          placeOfSupply: bill.placeOfSupply,
          rate,
          taxable,
          ...split,
        });
      } else {
        const key = `${bill.placeOfSupply}|${rate}`;
        const row = b2c.get(key) ?? {
          placeOfSupply: bill.placeOfSupply,
          rate,
          taxable: 0,
          igst: 0,
          cgst: 0,
          sgst: 0,
        };
        row.taxable = round2(row.taxable + taxable);
        row.igst = round2(row.igst + split.igst);
        row.cgst = round2(row.cgst + split.cgst);
        row.sgst = round2(row.sgst + split.sgst);
        b2c.set(key, row);
      }
    }
  }
  out.b2c = [...b2c.values()];
  out.hsn = [...hsn.values()];
  return out;
}

// ---- e-Way Bill --------------------------------------------------------------------------

export type EwayParty = {
  name: string;
  gstin: string;
  address: string;
  place: string;
  pinCode: string;
  stateCode: string;
};

export type EwayInput = {
  kind: string;
  number: string;
  /** YYYY-MM-DD */
  date: string;
  seller: EwayParty;
  /** Who is billed. */
  buyer: EwayParty;
  /** Where the goods go: the consignee when the bill names one, otherwise the buyer. */
  deliverTo: EwayParty;
  items: Array<{
    description: string;
    hsn: string;
    unit: string;
    quantity: number;
    gstRate: number;
    amount: number;
  }>;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  roundOff: number;
  total: number;
  distanceKm: number;
  vehicleNo: string;
  transporterName: string;
  transporterId: string;
  transportDocNo: string;
};

const EWAY_UNITS: Record<string, string> = { qtl: "QTL", kg: "KGS", ton: "TON", bag: "BAG" };

/** Goods billed to one party or address and delivered to another ("Bill To - Ship To"). */
function isSeparateDelivery({ buyer, deliverTo }: EwayInput): boolean {
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  return !(
    same(buyer.name, deliverTo.name) &&
    same(buyer.address, deliverTo.address) &&
    buyer.stateCode === deliverTo.stateCode
  );
}

/** What still has to be filled in before the e-Way Bill portal will take the file. */
export function ewayBillProblems(input: EwayInput): string[] {
  const problems: string[] = [];
  if (!input.seller.gstin) problems.push("Your GSTIN is missing (Settings, Business profile).");
  if (!isPincode(input.seller.pinCode)) problems.push("Enter your 6-digit PIN code.");
  if (!isPincode(input.deliverTo.pinCode)) {
    problems.push("Enter the 6-digit PIN code of the delivery place.");
  }
  if (!/^\d{2}$/.test(input.seller.stateCode)) problems.push("Your state is missing on the bill.");
  if (!/^\d{2}$/.test(input.buyer.stateCode))
    problems.push("The buyer's state is missing on the bill.");
  if (isSeparateDelivery(input) && !/^\d{2}$/.test(input.deliverTo.stateCode)) {
    problems.push("The consignee's state is missing on the bill.");
  }
  if (!(input.distanceKm > 0)) problems.push("Enter the distance in km.");
  if (!input.vehicleNo.trim() && !input.transporterId.trim()) {
    problems.push("Enter the vehicle number or the transporter's GSTIN.");
  }
  if (input.items.some((item) => !item.hsn)) problems.push("Every item needs an HSN code.");
  return problems;
}

/** One bill in the layout of the e-Way Bill portal's bulk upload (JSON) file. */
export function ewayBillJson(input: EwayInput): Record<string, unknown> {
  const [year = "", month = "", day = ""] = input.date.split("-");
  const docDate = `${day}/${month}/${year}`;
  const taxed = input.kind === "tax_invoice";
  const interState = input.igst > 0;
  const sellerState = Number(input.seller.stateCode) || 0;
  const buyerState = Number(input.buyer.stateCode) || 0;
  const separateDelivery = isSeparateDelivery(input);
  // The portal's main HSN code is that of the goods worth the most on the bill.
  const mainItem = input.items.reduce<EwayInput["items"][number] | undefined>(
    (top, item) => (top && top.amount >= item.amount ? top : item),
    undefined,
  );
  return {
    version: "1.0.0621",
    billLists: [
      {
        userGstin: input.seller.gstin,
        supplyType: "O",
        subSupplyType: 1,
        subSupplyDesc: "",
        docType: taxed ? "INV" : "BIL",
        docNo: input.number,
        docDate,
        // 1 = Regular, 2 = Bill To - Ship To
        transType: separateDelivery ? 2 : 1,
        fromGstin: input.seller.gstin,
        fromTrdName: input.seller.name,
        fromAddr1: input.seller.address.slice(0, 120),
        fromAddr2: "",
        fromPlace: input.seller.place,
        fromPincode: Number(input.seller.pinCode) || 0,
        fromStateCode: sellerState,
        actualFromStateCode: sellerState,
        toGstin: input.buyer.gstin || "URP",
        toTrdName: input.buyer.name,
        toAddr1: input.deliverTo.address.slice(0, 120),
        toAddr2: "",
        toPlace: input.deliverTo.place,
        toPincode: Number(input.deliverTo.pinCode) || 0,
        toStateCode: buyerState,
        actualToStateCode: Number(input.deliverTo.stateCode) || 0,
        totalValue: round2(input.taxable),
        cgstValue: round2(input.cgst),
        sgstValue: round2(input.sgst),
        igstValue: round2(input.igst),
        cessValue: 0,
        TotNonAdvolVal: 0,
        OthValue: round2(input.roundOff),
        totInvValue: round2(input.total),
        transMode: 1,
        transDistance: Math.round(input.distanceKm),
        transporterName: input.transporterName,
        transporterId: input.transporterId.toUpperCase(),
        transDocNo: input.transportDocNo,
        transDocDate: input.transportDocNo ? docDate : "",
        vehicleNo: input.vehicleNo.replace(/[^0-9a-z]/gi, "").toUpperCase(),
        vehicleType: "R",
        mainHsnCode: Number(mainItem?.hsn) || 0,
        itemList: input.items.map((item, index) => {
          const rate = taxed ? item.gstRate : 0;
          return {
            itemNo: index + 1,
            productName: item.description,
            productDesc: item.description,
            hsnCode: Number(item.hsn) || 0,
            quantity: item.quantity,
            qtyUnit: EWAY_UNITS[item.unit.toLowerCase()] ?? "OTH",
            taxableAmount: round2(item.amount),
            sgstRate: interState ? 0 : rate / 2,
            cgstRate: interState ? 0 : rate / 2,
            igstRate: interState ? rate : 0,
            cessRate: 0,
            cessNonAdvol: 0,
          };
        }),
      },
    ],
  };
}

// ---- Tally -------------------------------------------------------------------------------

const CREDITOR_CATEGORIES = new Set([
  "supplier",
  "farmer",
  "broker",
  "service_provider",
  "truck_owner",
]);

/** The Tally group a ledger of ours belongs under. `key` is the ledger head's key, when it is one. */
export function tallyGroup(row: Pick<TrialRow, "kind" | "group">, key = ""): string {
  if (row.kind === "account") {
    return row.group === "bank" || row.group === "upi" ? "Bank Accounts" : "Cash-in-Hand";
  }
  if (row.kind === "party") {
    return CREDITOR_CATEGORIES.has(row.group) ? "Sundry Creditors" : "Sundry Debtors";
  }
  if (key === "sales") return "Sales Accounts";
  if (key === "purchases") return "Purchase Accounts";
  if (key === "freight_inward") return "Direct Expenses";
  if (key.startsWith("gst_")) return "Duties & Taxes";
  if (key === "loans_taken") return "Loans (Liability)";
  if (key === "loans_given") return "Loans & Advances (Asset)";
  if (row.group === "income") return "Indirect Incomes";
  if (row.group === "expense") return "Indirect Expenses";
  if (row.group === "equity") return "Capital Account";
  return row.group === "asset" ? "Current Assets" : "Current Liabilities";
}

const TALLY_VOUCHER_TYPE: Record<string, string> = {
  receipt: "Receipt",
  payment: "Payment",
  contra: "Contra",
  sale: "Sales",
  purchase: "Purchase",
  debit_note: "Debit Note",
  credit_note: "Credit Note",
};

export function tallyVoucherType(type: string): string {
  return TALLY_VOUCHER_TYPE[type] ?? "Journal";
}

const xml = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/[\r\n]+/g, " ");

const envelope = (report: string, body: string) =>
  `<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA>` +
  `<REQUESTDESC><REPORTNAME>${report}</REPORTNAME></REQUESTDESC><REQUESTDATA>\n${body}\n` +
  `</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>\n`;

export type TallyLedger = {
  name: string;
  parent: string;
  /** Above zero is a debit opening balance. */
  opening: number;
};

/** Tally writes a debit as a negative amount and a credit as a positive one. */
export function tallyLedgersXml(ledgers: TallyLedger[]): string {
  return envelope(
    "All Masters",
    ledgers
      .map(
        (ledger) =>
          `<TALLYMESSAGE xmlns:UDF="TallyUDF"><LEDGER NAME="${xml(ledger.name)}" ACTION="Create">` +
          `<NAME.LIST><NAME>${xml(ledger.name)}</NAME></NAME.LIST>` +
          `<PARENT>${xml(ledger.parent)}</PARENT>` +
          `<OPENINGBALANCE>${(Math.round(-ledger.opening * 100) / 100 || 0).toFixed(2)}</OPENINGBALANCE>` +
          `</LEDGER></TALLYMESSAGE>`,
      )
      .join("\n"),
  );
}

export type TallyVoucher = {
  number: number | string;
  date: string;
  type: string;
  narration: string | null;
  reference: string | null;
  lines: Array<{ name: string; debit: number; credit: number }>;
};

export function tallyVouchersXml(vouchers: TallyVoucher[]): string {
  return envelope(
    "Vouchers",
    vouchers
      .map((voucher) => {
        const type = tallyVoucherType(voucher.type);
        const lines = voucher.lines
          .map((line) => {
            const debit = line.debit > 0;
            const amount = debit ? -line.debit : line.credit;
            return (
              `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xml(line.name)}</LEDGERNAME>` +
              `<ISDEEMEDPOSITIVE>${debit ? "Yes" : "No"}</ISDEEMEDPOSITIVE>` +
              `<AMOUNT>${amount.toFixed(2)}</AMOUNT></ALLLEDGERENTRIES.LIST>`
            );
          })
          .join("");
        return (
          `<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER VCHTYPE="${type}" ACTION="Create">` +
          `<DATE>${voucher.date.replace(/-/g, "")}</DATE>` +
          `<VOUCHERTYPENAME>${type}</VOUCHERTYPENAME>` +
          `<VOUCHERNUMBER>${xml(String(voucher.number))}</VOUCHERNUMBER>` +
          (voucher.reference ? `<REFERENCE>${xml(voucher.reference)}</REFERENCE>` : "") +
          `<NARRATION>${xml(voucher.narration ?? "")}</NARRATION>` +
          lines +
          `</VOUCHER></TALLYMESSAGE>`
        );
      })
      .join("\n"),
  );
}

/**
 * The ledgers for Tally's masters file. Tally keeps one ledger per name, so two of ours with
 * the same name (a party and an account, say) become one with their opening balances added.
 */
export function tallyLedgerList(
  ledgers: Array<{ kind: TrialRow["kind"]; id: string; name: string; group: string; key?: string }>,
  openings: TrialRow[],
): TallyLedger[] {
  const opening = new Map(openings.map((row) => [`${row.kind}:${row.id}`, row.balance]));
  const byName = new Map<string, TallyLedger>();
  for (const ledger of ledgers) {
    const name = ledger.name.trim();
    if (!name) continue;
    const amount = opening.get(`${ledger.kind}:${ledger.id}`) ?? 0;
    const found = byName.get(name.toLowerCase());
    if (found) found.opening = round2(found.opening + amount);
    else {
      byName.set(name.toLowerCase(), {
        name,
        parent: tallyGroup(ledger, ledger.key ?? ""),
        opening: round2(amount),
      });
    }
  }
  return [...byName.values()];
}
