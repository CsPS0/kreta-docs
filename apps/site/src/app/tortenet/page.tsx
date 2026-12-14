import type { Metadata } from "next";
import { HistoryList } from "@/components/HistoryList";
import { getData } from "@/lib/data";
import { historyOf } from "@/lib/history";

export const metadata: Metadata = {
  title: "Történet",
  description: "A Kréta, az API és a nem hivatalos alkalmazások története évről évre, forrásokkal.",
};

export default function History() {
  return (
    <div className="wrap pb-16 pt-8">
      <h1 className="text-h1">Történet</h1>
      <p className="mt-3 max-w-[65ch]">
        Mi történt a Krétával, az API-jával és a nem hivatalos alkalmazásokkal, időrendben, a legrégebbitől.
        Az összeállítás nyilvános forrásokból készült: sajtócikkekből, egy hatósági határozatból és a projektek
        saját oldalaiból. Hiányozhat belőle esemény, és ahol a források eltérnek vagy valami nem derült ki, azt
        megjegyzés jelzi.
      </p>
      <HistoryList items={historyOf(getData())} />
    </div>
  );
}
