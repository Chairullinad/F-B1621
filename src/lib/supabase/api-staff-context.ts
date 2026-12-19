import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type { AuthenticatedStaff } from "@/server/auth";

const apiStaffContextStorage = new AsyncLocalStorage<AuthenticatedStaff>();

export function getApiStaffContext(): AuthenticatedStaff | null {
  return apiStaffContextStorage.getStore() ?? null;
}

export function runWithApiStaffContext<T>(
  staff: AuthenticatedStaff,
  fn: () => Promise<T>
): Promise<T> {
  return apiStaffContextStorage.run(staff, fn);
}
