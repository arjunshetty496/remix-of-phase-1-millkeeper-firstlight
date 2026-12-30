-- Accounts, phases 5 and 6: other book entries (contra, party-to-party settlement, debit and
-- credit notes, purchase bills, expenses), the statements and reports read from the ledger,
-- and the Books page, which takes the place of Cashbook and Bankbook.

-- 1. Entries an Owner or accountant makes directly; they count at once. -----------------------
-- contra:            money moved from p_account_id to p_to_account_id.
-- party_settlement:  p_party_id paid p_to_party_id directly on our behalf
--                    (p_party_id owes us less, we owe p_to_party_id less).
-- debit_note:        p_party_id owes us more / we owe it less (Dr party, Cr head).
-- credit_note:       p_party_id owes us less / we owe it more (Dr head, Cr party).
-- purchase:          a purchase bill from p_party_id (Dr Purchases, Cr party).
-- expense:           an expense paid from p_account_id, or owed to p_party_id (Dr expense head).
CREATE OR REPLACE FUNCTION public.record_book_entry(
  p_kind text,
  p_amount numeric,
  p_entry_date date DEFAULT CURRENT_DATE,
  p_account_id uuid DEFAULT NULL,
  p_to_account_id uuid DEFAULT NULL,
  p_party_id uuid DEFAULT NULL,
  p_to_party_id uuid DEFAULT NULL,
  p_head_key text DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_amount numeric := round(COALESCE(p_amount, 0), 2);
  v_head_key text := NULLIF(btrim(COALESCE(p_head_key, '')), '');
  v_head public.ledger_heads%ROWTYPE;
  v_lines jsonb;
  v_voucher_id uuid;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_confirm_money_entries(auth.uid()) THEN
    RAISE EXCEPTION 'Only the Owner or an accountant can make this entry.';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN
     ('contra', 'party_settlement', 'debit_note', 'credit_note', 'purchase', 'expense') THEN
    RAISE EXCEPTION 'Choose the kind of entry.';
  END IF;
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be more than zero.';
  END IF;
  IF p_account_id IS NOT NULL AND NOT EXISTS
     (SELECT 1 FROM public.accounts WHERE id = p_account_id AND is_active) THEN
    RAISE EXCEPTION 'Select an account that is in use.';
  END IF;
  IF p_to_account_id IS NOT NULL AND NOT EXISTS
     (SELECT 1 FROM public.accounts WHERE id = p_to_account_id AND is_active) THEN
    RAISE EXCEPTION 'Select an account that is in use.';
  END IF;
  IF p_party_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.parties WHERE id = p_party_id) THEN
    RAISE EXCEPTION 'Select a party.';
  END IF;
  IF p_to_party_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.parties WHERE id = p_to_party_id) THEN
    RAISE EXCEPTION 'Select a party.';
  END IF;

  IF p_kind = 'contra' THEN
    IF p_account_id IS NULL OR p_to_account_id IS NULL THEN
      RAISE EXCEPTION 'Select the account the money leaves and the account it goes into.';
    END IF;
    IF p_account_id = p_to_account_id THEN
      RAISE EXCEPTION 'The two accounts must be different.';
    END IF;
    v_lines := jsonb_build_array(
      jsonb_build_object('account_id', p_to_account_id, 'debit', v_amount),
      jsonb_build_object('account_id', p_account_id, 'credit', v_amount));

  ELSIF p_kind = 'party_settlement' THEN
    IF p_party_id IS NULL OR p_to_party_id IS NULL THEN
      RAISE EXCEPTION 'Select the party that paid and the party that was paid.';
    END IF;
    IF p_party_id = p_to_party_id THEN
      RAISE EXCEPTION 'The two parties must be different.';
    END IF;
    v_lines := jsonb_build_array(
      jsonb_build_object('party_id', p_to_party_id, 'debit', v_amount),
      jsonb_build_object('party_id', p_party_id, 'credit', v_amount));

  ELSIF p_kind IN ('debit_note', 'credit_note') THEN
    IF p_party_id IS NULL THEN
      RAISE EXCEPTION 'Select a party.';
    END IF;
    v_head_key := COALESCE(v_head_key, 'rate_difference');
    SELECT * INTO v_head FROM public.ledger_heads WHERE key = v_head_key;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose what the note is for.';
    END IF;
    IF p_kind = 'debit_note' THEN
      v_lines := jsonb_build_array(
        jsonb_build_object('party_id', p_party_id, 'debit', v_amount),
        jsonb_build_object('head_key', v_head_key, 'credit', v_amount));
    ELSE
      v_lines := jsonb_build_array(
        jsonb_build_object('head_key', v_head_key, 'debit', v_amount),
        jsonb_build_object('party_id', p_party_id, 'credit', v_amount));
    END IF;

  ELSIF p_kind = 'purchase' THEN
    IF p_party_id IS NULL THEN
      RAISE EXCEPTION 'Select the party the goods were bought from.';
    END IF;
    v_lines := jsonb_build_array(
      jsonb_build_object('head_key', 'purchases', 'debit', v_amount),
      jsonb_build_object('party_id', p_party_id, 'credit', v_amount));

  ELSE -- expense
    SELECT * INTO v_head FROM public.ledger_heads WHERE key = v_head_key;
    IF NOT FOUND OR v_head.nature <> 'expense' THEN
      RAISE EXCEPTION 'Choose what the expense is for.';
    END IF;
    IF num_nonnulls(p_account_id, p_party_id) <> 1 THEN
      RAISE EXCEPTION 'Choose either the account it was paid from or the party it is owed to.';
    END IF;
    v_lines := jsonb_build_array(
      jsonb_build_object('head_key', v_head_key, 'debit', v_amount),
      CASE WHEN p_account_id IS NOT NULL
        THEN jsonb_build_object('account_id', p_account_id, 'credit', v_amount)
        ELSE jsonb_build_object('party_id', p_party_id, 'credit', v_amount) END);
  END IF;

  v_voucher_id := public.post_ledger_voucher(
    COALESCE(p_entry_date, CURRENT_DATE), p_kind, v_lines, p_notes, p_reference, NULL, NULL, NULL);
  SELECT jsonb_build_object('id', id, 'status', status, 'voucher_number', voucher_number)
    INTO v_result FROM public.ledger_vouchers WHERE id = v_voucher_id;
  RETURN v_result;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.record_book_entry(text, numeric, date, uuid, uuid, uuid, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_book_entry(text, numeric, date, uuid, uuid, uuid, uuid, text, text, text) TO authenticated, service_role;

-- A book entry made by mistake is cancelled with a reason; it then counts in no balance.
CREATE OR REPLACE FUNCTION public.cancel_book_entry(p_voucher_id uuid, p_reason text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_voucher public.ledger_vouchers%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_confirm_money_entries(auth.uid()) THEN
    RAISE EXCEPTION 'Only the Owner or an accountant can cancel an entry.';
  END IF;
  IF NULLIF(btrim(COALESCE(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Write why the entry is cancelled.';
  END IF;
  SELECT * INTO v_voucher FROM public.ledger_vouchers WHERE id = p_voucher_id FOR UPDATE;
  IF NOT FOUND OR v_voucher.voucher_type NOT IN
     ('contra', 'party_settlement', 'debit_note', 'credit_note', 'purchase', 'expense')
     OR v_voucher.source_table IS NOT NULL THEN
    RAISE EXCEPTION 'This entry cannot be cancelled here.';
  END IF;
  IF v_voucher.status <> 'posted' THEN
    RAISE EXCEPTION 'This entry is already cancelled.';
  END IF;
  UPDATE public.ledger_vouchers
  SET status = 'cancelled', decided_by = auth.uid(), decided_at = now(),
      decision_note = btrim(p_reason)
  WHERE id = p_voucher_id;
  RETURN 'cancelled';
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.cancel_book_entry(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_book_entry(uuid, text) TO authenticated, service_role;

-- 2. Reading the books. These run as the person asking, so the usual read rules apply. --------

-- Each counted line with its voucher and the name of the ledger it belongs to.
CREATE VIEW public.ledger_posted_lines WITH (security_invoker = true) AS
SELECT ll.id AS line_id, ll.voucher_id, ll.line_no, ll.account_id, ll.party_id, ll.head_id,
       ll.debit, ll.credit, ll.note,
       v.voucher_date, v.voucher_number, v.voucher_type, v.narration, v.reference,
       COALESCE(a.name, p.name, h.name) AS ledger_name
FROM public.ledger_lines ll
JOIN public.ledger_vouchers v ON v.id = ll.voucher_id AND v.status = 'posted'
LEFT JOIN public.accounts a ON a.id = ll.account_id
LEFT JOIN public.parties p ON p.id = ll.party_id
LEFT JOIN public.ledger_heads h ON h.id = ll.head_id;
GRANT SELECT ON public.ledger_posted_lines TO authenticated;
GRANT ALL ON public.ledger_posted_lines TO service_role;

-- The statement of one party, one of our accounts or one ledger head between two dates:
-- the balance brought forward and every line, each with the other side of its entry.
CREATE OR REPLACE FUNCTION public.ledger_statement(
  p_kind text, p_id uuid, p_from date, p_to date)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  WITH mine AS (
    SELECT * FROM public.ledger_posted_lines WHERE p_kind = 'party' AND party_id = p_id
    UNION ALL
    SELECT * FROM public.ledger_posted_lines WHERE p_kind = 'account' AND account_id = p_id
    UNION ALL
    SELECT * FROM public.ledger_posted_lines WHERE p_kind = 'head' AND head_id = p_id
  ),
  start_balance AS (
    SELECT CASE p_kind
      WHEN 'party' THEN (SELECT CASE WHEN opening_balance_side = 'cr' THEN -opening_balance
                                     ELSE opening_balance END
                         FROM public.parties WHERE id = p_id)
      WHEN 'account' THEN (SELECT opening_balance FROM public.accounts WHERE id = p_id)
      ELSE 0 END AS amount
  )
  SELECT jsonb_build_object(
    'opening',
      COALESCE((SELECT amount FROM start_balance), 0)
      + COALESCE((SELECT sum(debit - credit) FROM mine WHERE voucher_date < p_from), 0),
    'lines',
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
                 'id', m.line_id, 'voucher_id', m.voucher_id, 'date', m.voucher_date,
                 'number', m.voucher_number, 'type', m.voucher_type,
                 'narration', m.narration, 'reference', m.reference,
                 'debit', m.debit, 'credit', m.credit,
                 'particulars', (
                   SELECT string_agg(DISTINCT o.ledger_name, ', ')
                   FROM public.ledger_posted_lines o
                   WHERE o.voucher_id = m.voucher_id AND o.line_id <> m.line_id
                     AND (o.debit > 0) <> (m.debit > 0)))
               ORDER BY m.voucher_date, m.voucher_number, m.line_no)
        FROM mine m
        WHERE m.voucher_date >= p_from AND m.voucher_date <= p_to), '[]'::jsonb))
$function$;
REVOKE EXECUTE ON FUNCTION public.ledger_statement(text, uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ledger_statement(text, uuid, date, date) TO authenticated, service_role;

-- The Daybook: for every account the balance at the start, money in, money out and the balance
-- at the end of the dates asked for, and every counted entry of those dates with its lines.
CREATE OR REPLACE FUNCTION public.daybook(p_from date, p_to date)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'accounts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', a.id, 'name', a.name, 'kind', a.kind,
               'opening', a.opening_balance + COALESCE(t.before, 0),
               'money_in', COALESCE(t.money_in, 0),
               'money_out', COALESCE(t.money_out, 0),
               'closing', a.opening_balance + COALESCE(t.before, 0)
                          + COALESCE(t.money_in, 0) - COALESCE(t.money_out, 0))
             ORDER BY a.kind, a.name)
      FROM public.accounts a
      LEFT JOIN (
        SELECT l.account_id,
               sum(l.debit - l.credit) FILTER (WHERE l.voucher_date < p_from) AS before,
               sum(l.debit) FILTER (WHERE l.voucher_date >= p_from) AS money_in,
               sum(l.credit) FILTER (WHERE l.voucher_date >= p_from) AS money_out
        FROM public.ledger_posted_lines l
        WHERE l.account_id IS NOT NULL AND l.voucher_date <= p_to
        GROUP BY l.account_id
      ) t ON t.account_id = a.id
      WHERE a.is_active OR t.account_id IS NOT NULL), '[]'::jsonb),
    'vouchers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
               'id', v.id, 'number', v.voucher_number, 'date', v.voucher_date,
               'type', v.voucher_type, 'narration', v.narration, 'reference', v.reference,
               'amount', (SELECT sum(l.debit) FROM public.ledger_posted_lines l WHERE l.voucher_id = v.id),
               'lines', (SELECT jsonb_agg(jsonb_build_object(
                                  'name', l.ledger_name,
                                  'kind', CASE WHEN l.account_id IS NOT NULL THEN 'account'
                                               WHEN l.party_id IS NOT NULL THEN 'party' ELSE 'head' END,
                                  'debit', l.debit, 'credit', l.credit)
                                ORDER BY l.line_no)
                         FROM public.ledger_posted_lines l WHERE l.voucher_id = v.id))
             ORDER BY v.voucher_date, v.voucher_number)
      FROM public.ledger_vouchers v
      WHERE v.status = 'posted' AND v.voucher_date >= p_from AND v.voucher_date <= p_to), '[]'::jsonb))
