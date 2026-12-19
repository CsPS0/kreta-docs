import type { Metadata } from "next";
import type { ReactNode } from "react";
import { type Confidence, confidenceOf } from "@kreta-docs/schema";
import Link from "next/link";
import { AppLinkList, AppLinks } from "@/components/AppLinks";
import { Label } from "@/components/Label";
import { type Section, TextPage } from "@/components/TextPage";
import { completeness, yearly } from "@/lib/counts";
import { getData } from "@/lib/data";
import { huDate } from "@/lib/dates";
import { yearAnchor } from "@/lib/history";
import { GROUPS } from "@/lib/groups";
import { licenseName } from "@/lib/license";
import { repoLink } from "@/lib/repo-link";

export const metadata: Metadata = {
  title: "Források",
  description: "Milyen projektekből és leírásokból készült az oldal, mennyire megbízható egy adat, és mit nem tartalmaz.",
};

const LABELS: readonly { value: Confidence; meaning: string }[] = [
  { value: "verified", meaning: "Valaki a saját fiókjával kipróbálta, és a végpont úgy válaszolt, ahogy le van írva." },
  { value: "multiple", meaning: "Legalább két egymástól független forrásban szerepel. Jó jel, de nem próba." },
  {
    value: "single",
    meaning: "Egyetlen független forrásban szerepel. Lehet pontos, de nincs mivel összevetni, ezért ha erre építesz, előbb próbáld ki.",
  },
  {
    value: "old",
    meaning: "Csak már nem működő alkalmazásokban vagy a Mobile API régi leírásában szerepel, vagy a Legacy API címe, és ma működő projekt nem hívja. Új klienshez ne ezt válaszd.",
  },
];

/** The other marks on an endpoint page. They say who wrote a sentence and whether a person read it, not how sure it is. */
const MARKS: readonly { mark: string; meaning: ReactNode }[] = [
  {
    mark: "ember még nem nézte át, hibás lehet",
    meaning: (
      <>
        Az adat a projektek kódjából és leírásaiból készült, és ember még nem ellenőrizte rendesen: lehet hibás,
        használhatatlan, vagy egyáltalán nem működik. Ha ráérsz, nézd át a közösség kedvéért. Átnézni bárki tud, a
        lépéseket a{" "}
        <a href="https://github.com/CsPS0/kreta-docs/blob/main/CONTRIBUTING.md#átnézés" rel="noreferrer">
          közreműködési útmutató
        </a>{" "}
        írja le.
      </>
    ),
  },
  {
    mark: "Az oldal következtetése",
    meaning: "A projekt szerzője nem írta le, mire való a hívás; a mondat az, amit az oldal a kódjából és a leírásából kiolvasott.",
  },
  { mark: "A szerző szerint", meaning: "A projekt szerzőjének saját szavai, a linken ott, ahol leírta." },
];

const isOnCodeberg = ({ url }: { url: string }) => new URL(url).hostname === "codeberg.org";
const CELL = "py-2.5 pr-4 align-top last:pr-0";

