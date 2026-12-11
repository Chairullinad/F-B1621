-- ============================================================================
-- Migrasi 0023: Pembukuan 2 Arah (Uang Masuk & Keluar) + Stok Masuk/Keluar Gudang
-- 1. Memperbarui CHECK constraint accounting_journals.source_type untuk mendukung
--    'other_income' (Pendapatan Lain / Reservasi / Event), 'stock_in', dan 'stock_out'.
-- 2. Memperbarui CHECK constraint stock_movements.movement_type untuk mendukung
--    'stock_in' dan 'stock_out', serta menambah kolom 'location' dan 'journal_id'.
-- 3. Memasang trigger audit pada stock_movements.
-- ============================================================================

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.accounting_journals'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%source_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.accounting_journals DROP CONSTRAINT IF EXISTS %I;', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.accounting_journals
  ADD CONSTRAINT accounting_journals_source_type_check CHECK (
    source_type IN (
      'order_paid',
      'order_cogs',
      'order_refund',
      'po_received',
      'po_paid',
      'waste',
      'opname',
      'transfer',
      'other_income',
      'stock_in',
      'stock_out',
      'expense_salary',
      'expense_rent',
      'expense_utility',
      'expense_other',
      'asset_purchase',
      'owner_capital',
      'tax_payment',
      'manual'
    )
  );

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.stock_movements'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%movement_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.stock_movements DROP CONSTRAINT IF EXISTS %I;', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.stock_movements
  ADD CONSTRAINT stock_movements_movement_type_check CHECK (
    movement_type IN (
      'sale_deduct',
      'refund_restore',
      'po_receive',
      'opname_adjustment',
      'waste',
      'transfer_out',
      'transfer_in',
      'stock_in',
      'stock_out',
      'manual_adjustment'
    )
  );

ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS location text NULL,
  ADD COLUMN IF NOT EXISTS journal_id uuid NULL REFERENCES public.accounting_journals(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.stock_movements'::regclass
      AND conname = 'stock_movements_location_check'
  ) THEN
    ALTER TABLE public.stock_movements
      ADD CONSTRAINT stock_movements_location_check CHECK (
        location IS NULL OR location IN ('Gudang Utama', 'Dapur Utama', 'Bar Minuman')
      );
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_stock_movements_journal_id
  ON public.stock_movements(journal_id)
  WHERE journal_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_audit_stock_movements ON public.stock_movements;
CREATE TRIGGER trg_audit_stock_movements
  AFTER INSERT OR UPDATE OR DELETE ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.record_table_audit_log();
