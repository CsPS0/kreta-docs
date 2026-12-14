import { expect, test } from "bun:test";
import { canonical } from "../src/canonical.ts";

test("keeps the spelling and drops the query", () =>
  expect(canonical("https://${code}.e-kreta.hu/ellenorzo/V3/Sajat/OrarendElemek?datumTol=x", "CsPS0/pala"))
    .toEqual({ group: "mobile", host: "school", path: "/ellenorzo/V3/Sajat/OrarendElemek", address: "confirmed" }));

test("a partial path is only assumed", () =>
  expect(canonical("sajat/Bankszamla", "hun0r/e-kreta-hun0r-2.0")).toMatchObject({ group: "mobile", address: "assumed" }));

test("a path without a host is assumed, even a full one", () =>
  expect(canonical("/ellenorzo/V3/Sajat/Ertekelesek", "x/y")).toEqual({
    group: "mobile", host: "school", path: "/ellenorzo/V3/Sajat/Ertekelesek", address: "assumed",
  }));

test("a prefix added by a rule makes the address assumed", () =>
  expect(canonical("https://${code}.e-kreta.hu/Sajat/Ertekelesek", "x/y")).toEqual({
    group: "mobile", host: "school", path: "/ellenorzo/v3/Sajat/Ertekelesek", address: "assumed",
  }));

test("a service host that is written in the text is confirmed", () =>
  expect(canonical("https://idp.e-kreta.hu/connect/token", "x/y")).toEqual({
    group: "idp", host: "idp.e-kreta.hu", path: "/connect/token", address: "confirmed",
  }));

test("the OAuth word nonce is not an endpoint", () => expect(canonical("nonce", "x/y")).toBeNull());
test("nonce is an endpoint as an address", () => expect(canonical("/nonce", "x/y")?.group).toBe("idp"));

test("tanulok paths belong to the teacher API only in teacher clients", () => {
  expect(canonical("/tanulok/ertekeles", "blazsmaster/kreta.js")?.group).toBe("teacher");
  expect(canonical("/tanulok/ertekeles", "Kreta-plus/Weboldal")?.group).toBe("teacher");
  expect(canonical("/tanulok/hazifeladatok", "haverfalat/webkreta")?.group).toBe("dkt-web");
});

test("kreta/alkalmazottak belongs to the eadmin API", () =>
  expect(canonical("/api/v1/kreta/alkalmazottak/lista", "x/y")?.group).toBe("eadmin"));

test("numbers and placeholders become {}", () =>
  expect(canonical("https://${code}.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek/${id}/12", "x/y")?.path)
    .toBe("/ellenorzo/V3/Sajat/Ertekelesek/{}/{}"));

test("things that are not endpoints give null", () => {
  expect(canonical("/naplo/v3", "x/y")).toBeNull();
  expect(canonical("/api/v1/kreta/…", "x/y")).toBeNull();
});

test("a legacy address keeps its whole prefix, with or without a scheme", () => {
  expect(canonical("eugyintezes.e-kreta.hu/integration-kretamobile-api/v1/kommunikacio/postaladaelemek/sajat", "x/y"))
    .toMatchObject({ group: "legacy", host: "eugyintezes.e-kreta.hu", path: "/integration-kretamobile-api/v1/kommunikacio/postaladaelemek/sajat", address: "confirmed" });
  expect(canonical("/integration-kretamobile-api/v1/kommunikacio/uzenetek/kuld", "x/y")).toMatchObject({ group: "legacy", address: "assumed" });
});

test("a legacy base with a variable builds the others and is no endpoint", () =>
  expect(canonical("/integration-kretamobile-api/v1/$endpoint", "x/y")).toBeNull());

test("a legacy mapi base with a variable is no endpoint", () =>
  expect(canonical("/mapi/api/v1/{}", "x/y")).toBeNull());

test("kreta/tanulok is the e-administration API", () =>
  expect(canonical("kreta/tanulok/osztalyok", "x/y")).toMatchObject({ group: "eadmin", path: "/api/v1/kreta/tanulok/osztalyok" }));

test("a bare /intezmenyek address is DKT", () => {
  expect(canonical("/intezmenyek/bff/url", "x/y")).toMatchObject({ group: "dkt-web", host: "kretadktapi-kk.e-kreta.hu", path: "/dktapi/intezmenyek/bff/url", address: "assumed" });
  expect(canonical("https://kretadktapi-kk.e-kreta.hu/dktapi/intezmenyek/bff/url", "x/y")).toMatchObject({ group: "dkt-web", host: "kretadktapi-kk.e-kreta.hu", address: "confirmed" });
  expect(canonical("/intezmenyek/munkaterek/tanulok", "x/y")).toMatchObject({ group: "dkt", host: "school", path: "/dktapi/intezmenyek/munkaterek/tanulok" });
  expect(canonical("/intezmenyek/munkaterek/toroltek/tanulok", "x/y")).toMatchObject({ group: "dkt-web", host: "kretadktapi.e-kreta.hu" });
  expect(canonical("https://{}.e-kreta.hu/dktapi/intezmenyek/munkaterek/tanulok", "x/y")).toMatchObject({ group: "dkt", host: "school", address: "confirmed" });
  expect(canonical("/intezmenyek/tanulok/hazifeladatok", "x/y")).toMatchObject({ group: "dkt-web", host: "kretadktapi.e-kreta.hu", path: "/dktapi/intezmenyek/tanulok/hazifeladatok" });
  expect(canonical("/intezmenyek/mobil/tanulok/orak", "x/y")?.group).toBe("dkt-mobil");
});

