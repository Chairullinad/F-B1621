-- ============================================================================
-- Migrasi 0026: Gudang Umum (Central Warehouse), Pemetaan Barang Outlet,
--               Master Kategori & Supplier Umum, Mutasi Antar Gudang/Outlet,
--               Request Barang Outlet, Stock Opname Gudang Umum, & Kartu Stok
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PERLUASAN SATUAN BAHAN BAKU OUTLET AGAR SELARAS DENGAN GUDANG UMUM
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.ingredients'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%unit%'
  LOOP
    EXECUTE format('ALTER TABLE public.ingredients DROP CONSTRAINT IF EXISTS %I;', r.conname);
  END LOOP;
END
$$;

ALTER TABLE public.ingredients
  ADD CONSTRAINT ingredients_unit_check CHECK (
    unit IN ('kg', 'gram', 'liter', 'ml', 'pcs', 'porsi', 'pack', 'dus', 'botol', 'kaleng')
  );

-- ----------------------------------------------------------------------------
-- 2. TABEL: central_inventory_categories (Master Kategori Gudang Umum - CRUD)
-- Dipakai seragam oleh Master Barang Gudang Umum dan Master Supplier Umum.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.central_inventory_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 60),
  description text NULL,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uidx_central_inventory_categories_active_name
  ON public.central_inventory_categories(lower(trim(name)))
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_central_inventory_categories_sort
  ON public.central_inventory_categories(sort_order, name)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 3. TABEL: central_ingredients (Master Barang Gudang Umum)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.central_ingredients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sku text NULL,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  category_id uuid NULL REFERENCES public.central_inventory_categories(id) ON DELETE SET NULL,
  category text NOT NULL DEFAULT 'Bahan Umum',
  unit text NOT NULL DEFAULT 'kg' CHECK (
    unit IN ('kg', 'gram', 'liter', 'ml', 'pcs', 'porsi', 'pack', 'dus', 'botol', 'kaleng')
  ),
  current_stock numeric(12,3) NOT NULL DEFAULT 0,
  min_stock numeric(12,3) NOT NULL DEFAULT 0,
  unit_cost integer NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  notes text NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name text NULL,
  updated_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uidx_central_ingredients_active_sku
  ON public.central_ingredients(lower(trim(sku)))
  WHERE deleted_at IS NULL AND sku IS NOT NULL AND char_length(trim(sku)) > 0;

CREATE INDEX IF NOT EXISTS idx_central_ingredients_category
  ON public.central_ingredients(category_id, name)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 4. TABEL: central_outlet_item_mappings (Pemetaan Barang Gudang Umum -> Outlet)
-- Memetakan barang yang ada di Gudang Umum ke bahan baku milik tiap outlet.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.central_outlet_item_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  central_ingredient_id uuid NOT NULL REFERENCES public.central_ingredients(id) ON DELETE RESTRICT,
  outlet_id uuid NOT NULL REFERENCES public.outlets(id) ON DELETE RESTRICT,
  outlet_ingredient_id uuid NOT NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  is_active boolean NOT NULL DEFAULT true,
  mapped_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  mapped_by_name text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uidx_central_outlet_item_mappings_active
  ON public.central_outlet_item_mappings(central_ingredient_id, outlet_id)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_central_outlet_item_mappings_outlet
  ON public.central_outlet_item_mappings(outlet_id)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 5. TABEL: central_suppliers (Master Supplier Gudang Umum)
-- Menggunakan kategori dari central_inventory_categories + Jenis Pembayaran & Tempo
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.central_suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  category_id uuid NULL REFERENCES public.central_inventory_categories(id) ON DELETE SET NULL,
  category text NOT NULL DEFAULT 'Bahan Umum',
  contact text NOT NULL DEFAULT '-',
  address text NOT NULL DEFAULT '-',
  bank_account text NULL,
  payment_type text NOT NULL DEFAULT 'Tunai' CHECK (char_length(trim(payment_type)) BETWEEN 2 AND 40),
  default_tempo_days integer NOT NULL DEFAULT 0 CHECK (default_tempo_days >= 0 AND default_tempo_days <= 365),
  tempo_due_notes text NULL,
  rating integer NOT NULL DEFAULT 5 CHECK (rating >= 1 AND rating <= 5),
  payable_balance integer NOT NULL DEFAULT 0 CHECK (payable_balance >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz NULL
);

