-- ============================================================================
-- Migrasi 0024: Perbaikan Pembatalan / Hapus Per Item Order Lunas (PAID/READY/SERVED)
-- 1. Memperbarui trigger enforce_order_business_rules & enforce_order_items_editable_only_when_pending
--    agar mengizinkan perubahan nominal/item pada order PAID/READY/SERVED HANYA ketika
--    flag transaksi lokal 'app.allow_paid_item_void' = 'true' disetel oleh RPC terkontrol.
-- 2. Menyediakan RPC atomik public.void_paid_order_items(...) untuk menjalankan update
--    orders, update/delete order_items, serta insert/update refunds dalam 1 transaksi DB.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.enforce_order_business_rules()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_actor_role text;
  v_allow_paid_item_void boolean := false;
BEGIN
  -- Jika hanya melakukan soft delete, izinkan
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    NEW.version := OLD.version + 1;
    RETURN NEW;
  END IF;

  -- Status final EXPIRED dan CANCELLED tidak bisa diubah lagi
  IF OLD.status IN ('expired', 'cancelled') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'Order dengan status % bersifat final dan tidak dapat diubah.', OLD.status;
  END IF;

  v_allow_paid_item_void :=
    COALESCE(current_setting('app.allow_paid_item_void', true), '') = 'true';

  -- Jika order sudah PAID / READY / SERVED, nominal keuangan dan meja tidak boleh diedit langsung
  IF OLD.status IN ('paid', 'ready', 'served') THEN
    IF COALESCE(NEW.table_id::text, '') <> COALESCE(OLD.table_id::text, '') THEN
      RAISE EXCEPTION 'Order yang sudah dibayar (%) tidak dapat dipindahkan mejanya.', OLD.status;
    END IF;

    IF NOT v_allow_paid_item_void THEN
      IF NEW.subtotal <> OLD.subtotal
         OR NEW.discount <> OLD.discount
         OR COALESCE(NEW.discount_reason, '') <> COALESCE(OLD.discount_reason, '')
         OR COALESCE(NEW.service_rate, -1) <> COALESCE(OLD.service_rate, -1)
         OR NEW.service_amount <> OLD.service_amount
         OR COALESCE(NEW.tax_rate, -1) <> COALESCE(OLD.tax_rate, -1)
         OR NEW.tax_amount <> OLD.tax_amount
         OR NEW.price_includes_tax <> OLD.price_includes_tax
         OR NEW.total <> OLD.total
      THEN
        RAISE EXCEPTION 'Order yang sudah dibayar (%) tidak dapat diedit nominal atau mejanya.', OLD.status;
      END IF;
    END IF;
  END IF;

  -- Aturan pembatalan order SERVED: Hanya Owner yang boleh membatalkan
  IF OLD.status = 'served' AND NEW.status = 'cancelled' THEN
    SELECT p.role::text INTO v_actor_role
    FROM public.profiles p
    WHERE p.id = COALESCE(auth.uid(), NEW.cancelled_by)
      AND p.is_active = true
      AND p.deleted_at IS NULL;

    v_actor_role := COALESCE(v_actor_role, nullif(current_setting('app.audit_role', true), ''));

    IF COALESCE(v_actor_role, '') <> 'owner' THEN
      RAISE EXCEPTION 'Order berstatus SERVED hanya dapat dibatalkan oleh Owner untuk kesalahan outlet.';
    END IF;
  END IF;

  -- Otomatis kunci/akhiri sesi pemantauan pelanggan saat order mencapai SERVED, EXPIRED, atau CANCELLED
  IF NEW.status IN ('served', 'expired', 'cancelled') AND OLD.tracking_expired_at IS NULL THEN
    NEW.tracking_expired_at := COALESCE(NEW.tracking_expired_at, now());
  END IF;

  -- Naikkan version secara otomatis untuk optimistic locking
  NEW.version := OLD.version + 1;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_order_items_editable_only_when_pending()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_order_status public.order_status;
  v_order_source public.order_source;
  v_order_created_at timestamptz;
  v_target_order_id uuid;
  v_allow_paid_item_void boolean := false;
