-- Accounts, phase 1: business profile, approval rule, fuller party details,
-- own cash/bank accounts with opening balances, and the double-entry ledger.

-- 1. Business profile and invoice set-up (one row, id 1) -------------------------------
ALTER TABLE public.mill_settings
  ADD COLUMN IF NOT EXISTS business_name text,
  ADD COLUMN IF NOT EXISTS business_address text,
  ADD COLUMN IF NOT EXISTS business_gstin text,
  ADD COLUMN IF NOT EXISTS business_pan text,
  ADD COLUMN IF NOT EXISTS business_state_name text,
  ADD COLUMN IF NOT EXISTS business_state_code text,
  ADD COLUMN IF NOT EXISTS business_phone text,
  ADD COLUMN IF NOT EXISTS business_email text,
  ADD COLUMN IF NOT EXISTS fssai_number text,
  ADD COLUMN IF NOT EXISTS fssai_valid_till date,
  ADD COLUMN IF NOT EXISTS bank_account_holder text,
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS bank_account_number text,
  ADD COLUMN IF NOT EXISTS bank_branch_ifsc text,
  ADD COLUMN IF NOT EXISTS bank_swift text,
  ADD COLUMN IF NOT EXISTS invoice_declaration text,
  ADD COLUMN IF NOT EXISTS invoice_prefix text,
  ADD COLUMN IF NOT EXISTS invoice_next_number integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS entry_approval_default text NOT NULL DEFAULT 'approve_first';

ALTER TABLE public.mill_settings
  ADD CONSTRAINT mill_settings_entry_approval_default_check
  CHECK (entry_approval_default IN ('approve_first', 'post_immediately'));
ALTER TABLE public.mill_settings
  ADD CONSTRAINT mill_settings_invoice_next_number_check CHECK (invoice_next_number >= 1);

-- 2. Per-person approval rule (no row = follow the default in Settings) ------------------
CREATE TABLE public.user_entry_approvals (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  rule text NOT NULL CHECK (rule IN ('approve_first', 'post_immediately')),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_entry_approvals TO authenticated;
GRANT ALL ON public.user_entry_approvals TO service_role;
ALTER TABLE public.user_entry_approvals ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_entry_approvals_read_staff ON public.user_entry_approvals
  FOR SELECT TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid()))));
CREATE POLICY user_entry_approvals_insert_owner ON public.user_entry_approvals
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_owner((SELECT auth.uid()))));
CREATE POLICY user_entry_approvals_update_owner ON public.user_entry_approvals
  FOR UPDATE TO authenticated USING ((SELECT public.is_owner((SELECT auth.uid()))))
  WITH CHECK ((SELECT public.is_owner((SELECT auth.uid()))));
CREATE POLICY user_entry_approvals_delete_owner ON public.user_entry_approvals
  FOR DELETE TO authenticated USING ((SELECT public.is_owner((SELECT auth.uid()))));

-- Whether a money entry made by this person waits for approval. Owners never wait.
CREATE OR REPLACE FUNCTION public.entry_needs_approval(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT CASE
    WHEN public.is_owner(p_user_id) THEN false
    ELSE COALESCE(
      (SELECT a.rule FROM public.user_entry_approvals a WHERE a.user_id = p_user_id),
      (SELECT s.entry_approval_default FROM public.mill_settings s WHERE s.id = 1),
      'approve_first'
    ) = 'approve_first'
  END
$function$;
REVOKE EXECUTE ON FUNCTION public.entry_needs_approval(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.entry_needs_approval(uuid) TO authenticated, service_role;

-- 3. Party details for bills and ledgers --------------------------------------------------
ALTER TYPE public.party_category ADD VALUE IF NOT EXISTS 'farmer';
ALTER TYPE public.party_category ADD VALUE IF NOT EXISTS 'broker';

ALTER TABLE public.parties
  ADD COLUMN IF NOT EXISTS gstin text,
  ADD COLUMN IF NOT EXISTS pan text,
  ADD COLUMN IF NOT EXISTS state_name text,
  ADD COLUMN IF NOT EXISTS state_code text,
  ADD COLUMN IF NOT EXISTS pin_code text,
  ADD COLUMN IF NOT EXISTS billing_address text,
  ADD COLUMN IF NOT EXISTS shipping_address text,
  ADD COLUMN IF NOT EXISTS fssai_number text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS whatsapp text,
  ADD COLUMN IF NOT EXISTS opening_balance numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS opening_balance_side text NOT NULL DEFAULT 'dr';
ALTER TABLE public.parties
  ADD CONSTRAINT parties_opening_balance_check CHECK (opening_balance >= 0);
ALTER TABLE public.parties
  ADD CONSTRAINT parties_opening_balance_side_check CHECK (opening_balance_side IN ('dr', 'cr'));

-- 4. Our own money accounts --------------------------------------------------------------
CREATE TABLE public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (btrim(name) <> ''),
  kind text NOT NULL CHECK (kind IN ('cash', 'bank', 'upi', 'collector')),
  bank_name text,
  account_number text,
  ifsc text,
  account_holder text,
  holder_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  opening_balance numeric NOT NULL DEFAULT 0,
  opening_date date NOT NULL DEFAULT CURRENT_DATE,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX accounts_name_key ON public.accounts (lower(btrim(name)));
CREATE INDEX accounts_holder_user_id_idx ON public.accounts (holder_user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts TO authenticated;
GRANT ALL ON public.accounts TO service_role;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY accounts_read_staff ON public.accounts
  FOR SELECT TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid()))));
