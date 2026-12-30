-- Fixes found in the check of the accounts work (30 Dec 2026).

-- 1. The mill's PIN code and place, so the e-Way Bill card does not ask for them on every bill.
ALTER TABLE public.mill_settings
  ADD COLUMN IF NOT EXISTS business_pincode text,
  ADD COLUMN IF NOT EXISTS business_place text;

-- 2. A bill keeps the phone and FSSAI number typed for a consignee who is not the buyer.
CREATE OR REPLACE FUNCTION public.create_invoice(
  p_party_id uuid,
  p_invoice_date date,
  p_items jsonb,
  p_details jsonb DEFAULT '{}'::jsonb,
  p_consignee jsonb DEFAULT NULL,
  p_remarks text DEFAULT NULL,
  p_sale_id uuid DEFAULT NULL,
  p_kind text DEFAULT 'bill_of_supply',
  p_seller jsonb DEFAULT NULL,
  p_buyer jsonb DEFAULT NULL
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
  IF p_kind IS NULL OR p_kind NOT IN ('bill_of_supply', 'tax_invoice') THEN
    RAISE EXCEPTION 'Choose Bill of Supply or Tax Invoice.';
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
  -- What was typed for this bill wins over the saved details.
  SELECT v_seller || COALESCE(jsonb_object_agg(d.key, btrim(d.value)), '{}'::jsonb) INTO v_seller
  FROM jsonb_each_text(COALESCE(p_seller, '{}'::jsonb)) AS d(key, value)
  WHERE d.key IN ('name', 'address', 'gstin', 'pan', 'state_name', 'state_code', 'phone', 'email',
                  'fssai_number', 'bank_account_holder', 'bank_name', 'bank_account_number',
                  'bank_branch_ifsc', 'bank_swift', 'declaration')
    AND d.value IS NOT NULL;
  SELECT v_buyer || COALESCE(jsonb_object_agg(d.key, btrim(d.value)), '{}'::jsonb) INTO v_buyer
  FROM jsonb_each_text(COALESCE(p_buyer, '{}'::jsonb)) AS d(key, value)
  WHERE d.key IN ('name', 'address', 'gstin', 'pan', 'state_name', 'state_code', 'phone', 'fssai_number')
    AND d.value IS NOT NULL;
  IF NULLIF(v_seller->>'name', '') IS NULL OR NULLIF(v_buyer->>'name', '') IS NULL THEN
    RAISE EXCEPTION 'The seller and the buyer both need a name.';
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_no := v_no + 1;
    v_desc := NULLIF(btrim(COALESCE(v_item->>'description', '')), '');
    v_qty := round(COALESCE(NULLIF(v_item->>'quantity', '')::numeric, 0), 3);
    v_rate := round(COALESCE(NULLIF(v_item->>'rate', '')::numeric, 0), 2);
    v_gst := CASE WHEN p_kind = 'tax_invoice'
                  THEN COALESCE(NULLIF(v_item->>'gst_rate', '')::numeric, 0) ELSE 0 END;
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
    IF NULLIF(v_buyer->>'state_code', '') IS NOT NULL
       AND NULLIF(v_seller->>'state_code', '') IS NOT NULL
       AND v_buyer->>'state_code' <> v_seller->>'state_code' THEN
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

  IF p_consignee IS NOT NULL AND NULLIF(btrim(COALESCE(p_consignee->>'name', '')), '') IS NOT NULL THEN
    v_consignee := jsonb_build_object(
      'name', btrim(p_consignee->>'name'), 'address', p_consignee->>'address',
      'gstin', p_consignee->>'gstin', 'state_name', p_consignee->>'state_name',
      'state_code', p_consignee->>'state_code',
      'phone', NULLIF(btrim(COALESCE(p_consignee->>'phone', '')), ''),
      'fssai_number', NULLIF(btrim(COALESCE(p_consignee->>'fssai_number', '')), ''));
  ELSE
    v_consignee := v_buyer || jsonb_build_object(
      'address', COALESCE(NULLIF(btrim(COALESCE(v_party.shipping_address, '')), ''), v_buyer->>'address'));
  END IF;
  SELECT COALESCE(jsonb_object_agg(d.key, btrim(d.value)), '{}'::jsonb) INTO v_details
  FROM jsonb_each_text(COALESCE(p_details, '{}'::jsonb)) AS d(key, value)
  WHERE d.key IN ('eway_bill_no', 'delivery_note', 'payment_terms', 'reference_no',
                  'other_references', 'buyers_order_no', 'buyers_order_date', 'dispatch_doc_no',
                  'delivery_note_date', 'dispatched_through', 'destination', 'lr_rr_no',
                  'vehicle_no', 'terms_of_delivery')
    AND btrim(COALESCE(d.value, '')) <> '';

  INSERT INTO public.invoices
    (invoice_number, kind, invoice_date, sale_id, party_id, seller, buyer, consignee, details, items,
     taxable_value, cgst, sgst, igst, round_off, total_amount, remarks, created_by)
  VALUES
    (v_number, p_kind, COALESCE(p_invoice_date, CURRENT_DATE), p_sale_id, p_party_id, v_seller, v_buyer,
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
REVOKE EXECUTE ON FUNCTION public.create_invoice(uuid, date, jsonb, jsonb, jsonb, text, uuid, text, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invoice(uuid, date, jsonb, jsonb, jsonb, text, uuid, text, jsonb, jsonb) TO authenticated, service_role;

-- 3. Freight follows its truck: cancelling an Intake truck or deleting a Sale cancels the
--    freight entry posted for it, so the transporter is no longer owed for it.
CREATE OR REPLACE FUNCTION public.clear_freight_of_removed_truck()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_charge public.freight_charges%ROWTYPE;
  v_note text;
BEGIN
  IF TG_TABLE_NAME = 'paddy_intakes' THEN
    SELECT * INTO v_charge FROM public.freight_charges WHERE intake_id = NEW.id FOR UPDATE;
    v_note := 'Intake truck cancelled';
  ELSE
    SELECT * INTO v_charge FROM public.freight_charges WHERE sale_id = OLD.id FOR UPDATE;
    v_note := 'Sale deleted';
  END IF;
  IF v_charge.id IS NOT NULL THEN
    IF v_charge.voucher_id IS NOT NULL THEN
      UPDATE public.ledger_vouchers
      SET status = 'cancelled', decided_by = auth.uid(), decided_at = now(), decision_note = v_note
      WHERE id = v_charge.voucher_id AND status <> 'cancelled';
    END IF;
    DELETE FROM public.freight_charges WHERE id = v_charge.id;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.clear_freight_of_removed_truck() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_clear_freight_of_cancelled_intake ON public.paddy_intakes;
CREATE TRIGGER trg_clear_freight_of_cancelled_intake
AFTER UPDATE OF cancelled_at ON public.paddy_intakes
FOR EACH ROW
WHEN (OLD.cancelled_at IS NULL AND NEW.cancelled_at IS NOT NULL)
EXECUTE FUNCTION public.clear_freight_of_removed_truck();

DROP TRIGGER IF EXISTS trg_clear_freight_of_deleted_sale ON public.sales;
CREATE TRIGGER trg_clear_freight_of_deleted_sale
BEFORE DELETE ON public.sales
FOR EACH ROW
EXECUTE FUNCTION public.clear_freight_of_removed_truck();

-- 4. A proof photo uploaded for an entry that was then refused can be removed by the person
--    who uploaded it. A photo an entry uses can never be removed.
DROP POLICY IF EXISTS payment_proofs_remove_unused ON storage.objects;
CREATE POLICY payment_proofs_remove_unused ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'payment-proofs'
  AND name LIKE 'money-entries/%'
  AND owner_id = (SELECT auth.uid())::text
  AND NOT EXISTS (SELECT 1 FROM public.ledger_vouchers v WHERE v.proof_path = storage.objects.name)
);
