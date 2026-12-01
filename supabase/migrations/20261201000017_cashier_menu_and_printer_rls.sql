-- ============================================================================
-- Migration: 20261201000017_cashier_menu_and_printer_rls.sql
-- Deskripsi: Menyelaraskan policy RLS agar kasir (role = 'cashier') dapat
--            mengelola Daftar Menu, Kategori, Add-On, serta Pengaturan Printer
--            KHUSUS pada outlet tempatnya bekerja (current_user_outlet_id()).
-- ============================================================================

-- 1. Kategori: Owner & Kasir pada outlet aktifnya
DROP POLICY IF EXISTS categories_insert_owner ON public.categories;
CREATE POLICY categories_insert_owner
  ON public.categories
  FOR INSERT
  TO authenticated
  WITH CHECK (
    outlet_id = public.current_user_outlet_id()
    AND public.current_user_role() IN ('owner', 'cashier')
  );

DROP POLICY IF EXISTS categories_update_owner ON public.categories;
CREATE POLICY categories_update_owner
  ON public.categories
  FOR UPDATE
  TO authenticated
  USING (
    outlet_id = public.current_user_outlet_id()
    AND public.current_user_role() IN ('owner', 'cashier')
  )
  WITH CHECK (
    outlet_id = public.current_user_outlet_id()
    AND public.current_user_role() IN ('owner', 'cashier')
  );

-- 2. Produk / Menu: Owner & Kasir pada outlet aktifnya
DROP POLICY IF EXISTS products_insert_owner ON public.products;
CREATE POLICY products_insert_owner
  ON public.products
  FOR INSERT
  TO authenticated
  WITH CHECK (
    outlet_id = public.current_user_outlet_id()
    AND public.current_user_role() IN ('owner', 'cashier')
  );

DROP POLICY IF EXISTS products_update_owner ON public.products;
CREATE POLICY products_update_owner
  ON public.products
  FOR UPDATE
  TO authenticated
  USING (
    outlet_id = public.current_user_outlet_id()
    AND public.current_user_role() IN ('owner', 'cashier')
  )
  WITH CHECK (
    outlet_id = public.current_user_outlet_id()
    AND public.current_user_role() IN ('owner', 'cashier')
  );

-- 3. Add-On Menu: Kasir dapat mengelola khusus outlet tempatnya bekerja
DROP POLICY IF EXISTS addon_groups_write_cashier ON public.product_addon_groups;
CREATE POLICY addon_groups_write_cashier
  ON public.product_addon_groups
  FOR ALL
  TO authenticated
  USING (
    public.current_user_role() = 'cashier'
    AND outlet_id = public.current_user_outlet_id()
  )
  WITH CHECK (
    public.current_user_role() = 'cashier'
    AND outlet_id = public.current_user_outlet_id()
  );

DROP POLICY IF EXISTS addon_options_write_cashier ON public.product_addon_options;
CREATE POLICY addon_options_write_cashier
  ON public.product_addon_options
  FOR ALL
  TO authenticated
  USING (
    public.current_user_role() = 'cashier'
    AND outlet_id = public.current_user_outlet_id()
  )
  WITH CHECK (
    public.current_user_role() = 'cashier'
    AND outlet_id = public.current_user_outlet_id()
  );

DROP POLICY IF EXISTS addon_assignments_write_cashier ON public.product_addon_assignments;
CREATE POLICY addon_assignments_write_cashier
  ON public.product_addon_assignments
  FOR ALL
  TO authenticated
  USING (
    public.current_user_role() = 'cashier'
    AND outlet_id = public.current_user_outlet_id()
  )
  WITH CHECK (
    public.current_user_role() = 'cashier'
    AND outlet_id = public.current_user_outlet_id()
  );

-- 4. Pengaturan Printer: Kasir dapat menambah/mengubah/menghubungkan printer di cabangnya sendiri
DROP POLICY IF EXISTS printer_stations_write_cashier ON public.printer_stations;
CREATE POLICY printer_stations_write_cashier
  ON public.printer_stations
  FOR ALL
  TO authenticated
  USING (
    public.current_user_role() = 'cashier'
    AND outlet_id = public.current_user_outlet_id()
  )
  WITH CHECK (
    public.current_user_role() = 'cashier'
    AND outlet_id = public.current_user_outlet_id()
  );
