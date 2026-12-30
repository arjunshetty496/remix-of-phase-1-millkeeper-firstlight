-- Accounts, phase 3: transporter freight for Intake trucks and Sale loads.

CREATE TABLE public.freight_charges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  intake_id uuid UNIQUE REFERENCES public.paddy_intakes(id) ON DELETE CASCADE,
  sale_id uuid UNIQUE REFERENCES public.sales(id) ON DELETE CASCADE,
  borne_by text NOT NULL CHECK (borne_by IN ('us', 'supplier', 'buyer')),
  transporter_party_id uuid REFERENCES public.parties(id),
  amount numeric CHECK (amount IS NULL OR amount >= 0),
  voucher_id uuid REFERENCES public.ledger_vouchers(id),
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT freight_charges_one_source CHECK (num_nonnulls(intake_id, sale_id) = 1)
);
CREATE INDEX freight_charges_transporter_idx ON public.freight_charges (transporter_party_id);
CREATE INDEX freight_charges_voucher_idx ON public.freight_charges (voucher_id);
GRANT SELECT ON public.freight_charges TO authenticated;
GRANT ALL ON public.freight_charges TO service_role;
ALTER TABLE public.freight_charges ENABLE ROW LEVEL SECURITY;
CREATE POLICY freight_charges_read_staff ON public.freight_charges
  FOR SELECT TO authenticated USING ((SELECT public.is_staff((SELECT auth.uid()))));

