import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { getDefaultRouteForUser } from "@/lib/auth";
import { getCurrentStaffSession } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const staff = await getCurrentStaffSession();
  if (staff) {
    redirect(getDefaultRouteForUser(staff.role, staff.customPermissions));
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-gradient-to-b from-[#D2E8FE] via-[#DFEEFE] to-[#EDF5FF] flex flex-col justify-center items-center px-2 py-6 sm:p-8 font-sans">
      {/* Latar Belakang Dekoratif Biru Lembut */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -top-28 -left-24 h-80 w-80 rounded-full bg-sky-300/35 blur-3xl" />
        <div className="absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-[#1E88E5]/20 blur-3xl" />
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "radial-gradient(rgba(30, 136, 229, 0.16) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
          }}
        />
      </div>

      {/* Layout 1 Kolom Terpusat dengan Karakter 3D Mengintip di Atas Kartu */}
      <div className="relative z-10 w-full max-w-[440px] flex flex-col items-center">
        {/* Bagian Atas: Karakter 3D Biru Mengintip di Atas Tepi Kartu Putih */}
        <div
          className="relative w-full aspect-square select-none pointer-events-none"
          style={{ animation: "floatGentle 5s ease-in-out infinite" }}
        >
          <Image
            src="/images/login-top-mascot.jpg"
            alt="Ilustrasi 3D staf f&b1621"
            fill
            className="object-contain object-bottom"
            style={{
              maskImage:
                "linear-gradient(to bottom, transparent 0%, black 10%, black 100%), linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%)",
              maskComposite: "intersect",
              WebkitMaskImage:
                "linear-gradient(to bottom, transparent 0%, black 10%, black 100%), linear-gradient(to right, transparent 0%, black 7%, black 93%, transparent 100%)",
              WebkitMaskComposite: "source-in",
            }}
            sizes="440px"
            priority
          />
        </div>

        {/* Bagian Kartu Putih Menyambung Tepat di Bawah Tangan Karakter */}
        <div className="relative z-10 -mt-[34%] w-[84%] rounded-b-[28px] bg-white px-5 sm:px-7 pt-1 pb-7 shadow-[0_24px_50px_-16px_rgba(27,94,134,0.24)]">
          <LoginForm />
        </div>

        <div className="mt-4 flex flex-col items-center gap-2">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-sky-200/80 bg-white/90 px-4 text-xs font-semibold text-[#1E88E5] shadow-2xs transition hover:bg-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Lihat Profil 1621F&amp;B Group</span>
          </Link>

          <nav
            aria-label="Informasi Publik 1621F&B Group"
            className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-600"
          >
            <Link href="/faq" className="hover:text-[#1E88E5] hover:underline py-1">
              FAQ
            </Link>
            <span aria-hidden="true" className="text-slate-300">&bull;</span>
            <Link href="/ketentuan-refund" className="hover:text-[#1E88E5] hover:underline py-1">
              Ketentuan Refund
            </Link>
            <span aria-hidden="true" className="text-slate-300">&bull;</span>
            <Link href="/syarat-ketentuan" className="hover:text-[#1E88E5] hover:underline py-1">
              Syarat &amp; Ketentuan
            </Link>
            <span aria-hidden="true" className="text-slate-300">&bull;</span>
            <Link href="/kontak" className="hover:text-[#1E88E5] hover:underline py-1">
              Kontak
            </Link>
          </nav>
        </div>
      </div>
    </main>
  );
}
