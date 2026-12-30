export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "owner" | "cashier" | "warehouse" | "kitchen" | "waiter";
export type OrderSource = "customer_qr" | "cashier";
export type OrderType = "dine_in" | "takeaway";
export type OpenBillKitchenStatus = "new" | "cooking" | "ready" | "served";
export type OrderStatus =
  | "pending"
  | "paid"
  | "ready"
  | "served"
  | "expired"
  | "cancelled";
export type PaymentMethod = "cash" | "qris" | "split";
export type RefundReasonCategory = "outlet_fault" | "other";

export type PermissionKey =
  | "dashboard"
  | "stok_menu"
  | "absensi"
  | "absensi_lokasi"
  | "keuangan"
  | "transaksi"
  | "kasir"
  | "order_manual"
  | "closing_shift"
  | "closing_bookkeeping"
  | "closing_so"
  | "dapur"
  | "antar"
  | "menu_kedai"
  | "inventory"
  | "inventory_opname"
  | "opname_waste"
  | "inventory_transfer"
  | "inventory_request"
  | "supplier_po"
  | "gudang_umum"
  | "gudang_min_stock"
  | "gudang_restok_alert"
  | "gudang_kategori"
  | "gudang_supplier"
  | "gudang_po"
  | "gudang_distribusi"
  | "gudang_opname"
  | "gudang_kartu_stok"
  | "pengaturan"
  | "staf_audit";

export type UserCustomPermissions = Partial<Record<PermissionKey, boolean>>;

export interface DailyReportSections {
  sales: boolean;
  profit_loss: boolean;
  cash_flow: boolean;
  tax: boolean;
  journals: boolean;
  inventory: boolean;
  audit: boolean;
}

export interface HoldingSettingsRow {
  id: string;
  owner_email: string | null;
  daily_report_enabled: boolean;
  daily_report_time_wib: string;
  daily_report_outlet_ids: string[];
  daily_report_sections: DailyReportSections;
  last_daily_report_date: string | null;
  last_daily_report_sent_at: string | null;
  monthly_report_enabled: boolean;
  instant_events: InstantNotificationEvents;
  created_at: string;
  updated_at: string;
}

export interface InstantNotificationEvents {
  refund: boolean;
  paid_cancellation: boolean;
  discount: boolean;
  price_or_setting_change: boolean;
}

