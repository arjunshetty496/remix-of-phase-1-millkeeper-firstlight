// Shared rules of the accounts screens: which side a balance is on, who needs approval,
// and the checks on GST details. The database holds the same approval rule in
// `entry_needs_approval`; change both together.
import { stateByCode } from "./indian-states";

export const ACCOUNT_KINDS = ["cash", "bank", "upi", "collector"] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];
export const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = {
  cash: "Cash",
  bank: "Bank",
  upi: "UPI",
  collector: "Collection boy cash",
};

export const APPROVAL_RULES = ["approve_first", "post_immediately"] as const;
export type ApprovalRule = (typeof APPROVAL_RULES)[number];
export const APPROVAL_RULE_LABEL: Record<ApprovalRule, string> = {
  approve_first: "Needs approval first",
  post_immediately: "Updates immediately",
};

/**
 * Whether a money entry made by this person waits for the accountant. An Owner never waits;
 * a person's own rule wins over the default in Settings; with neither, it waits.
 */
export function entryNeedsApproval(input: {
  isOwner: boolean;
  userRule: ApprovalRule | null | undefined;
  defaultRule: ApprovalRule | null | undefined;
}): boolean {
  if (input.isOwner) return false;
  return (input.userRule ?? input.defaultRule ?? "approve_first") === "approve_first";
}

export type BalanceSide = "Dr" | "Cr" | "";

/** A party balance: above zero the party owes the mill (Dr), below zero the mill owes it (Cr). */
export function balanceSide(balance: number | string | null | undefined): {
  amount: number;
  side: BalanceSide;
  meaning: "Receivable" | "Payable" | "Settled";
} {
  const value = Math.round(Number(balance ?? 0) * 100) / 100;
  if (value > 0) return { amount: value, side: "Dr", meaning: "Receivable" };
  if (value < 0) return { amount: -value, side: "Cr", meaning: "Payable" };
  return { amount: 0, side: "", meaning: "Settled" };
}

/** The opening balance as one signed number: Dr is positive, Cr negative. */
export function signedOpening(amount: number | string | null | undefined, side: string): number {
  const value = Math.abs(Number(amount ?? 0)) || 0;
  return side === "cr" ? -value : value;
}

export type LedgerLine = { debit: number | string; credit: number | string };

/** Each line with the balance after it, starting from the opening balance. */
export function withRunningBalance<T extends LedgerLine>(
  opening: number,
  lines: T[],
): Array<T & { balance: number }> {
  let balance = opening;
  return lines.map((line) => {
    balance = Math.round((balance + Number(line.debit) - Number(line.credit)) * 100) / 100;
    return { ...line, balance };
  });
}

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

/** A typed GSTIN in its stored form, or an error when it is not a GSTIN. Empty stays empty. */
export function normalizeGstin(raw: string | null | undefined): string | null {
  const value = (raw ?? "").replace(/\s+/g, "").toUpperCase();
  if (!value) return null;
  if (!GSTIN_PATTERN.test(value)) {
    throw new Error("GSTIN must be 15 characters, like 37ABCDE1234F1Z5.");
  }
  return value;
}

export function normalizePan(raw: string | null | undefined): string | null {
  const value = (raw ?? "").replace(/\s+/g, "").toUpperCase();
  if (!value) return null;
  if (!PAN_PATTERN.test(value)) throw new Error("PAN must be 10 characters, like ABCDE1234F.");
  return value;
}

/** The state a GSTIN belongs to (its first two digits), when it is a known state code. */
export function stateFromGstin(raw: string | null | undefined) {
  const value = (raw ?? "").replace(/\s+/g, "");
  return value.length >= 2 ? stateByCode(value.slice(0, 2)) : null;
}

export function amountOrZero(raw: string | number | null | undefined): number {
  const value = Number(raw ?? 0);
  if (!Number.isFinite(value) || value < 0) throw new Error("Amount cannot be negative.");
  return Math.round(value * 100) / 100;
}

export const MONEY_DIRECTIONS = ["receive", "pay"] as const;
export type MoneyDirection = (typeof MONEY_DIRECTIONS)[number];

export const MONEY_MODES = ["cash", "bank", "upi", "cheque"] as const;
export type MoneyMode = (typeof MONEY_MODES)[number];
export const MONEY_MODE_LABEL: Record<MoneyMode, string> = {
  cash: "Cash",
  bank: "Bank transfer",
  upi: "UPI",
  cheque: "Cheque",
};

/** The mode an account is normally used with; the person can still change it. */
export function modeForAccount(kind: string | null | undefined): MoneyMode {
  if (kind === "bank") return "bank";
  if (kind === "upi") return "upi";
  return "cash";
}

/**
 * The party's balance once the entry counts: money received lowers what the party owes us,
 * money paid lowers what we owe the party.
 */
export function balanceAfterEntry(
  balance: number | string | null | undefined,
  direction: MoneyDirection,
  amount: number | string | null | undefined,
): number {
  const current = Number(balance ?? 0) || 0;
  const value = Math.abs(Number(amount ?? 0)) || 0;
  return Math.round((direction === "receive" ? current - value : current + value) * 100) / 100;
}

/** Owners and accountants confirm or reject entries that wait for approval. */
export function canConfirmEntries(roles: readonly string[] | undefined): boolean {
  return (roles ?? []).some((role) => role === "owner" || role === "accounts");
}

export const ENTRY_STATUS_LABEL: Record<string, string> = {
  pending: "Waiting for approval",
  posted: "Updated",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

const PROOF_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/gif": "gif",
  "application/pdf": "pdf",
};

/** The file ending a proof is stored under: from the kind of file, else from its name, else jpg. */
export function proofExtension(file: { name: string; type: string }): string {
  const byType = PROOF_TYPES[file.type.toLowerCase()];
  if (byType) return byType;
  const ending = /\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1];
  return ending ? ending.toLowerCase() : "jpg";
}

/** An Indian PIN code: six digits, not starting with 0. */
export const isPincode = (value: string) => /^[1-9]\d{5}$/.test(value);
