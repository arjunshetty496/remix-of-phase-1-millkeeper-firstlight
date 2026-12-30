-- Starting rows a new copy of the project needs. A copy receives the tables and functions
-- but none of the rows, so the rows the screens and functions expect are added here.
-- Every statement leaves existing rows untouched and is safe to run again.

INSERT INTO public.inventory (product, quantity_qtl, updated_at) VALUES
  ('paddy', 0, now()), ('rice', 0, now()), ('bran', 0, now()),
  ('broken_rice', 0, now()), ('husk', 0, now())
ON CONFLICT DO NOTHING;

INSERT INTO public.mill_settings (id, opening_balances_set, opening_cash, opening_bank, set_at, updated_at)
VALUES (1, false, 0, 0, NULL, now())
ON CONFLICT DO NOTHING;

INSERT INTO public.mill_processes (process_key, name, sort_order, is_active, aliases)
SELECT v.process_key, v.name, v.sort_order, true, v.aliases
FROM (VALUES
  ('raw rice',      'Raw rice',      1, ARRAY['raw']::text[]),
  ('steam rice',    'Steam rice',    2, ARRAY['steam']::text[]),
  ('boiled',        'Boiled',        3, ARRAY['full boiled']::text[]),
  ('half boiled',   'Half boiled',   4, ARRAY[]::text[]),
  ('double boiled', 'Double boiled', 5, ARRAY[]::text[])
) AS v(process_key, name, sort_order, aliases)
WHERE NOT EXISTS (SELECT 1 FROM public.mill_processes);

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
  ('capital', 'Capital', 'equity', true)
ON CONFLICT DO NOTHING;
