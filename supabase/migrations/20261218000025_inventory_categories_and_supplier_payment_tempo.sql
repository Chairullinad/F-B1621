-- ============================================================================
-- Migrasi 0025: CRUD Kategori Gudang & Supplier + Jenis Pembayaran & Jatuh Tempo
-- 1. Membuat tabel public.inventory_categories (scope: 'ingredient' | 'supplier')
--    dengan soft delete, RLS, trigger audit, & auto-seed per outlet.
-- 2. Memperbarui public.suppliers agar mendukung jenis pembayaran (Tunai,
--    Transfer, COD, Tempo, Konsinyasi, atau kustom) & jumlah hari tempo default.
-- 3. Menambah kolom payment_type dan due_date (Tanggal Jatuh Tempo) pada
--    public.purchase_orders.
-- ============================================================================

-- 1. TABEL MASTER KATEGORI INVENTORI & SUPPLIER
CREATE TABLE IF NOT EXISTS public.inventory_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id uuid NOT NULL REFERENCES public.outlets(id) ON DELETE RESTRICT,
  scope text NOT NULL CHECK (scope IN ('ingredient', 'supplier')),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 60),
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_inventory_categories_outlet_scope
  ON public.inventory_categories(outlet_id, scope, sort_order, name);

CREATE UNIQUE INDEX IF NOT EXISTS uidx_inventory_categories_active_name
  ON public.inventory_categories(outlet_id, scope, lower(trim(name)))
  WHERE deleted_at IS NULL;

ALTER TABLE public.inventory_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_categories FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.inventory_categories FROM anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.inventory_categories TO authenticated;

DROP POLICY IF EXISTS inventory_categories_staff_select ON public.inventory_categories;
CREATE POLICY inventory_categories_staff_select
  ON public.inventory_categories
  FOR SELECT
  TO authenticated
  USING (
    outlet_id = public.current_user_outlet_id()
    OR public.current_user_role() = 'owner'
  );

DROP POLICY IF EXISTS inventory_categories_staff_insert ON public.inventory_categories;
CREATE POLICY inventory_categories_staff_insert
  ON public.inventory_categories
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      outlet_id = public.current_user_outlet_id()
      AND public.current_user_role() IN ('owner', 'warehouse', 'cashier')
    )
    OR public.current_user_role() = 'owner'
  );

DROP POLICY IF EXISTS inventory_categories_staff_update ON public.inventory_categories;
CREATE POLICY inventory_categories_staff_update
  ON public.inventory_categories
  FOR UPDATE
  TO authenticated
  USING (
    (
      outlet_id = public.current_user_outlet_id()
      AND public.current_user_role() IN ('owner', 'warehouse', 'cashier')
    )
    OR public.current_user_role() = 'owner'
  )
  WITH CHECK (
    (
      outlet_id = public.current_user_outlet_id()
      AND public.current_user_role() IN ('owner', 'warehouse', 'cashier')
    )
    OR public.current_user_role() = 'owner'
  );

DROP TRIGGER IF EXISTS trg_inventory_categories_updated_at ON public.inventory_categories;
CREATE TRIGGER trg_inventory_categories_updated_at
  BEFORE UPDATE ON public.inventory_categories
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_audit_inventory_categories ON public.inventory_categories;
CREATE TRIGGER trg_audit_inventory_categories
  AFTER INSERT OR UPDATE OR DELETE ON public.inventory_categories
  FOR EACH ROW EXECUTE FUNCTION public.record_table_audit_log();

-- Seed kategori dari data ingredients yang sudah ada
INSERT INTO public.inventory_categories (outlet_id, scope, name, sort_order, is_active)
SELECT DISTINCT
  i.outlet_id,
  'ingredient',
  trim(i.category),
  10,
  true
FROM public.ingredients i
WHERE i.deleted_at IS NULL
  AND char_length(trim(COALESCE(i.category, ''))) BETWEEN 2 AND 60
ON CONFLICT DO NOTHING;

-- Seed kategori default bahan baku bila belum ada pada outlet
INSERT INTO public.inventory_categories (outlet_id, scope, name, sort_order, is_active)
SELECT o.id, 'ingredient', d.name, d.sort_order, true
FROM public.outlets o
CROSS JOIN (
  VALUES
    ('Sayur & Bumbu', 1),
    ('Daging & Ayam', 2),
    ('Bahan Bar & Minuman', 3),
    ('Sembako & Bahan Kering', 4),
    ('Packaging & Kemasan', 5),
    ('Bahan Umum', 6)
) AS d(name, sort_order)
WHERE o.deleted_at IS NULL
ON CONFLICT DO NOTHING;

