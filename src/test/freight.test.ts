import { describe, expect, it } from "vitest";
import { freightChoices, readFreightChoice } from "@/lib/freight";

describe("who bears a truck's freight", () => {
  it("offers Us or Supplier on Intake and Us or Buyer on Sales", () => {
    expect(freightChoices("intake")).toEqual(["us", "supplier"]);
    expect(freightChoices("sale")).toEqual(["us", "buyer"]);
  });

  it("leaves the decision for Pending Amounts when nothing is chosen", () => {
    expect(
      readFreightChoice({ source: "intake", borneBy: "", amount: "500", hasTransporter: true }),
    ).toBeNull();
  });

  it("owes nothing when the supplier or the buyer bears the freight", () => {
    expect(
      readFreightChoice({
        source: "intake",
        borneBy: "supplier",
        amount: "500",
        hasTransporter: true,
      }),
    ).toEqual({ borneBy: "supplier", amount: 0 });
    expect(
      readFreightChoice({ source: "sale", borneBy: "buyer", amount: "500", hasTransporter: false }),
    ).toEqual({ borneBy: "buyer", amount: 0 });
  });

  it("keeps the amount when the mill bears it, and waits when no amount is typed", () => {
    expect(
      readFreightChoice({ source: "sale", borneBy: "us", amount: "1250.5", hasTransporter: true }),
    ).toEqual({ borneBy: "us", amount: 1250.5 });
    expect(
      readFreightChoice({ source: "sale", borneBy: "us", amount: "", hasTransporter: false }),
    ).toEqual({ borneBy: "us", amount: 0 });
  });

  it("refuses an amount with no transporter to owe it to, and a buyer on Intake", () => {
    expect(() =>
      readFreightChoice({ source: "intake", borneBy: "us", amount: "900", hasTransporter: false }),
    ).toThrow("truck owner");
    expect(() =>
      readFreightChoice({ source: "intake", borneBy: "buyer", amount: "", hasTransporter: true }),
    ).toThrow("Choose who bears the freight.");
  });
});
