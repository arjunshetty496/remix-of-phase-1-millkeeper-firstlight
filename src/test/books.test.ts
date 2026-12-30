import { describe, expect, it } from "vitest";
import {
  ewayBillJson,
  ewayBillProblems,
  gstr1,
  tallyGroup,
  tallyLedgerList,
  tallyLedgersXml,
  tallyVouchersXml,
  toCsv,
  type EwayInput,
  type GstBill,
} from "@/lib/account-exports";
import { financialYearStart, monthRange, profitAndLoss, shiftDay, trialBalance } from "@/lib/books";
import { BOOKS_QUERY_KEYS } from "@/lib/books-refresh";
import { getRequiredTabsForRoute } from "@/lib/tab-access";

describe("dates in the books", () => {
  it("starts the financial year on 1 April", () => {
    expect(financialYearStart("2026-12-30")).toBe("2026-04-01");
    expect(financialYearStart("2027-03-31")).toBe("2026-04-01");
    expect(financialYearStart("2027-04-01")).toBe("2027-04-01");
  });
  it("knows the last day of a month and moves across a year end", () => {
    expect(monthRange("2028-02")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(shiftDay("2027-01-01", -1)).toBe("2026-12-31");
  });
});

describe("Trial Balance", () => {
  it("puts debit and credit balances in their own columns and totals agree", () => {
    const result = trialBalance([
      { kind: "account", id: "a", name: "Cash", group: "cash", balance: 1000 },
      { kind: "party", id: "p", name: "Buyer", group: "customer", balance: 500 },
      { kind: "head", id: "h", name: "Sales", group: "income", balance: -1500 },
    ]);
    expect(result.rows.map((row) => [row.debit, row.credit])).toEqual([
      [1000, 0],
      [500, 0],
      [0, 1500],
    ]);
    expect(result.difference).toBeNull();
    expect(result.total).toBe(1500);
  });
  it("shows a one-sided opening balance as a difference on the short side", () => {
    const result = trialBalance([
      { kind: "account", id: "a", name: "Cash", group: "cash", balance: 1000 },
    ]);
    expect(result.difference).toEqual({ debit: 0, credit: 1000 });
    expect(result.total).toBe(1000);
  });
});

describe("Profit & Loss", () => {
  it("is income less expenses and leaves out loans and GST", () => {
    const result = profitAndLoss([
      { key: "sales", name: "Sales", nature: "income", debit: 0, credit: 10000 },
      { key: "purchases", name: "Purchases", nature: "expense", debit: 6000, credit: 0 },
      { key: "freight_inward", name: "Freight inward", nature: "expense", debit: 500, credit: 100 },
      { key: "gst_output_igst", name: "IGST", nature: "liability", debit: 0, credit: 500 },
      { key: "loans_taken", name: "Loans", nature: "liability", debit: 0, credit: 9000 },
    ]);
    expect(result.totalIncome).toBe(10000);
    expect(result.totalExpenses).toBe(6400);
    expect(result.profit).toBe(3600);
  });
});

const bill = (over: Partial<GstBill>): GstBill => ({
  number: "RM/1",
  date: "2026-12-05",
  kind: "tax_invoice",
  status: "issued",
  buyerName: "Buyer",
  buyerGstin: "",
  placeOfSupply: "37-Andhra Pradesh",
  total: 1050,
  igst: 0,
  items: [
    { description: "Rice", hsn: "1006", unit: "Qtl", quantity: 10, gstRate: 5, amount: 1000 },
  ],
  ...over,
});

describe("GSTR-1 working", () => {
  const result = gstr1([
    bill({ number: "RM/1", buyerGstin: "37ABCDE1234F1Z5" }),
    bill({ number: "RM/2" }),
    bill({ number: "RM/3", igst: 50, placeOfSupply: "36-Telangana" }),
    bill({ number: "RM/4", kind: "bill_of_supply", total: 1000 }),
    bill({ number: "RM/5", status: "cancelled" }),
  ]);
  it("lists a bill to a GST-registered buyer on its own with CGST and SGST halves", () => {
    expect(result.b2b).toHaveLength(1);
    expect(result.b2b[0]).toMatchObject({
      number: "RM/1",
      taxable: 1000,
      cgst: 25,
      sgst: 25,
      igst: 0,
    });
  });
  it("adds up other buyers by state, with IGST for another state", () => {
    expect(result.b2c).toEqual([
      { placeOfSupply: "37-Andhra Pradesh", rate: 5, taxable: 1000, igst: 0, cgst: 25, sgst: 25 },
      { placeOfSupply: "36-Telangana", rate: 5, taxable: 1000, igst: 50, cgst: 0, sgst: 0 },
    ]);
  });
  it("charges no GST on a Bill of Supply and leaves a cancelled bill out", () => {
    expect(result.exempt).toBe(1000);
    expect(result.documents).toEqual({ first: "RM/1", last: "RM/5", issued: 4, cancelled: 1 });
    expect(result.hsn).toHaveLength(1);
    expect(result.hsn[0]).toMatchObject({
      quantity: 40,
      taxable: 4000,
      igst: 50,
      cgst: 50,
      sgst: 50,
      value: 4150,
    });
  });
});

const eway: EwayInput = {
  kind: "tax_invoice",
  number: "RM/7",
  date: "2026-12-30",
  seller: {
    name: "Mill",
    gstin: "37AAAAA0000A1Z5",
    address: "Road",
    place: "Guntur",
    pinCode: "522001",
    stateCode: "37",
  },
  buyer: {
    name: "Buyer",
    gstin: "",
    address: "Street",
    place: "Hyderabad",
    pinCode: "500001",
    stateCode: "36",
  },
  deliverTo: {
    name: "Buyer",
    gstin: "",
    address: "Street",
    place: "Hyderabad",
    pinCode: "500001",
    stateCode: "36",
  },
  items: [
    { description: "Rice", hsn: "1006", unit: "Qtl", quantity: 250, gstRate: 5, amount: 1267000 },
  ],
  taxable: 1267000,
  cgst: 0,
  sgst: 0,
  igst: 63350,
  roundOff: 0,
  total: 1330350,
  distanceKm: 280,
  vehicleNo: "ap 07 ab 1234",
  transporterName: "",
  transporterId: "",
  transportDocNo: "",
};

describe("e-Way Bill file", () => {
  it("is ready when the transport details are filled in", () => {
    expect(ewayBillProblems(eway)).toEqual([]);
  });
  it("asks for the distance, the PIN codes and a vehicle or transporter", () => {
    const problems = ewayBillProblems({
      ...eway,
      distanceKm: 0,
      vehicleNo: "",
      deliverTo: { ...eway.deliverTo, pinCode: "5000" },
    });
    expect(problems).toHaveLength(3);
  });
  it("writes the date as dd/mm/yyyy, the vehicle without spaces and IGST for another state", () => {
    const file = ewayBillJson(eway) as { billLists: Array<Record<string, unknown>> };
    const entry = file.billLists[0]!;
    expect(entry["docDate"]).toBe("30/12/2026");
    expect(entry["vehicleNo"]).toBe("AP07AB1234");
    expect(entry["toGstin"]).toBe("URP");
    expect(entry["docType"]).toBe("INV");
    expect(entry["totInvValue"]).toBe(1330350);
    expect((entry["itemList"] as Array<Record<string, unknown>>)[0]).toMatchObject({
      igstRate: 5,
      cgstRate: 0,
      qtyUnit: "QTL",
    });
    expect(entry["transType"]).toBe(1);
  });
  it("keeps the buyer's state and the delivery state apart when goods go to someone else", () => {
    const file = ewayBillJson({
      ...eway,
      deliverTo: {
        name: "Depot",
        gstin: "",
        address: "Dock 4",
        place: "Chennai",
        pinCode: "600001",
        stateCode: "33",
      },
    }) as { billLists: Array<Record<string, unknown>> };
    expect(file.billLists[0]).toMatchObject({
      transType: 2,
      toTrdName: "Buyer",
      toStateCode: 36,
      actualToStateCode: 33,
      toPincode: 600001,
      toPlace: "Chennai",
      toAddr1: "Dock 4",
    });
  });
  it("takes the main HSN code from the item worth the most", () => {
    const file = ewayBillJson({
      ...eway,
      items: [
        { ...eway.items[0]!, hsn: "2302", amount: 5000 },
        { ...eway.items[0]!, hsn: "1006", amount: 90000 },
      ],
    }) as { billLists: Array<Record<string, unknown>> };
    expect(file.billLists[0]!["mainHsnCode"]).toBe(1006);
  });
});

describe("Tally files", () => {
  it("puts ledgers under Tally's groups", () => {
    expect(tallyGroup({ kind: "account", group: "bank" })).toBe("Bank Accounts");
    expect(tallyGroup({ kind: "account", group: "collector" })).toBe("Cash-in-Hand");
    expect(tallyGroup({ kind: "party", group: "farmer" })).toBe("Sundry Creditors");
    expect(tallyGroup({ kind: "party", group: "customer" })).toBe("Sundry Debtors");
    expect(tallyGroup({ kind: "head", group: "income" }, "sales")).toBe("Sales Accounts");
  });
  it("merges two ledgers with one name and writes a debit opening as a negative amount", () => {
    const list = tallyLedgerList(
      [
        { kind: "account", id: "a", name: "Ravi", group: "collector" },
        { kind: "party", id: "p", name: "ravi", group: "customer" },
        { kind: "party", id: "q", name: "A & B Traders", group: "supplier" },
      ],
      [
        { kind: "account", id: "a", name: "Ravi", group: "collector", balance: 200 },
        { kind: "party", id: "p", name: "ravi", group: "customer", balance: 300 },
        { kind: "party", id: "q", name: "A & B Traders", group: "supplier", balance: -750 },
      ],
    );
    expect(list).toEqual([
      { name: "Ravi", parent: "Cash-in-Hand", opening: 500 },
      { name: "A & B Traders", parent: "Sundry Creditors", opening: -750 },
    ]);
    const file = tallyLedgersXml(list);
    expect(file).toContain("<OPENINGBALANCE>-500.00</OPENINGBALANCE>");
    expect(file).toContain("A &amp; B Traders");
    expect(file).toContain("<OPENINGBALANCE>750.00</OPENINGBALANCE>");
  });
  it("writes a ledger with nothing to start with as 0.00, never -0.00", () => {
    const file = tallyLedgersXml([{ name: "Cash", parent: "Cash-in-Hand", opening: 0 }]);
    expect(file).toContain("<OPENINGBALANCE>0.00</OPENINGBALANCE>");
  });
  it("writes an entry with the debit negative and the credit positive", () => {
    const file = tallyVouchersXml([
      {
        number: 12,
        date: "2026-12-30",
        type: "receipt",
        narration: null,
        reference: "UTR1",
        lines: [
          { name: "Cash", debit: 1000, credit: 0 },
          { name: "Buyer", debit: 0, credit: 1000 },
        ],
      },
    ]);
    expect(file).toContain('VCHTYPE="Receipt"');
    expect(file).toContain("<DATE>20261230</DATE>");
    expect(file).toContain(
      "<LEDGERNAME>Cash</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-1000.00</AMOUNT>",
    );
    expect(file).toContain(
      "<LEDGERNAME>Buyer</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>1000.00</AMOUNT>",
    );
  });
});

describe("files and access", () => {
  it("quotes commas and quotes in a CSV sheet", () => {
    expect(toCsv(["Name", "Amount"], [['A, "B"', 5]])).toBe('Name,Amount\r\n"A, ""B""",5');
  });
  it("needs the Books page for the accounts reports", () => {
    expect(getRequiredTabsForRoute("/reports/accounts")).toEqual(["/books"]);
  });
});

describe("refreshing after a saved entry", () => {
  it("covers the statements and every accounts report", () => {
    const keys = BOOKS_QUERY_KEYS.map((key) => key[0]);
    for (const key of [
      "ledger-statement",
      "daybook",
      "trial-balance",
      "head-totals",
      "party-ageing",
      "gst-bills",
      "party-balance",
      "account-balances",
    ]) {
      expect(keys).toContain(key);
    }
  });
});
