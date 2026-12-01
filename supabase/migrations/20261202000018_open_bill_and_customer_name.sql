-- ============================================================================
-- Migrasi 0018: Dukungan Fitur Open Bill & Identitas Atas Nama (customer_name)
--              pada Order Manual Kasir tanpa Default Nomor Meja
-- ============================================================================

-- 1. Tambah kolom identitas pelanggan & status Open Bill pada public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS customer_name text NULL,
  ADD COLUMN IF NOT EXISTS is_open_bill boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS open_bill_kitchen_status text NULL,
  ADD COLUMN IF NOT EXISTS current_kitchen_batch integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_open_bill_kitchen_status_check'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_open_bill_kitchen_status_check CHECK (
        open_bill_kitchen_status IS NULL
        OR open_bill_kitchen_status IN ('new', 'cooking', 'ready', 'served')
      );
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_current_kitchen_batch_check'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_current_kitchen_batch_check CHECK (
        current_kitchen_batch >= 1
      );
  END IF;
END
$$;

-- 2. Tambah penanda batch pengiriman dapur pada order_items agar + Tambah Pesanan
--    menandai item baru tanpa membingungkan koki dengan item batch sebelumnya.
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS kitchen_batch integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'order_items_kitchen_batch_check'
  ) THEN
    ALTER TABLE public.order_items
      ADD CONSTRAINT order_items_kitchen_batch_check CHECK (kitchen_batch >= 1);
  END IF;
END
$$;

-- 3. Perbarui constraint meja pada public.orders:
--    - Self-order QR meja (source = 'customer_qr') dine_in tetap wajib table_id.
--    - Order manual kasir (source = 'cashier') boleh tanpa table_id asalkan mengisi customer_name (Atas Nama).
ALTER TABLE public.orders
  DROP CONSTRAINT IF EXISTS orders_dine_in_requires_table;

ALTER TABLE public.orders
  ADD CONSTRAINT orders_dine_in_requires_table CHECK (
    order_type = 'takeaway'
    OR table_id IS NOT NULL
    OR (
      source = 'cashier'
      AND customer_name IS NOT NULL
      AND length(trim(customer_name)) > 0
    )
  );

CREATE INDEX IF NOT EXISTS idx_orders_open_bill_active
  ON public.orders(outlet_id, status, is_open_bill, created_at)
  WHERE deleted_at IS NULL;

-- 4. Pastikan Open Bill tidak ikut kedaluwarsa otomatis oleh job 15 menit
CREATE OR REPLACE FUNCTION public.expire_overdue_pending_orders()
RETURNS TABLE (
  expired_count integer,
  expired_order_ids uuid[],
  expired_order_nos text[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ids uuid[];
  v_nos text[];
  v_count integer := 0;
BEGIN
  PERFORM set_config('app.audit_role', 'system_expiry_job', true);
  PERFORM set_config(
    'app.audit_reason',
    'Kedaluwarsa otomatis server (> 15 menit belum dibayar/diverifikasi)',
    true
  );

  WITH expired_rows AS (
    UPDATE public.orders
       SET status = 'expired'
     WHERE status = 'pending'
       AND deleted_at IS NULL
       AND is_open_bill = false
       AND expires_at IS NOT NULL
       AND expires_at <= now()
    RETURNING id, order_no
  )
  SELECT array_agg(id), array_agg(order_no), count(*)::integer
    INTO v_ids, v_nos, v_count
    FROM expired_rows;

  expired_count := COALESCE(v_count, 0);
  expired_order_ids := COALESCE(v_ids, ARRAY[]::uuid[]);
  expired_order_nos := COALESCE(v_nos, ARRAY[]::text[]);
  RETURN NEXT;
END;
$$;

-- 5. Perbarui policy SELECT/UPDATE pada orders agar Kitchen & Waiter dapat memantau
--    Open Bill secara real-time, sementara self-order meja tetap tersembunyi sampai PAID.
DROP POLICY IF EXISTS orders_select_by_role ON public.orders;
CREATE POLICY orders_select_by_role
  ON public.orders
  FOR SELECT
  TO authenticated
  USING (
    outlet_id = public.current_user_outlet_id()
    AND deleted_at IS NULL
    AND (
      public.current_user_role() IN ('owner', 'cashier')
      OR (
        public.current_user_role() = 'kitchen'
        AND (
          status IN ('paid', 'ready')
          OR (
            is_open_bill = true
            AND status = 'pending'
            AND open_bill_kitchen_status IN ('new', 'cooking', 'ready')
          )
          OR (
            status = 'cancelled'
            AND (paid_at IS NOT NULL OR is_open_bill = true)
          )
        )
      )
      OR (
        public.current_user_role() = 'waiter'
        AND (
          status IN ('ready', 'served')
          OR (
            is_open_bill = true
            AND status = 'pending'
            AND open_bill_kitchen_status IN ('ready', 'served')
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS orders_update_kitchen_ready ON public.orders;
CREATE POLICY orders_update_kitchen_ready
  ON public.orders
  FOR UPDATE
  TO authenticated
  USING (
    outlet_id = public.current_user_outlet_id()
    AND public.current_user_role() = 'kitchen'
    AND (
      status = 'paid'
      OR (
        is_open_bill = true
        AND status = 'pending'
        AND open_bill_kitchen_status IN ('new', 'cooking')
      )
    )
  )
  WITH CHECK (
    outlet_id = public.current_user_outlet_id()
    AND public.current_user_role() = 'kitchen'
    AND (
      status = 'ready'
      OR (
        is_open_bill = true
        AND status = 'pending'
        AND open_bill_kitchen_status IN ('cooking', 'ready')
      )
    )
  );

DROP POLICY IF EXISTS orders_update_waiter_served ON public.orders;
CREATE POLICY orders_update_waiter_served
  ON public.orders
  FOR UPDATE
  TO authenticated
  USING (
    outlet_id = public.current_user_outlet_id()
    AND public.current_user_role() = 'waiter'
    AND (
      status = 'ready'
      OR (
        is_open_bill = true
        AND status = 'pending'
        AND open_bill_kitchen_status = 'ready'
      )
    )
  )
  WITH CHECK (
    outlet_id = public.current_user_outlet_id()
    AND public.current_user_role() = 'waiter'
    AND (
      status = 'served'
      OR (
        is_open_bill = true
        AND status = 'pending'
        AND open_bill_kitchen_status = 'served'
      )
    )
  );
