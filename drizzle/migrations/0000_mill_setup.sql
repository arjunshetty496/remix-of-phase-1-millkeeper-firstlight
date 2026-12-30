-- "Set Up Your Mill" saves the opening position into the new books in one go: business details,
-- the mill's own accounts, parties with what they owe or are owed, and stock on hand.
-- Everything is saved or nothing is, and it can be done once.
CREATE OR REPLACE FUNCTION public.save_mill_setup(p_setup jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_done boolean;
  v_date date;
  v_business jsonb := COALESCE(p_setup->'business', '{}'::jsonb);
  v_row jsonb;
  v_name text;
  v_amount numeric;
  v_accounts integer := 0;
  v_parties integer := 0;
BEGIN
  IF v_user IS NULL OR NOT public.is_owner(v_user) THEN
    RAISE EXCEPTION 'Only the Owner can set up the mill.';
  END IF;
  v_date := (p_setup->>'opening_date')::date;
  IF v_date IS NULL THEN
    RAISE EXCEPTION 'Enter the date these figures are for.';
  END IF;

  INSERT INTO public.mill_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  SELECT opening_balances_set INTO v_done FROM public.mill_settings WHERE id = 1 FOR UPDATE;
  IF v_done THEN
    RAISE EXCEPTION 'The mill is already set up. Change accounts, parties and business details on their own screens.';
  END IF;

  FOR v_row IN SELECT value FROM jsonb_array_elements(COALESCE(p_setup->'accounts', '[]'::jsonb)) LOOP
    v_name := btrim(COALESCE(v_row->>'name', ''));
    v_amount := round(COALESCE((v_row->>'opening_balance')::numeric, 0), 2);
    IF v_name = '' THEN
      RAISE EXCEPTION 'Every account needs a name.';
    END IF;
    IF v_amount < 0 THEN
      RAISE EXCEPTION 'The amount for "%" cannot be negative.', v_name;
    END IF;
    IF v_row->>'kind' = 'collector' AND NULLIF(v_row->>'holder_user_id', '') IS NULL THEN
      RAISE EXCEPTION 'Choose the person who holds the cash of "%".', v_name;
    END IF;
    IF EXISTS (SELECT 1 FROM public.accounts WHERE lower(btrim(name)) = lower(v_name)) THEN
      RAISE EXCEPTION 'An account named "%" already exists.', v_name;
    END IF;
    INSERT INTO public.accounts
      (name, kind, holder_user_id, opening_balance, opening_date, is_active, created_by)
    VALUES
      (v_name, v_row->>'kind',
       CASE WHEN v_row->>'kind' = 'collector' THEN (v_row->>'holder_user_id')::uuid END,
       v_amount, v_date, true, v_user);
    v_accounts := v_accounts + 1;
  END LOOP;

  FOR v_row IN SELECT value FROM jsonb_array_elements(COALESCE(p_setup->'parties', '[]'::jsonb)) LOOP
    v_name := btrim(COALESCE(v_row->>'name', ''));
    v_amount := round(COALESCE((v_row->>'opening_balance')::numeric, 0), 2);
    IF v_name = '' THEN
      RAISE EXCEPTION 'Every party needs a name.';
    END IF;
    IF v_amount < 0 THEN
      RAISE EXCEPTION 'The amount for "%" cannot be negative.', v_name;
    END IF;
    IF EXISTS (SELECT 1 FROM public.parties WHERE lower(btrim(name)) = lower(v_name)) THEN
      RAISE EXCEPTION 'A party named "%" already exists. Change its opening balance in Parties.', v_name;
    END IF;
    INSERT INTO public.parties (name, party_category, opening_balance, opening_balance_side)
    VALUES (v_name, (v_row->>'party_category')::public.party_category, v_amount,
            CASE WHEN v_row->>'opening_balance_side' = 'cr' THEN 'cr' ELSE 'dr' END);
    v_parties := v_parties + 1;
  END LOOP;

  -- Opening stock is added to what has moved since, so setting up late loses nothing.
  FOR v_row IN SELECT value FROM jsonb_array_elements(COALESCE(p_setup->'stock', '[]'::jsonb)) LOOP
    v_amount := round(COALESCE((v_row->>'quantity')::numeric, 0), 3);
    IF v_amount < 0 THEN
      RAISE EXCEPTION 'Stock cannot be negative.';
    END IF;
    IF v_amount > 0 THEN
      INSERT INTO public.inventory AS i (product, quantity_qtl, updated_at)
      VALUES ((v_row->>'product')::public.product_type, v_amount, now())
      ON CONFLICT (product) DO UPDATE
        SET quantity_qtl = i.quantity_qtl + EXCLUDED.quantity_qtl, updated_at = now();
    END IF;
  END LOOP;

  -- A detail left empty here keeps what Settings already has.
  UPDATE public.mill_settings SET
    business_name = COALESCE(NULLIF(btrim(v_business->>'business_name'), ''), business_name),
    business_address = COALESCE(NULLIF(btrim(v_business->>'business_address'), ''), business_address),
    business_place = COALESCE(NULLIF(btrim(v_business->>'business_place'), ''), business_place),
    business_pincode = COALESCE(NULLIF(btrim(v_business->>'business_pincode'), ''), business_pincode),
    business_gstin = COALESCE(NULLIF(btrim(v_business->>'business_gstin'), ''), business_gstin),
    business_state_name = COALESCE(NULLIF(btrim(v_business->>'business_state_name'), ''), business_state_name),
    business_state_code = COALESCE(NULLIF(btrim(v_business->>'business_state_code'), ''), business_state_code),
    business_phone = COALESCE(NULLIF(btrim(v_business->>'business_phone'), ''), business_phone),
    opening_balances_set = true,
    set_at = now(),
    updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('accounts', v_accounts, 'parties', v_parties);
END;
$function$;

REVOKE ALL ON FUNCTION public.save_mill_setup(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_mill_setup(jsonb) TO authenticated;

COMMENT ON COLUMN public.mill_settings.opening_cash IS 'DEPRECATED: opening cash is the opening balance of each row in accounts';
COMMENT ON COLUMN public.mill_settings.opening_bank IS 'DEPRECATED: opening bank money is the opening balance of each row in accounts';
