-- ============================================================================
-- Migration: 20261204000022_printer_station_bar_role.sql
-- Deskripsi: Menambahkan peran station 'bar' pada tabel printer_stations
--            untuk mendukung cetak daftar menu Bar di area depan/checker
--            terpisah dari Kitchen maupun Kasir.
-- ============================================================================

DO $$
DECLARE
  v_constraint record;
BEGIN
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.printer_stations'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%station_role%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.printer_stations DROP CONSTRAINT IF EXISTS %I',
      v_constraint.conname
    );
  END LOOP;
END $$;

ALTER TABLE public.printer_stations
  ADD CONSTRAINT printer_stations_station_role_check
  CHECK (station_role IN ('cashier', 'bar', 'checker', 'kitchen'));