CREATE POLICY accounts_insert_accounts_tab ON public.accounts
  FOR INSERT TO authenticated WITH CHECK (EXISTS (
    SELECT 1 FROM public.user_tab_permissions p
    WHERE p.user_id = (SELECT auth.uid()) AND p.tab_path = '/accounts'));
CREATE POLICY accounts_update_accounts_tab ON public.accounts
  FOR UPDATE TO authenticated USING (EXISTS (
    SELECT 1 FROM public.user_tab_permissions p
    WHERE p.user_id = (SELECT auth.uid()) AND p.tab_path = '/accounts'))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.user_tab_permissions p
    WHERE p.user_id = (SELECT auth.uid()) AND p.tab_path = '/accounts'));
CREATE POLICY accounts_delete_accounts_tab ON public.accounts
  FOR DELETE TO authenticated USING (EXISTS (
    SELECT 1 FROM public.user_tab_permissions p
    WHERE p.user_id = (SELECT auth.uid()) AND p.tab_path = '/accounts'));

-- 5. Ledger heads: what money was for (sales, purchases, expenses, loans ...) -------------
CREATE TABLE public.ledger_heads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  nature text NOT NULL CHECK (nature IN ('income', 'expense', 'asset', 'liability', 'equity')),
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ledger_heads TO authenticated;
GRANT ALL ON public.ledger_heads TO service_role;
ALTER TABLE public.ledger_heads ENABLE ROW LEVEL SECURITY;
CREATE POLICY ledger_heads_read_staff ON public.ledger_heads
  FOR SELECT TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid()))));

INSERT INTO public.ledger_heads (key, name, nature, is_system) VALUES
  ('sales', 'Sales', 'income', true),
  ('purchases', 'Purchases', 'expense', true),
  ('freight_inward', 'Freight inward', 'expense', true),
  ('freight_outward', 'Freight outward', 'expense', true),
  ('expense_labour', 'Labour', 'expense', true),
  ('expense_raw_materials', 'Raw materials', 'expense', true),
  ('expense_diesel', 'Diesel', 'expense', true),
  ('expense_electricity', 'Electricity', 'expense', true),
  ('expense_maintenance', 'Maintenance', 'expense', true),
  ('expense_transport', 'Transport', 'expense', true),
  ('expense_packaging', 'Packaging', 'expense', true),
  ('expense_processing', 'Processing', 'expense', true),
  ('expense_utilities', 'Utilities', 'expense', true),
  ('expense_miscellaneous', 'Miscellaneous', 'expense', true),
  ('interest_paid', 'Interest paid', 'expense', true),
  ('interest_received', 'Interest received', 'income', true),
  ('rate_difference', 'Rate difference and rebates', 'expense', true),
  ('round_off', 'Round off', 'expense', true),
  ('loans_taken', 'Loans taken', 'liability', true),
  ('loans_given', 'Loans given', 'asset', true),
  ('gst_output_cgst', 'Output CGST', 'liability', true),
  ('gst_output_sgst', 'Output SGST', 'liability', true),
  ('gst_output_igst', 'Output IGST', 'liability', true),
  ('capital', 'Capital', 'equity', true);

