-- Accounts, phase 4: Bill of Supply / Tax Invoice.

CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE,
  invoice_date date NOT NULL DEFAULT CURRENT_DATE,
  sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  party_id uuid NOT NULL REFERENCES public.parties(id),
  -- Seller, buyer and consignee as they were when the bill was made, so a printed bill never changes.
  seller jsonb NOT NULL,
  buyer jsonb NOT NULL,
  consignee jsonb NOT NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  items jsonb NOT NULL,
  taxable_value numeric NOT NULL,
  cgst numeric NOT NULL DEFAULT 0,
  sgst numeric NOT NULL DEFAULT 0,
  igst numeric NOT NULL DEFAULT 0,
  round_off numeric NOT NULL DEFAULT 0,
  total_amount numeric NOT NULL,
  remarks text,
  status text NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'cancelled')),
  cancel_reason text,
  cancelled_by uuid,
  cancelled_at timestamptz,
  voucher_id uuid REFERENCES public.ledger_vouchers(id),
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invoices_party_idx ON public.invoices (party_id);
CREATE INDEX invoices_date_idx ON public.invoices (invoice_date DESC, created_at DESC);
CREATE INDEX invoices_voucher_idx ON public.invoices (voucher_id);
-- A sale has at most one bill that counts.
CREATE UNIQUE INDEX invoices_one_issued_per_sale ON public.invoices (sale_id) WHERE status = 'issued';
GRANT SELECT ON public.invoices TO authenticated;
GRANT ALL ON public.invoices TO service_role;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY invoices_read_staff ON public.invoices
  FOR SELECT TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid()))));