function sections(): Section[] {
  const { apps, sources, endpoints } = getData();
  const labels = endpoints.map((e) => confidenceOf(e, getData()));
  const byName = [...apps].sort((a, b) => a.name.localeCompare(b.name, "hu"));
  const families = [...new Set([...apps, ...sources].map((s) => s.family))]
    .map((family) => ({
      family,
      apps: byName.filter((a) => a.family === family),
      sources: sources.filter((s) => s.family === family),
    }))
    .filter((f) => f.apps.length + f.sources.length > 1)
    .sort((a, b) => b.apps.length - a.apps.length);

  return [
    {
      id: "cimkek",
      title: "Mennyire megbízható egy végpont",
      body: (
        <>
          <p>
            Minden végpont mellett egy címke áll. Azt mutatja, hány egymástól független helyen szerepel a cím.
            Azt, hogy ma is működik-e, csak az ellenőrzött címke jelenti.
            {labels.every((l) => l !== "verified") &&
              " Valódi fiókkal eddig egyetlen végpontot sem próbáltak ki, ezért most minden címke a forrásokat számolja, nem a működést."}
          </p>
          <dl className="mt-4 border-t border-line">
            {LABELS.map(({ value, meaning }) => (
              <div key={value} className="grid gap-x-6 border-b border-line py-3 sm:grid-cols-[9rem_minmax(0,1fr)]">
                <dt className="font-bold"><Label kind="confidence" value={value} /></dt>
                <dd className="max-w-[62ch]">
                  {meaning} <span className="text-soft">Most {labels.filter((l) => l === value).length} végpont ilyen.</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-6">A végpontok oldalán más jelölések is állnak:</p>
          <dl className="mt-2 border-t border-line">
            {MARKS.map(({ mark, meaning }) => (
              <div key={mark} className="grid gap-x-6 border-b border-line py-3 sm:grid-cols-[13rem_minmax(0,1fr)]">
                <dt className="font-bold">{mark}</dt>
                <dd className="max-w-[62ch]">{meaning}</dd>
              </div>
            ))}
          </dl>
        </>
      ),
    },
    {
      id: "teljesseg",
      title: "Mennyire teljes a leírás",
      body: (
        <>
          <p>
            Csoportonként: hány végpontnak van leírása, ismert válasza (mintával vagy mezőlistával), és hány végpontnál
            ismert a csak rá jellemző hiba. A minden végponton előforduló hibák a{" "}
            <Link href="/bejelentkezes#elutasitas" prefetch={false}>Bejelentkezés</Link> oldalon vannak.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[30rem] max-w-[46rem] text-left tabular-nums">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-4">Csoport</th>
                  <th scope="col" className="py-2 pr-4 text-right">Végpont</th>
                  <th scope="col" className="py-2 pr-4 text-right">Leírás</th>
                  <th scope="col" className="py-2 pr-4 text-right">Válasz</th>
                  <th scope="col" className="py-2 text-right">Saját hiba</th>
                </tr>
              </thead>
              <tbody>
                {completeness(getData()).map((c) => (
                  <tr key={c.group} className="border-b border-line">
                    <td className={CELL}><Link href={`/vegpontok?csoport=${c.group}`} prefetch={false}>{GROUPS[c.group].name}</Link></td>
                    <td className={`${CELL} text-right`}>{c.total}</td>
                    <td className={`${CELL} text-right`}>{c.described}</td>
                    <td className={`${CELL} text-right`}>{c.sampled}</td>
                    <td className={`${CELL} text-right`}>{c.errors}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ),
    },
    {
      id: "evenkent",
      title: "Évről évre",
      body: (
        <>
          <p>
            Az Indult oszlop azt számolja, hány projekt tárolója jött létre abban az évben (a GitHub és a Codeberg adata
            szerint; egy régebbi projektből másolt kód ennél korábbi is lehet). A Projekt oszlop az olvasott változat
            kelte szerint számol: egy projekt abban az évben szerepel, amikor a kódja utoljára változott, és a mellette
            álló szám azt mutatja, ebből hány működik ma. Azt nem mutatja, mikor hívott egy projekt egy végpontot. Az utolsó
            három oszlop a <Link href="/tortenet" prefetch={false}>Történet</Link> bejegyzéseit számolja témánként.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[34rem] max-w-[50rem] text-left tabular-nums">
              <thead>
                <tr className="border-b border-line">
                  <th scope="col" className="py-2 pr-4">Év</th>
                  <th scope="col" className="py-2 pr-4 text-right">Indult</th>
                  <th scope="col" className="py-2 pr-4 text-right">Projekt</th>
                  <th scope="col" className="py-2 pr-4 text-right">Működik</th>
                  <th scope="col" className="py-2 pr-4 text-right">Kréta</th>
                  <th scope="col" className="py-2 pr-4 text-right">API</th>
                  <th scope="col" className="py-2 text-right">Alkalmazás</th>
                </tr>
              </thead>
              <tbody>
                {yearly(getData()).map((y) => (
                  <tr key={y.year} className="border-b border-line">
                    <td className={CELL}>
                      {y.kreta + y.api + y.app > 0 ? <Link href={`/tortenet#${yearAnchor(y.year)}`} prefetch={false}>{y.year}</Link> : y.year}
                    </td>
                    <td className={`${CELL} text-right`}>{y.started}</td>
                    <td className={`${CELL} text-right`}>{y.projects}</td>
                    <td className={`${CELL} text-right`}>{y.working}</td>
                    <td className={`${CELL} text-right`}>{y.kreta}</td>
                    <td className={`${CELL} text-right`}>{y.api}</td>
                    <td className={`${CELL} text-right`}>{y.app}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ),
    },
    {
      id: "csalad",
      title: "Mitől független két forrás",
      body: (
        <>
          <p>
            Sok kliens egy korábbi kliens kódjából indult, vagy egy másik projekt leírása alapján készült. Ha egy cím
            az eredetiben hibás, a másolatokban is az lesz. Ezért az ilyen projektek egy családot alkotnak, és egy
            család mindig egyetlen forrásnak számít, akárhány tagja ismeri a címet. A „több forrás” címkéhez
            legalább két család kell.
          </p>
          <p>
            Hogy egy projekt miért tartozik a családjába, az az alkalmazás oldalán olvasható. Ezek a családok
            állnak több tagból:
          </p>
          <ul className="list-none! pl-0!">
            {families.map((f) => (
              <li key={f.family} className="border-b border-line pb-2">
                <AppLinkList apps={f.apps} />
                {f.sources.length > 0 && <span className="text-soft">Leírás: {f.sources.map((s) => s.name).join(", ")}</span>}
              </li>
            ))}
          </ul>
          <p>A többi projekt és leírás önálló család.</p>
        </>
      ),
    },
    {
      id: "leirasok",
      title: `Leírások (${sources.length})`,
      body: (
        <>
          <p>
            Ezeket mások írták. Hivatalos csak a KRÉTA Tudásbázis. A kezdőlap azt a{" "}
            {new Set(endpoints.flatMap((e) => e.sources)).size} leírást számolja, amelyből végpont származik.
          </p>
          <dl className="mt-4 border-t border-line">
            {sources.map((s) => (
              <div key={s.slug} className="border-b border-line py-3">
                <dt className="font-bold">
                  <a href={s.url} rel="noreferrer" className="inline-flex min-h-touch items-center sm:min-h-0">{s.name}</a>
                </dt>
                <dd className="max-w-[68ch]">{s.covers}</dd>
                <dd className="text-small text-soft">Licenc: {licenseName(s.license)}. Olvasva: {huDate(s.readOn)}</dd>
              </div>
            ))}
          </dl>
        </>
      ),
    },
    {
      id: "projektek",
      title: `Projektek (${apps.length})`,
      body: (
        <>
          <p>
            Minden projektből a 2026. december 13-i vagy 14-i változat szerepel. A kód azóta változhatott, ezért minden hivatkozás pontosan arra a változatra
            visz, amelyből az adat származik. A projekt neve az itteni leírására visz, a változat a kódjára.
          </p>
          <table className="mt-4 w-full max-w-[46rem] table-fixed text-left">
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="w-[42%] py-2 pr-4">Projekt</th>
                <th scope="col" className="w-[30%] py-2 pr-4">Licenc</th>
                <th scope="col" className="py-2">Változat</th>
              </tr>
            </thead>
            <tbody>
              {byName.map((app) => (
                <tr key={app.slug} className="border-b border-line">
                  <td className={CELL}>
                    <Link href={`/alkalmazasok/${app.slug}`} prefetch={false} className="flex min-h-touch items-center sm:min-h-0">{app.name}</Link>
                  </td>
                  <td className={CELL}><span className="flex min-h-touch items-center sm:min-h-0">{licenseName(app.license)}</span></td>
                  <td className={CELL}>
                    <a href={repoLink(app)} rel="noreferrer" aria-label={`${app.name}, az olvasott változat: ${app.commit.slice(0, 7)}`}
                      className="flex min-h-touch items-center whitespace-nowrap font-mono text-small sm:min-h-0">
                      {app.commit.slice(0, 7)}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>Mi származik a projektekből</h3>
          <p>
            Tényeket: címeket, paramétereket, mezőneveket és azt, hogy melyik projekt mit hív. A szövegek saját fogalmazásúak, a
            mintaválaszok értékei kitaláltak. Ahol nincs licenc megadva, ott nincs ismert engedély a kód
            felhasználására. Ha onnan vennél át kódot, előbb kérdezd meg a szerzőt.
          </p>
        </>
      ),
    },
    {
      id: "nem-tartalmazza",
      title: "Amit az oldal nem tartalmaz",
      body: (
        <>
          <p>Ezek ismert források, de semmi sem származik belőlük ezen az oldalon:</p>
          <ul>
            <li>
              gokreta és kreta-cli: a gokreta két változatára az e-kreta-api-docs és a Radír leírása hivatkozik, a
              kreta-clire az ekreta-docs v3. A GitHubon 2026. december 14-én egyik sem volt elérhető.
            </li>
            <li>
              Postman-gyűjtemények: az Atlantisz-Proxy és a Radír leírása hivatkozik egyre-egyre. Mindkettő réginek
              jelzi a sajátját, ezért nincsenek feldolgozva.
            </li>
            <li>
              Codeberg: innen csak ezek szerepelnek: <AppLinks apps={byName.filter(isOnCodeberg)} />. A Codeberg többi projektje
              nincs átnézve.
            </li>
          </ul>
          <p>
            Biztosan van olyan projekt is, amely innen hiányzik. Ami átnézett cím nem bizonyult végpontnak, azt
            a <Link href="/kimaradt">Kimaradt címek</Link> oldal sorolja fel.
          </p>
        </>
      ),
    },
    {
      id: "openapi",
      title: "Az adatok géppel olvasható alakban",
      body: (
        <p>
          A végpontok <a href="/openapi.json">OpenAPI 3.1 fájlként</a> is letölthetők. Ebben minden művelet mellett ott
          van a megbízhatósága (<code>x-confidence</code>) és az, hogy módosít-e adatot (<code>x-effect</code>). Azok a
          műveletek, amelyeknek a módszere ismeretlen, kimaradtak belőle; a fájl leírása megmondja, hány ilyen van. A csak feltételezett címeket
          az <code>x-address: assumed</code> jelöli.
        </p>
      ),
    },
  ];
}

export default function Sources() {
  return (
    <TextPage
      title="Források"
      lead={
        <p>
          Ez az oldal nyilvános projektek kódjából és mások leírásaiból készült. Hivatalos leírás ezekről a
          végpontokról nem ismert, ezért minden végpontnál ott van, honnan származik az adat.
        </p>
      }
      sections={sections()}
    />
  );
}
