import type { Metadata } from "next";
import { IpaymuDemoExperience } from "@/components/demo/ipaymu-demo-experience";
import { getPublicDemoContext } from "@/server/demo";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Demo Aplikasi & Simulasi Checkout — 1621F&B Group",
  description:
    "Simulasi publik pemesanan menu, pemilihan metode pembayaran digital (QRIS, Virtual Account, E-Wallet, Tunai), dan struk transaksi POS f&b1621.",
};

export default async function PublicDemoPage() {
  const data = await getPublicDemoContext();
  return <IpaymuDemoExperience data={data} />;
}
