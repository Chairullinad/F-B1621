import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  fetchAllPaginated,
  fetchAllPaginatedWithColumnFallback,
  fetchInChunksPaginated,
  isUniqueOrderNoViolation,
} from "../query-helpers.ts";

describe("src/lib/query-helpers.ts", () => {
  it("mengambil seluruh data lintas beberapa halaman melewati batas 1000 baris", async () => {
    const totalRows = 25;
    const dataset = Array.from({ length: totalRows }, (_, i) => ({
      id: `order-${i + 1}`,
      total: (i + 1) * 1000,
    }));

    const calls: Array<{ from: number; to: number }> = [];
    const rows = await fetchAllPaginated(
      async (from, to) => {
        calls.push({ from, to });
        return {
          data: dataset.slice(from, to + 1),
          error: null,
        };
      },
      10,
      10
    );

    assert.equal(rows.length, totalRows);
    assert.deepEqual(calls, [
      { from: 0, to: 9 },
      { from: 10, to: 19 },
      { from: 20, to: 29 },
    ]);
    assert.equal(rows[0]?.id, "order-1");
    assert.equal(rows[24]?.id, "order-25");
  });

  it("berhenti tepat di maxPages atau melempar error ketika halaman gagal", async () => {
    let fetchCount = 0;
    const capped = await fetchAllPaginated(
      async (from, to) => {
        fetchCount += 1;
        return {
          data: Array.from({ length: to - from + 1 }, (_, i) => from + i),
          error: null,
        };
      },
      5,
      2
    );
    assert.equal(fetchCount, 2);
    assert.equal(capped.length, 10);

    await assert.rejects(
      () =>
        fetchAllPaginated(async () => ({
          data: null,
          error: { message: "Koneksi database terputus" },
        })),
      /Koneksi database terputus/
    );
  });

  it("mendeteksi unique violation 23505 untuk order_no dan mengabaikan error lain", () => {
    assert.equal(
      isUniqueOrderNoViolation({
        code: "23505",
        message: 'duplicate key value violates unique constraint "orders_outlet_order_no_key"',
      }),
      true
    );
    assert.equal(
      isUniqueOrderNoViolation({
        code: "23505",
        message: 'duplicate key value violates unique constraint "orders_idempotency_key_key"',
      }),
      false
    );
    assert.equal(
      isUniqueOrderNoViolation({
        code: "23503",
        message: "foreign key violation",
      }),
      false
    );
    assert.equal(isUniqueOrderNoViolation(null), false);
  });

  it("memecah query .in(...) per chunk aman, membuang duplikat, dan mendukung fallback error non-fatal", async () => {
    const rawIds = [
      ...Array.from({ length: 85 }, (_, idx) => `id-${idx + 1}`),
      "id-1",
      "",
    ];
    const observedChunkSizes: number[] = [];

    const rows = await fetchInChunksPaginated<{ id: string }>({
      ids: rawIds,
      chunkSize: 40,
      fetchChunk: async (chunkIds) => {
        observedChunkSizes.push(chunkIds.length);
        return {
          data: chunkIds.map((id) => ({ id })),
          error: null,
        };
      },
    });

    assert.deepEqual(observedChunkSizes, [40, 40, 5]);
    assert.equal(rows.length, 85);

    const warnedErrors: string[] = [];
    const safeRows = await fetchInChunksPaginated<{ id: string }>({
      ids: ["a", "b", "c"],
      chunkSize: 2,
      onError: (err) => {
        warnedErrors.push(err.message);
        return "ignore";
      },
      fetchChunk: async (chunkIds) => {
        if (chunkIds.includes("a")) {
          return { data: null, error: { message: "audit_logs 414 URI Too Long" } };
        }
        return { data: chunkIds.map((id) => ({ id })), error: null };
      },
    });

    assert.deepEqual(warnedErrors, ["audit_logs 414 URI Too Long"]);
    assert.deepEqual(safeRows, [{ id: "c" }]);
  });

  it("otomatis fallback ke query kolom dasar jika kolom opsional belum tersedia di database", async () => {
    const rows = await fetchAllPaginatedWithColumnFallback<{ id: string }>(
      async () => ({
        data: null,
        error: {
          code: "42703",
          message: "column orders.is_entertain does not exist",
        },
      }),
      async () => ({
        data: [{ id: "ord-legacy-1" }],
        error: null,
      })
    );
    assert.deepEqual(rows, [{ id: "ord-legacy-1" }]);

    // Error koneksi/non-kolom tetap dilempar apa adanya
    await assert.rejects(
      () =>
        fetchAllPaginatedWithColumnFallback(
          async () => ({
            data: null,
            error: { message: "JWT expired" },
          }),
          async () => ({ data: [], error: null })
        ),
      /JWT expired/
    );
  });
});
