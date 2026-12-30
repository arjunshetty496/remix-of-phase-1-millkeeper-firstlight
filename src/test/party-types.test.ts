import { describe, expect, it } from "vitest";
import { isPartyOn, normalizeIfsc, partyIs, partyTypesToSave } from "@/lib/party-types";
import { buildTruckDirectory } from "@/lib/truck-suggestions";

describe("a party with more than one type", () => {
  it("counts as each of its types", () => {
    const party = { party_category: "supplier", categories: ["supplier", "customer"] };
    expect(partyIs(party, "supplier")).toBe(true);
    expect(partyIs(party, "customer")).toBe(true);
    expect(partyIs(party, "farmer")).toBe(false);
  });
  it("saves the main type first and each type once", () => {
    expect(partyTypesToSave("customer", ["supplier", "customer"])).toEqual([
      "customer",
      "supplier",
    ]);
  });
});

describe("a switched-off party", () => {
  it("is off only when it was switched off", () => {
    expect(isPartyOn({ is_active: false })).toBe(false);
    expect(isPartyOn({})).toBe(true);
  });
  it("and its truck are no longer suggested in Paddy Intake", () => {
    const owner = { id: "a", name: "Ravi", truck_number: "AP07X1", party_category: "truck_owner" };
    const intakes = [{ truck_number: "AP07X1", truck_owner_party_id: "a" }];
    expect(buildTruckDirectory([owner], intakes)).toHaveLength(1);
    expect(buildTruckDirectory([{ ...owner, is_active: false }], intakes)).toEqual([]);
  });
});

describe("IFSC", () => {
  it("is saved in capitals and refused when it is not one", () => {
    expect(normalizeIfsc("sbin 0001234")).toBe("SBIN0001234");
    expect(normalizeIfsc("")).toBeNull();
    expect(() => normalizeIfsc("SBIN123")).toThrow("IFSC");
  });
});
