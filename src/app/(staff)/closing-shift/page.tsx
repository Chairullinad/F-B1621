import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default function ClosingShiftAllPage() {
  redirect("/closing-shift/kas");
}
