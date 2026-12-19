import type { Metadata } from "next";
import { TermsView } from "@/components/profile/terms-view";
import { getPublicProfileShellContext } from "@/server/group-profile";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Syarat & Ketentuan — 1621F&B Group",
  description:
    "Syarat dan ketentuan penggunaan layanan self-order QR meja, transaksi POS, pajak, service charge, dan keamanan sesi di 1621F&B Group.",
};

export default async function TermsPage() {
  const { profileData, staffAction } = await getPublicProfileShellContext();
  return <TermsView branches={profileData.branches} staffAction={staffAction} />;
}
