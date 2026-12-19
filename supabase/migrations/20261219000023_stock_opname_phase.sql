-- ============================================================================
-- MIGRATION: Phase Stock Opname Awal vs Akhir (Opening / Closing / General)
-- Digunakan oleh Mobile KMP & Web untuk membedakan Stock Opname Awal Shift,
-- Stock Opname Akhir Shift, maupun Opname Umum.
-- ============================================================================

ALTER TABLE public.stock_opnames
  ADD COLUMN IF NOT EXISTS opname_phase text NOT NULL DEFAULT 'general'
    CHECK (opname_phase IN ('opening', 'closing', 'general'));

CREATE INDEX IF NOT EXISTS idx_stock_opnames_outlet_date_phase
  ON public.stock_opnames(outlet_id, opname_date DESC, opname_phase);