$function$;
REVOKE EXECUTE ON FUNCTION public.daybook(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.daybook(date, date) TO authenticated, service_role;

-- Trial Balance: the balance of every account, party and ledger head on a date.
-- balance above zero is a debit balance, below zero a credit balance.
CREATE OR REPLACE FUNCTION public.trial_balance(p_as_of date)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  WITH moved AS (
    SELECT account_id, party_id, head_id, sum(debit - credit) AS net
    FROM public.ledger_posted_lines
    WHERE voucher_date <= p_as_of
    GROUP BY account_id, party_id, head_id
  ),
  ledgers AS (
    SELECT 'account'::text AS kind, a.id, a.name, a.kind AS grp,
           a.opening_balance + COALESCE(m.net, 0) AS balance
    FROM public.accounts a LEFT JOIN moved m ON m.account_id = a.id
    UNION ALL
    SELECT 'party', p.id, p.name, p.party_category::text,
           CASE WHEN p.opening_balance_side = 'cr' THEN -p.opening_balance ELSE p.opening_balance END
             + COALESCE(m.net, 0)
    FROM public.parties p LEFT JOIN moved m ON m.party_id = p.id
    UNION ALL
    SELECT 'head', h.id, h.name, h.nature, COALESCE(m.net, 0)
    FROM public.ledger_heads h LEFT JOIN moved m ON m.head_id = h.id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'kind', kind, 'id', id, 'name', name, 'group', grp, 'balance', round(balance, 2))
         ORDER BY kind, grp, name), '[]'::jsonb)
  FROM ledgers WHERE round(balance, 2) <> 0
