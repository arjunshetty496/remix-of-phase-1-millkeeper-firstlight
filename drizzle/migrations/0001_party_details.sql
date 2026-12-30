-- More on a party: contact person, second phone, bank account, notes, switched on or off,
-- and every type it has (one party can be both supplier and customer with one balance).
ALTER TABLE public.parties
  ADD COLUMN contact_person text,
  ADD COLUMN alt_phone text,
  ADD COLUMN bank_account_holder text,
  ADD COLUMN bank_name text,
  ADD COLUMN bank_account_number text,
  ADD COLUMN bank_ifsc text,
  ADD COLUMN notes text,
  ADD COLUMN is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN categories public.party_category[] NOT NULL DEFAULT '{}';

UPDATE public.parties SET categories = ARRAY[party_category] WHERE party_category IS NOT NULL;

COMMENT ON COLUMN public.parties.categories IS 'Every type the party has; party_category is the main one and is always included';

-- The main type is always one of the party's types, whichever screen saves the party.
CREATE OR REPLACE FUNCTION public.party_keep_main_category()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.party_category IS NOT NULL AND NOT (NEW.party_category = ANY (NEW.categories)) THEN
    NEW.categories := NEW.party_category || NEW.categories;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE TRIGGER trg_party_keep_main_category
  BEFORE INSERT OR UPDATE ON public.parties
  FOR EACH ROW EXECUTE FUNCTION public.party_keep_main_category();

CREATE INDEX idx_parties_categories ON public.parties USING gin (categories);

CREATE OR REPLACE VIEW public.party_balances WITH (security_invoker = true) AS
SELECT p.id AS party_id,
    p.name,
    p.party_category,
    CASE WHEN p.opening_balance_side = 'cr' THEN - p.opening_balance ELSE p.opening_balance END
      AS opening_balance,
    COALESCE(l.debit, 0::numeric) AS total_debit,
    COALESCE(l.credit, 0::numeric) AS total_credit,
    CASE WHEN p.opening_balance_side = 'cr' THEN - p.opening_balance ELSE p.opening_balance END
      + COALESCE(l.debit, 0::numeric) - COALESCE(l.credit, 0::numeric) AS balance,
    p.categories
FROM public.parties p
LEFT JOIN (
  SELECT ll.party_id, sum(ll.debit) AS debit, sum(ll.credit) AS credit
  FROM public.ledger_lines ll
  JOIN public.ledger_vouchers v ON v.id = ll.voucher_id AND v.status = 'posted'
  WHERE ll.party_id IS NOT NULL
  GROUP BY ll.party_id
) l ON l.party_id = p.id;