-- Seed kategori dari data suppliers yang sudah ada
INSERT INTO public.inventory_categories (outlet_id, scope, name, sort_order, is_active)
SELECT DISTINCT
  s.outlet_id,
  'supplier',
  trim(s.category),
  10,
  true
FROM public.suppliers s
WHERE s.deleted_at IS NULL
  AND char_length(trim(COALESCE(s.category, ''))) BETWEEN 2 AND 60
ON CONFLICT DO NOTHING;

-- Seed kategori default supplier
INSERT INTO public.inventory_categories (outlet_id, scope, name, sort_order, is_active)
SELECT o.id, 'supplier', d.name, d.sort_order, true
FROM public.outlets o
CROSS JOIN (
  VALUES
    ('Daging & Ayam', 1),
    ('Sayur & Buah', 2),
    ('Bahan Bar & Minuman', 3),
    ('Sembako & Bumbu', 4),
    ('Packaging & Kemasan', 5)
) AS d(name, sort_order)
WHERE o.deleted_at IS NULL
ON CONFLICT DO NOTHING;

-- 2. PEMBARUAN SUPPLIERS: JENIS PEMBAYARAN & TEMPO DEFAULT
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.suppliers'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%payment_term%'
  LOOP
    EXECUTE format('ALTER TABLE public.suppliers DROP CONSTRAINT IF EXISTS %I;', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.suppliers
  ADD COLUMN IF NOT EXISTS payment_type text NOT NULL DEFAULT 'Tunai',
  ADD COLUMN IF NOT EXISTS default_tempo_days integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.suppliers'::regclass
      AND conname = 'suppliers_payment_type_check'
  ) THEN
    ALTER TABLE public.suppliers
      ADD CONSTRAINT suppliers_payment_type_check CHECK (
        char_length(trim(payment_type)) BETWEEN 2 AND 40
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.suppliers'::regclass
      AND conname = 'suppliers_default_tempo_days_check'
  ) THEN
    ALTER TABLE public.suppliers
      ADD CONSTRAINT suppliers_default_tempo_days_check CHECK (
        default_tempo_days >= 0 AND default_tempo_days <= 365
      );
  END IF;
END
$$;

UPDATE public.suppliers
SET
  payment_type = CASE
    WHEN lower(trim(payment_term)) = 'cod' THEN 'COD'
    WHEN lower(trim(payment_term)) IN ('7 hari', '14 hari', '30 hari') THEN 'Tempo'
    WHEN lower(trim(payment_term)) = 'tunai' THEN 'Tunai'
    WHEN lower(trim(payment_term)) = 'transfer' THEN 'Transfer'
    ELSE payment_term
  END,
  default_tempo_days = CASE
    WHEN lower(trim(payment_term)) = '7 hari' THEN 7
    WHEN lower(trim(payment_term)) = '14 hari' THEN 14
    WHEN lower(trim(payment_term)) = '30 hari' THEN 30
    ELSE 0
  END;

-- 3. PEMBARUAN PURCHASE ORDERS: JENIS PEMBAYARAN & TANGGAL JATUH TEMPO
ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS payment_type text NOT NULL DEFAULT 'Tunai',
  ADD COLUMN IF NOT EXISTS due_date date NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.purchase_orders'::regclass
      AND conname = 'purchase_orders_payment_type_check'
  ) THEN
    ALTER TABLE public.purchase_orders
      ADD CONSTRAINT purchase_orders_payment_type_check CHECK (
        char_length(trim(payment_type)) BETWEEN 2 AND 40
      );
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_purchase_orders_due_date
  ON public.purchase_orders(outlet_id, status, due_date)
  WHERE due_date IS NOT NULL;

UPDATE public.purchase_orders po
SET
  payment_type = COALESCE(s.payment_type, po.payment_type),
  due_date = CASE
    WHEN po.due_date IS NOT NULL THEN po.due_date
    WHEN COALESCE(s.default_tempo_days, 0) > 0
      THEN (po.order_date + make_interval(days => s.default_tempo_days))::date
    ELSE NULL
  END
FROM public.suppliers s
WHERE po.supplier_id = s.id;
