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
