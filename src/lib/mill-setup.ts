// "Set Up Your Mill": turns what the Owner typed into what `save_mill_setup` takes.
// Blank rows are left out; anything half filled in is explained instead of dropped.
import { amountOrZero, isPincode, normalizeGstin, type AccountKind } from "./accounts";
import { stateByCode } from "./indian-states";

export const SETUP_PRODUCTS = [
  { key: "paddy", label: "Paddy" },
  { key: "rice", label: "Rice" },
  { key: "bran", label: "Bran" },
  { key: "broken_rice", label: "Broken Rice" },
  { key: "husk", label: "Husk" },
] as const;

export const SETUP_PARTY_TYPES = [
  { key: "customer", label: "Customer" },
  { key: "supplier", label: "Supplier" },
  { key: "farmer", label: "Farmer" },
  { key: "broker", label: "Broker" },
  { key: "truck_owner", label: "Transporter / Truck Owner" },
  { key: "service_provider", label: "Service Provider" },
  { key: "government", label: "Government" },
] as const;

export type SetupAccount = {
  id: number;
  name: string;
  kind: AccountKind;
  holderId: string;
  amount: string;
};
export type SetupParty = {
  id: number;
  name: string;
  category: string;
  amount: string;
  /** "dr" = they owe us, "cr" = we owe them. */
  side: "dr" | "cr";
};
export type SetupBusiness = {
  name: string;
  address: string;
  place: string;
  pincode: string;
  gstin: string;
  stateCode: string;
  phone: string;
};
export type MillSetupForm = {
  date: string;
  business: SetupBusiness;
  accounts: SetupAccount[];
  parties: SetupParty[];
  stock: Record<string, string>;
};

function refuseRepeats(names: string[], what: string) {
  const seen = new Set<string>();
  for (const name of names) {
    const key = name.toLowerCase();
    if (seen.has(key)) throw new Error(`${what} "${name}" is listed twice.`);
    seen.add(key);
  }
}

export function millSetupPayload(form: MillSetupForm) {
  if (!form.date) throw new Error("Enter the date these figures are for.");

  const pincode = form.business.pincode.replace(/\s/g, "");
  if (pincode && !isPincode(pincode)) throw new Error("PIN code must be 6 digits");
  const state = stateByCode(form.business.stateCode);

  const accounts = form.accounts
    .filter((row) => row.name.trim() !== "" || row.amount.trim() !== "")
    .map((row) => {
      const name = row.name.trim();
      if (!name) throw new Error("Every account needs a name.");
      if (row.kind === "collector" && !row.holderId) {
        throw new Error(`Choose the person who holds the cash of "${name}".`);
      }
      return {
        name,
        kind: row.kind,
        holder_user_id: row.kind === "collector" ? row.holderId : null,
        opening_balance: amountOrZero(row.amount),
      };
    });
  refuseRepeats(
    accounts.map((row) => row.name),
    "The account",
  );

  const parties = form.parties
    .filter((row) => row.name.trim() !== "" || row.amount.trim() !== "")
    .map((row) => {
      const name = row.name.trim();
      if (!name) throw new Error("Every party needs a name.");
      return {
        name,
        party_category: row.category,
        opening_balance: amountOrZero(row.amount),
        opening_balance_side: row.side,
      };
    });
  refuseRepeats(
    parties.map((row) => row.name),
    "The party",
  );

  const stock = SETUP_PRODUCTS.map(({ key }) => {
    const quantity = Number(form.stock[key] || 0);
    if (!Number.isFinite(quantity) || quantity < 0) throw new Error("Stock cannot be negative.");
    return { product: key, quantity };
  }).filter((row) => row.quantity > 0);

  return {
    opening_date: form.date,
    business: {
      business_name: form.business.name.trim(),
      business_address: form.business.address.trim(),
      business_place: form.business.place.trim(),
      business_pincode: pincode,
      business_gstin: normalizeGstin(form.business.gstin),
      business_state_name: state?.name ?? null,
      business_state_code: state?.code ?? null,
      business_phone: form.business.phone.trim(),
    },
    accounts,
    parties,
    stock,
  };
}
