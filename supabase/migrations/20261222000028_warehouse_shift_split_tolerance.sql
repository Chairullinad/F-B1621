-- ============================================================================
-- Migrasi 0028: Kontrol Max-Min Stok & Toleransi Rugi (%) Gudang Pusat,
--               Backfill Data Barang Semua Outlet ke Gudang Pusat,
--               Stok & Harga Link Menu Kedai, Status Buka/Tutup Shift Outlet,
--               dan Tabel Split Pembayaran dalam 1 Bill
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. KOLOM PRICING, MAX STOK, & TOLERANSI KERUGIAN (%) PADA GUDANG UMUM & OUTLET
-- ----------------------------------------------------------------------------
ALTER TABLE public.central_ingredients
  ADD COLUMN IF NOT EXISTS purchase_price integer NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  ADD COLUMN IF NOT EXISTS purchase_discount integer NOT NULL DEFAULT 0 CHECK (purchase_discount >= 0),
  ADD COLUMN IF NOT EXISTS shipping_cost integer NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
  ADD COLUMN IF NOT EXISTS ppn_amount integer NOT NULL DEFAULT 0 CHECK (ppn_amount >= 0),
  ADD COLUMN IF NOT EXISTS selling_price integer NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
  ADD COLUMN IF NOT EXISTS max_stock numeric(14,3) NOT NULL DEFAULT 0 CHECK (max_stock >= 0),
  ADD COLUMN IF NOT EXISTS loss_tolerance_percent numeric(6,2) NOT NULL DEFAULT 0 CHECK (loss_tolerance_percent >= 0 AND loss_tolerance_percent <= 1000);

ALTER TABLE public.ingredients
  ADD COLUMN IF NOT EXISTS purchase_price integer NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  ADD COLUMN IF NOT EXISTS purchase_discount integer NOT NULL DEFAULT 0 CHECK (purchase_discount >= 0),
  ADD COLUMN IF NOT EXISTS shipping_cost integer NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
  ADD COLUMN IF NOT EXISTS ppn_amount integer NOT NULL DEFAULT 0 CHECK (ppn_amount >= 0),
  ADD COLUMN IF NOT EXISTS selling_price integer NOT NULL DEFAULT 0 CHECK (selling_price >= 0),
  ADD COLUMN IF NOT EXISTS max_stock numeric(14,3) NOT NULL DEFAULT 0 CHECK (max_stock >= 0),
  ADD COLUMN IF NOT EXISTS loss_tolerance_percent numeric(6,2) NOT NULL DEFAULT 0 CHECK (loss_tolerance_percent >= 0 AND loss_tolerance_percent <= 1000);

-- Pastikan kategori unik dari master bahan outlet juga terdaftar di Master Kategori Gudang Umum
INSERT INTO public.central_inventory_categories (name, sort_order, is_active, created_by_name)
SELECT DISTINCT
  trim(i.category),
  30,
  true,
  'Sinkronisasi Outlet'
FROM public.ingredients i
WHERE i.deleted_at IS NULL
  AND char_length(trim(COALESCE(i.category, ''))) BETWEEN 2 AND 60
ON CONFLICT DO NOTHING;

-- Backfill barang yang sudah ada di seluruh outlet ke Master Barang Gudang Pusat (central_ingredients)
-- Aturan 1 barang Gudang Umum = 1 Outlet agar pembagian stok & mutasi per cabang jelas.
-- Info yang tidak ada di data outlet (SKU, max_stock, catatan, toleransi) dibiarkan kosong/0 agar disesuaikan tim gudang.
DO $$
DECLARE
  r record;
  v_central_id uuid;
  v_cat_id uuid;
  v_cat_name text;
  v_buy_price integer;
