// A party has one main type and may have others: one person can be both supplier and customer
// and still have a single ledger. A party can also be switched off, which hides it from pickers
// but never from statements or reports.

export type PartyTypes = {
  party_category?: string | null;
  categories?: string[] | null;
};

export function partyIs(party: PartyTypes, type: string): boolean {
  return party.party_category === type || (party.categories ?? []).includes(type);
}

/** Not switched off. A row read without the column counts as on. */
export function isPartyOn(party: { is_active?: boolean | null }): boolean {
  return party.is_active !== false;
}

/** The types to save: the main one first, then the others, each once. */
export function partyTypesToSave(main: string, others: string[]): string[] {
  return [...new Set([main, ...others])];
}

const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;

/** A typed IFSC in its stored form, or an error when it is not one. Empty stays empty. */
export function normalizeIfsc(raw: string | null | undefined): string | null {
  const value = (raw ?? "").replace(/\s+/g, "").toUpperCase();
  if (!value) return null;
  if (!IFSC_PATTERN.test(value)) throw new Error("IFSC must be 11 characters, like SBIN0001234.");
  return value;
}