test("bare /intezmenyek addresses that belong elsewhere", () => {
  expect(canonical("/intezmenyek/kreta/publikus", "x/y")).toMatchObject({ group: "global", host: "kretaglobalapi.e-kreta.hu" });
  expect(canonical("Intezmenyek/Hetirendek/Orarendi", "x/y")).toMatchObject({ group: "mobile", path: "/ellenorzo/v3/sajat/Intezmenyek/Hetirendek/Orarendi" });
  expect(canonical("/intezmenyek/funkciojogosultsagok/sajat", "x/y")?.group).toBe("eadmin-web");
  expect(canonical("https://eugyintezes.e-kreta.hu/api/v1/intezmenyek/sajat/modulok", "x/y")?.group).toBe("eadmin");
});

test("OsztalyCsoport paths belong to the teacher API in teacher clients only", () => {
  expect(canonical("OsztalyCsoport/Tanulok/Ertekeles", "blazsmaster/kreta.js")).toMatchObject({ group: "teacher", path: "/naplo/V3/OsztalyCsoport/Tanulok/Ertekeles" });
  expect(canonical("OsztalyCsoport/Tanulok/Ertekeles", "x/y")).toBeNull();
});

test("a short host label or a host with a port in front of the path", () => {
  expect(canonical("idp/connect/authorize", "x/y")).toMatchObject({ group: "idp", host: "idp.e-kreta.hu", path: "/connect/authorize" });
  expect(canonical("eugyintezes/api/v1/rendszeruzenetek", "x/y")?.group).toBe("eadmin-web");
  expect(canonical("localhost:8765/api/v1/ugy/kerelmek", "x/y")).toMatchObject({ group: "eadmin", path: "/api/v1/ugy/kerelmek" });
});

test("a version without the service name and a typo in the scheme", () => {
  expect(canonical("/V3/Sajat/Ertekelesek/Atlagok/OsztalyAtlagok", "x/y")).toEqual({
    group: "mobile", host: "school", path: "/ellenorzo/v3/Sajat/Ertekelesek/Atlagok/OsztalyAtlagok", address: "assumed",
  });
  expect(canonical("https//idp.e-kreta.hu/connect/revocation", "x/y")).toMatchObject({ group: "idp", address: "confirmed" });
});

test("the login callback is an endpoint of its own", () => {
  expect(canonical("https://idp.e-kreta.hu/connect/authorize/callback?prompt=none", "x/y"))
    .toMatchObject({ group: "idp", path: "/connect/authorize/callback", address: "confirmed" });
  expect(canonical("https://idp.e-kreta.hu/connect/authorize?client_id=x", "x/y")).toMatchObject({ path: "/connect/authorize" });
});

test("temporary file uploads belong to the e-administration host", () => {
  expect(canonical("https://eugyintezes.e-kreta.hu/api/v1/ideiglenesfajlok", "x/y"))
    .toMatchObject({ group: "eadmin", host: "eugyintezes.e-kreta.hu", path: "/api/v1/ideiglenesfajlok" });
  expect(canonical("/ideiglenesfajlok", "x/y")).toMatchObject({ group: "eadmin", path: "/ideiglenesfajlok" });
  expect(canonical("https://eugyintezes.e-kreta.hu/ideiglenesfajlok", "x/y")).toMatchObject({ path: "/ideiglenesfajlok", address: "confirmed" });
  // no slash in front: the word is joined to an /api/v1 base (kreta-js, ellenorzo, naplo)
  expect(canonical("ideiglenesfajlok", "x/y")).toMatchObject({ path: "/api/v1/ideiglenesfajlok", address: "assumed" });
  expect(canonical("/api/v1/ideiglenesfajlok", "x/y")).toMatchObject({ path: "/api/v1/ideiglenesfajlok" });
});

test("school web pages: the notice board, logout and the printout downloads", () => {
  expect(canonical("/Intezmeny/Faliujsag/GetMoreEntries", "x/y")).toMatchObject({ group: "web", path: "/Intezmeny/Faliujsag/GetMoreEntries" });
  expect(canonical("/Intezmeny/Faliujsag", "x/y")?.group).toBe("web");
  expect(canonical("/Home/Logout", "x/y")?.group).toBe("web");
  expect(canonical("/Nyomtatvanyok/Nyomtatvanyok/TanuloiIndex", "x/y")?.group).toBe("web");
});
