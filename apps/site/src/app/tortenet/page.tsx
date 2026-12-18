import type { Metadata } from "next";
import { HistoryList } from "@/components/HistoryList";
import { getData } from "@/lib/data";
import { huOnDay } from "@/lib/dates";
import { historyOf, usualReadDay } from "@/lib/history";

export const metadata: Metadata = {
  title: "Történet",
  description: "A Kréta, az API és a nem hivatalos alkalmazások története évről évre, forrásokkal.",
};

export default function History() {
  const items = historyOf(getData());
  const readDay = usualReadDay(items);
  return (
    <div className="wrap pb-16 pt-8">
      <h1 className="text-h1">Történet</h1>
      <p className="mt-3 max-w-[65ch]">
        Mi történt a Krétával, az API-jával és a nem hivatalos alkalmazásokkal, időrendben, a legrégebbitől.
        A források sajtócikkek, egy hatósági határozat és a projektek saját oldalai. Hiányozhat belőle esemény;
        ahol a források eltérnek, vagy valami nem derült ki, megjegyzés jelzi.{readDay && ` Az összeállítás ${huOnDay(readDay)} készült.`}
      </p>
      <HistoryList items={items} readDay={readDay} />
    </div>
  );
}