$function$;
REVOKE EXECUTE ON FUNCTION public.trial_balance(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.trial_balance(date) TO authenticated, service_role;

-- What each ledger head added up to between two dates (for Profit & Loss).
CREATE OR REPLACE FUNCTION public.ledger_head_totals(p_from date, p_to date)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'key', h.key, 'name', h.name, 'nature', h.nature,
           'debit', t.debit, 'credit', t.credit) ORDER BY h.nature, h.name), '[]'::jsonb)
  FROM public.ledger_heads h
  JOIN (
    SELECT head_id, sum(debit) AS debit, sum(credit) AS credit
    FROM public.ledger_posted_lines
    WHERE head_id IS NOT NULL AND voucher_date >= p_from AND voucher_date <= p_to
    GROUP BY head_id
  ) t ON t.head_id = h.id
$function$;
REVOKE EXECUTE ON FUNCTION public.ledger_head_totals(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ledger_head_totals(date, date) TO authenticated, service_role;

-- Ageing: what each party owes us, or we owe it, on a date, split by how old it is.
-- The amount still open is matched to the newest bills first, the way payments settle the
-- oldest ones; whatever is older than every entry (the opening balance) falls in "over 90 days".
CREATE OR REPLACE FUNCTION public.party_ageing(p_as_of date)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path TO 'public'
AS $function$
  WITH bal AS (
    SELECT p.id, p.name, p.party_category::text AS category, p.phone,
           round(CASE WHEN p.opening_balance_side = 'cr' THEN -p.opening_balance ELSE p.opening_balance END
             + COALESCE((SELECT sum(l.debit - l.credit) FROM public.ledger_posted_lines l
                         WHERE l.party_id = p.id AND l.voucher_date <= p_as_of), 0), 2) AS balance
    FROM public.parties p
  ),
  owing AS (SELECT * FROM bal WHERE balance <> 0),
  moves AS (
    SELECT o.id, abs(o.balance) AS owed, p_as_of - l.voucher_date AS age,
           l.voucher_date, l.voucher_number, l.line_id,
           CASE WHEN o.balance > 0 THEN l.debit ELSE l.credit END AS amount
    FROM owing o
    JOIN public.ledger_posted_lines l ON l.party_id = o.id AND l.voucher_date <= p_as_of
    WHERE CASE WHEN o.balance > 0 THEN l.debit ELSE l.credit END > 0
  ),
  running AS (
    SELECT m.*, sum(m.amount) OVER (
             PARTITION BY m.id ORDER BY m.voucher_date DESC, m.voucher_number DESC, m.line_id) AS upto
    FROM moves m
  ),
  parts AS (
    SELECT id, age, GREATEST(0, LEAST(amount, owed - (upto - amount))) AS part FROM running
  ),
  buckets AS (
    SELECT id,
           COALESCE(sum(part) FILTER (WHERE age <= 30), 0) AS d0_30,
           COALESCE(sum(part) FILTER (WHERE age BETWEEN 31 AND 60), 0) AS d31_60,
           COALESCE(sum(part) FILTER (WHERE age BETWEEN 61 AND 90), 0) AS d61_90,
           COALESCE(sum(part) FILTER (WHERE age > 90), 0) AS d90,
           COALESCE(sum(part), 0) AS matched
    FROM parts GROUP BY id
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'party_id', o.id, 'name', o.name, 'category', o.category, 'phone', o.phone,
           'balance', o.balance,
           'd0_30', COALESCE(b.d0_30, 0), 'd31_60', COALESCE(b.d31_60, 0),
           'd61_90', COALESCE(b.d61_90, 0),
           'over_90', COALESCE(b.d90, 0) + abs(o.balance) - COALESCE(b.matched, 0))
         ORDER BY abs(o.balance) DESC, o.name), '[]'::jsonb)
  FROM owing o LEFT JOIN buckets b ON b.id = o.id
