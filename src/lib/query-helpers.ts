/**
 * Helper query murni (tanpa dependensi server-only) agar dapat diuji unit test
 * dengan `node --test` serta dipakai bersama di layer server.
 */

export interface PaginatedQueryResult<T> {
  data: T[] | null;
  error: { message?: string | null; code?: string | null } | null;
}

export interface DatabaseErrorLike {
  code?: string | null;
  message?: string | null;
  details?: string | null;
}

/**
 * Mengambil seluruh baris dari query Supabase/PostgREST melampaui batas
 * default `max_rows = 1000` dengan paginasi `.range(from, to)`.
 */
export async function fetchAllPaginated<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PaginatedQueryResult<T>>,
  pageSize = 1000,
  maxPages = 50
): Promise<T[]> {
  if (pageSize <= 0 || maxPages <= 0) {
    return [];
  }

  const allRows: T[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await fetchPage(from, to);

    if (error) {
      throw new Error(error.message ?? "Gagal mengambil data terpaginasi.");
    }

    const batch = data ?? [];
    allRows.push(...batch);

    if (batch.length < pageSize) {
      break;
    }
  }

  return allRows;
}

/**
 * Menjalankan `fetchAllPaginated` dan otomatis fallback ke query kolom dasar jika
 * kolom opsional (mis. migrasi Desember `is_entertain` / `payment_choice`) belum tersedia.
 */
export async function fetchAllPaginatedWithColumnFallback<T>(
  primaryFetchPage: (
    from: number,
    to: number
  ) => PromiseLike<PaginatedQueryResult<T>>,
  fallbackFetchPage: (
    from: number,
    to: number
  ) => PromiseLike<PaginatedQueryResult<T>>,
  pageSize = 1000,
  maxPages = 50
): Promise<T[]> {
  try {
    return await fetchAllPaginated(primaryFetchPage, pageSize, maxPages);
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (
      msg.includes("does not exist") ||
      msg.includes("42703") ||
      msg.includes("schema cache")
    ) {
      return fetchAllPaginated(fallbackFetchPage, pageSize, maxPages);
    }
    throw err;
  }
}

export interface FetchInChunksPaginatedParams<T> {
  ids: readonly string[];
  fetchChunk: (
    chunkIds: string[],
    from: number,
    to: number
  ) => PromiseLike<PaginatedQueryResult<T>>;
  chunkSize?: number;
  pageSize?: number;
  maxPagesPerChunk?: number;
  maxConcurrency?: number;
  onError?: (error: Error, chunkIds: string[]) => "throw" | "ignore";
}

/**
 * Memecah daftar ID pada query `.in(...)` menjadi chunk kecil agar URL query
 * tidak melewati batas panjang reverse proxy / PostgREST (HTTP 414) sekaligus
 * mempaginasi tiap chunk melewati batas 1000 baris secara paralel terkendali.
 */
export async function fetchInChunksPaginated<T>(
  params: FetchInChunksPaginatedParams<T>
): Promise<T[]> {
  const {
    ids,
    fetchChunk,
    chunkSize = 40,
    pageSize = 1000,
    maxPagesPerChunk = 20,
    maxConcurrency = 4,
    onError,
  } = params;

  const uniqueIds = Array.from(
    new Set(ids.map((id) => id.trim()).filter((id) => id.length > 0))
  );
  if (uniqueIds.length === 0) {
    return [];
  }

  const safeChunkSize = Math.max(1, Math.trunc(chunkSize));
  const safeConcurrency = Math.max(1, Math.trunc(maxConcurrency));

  const chunks: string[][] = [];
  for (let i = 0; i < uniqueIds.length; i += safeChunkSize) {
    chunks.push(uniqueIds.slice(i, i + safeChunkSize));
  }

  const allRows: T[] = [];
  for (let i = 0; i < chunks.length; i += safeConcurrency) {
    const windowChunks = chunks.slice(i, i + safeConcurrency);
    const windowResults = await Promise.all(
      windowChunks.map(async (chunk) => {
        try {
          return await fetchAllPaginated<T>(
            (from, to) => fetchChunk(chunk, from, to),
            pageSize,
            maxPagesPerChunk
          );
        } catch (err) {
          const normalized =
            err instanceof Error
              ? err
              : new Error(
                  typeof err === "string"
                    ? err
                    : "Gagal mengambil data relasi order."
                );
          if (onError?.(normalized, chunk) === "ignore") {
            return [] as T[];
          }
          throw normalized;
        }
      })
    );
    for (const rows of windowResults) {
      allRows.push(...rows);
    }
  }

  return allRows;
}

/**
 * Mendeteksi error Postgres unique violation (kode 23505) untuk kolom `order_no`
 * sehingga generator `order_no` acak dapat langsung mencoba ulang secara aman.
 */
export function isUniqueOrderNoViolation(
  error: DatabaseErrorLike | null | undefined
): boolean {
  if (!error) return false;
  const combined = `${error.message ?? ""} ${error.details ?? ""}`.toLowerCase();

  if (error.code === "23505") {
    if (combined.includes("idempotency")) {
      return false;
    }
    return true;
  }

  return combined.includes("duplicate key") && combined.includes("order_no");
}
