import type { Metadata } from "next";
import Link from "next/link";
import { Comparison } from "@/components/Comparison";
import { compareData } from "@/lib/compare";
import { getData } from "@/lib/data";

export const metadata: Metadata = {
  title: "Alkalmazások összehasonlítása",
  description: "Legfeljebb hat nem hivatalos Kréta-alkalmazás egymás mellett: melyik végpont melyikben szerepel.",
};

export default function Compare() {
  return (
    <div className="wrap pb-16 pt-6">
      <p><Link href="/alkalmazasok" className="inline-flex min-h-touch items-center">Alkalmazások</Link></p>
      <h1 className="mt-1 text-h1">Alkalmazások összehasonlítása</h1>
      <Comparison data={compareData(getData())} />
    </div>
  );
}
