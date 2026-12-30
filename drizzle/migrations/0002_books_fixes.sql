-- Fixes after the deep check of the accounts work.
-- 1. A confirmed receipt or payment can be cancelled by an Owner or accountant, with a reason.
-- 2. An account's opening balance counts only from its opening date: a statement, Daybook or
--    Trial Balance that ends before that date leaves it out.

CREATE OR REPLACE FUNCTION public.decide_money_entry(
  p_voucher_id uuid,
  p_action text,
  p_note text DEFAULT NULL,
  p_amount numeric DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_voucher public.ledger_vouchers%ROWTYPE;
  v_can_confirm boolean;
  v_amount numeric;
  v_status text;
BEGIN
  IF v_user IS NULL OR NOT public.is_staff(v_user) THEN
    RAISE EXCEPTION 'Only staff can do this.';
  END IF;
  IF p_action NOT IN ('approve', 'reject', 'cancel') THEN
    RAISE EXCEPTION 'Unknown action.';
  END IF;
  SELECT * INTO v_voucher FROM public.ledger_vouchers WHERE id = p_voucher_id FOR UPDATE;
  IF NOT FOUND OR v_voucher.voucher_type NOT IN ('receipt', 'payment') THEN
    RAISE EXCEPTION 'Entry not found.';
  END IF;
  v_can_confirm := public.can_confirm_money_entries(v_user);

  -- A confirmed entry can still be cancelled, by an Owner or accountant, with a reason.
  IF v_voucher.status = 'posted' AND p_action = 'cancel' THEN
    IF NOT v_can_confirm THEN
      RAISE EXCEPTION 'Only the Owner or an accountant can cancel a confirmed entry.';
    END IF;
    IF NULLIF(btrim(COALESCE(p_note, '')), '') IS NULL THEN
      RAISE EXCEPTION 'Write why the entry is cancelled.';
    END IF;
    UPDATE public.ledger_vouchers
    SET status = 'cancelled', decided_by = v_user, decided_at = now(),
        decision_note = btrim(p_note)
    WHERE id = p_voucher_id;
    RETURN 'cancelled';
  END IF;

  IF v_voucher.status <> 'pending' THEN
    RAISE EXCEPTION 'This entry is no longer waiting for approval.';
  END IF;

  IF p_action = 'cancel' THEN
    IF NOT v_can_confirm AND v_voucher.created_by IS DISTINCT FROM v_user THEN
      RAISE EXCEPTION 'Only the person who recorded this entry can cancel it.';
    END IF;
    v_status := 'cancelled';
  ELSE
    IF NOT v_can_confirm THEN
      RAISE EXCEPTION 'Only the Owner or an accountant can confirm or reject entries.';
    END IF;
    IF p_action = 'reject' THEN
      IF NULLIF(btrim(COALESCE(p_note, '')), '') IS NULL THEN
        RAISE EXCEPTION 'Write why the entry is rejected.';
      END IF;
      v_status := 'rejected';
    ELSE
      IF p_amount IS NOT NULL THEN
        v_amount := round(p_amount, 2);
        IF v_amount <= 0 THEN
          RAISE EXCEPTION 'Amount must be more than zero.';
        END IF;
        UPDATE public.ledger_lines
        SET debit = CASE WHEN debit > 0 THEN v_amount ELSE 0 END,
            credit = CASE WHEN credit > 0 THEN v_amount ELSE 0 END
        WHERE voucher_id = p_voucher_id;
      END IF;
      v_status := 'posted';
    END IF;
  END IF;

  UPDATE public.ledger_vouchers
  SET status = v_status, decided_by = v_user, decided_at = now(),
      decision_note = NULLIF(btrim(COALESCE(p_note, '')), '')
  WHERE id = p_voucher_id;
  RETURN v_status;
END;
$function$;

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
      WHEN 'account' THEN (SELECT opening_balance FROM public.accounts
                          WHERE id = p_id AND (opening_date IS NULL OR opening_date <= p_to))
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
               'opening', CASE WHEN a.opening_date IS NULL OR a.opening_date <= p_to
                               THEN a.opening_balance ELSE 0 END + COALESCE(t.before, 0),
               'money_in', COALESCE(t.money_in, 0),
               'money_out', COALESCE(t.money_out, 0),
               'closing', CASE WHEN a.opening_date IS NULL OR a.opening_date <= p_to
                               THEN a.opening_balance ELSE 0 END + COALESCE(t.before, 0)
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
           CASE WHEN a.opening_date IS NULL OR a.opening_date <= p_as_of
                THEN a.opening_balance ELSE 0 END + COALESCE(m.net, 0) AS balance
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
