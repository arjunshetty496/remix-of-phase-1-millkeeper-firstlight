import { describe, expect, it } from "vitest";
import {
  balanceAfterEntry,
  canConfirmEntries,
  modeForAccount,
  balanceSide,
  entryNeedsApproval,
  isPincode,
  normalizeGstin,
  signedOpening,
  stateFromGstin,
  withRunningBalance,
} from "@/lib/accounts";
import { getDefaultTabsForRole } from "@/lib/tab-access";

describe("who needs approval for a money entry", () => {
  it("follows the Settings default when the person has no rule of their own", () => {
    expect(
      entryNeedsApproval({ isOwner: false, userRule: null, defaultRule: "approve_first" }),
    ).toBe(true);
    expect(
      entryNeedsApproval({ isOwner: false, userRule: null, defaultRule: "post_immediately" }),
    ).toBe(false);
  });

  it("lets a person's own rule win over the default", () => {
    expect(
      entryNeedsApproval({
        isOwner: false,
        userRule: "post_immediately",
        defaultRule: "approve_first",
      }),
    ).toBe(false);
    expect(
      entryNeedsApproval({
        isOwner: false,
        userRule: "approve_first",
        defaultRule: "post_immediately",
      }),
    ).toBe(true);
  });

  it("waits for approval when nothing is set, and never for an Owner", () => {
    expect(entryNeedsApproval({ isOwner: false, userRule: null, defaultRule: null })).toBe(true);
    expect(
      entryNeedsApproval({
        isOwner: true,
        userRule: "approve_first",
        defaultRule: "approve_first",
      }),
    ).toBe(false);
  });
});

describe("balances", () => {
  it("shows what a party owes as Dr and what the mill owes as Cr", () => {
    expect(balanceSide(450000)).toEqual({ amount: 450000, side: "Dr", meaning: "Receivable" });
    expect(balanceSide(-120000)).toEqual({ amount: 120000, side: "Cr", meaning: "Payable" });
    expect(balanceSide(0)).toEqual({ amount: 0, side: "", meaning: "Settled" });
  });

  it("counts a Cr opening balance as owed by the mill", () => {
    expect(signedOpening(5000, "dr")).toBe(5000);
    expect(signedOpening(5000, "cr")).toBe(-5000);
  });

  it("runs the balance from the opening balance through each line", () => {
    const rows = withRunningBalance(1000, [
      { debit: 500, credit: 0 },
      { debit: 0, credit: 1200.5 },
    ]);
    expect(rows.map((row) => row.balance)).toEqual([1500, 299.5]);
  });
});

describe("GST details", () => {
  it("stores a GSTIN in capitals and refuses one that is not a GSTIN", () => {
    expect(normalizeGstin(" 37abcde1234f1z5 ")).toBe("37ABCDE1234F1Z5");
    expect(normalizeGstin("")).toBeNull();
    expect(() => normalizeGstin("37ABCDE1234")).toThrow("GSTIN must be 15 characters");
  });

  it("reads the state from the first two digits of a GSTIN", () => {
    expect(stateFromGstin("37ABCDE1234F1Z5")?.name).toBe("Andhra Pradesh");
    expect(stateFromGstin("36")?.name).toBe("Telangana");
    expect(stateFromGstin("99ABC")).toBeNull();
  });
});

describe("the Accounts page", () => {
  it("is given to Owners and accountants by default, not to other roles", () => {
    expect(getDefaultTabsForRole("accounts")).toContain("/accounts");
    expect(getDefaultTabsForRole("owner")).toContain("/accounts");
    expect(getDefaultTabsForRole("sales_executive")).not.toContain("/accounts");
  });
});

describe("collections and payments", () => {
  it("lowers what a party owes when money is received from it", () => {
    expect(balanceAfterEntry(450000, "receive", 50000)).toBe(400000);
    // Receiving more than is owed leaves the mill owing the party.
    expect(balanceSide(balanceAfterEntry(1000, "receive", 1500))).toEqual({
      amount: 500,
      side: "Cr",
      meaning: "Payable",
    });
  });

  it("lowers what the mill owes when money is paid to a party", () => {
    expect(balanceAfterEntry(-120000, "pay", 20000)).toBe(-100000);
  });

  it("lets only Owners and accountants confirm entries", () => {
    expect(canConfirmEntries(["owner"])).toBe(true);
    expect(canConfirmEntries(["accounts"])).toBe(true);
    expect(canConfirmEntries(["sales_executive", "intake_clerk"])).toBe(false);
    expect(canConfirmEntries(undefined)).toBe(false);
  });

  it("starts on the mode that fits the account", () => {
    expect(modeForAccount("collector")).toBe("cash");
    expect(modeForAccount("bank")).toBe("bank");
    expect(modeForAccount("upi")).toBe("upi");
  });
});

describe("PIN code in the business profile", () => {
  it("is six digits and does not start with 0", () => {
    expect(isPincode("522001")).toBe(true);
    for (const wrong of ["", "52200", "5220011", "022001", "52200A"]) {
      expect(isPincode(wrong)).toBe(false);
    }
  });
});
