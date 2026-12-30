import { describe, expect, it } from "vitest";
import { millSetupPayload, type MillSetupForm } from "@/lib/mill-setup";
import { moneyPosition } from "@/lib/money-position";

const form: MillSetupForm = {
  date: "2026-12-30",
  business: {
    name: "Mill",
    address: "",
    place: "",
    pincode: "522 001",
    gstin: "",
    stateCode: "37",
    phone: "",
  },
  accounts: [
    { id: 1, name: "Cash in hand", kind: "cash", holderId: "", amount: "5000" },
    { id: 2, name: "", kind: "bank", holderId: "", amount: "" },
  ],
  parties: [
    { id: 1, name: "Alpha", category: "customer", amount: "1200", side: "dr" },
    { id: 2, name: "Ravi", category: "farmer", amount: "800", side: "cr" },
  ],
  stock: { paddy: "120.5", rice: "" },
};

describe("Set Up Your Mill", () => {
  it("sends accounts, parties with their side, and stock, and leaves blank rows out", () => {
    const payload = millSetupPayload(form);
    expect(payload.accounts).toEqual([
      { name: "Cash in hand", kind: "cash", holder_user_id: null, opening_balance: 5000 },
    ]);
    expect(
      payload.parties.map((row) => [row.name, row.opening_balance, row.opening_balance_side]),
    ).toEqual([
      ["Alpha", 1200, "dr"],
      ["Ravi", 800, "cr"],
    ]);
    expect(payload.stock).toEqual([{ product: "paddy", quantity: 120.5 }]);
    expect(payload.business.business_pincode).toBe("522001");
  });
  it("refuses an amount without a name and one name listed twice", () => {
    const party = form.parties[0]!;
    expect(() => millSetupPayload({ ...form, parties: [{ ...party, name: " " }] })).toThrow(
      "Every party needs a name.",
    );
    expect(() =>
      millSetupPayload({ ...form, parties: [party, { ...party, id: 3, name: "ALPHA" }] }),
    ).toThrow("listed twice");
  });
  it("asks who holds a collection boy's cash", () => {
    expect(() =>
      millSetupPayload({
        ...form,
        accounts: [{ id: 1, name: "Ravi cash", kind: "collector", holderId: "", amount: "10" }],
      }),
    ).toThrow("Choose the person");
  });
});

describe("Dashboard money cards", () => {
  it("counts collection boys as cash and UPI as bank, and never nets what is owed", () => {
    const account = (kind: string, balance: number, is_active = true) => ({
      kind,
      is_active,
      opening_balance: balance,
      total_in: 0,
      total_out: 0,
      balance,
    });
    const result = moneyPosition(
      [
        account("cash", 100),
        account("collector", 50),
        account("bank", 700),
        account("upi", 30),
        account("cash", 999, false),
      ],
      [{ balance: 1200 }, { balance: -800 }],
    );
    expect([result.cash.balance, result.bank.balance, result.receivable, result.payable]).toEqual([
      150, 730, 1200, 800,
    ]);
  });
});