CREATE INDEX IF NOT EXISTS idx_central_suppliers_category
  ON public.central_suppliers(category_id, name)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 6. TABEL: central_purchase_orders (PO Pembelian ke Gudang Umum)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.central_purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  po_no text NOT NULL UNIQUE,
  supplier_id uuid NOT NULL REFERENCES public.central_suppliers(id) ON DELETE RESTRICT,
  supplier_name_snapshot text NOT NULL,
  order_date date NOT NULL DEFAULT CURRENT_DATE,
  payment_type text NOT NULL DEFAULT 'Tunai' CHECK (char_length(trim(payment_type)) BETWEEN 2 AND 40),
  tempo_days integer NOT NULL DEFAULT 0 CHECK (tempo_days >= 0 AND tempo_days <= 365),
  due_date date NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'dikirim', 'diterima', 'lunas', 'cancelled')),
  items_summary text NOT NULL,
  items_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_amount integer NOT NULL CHECK (total_amount >= 0),
  paid_amount integer NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  notes text NULL,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name text NOT NULL DEFAULT 'Owner / Staf Gudang',
  received_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  received_by_name text NULL,
  received_at timestamptz NULL,
  paid_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_central_purchase_orders_date
  ON public.central_purchase_orders(order_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_central_purchase_orders_due_date
  ON public.central_purchase_orders(status, due_date)
  WHERE due_date IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 7. TABEL: outlet_stock_requests & outlet_stock_request_items
-- Outlet mengajukan permintaan barang ke Gudang Umum.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.outlet_stock_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_no text NOT NULL UNIQUE,
  outlet_id uuid NOT NULL REFERENCES public.outlets(id) ON DELETE RESTRICT,
  outlet_name_snapshot text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved_transfer', 'rejected', 'cancelled')
  ),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'urgent')),
  notes text NULL,
  rejection_reason text NULL,
  transfer_id uuid NULL,
  requested_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  requested_by_name text NOT NULL DEFAULT 'Staf Outlet',
  processed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  processed_by_name text NULL,
  processed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_outlet_stock_requests_outlet_status
  ON public.outlet_stock_requests(outlet_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_outlet_stock_requests_status
  ON public.outlet_stock_requests(status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.outlet_stock_request_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.outlet_stock_requests(id) ON DELETE CASCADE,
  central_ingredient_id uuid NOT NULL REFERENCES public.central_ingredients(id) ON DELETE RESTRICT,
  outlet_ingredient_id uuid NULL REFERENCES public.ingredients(id) ON DELETE SET NULL,
  item_name_snapshot text NOT NULL,
  unit text NOT NULL,
  qty_requested numeric(12,3) NOT NULL CHECK (qty_requested > 0),
  qty_approved numeric(12,3) NULL CHECK (qty_approved IS NULL OR qty_approved >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_outlet_stock_request_items_request
  ON public.outlet_stock_request_items(request_id);

-- ----------------------------------------------------------------------------
-- 8. TABEL: warehouse_transfers & warehouse_transfer_items
-- Mutasi / Transfer antar Gudang Umum -> Outlet, Outlet A -> Outlet B, atau Retur
-- dengan notifikasi di tujuan dan tombol Terima / Tolak Barang.
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.warehouse_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_no text NOT NULL UNIQUE,
  transfer_date date NOT NULL DEFAULT CURRENT_DATE,
  source_type text NOT NULL CHECK (source_type IN ('central', 'outlet')),
  source_outlet_id uuid NULL REFERENCES public.outlets(id) ON DELETE RESTRICT,
  source_label text NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('central', 'outlet')),
  target_outlet_id uuid NULL REFERENCES public.outlets(id) ON DELETE RESTRICT,
  target_label text NOT NULL,
  status text NOT NULL DEFAULT 'pending_receipt' CHECK (
    status IN ('pending_receipt', 'received', 'rejected', 'cancelled')
  ),
  total_items integer NOT NULL DEFAULT 0,
  total_qty numeric(12,3) NOT NULL DEFAULT 0,
  total_value integer NOT NULL DEFAULT 0 CHECK (total_value >= 0),
  request_id uuid NULL REFERENCES public.outlet_stock_requests(id) ON DELETE SET NULL,
  notes text NULL,
  rejection_reason text NULL,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name text NOT NULL DEFAULT 'Staf Gudang',
  responded_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  responded_by_name text NULL,
  responded_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT warehouse_transfers_different_endpoints CHECK (
    source_type <> target_type OR source_outlet_id IS DISTINCT FROM target_outlet_id
  ),
  CONSTRAINT warehouse_transfers_source_outlet_valid CHECK (
    (source_type = 'central' AND source_outlet_id IS NULL) OR
    (source_type = 'outlet' AND source_outlet_id IS NOT NULL)
  ),
  CONSTRAINT warehouse_transfers_target_outlet_valid CHECK (
    (target_type = 'central' AND target_outlet_id IS NULL) OR
    (target_type = 'outlet' AND target_outlet_id IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_warehouse_transfers_target_status
  ON public.warehouse_transfers(target_type, target_outlet_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_warehouse_transfers_source_status
  ON public.warehouse_transfers(source_type, source_outlet_id, status, created_at DESC);

ALTER TABLE public.outlet_stock_requests
  DROP CONSTRAINT IF EXISTS outlet_stock_requests_transfer_fk;
ALTER TABLE public.outlet_stock_requests
  ADD CONSTRAINT outlet_stock_requests_transfer_fk
  FOREIGN KEY (transfer_id) REFERENCES public.warehouse_transfers(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.warehouse_transfer_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id uuid NOT NULL REFERENCES public.warehouse_transfers(id) ON DELETE CASCADE,
  central_ingredient_id uuid NULL REFERENCES public.central_ingredients(id) ON DELETE RESTRICT,
  source_outlet_ingredient_id uuid NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  target_outlet_ingredient_id uuid NULL REFERENCES public.ingredients(id) ON DELETE RESTRICT,
  item_name_snapshot text NOT NULL,
  unit text NOT NULL,
  qty numeric(12,3) NOT NULL CHECK (qty > 0),
  unit_cost integer NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  subtotal integer NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_warehouse_transfer_items_transfer
  ON public.warehouse_transfer_items(transfer_id);

-- ----------------------------------------------------------------------------
-- 9. TABEL: central_stock_opnames (SO Gudang Umum) & central_stock_movements (Kartu Stok Pusat)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.central_stock_opnames (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opname_no text NOT NULL UNIQUE,
  opname_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'waiting_approval' CHECK (
    status IN ('draft', 'waiting_approval', 'approved', 'rejected')
  ),
  items_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  total_variance_amount integer NOT NULL DEFAULT 0,
  notes text NULL,
  submitted_by_name text NOT NULL DEFAULT 'Staf Gudang Umum',
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by_name text NULL,
  approved_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_central_stock_opnames_status
  ON public.central_stock_opnames(status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.central_stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  central_ingredient_id uuid NOT NULL REFERENCES public.central_ingredients(id) ON DELETE RESTRICT,
  movement_type text NOT NULL CHECK (
    movement_type IN (
      'initial_stock',
      'po_receive',
      'transfer_out',
      'transfer_in',
      'transfer_reject_return',
      'opname_adjustment',
      'waste',
      'manual_adjustment'
    )
  ),
  qty_delta numeric(12,3) NOT NULL,
  stock_before numeric(12,3) NOT NULL,
  stock_after numeric(12,3) NOT NULL,
  unit_cost integer NOT NULL DEFAULT 0,
  total_cost integer NOT NULL DEFAULT 0,
  reference_type text NULL,
  reference_id text NULL,
  reference_no text NULL,
  notes text NULL,
  created_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by_name text NOT NULL DEFAULT 'Sistem',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_central_stock_movements_ingredient_date
  ON public.central_stock_movements(central_ingredient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_central_stock_movements_created
  ON public.central_stock_movements(created_at DESC);

-- ----------------------------------------------------------------------------
-- 10. PENYELARASAN KARTU STOK OUTLET (stock_movements) & JURNAL (accounting_journals)
-- ----------------------------------------------------------------------------
ALTER TABLE public.stock_movements
  ADD COLUMN IF NOT EXISTS created_by_name text NULL,
  ADD COLUMN IF NOT EXISTS reference_no text NULL;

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
      'initial_stock',
      'sale_deduct',
      'refund_restore',
      'po_receive',
      'opname_adjustment',
      'waste',
      'transfer_out',
      'transfer_in',
      'transfer_reject_return',
      'stock_in',
      'stock_out',
      'manual_adjustment'
    )
  );

-- Izinkan accounting_journals.outlet_id NULL untuk transaksi level Gudang Umum / Holding
ALTER TABLE public.accounting_journals
  ALTER COLUMN outlet_id DROP NOT NULL;

ALTER TABLE public.accounting_journals
  ADD COLUMN IF NOT EXISTS warehouse_scope text NOT NULL DEFAULT 'outlet' CHECK (
    warehouse_scope IN ('outlet', 'central')
  ),
  ADD COLUMN IF NOT EXISTS created_by_name text NULL;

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
      'central_po_received',
      'central_po_paid',
      'central_opname',
      'warehouse_transfer',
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

-- Backfill nama user di stock_movements existing bila NULL
UPDATE public.stock_movements sm
SET created_by_name = p.full_name
FROM public.profiles p
WHERE sm.created_by = p.id
  AND sm.created_by_name IS NULL;

-- ----------------------------------------------------------------------------
-- 11. RLS POLICIES & GRANTS UNTUK SELURUH TABEL BARU + UPDATE accounting_journals
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'central_inventory_categories',
    'central_ingredients',
    'central_outlet_item_mappings',
    'central_suppliers',
    'central_purchase_orders',
    'central_stock_opnames',
    'central_stock_movements',
    'outlet_stock_requests',
    'outlet_stock_request_items',
    'warehouse_transfers',
    'warehouse_transfer_items'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon;', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE public.%I TO authenticated;', t);
  END LOOP;
END
$$;

-- Policy tabel master & pusat: semua staf outlet terautentikasi bisa SELECT (untuk request & penerimaan),
-- mutasi langsung dibatasi ke owner & warehouse.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'central_inventory_categories',
    'central_ingredients',
    'central_outlet_item_mappings',
    'central_suppliers',
    'central_purchase_orders',
    'central_stock_opnames',
    'central_stock_movements'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_staff_select ON public.%I;', t, t);
    EXECUTE format(
      'CREATE POLICY %I_staff_select ON public.%I FOR SELECT TO authenticated USING (public.current_user_role()::text IN (''owner'', ''warehouse'', ''cashier''));',
      t, t
    );

    EXECUTE format('DROP POLICY IF EXISTS %I_central_mutate ON public.%I;', t, t);
    EXECUTE format(
      'CREATE POLICY %I_central_mutate ON public.%I FOR ALL TO authenticated USING (public.current_user_role()::text IN (''owner'', ''warehouse'')) WITH CHECK (public.current_user_role()::text IN (''owner'', ''warehouse''));',
      t, t
    );
  END LOOP;
END
$$;

-- Policy outlet_stock_requests & items
DROP POLICY IF EXISTS outlet_stock_requests_select ON public.outlet_stock_requests;
CREATE POLICY outlet_stock_requests_select
  ON public.outlet_stock_requests
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_role()::text IN ('owner', 'warehouse')
    OR outlet_id = public.current_user_outlet_id()
  );

DROP POLICY IF EXISTS outlet_stock_requests_mutate ON public.outlet_stock_requests;
CREATE POLICY outlet_stock_requests_mutate
  ON public.outlet_stock_requests
  FOR ALL
  TO authenticated
  USING (
    public.current_user_role()::text IN ('owner', 'warehouse')
    OR (
      outlet_id = public.current_user_outlet_id()
      AND public.current_user_role()::text IN ('cashier', 'warehouse')
    )
  )
  WITH CHECK (
    public.current_user_role()::text IN ('owner', 'warehouse')
    OR (
      outlet_id = public.current_user_outlet_id()
      AND public.current_user_role()::text IN ('cashier', 'warehouse')
    )
  );

DROP POLICY IF EXISTS outlet_stock_request_items_select ON public.outlet_stock_request_items;
CREATE POLICY outlet_stock_request_items_select
  ON public.outlet_stock_request_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.outlet_stock_requests r
      WHERE r.id = request_id
        AND (
          public.current_user_role()::text IN ('owner', 'warehouse')
          OR r.outlet_id = public.current_user_outlet_id()
        )
    )
  );

DROP POLICY IF EXISTS outlet_stock_request_items_mutate ON public.outlet_stock_request_items;
CREATE POLICY outlet_stock_request_items_mutate
  ON public.outlet_stock_request_items
  FOR ALL
  TO authenticated
  USING (
    public.current_user_role()::text IN ('owner', 'warehouse', 'cashier')
  )
  WITH CHECK (
    public.current_user_role()::text IN ('owner', 'warehouse', 'cashier')
  );

-- Policy warehouse_transfers & items
DROP POLICY IF EXISTS warehouse_transfers_select ON public.warehouse_transfers;
CREATE POLICY warehouse_transfers_select
  ON public.warehouse_transfers
  FOR SELECT
  TO authenticated
  USING (
    public.current_user_role()::text IN ('owner', 'warehouse')
    OR source_outlet_id = public.current_user_outlet_id()
    OR target_outlet_id = public.current_user_outlet_id()
  );

DROP POLICY IF EXISTS warehouse_transfers_mutate ON public.warehouse_transfers;
CREATE POLICY warehouse_transfers_mutate
  ON public.warehouse_transfers
  FOR ALL
  TO authenticated
  USING (
    public.current_user_role()::text IN ('owner', 'warehouse')
    OR (
      public.current_user_role()::text = 'cashier'
      AND (
        source_outlet_id = public.current_user_outlet_id()
        OR target_outlet_id = public.current_user_outlet_id()
      )
    )
  )
  WITH CHECK (
    public.current_user_role()::text IN ('owner', 'warehouse')
    OR (
      public.current_user_role()::text = 'cashier'
      AND (
        source_outlet_id = public.current_user_outlet_id()
        OR target_outlet_id = public.current_user_outlet_id()
      )
    )
  );

DROP POLICY IF EXISTS warehouse_transfer_items_select ON public.warehouse_transfer_items;
CREATE POLICY warehouse_transfer_items_select
  ON public.warehouse_transfer_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.warehouse_transfers wt
      WHERE wt.id = transfer_id
        AND (
          public.current_user_role()::text IN ('owner', 'warehouse')
          OR wt.source_outlet_id = public.current_user_outlet_id()
          OR wt.target_outlet_id = public.current_user_outlet_id()
        )
    )
  );

DROP POLICY IF EXISTS warehouse_transfer_items_mutate ON public.warehouse_transfer_items;
CREATE POLICY warehouse_transfer_items_mutate
  ON public.warehouse_transfer_items
  FOR ALL
  TO authenticated
  USING (
    public.current_user_role()::text IN ('owner', 'warehouse', 'cashier')
  )
  WITH CHECK (
    public.current_user_role()::text IN ('owner', 'warehouse', 'cashier')
  );

-- Update RLS accounting_journals agar mendukung baris central (outlet_id IS NULL)
DROP POLICY IF EXISTS accounting_journals_select_staff ON public.accounting_journals;
CREATE POLICY accounting_journals_select_staff
  ON public.accounting_journals
  FOR SELECT
  TO authenticated
  USING (
    outlet_id = public.current_user_outlet_id()
    OR public.current_user_role() = 'owner'
    OR (outlet_id IS NULL AND public.current_user_role()::text IN ('owner', 'warehouse'))
  );

DROP POLICY IF EXISTS accounting_journals_insert_staff ON public.accounting_journals;
CREATE POLICY accounting_journals_insert_staff
  ON public.accounting_journals
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (outlet_id = public.current_user_outlet_id() AND public.current_user_role()::text IN ('owner', 'warehouse', 'cashier'))
    OR (outlet_id IS NULL AND public.current_user_role()::text IN ('owner', 'warehouse'))
  );

