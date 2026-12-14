import type { Metadata } from "next";
import { EndpointList } from "@/components/EndpointList";
import { getData } from "@/lib/data";
import { buildIndex } from "@/lib/search";

export const metadata: Metadata = {
  title: "Végpontok",
  description: "A Kréta ismert végpontjai csoportonként, kereséssel. Beillesztett címre is keres.",
};

export default function Endpoints() {
  return <EndpointList index={buildIndex(getData())} />;
}
