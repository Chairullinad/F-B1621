-- ============================================================================
-- Migration: 20261230000029_attendance_gps_locations.sql
-- Deskripsi: Fitur Absensi Karyawan Berbasis GPS Murni & Anti-Fake GPS:
--            1. Master lokasi & radius absensi yang dikelola Owner
--            2. Catatan absen masuk & absen pulang berbasis koordinat GPS
--            3. Kebijakan RLS ketat + Trigger Audit Trail append-only
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. MASTER LOKASI ABSENSI (TIAP CABANG / LINTAS CABANG)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id uuid NULL REFERENCES public.outlets(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  address text NULL CHECK (address IS NULL OR char_length(address) <= 300),
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  radius_meters integer NOT NULL DEFAULT 100 CHECK (radius_meters BETWEEN 10 AND 5000),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_locations_code_active
  ON public.attendance_locations(upper(trim(code)))
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_attendance_locations_outlet_active
  ON public.attendance_locations(outlet_id, is_active)
  WHERE deleted_at IS NULL;

ALTER TABLE public.attendance_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_locations FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.attendance_locations FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.attendance_locations TO authenticated;

DROP POLICY IF EXISTS attendance_locations_staff_select ON public.attendance_locations;
CREATE POLICY attendance_locations_staff_select
  ON public.attendance_locations
  FOR SELECT
  TO authenticated
  USING (deleted_at IS NULL);

DROP POLICY IF EXISTS attendance_locations_owner_insert ON public.attendance_locations;
CREATE POLICY attendance_locations_owner_insert
  ON public.attendance_locations
  FOR INSERT
  TO authenticated
  WITH CHECK (public.current_user_role() = 'owner');

DROP POLICY IF EXISTS attendance_locations_owner_update ON public.attendance_locations;
CREATE POLICY attendance_locations_owner_update
  ON public.attendance_locations
  FOR UPDATE
  TO authenticated
  USING (public.current_user_role() = 'owner')
  WITH CHECK (public.current_user_role() = 'owner');

DROP TRIGGER IF EXISTS trg_attendance_locations_updated_at ON public.attendance_locations;
CREATE TRIGGER trg_attendance_locations_updated_at
  BEFORE UPDATE ON public.attendance_locations
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_audit_attendance_locations ON public.attendance_locations;
CREATE TRIGGER trg_audit_attendance_locations
  AFTER INSERT OR UPDATE OR DELETE ON public.attendance_locations
  FOR EACH ROW EXECUTE FUNCTION public.record_table_audit_log();

-- ----------------------------------------------------------------------------
-- 2. CATATAN ABSENSI KARYAWAN (MASUK & PULANG VIA GPS)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id uuid NULL REFERENCES public.outlets(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  employee_name text NOT NULL,
  employee_role text NOT NULL,
  attendance_date date NOT NULL,
  clock_in_at timestamptz NOT NULL DEFAULT now(),
  clock_in_location_id uuid NULL REFERENCES public.attendance_locations(id) ON DELETE SET NULL,
  clock_in_location_name text NOT NULL,
  clock_in_lat double precision NOT NULL CHECK (clock_in_lat BETWEEN -90 AND 90),
  clock_in_lng double precision NOT NULL CHECK (clock_in_lng BETWEEN -180 AND 180),
  clock_in_distance_meters integer NOT NULL CHECK (clock_in_distance_meters >= 0),
  clock_in_accuracy_meters double precision NULL CHECK (clock_in_accuracy_meters IS NULL OR clock_in_accuracy_meters >= 0),
  clock_in_provider text NULL,
  clock_in_notes text NULL,
  clock_out_at timestamptz NULL,
  clock_out_location_id uuid NULL REFERENCES public.attendance_locations(id) ON DELETE SET NULL,
  clock_out_location_name text NULL,
  clock_out_lat double precision NULL CHECK (clock_out_lat IS NULL OR clock_out_lat BETWEEN -90 AND 90),
  clock_out_lng double precision NULL CHECK (clock_out_lng IS NULL OR clock_out_lng BETWEEN -180 AND 180),
  clock_out_distance_meters integer NULL CHECK (clock_out_distance_meters IS NULL OR clock_out_distance_meters >= 0),
  clock_out_accuracy_meters double precision NULL CHECK (clock_out_accuracy_meters IS NULL OR clock_out_accuracy_meters >= 0),
  clock_out_provider text NULL,
  clock_out_notes text NULL,
  source_channel text NOT NULL DEFAULT 'mobile' CHECK (source_channel IN ('mobile', 'web')),
  deleted_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Mencegah double clock-in bersamaan pada sesi hari yang sama saat masih terbuka
CREATE UNIQUE INDEX IF NOT EXISTS idx_attendance_records_open_session
  ON public.attendance_records(user_id, attendance_date)
  WHERE clock_out_at IS NULL AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_attendance_records_user_date
  ON public.attendance_records(user_id, attendance_date DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_attendance_records_outlet_date
  ON public.attendance_records(outlet_id, attendance_date DESC)
  WHERE deleted_at IS NULL;

ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.attendance_records FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.attendance_records TO authenticated;

DROP POLICY IF EXISTS attendance_records_select ON public.attendance_records;
CREATE POLICY attendance_records_select
  ON public.attendance_records
  FOR SELECT
  TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      user_id = auth.uid()
      OR public.current_user_role() = 'owner'
    )
  );

DROP POLICY IF EXISTS attendance_records_insert ON public.attendance_records;
CREATE POLICY attendance_records_insert
  ON public.attendance_records
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR public.current_user_role() = 'owner'
  );

DROP POLICY IF EXISTS attendance_records_update ON public.attendance_records;
CREATE POLICY attendance_records_update
  ON public.attendance_records
  FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR public.current_user_role() = 'owner'
  )
  WITH CHECK (
    user_id = auth.uid()
    OR public.current_user_role() = 'owner'
  );

DROP TRIGGER IF EXISTS trg_attendance_records_updated_at ON public.attendance_records;
CREATE TRIGGER trg_attendance_records_updated_at
  BEFORE UPDATE ON public.attendance_records
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_audit_attendance_records ON public.attendance_records;
CREATE TRIGGER trg_audit_attendance_records
  AFTER INSERT OR UPDATE OR DELETE ON public.attendance_records
  FOR EACH ROW EXECUTE FUNCTION public.record_table_audit_log();