BEGIN
  v_target_order_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.order_id ELSE NEW.order_id END;

  SELECT status, source, created_at
    INTO v_order_status, v_order_source, v_order_created_at
  FROM public.orders
  WHERE id = v_target_order_id;

  IF v_order_status IS NULL THEN
    RAISE EXCEPTION 'Order induk tidak ditemukan.';
  END IF;

  -- Izinkan INSERT item saat pembuatan order manual oleh kasir dalam transaksi yang sama
  IF TG_OP = 'INSERT'
     AND v_order_status = 'paid'
     AND v_order_source = 'cashier'
     AND v_order_created_at = now()
  THEN
    RETURN NEW;
  END IF;

  -- Izinkan UPDATE/DELETE item pada order PAID/READY/SERVED hanya via RPC void_paid_order_items
  v_allow_paid_item_void :=
    COALESCE(current_setting('app.allow_paid_item_void', true), '') = 'true';
  IF v_allow_paid_item_void
     AND v_order_status IN ('paid', 'ready', 'served')
     AND TG_OP IN ('UPDATE', 'DELETE')
  THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF v_order_status <> 'pending' THEN
    RAISE EXCEPTION 'Item order hanya dapat diubah atau dihapus saat status order masih PENDING (status saat ini: %).', v_order_status;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE OR REPLACE FUNCTION public.void_paid_order_items(
  p_outlet_id uuid,
  p_order_id uuid,
  p_expected_version integer,
  p_actor_user_id uuid,
  p_actor_role text,
  p_reason_category public.refund_reason_category,
  p_reason text,
  p_subtotal integer,
  p_discount integer,
  p_discount_reason text,
  p_service_amount integer,
  p_tax_amount integer,
  p_total integer,
  p_refund_increment integer,
  p_items jsonb,
  p_device text DEFAULT 'cashier-browser',
  p_ip text DEFAULT '127.0.0.1'
)
RETURNS TABLE (
  order_id uuid,
  order_no text,
  new_total integer,
  new_version integer,
  refund_recorded integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_item_input jsonb;
  v_order_item_id uuid;
  v_qty_after integer;
  v_item public.order_items%ROWTYPE;
  v_remaining_count integer := 0;
  v_new_cogs integer := 0;
  v_new_version integer := 0;
  v_is_entertain boolean := false;
  v_payment_id uuid;
  v_refund public.refunds%ROWTYPE;
  v_refund_recorded integer := 0;
  v_clean_reason text := trim(COALESCE(p_reason, ''));
BEGIN
  IF length(v_clean_reason) < 3 THEN
    RAISE EXCEPTION 'Alasan pembatalan per item wajib diisi (minimal 3 karakter).';
  END IF;

  SELECT *
    INTO v_order
  FROM public.orders
  WHERE id = p_order_id
    AND outlet_id = p_outlet_id
    AND deleted_at IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order tidak ditemukan.';
  END IF;

  IF v_order.status NOT IN ('paid', 'ready', 'served') THEN
    RAISE EXCEPTION 'Order berstatus % tidak dapat dibatalkan per item.', upper(v_order.status::text);
  END IF;

  IF v_order.version <> p_expected_version THEN
    RAISE EXCEPTION 'Order telah berubah di perangkat lain. Muat ulang data sebelum melanjutkan.';
  END IF;

  IF v_order.status = 'served' THEN
    IF COALESCE(p_actor_role, '') <> 'owner' THEN
      RAISE EXCEPTION 'Order yang sudah disajikan (SERVED) hanya dapat dibatalkan itemnya oleh Owner.';
    END IF;
    IF p_reason_category <> 'outlet_fault' THEN
      RAISE EXCEPTION 'Order berstatus SERVED hanya boleh dibatalkan jika terjadi Kesalahan Outlet.';
    END IF;
  END IF;

  PERFORM public.set_audit_context(
    p_actor_user_id,
    p_actor_role,
    COALESCE(NULLIF(trim(p_device), ''), 'cashier-browser'),
    COALESCE(NULLIF(trim(p_ip), ''), '127.0.0.1'),
    format('Pembatalan per item (%s): %s', p_reason_category::text, v_clean_reason)
  );
  PERFORM set_config('app.allow_paid_item_void', 'true', true);

  FOR v_item_input IN
    SELECT value FROM jsonb_array_elements(COALESCE(p_items, '[]'::jsonb))
  LOOP
    v_order_item_id := (v_item_input ->> 'order_item_id')::uuid;
    v_qty_after := GREATEST(0, COALESCE((v_item_input ->> 'qty_after')::integer, 0));

    SELECT *
      INTO v_item
    FROM public.order_items
    WHERE id = v_order_item_id
      AND order_id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item order yang dipilih sudah berubah atau tidak ditemukan.';
    END IF;

    IF v_qty_after = 0 THEN
      DELETE FROM public.order_items WHERE id = v_item.id;
    ELSIF v_qty_after < v_item.qty THEN
      UPDATE public.order_items
      SET
        qty = v_qty_after,
        line_total = v_item.unit_price * v_qty_after,
        cogs_line_total = COALESCE(v_item.cogs_unit_snapshot, 0) * v_qty_after
      WHERE id = v_item.id;
    END IF;
  END LOOP;

  SELECT COUNT(*)::integer, COALESCE(SUM(cogs_line_total), 0)::integer
    INTO v_remaining_count, v_new_cogs
  FROM public.order_items
  WHERE order_id = p_order_id;

  IF v_remaining_count <= 0 THEN
    RAISE EXCEPTION 'Seluruh item pada order dibatalkan. Gunakan pembatalan penuh order.';
  END IF;

  UPDATE public.orders
  SET
    subtotal = p_subtotal,
    discount = p_discount,
    discount_reason = p_discount_reason,
    service_amount = p_service_amount,
    tax_amount = p_tax_amount,
    total = p_total,
    cogs_amount = v_new_cogs
  WHERE id = p_order_id
    AND outlet_id = p_outlet_id
    AND version = p_expected_version
  RETURNING version INTO v_new_version;

  IF v_new_version IS NULL THEN
    RAISE EXCEPTION 'Gagal membatalkan item (order telah berubah di perangkat lain).';
  END IF;

  v_is_entertain := COALESCE((to_jsonb(v_order) ->> 'is_entertain')::boolean, false);
  IF NOT v_is_entertain AND COALESCE(p_refund_increment, 0) > 0 THEN
    SELECT id
      INTO v_payment_id
    FROM public.payments
    WHERE order_id = p_order_id
    LIMIT 1;

    IF v_payment_id IS NOT NULL THEN
      SELECT *
        INTO v_refund
      FROM public.refunds
      WHERE order_id = p_order_id
      FOR UPDATE;

      IF FOUND THEN
        UPDATE public.refunds
        SET
          amount = v_refund.amount + p_refund_increment,
          reason_category = p_reason_category,
          reason = trim(COALESCE(v_refund.reason, '')) || ' | Batal item: ' || v_clean_reason
        WHERE id = v_refund.id;
      ELSE
        INSERT INTO public.refunds (
          order_id,
          payment_id,
          amount,
          reason_category,
          reason,
          created_by
        )
        VALUES (
          p_order_id,
          v_payment_id,
          p_refund_increment,
          p_reason_category,
          v_clean_reason,
          p_actor_user_id
        );
      END IF;
      v_refund_recorded := p_refund_increment;
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    v_order.id,
    v_order.order_no,
    p_total,
    v_new_version,
    v_refund_recorded;
END;
$$;

REVOKE ALL ON FUNCTION public.void_paid_order_items(
  uuid, uuid, integer, uuid, text, public.refund_reason_category, text,
  integer, integer, text, integer, integer, integer, integer, jsonb, text, text
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.void_paid_order_items(
  uuid, uuid, integer, uuid, text, public.refund_reason_category, text,
  integer, integer, text, integer, integer, integer, integer, jsonb, text, text
) TO service_role;
