import type { Metadata } from "next";
import { RefundPolicyView } from "@/components/profile/refund-policy-view";
import { getPublicProfileShellContext } from "@/server/group-profile";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ketentuan Refund — 1621F&B Group",
  description:
    "Kebijakan resmi pembatalan dan pengembalian dana (refund) berdasarkan status order PENDING, PAID, READY, SERVED, dan EXPIRED di 1621F&B Group.",
};

export default async function RefundPolicyPage() {
  const { profileData, staffAction } = await getPublicProfileShellContext();
  return (
    <RefundPolicyView
      branches={profileData.branches}
      staffAction={staffAction}
    />
  );
}
