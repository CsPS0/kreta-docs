import type { Dataset } from "@kreta-docs/schema";
import { jsonAnswer } from "../answer.ts";
import type { Answerer, Call } from "../handler.ts";
import { classGroupUid, peopleHeader, personOf } from "../mobile/common.ts";
import type { Practice } from "../practice.ts";

function tipusRow(azonosito: number, kod: string, nev: string) {
  return { azonosito, kod, rovidNev: nev, nev, leiras: nev };
}

export function registerRecipientAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  dataset: Dataset,
): void {
  map.set("GET eadmin/kommunikacio-cimezhetotipusok", (call: Call) => {
    const person = personOf(call, practice);
    if (person.id === "ede" || call.situation === "ures") return jsonAnswer([], 200, peopleHeader(call, dataset));
    return jsonAnswer(
      [
        tipusRow(1, "TANAROK", "Tanárok"),
        tipusRow(2, "OSZTALYFONOKOK", "Osztályfőnökök"),
        tipusRow(3, "IGAZGATOSAG", "Igazgatóság"),
        tipusRow(4, "ADMINISZTRATOROK", "Adminisztrátorok"),
      ],
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("GET eadmin/adatszotarak-cimzetttipusok", (call: Call) =>
    jsonAnswer(
      [
        tipusRow(9, "TANAR", "Tanár"),
        tipusRow(10, "OSZTALYFONOK", "Osztályfőnök"),
        tipusRow(11, "IGAZGATOSAG", "Igazgatóság"),
        tipusRow(12, "ADMINISZTRATOR", "Adminisztrátor"),
        tipusRow(3, "TANULO", "Tanuló"),
      ],
      200,
      peopleHeader(call, dataset),
    ),
  );

  map.set("GET eadmin/adatszotarak-kerelemtipusok", (call: Call) =>
    jsonAnswer([tipusRow(1, "TMGI", "Tanulói mulasztás igazolása")], 200, peopleHeader(call, dataset)),
  );

  map.set("GET eadmin/adatszotarak-tmgiigazolastipusok", (call: Call) =>
    jsonAnswer(
      [
        tipusRow(1, "ORVOSI", "Orvosi igazolás"),
        tipusRow(2, "HIVATALOS_TAVOLLET", "Hivatalos távollét"),
        tipusRow(3, "SZOLGALTATOI", "Szolgáltatói igazolás"),
        tipusRow(4, "KIKERO", "Kikérő"),
      ],
      200,
      peopleHeader(call, dataset),
    ),
  );

  const employeesFor = (filterFn: (t: Practice["calendar"]["teachers"][number]) => boolean) => (call: Call) => {
    const person = personOf(call, practice);
    if (person.id === "ede" || call.situation === "ures") return jsonAnswer([], 200, peopleHeader(call, dataset));
    const list = practice.calendar.teachers.filter(filterFn).map((t) => ({
      kretaAzonosito: t.id,
      nev: t.name,
      titulus: t.title ?? "Tanár",
      isTanar: true,
      ...(t.isClassTeacher ? { isOsztalyfonok: true, osztaly: person.className } : {}),
    }));
    return jsonAnswer(list, 200, peopleHeader(call, dataset));
  };

  map.set("GET eadmin/kreta-alkalmazottak-tanar", employeesFor(() => true));
  map.set("GET eadmin/kreta-alkalmazottak-oszalyfonok", employeesFor((t) => !!t.isClassTeacher));
  map.set("GET eadmin/kreta-alkalmazottak-igazgatosag", (call: Call) =>
    jsonAnswer([], 200, peopleHeader(call, dataset)),
  );
  map.set("GET eadmin/kreta-alkalmazottak-adminisztrator", (call: Call) =>
    jsonAnswer([], 200, peopleHeader(call, dataset)),
  );

  const groupsFor = (call: Call) => {
    const person = personOf(call, practice);
    if (person.id === "ede" || call.situation === "ures") return jsonAnswer([], 200, peopleHeader(call, dataset));
    return jsonAnswer(
      [{ kretaAzonosito: Number(classGroupUid(person, practice)), nev: person.className }],
      200,
      peopleHeader(call, dataset),
    );
  };

  map.set("GET eadmin/kommunikacio-osztalyok-cimezheto", groupsFor);
  map.set("GET eadmin/kommunikacio-tanoraicsoportok-cimezheto", groupsFor);
  map.set("GET eadmin/kommunikacio-szmkkepviselok-cimezheto", (call: Call) =>
    jsonAnswer([], 200, peopleHeader(call, dataset)),
  );

  map.set("GET eadmin/kommunikacio-uzenetek-kuldhetok-korlat", (call: Call) => {
    const sentToday = call.changes.sentMessages.filter((m) => m.date === call.clock.today).length;
    return jsonAnswer(
      {
        isCsakEgyCimzettLehet: false,
        isKuldhetoUzenetekSzamaKorlatozvaVan: true,
        kuldhetoUzenetekSzamaMegMa: Math.max(0, 10 - sentToday),
      },
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("GET eadmin/kreta-gyerekemadatok", (call: Call) => {
    const person = personOf(call, practice);
    const [vezetekNev = person.name, ...rest] = person.name.split(" ");
    return jsonAnswer(
      {
        vezetekNev,
        keresztNev: rest.join(" ") || person.name,
        oktatasiAzonosito: person.educationId,
        osztaly: person.className,
      },
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("GET eadmin/ugy-aktualisintezmenyadatok", (call: Call) => {
    const { school } = practice.calendar;
    return jsonAnswer(
      {
        azonosito: 1,
        kretaIntezmenyAzonosito: school.code,
        omAzonosito: school.omId,
        nev: school.name,
        isAltalanos: false,
        isKozepfoku: true,
        IsUzenetKezelesElerheto: true,
      },
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("GET eadmin/status", (call: Call) =>
    jsonAnswer(
      {
        buildNumber: "1.0.0-gyakorlo",
        enabledFeatures: ["Uzenetek", "Eugyintezes"],
        idpUrl: `${call.origin}${call.base}`,
      },
      200,
      peopleHeader(call, dataset),
    ),
  );
}