-- 6. Vouchers and their debit / credit lines ---------------------------------------------
CREATE SEQUENCE public.ledger_voucher_number_seq;
CREATE TABLE public.ledger_vouchers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_number bigint NOT NULL UNIQUE DEFAULT nextval('public.ledger_voucher_number_seq'),
  voucher_date date NOT NULL DEFAULT CURRENT_DATE,
  voucher_type text NOT NULL CHECK (voucher_type IN (
    'receipt', 'payment', 'contra', 'journal', 'sale', 'purchase', 'freight', 'expense',
    'loan', 'party_settlement', 'debit_note', 'credit_note')),
  status text NOT NULL DEFAULT 'posted'
    CHECK (status IN ('pending', 'posted', 'rejected', 'cancelled')),
  narration text,
  reference text,
  proof_path text,
  source_table text,
  source_id uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text
);
ALTER SEQUENCE public.ledger_voucher_number_seq OWNED BY public.ledger_vouchers.voucher_number;
CREATE INDEX ledger_vouchers_date_idx ON public.ledger_vouchers (voucher_date, voucher_number);
CREATE INDEX ledger_vouchers_status_idx ON public.ledger_vouchers (status);
CREATE INDEX ledger_vouchers_source_idx ON public.ledger_vouchers (source_table, source_id);

CREATE TABLE public.ledger_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  voucher_id uuid NOT NULL REFERENCES public.ledger_vouchers(id) ON DELETE CASCADE,
  line_no integer NOT NULL,
  account_id uuid REFERENCES public.accounts(id) ON DELETE RESTRICT,
  party_id uuid REFERENCES public.parties(id) ON DELETE RESTRICT,
  head_id uuid REFERENCES public.ledger_heads(id) ON DELETE RESTRICT,
  debit numeric NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit numeric NOT NULL DEFAULT 0 CHECK (credit >= 0),
  note text,
  CONSTRAINT ledger_lines_one_side CHECK ((debit > 0) <> (credit > 0)),
  CONSTRAINT ledger_lines_one_target CHECK (num_nonnulls(account_id, party_id, head_id) = 1),
  CONSTRAINT ledger_lines_voucher_line_key UNIQUE (voucher_id, line_no)
);
CREATE INDEX ledger_lines_account_id_idx ON public.ledger_lines (account_id);
CREATE INDEX ledger_lines_party_id_idx ON public.ledger_lines (party_id);
CREATE INDEX ledger_lines_head_id_idx ON public.ledger_lines (head_id);

-- Read for staff; nothing is written from the browser, only by database functions.
GRANT SELECT ON public.ledger_vouchers, public.ledger_lines TO authenticated;
GRANT ALL ON public.ledger_vouchers, public.ledger_lines TO service_role;
ALTER TABLE public.ledger_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY ledger_vouchers_read_staff ON public.ledger_vouchers
  FOR SELECT TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid()))));
CREATE POLICY ledger_lines_read_staff ON public.ledger_lines
  FOR SELECT TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid()))));

-- Whoever writes the lines, a voucher's debits must equal its credits when the change ends.
CREATE OR REPLACE FUNCTION public.ledger_voucher_must_balance()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE
  v_voucher_id uuid := COALESCE(NEW.voucher_id, OLD.voucher_id);
  v_debit numeric;
  v_credit numeric;
  v_count integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ledger_vouchers WHERE id = v_voucher_id) THEN
    RETURN NULL;
  END IF;
  SELECT COALESCE(sum(debit), 0), COALESCE(sum(credit), 0), count(*)
    INTO v_debit, v_credit, v_count
  FROM public.ledger_lines WHERE voucher_id = v_voucher_id;
  IF v_count < 2 OR v_debit <> v_credit THEN
    RAISE EXCEPTION 'Voucher is not balanced: debit % and credit % must be equal.', v_debit, v_credit;
  END IF;
  RETURN NULL;
END;
$function$;
CREATE CONSTRAINT TRIGGER trg_ledger_voucher_must_balance
  AFTER INSERT OR UPDATE OR DELETE ON public.ledger_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.ledger_voucher_must_balance();

