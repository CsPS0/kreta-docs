import { describe, expect, test } from "bun:test";
import { breakable, namedPath, shownHost, splitPath } from "@/lib/address";
import { operation } from "./fixture";

describe("splitPath", () => {
  test.each([
    ["/ellenorzo/v3/sajat/Ertekelesek", "/ellenorzo/v3/sajat", "/Ertekelesek"],
    ["/ellenorzo/V3/Sajat/Ora/{}", "/ellenorzo/V3/Sajat", "/Ora/{}"],
    ["/ellenorzo/v3/TargyiEszkoz/IsEszkoz", "/ellenorzo/v3", "/TargyiEszkoz/IsEszkoz"],
    ["/naplo/V3/Orarend/Elem", "/naplo/V3", "/Orarend/Elem"],
    ["/dktapi/mobil/intezmenyek/tanulok/orak", "/dktapi/mobil/intezmenyek", "/tanulok/orak"],
    ["/dktapi/intezmenyek/tanulok/orak", "/dktapi/intezmenyek", "/tanulok/orak"],
    ["/integration-kretamobile-api/v1/kommunikacio/x", "/integration-kretamobile-api/v1", "/kommunikacio/x"],
    ["/api/v1/ugy/{}", "/api/v1", "/ugy/{}"],
    ["/api/TanuloApi/GetTanulo", "/api", "/TanuloApi/GetTanulo"],
    ["/connect/token", "/connect", "/token"],
    ["/configuration/ConfigurationDescriptor.json", "/configuration", "/ConfigurationDescriptor.json"],
  ])("%s", (path, base, own) => expect(splitPath(path)).toEqual({ base, own }));

  test("a path without a known beginning is all its own", () => {
    expect(splitPath("/nonce")).toEqual({ base: "", own: "/nonce" });
    expect(splitPath("/instituteSelector/{}")).toEqual({ base: "", own: "/instituteSelector/{}" });
  });

  test("the endpoint's own part is never empty", () => {
    expect(splitPath("/ellenorzo/v3/sajat")).toEqual({ base: "/ellenorzo/v3", own: "/sajat" });
    expect(splitPath("/api")).toEqual({ base: "", own: "/api" });
  });

  test("a longer word is not mistaken for a known beginning", () =>
    expect(splitPath("/apidocs/lista").base).toBe(""));
});

describe("shownHost", () => {
  test("a school's host has a blank for the school", () => expect(shownHost("school")).toBe("{iskola}.e-kreta.hu"));
  test("a shared host stays as it is", () => expect(shownHost("idp.e-kreta.hu")).toBe("idp.e-kreta.hu"));
});

describe("breakable", () => {
  const texts = (address: string) => breakable(address).map((piece) => piece.map((run) => run.text).join(""));

  test("breaks after a slash", () =>
    expect(texts("/connect/authorize")).toEqual(["/", "connect/", "authorize"]));
  test("breaks after a dot, not at a hyphen", () =>
    expect(texts("intezmenykereso.e-kreta.hu")).toEqual(["intezmenykereso.", "e-kreta.", "hu"]));
  test("breaks before a capital letter, not inside a run of capitals", () =>
    expect(texts("/GetTanuloByAPI/OKTAzonosito2Lista")).toEqual(
      ["/", "Get", "Tanulo", "By", "API/", "OKTAzonosito2", "Lista"]));
  test("marks the blanks", () =>
    expect(breakable("beadasok/{}/fajlok")).toEqual([
      [{ text: "beadasok/", blank: false }],
      [{ text: "{}", blank: true }, { text: "/", blank: false }],
      [{ text: "fajlok", blank: false }],
    ]));
  test("a named blank stays whole, whatever its name has in it", () => {
    expect(breakable("/tanulok/{tanuloId}/orak")).toEqual([
      [{ text: "/", blank: false }],
      [{ text: "tanulok/", blank: false }],
      [{ text: "tanuloId", blank: true }, { text: "/", blank: false }],
      [{ text: "orak", blank: false }],
    ]);
    expect(breakable("{a/b.C}Elem")).toEqual([[{ text: "a/b.C", blank: true }], [{ text: "Elem", blank: false }]]);
  });
  test("a named blank shows its name", () =>
    expect(breakable("{iskola}.e-kreta.hu")[0]).toEqual([
      { text: "iskola", blank: true }, { text: ".", blank: false },
    ]));
});

describe("namedPath", () => {
  const inPath = (...names: string[]) => names.map((name) => ({ name, in: "path", required: true }) as const);
  const named = (...params: ReturnType<typeof inPath>[]) =>
    namedPath({ path: "/api/{}/fajlok/{}", operations: params.map((p) => ({ ...operation("GET", "read"), params: p })) });

  test("fills the blanks in order", () => {
    expect(named(inPath("beadas", "fajl"))).toBe("/api/{beadas}/fajlok/{fajl}");
    expect(named(inPath("a", "b"), inPath("a", "b"))).toBe("/api/{a}/fajlok/{b}");
  });
  test("leaves them empty where the names are missing or the methods differ", () => {
    for (const path of [named(), named(inPath("a")), named(inPath("a", "b", "c")), named(inPath("a", "b"), inPath("a", "c"))])
      expect(path).toBe("/api/{}/fajlok/{}");
  });
});
