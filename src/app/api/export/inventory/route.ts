import { NextResponse, type NextRequest } from "next/server";
import { toWibDateString } from "@/lib/datetime";
import {
  buildCentralCatalogExcelBuffer,
  buildCentralImportTemplateExcelBuffer,
  buildCentralSupplierPoExcelBuffer,
  buildDistributionExcelBuffer,
  buildOpnameExcelBuffer,
  buildOutletMasterAndTransactionsExcelBuffer,
  buildStockCardExcelBuffer,
} from "@/lib/inventory-excel";
import {
  getCentralOpnamesData,
  getCentralStockCardData,
  getCentralSuppliersAndPosData,
  getCentralWarehouseCatalogData,
} from "@/server/central-warehouse";
import {
  getInventoryPageData,
  getOutletStockCardData,
  getStockOpnamePageData,
  getSupplierPageData,
} from "@/server/inventory";
import { getWarehouseDistributionData } from "@/server/warehouse-distribution";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") === "central" ? "central" : "outlet";
  const dataset = searchParams.get("dataset") ?? "master";
  const dateTag = toWibDateString();

  let buffer: Buffer;
  let filename = `inventory-${scope}-${dataset}-${dateTag}.xlsx`;

  if (scope === "central") {
    if (dataset === "supplier_po") {
      const data = await getCentralSuppliersAndPosData();
      buffer = await buildCentralSupplierPoExcelBuffer({
        suppliers: data.suppliers,
        purchaseOrders: data.purchaseOrders,
      });
      filename = `gudang-umum-supplier-po-${dateTag}.xlsx`;
    } else if (dataset === "distribution") {
      const data = await getWarehouseDistributionData({ scope: "central" });
      buffer = await buildDistributionExcelBuffer({
        scopeLabel: "Gudang Umum",
        transfers: data.transfers,
        requests: data.requests,
      });
      filename = `gudang-umum-mutasi-request-${dateTag}.xlsx`;
    } else if (dataset === "opname") {
      const data = await getCentralOpnamesData();
      buffer = await buildOpnameExcelBuffer({
        title: "Stock Opname Gudang Umum (Pusat)",
        opnames: data.opnames,
      });
      filename = `gudang-umum-opname-${dateTag}.xlsx`;
    } else if (dataset === "kartu_stok") {
      const data = await getCentralStockCardData({
        ingredientId: searchParams.get("ingredientId") ?? undefined,
        movementType: searchParams.get("movementType") ?? undefined,
        startDate: searchParams.get("startDate") ?? undefined,
        endDate: searchParams.get("endDate") ?? undefined,
      });
      buffer = await buildStockCardExcelBuffer({
        title: "Kartu Stok Gudang Umum (Pusat)",
        scope: "central",
        movements: data.movements,
      });
      filename = `gudang-umum-kartu-stok-${dateTag}.xlsx`;
    } else if (dataset === "central_template") {
      const data = await getCentralWarehouseCatalogData();
      buffer = await buildCentralImportTemplateExcelBuffer({
        categories: data.categories,
        outlets: data.outlets,
      });
      filename = `template-import-gudang-umum-${dateTag}.xlsx`;
    } else {
      const data = await getCentralWarehouseCatalogData();
      buffer = await buildCentralCatalogExcelBuffer({
        ingredients: data.ingredients,
        mappings: data.mappings,
      });
      filename = `gudang-umum-master-hpp-${dateTag}.xlsx`;
    }
  } else {
    if (dataset === "distribution") {
      const data = await getWarehouseDistributionData({ scope: "outlet" });
      buffer = await buildDistributionExcelBuffer({
        scopeLabel: data.activeOutletName,
        transfers: data.transfers,
        requests: data.requests,
      });
      filename = `outlet-mutasi-request-${dateTag}.xlsx`;
    } else if (dataset === "opname") {
      const data = await getStockOpnamePageData();
      buffer = await buildOpnameExcelBuffer({
        title: "Stock Opname Gudang Outlet",
        opnames: data.opnames,
      });
      filename = `outlet-opname-${dateTag}.xlsx`;
    } else if (dataset === "kartu_stok") {
      const data = await getOutletStockCardData({
        ingredientId: searchParams.get("ingredientId") ?? undefined,
        movementType: searchParams.get("movementType") ?? undefined,
        startDate: searchParams.get("startDate") ?? undefined,
        endDate: searchParams.get("endDate") ?? undefined,
      });
      buffer = await buildStockCardExcelBuffer({
        title: `Kartu Stok Outlet — ${data.outletName}`,
        scope: "outlet",
        movements: data.movements,
      });
      filename = `outlet-kartu-stok-${dateTag}.xlsx`;
    } else {
      const [invData, supData, cardData] = await Promise.all([
        getInventoryPageData(),
        getSupplierPageData(),
        getOutletStockCardData(),
      ]);
      buffer = await buildOutletMasterAndTransactionsExcelBuffer({
        outletName: cardData.outletName,
        ingredients: invData.ingredients,
        recipes: invData.recipes,
        products: invData.products,
        movements: cardData.movements,
        suppliers: supData.suppliers,
        purchaseOrders: supData.purchaseOrders,
      });
      filename = `outlet-master-inventory-hpp-${dateTag}.xlsx`;
    }
  }

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
