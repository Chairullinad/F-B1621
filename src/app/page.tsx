import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GroupProfileView } from "@/components/profile/group-profile-view";
import { getPublicProfileShellContext } from "@/server/group-profile";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "1621F&B Group — Profil Grup & Cabang Kuliner",
  description:
    "Profil resmi 1621F&B Group beserta jaringan cabang LATTESPACE, KAITEKI RAMEN, dan SAIKO RAMEN dalam ekosistem POS modern f&b1621.",
};

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; type?: string }>;
}) {
  const sp = await searchParams;
  if (sp.code) {
    redirect(
      `/auth/callback?code=${encodeURIComponent(sp.code)}&next=/reset-password`
    );
  }

  const { profileData, staffAction } = await getPublicProfileShellContext();
  return <GroupProfileView data={profileData} staffAction={staffAction} />;
}