-- Who bears the freight of one truck, and what it costs.
-- Borne by us with an amount: Dr Freight inward / outward, Cr the transporter (we owe them).
-- Borne by the supplier or the buyer: nothing is posted.
-- Saving again replaces the earlier decision; its ledger entry is cancelled first.
CREATE OR REPLACE FUNCTION public.set_freight_charge(
  p_source text,
  p_source_id uuid,
  p_borne_by text,
  p_transporter_party_id uuid DEFAULT NULL,
  p_amount numeric DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_amount numeric := round(COALESCE(p_amount, 0), 2);
  v_transporter uuid := p_transporter_party_id;
  v_date date;
  v_truck text;
  v_label text;
  v_existing public.freight_charges%ROWTYPE;
  v_id uuid;
  v_voucher_id uuid;
BEGIN
  IF v_user IS NULL OR NOT public.is_staff(v_user) THEN
    RAISE EXCEPTION 'Only staff can record freight.';
  END IF;
  IF v_amount < 0 THEN
    RAISE EXCEPTION 'Freight amount cannot be negative.';
  END IF;

  IF p_source = 'intake' THEN
    IF p_borne_by NOT IN ('us', 'supplier') THEN
      RAISE EXCEPTION 'Choose who bears the freight: Us or Supplier.';
    END IF;
    SELECT i.intake_date, i.truck_number, COALESCE(v_transporter, i.truck_owner_party_id),
           'Batch ' || COALESCE(b.batch_number, '')
    INTO v_date, v_truck, v_transporter, v_label
    FROM public.paddy_intakes i
    LEFT JOIN public.paddy_batches b ON b.id = i.batch_id
    WHERE i.id = p_source_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Truck not found.';
    END IF;
    SELECT * INTO v_existing FROM public.freight_charges WHERE intake_id = p_source_id FOR UPDATE;
  ELSIF p_source = 'sale' THEN
    IF p_borne_by NOT IN ('us', 'buyer') THEN
      RAISE EXCEPTION 'Choose who bears the freight: Us or Buyer.';
    END IF;
    SELECT s.sale_date, s.truck_number, 'Sale of ' || s.product::text
    INTO v_date, v_truck, v_label
    FROM public.sales s WHERE s.id = p_source_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Sale not found.';
    END IF;
    SELECT * INTO v_existing FROM public.freight_charges WHERE sale_id = p_source_id FOR UPDATE;
  ELSE
    RAISE EXCEPTION 'Freight belongs to an Intake truck or a Sale.';
  END IF;

  IF v_transporter IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.parties WHERE id = v_transporter) THEN
    RAISE EXCEPTION 'Transporter not found.';
  END IF;
  IF p_borne_by <> 'us' THEN
    v_amount := 0;
  END IF;
  IF v_amount > 0 AND v_transporter IS NULL THEN
    RAISE EXCEPTION 'Choose the transporter the freight is owed to.';
  END IF;

  IF v_existing.id IS NOT NULL THEN
    v_id := v_existing.id;
    IF v_existing.voucher_id IS NOT NULL THEN
      UPDATE public.ledger_vouchers
      SET status = 'cancelled', decided_by = v_user, decided_at = now(),
          decision_note = 'Freight changed'
      WHERE id = v_existing.voucher_id AND status <> 'cancelled';
    END IF;
    UPDATE public.freight_charges
    SET borne_by = p_borne_by, transporter_party_id = v_transporter,
        amount = NULLIF(v_amount, 0), voucher_id = NULL,
        notes = NULLIF(btrim(COALESCE(p_notes, '')), ''), updated_at = now()
    WHERE id = v_id;
  ELSE
    INSERT INTO public.freight_charges
      (intake_id, sale_id, borne_by, transporter_party_id, amount, notes, created_by)
    VALUES
      (CASE WHEN p_source = 'intake' THEN p_source_id END,
       CASE WHEN p_source = 'sale' THEN p_source_id END,
       p_borne_by, v_transporter, NULLIF(v_amount, 0),
       NULLIF(btrim(COALESCE(p_notes, '')), ''), v_user)
    RETURNING id INTO v_id;
  END IF;

  IF v_amount > 0 THEN
    v_voucher_id := public.post_ledger_voucher(
      COALESCE(v_date, CURRENT_DATE), 'freight',
      jsonb_build_array(
        jsonb_build_object(
          'head_key', CASE WHEN p_source = 'intake' THEN 'freight_inward' ELSE 'freight_outward' END,
          'debit', v_amount),
        jsonb_build_object('party_id', v_transporter, 'credit', v_amount)),
      'Freight' || COALESCE(' - truck ' || NULLIF(btrim(v_truck), ''), '') || ' - ' || v_label,
      NULL, NULL, 'freight_charges', v_id);
    UPDATE public.freight_charges SET voucher_id = v_voucher_id WHERE id = v_id;
  END IF;

  RETURN jsonb_build_object('id', v_id, 'voucher_id', v_voucher_id,
    'waiting_for_amount', p_borne_by = 'us' AND v_amount = 0);
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.set_freight_charge(text, uuid, text, uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_freight_charge(text, uuid, text, uuid, numeric, text) TO authenticated, service_role;

-- Trucks whose freight still needs attention: nobody has said who bears it,
-- or we bear it and the amount is not entered yet.
CREATE VIEW public.freight_pending WITH (security_invoker = true) AS
SELECT 'intake'::text AS source, i.id AS source_id, i.intake_date AS entry_date,
       i.truck_number, COALESCE(f.transporter_party_id, i.truck_owner_party_id) AS transporter_party_id,
       COALESCE(tp.name, i.truck_owner_name) AS transporter_name,
       b.owner_name AS other_party_name, b.batch_number AS label,
       f.id AS freight_id, f.borne_by, i.created_at
FROM public.paddy_intakes i
LEFT JOIN public.paddy_batches b ON b.id = i.batch_id
LEFT JOIN public.freight_charges f ON f.intake_id = i.id
LEFT JOIN public.parties tp ON tp.id = COALESCE(f.transporter_party_id, i.truck_owner_party_id)
WHERE i.cancelled_at IS NULL
  AND NULLIF(btrim(COALESCE(i.truck_number, '')), '') IS NOT NULL
  AND (f.id IS NULL OR (f.borne_by = 'us' AND f.voucher_id IS NULL))
UNION ALL
SELECT 'sale'::text, s.id, s.sale_date, s.truck_number, f.transporter_party_id,
       tp.name, cp.name, s.product::text, f.id, f.borne_by, s.created_at
FROM public.sales s
LEFT JOIN public.freight_charges f ON f.sale_id = s.id
LEFT JOIN public.parties tp ON tp.id = f.transporter_party_id
LEFT JOIN public.parties cp ON cp.id = s.party_id
WHERE NULLIF(btrim(COALESCE(s.truck_number, '')), '') IS NOT NULL
  AND (f.id IS NULL OR (f.borne_by = 'us' AND f.voucher_id IS NULL));
GRANT SELECT ON public.freight_pending TO authenticated;
GRANT ALL ON public.freight_pending TO service_role;