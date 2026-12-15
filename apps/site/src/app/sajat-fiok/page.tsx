import type { Metadata } from "next";
import { type Section, TextPage } from "@/components/TextPage";

export const metadata: Metadata = {
  title: "Saját fiók",
  description: "Helyi eszköz, amellyel a saját Kréta-fiókodat olvashatod a saját gépeden, és összevetheted a válaszokat a leírással.",
};

const RELEASES = "https://github.com/CsPS0/kreta-docs/releases";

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

const SECTIONS: Section[] = [
  {
    id: "mit-csinal",
    title: "Mit csinál és mit nem",
    body: (
      <ul>
        <li>
          Csak ezen a gépen fut. A <code>127.0.0.1</code> címen figyel; más gépről és idegen weboldalakról nem érhető
          el, és csak a futáskor kiírt kulccsal válaszol.
        </li>
        <li>
          A jelszavadat soha nem kéri. A Kréta saját belépőoldalán lépsz be a böngészőben, és a captchát és a
          kétlépcsős azonosítást is ott végzed el.
        </li>
        <li>
          Csak olvas. Csak a leírásban olvasónak jelölt kéréseket adja tovább, egyszerre egyet, legalább egy másodperc
          szünettel. Ha a Kréta lassítást kér, vagy háromszor egymás után hibát ad, leáll.
        </li>
        <li>A belépés adatai csak a memóriában vannak. Kilépéskor kijelentkezik a Krétából.</li>
      </ul>
    ),
  },
  {
    id: "inditas",
    title: "Indítás",
    body: (
      <>
        <p>
          A tároló gyökeréből <a href="https://bun.sh" rel="noreferrer">Bun</a> segítségével, vagy a{" "}
          <a href={RELEASES} rel="noreferrer">letölthető programmal</a>:
        </p>
        <CodeBlock text={"bun run real\n# vagy a letöltött programmal:\nkreta-docs valodi"} label="A saját fiók módjának indítása" />
        <ol>
          <li>Megnyílik a Kréta belépőoldala. Lépj be ott.</li>
          <li>
            A végén a böngésző egy <code>mobil.e-kreta.hu/.../oauthredirect</code> címre jut. Másold be ezt a teljes
            címet a parancssorba.
          </li>
          <li>
            A program kiír egy helyi címet és egy kulcsot. A kliensedben a címet állítsd be alapcímnek, a kulcsot pedig
            hozzáférési tokennek.
          </li>
          <li>Ctrl+C: kilépés és kijelentkezés.</li>
        </ol>
        <p>
          Kapcsolók: <code>--port &lt;szám&gt;</code> (1024 és 65535 között, alapból 4020) és{" "}
          <code>--bovitmeny &lt;azonosító&gt;</code>, ha egy saját böngészőbővítményből hívnád.
        </p>
      </>
    ),
  },
  {
    id: "ellenorzes",
    title: "Ellenőrzés",
    body: (
      <>
        <p>
          Az ellenőrzés belépés után végighívja azokat az olvasó végpontokat, amelyeknek a válaszát leírtuk, és
          összeveti a valódi választ a leírással.
        </p>
        <CodeBlock text={"bun run real:check\n# vagy:\nkreta-docs ellenorzes\n# csak egy végpont:\nkreta-docs ellenorzes --vegpont mobile/sajat-ertekelesek"} label="Az ellenőrzés indítása" />
        <p>
          A végén egy <code>kreta-ellenorzes-&lt;nap&gt;.json</code> jelentést ír az aktuális mappába. Nincs benne
          érték, név, azonosító, darabszám vagy iskolakód: csak az, hogy melyik mező egyezik, melyik hiányzik, és
          melyik új. Te döntöd el, megosztod-e. Ha eltérést találsz a leírástól, nyiss hibajegyet.
        </p>
      </>
    ),
  },
];

export default function OwnAccountPage() {
  return (
    <TextPage
      title="Saját fiók"
      lead={
        <p>
          Helyi eszköz a saját Kréta-fiókodhoz: a kliensed a saját gépeden olvashatja a valódi válaszokat, és egy
          paranccsal összevetheted őket a leírással. Csak a saját fiókoddal használd.
        </p>
      }
      sections={SECTIONS}
    />
  );
}
