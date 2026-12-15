import type { Dataset } from "@kreta-docs/schema";
import { jsonAnswer, practiceError } from "../answer.ts";
import { readJsonBody } from "../changes.ts";
import { dayStart, dayTime } from "../clock.ts";
import type { Answerer, Call } from "../handler.ts";
import type { Person, Practice } from "../practice.ts";
import { classGroupUid, leiro, peopleHeader, personIndex, personOf } from "./common.ts";

function buildInstitution(practice: Practice, includeOptionalDate: boolean) {
  const { school } = practice.calendar;
  return {
    Uid: "100001",
    TeljesNev: school.name,
    RovidNev: "Gyakorló Gimn.",
    Rendszermodulok: [
      { IsAktiv: true, Tipus: "Eugyintezes" },
      { IsAktiv: true, Tipus: "Uzenetek" },
    ],
    TestreszabasBeallitasok: {
      IsDiakRogzithetHaziFeladatot: false,
      IsTanorakTemajaMegtekinthetoEllenorzoben: true,
      IsOsztalyAtlagMegjeleniteseEllenorzoben: true,
      IsElerhetosegSzerkesztheto: true,
      ErtekelesekMegjelenitesenekKesleltetesenekMerteke: 0,
      ...(includeOptionalDate ? { KovetkezoTelepitesDatuma: "2026-11-01T20:00:00Z" } : {}),
    },
  };
}

function buildGuardians(person: Person, pIdx: number) {
  return (person.guardians ?? []).map((g, i) => ({
    Uid: `${310000 + pIdx * 10 + i + 1}`,
    IdpUniqueId: `00000000-0000-4000-8000-00000000${String(pIdx * 10 + i + 1).padStart(4, "0")}`,
    Nev: g.name,
    ...(g.email ? { EmailCim: g.email } : {}),
    ...(g.phone ? { Telefonszam: g.phone } : {}),
    IsTorvenyesKepviselo: g.isLegalRepresentative,
    IsNincsFelugyeletiJoga: false,
  }));
}

