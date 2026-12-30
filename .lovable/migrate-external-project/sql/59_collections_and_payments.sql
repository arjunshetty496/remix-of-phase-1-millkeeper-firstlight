-- Accounts, phase 2: money received from or paid to a party, with approval.

ALTER TABLE public.ledger_vouchers ADD COLUMN IF NOT EXISTS payment_mode text;
ALTER TABLE public.ledger_vouchers ADD CONSTRAINT ledger_vouchers_payment_mode_check
  CHECK (payment_mode IS NULL OR payment_mode IN ('cash', 'bank', 'upi', 'cheque'));
CREATE INDEX IF NOT EXISTS ledger_vouchers_created_by_idx ON public.ledger_vouchers (created_by);

-- Who may confirm or reject entries that wait for approval: Owners and accountants.
CREATE OR REPLACE FUNCTION public.can_confirm_money_entries(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r
    WHERE r.user_id = p_user_id AND r.role IN ('owner', 'accounts')
  )
$function$;
REVOKE EXECUTE ON FUNCTION public.can_confirm_money_entries(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_confirm_money_entries(uuid) TO authenticated, service_role;

-- Money received from a party (receive) or paid to a party (pay) through one of our accounts.
-- receive: the account goes up, the party owes less. pay: the account goes down, we owe the party less.
CREATE OR REPLACE FUNCTION public.record_money_entry(
  p_direction text,
  p_party_id uuid,
  p_account_id uuid,
  p_amount numeric,
  p_entry_date date DEFAULT CURRENT_DATE,
  p_payment_mode text DEFAULT 'cash',
  p_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_proof_path text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_amount numeric := round(COALESCE(p_amount, 0), 2);
  v_account public.accounts%ROWTYPE;
  v_voucher_id uuid;
  v_lines jsonb;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Only staff can record collections and payments.';
  END IF;
  IF p_direction NOT IN ('receive', 'pay') THEN
    RAISE EXCEPTION 'Choose Receive Money or Pay Money.';
  END IF;
  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Amount must be more than zero.';
  END IF;
  IF p_party_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.parties WHERE id = p_party_id) THEN
    RAISE EXCEPTION 'Select a party.';
  END IF;
  SELECT * INTO v_account FROM public.accounts WHERE id = p_account_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Select an account.';
  END IF;
  IF NOT v_account.is_active THEN
    RAISE EXCEPTION 'The account "%" is not in use.', v_account.name;
  END IF;

  IF p_direction = 'receive' THEN
    v_lines := jsonb_build_array(
      jsonb_build_object('account_id', p_account_id, 'debit', v_amount),
      jsonb_build_object('party_id', p_party_id, 'credit', v_amount));
  ELSE
    v_lines := jsonb_build_array(
      jsonb_build_object('party_id', p_party_id, 'debit', v_amount),
      jsonb_build_object('account_id', p_account_id, 'credit', v_amount));
  END IF;

  v_voucher_id := public.post_ledger_voucher(
    COALESCE(p_entry_date, CURRENT_DATE),
    CASE WHEN p_direction = 'receive' THEN 'receipt' ELSE 'payment' END,
    v_lines, p_notes, p_reference, p_proof_path, NULL, NULL);

  UPDATE public.ledger_vouchers
  SET payment_mode = COALESCE(NULLIF(p_payment_mode, ''), 'cash')
  WHERE id = v_voucher_id
  RETURNING jsonb_build_object('id', id, 'status', status, 'voucher_number', voucher_number)
  INTO v_result;
  RETURN v_result;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.record_money_entry(text, uuid, uuid, numeric, date, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_money_entry(text, uuid, uuid, numeric, date, text, text, text, text) TO authenticated, service_role;

-- Confirm (optionally with a corrected amount), reject or cancel an entry that waits for approval.
-- Confirm and reject: Owners and accountants. Cancel: the person who recorded it, or an Owner or accountant.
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
  IF v_voucher.status <> 'pending' THEN
    RAISE EXCEPTION 'This entry is no longer waiting for approval.';
  END IF;
  v_can_confirm := public.can_confirm_money_entries(v_user);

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
REVOKE EXECUTE ON FUNCTION public.decide_money_entry(uuid, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decide_money_entry(uuid, text, text, numeric) TO authenticated, service_role;