-- The one way a voucher is written. p_lines: [{account_id | party_id | head_key, debit, credit, note}].
-- Money received or paid by someone whose entries need approval is saved as pending and
-- does not count in any balance until it is confirmed.
CREATE OR REPLACE FUNCTION public.post_ledger_voucher(
  p_voucher_date date,
  p_voucher_type text,
  p_lines jsonb,
  p_narration text DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_proof_path text DEFAULT NULL,
  p_source_table text DEFAULT NULL,
  p_source_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_voucher_id uuid;
  v_status text := 'posted';
  v_line jsonb;
  v_no integer := 0;
  v_debit numeric;
  v_credit numeric;
  v_total_debit numeric := 0;
  v_total_credit numeric := 0;
  v_head_id uuid;
  v_head_key text;
BEGIN
  IF v_user IS NULL OR NOT public.is_staff(v_user) THEN
    RAISE EXCEPTION 'Only staff can record accounts entries.';
  END IF;
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) < 2 THEN
    RAISE EXCEPTION 'An entry needs at least one debit and one credit line.';
  END IF;
  IF p_voucher_type IN ('receipt', 'payment') AND public.entry_needs_approval(v_user) THEN
    v_status := 'pending';
  END IF;

  INSERT INTO public.ledger_vouchers
    (voucher_date, voucher_type, status, narration, reference, proof_path,
     source_table, source_id, created_by)
  VALUES
    (COALESCE(p_voucher_date, CURRENT_DATE), p_voucher_type, v_status,
     NULLIF(btrim(p_narration), ''), NULLIF(btrim(p_reference), ''), NULLIF(btrim(p_proof_path), ''),
     p_source_table, p_source_id, v_user)
  RETURNING id INTO v_voucher_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
    v_no := v_no + 1;
    v_debit := round(COALESCE(NULLIF(v_line->>'debit', '')::numeric, 0), 2);
    v_credit := round(COALESCE(NULLIF(v_line->>'credit', '')::numeric, 0), 2);
    IF v_debit < 0 OR v_credit < 0 OR (v_debit > 0) = (v_credit > 0) THEN
      RAISE EXCEPTION 'Line % needs an amount on exactly one side.', v_no;
    END IF;
    v_head_id := NULL;
    v_head_key := NULLIF(v_line->>'head_key', '');
    IF v_head_key IS NOT NULL THEN
      SELECT id INTO v_head_id FROM public.ledger_heads WHERE key = v_head_key;
      IF v_head_id IS NULL THEN
        RAISE EXCEPTION 'Unknown ledger head "%".', v_head_key;
      END IF;
    END IF;
    INSERT INTO public.ledger_lines (voucher_id, line_no, account_id, party_id, head_id, debit, credit, note)
    VALUES (v_voucher_id, v_no,
            NULLIF(v_line->>'account_id', '')::uuid,
            NULLIF(v_line->>'party_id', '')::uuid,
            v_head_id, v_debit, v_credit, NULLIF(btrim(v_line->>'note'), ''));
    v_total_debit := v_total_debit + v_debit;
    v_total_credit := v_total_credit + v_credit;
  END LOOP;

  IF v_total_debit <> v_total_credit THEN
    RAISE EXCEPTION 'Entry is not balanced: debit % and credit % must be equal.', v_total_debit, v_total_credit;
  END IF;
  RETURN v_voucher_id;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.post_ledger_voucher(date, text, jsonb, text, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_ledger_voucher(date, text, jsonb, text, text, text, text, uuid) TO authenticated, service_role;

-- 7. Balances: opening balance plus posted lines. Every screen reads these. ----------------
CREATE VIEW public.account_balances WITH (security_invoker = true) AS
SELECT a.id AS account_id, a.name, a.kind, a.is_active, a.holder_user_id,
       a.opening_balance,
       COALESCE(l.debit, 0) AS total_in,
       COALESCE(l.credit, 0) AS total_out,
       a.opening_balance + COALESCE(l.debit, 0) - COALESCE(l.credit, 0) AS balance
FROM public.accounts a
LEFT JOIN (
  SELECT ll.account_id, sum(ll.debit) AS debit, sum(ll.credit) AS credit
  FROM public.ledger_lines ll
  JOIN public.ledger_vouchers v ON v.id = ll.voucher_id AND v.status = 'posted'
  WHERE ll.account_id IS NOT NULL
  GROUP BY ll.account_id
) l ON l.account_id = a.id;

-- balance > 0: the party owes us (Dr). balance < 0: we owe the party (Cr).
CREATE VIEW public.party_balances WITH (security_invoker = true) AS
SELECT p.id AS party_id, p.name, p.party_category,
       CASE WHEN p.opening_balance_side = 'cr' THEN -p.opening_balance ELSE p.opening_balance END AS opening_balance,
       COALESCE(l.debit, 0) AS total_debit,
       COALESCE(l.credit, 0) AS total_credit,
       CASE WHEN p.opening_balance_side = 'cr' THEN -p.opening_balance ELSE p.opening_balance END
         + COALESCE(l.debit, 0) - COALESCE(l.credit, 0) AS balance
FROM public.parties p
LEFT JOIN (
  SELECT ll.party_id, sum(ll.debit) AS debit, sum(ll.credit) AS credit
  FROM public.ledger_lines ll
  JOIN public.ledger_vouchers v ON v.id = ll.voucher_id AND v.status = 'posted'
  WHERE ll.party_id IS NOT NULL
  GROUP BY ll.party_id
) l ON l.party_id = p.id;
GRANT SELECT ON public.account_balances, public.party_balances TO authenticated;
GRANT ALL ON public.account_balances, public.party_balances TO service_role;

-- 8. The Accounts page in the list of pages a person can be given -------------------------
ALTER TABLE public.user_tab_permissions DROP CONSTRAINT user_tab_permissions_tab_path_check;
ALTER TABLE public.user_tab_permissions ADD CONSTRAINT user_tab_permissions_tab_path_check
  CHECK (tab_path = ANY (ARRAY['/dashboard', '/transactions', '/inventory', '/intake', '/batches',
    '/production', '/plant', '/mill', '/production-output', '/sales', '/input-batches', '/silos',
    '/pending-amounts', '/accountant-batches', '/expenses', '/collections', '/accounts',
    '/cashbook', '/bankbook', '/loans', '/suppliers', '/customers', '/parties',
    '/govt-obligations', '/reports', '/users', '/attendance', '/storage', '/settings',
    '@action:issue_to_production_manager']));

CREATE OR REPLACE FUNCTION public.replace_user_tab_permissions(p_user_id uuid, p_tab_paths text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.is_owner(auth.uid()) THEN
    RAISE EXCEPTION 'Only Owners can manage tab access.';
  END IF;

  IF p_user_id IS NULL OR p_tab_paths IS NULL OR cardinality(p_tab_paths) = 0 THEN
    RAISE EXCEPTION 'Select at least one tab.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM unnest(p_tab_paths) AS requested(path)
    WHERE requested.path <> '@action:issue_to_production_manager'
  ) THEN
    RAISE EXCEPTION 'Select at least one tab.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'User not found.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_tab_paths) AS requested(path)
    WHERE requested.path IS NULL
       OR requested.path NOT IN (
         '/dashboard', '/transactions', '/inventory', '/intake', '/batches',
         '/production', '/plant', '/mill', '/production-output', '/sales',
         '/input-batches', '/silos', '/pending-amounts', '/accountant-batches',
         '/expenses', '/collections', '/accounts', '/cashbook', '/bankbook', '/loans',
         '/suppliers', '/customers', '/parties', '/govt-obligations', '/reports',
         '/users', '/attendance', '/storage', '/settings',
         '@action:issue_to_production_manager'
       )
  ) THEN
    RAISE EXCEPTION 'One or more selected tabs are invalid.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(p_tab_paths) AS requested(path)
    WHERE requested.path IN ('/users', '/attendance', '/storage')
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = p_user_id AND role = 'owner'
  ) THEN
    RAISE EXCEPTION 'Only Owners can access administration tabs.';
  END IF;

  DELETE FROM public.user_tab_permissions
  WHERE user_id = p_user_id;

  INSERT INTO public.user_tab_permissions (user_id, tab_path)
  SELECT p_user_id, requested.path
  FROM (SELECT DISTINCT unnest(p_tab_paths) AS path) AS requested;
END;
$function$;

-- Owners and accountants who already exist get the new page.
INSERT INTO public.user_tab_permissions (user_id, tab_path)
SELECT DISTINCT r.user_id, '/accounts'
FROM public.user_roles r
WHERE r.role IN ('owner', 'accounts')
  AND NOT EXISTS (
    SELECT 1 FROM public.user_tab_permissions p
    WHERE p.user_id = r.user_id AND p.tab_path = '/accounts');
