-- ============================================================================
-- Migrasi 0019: Draft Aktif Closing Shift per Outlet (cashier_shift_drafts)
-- Menyimpan kas awal, catatan penutup, daftar pemasukan kas, dan daftar
-- pengeluaran kas secara bertahap sebelum laporan tutupan shift difinalisasi.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.cashier_shift_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id uuid NOT NULL UNIQUE REFERENCES public.outlets(id) ON DELETE RESTRICT,
  shift_in_cashier_name text NOT NULL DEFAULT '',
  shift_out_cashier_name text NOT NULL DEFAULT '',
  shift_start_iso timestamptz NULL,
  shift_end_iso timestamptz NULL,
  opening_cash integer NOT NULL DEFAULT 0 CHECK (opening_cash >= 0),
  actual_closing_cash integer NULL CHECK (actual_closing_cash IS NULL OR actual_closing_cash >= 0),
  closing_notes text NOT NULL DEFAULT 'Laci kasir, tablet POS, dan area kasir diserahkan dalam kondisi baik.',
  incomes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(incomes) = 'array'),
  expenses jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(expenses) = 'array'),
  updated_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cashier_shift_drafts_outlet
  ON public.cashier_shift_drafts(outlet_id);

-- Aktifkan RLS ketat & blokir akses anon
ALTER TABLE public.cashier_shift_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashier_shift_drafts FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cashier_shift_drafts FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.cashier_shift_drafts TO authenticated;

DROP POLICY IF EXISTS cashier_shift_drafts_staff_select ON public.cashier_shift_drafts;
CREATE POLICY cashier_shift_drafts_staff_select
  ON public.cashier_shift_drafts
  FOR SELECT
  TO authenticated
  USING (
    outlet_id = public.current_user_outlet_id()
    OR public.current_user_role() = 'owner'
  );

DROP POLICY IF EXISTS cashier_shift_drafts_staff_insert ON public.cashier_shift_drafts;
CREATE POLICY cashier_shift_drafts_staff_insert
  ON public.cashier_shift_drafts
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      outlet_id = public.current_user_outlet_id()
      AND public.current_user_role() IN ('owner', 'cashier')
    )
    OR public.current_user_role() = 'owner'
  );

DROP POLICY IF EXISTS cashier_shift_drafts_staff_update ON public.cashier_shift_drafts;
CREATE POLICY cashier_shift_drafts_staff_update
  ON public.cashier_shift_drafts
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

DROP TRIGGER IF EXISTS trg_cashier_shift_drafts_updated_at ON public.cashier_shift_drafts;
CREATE TRIGGER trg_cashier_shift_drafts_updated_at
  BEFORE UPDATE ON public.cashier_shift_drafts
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_audit_cashier_shift_drafts ON public.cashier_shift_drafts;
CREATE TRIGGER trg_audit_cashier_shift_drafts
  AFTER INSERT OR UPDATE OR DELETE ON public.cashier_shift_drafts
  FOR EACH ROW EXECUTE FUNCTION public.record_table_audit_log();
