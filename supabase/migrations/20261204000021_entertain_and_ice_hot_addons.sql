-- ============================================================================
-- Migrasi 0021: Fitur Entertain (Menu Gratis) & Grup Add-on Pilihan Suhu (Ice/Hot)
-- 1. Menambahkan kolom is_entertain, entertain_reason, entertain_by, entertain_at
--    pada tabel public.orders. Nominal bill tidak di-0-kan (tetap tercatat
--    untuk kontrol & audit) dan stok bahan baku (BOM) tetap terpotong.
-- 2. Menyediakan grup Add-on wajib "Pilihan Suhu" (Ice / Hot, +Rp 0) untuk
--    menu Signature (kecuali Montblanc), Matcha, Coklat, Tea Variant, dan
--    Klasik (Black, Latte, Cappuccino) pada tiap cabang.
-- ============================================================================

-- 1. Kolom Entertain pada tabel orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS is_entertain boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS entertain_reason text NULL,
  ADD COLUMN IF NOT EXISTS entertain_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS entertain_at timestamptz NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'orders_entertain_requires_reason'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_entertain_requires_reason CHECK (
        is_entertain = false
        OR (
          entertain_reason IS NOT NULL
          AND length(trim(entertain_reason)) >= 3
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_outlet_entertain
  ON public.orders(outlet_id, created_at DESC)
  WHERE is_entertain = true AND deleted_at IS NULL;

-- 2. Auto-setup Add-on "Pilihan Suhu" (Ice / Hot, +Rp 0) per outlet
DO $$
DECLARE
  v_outlet record;
  v_group_id uuid;
  v_ice_exists boolean;
  v_hot_exists boolean;
BEGIN
  FOR v_outlet IN
    SELECT id FROM public.outlets WHERE deleted_at IS NULL
  LOOP
    SELECT id INTO v_group_id
    FROM public.product_addon_groups
    WHERE outlet_id = v_outlet.id
      AND deleted_at IS NULL
      AND lower(trim(name)) IN ('pilihan suhu', 'ice / hot', 'ice/hot', 'suhu')
    ORDER BY created_at ASC
    LIMIT 1;

    IF v_group_id IS NULL THEN
      INSERT INTO public.product_addon_groups (
        outlet_id,
        name,
        selection_type,
        is_required,
        max_select,
        sort_order,
        is_active
      )
      VALUES (
        v_outlet.id,
        'Pilihan Suhu',
        'single',
        true,
        1,
        1,
        true
      )
      RETURNING id INTO v_group_id;
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.product_addon_options
      WHERE group_id = v_group_id
        AND deleted_at IS NULL
        AND lower(trim(name)) IN ('ice', 'iced')
    ) INTO v_ice_exists;

    IF NOT v_ice_exists THEN
      INSERT INTO public.product_addon_options (
        group_id,
        outlet_id,
        name,
        price_delta,
        is_available,
        sort_order
      )
      VALUES (v_group_id, v_outlet.id, 'Ice', 0, true, 1);
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.product_addon_options
      WHERE group_id = v_group_id
        AND deleted_at IS NULL
        AND lower(trim(name)) = 'hot'
    ) INTO v_hot_exists;

    IF NOT v_hot_exists THEN
      INSERT INTO public.product_addon_options (
        group_id,
        outlet_id,
        name,
        price_delta,
        is_available,
        sort_order
      )
      VALUES (v_group_id, v_outlet.id, 'Hot', 0, true, 2);
    END IF;

    INSERT INTO public.product_addon_assignments (
      outlet_id,
      product_id,
      addon_group_id,
      sort_order
    )
    SELECT
      v_outlet.id,
      p.id,
      v_group_id,
      1
    FROM public.products p
    LEFT JOIN public.categories c ON c.id = p.category_id
    WHERE p.outlet_id = v_outlet.id
      AND p.deleted_at IS NULL
      AND lower(p.name) NOT LIKE '%montblanc%'
      AND lower(p.name) NOT LIKE '%mont blanc%'
      AND lower(coalesce(c.name, '')) NOT LIKE '%makanan%'
      AND lower(coalesce(c.name, '')) NOT LIKE '%food%'
      AND lower(coalesce(c.name, '')) NOT LIKE '%snack%'
      AND lower(coalesce(c.name, '')) NOT LIKE '%main course%'
      AND lower(coalesce(c.name, '')) NOT LIKE '%ramen%'
      AND (
        lower(coalesce(c.name, '')) LIKE '%signature%'
        OR lower(coalesce(c.name, '')) LIKE '%matcha%'
        OR lower(p.name) LIKE '%matcha%'
        OR lower(coalesce(c.name, '')) LIKE '%coklat%'
        OR lower(coalesce(c.name, '')) LIKE '%cokelat%'
        OR lower(coalesce(c.name, '')) LIKE '%chocolate%'
        OR lower(p.name) LIKE '%coklat%'
        OR lower(p.name) LIKE '%cokelat%'
        OR lower(p.name) LIKE '%chocolate%'
        OR lower(coalesce(c.name, '')) LIKE '%tea%'
        OR lower(p.name) LIKE '%tea%'
        OR lower(p.name) ~ '(^|[^a-z])teh([^a-z]|$)'
        OR (
          (
            lower(coalesce(c.name, '')) LIKE '%klasik%'
            OR lower(coalesce(c.name, '')) LIKE '%classic%'
          )
          AND (
            lower(p.name) LIKE '%black%'
            OR lower(p.name) LIKE '%americano%'
            OR lower(p.name) LIKE '%latte%'
            OR lower(p.name) LIKE '%cappuc%'
          )
        )
        OR lower(p.name) ~ '(^|[^a-z])(black|americano|latte|cappucino|cappuccino)([^a-z]|$)'
      )
    ON CONFLICT (product_id, addon_group_id) DO NOTHING;
  END LOOP;
END $$;
