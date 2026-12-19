import type { Metadata } from "next";
import Link from "next/link";
import { Code, type Lang } from "@/components/Code";
import { CopyButton } from "@/components/CopyButton";
import { StackedTable } from "@/components/StackedTable";
import { type Section, TextPage } from "@/components/TextPage";
import { getData } from "@/lib/data";
import { GROUPS } from "@/lib/groups";
import { getPracticeInfo, practiceCoverage } from "@/lib/practice";

export const metadata: Metadata = {
  title: "Gyakorlószerver",
  description: "Helyi gyakorlószerver a Kréta API kipróbálásához, kitalált tanulókkal, állapotokkal és négynyelvű segédekkel.",
};

const CodeBlock = ({ text, label, lang }: { text: string; label: string; lang?: Lang }) => (
  <pre
    role="region"
    tabIndex={0}
    aria-label={label}
    className="mt-4 max-w-[68ch] overflow-x-auto rounded-control bg-sheet p-4 font-mono text-small leading-relaxed"
  >
    <Code code={text} lang={lang} />
  </pre>
);

const LANGS: Record<string, Lang> = { js: "javascript", dart: "dart", python: "python", csharp: "csharp" };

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
            Ugyanazokon a címeken és ugyanazokkal a mezőkkel válaszol, mint amelyek a végpontok
            oldalain szerepelnek, csak kitalált tanulókkal és kitalált tanévvel. Valódi Kréta-adatot nem küld és nem
            fogad, és Kréta-szervert sem hív meg.
          </p>
          <p>
            Minden válaszban ott az <code>X-Gyakorlo</code> fejléc. Ebből látszik, hogy az adat a kitalált
            személyektől (<code>forras=szemelyek</code>) vagy a leírt mintából (<code>forras=minta</code>)
            származik.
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
          <CodeBlock text={"bun run practice\n# opcionálisan más porttal:\nbun run practice --port 4010\n# vagy a letöltött programmal (Linux, macOS):\n./kreta-docs gyakorlo\n# Windowson:\n.\\kreta-docs.exe gyakorlo"} label="Gyakorlószerver indítása" lang="bash" />
          <p>
            Alapból a <code>http://127.0.0.1:4010</code> címen figyel. A módosítások a memóriában maradnak, szobánként
            külön, amíg le nem állítod vagy vissza nem állítod a szervert.
          </p>
        </>
      ),
    },
    {
      id: "sajat-fiok",
      title: "A saját fiókoddal",
      body: (
        <p>
          Ugyanez a program a saját Kréta-fiókoddal is futhat. Ekkor ugyanezeken a helyi címeken a valódi adataidat
          adja vissza, csak olvasó kérésekkel, és összevetheti a válaszokat a leírással. Hogyan:{" "}
          <Link href="/gyakorloszerver/sajat-fiok" prefetch={false}>Saját fiók</Link>.
        </p>
      ),
    },
    {
      id: "fiokok",
      title: "Fiókok",
      body: (
        <>
          <p>
            A szerveren {practice.accounts.length} kitalált felhasználói fiók használható a <code>{school.code}</code>{" "}
            iskolakóddal (<code>{school.name}</code>). Beléphetsz velük böngészőben vagy űrlappal, és
            mindegyikhez tartozik egy fix, hosszan érvényes teszttoken is a gyors <code>curl</code> próbákhoz.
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
                    <span className="text-small text-soft">jelszó: <code>{acc.password}</code> (kitalált, csak a gyakorlószerveren működik)</span>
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
                      <summary className="cursor-pointer text-small text-link">Fix teszttoken ({acc.user}), kitalált, csak a gyakorlószerveren működik</summary>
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
            Minden Kréta-útvonal (<code>idp</code>, <code>mobil</code>, <code>eugyintezes</code>, globális és
            konfigurációs címek) egyetlen címen, a <code>http://127.0.0.1:4010</code> alatt érhető el. Az útvonal elé
            ezek az előtagok tehetők, bármilyen sorrendben:
          </p>
          <ul>
            <li>
              <code>/_ido/&lt;datum-vagy-most&gt;</code>: egy napra állítja az órát (például{" "}
              <code>/_ido/2026-10-26</code>), a <code>/_ido/most</code> pedig a valós időre.
            </li>
            <li>
              <code>/_helyzet/&lt;nev&gt;</code>: bekapcsol egy hibát vagy különleges helyzetet (lásd lent).
            </li>
            <li>
              <code>/_szoba/&lt;nev&gt;</code>: külön memória egy kliensnek vagy tesztfuttatásnak (a név 1–40
              betű, szám vagy kötőjel).
            </li>
            <li>
              <code>POST /_gyakorlo/reset</code>: törli az aktuális szoba módosításait, előtag nélkül pedig minden
              szobáét.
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
            tanévhez tartoznak ({schoolYear.firstDay} – {schoolYear.lastDay}, félévzárás: {schoolYear.firstSemesterEnd}).
            Előtag nélkül a szerver mindig ugyanazon a tanítási napon áll, így mindig vannak órák és jegyek.
          </p>
          <p>
            Ha a mai dátumhoz igazított adatok kellenek (például heti órarendhez vagy határidőkhöz), használd az{" "}
            <code>/_ido/most</code> előtagot. A naptárban {breaks.length} szünet,{" "}
            {holidays.length} munkaszüneti ünnepnap és {bellTimes.length} csengőrendi óra van.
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
            A <code>/_helyzet/&lt;nev&gt;</code> előtaggal az alábbi hibák és különleges esetek idézhetők elő. Az
            előtagok bármilyen sorrendben kombinálhatók (például <code>/_ido/most/_helyzet/lejart-token</code>).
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
            A leírt <strong>{coverage.total}</strong> végpont közül a gyakorlószerver{" "}
            <strong>{coverage.answered}</strong> végpontra válaszol, és{" "}
            <strong>{coverage.unanswered}</strong> végpontra ad <code>501</code> választ:
          </p>
          <ul>
            <li>
              <strong>{coverage.peopleOrBehavior}</strong> végpont a kitalált személyek adataival vagy
              valódi működéssel válaszol (<code>forras=szemelyek</code>, illetve a teljes belépési folyamat).
            </li>
            <li>
              <strong>{coverage.sampleOnly}</strong> végpont a leírt mezők mintájával vagy egy sikeres
              írás nyugtájával válaszol (<code>forras=minta</code>).
            </li>
            <li>
              <strong>{coverage.unanswered}</strong> végpontra még nincs válasz (<code>501</code>). A legtöbbjük
              olyan csoportba tartozik, amelyet a szerver még nem fed le:{" "}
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
            A kliensben hagyd a címeket az eredeti Kréta-címeken, és csak a kérés küldésekor irányítsd őket a
            gyakorlószerverre. Az alábbi segédek külső kérést nem engednek, 3xx átirányítást sem. A kódjuk az{" "}
            <code>examples/</code> mappából való:
          </p>
          {examples.map((ex) => (
            <div key={ex.id} className="mt-6">
              <h3>{ex.label} (<code>{ex.file}</code>)</h3>
              <div className="mt-2">
                <CopyButton
                  text={ex.code}
                  label="Kód másolása"
                  instead={<>Jelöld ki a kódot alább.</>}
                  on="paper"
                />
              </div>
              <CodeBlock text={ex.code} label={ex.label} lang={LANGS[ex.id]} />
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
              A félév és a tanév zárónapja gyakorló adat, nem egy valódi iskola munkarendje.
            </li>
            <li>
              A jelszavas belépés (<code>grant_type=password</code>) az egyszerűbb teszteléshez működik, de a PKCE-s
              belépést érdemes használni, űrlappal vagy böngészőben. A kétfaktoros lépés csak a <code>/_helyzet/ketfaktor</code> előtaggal jelenik meg (tesztkód: <code>123456</code>).
            </li>
            <li>
              A szünetek és az ünnepnapok a 2026/27-es gyakorló tanévhez rögzítettek. Valós dátummal a szerver a
              gyakorló tanéven kívüli heteket a gyakorló tanévre vetíti.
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
          Próbáld ki a kliensedet valódi fiók nélkül: a gyakorlószerver a saját gépeden, kitalált tanulókkal
          válaszol a Kréta végpontjain, és a hibahelyzeteket is előidézheted rajta.
        </p>
      }
      sections={sections()}
    />
  );
}
