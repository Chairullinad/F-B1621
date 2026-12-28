import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { mobileOrderIdSchema } from "@/lib/mobile-orders-api";

export async function parseMobileOrderRouteInput<TSchema extends z.ZodType>(
  request: NextRequest,
  orderId: string,
  schema: TSchema
): Promise<
  | { ok: true; orderId: string; data: z.infer<TSchema> }
  | { ok: false; response: NextResponse }
> {
  if (!mobileOrderIdSchema.safeParse(orderId).success) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, message: "ID order tidak valid." },
        { status: 400 }
      ),
    };
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, message: "Format payload JSON tidak valid." },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          ok: false,
          message:
            parsed.error.issues[0]?.message ?? "Data permintaan tidak valid.",
        },
        { status: 400 }
      ),
    };
  }

  return { ok: true, orderId, data: parsed.data };
}
