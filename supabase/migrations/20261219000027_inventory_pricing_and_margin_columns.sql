-- ============================================================================
-- Migrasi 0027: Kolom Harga Beli, Diskon, Ongkir, PPN, Harga Jual, & Indeks
--               Optimasi Kueri Inventori (Gudang Umum, Outlet, & PO)
-- ============================================================================

-- 1. Kolom rincian harga & margin pada Master Barang Gudang Umum
ALTER TABLE public.central_ingredients
  ADD COLUMN IF NOT EXISTS purchase_price integer NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  ADD COLUMN IF NOT EXISTS purchase_discount integer NOT NULL DEFAULT 0 CHECK (purchase_discount >= 0),
  ADD COLUMN IF NOT EXISTS shipping_cost integer NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
  ADD COLUMN IF NOT EXISTS ppn_amount integer NOT NULL DEFAULT 0 CHECK (ppn_amount >= 0),
  ADD COLUMN IF NOT EXISTS selling_price integer NOT NULL DEFAULT 0 CHECK (selling_price >= 0);

UPDATE public.central_ingredients
SET purchase_price = unit_cost
WHERE purchase_price = 0 AND unit_cost > 0;

-- 2. Kolom rincian harga & margin pada Master Bahan Baku Outlet
ALTER TABLE public.ingredients
  ADD COLUMN IF NOT EXISTS purchase_price integer NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  ADD COLUMN IF NOT EXISTS purchase_discount integer NOT NULL DEFAULT 0 CHECK (purchase_discount >= 0),
  ADD COLUMN IF NOT EXISTS shipping_cost integer NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
  ADD COLUMN IF NOT EXISTS ppn_amount integer NOT NULL DEFAULT 0 CHECK (ppn_amount >= 0),
  ADD COLUMN IF NOT EXISTS selling_price integer NOT NULL DEFAULT 0 CHECK (selling_price >= 0);

UPDATE public.ingredients
SET purchase_price = unit_cost
WHERE purchase_price = 0 AND unit_cost > 0;

-- 3. Kolom diskon, ongkir, & PPN pada Purchase Order Gudang Umum dan Outlet
ALTER TABLE public.central_purchase_orders
  ADD COLUMN IF NOT EXISTS subtotal_amount integer NOT NULL DEFAULT 0 CHECK (subtotal_amount >= 0),
  ADD COLUMN IF NOT EXISTS discount_amount integer NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  ADD COLUMN IF NOT EXISTS shipping_cost integer NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
  ADD COLUMN IF NOT EXISTS ppn_amount integer NOT NULL DEFAULT 0 CHECK (ppn_amount >= 0);

UPDATE public.central_purchase_orders
SET subtotal_amount = total_amount
WHERE subtotal_amount = 0 AND total_amount > 0;

ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS subtotal_amount integer NOT NULL DEFAULT 0 CHECK (subtotal_amount >= 0),
  ADD COLUMN IF NOT EXISTS discount_amount integer NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  ADD COLUMN IF NOT EXISTS shipping_cost integer NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0),
  ADD COLUMN IF NOT EXISTS ppn_amount integer NOT NULL DEFAULT 0 CHECK (ppn_amount >= 0);

UPDATE public.purchase_orders
SET subtotal_amount = total_amount
WHERE subtotal_amount = 0 AND total_amount > 0;

-- 4. Indeks optimasi kueri Kartu Stok & Notifikasi Transfer Masuk
CREATE INDEX IF NOT EXISTS idx_stock_movements_outlet_ing_created
  ON public.stock_movements(outlet_id, ingredient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_warehouse_transfers_pending_target
  ON public.warehouse_transfers(target_type, target_outlet_id)
  WHERE status = 'pending_receipt';
