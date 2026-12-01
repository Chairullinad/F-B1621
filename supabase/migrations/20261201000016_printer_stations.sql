-- ============================================================================
-- Migration: 20261201000016_printer_stations.sql
-- Deskripsi: Pengaturan multi-printer thermal per cabang (Kasir, Dapur, Checker)
--            untuk pairing perangkat Bluetooth & cetak serentak (1x klik cetak
--            langsung ke printer Kasir + printer Dapur).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.printer_stations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id uuid NOT NULL REFERENCES public.outlets(id) ON DELETE RESTRICT,
  station_name text NOT NULL CHECK (length(trim(station_name)) >= 2),
  station_role text NOT NULL CHECK (station_role IN ('cashier', 'kitchen', 'checker')),
  print_template text NOT NULL DEFAULT 'standard' CHECK (print_template IN ('standard', 'compact')),
  paper_size text NOT NULL DEFAULT '58mm' CHECK (paper_size IN ('58mm', '80mm')),
  bt_device_id text NULL,
  bt_device_name text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_printer_stations_outlet_active
  ON public.printer_stations(outlet_id, is_active, created_at)
  WHERE deleted_at IS NULL;

-- RLS & Keamanan (anon diblokir, non-owner hanya membaca / pairing milik cabangnya)
ALTER TABLE public.printer_stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.printer_stations FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.printer_stations FROM anon;

DROP POLICY IF EXISTS printer_stations_select_staff ON public.printer_stations;
CREATE POLICY printer_stations_select_staff
  ON public.printer_stations
  FOR SELECT
  TO authenticated
  USING (
    outlet_id = public.current_user_outlet_id()
    OR public.current_user_role() = 'owner'
  );

DROP POLICY IF EXISTS printer_stations_write_owner ON public.printer_stations;
CREATE POLICY printer_stations_write_owner
  ON public.printer_stations
  FOR ALL
  TO authenticated
  USING (public.current_user_role() = 'owner')
  WITH CHECK (public.current_user_role() = 'owner');

-- Trigger Audit Trail (append-only hash chain)
DROP TRIGGER IF EXISTS trg_audit_printer_stations ON public.printer_stations;
CREATE TRIGGER trg_audit_printer_stations
  AFTER INSERT OR UPDATE OR DELETE ON public.printer_stations
  FOR EACH ROW EXECUTE FUNCTION public.record_table_audit_log();