$function$;
REVOKE EXECUTE ON FUNCTION public.party_ageing(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.party_ageing(date) TO authenticated, service_role;

-- 3. The Books page takes the place of Cashbook and Bankbook in the pages a person can be given.
ALTER TABLE public.user_tab_permissions DROP CONSTRAINT user_tab_permissions_tab_path_check;

-- Whoever could open Cashbook or Bankbook, and every Owner and accountant, gets Books.
INSERT INTO public.user_tab_permissions (user_id, tab_path)
SELECT DISTINCT u.user_id, '/books'
FROM (
  SELECT r.user_id FROM public.user_roles r WHERE r.role IN ('owner', 'accounts')
  UNION
  SELECT p.user_id FROM public.user_tab_permissions p WHERE p.tab_path IN ('/cashbook', '/bankbook')
) u
WHERE NOT EXISTS (
  SELECT 1 FROM public.user_tab_permissions p
  WHERE p.user_id = u.user_id AND p.tab_path = '/books');
DELETE FROM public.user_tab_permissions WHERE tab_path IN ('/cashbook', '/bankbook');

ALTER TABLE public.user_tab_permissions ADD CONSTRAINT user_tab_permissions_tab_path_check
  CHECK (tab_path = ANY (ARRAY['/dashboard', '/transactions', '/inventory', '/intake', '/batches',
    '/production', '/plant', '/mill', '/production-output', '/sales', '/input-batches', '/silos',
    '/pending-amounts', '/accountant-batches', '/expenses', '/collections', '/accounts', '/invoices',
    '/books', '/loans', '/suppliers', '/customers', '/parties',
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
         '/expenses', '/collections', '/accounts', '/invoices', '/books', '/loans',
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
