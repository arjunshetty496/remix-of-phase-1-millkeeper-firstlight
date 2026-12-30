import { describe, expect, it } from "vitest";
import {
  amountInWords,
  computeInvoice,
  hsnSummary,
  quantityByUnit,
  splitHsnTax,
} from "@/lib/invoice";
import { getDefaultTabsForRole, getRequiredTabsForRoute } from "@/lib/tab-access";

const rice = {
  description: "Rice",
  hsn: "1006",
  bags: 500,
  quantity: 250,
  rate: 5068,
  gst_rate: 5,
};

describe("amount in words on a bill", () => {
  it("writes lakhs and thousands the Indian way", () => {
    expect(amountInWords(1267000)).toBe("INR Twelve Lakh Sixty Seven Thousand Only");
    expect(amountInWords(10000000)).toBe("INR One Crore Only");
    expect(amountInWords(115)).toBe("INR One Hundred Fifteen Only");
  });
  it("adds paise when there are any", () => {
    expect(amountInWords(1050.5)).toBe("INR One Thousand Fifty and Fifty paise Only");
  });
});

describe("bill amounts", () => {
  it("charges no GST on a Bill of Supply even when the item has a GST rate", () => {
    const bill = computeInvoice({
      kind: "bill_of_supply",
      items: [rice],
      sellerStateCode: "37",
      buyerStateCode: "36",
    });
    expect(bill.taxable).toBe(1267000);
    expect(bill.tax).toBe(0);
    expect(bill.total).toBe(1267000);
  });

  it("splits GST into CGST and SGST for a buyer in the same state", () => {
    const bill = computeInvoice({
      kind: "tax_invoice",
      items: [rice],
      sellerStateCode: "37",
      buyerStateCode: "37",
    });
    expect(bill.cgst).toBe(31675);
    expect(bill.sgst).toBe(31675);
    expect(bill.igst).toBe(0);
    expect(bill.total).toBe(1330350);
  });

  it("charges IGST for a buyer in another state", () => {
    const bill = computeInvoice({
      kind: "tax_invoice",
      items: [rice],
      sellerStateCode: "37",
      buyerStateCode: "36",
    });
    expect(bill.igst).toBe(63350);
    expect(bill.cgst).toBe(0);
  });

  it("rounds the total to the rupee and shows the difference as round off", () => {
    const bill = computeInvoice({
      kind: "bill_of_supply",
      items: [{ ...rice, quantity: 10.255, rate: 3333.33 }],
      sellerStateCode: "37",
      buyerStateCode: "37",
    });
    expect(bill.taxable).toBe(34183.3);
    expect(bill.total).toBe(34183);
    expect(bill.roundOff).toBe(-0.3);
  });

  it("sums the tax table by HSN and rate", () => {
    const bill = computeInvoice({
      kind: "tax_invoice",
      items: [
        rice,
        { ...rice, quantity: 10, rate: 100 },
        { ...rice, hsn: "2302", quantity: 1, rate: 200 },
      ],
      sellerStateCode: "37",
      buyerStateCode: "37",
    });
    expect(hsnSummary(bill.lines)).toEqual([
      { hsn: "1006", gstRate: 5, taxable: 1268000, tax: 63400 },
      { hsn: "2302", gstRate: 5, taxable: 200, tax: 10 },
    ]);
  });
});

describe("who gets the Bills page", () => {
  it("is given to Owners, accountants and sales staff by default", () => {
    expect(getDefaultTabsForRole("owner")).toContain("/invoices");
    expect(getDefaultTabsForRole("accounts")).toContain("/invoices");
    expect(getDefaultTabsForRole("sales_executive")).toContain("/invoices");
    expect(getDefaultTabsForRole("production_operator")).not.toContain("/invoices");
  });
  it("covers the pages of one bill", () => {
    expect(getRequiredTabsForRoute("/invoices/new")).toEqual(["/invoices"]);
  });
});

describe("Central and State tax in the HSN table", () => {
  it("puts the odd paisa on the State side, as the bill total does", () => {
    expect(splitHsnTax([{ hsn: "1006", gstRate: 5, taxable: 1, tax: 0.05 }])).toEqual([
      { central: 0.03, state: 0.02 },
    ]);
  });
  it("adds up to the bill's CGST and SGST over several rows", () => {
    const rows = [
      { hsn: "1006", gstRate: 5, taxable: 1, tax: 0.05 },
      { hsn: "2302", gstRate: 5, taxable: 1, tax: 0.05 },
      { hsn: "1213", gstRate: 5, taxable: 1, tax: 0.05 },
    ];
    const parts = splitHsnTax(rows);
    const central = parts.reduce((sum, part) => sum + part.central, 0);
    const state = parts.reduce((sum, part) => sum + part.state, 0);
    // The bill: tax 0.15, CGST 0.08, SGST 0.07.
    expect(central).toBeCloseTo(0.08, 5);
    expect(state).toBeCloseTo(0.07, 5);
    parts.forEach((part, index) =>
      expect(part.central + part.state).toBeCloseTo(rows[index]?.tax ?? 0, 5),
    );
  });
});

describe("the Total row of a bill", () => {
  it("adds each unit on its own", () => {
    expect(
      quantityByUnit([
        { quantity: 10.5, unit: "Qtl" },
        { quantity: 40, unit: "Bag" },
        { quantity: 2.25, unit: "qtl" },
        { quantity: 1 },
      ]),
    ).toEqual([
      { unit: "Qtl", quantity: 13.75 },
      { unit: "Bag", quantity: 40 },
    ]);
  });
});
