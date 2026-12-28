import { NextResponse, type NextRequest } from "next/server";
import {
  createMobileBookkeepingSchema,
  deleteMobileBookkeepingSchema,
} from "@/lib/mobile-shift-api";
import {
  createBookkeepingEntryAction,
  deleteBookkeepingEntryAction,
} from "@/server/cashier-shift";
import { withMobileApiStaff } from "@/server/mobile-api-auth";

export async function POST(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "kasir",
    },
    async () => {
      let rawBody: unknown;
      try {
        rawBody = await request.json();
      } catch {
        return NextResponse.json(
          { ok: false, message: "Format payload JSON tidak valid." },
          { status: 400 }
        );
      }

      const parsed = createMobileBookkeepingSchema.safeParse(rawBody);
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "Data pembukuan tidak valid.",
          },
          { status: 400 }
        );
      }

      const res = await createBookkeepingEntryAction({
        entryDate: parsed.data.entryDate,
        direction: parsed.data.direction,
        method: parsed.data.method,
        category: parsed.data.category,
        description: parsed.data.description,
        amount: parsed.data.amount,
      });

      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}

export async function DELETE(request: NextRequest) {
  return withMobileApiStaff(
    request,
    {
      allowedRoles: ["owner", "cashier"],
      requiredPermission: "kasir",
    },
    async () => {
      const entryId = request.nextUrl.searchParams.get("entryId") ?? "";
      const parsed = deleteMobileBookkeepingSchema.safeParse({ id: entryId });
      if (!parsed.success) {
        return NextResponse.json(
          {
            ok: false,
            message:
              parsed.error.issues[0]?.message ?? "ID entri tidak valid.",
          },
          { status: 400 }
        );
      }

      const res = await deleteBookkeepingEntryAction({ id: parsed.data.id });
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
  );
}
