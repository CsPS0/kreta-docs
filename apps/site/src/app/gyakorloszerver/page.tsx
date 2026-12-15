import type { Metadata } from "next";
import Link from "next/link";
import { CopyButton } from "@/components/CopyButton";
import { StackedTable } from "@/components/StackedTable";
import { type Section, TextPage } from "@/components/TextPage";
import { getData } from "@/lib/data";
import { GROUPS } from "@/lib/groups";
import { getPracticeInfo, practiceCoverage } from "@/lib/practice";

export const metadata: Metadata = {
  title: "Gyakorlószerver",
  description: "Helyi és online gyakorlószerver a Kréta API kipróbálásához, kitalált tanulókkal, állapotokkal és négynyelvű segédekkel.",
};

const CodeBlock = ({ text, label }: { text: string; label: string }) => (
  <pre
    role="region"
    tabIndex={0}
    aria-label={label}
    className="mt-4 max-w-[68ch] overflow-x-auto rounded-control bg-sheet p-4 font-mono text-small leading-relaxed"
  >
    {text}
  </pre>
);

function sections(): Section[] {
  const data = getData();
  const { practice, situations, tokens, examples } = getPracticeInfo();
  const coverage = practiceCoverage(data);
  const { school, schoolYear, breaks, holidays, bellTimes } = practice.calendar;

  return [
    {
      id: "mi-ez",
      title: "Mi ez?",
      body: (
        <>
          <p>
            A gyakorlószerver a leírás mellé készült helyi próbapéldány. Ugyanazokra a címekre és azonos mezőkkel
            válaszol, mint amelyek az egyes végpontok oldalain szerepelnek, de kitalált tanulókkal és kitalált
            tanévvel. Nem küld és nem fogad valódi Kréta-adatot, és soha nem szólít meg külső Kréta-szervert.
          </p>
          <p>
            Minden válasz tartalmazza az <code>X-Gyakorlo</code> fejlécet, amely megmutatja, hogy az adat a kitalált
            személyektől (<code>forras=szemelyek</code>) vagy a dokumentált mintából (<code>forras=minta</code>)
            érkezett.
          </p>
        </>
      ),
    },
    {
      id: "inditas",
      title: "Indítás",
      body: (
        <>
          <p>
            A helyi szervert a tároló gyökeréből <a href="https://bun.sh" rel="noreferrer">Bun</a> segítségével,
            vagy Bun nélkül a <a href="https://github.com/CsPS0/kreta-docs/releases" rel="noreferrer">letölthető programmal</a>{" "}
            indíthatod:
          </p>
          <CodeBlock text={"bun run practice\n# opcionálisan más porttal:\nbun run practice --port 4010\n# vagy a letöltött programmal (Linux, macOS):\n./kreta-docs gyakorlo\n# Windowson:\n.\\kreta-docs.exe gyakorlo"} label="Gyakorlószerver indítása" />
          <p>
            Alapértelmezés szerint a <code>http://127.0.0.1:4010</code> címen figyel. Minden módosítás szobánként a
            memóriában marad a szerver leállításáig vagy visszaállításáig.
          </p>
        </>
      ),
    },
    {
      id: "fiokok",
      title: "Fiókok",
      body: (
        <>
          <p>
            A szerveren {practice.accounts.length} kitalált felhasználói fiók használható a <code>{school.code}</code>{" "}
            iskolakóddal (<code>{school.name}</code>). Böngészős és űrlapos OAuth-belépés mellett mindegyik fiókhoz
            tartozik egy beégetett, hosszú élettartamú teszttoken is gyors <code>curl</code> próbákhoz.
          </p>
          <StackedTable
            rows={practice.accounts}
            columns={[
              {
                head: "Felhasználó és jelszó",
                width: "sm:w-[28%]",
                cell: (acc) => (
                  <>
                    <code>{acc.user}</code>
                    <br />
                    <span className="text-small text-soft">jelszó: <code>{acc.password}</code></span>
                  </>
                ),
              },
              { head: "Szerep", width: "sm:w-[18%]", named: true, cell: (acc) => <code>{acc.role}</code> },
              {
                head: "Leírás és fix token",
                wide: true,
                cell: (acc) => (
                  <div>
                    <p className="mt-0">{acc.note}</p>
                    <details className="mt-2">
                      <summary className="cursor-pointer text-small text-link">Fix teszttoken ({acc.user})</summary>
                      <CodeBlock text={tokens[acc.user] ?? ""} label={`Fix token: ${acc.user}`} />
                    </details>
                  </div>
                ),
              },
            ]}
          />
        </>
      ),
    },
    {
      id: "cimek",
      title: "Címek és előtagok",
      body: (
        <>
          <p>
            A gyakorlószerver egyetlen HTTP-címen (<code>http://127.0.0.1:4010</code>) szolgálja ki az összes Kréta
            útvonalat (<code>idp</code>, <code>mobil</code>, <code>eugyintezes</code>, globális és konfigurációs
            címek). Az útvonal elé tetszőleges sorrendben az alábbi előtagok tehetők:
          </p>
          <ul>
            <li>
              <code>/_ido/&lt;datum-vagy-most&gt;</code> — az óra beállítása egy napra (például{" "}
              <code>/_ido/2026-10-26</code>) vagy a valós időre (<code>/_ido/most</code>).
            </li>
            <li>
              <code>/_helyzet/&lt;nev&gt;</code> — hiba- vagy szituációs mód bekapcsolása.
            </li>
            <li>
              <code>/_szoba/&lt;nev&gt;</code> — elszeparált memória-állapot egy kliens vagy tesztfuttatás számára (1–40
              betű, szám vagy kötőjel).
            </li>
            <li>
              <code>POST /_gyakorlo/reset</code> — az aktuális szoba (vagy előtag nélkül minden szoba) módosításainak
              törlése és alaphelyzetbe állítása.
            </li>
          </ul>
        </>
      ),
    },
    {
      id: "gyakorlonap",
      title: "A gyakorlónap",
      body: (
        <>
          <p>
            Az órarendek, értékelések, mulasztások és faliújság-bejegyzések a kitalált <strong>2026/27</strong>-es
            tanévben élnek ({schoolYear.firstDay} – {schoolYear.lastDay}, félévzárás: {schoolYear.firstSemesterEnd}).
            Előtag nélkül a szerver egy rögzített alapértelmezett tanítási napon áll, így az órák és jegyek mindig
            megtalálhatók.
          </p>
          <p>
            Ha azt szeretnéd, hogy az adatok a mai valódi dátum köré igazodjanak (például heti órarendnél vagy
            határidőknél), használd az <code>/_ido/most</code> előtagot. A gyakorló naptár {breaks.length} szünetet,{" "}
            {holidays.length} munkaszüneti ünnepnapot és {bellTimes.length} csengőrendi órát tartalmaz.
          </p>
        </>
      ),
    },
    {
      id: "helyzetek",
      title: "Helyzetek",
      body: (
        <>
          <p>
            A <code>/_helyzet/&lt;nev&gt;</code> előtaggal minden támogatott hiba- és különleges eset előidézhető. Több
            előtag kombinálható tetszőleges sorrendben (például <code>/_ido/most/_helyzet/lejart-token</code>).
          </p>
          <StackedTable
            rows={situations}
            columns={[
              { head: "Előtag", width: "sm:w-[24%]", cell: (s) => <code>/_helyzet/{s.id}</code> },
              {
                head: "Hatás",
                wide: true,
                cell: (s) => (
                  <>
                    <strong>{s.title}</strong>
                    <br />
                    <span>{s.effect}</span>
                  </>
                ),
              },
              {
                head: "Forrás",
                width: "sm:w-[28%]",
                named: true,
                cell: (s) => (
                  <>
                    {s.source.endpoint && (
                      <>
                        <Link href={`/vegpontok/${s.source.endpoint}`} prefetch={false}>
                          {s.source.endpoint}
                        </Link>
                        {s.source.note ? " — " : ""}
                      </>
                    )}
                    {s.source.url && (
                      <>
                        <a href={s.source.url} rel="noreferrer">Hivatkozott forrás</a>
                        {s.source.note ? " — " : ""}
                      </>
                    )}
                    {s.source.note && <span>{s.source.note}</span>}
                  </>
                ),
              },
            ]}
          />
        </>
      ),
    },
    {
      id: "mit-valaszol",
      title: "Mit válaszol és mit nem",
      body: (
        <>
          <p>
            A dokumentált <strong>{coverage.total}</strong> végpont közül a gyakorlószerver jelenleg{" "}
            <strong>{coverage.answered}</strong> végpontra tud választ adni, és{" "}
            <strong>{coverage.unanswered}</strong> végpontra ad <code>501</code> választ:
          </p>
          <ul>
            <li>
              <strong>{coverage.peopleOrBehavior}</strong> végpont működő viselkedéssel vagy a kitalált személyek
              adataival válaszol (<code>forras=szemelyek</code> vagy teljes belépési folyamat).
            </li>
            <li>
              <strong>{coverage.sampleOnly}</strong> további végpont a dokumentált mezőlisták mintáival vagy sikeres
              írási nyugtával válaszol (<code>forras=minta</code>).
            </li>
            <li>
              <strong>{coverage.unanswered}</strong> végpont még nem támogatott (<code>501</code>), ezek nagyrészt a
              még le nem fedett csoportokhoz tartoznak:{" "}
              {coverage.uncoveredGroupNames.map((g, i) => (
                <span key={g}>
                  {i > 0 && ", "}
                  {GROUPS[g].name}
                </span>
              ))}
              .
            </li>
          </ul>
          <p>
            Lefedett csoportok:{" "}
            {coverage.coveredGroupNames.map((g, i) => (
              <span key={g}>
                {i > 0 && ", "}
                <Link href={`/vegpontok?csoport=${g}`} prefetch={false}>{GROUPS[g].name}</Link>
              </span>
            ))}
            .
          </p>
        </>
      ),
    },
    {
      id: "peldak",
      title: "Példák négy nyelven",
      body: (
        <>
          <p>
            Kliensprogramban érdemes az URL-eket az eredeti Kréta-címeken hagyni, és csak a HTTP-kérés küldésekor
            átirányítani a gyakorlószerverre. Az alábbi segédek külső kéréseket is tiltanak, beleértve a 3xx
            átirányításokat is. A forrásuk közvetlenül az <code>examples/</code> mappából töltődik be:
          </p>
          {examples.map((ex) => (
            <div key={ex.id} className="mt-6">
              <h3>{ex.label} — <code>{ex.file}</code></h3>
              <div className="mt-2">
                <CopyButton
                  text={ex.code}
                  label="Kód másolása"
                  instead={<>Jelöld ki a kódot alább.</>}
                  on="paper"
                />
              </div>
              <CodeBlock text={ex.code} label={ex.label} />
            </div>
          ))}
        </>
      ),
    },
    {
      id: "kulonbsegek",
      title: "Miben tér el vagy nem ismert",
      body: (
        <>
          <ul>
            <li>
              <strong>A tanév zárása és félévi határidők:</strong> a naptárban szereplő zárási napok (félév és tanév
              vége) gyakorló adatok, nem tükrözik minden iskola pontos helyi munkarendjét.
            </li>
            <li>
              <strong>Jelszavas belépés:</strong> a <code>grant_type=password</code> támogatott az egyszerűbb
              fejlesztői teszteléshez, de az OAuth PKCE űrlapos vagy böngészős folyamatot ajánlott használni. A kétfaktoros
              lépés csak a <code>/_helyzet/ketfaktor</code> előtaggal jelenik meg (tesztkód: <code>123456</code>).
            </li>
            <li>
              <strong>Naptár és ünnepnapok:</strong> a szünetek és ünnepnapok fix 2026/27-es gyakorló bejegyzések; ha a
              valós dátumot használod, a dátumokon kívüli heteket a szerver a gyakorló tanévre képezi le.
            </li>
          </ul>
        </>
      ),
    },
  ];
}

export default function PracticeServerPage() {
  return (
    <TextPage
      title="Gyakorlószerver"
      lead={
        <p>
          Indítsd el helyben a gyakorlószervert, és próbáld ki a Kréta végpontjait valódi fiók és élő iskola
          bevonása nélkül, kitalált tanulókkal és reprodukálható hibahelyzetekkel.
        </p>
      }
      sections={sections()}
    />
  );
}