export function registerStudentAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  dataset: Dataset,
): void {
  map.set("GET mobile/sajat-tanuloadatlap", (call: Call) => {
    const person = personOf(call, practice);
    const pIdx = personIndex(person, practice);
    const isEmpty = person.id === "ede";
    const [y, m, d] = person.birthDate.split("-").map(Number);
    const email = call.changes.contact?.email ?? person.email;
    const phone = call.changes.contact?.phone ?? person.phone;
    const bankAccount =
      call.changes.bankAccount === undefined
        ? person.bankAccount
        : call.changes.bankAccount === null
          ? undefined
          : call.changes.bankAccount;

    const payload = {
      Uid: `${250000 + pIdx}`,
      IdpUniqueId: `00000000-0000-4000-8000-00000001${String(pIdx).padStart(4, "0")}`,
      TanevUid: String(practice.calendar.school.schoolYearId),
      IntezmenyNev: practice.calendar.school.name,
      IntezmenyAzonosito: practice.calendar.school.code,
      Nev: person.name,
      SzuletesiNev: person.name,
      SzuletesiHely: person.birthPlace,
      AnyjaNeve: person.motherName,
      ...(phone ? { Telefonszam: phone } : {}),
      ...(email ? { EmailCim: email } : {}),
      Cimek: person.address ? [person.address] : [],
      SzuletesiDatum: dayStart(person.birthDate),
      SzuletesiEv: y!,
      SzuletesiHonap: m!,
      SzuletesiNap: d!,
      Gondviselok: buildGuardians(person, pIdx),
      Bankszamla: bankAccount
        ? {
            BankszamlaSzam: bankAccount,
            BankszamlaTulajdonosTipusId: 1,
            BankszamlaTulajdonosNeve: person.name,
            IsReadOnly: false,
          }
        : {
            BankszamlaSzam: "",
            IsReadOnly: true,
          },
      Intezmeny: buildInstitution(practice, !isEmpty),
    };
    return jsonAnswer(payload, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-tanuloadatlap-tovabbiadatok", (call: Call) => {
    const person = personOf(call, practice);
    const isEmpty = person.id === "ede";
    const payload = {
      OktatasiAzonosito: person.educationId,
      ...(isEmpty ? {} : { MeresiAzonosito: `M000${personIndex(person, practice)}` }),
      Jogviszonyok: isEmpty
        ? []
        : [
            {
              OsztalyNev: person.className,
              ...(person.classTeacher ? { OsztalyfonokNev: person.classTeacher } : {}),
              KoznevelesiAlapfeladat: "gimnáziumi nevelés-oktatás",
              FeladatEllatasiHelyId: "101",
              Kezdete: dayStart(practice.calendar.schoolYear.start),
              Szunetelesek: [],
            },
          ],
    };
    return jsonAnswer(payload, 200, peopleHeader(call, dataset));
  });

  map.set("GET mobile/sajat-elerhetoseg", (call: Call) => {
    const person = personOf(call, practice);
    const email = call.changes.contact?.email ?? person.email;
    const phone = call.changes.contact?.phone ?? person.phone;
    return jsonAnswer(
      {
        ...(email ? { Email: email } : {}),
        ...(phone ? { Telefonszam: phone } : {}),
      },
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("POST mobile/sajat-elerhetoseg", async (call: Call) => {
    const body = await readJsonBody(call.request);
    if ("error" in body) return body.error;
    const { email, telefonszam } = body.data;
    const hasEmail = typeof email === "string" && email.trim() !== "";
    const hasPhone = typeof telefonszam === "string" && telefonszam.trim() !== "";
    if (!hasEmail && !hasPhone) {
      return practiceError(400, "hianyzo-mezo", "Legalább az email vagy a telefonszam mező szükséges.");
    }
    call.changes.contact = {
      ...call.changes.contact,
      ...(hasEmail ? { email: email as string } : {}),
      ...(hasPhone ? { phone: telefonszam as string } : {}),
    };
    return new Response(null, { status: 200, headers: peopleHeader(call, dataset) });
  });

  map.set("POST mobile/sajat-bankszamla", async (call: Call) => {
    const body = await readJsonBody(call.request);
    if ("error" in body) return body.error;
    const { BankszamlaSzam } = body.data;
    if (typeof BankszamlaSzam !== "string" || BankszamlaSzam.trim() === "") {
      return practiceError(400, "hianyzo-mezo", "Hiányzik vagy hibás a(z) BankszamlaSzam mező.");
    }
    call.changes.bankAccount = BankszamlaSzam;
    return new Response(null, { status: 200, headers: peopleHeader(call, dataset) });
  });

  map.set("DELETE mobile/sajat-bankszamla", (call: Call) => {
    call.changes.bankAccount = null;
    return new Response(null, { status: 200, headers: peopleHeader(call, dataset) });
  });

  map.set("GET mobile/sajat-gondviseloadatlap", (call: Call) => {
    const person = personOf(call, practice);
    const guardian = person.guardians?.[0];
    if (!guardian) return jsonAnswer({}, 200, peopleHeader(call, dataset));
    const parts = guardian.name.split(" ");
    return jsonAnswer(
      {
        Vezeteknev: parts[0] ?? guardian.name,
        Utonev: parts.slice(1).join(" ") || guardian.name,
        SzuletesiDatum: "1980-01-01T00:00:00",
      },
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("GET mobile/sajat-osztalycsoportok", (call: Call) => {
    const person = personOf(call, practice);
    if (person.id === "ede" || call.situation === "ures") return jsonAnswer([], 200, peopleHeader(call, dataset));
    const teacher = practice.calendar.teachers.find((t) => t.name === person.classTeacher);
    return jsonAnswer(
      [
        {
          Uid: classGroupUid(person, practice),
          Nev: person.className,
          Tipus: "Osztaly",
          IsAktiv: true,
          OsztalyFonok: { Uid: String(teacher?.id ?? 3001) },
          OktatasNevelesiFeladat: leiro("7,Gimnazium", "Gimnazium", "Gimnázium"),
          OktatasNevelesiKategoria: leiro("1,Nappali", "Nappali", "Nappali"),
          OktatasNevelesiFeladatSortIndex: 0,
          Tagsagok: [{ BesorolasDatuma: dayStart(practice.calendar.schoolYear.start) }],
        },
      ],
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("GET mobile/sajat-intezmenyek", (call: Call) => {
    const person = personOf(call, practice);
    const inst = buildInstitution(practice, person.id !== "ede");
    return jsonAnswer(
      {
        Uid: inst.Uid,
        RovidNev: inst.RovidNev,
        Rendszermodulok: inst.Rendszermodulok,
        TestreszabasBeallitasok: {
          IsTanorakTemajaMegtekinthetoEllenorzoben: true,
          IsOsztalyAtlagMegjeleniteseEllenorzoben: true,
          ErtekelesekMegjelenitesenekKesleltetesenekMerteke: 0,
        },
      },
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("GET mobile/felhasznalok-alkalmazottak-tanarok-osztalyfonokok", (call: Call) => {
    const person = personOf(call, practice);
    if (person.id === "ede" || call.situation === "ures") return jsonAnswer([], 200, peopleHeader(call, dataset));
    const teacher = practice.calendar.teachers.find((t) => t.name === person.classTeacher) ?? practice.calendar.teachers[0]!;
    const tUid = String(teacher.id);
    return jsonAnswer(
      [
        {
          Uid: tUid,
          Osztalyai: [
            {
              Uid: classGroupUid(person, practice),
              Nev: person.className,
              OktatasNevelesiKategoria: leiro("1,Nappali", "Nappali", "Nappali"),
            },
          ],
          Tanar: {
            Uid: tUid,
            Alkalmazott: {
              Uid: tUid,
              Nev: teacher.name,
              Emailek: [{ Uid: `320${tUid}`, Email: `${teacher.id}@gyakorlo.example` }],
              Telefonok: [{ Uid: `330${tUid}`, Telefonszam: "+36 30 555 0000" }],
            },
          },
        },
      ],
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("GET mobile/sajat-napiertesitesosszefoglalo", (call: Call) => {
    const person = personOf(call, practice);
    return jsonAnswer(
      {
        Ertekelesek: person.grades.length,
        Mulasztasok: person.absences.length,
        Feljegyzesek: person.notes.length,
        Bejelentettszamonkeresek: person.tests.length,
        Hazifeladatok: person.homework.length,
        Uzenetek: person.messages.filter((m) => m.folder === "inbox" && !m.read).length,
        Orarendvaltozasok: person.timetable.filter((t) => t.cancelled || t.substituteTeacher).length,
      },
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("GET mobile/documents-digitalisbizonyitvanyok", (call: Call) => {
    const person = personOf(call, practice);
    if (person.id === "ede" || call.situation === "ures") return jsonAnswer([], 200, peopleHeader(call, dataset));
    return jsonAnswer(
      [
        {
          Id: 990000 + personIndex(person, practice),
          Megnevezes: "Év végi bizonyítvány",
          TanevNev: "2025/2026",
          TipusNev: "Bizonyítvány",
          KiallitasDatum: dayTime("2026-06-20", "10:00"),
        },
      ],
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("GET mobile/lep-eloadasok", (call: Call) => jsonAnswer([], 200, peopleHeader(call, dataset)));
  map.set("GET mobile/nep-programok", (call: Call) => jsonAnswer([], 200, peopleHeader(call, dataset)));
  map.set("GET mobile/pedter-kerdoivek", (call: Call) =>
    jsonAnswer({ Kerdoivek: [] }, 200, peopleHeader(call, dataset)),
  );
  map.set("GET mobile/sajat-tanszercsomag", (call: Call) =>
    jsonAnswer({ IsIgenyelt: false, RgykList: [] }, 200, peopleHeader(call, dataset)),
  );

  // Hand-coded reads without a field list
  map.set("GET mobile/gondviselo-istorvenyeskepviselo", (call: Call) =>
    jsonAnswer(call.account?.role === "Gondviselo", 200, peopleHeader(call, dataset)),
  );
  map.set("GET mobile/targyieszkoz-iseszkozkiosztva", (call: Call) =>
    jsonAnswer(false, 200, peopleHeader(call, dataset)),
  );
  map.set("GET mobile/targyieszkoz-isregisztracioengedelyezett", (call: Call) =>
    jsonAnswer(false, 200, peopleHeader(call, dataset)),
  );
  map.set("GET global/felhasznalostatusz-isenabledinkretaszuloimobilapp", (call: Call) =>
    new Response("true", {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", ...peopleHeader(call, dataset) },
    }),
  );
  map.set("GET eadmin/intezmenyek-sajat-modulok", (call: Call) =>
    jsonAnswer(["Uzenetek", "Eugyintezes", "HianyzasIgazolas"], 200, peopleHeader(call, dataset)),
  );
  map.set("POST global/account-redirecttoinstitute", (call: Call) =>
    new Response(null, {
      status: 302,
      headers: { Location: `${call.origin}${call.base}/Account/Login`, ...peopleHeader(call, dataset) },
    }),
  );
}