-- Makes a bill: takes the next number from Settings, works out the amounts and posts it to the
-- buyer's ledger (Dr buyer, Cr Sales and GST). The same sums are in src/lib/invoice.ts: change both.
-- Line amount = quantity x rate. GST is CGST + SGST when the buyer is in our state, IGST otherwise.
-- The total is rounded to the rupee; the difference is Round off.
CREATE OR REPLACE FUNCTION public.create_invoice(
  p_party_id uuid,
  p_invoice_date date,
  p_items jsonb,
  p_details jsonb DEFAULT '{}'::jsonb,
  p_consignee jsonb DEFAULT NULL,
  p_remarks text DEFAULT NULL,
  p_sale_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_settings public.mill_settings%ROWTYPE;
  v_party public.parties%ROWTYPE;
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_no integer := 0;
  v_desc text;
  v_qty numeric;
  v_rate numeric;
  v_gst numeric;
  v_bags numeric;
  v_amount numeric;
  v_taxable numeric := 0;
  v_tax numeric := 0;
  v_cgst numeric := 0;
  v_sgst numeric := 0;
  v_igst numeric := 0;
  v_total numeric;
  v_round numeric;
  v_number text;
  v_seller jsonb;
  v_buyer jsonb;
  v_consignee jsonb;
  v_details jsonb;
  v_lines jsonb;
  v_id uuid;
  v_voucher_id uuid;
BEGIN
  IF v_user IS NULL OR NOT public.is_staff(v_user) THEN
    RAISE EXCEPTION 'Only staff can make bills.';
  END IF;
  SELECT * INTO v_party FROM public.parties WHERE id = p_party_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Select the buyer.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Add at least one item.';
  END IF;
  IF p_sale_id IS NOT NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.sales WHERE id = p_sale_id) THEN
      RAISE EXCEPTION 'Sale not found.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.invoices WHERE sale_id = p_sale_id AND status = 'issued') THEN
      RAISE EXCEPTION 'This sale already has a bill.';
    END IF;
  END IF;

  INSERT INTO public.mill_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
  SELECT * INTO v_settings FROM public.mill_settings WHERE id = 1 FOR UPDATE;
  IF NULLIF(btrim(COALESCE(v_settings.business_name, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Fill in the business profile in Settings before making a bill.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_no := v_no + 1;
    v_desc := NULLIF(btrim(COALESCE(v_item->>'description', '')), '');
    v_qty := round(COALESCE(NULLIF(v_item->>'quantity', '')::numeric, 0), 3);
    v_rate := round(COALESCE(NULLIF(v_item->>'rate', '')::numeric, 0), 2);
    v_gst := COALESCE(NULLIF(v_item->>'gst_rate', '')::numeric, 0);
    v_bags := NULLIF(v_item->>'bags', '')::numeric;
    IF v_desc IS NULL THEN
      RAISE EXCEPTION 'Item % needs a description.', v_no;
    END IF;
    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'Item % needs a quantity.', v_no;
    END IF;
    IF v_rate < 0 OR v_gst < 0 OR v_gst > 28 OR COALESCE(v_bags, 0) < 0 THEN
      RAISE EXCEPTION 'Item % has a wrong rate, GST or bag count.', v_no;
    END IF;
    v_amount := round(v_qty * v_rate, 2);
    v_taxable := v_taxable + v_amount;
    v_tax := v_tax + round(v_amount * v_gst / 100, 2);
    v_items := v_items || jsonb_build_object(
      'description', v_desc,
      'hsn', NULLIF(btrim(COALESCE(v_item->>'hsn', '')), ''),
      'bags', v_bags,
      'quantity', v_qty,
      'unit', COALESCE(NULLIF(btrim(COALESCE(v_item->>'unit', '')), ''), 'Qtl'),
      'rate', v_rate,
      'gst_rate', v_gst,
      'amount', v_amount);
  END LOOP;
  IF v_taxable <= 0 THEN
    RAISE EXCEPTION 'The bill amount must be more than zero.';
  END IF;

  IF v_tax > 0 THEN
    IF NULLIF(v_party.state_code, '') IS NOT NULL
       AND NULLIF(v_settings.business_state_code, '') IS NOT NULL
       AND v_party.state_code <> v_settings.business_state_code THEN
      v_igst := v_tax;
    ELSE
      v_cgst := round(v_tax / 2, 2);
      v_sgst := v_tax - v_cgst;
    END IF;
  END IF;
  v_total := round(v_taxable + v_tax, 0);
  v_round := v_total - (v_taxable + v_tax);

  v_number := COALESCE(v_settings.invoice_prefix, '') || COALESCE(v_settings.invoice_next_number, 1)::text;
  UPDATE public.mill_settings
  SET invoice_next_number = COALESCE(invoice_next_number, 1) + 1 WHERE id = 1;

  v_seller := jsonb_build_object(
    'name', v_settings.business_name, 'address', v_settings.business_address,
    'gstin', v_settings.business_gstin, 'pan', v_settings.business_pan,
    'state_name', v_settings.business_state_name, 'state_code', v_settings.business_state_code,
    'phone', v_settings.business_phone, 'email', v_settings.business_email,
    'fssai_number', v_settings.fssai_number, 'fssai_valid_till', v_settings.fssai_valid_till,
    'bank_account_holder', v_settings.bank_account_holder, 'bank_name', v_settings.bank_name,
    'bank_account_number', v_settings.bank_account_number,
    'bank_branch_ifsc', v_settings.bank_branch_ifsc, 'bank_swift', v_settings.bank_swift,
    'declaration', v_settings.invoice_declaration);
  v_buyer := jsonb_build_object(
    'name', v_party.name, 'address', v_party.billing_address, 'gstin', v_party.gstin,
    'pan', v_party.pan, 'state_name', v_party.state_name, 'state_code', v_party.state_code,
    'phone', v_party.phone, 'fssai_number', v_party.fssai_number);
  IF p_consignee IS NOT NULL AND NULLIF(btrim(COALESCE(p_consignee->>'name', '')), '') IS NOT NULL THEN
    v_consignee := jsonb_build_object(
      'name', btrim(p_consignee->>'name'), 'address', p_consignee->>'address',
      'gstin', p_consignee->>'gstin', 'state_name', p_consignee->>'state_name',
      'state_code', p_consignee->>'state_code');
  ELSE
    v_consignee := v_buyer || jsonb_build_object(
      'address', COALESCE(NULLIF(btrim(COALESCE(v_party.shipping_address, '')), ''), v_party.billing_address));
  END IF;
  SELECT COALESCE(jsonb_object_agg(d.key, btrim(d.value)), '{}'::jsonb) INTO v_details
  FROM jsonb_each_text(COALESCE(p_details, '{}'::jsonb)) AS d(key, value)
  WHERE d.key IN ('eway_bill_no', 'delivery_note', 'payment_terms', 'reference_no',
                  'other_references', 'buyers_order_no', 'buyers_order_date', 'dispatch_doc_no',
                  'delivery_note_date', 'dispatched_through', 'destination', 'lr_rr_no',
                  'vehicle_no', 'terms_of_delivery')
    AND btrim(COALESCE(d.value, '')) <> '';

  INSERT INTO public.invoices
    (invoice_number, invoice_date, sale_id, party_id, seller, buyer, consignee, details, items,
     taxable_value, cgst, sgst, igst, round_off, total_amount, remarks, created_by)
  VALUES
    (v_number, COALESCE(p_invoice_date, CURRENT_DATE), p_sale_id, p_party_id, v_seller, v_buyer,
     v_consignee, v_details, v_items, v_taxable, v_cgst, v_sgst, v_igst, v_round, v_total,
     NULLIF(btrim(COALESCE(p_remarks, '')), ''), v_user)
  RETURNING id INTO v_id;

  v_lines := jsonb_build_array(
    jsonb_build_object('party_id', p_party_id, 'debit', v_total),
    jsonb_build_object('head_key', 'sales', 'credit', v_taxable));
  IF v_cgst > 0 THEN
    v_lines := v_lines || jsonb_build_object('head_key', 'gst_output_cgst', 'credit', v_cgst);
  END IF;
  IF v_sgst > 0 THEN
    v_lines := v_lines || jsonb_build_object('head_key', 'gst_output_sgst', 'credit', v_sgst);
  END IF;
  IF v_igst > 0 THEN
    v_lines := v_lines || jsonb_build_object('head_key', 'gst_output_igst', 'credit', v_igst);
  END IF;
  IF v_round > 0 THEN
    v_lines := v_lines || jsonb_build_object('head_key', 'round_off', 'credit', v_round);
  ELSIF v_round < 0 THEN
    v_lines := v_lines || jsonb_build_object('head_key', 'round_off', 'debit', -v_round);
  END IF;
  v_voucher_id := public.post_ledger_voucher(
    COALESCE(p_invoice_date, CURRENT_DATE), 'sale', v_lines,
    'Bill ' || v_number, v_number, NULL, 'invoices', v_id);
  UPDATE public.invoices SET voucher_id = v_voucher_id WHERE id = v_id;

  RETURN jsonb_build_object('id', v_id, 'invoice_number', v_number, 'total_amount', v_total);
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.create_invoice(uuid, date, jsonb, jsonb, jsonb, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invoice(uuid, date, jsonb, jsonb, jsonb, text, uuid) TO authenticated, service_role;

-- Cancels a bill and its ledger entry. The number is not used again. Owners and accountants only.
CREATE OR REPLACE FUNCTION public.cancel_invoice(p_invoice_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_invoice public.invoices%ROWTYPE;
BEGIN
  IF v_user IS NULL OR NOT public.can_confirm_money_entries(v_user) THEN
    RAISE EXCEPTION 'Only the Owner or an accountant can cancel a bill.';
  END IF;
  IF NULLIF(btrim(COALESCE(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Write why the bill is cancelled.';
  END IF;
  SELECT * INTO v_invoice FROM public.invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bill not found.';
  END IF;
  IF v_invoice.status = 'cancelled' THEN
    RAISE EXCEPTION 'This bill is already cancelled.';
  END IF;
  UPDATE public.invoices
  SET status = 'cancelled', cancel_reason = btrim(p_reason), cancelled_by = v_user, cancelled_at = now()
  WHERE id = p_invoice_id;
  IF v_invoice.voucher_id IS NOT NULL THEN
    UPDATE public.ledger_vouchers
    SET status = 'cancelled', decided_by = v_user, decided_at = now(),
        decision_note = 'Bill cancelled: ' || btrim(p_reason)
    WHERE id = v_invoice.voucher_id;
  END IF;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.cancel_invoice(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_invoice(uuid, text) TO authenticated, service_role;

-- The Bills page in the list of pages a person can be given.
ALTER TABLE public.user_tab_permissions DROP CONSTRAINT user_tab_permissions_tab_path_check;
ALTER TABLE public.user_tab_permissions ADD CONSTRAINT user_tab_permissions_tab_path_check
  CHECK (tab_path = ANY (ARRAY['/dashboard', '/transactions', '/inventory', '/intake', '/batches',
    '/production', '/plant', '/mill', '/production-output', '/sales', '/input-batches', '/silos',
    '/pending-amounts', '/accountant-batches', '/expenses', '/collections', '/accounts', '/invoices',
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
         '/expenses', '/collections', '/accounts', '/invoices', '/cashbook', '/bankbook', '/loans',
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

-- Owners, accountants and sales staff who already exist get the new page.
INSERT INTO public.user_tab_permissions (user_id, tab_path)
SELECT DISTINCT r.user_id, '/invoices'
FROM public.user_roles r
WHERE r.role IN ('owner', 'accounts', 'sales_executive')
  AND NOT EXISTS (
    SELECT 1 FROM public.user_tab_permissions p
    WHERE p.user_id = r.user_id AND p.tab_path = '/invoices');