export interface OutletRow {
  id: string;
  name: string;
  address: string | null;
  receipt_footer: string | null;
  wifi_name?: string | null;
  wifi_password?: string | null;
  order_expiry_minutes: number;
  tax_enabled: boolean;
  tax_percent: number | null;
  service_enabled: boolean;
  service_percent: number | null;
  price_includes_tax: boolean;
  qris_enabled: boolean;
  qris_raw_payload: string | null;
  qris_merchant_name: string | null;
  max_cashier_discount_percent: number | null;
  max_cashier_discount_amount: number | null;
  is_shift_open?: boolean;
  shift_opened_at?: string | null;
  shift_opened_by?: string | null;
  shift_opened_by_name?: string | null;
  shift_closed_at?: string | null;
  shift_closed_by?: string | null;
  shift_closed_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationSettingsRow {
  id: string;
  outlet_id: string;
  owner_email: string | null;
  monthly_report_enabled: boolean;
  instant_events: InstantNotificationEvents;
  updated_at: string;
}

export interface ProfileRow {
  id: string;
  outlet_id: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  custom_permissions?: UserCustomPermissions | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CategoryRow {
  id: string;
  outlet_id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ProductRow {
  id: string;
  outlet_id: string;
  category_id: string;
  name: string;
  price: number;
  emoji?: string;
  cogs_estimate?: number;
  linked_ingredient_id?: string | null;
  stock_qty?: number | null;
  image_url: string | null;
  is_available: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface TableRow {
  id: string;
  outlet_id: string;
  table_no: number;
  name: string;
  qr_token: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface OrderRow {
  id: string;
  outlet_id: string;
  order_no: string;
  source: OrderSource;
  order_type: OrderType;
  table_id: string | null;
  customer_name?: string | null;
  is_open_bill?: boolean;
  open_bill_kitchen_status?: OpenBillKitchenStatus | null;
  current_kitchen_batch?: number;
  is_entertain?: boolean;
  entertain_reason?: string | null;
  entertain_by?: string | null;
  entertain_at?: string | null;
  payment_choice: PaymentMethod;
  status: OrderStatus;
  subtotal: number;
  discount: number;
  discount_reason: string | null;
  service_rate: number | null;
  service_amount: number;
  tax_rate: number | null;
  tax_amount: number;
  price_includes_tax: boolean;
  total: number;
  version: number;
  idempotency_key: string | null;
  customer_claimed_paid_at: string | null;
  tracking_expired_at: string | null;
  cooking_started_at?: string | null;
  cogs_amount?: number;
  expires_at: string | null;
  created_at: string;
  paid_at: string | null;
  ready_at: string | null;
  served_at: string | null;
  cancelled_at: string | null;
  paid_by: string | null;
  served_by: string | null;
  cancelled_by: string | null;
  cancel_reason: string | null;
  deleted_at: string | null;
}

export interface OrderItemAddonSnapshot {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  priceDelta: number;
}

export type AddonSelectionType = "single" | "multiple";

export interface ProductAddonGroupRow {
  id: string;
  outlet_id: string;
  name: string;
  selection_type: AddonSelectionType;
  is_required: boolean;
  max_select: number | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ProductAddonOptionRow {
  id: string;
  group_id: string;
  outlet_id: string;
  name: string;
  price_delta: number;
  is_available: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ProductAddonAssignmentRow {
  id: string;
  outlet_id: string;
  product_id: string;
  addon_group_id: string;
  sort_order: number;
  created_at: string;
}

export interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string;
  product_name: string;
  unit_price: number;
  qty: number;
  note: string | null;
  addons_snapshot?: OrderItemAddonSnapshot[] | null;
  kitchen_batch?: number;
  line_total: number;
  created_at: string;
  updated_at: string;
}

export interface PaymentRow {
  id: string;
  order_id: string;
  method: PaymentMethod;
  amount_received: number;
  change_amount: number;
  created_by: string;
  created_at: string;
}

export interface PaymentSplitRow {
  id: string;
  outlet_id: string;
  payment_id: string;
  order_id: string;
  method: "cash" | "qris";
  amount: number;
  amount_received: number;
  change_amount: number;
  created_by: string;
  created_at: string;
}

export interface RefundRow {
  id: string;
  order_id: string;
  payment_id: string;
  amount: number;
  reason_category: RefundReasonCategory;
  reason: string;
  created_by: string;
  created_at: string;
}

export interface AuditLogRow {
  id: number;
  outlet_id: string | null;
  user_id: string | null;
  role: string | null;
  device: string | null;
  ip: string | null;
  action: string;
  entity: string;
  entity_id: string;
  before: Json | null;
  after: Json | null;
  reason: string | null;
  prev_hash: string;
  hash: string;
  created_at: string;
}

export interface IngredientStorageStock {
  gudang: number;
  dapur: number;
  bar: number;
}

export type IngredientUnit =
  | "kg"
  | "gram"
  | "liter"
  | "ml"
  | "pcs"
  | "porsi"
  | "pack"
  | "dus"
  | "botol"
  | "kaleng";

export interface IngredientRow {
  id: string;
  outlet_id: string;
  name: string;
  category: string;
  unit: IngredientUnit;
  current_stock: number;
  min_stock: number;
  max_stock?: number;
  unit_cost: number;
  purchase_price?: number;
  purchase_discount?: number;
  shipping_cost?: number;
  ppn_amount?: number;
  selling_price?: number;
  loss_tolerance_percent?: number;
  storage_stock: IngredientStorageStock;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ProductRecipeRow {
  id: string;
  outlet_id: string;
  product_id: string;
  ingredient_id: string;
  qty_per_portion: number;
  created_at: string;
}

export type WarehouseLocation = "Gudang Utama" | "Dapur Utama" | "Bar Minuman";

export interface StockMovementRow {
  id: string;
  outlet_id: string;
  ingredient_id: string;
  movement_type:
    | "initial_stock"
    | "sale_deduct"
    | "refund_restore"
    | "po_receive"
    | "opname_adjustment"
    | "waste"
    | "transfer_out"
    | "transfer_in"
    | "transfer_reject_return"
    | "stock_in"
    | "stock_out"
    | "manual_adjustment";
  qty_delta: number;
  stock_before: number;
  stock_after: number;
  unit_cost: number;
  total_cost: number;
  location?: WarehouseLocation | null;
  journal_id?: string | null;
  reference_type: string | null;
  reference_id: string | null;
  reference_no?: string | null;
  notes: string | null;
  created_by: string | null;
  created_by_name?: string | null;
  created_at: string;
}

export type InventoryCategoryScope = "ingredient" | "supplier";

export interface InventoryCategoryRow {
  id: string;
  outlet_id: string;
  scope: InventoryCategoryScope;
  name: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface SupplierRow {
  id: string;
  outlet_id: string;
  name: string;
  category: string;
  contact: string;
  address: string;
  payment_term: string;
  payment_type: string;
  default_tempo_days: number;
  rating: number;
  payable_balance: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface PurchaseOrderItemJson {
  ingredient_id: string;
  ingredient_name: string;
  qty: number;
  unit: string;
  unit_cost: number;
  subtotal: number;
}

export interface PurchaseOrderRow {
  id: string;
  outlet_id: string;
  po_no: string;
  supplier_id: string;
  supplier_name_snapshot: string;
  order_date: string;
  payment_type: string;
  due_date: string | null;
  status: "pending" | "dikirim" | "diterima" | "lunas" | "cancelled";
  items_summary: string;
  items_json: PurchaseOrderItemJson[];
  subtotal_amount?: number;
  discount_amount?: number;
  shipping_cost?: number;
  ppn_amount?: number;
  total_amount: number;
  paid_amount: number;
  notes: string | null;
  created_by: string | null;
  received_at: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StockOpnameItemJson {
  ingredient_id: string;
  ingredient_name: string;
  unit: string;
  system_qty: number;
  physical_qty: number;
  variance_qty: number;
  unit_cost: number;
  variance_amount: number;
  storage_breakdown?: IngredientStorageStock;
  system_storage_stock?: IngredientStorageStock;
}

export type StockOpnamePhase = "opening" | "closing" | "general";

export interface StockOpnameRow {
  id: string;
  outlet_id: string;
  opname_no: string;
  opname_date: string;
  opname_phase?: StockOpnamePhase;
  status: "draft" | "waiting_approval" | "approved" | "rejected";
  items_json: StockOpnameItemJson[];
  total_variance_amount: number;
  notes: string | null;
  photo_evidence_note: string | null;
  digital_signature: string | null;
  submitted_by_name: string;
  created_by: string | null;
  approved_by: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WasteLogRow {
  id: string;
  outlet_id: string;
  waste_date: string;
  ingredient_id: string;
  ingredient_name_snapshot: string;
  qty: number;
  unit: string;
  reason: "Busuk" | "Expired" | "Tumpah" | "Rusak Produksi" | "Lainnya";
  cost_amount: number;
  recorded_by_name: string;
  created_by: string | null;
  notes: string | null;
  created_at: string;
}

export interface StockTransferRow {
  id: string;
  outlet_id: string;
  transfer_no: string;
  transfer_date: string;
  from_location: string;
  to_location: string;
  ingredient_id: string;
  ingredient_name_snapshot: string;
  qty: number;
  unit: string;
  total_value: number;
  status: "pending" | "in_transit" | "received" | "cancelled";
  sender_name: string;
  receiver_name: string | null;
  notes: string | null;
  created_by: string | null;
  approved_by: string | null;
  received_at: string | null;
  created_at: string;
  updated_at: string;
}

export type AccountingJournalSourceType =
  | "order_paid"
  | "order_cogs"
  | "order_refund"
  | "po_received"
  | "po_paid"
  | "central_po_received"
  | "central_po_paid"
  | "central_opname"
  | "warehouse_transfer"
  | "waste"
  | "opname"
  | "transfer"
  | "other_income"
  | "stock_in"
  | "stock_out"
  | "expense_salary"
  | "expense_rent"
  | "expense_utility"
  | "expense_other"
  | "asset_purchase"
  | "owner_capital"
  | "tax_payment"
  | "manual";

export interface AccountingJournalRow {
  id: string;
  outlet_id: string | null;
  warehouse_scope?: "outlet" | "central";
  journal_no: string;
  entry_date: string;
  description: string;
  debit_account: string;
  credit_account: string;
  amount: number;
  source_type: AccountingJournalSourceType;
  reference_id: string | null;
  created_by: string | null;
  created_by_name?: string | null;
  created_at: string;
}

export type PrinterStationRole = "cashier" | "bar" | "kitchen" | "checker";
export type PrinterPrintTemplate = "standard" | "compact";
export type PrinterPaperSize = "58mm" | "80mm";

export interface PrinterStationRow {
  id: string;
  outlet_id: string;
  station_name: string;
  station_role: PrinterStationRole;
  print_template: PrinterPrintTemplate;
  paper_size: PrinterPaperSize;
  bt_device_id: string | null;
  bt_device_name: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CentralInventoryCategoryRow {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: boolean;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CentralIngredientRow {
  id: string;
  sku: string | null;
  name: string;
  category_id: string | null;
  category: string;
  unit: IngredientUnit;
  current_stock: number;
  min_stock: number;
  max_stock?: number;
  unit_cost: number;
  purchase_price?: number;
  purchase_discount?: number;
  shipping_cost?: number;
  ppn_amount?: number;
  selling_price?: number;
  loss_tolerance_percent?: number;
  notes: string | null;
  is_active: boolean;
  created_by: string | null;
  created_by_name: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CentralOutletItemMappingRow {
  id: string;
  central_ingredient_id: string;
  outlet_id: string;
  outlet_ingredient_id: string;
  is_active: boolean;
  mapped_by: string | null;
  mapped_by_name: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CentralSupplierRow {
  id: string;
  name: string;
  category_id: string | null;
  category: string;
  contact: string;
  address: string;
  bank_account: string | null;
  payment_type: string;
  default_tempo_days: number;
  tempo_due_notes: string | null;
  rating: number;
  payable_balance: number;
  is_active: boolean;
  created_by: string | null;
  created_by_name: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CentralPurchaseOrderRow {
  id: string;
  po_no: string;
  supplier_id: string;
  supplier_name_snapshot: string;
  order_date: string;
  payment_type: string;
  tempo_days: number;
  due_date: string | null;
  status: "pending" | "dikirim" | "diterima" | "lunas" | "cancelled";
  items_summary: string;
  items_json: PurchaseOrderItemJson[];
  subtotal_amount?: number;
  discount_amount?: number;
  shipping_cost?: number;
  ppn_amount?: number;
  total_amount: number;
  paid_amount: number;
  notes: string | null;
  created_by: string | null;
  created_by_name: string;
  received_by: string | null;
  received_by_name: string | null;
  received_at: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export type WarehouseEndpointType = "central" | "outlet";

export type WarehouseTransferStatus =
  | "pending_receipt"
  | "received"
  | "rejected"
  | "cancelled";

export interface WarehouseTransferRow {
  id: string;
  transfer_no: string;
  transfer_date: string;
  source_type: WarehouseEndpointType;
  source_outlet_id: string | null;
  source_label: string;
  target_type: WarehouseEndpointType;
  target_outlet_id: string | null;
  target_label: string;
  status: WarehouseTransferStatus;
  total_items: number;
  total_qty: number;
  total_value: number;
  request_id: string | null;
  notes: string | null;
  rejection_reason: string | null;
  created_by: string | null;
  created_by_name: string;
  responded_by: string | null;
  responded_by_name: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WarehouseTransferItemRow {
  id: string;
  transfer_id: string;
  central_ingredient_id: string | null;
  source_outlet_ingredient_id: string | null;
  target_outlet_ingredient_id: string | null;
  item_name_snapshot: string;
  unit: string;
  qty: number;
  unit_cost: number;
  subtotal: number;
  created_at: string;
}

export type OutletStockRequestStatus =
  | "pending"
  | "approved_transfer"
  | "rejected"
  | "cancelled";

export interface OutletStockRequestRow {
  id: string;
  request_no: string;
  outlet_id: string;
  outlet_name_snapshot: string;
  status: OutletStockRequestStatus;
  priority: "normal" | "urgent";
  notes: string | null;
  rejection_reason: string | null;
  transfer_id: string | null;
  requested_by: string | null;
  requested_by_name: string;
  processed_by: string | null;
  processed_by_name: string | null;
  processed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OutletStockRequestItemRow {
  id: string;
  request_id: string;
  central_ingredient_id: string;
  outlet_ingredient_id: string | null;
  item_name_snapshot: string;
  unit: string;
  qty_requested: number;
  qty_approved: number | null;
  created_at: string;
}

export interface CentralStockOpnameRow {
  id: string;
  opname_no: string;
  opname_date: string;
  status: "draft" | "waiting_approval" | "approved" | "rejected";
  items_json: StockOpnameItemJson[];
  total_variance_amount: number;
  notes: string | null;
  submitted_by_name: string;
  created_by: string | null;
  approved_by: string | null;
  approved_by_name: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CentralStockMovementRow {
  id: string;
  central_ingredient_id: string;
  movement_type:
    | "initial_stock"
    | "po_receive"
    | "transfer_out"
    | "transfer_in"
    | "transfer_reject_return"
    | "opname_adjustment"
    | "waste"
    | "manual_adjustment";
  qty_delta: number;
  stock_before: number;
  stock_after: number;
  unit_cost: number;
  total_cost: number;
  reference_type: string | null;
  reference_id: string | null;
  reference_no: string | null;
  notes: string | null;
  created_by: string | null;
  created_by_name: string;
  created_at: string;
}

export interface AttendanceLocationRow {
  id: string;
  outlet_id: string | null;
  code: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  radius_meters: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface AttendanceRecordRow {
  id: string;
  outlet_id: string | null;
  user_id: string;
  employee_name: string;
  employee_role: string;
  attendance_date: string;
  clock_in_at: string;
  clock_in_location_id: string | null;
  clock_in_location_name: string;
  clock_in_lat: number;
  clock_in_lng: number;
  clock_in_distance_meters: number;
  clock_in_accuracy_meters: number | null;
  clock_in_provider: string | null;
  clock_in_notes: string | null;
  clock_out_at: string | null;
  clock_out_location_id: string | null;
  clock_out_location_name: string | null;
  clock_out_lat: number | null;
  clock_out_lng: number | null;
  clock_out_distance_meters: number | null;
  clock_out_accuracy_meters: number | null;
  clock_out_provider: string | null;
  clock_out_notes: string | null;
  source_channel: "mobile" | "web";
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}
