import type { Metadata } from "next";
import { Code } from "@/components/Code";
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
    <Code code={text} lang="bash" />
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
          kétfaktoros belépést is ott végzed el.
        </li>
        <li>
          Csak olvas: a leírásban olvasónak jelölt kéréseket adja tovább, egyszerre egyet, legalább egy másodperc
          szünettel. Ha a Kréta lassítást kér, vagy háromszor egymás után szerverhibát ad vagy nem válaszol, leáll.
        </li>
        <li>
          A belépés adatai csak a memóriában vannak. Ctrl+C-vel kilépve kijelentkezik a Krétából; ha csak bezárod az
          ablakot, a belépés a lejártáig érvényes marad.
        </li>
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
          <a href={RELEASES} rel="noreferrer">letölthető programmal</a> a program mappájából:
        </p>
        <CodeBlock
          text={"bun run real\n# vagy a letöltött programmal (Linux, macOS):\n./kreta-docs valodi\n# Windowson:\n.\\kreta-docs.exe valodi"}
          label="A saját fiók módjának indítása"
        />
        <ol>
          <li>Megnyílik a Kréta belépőoldala. Lépj be ott.</li>
          <li>
            A végén a böngésző egy <code>mobil.e-kreta.hu/.../oauthredirect</code> címre jut. Másold be ezt a teljes
            címet a parancssorba. Az oldal maga lehet üres vagy hibás, csak a címsor számít; az{" "}
            <code>idp.e-kreta.hu/connect/authorize</code> kezdetű cím még a belépőoldalé. Ha a „Sikeres bejelentkezés”
            oldalon a „Tovább az alkalmazásba” gomb után a lap bezárul, a cím a böngésző előzményeiben (Ctrl+H) megvan.
          </li>
          <li>
            A program kiír egy helyi címet és egy kulcsot. A kliensedben a címet állítsd be alapcímnek, a kulcsot pedig
            hozzáférési tokennek.
          </li>
          <li>Ctrl+C: kilépés és kijelentkezés.</li>
        </ol>
        <p>
          <strong>A bemásolt cím egy belépési kódot tartalmaz.</strong> Csak ebbe a programba illeszd be: ne küldd
          el senkinek, és ne tedd hibajegybe vagy képernyőképre. Közös gépen mindig Ctrl+C-vel lépj ki, és a
          böngészőben is jelentkezz ki a Krétából, mert a belépőoldal megjegyezheti a belépést.
        </p>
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
          Az ellenőrzés belépés után végighívja a mobil, az e-ügyintézési és a DKT mobil csoport több forrásból
          ismert olvasó végpontjait, amelyeknek a válasza le van írva, és összeveti a valódi választ a leírással. A{" "}
          <code>--vegpont</code> kapcsolóval egy csak egy forrásból ismert végpontot is hozzávehetsz, az{" "}
          <code>--egy-forras</code> kapcsolóval mindet. Azokat, amelyekhez azonosító vagy kötelező paraméter kell, így is
          kihagyja.
        </p>
        <CodeBlock
          text={"bun run real:check\n# vagy a letöltött programmal:\n./kreta-docs ellenorzes\n# egy csak egy forrásból ismert végpont hozzávétele:\nkreta-docs ellenorzes --vegpont mobile/sajat-igazolasok\n# az összes csak egy forrásból ismert végpont hozzávétele:\nkreta-docs ellenorzes --egy-forras"}
          label="Az ellenőrzés indítása"
        />
        <p>
          A végén egy <code>kreta-ellenorzes-&lt;nap&gt;.json</code> jelentést ír az aktuális mappába. Nincs benne
          érték, név, azonosító, darabszám vagy iskolakód: csak az, hogy melyik mező egyezik, melyik hiányzik, és
          melyik új. Az üres lista külön szerepel, mert bármilyen leírással egyezne. Te döntöd el, megosztod-e. Ha eltérést találsz a leírástól, nyiss hibajegyet.
        </p>
      </>
    ),
  },
];

export default function OwnAccountPage() {
  return (
    <TextPage
      up={{ href: "/gyakorloszerver", label: "Gyakorlószerver" }}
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
