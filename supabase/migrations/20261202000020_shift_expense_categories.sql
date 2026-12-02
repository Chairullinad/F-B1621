-- ============================================================================
-- Migrasi 0020: Kategori Pengeluaran Shift Dinamis per Outlet
-- Mendukung tambah & hapus (soft delete) kategori pengeluaran kas shift dan
-- input pembukuan transfer (TF) per cabang.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.shift_expense_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id uuid NOT NULL REFERENCES public.outlets(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_shift_expense_categories_outlet
  ON public.shift_expense_categories(outlet_id, sort_order, name);

CREATE UNIQUE INDEX IF NOT EXISTS uidx_shift_expense_categories_active_name
  ON public.shift_expense_categories(outlet_id, lower(trim(name)))
  WHERE deleted_at IS NULL;

ALTER TABLE public.shift_expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_expense_categories FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.shift_expense_categories FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.shift_expense_categories TO authenticated;

DROP POLICY IF EXISTS shift_expense_categories_staff_select ON public.shift_expense_categories;
CREATE POLICY shift_expense_categories_staff_select
  ON public.shift_expense_categories
  FOR SELECT
  TO authenticated
  USING (
    outlet_id = public.current_user_outlet_id()
    OR public.current_user_role() = 'owner'
  );

DROP POLICY IF EXISTS shift_expense_categories_staff_insert ON public.shift_expense_categories;
CREATE POLICY shift_expense_categories_staff_insert
  ON public.shift_expense_categories
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      outlet_id = public.current_user_outlet_id()
      AND public.current_user_role() IN ('owner', 'cashier')
    )
    OR public.current_user_role() = 'owner'
  );

DROP POLICY IF EXISTS shift_expense_categories_staff_update ON public.shift_expense_categories;
CREATE POLICY shift_expense_categories_staff_update
  ON public.shift_expense_categories
  FOR UPDATE
  TO authenticated
  USING (
    (
      outlet_id = public.current_user_outlet_id()
      AND public.current_user_role() IN ('owner', 'cashier')
    )
    OR public.current_user_role() = 'owner'
  )
  WITH CHECK (
    (
      outlet_id = public.current_user_outlet_id()
      AND public.current_user_role() IN ('owner', 'cashier')
    )
    OR public.current_user_role() = 'owner'
  );

DROP TRIGGER IF EXISTS trg_shift_expense_categories_updated_at ON public.shift_expense_categories;
CREATE TRIGGER trg_shift_expense_categories_updated_at
  BEFORE UPDATE ON public.shift_expense_categories
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_audit_shift_expense_categories ON public.shift_expense_categories;
CREATE TRIGGER trg_audit_shift_expense_categories
  AFTER INSERT OR UPDATE OR DELETE ON public.shift_expense_categories
  FOR EACH ROW EXECUTE FUNCTION public.record_table_audit_log();

-- Seed 7 kategori bawaan untuk setiap cabang yang belum memiliki baris kategori sama sekali
INSERT INTO public.shift_expense_categories (outlet_id, name, sort_order, is_active)
SELECT o.id, d.name, d.sort_order, true
FROM public.outlets o
CROSS JOIN (
  VALUES
    ('Operasional Bahan Kitchen', 1),
    ('Operasional Bahan Bar', 2),
    ('Operasional Floor/Kasir', 3),
    ('Operasional Cafe', 4),
    ('Operasional Perfom/Event', 5),
    ('Transportasi', 6),
    ('Gaji Staff', 7)
) AS d(name, sort_order)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.shift_expense_categories existing
  WHERE existing.outlet_id = o.id
);