-- ----------------------------------------------------------------------------
-- 12. TRIGGERS: updated_at & AUDIT TRAIL (record_table_audit_log)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'central_inventory_categories',
    'central_ingredients',
    'central_outlet_item_mappings',
    'central_suppliers',
    'central_purchase_orders',
    'central_stock_opnames',
    'outlet_stock_requests',
    'warehouse_transfers'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();',
      t, t
    );

    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%I ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_audit_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.record_table_audit_log();',
      t, t
    );
  END LOOP;
END
$$;

DROP TRIGGER IF EXISTS trg_audit_central_stock_movements ON public.central_stock_movements;
CREATE TRIGGER trg_audit_central_stock_movements
  AFTER INSERT OR UPDATE OR DELETE ON public.central_stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.record_table_audit_log();

-- ----------------------------------------------------------------------------
-- 13. SEED KATEGORI MASTER GUDANG UMUM AWAL
-- ----------------------------------------------------------------------------
INSERT INTO public.central_inventory_categories (name, sort_order, is_active, created_by_name)
VALUES
  ('Sayur & Bumbu', 1, true, 'Sistem'),
  ('Daging & Ayam', 2, true, 'Sistem'),
  ('Bahan Bar & Minuman', 3, true, 'Sistem'),
  ('Sembako & Bahan Kering', 4, true, 'Sistem'),
  ('Packaging & Kemasan', 5, true, 'Sistem'),
  ('Bahan Umum', 6, true, 'Sistem')
ON CONFLICT DO NOTHING;

-- Ikutkan kategori unik yang sudah pernah dibuat di outlet agar langsung tersedia di Master Umum
INSERT INTO public.central_inventory_categories (name, sort_order, is_active, created_by_name)
SELECT DISTINCT
  trim(ic.name),
  20,
  true,
  'Migrasi Outlet'
FROM public.inventory_categories ic
WHERE ic.deleted_at IS NULL
  AND char_length(trim(COALESCE(ic.name, ''))) BETWEEN 2 AND 60
ON CONFLICT DO NOTHING;

-- ----------------------------------------------------------------------------
-- 14. AKTIFKAN REALTIME UNTUK NOTIFIKASI TRANSFER & REQUEST BARANG
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND tablename = 'warehouse_transfers'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.warehouse_transfers;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND tablename = 'outlet_stock_requests'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.outlet_stock_requests;
    END IF;
  END IF;
END
$$;