BEGIN
  FOR r IN
    SELECT
      i.*,
      trim(COALESCE(i.category, 'Bahan Umum')) AS resolved_cat
    FROM public.ingredients i
    WHERE i.deleted_at IS NULL
      AND char_length(trim(COALESCE(i.name, ''))) >= 1
      AND NOT EXISTS (
        SELECT 1
        FROM public.central_outlet_item_mappings m
        WHERE m.deleted_at IS NULL
          AND m.outlet_ingredient_id = i.id
      )
    ORDER BY i.created_at ASC
  LOOP
    SELECT id, name
    INTO v_cat_id, v_cat_name
    FROM public.central_inventory_categories
    WHERE deleted_at IS NULL
      AND lower(trim(name)) = lower(r.resolved_cat)
    LIMIT 1;

    v_buy_price := GREATEST(0, COALESCE(NULLIF(r.purchase_price, 0), r.unit_cost, 0));

    INSERT INTO public.central_ingredients (
      sku,
      name,
      category_id,
      category,
      unit,
      current_stock,
      min_stock,
      max_stock,
      unit_cost,
      purchase_price,
      purchase_discount,
      shipping_cost,
      ppn_amount,
      selling_price,
      loss_tolerance_percent,
      notes,
      is_active,
      created_by_name
    )
    VALUES (
      NULL,
      trim(r.name),
      v_cat_id,
      COALESCE(v_cat_name, r.resolved_cat, 'Bahan Umum'),
      r.unit,
      0,
      GREATEST(0, COALESCE(r.min_stock, 0)),
      GREATEST(0, COALESCE(r.max_stock, 0)),
      GREATEST(0, COALESCE(r.unit_cost, 0)),
      v_buy_price,
      GREATEST(0, COALESCE(r.purchase_discount, 0)),
      GREATEST(0, COALESCE(r.shipping_cost, 0)),
      GREATEST(0, COALESCE(r.ppn_amount, 0)),
      GREATEST(0, COALESCE(r.selling_price, 0)),
      GREATEST(0, COALESCE(r.loss_tolerance_percent, 0)),
      NULL,
      true,
      'Sinkronisasi Awal Outlet'
    )
    RETURNING id INTO v_central_id;

    INSERT INTO public.central_outlet_item_mappings (
      central_ingredient_id,
      outlet_id,
      outlet_ingredient_id,
      is_active,
      mapped_by_name
    )
    VALUES (
      v_central_id,
      r.outlet_id,
      r.id,
      true,
      'Sinkronisasi Awal Outlet'
    )
    ON CONFLICT DO NOTHING;
  END LOOP;
END
$$;

-- ----------------------------------------------------------------------------
-- 2. HUBUNGKAN MENU & KEDAI DENGAN MASTER BARANG OUTLET & STOK PRODUK
-- ----------------------------------------------------------------------------
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS linked_ingredient_id uuid NULL REFERENCES public.ingredients(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stock_qty numeric(14,3) NULL CHECK (stock_qty IS NULL OR stock_qty >= 0);

CREATE INDEX IF NOT EXISTS idx_products_linked_ingredient
  ON public.products(outlet_id, linked_ingredient_id)
  WHERE deleted_at IS NULL AND linked_ingredient_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. STATUS BUKA / TUTUP SHIFT OUTLET (KUNCI PESANAN SAAT CLOSING SHIFT)
-- ----------------------------------------------------------------------------
ALTER TABLE public.outlets
  ADD COLUMN IF NOT EXISTS is_shift_open boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS shift_opened_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS shift_opened_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shift_opened_by_name text NULL,
  ADD COLUMN IF NOT EXISTS shift_closed_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS shift_closed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS shift_closed_by_name text NULL;

-- ----------------------------------------------------------------------------
-- 4. SPLIT PEMBAYARAN DALAM 1 BILL (TUNAI + QRIS)
-- ----------------------------------------------------------------------------
ALTER TYPE public.payment_method ADD VALUE IF NOT EXISTS 'split';

CREATE TABLE IF NOT EXISTS public.payment_splits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id uuid NOT NULL REFERENCES public.outlets(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  method text NOT NULL CHECK (method IN ('cash', 'qris')),
  amount integer NOT NULL CHECK (amount > 0),
  amount_received integer NOT NULL DEFAULT 0 CHECK (amount_received >= 0),
  change_amount integer NOT NULL DEFAULT 0 CHECK (change_amount >= 0),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_splits_order_id
  ON public.payment_splits(order_id);

CREATE INDEX IF NOT EXISTS idx_payment_splits_outlet_created
  ON public.payment_splits(outlet_id, created_at DESC);

ALTER TABLE public.payment_splits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_splits FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.payment_splits FROM anon;
GRANT SELECT, INSERT ON TABLE public.payment_splits TO authenticated;

DROP POLICY IF EXISTS payment_splits_staff_select ON public.payment_splits;
CREATE POLICY payment_splits_staff_select
  ON public.payment_splits
  FOR SELECT
  TO authenticated
  USING (
    outlet_id = public.current_user_outlet_id()
    OR public.current_user_role() = 'owner'
  );

DROP POLICY IF EXISTS payment_splits_staff_insert ON public.payment_splits;
CREATE POLICY payment_splits_staff_insert
  ON public.payment_splits
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      outlet_id = public.current_user_outlet_id()
      AND public.current_user_role()::text IN ('owner', 'cashier')
    )
    OR public.current_user_role() = 'owner'
  );

DROP TRIGGER IF EXISTS trg_audit_payment_splits ON public.payment_splits;
CREATE TRIGGER trg_audit_payment_splits
  AFTER INSERT OR UPDATE OR DELETE ON public.payment_splits
  FOR EACH ROW EXECUTE FUNCTION public.record_table_audit_log();
