import { afterAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { confidenceOf, loadDataset } from "@kreta-docs/schema";
import { checkList, runCheck, type Planned } from "../src/check.ts";
import type { RealIo } from "../src/run.ts";
import { blockNetwork, createFakeKreta, fakeTokenAnswer } from "./fake-kreta.ts";

const ds = loadDataset(join(import.meta.dir, "..", "..", "..", "data"));
const unblock = blockNetwork();
afterAll(unblock);
const RETURN = "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect";
const DAY = new Date("2026-11-11T10:00:00Z");
const byId = new Map(ds.endpoints.map((e) => [e.id, e]));
const planned = (named: string[] = []) => checkList(ds, named, DAY).filter((p): p is Planned => !("reason" in p));
const pathOf = (id: string) => byId.get(id)!.path.toLowerCase();

function io() {
  const fake = createFakeKreta();
  fake.setAnswer("/connect/token", 200, fakeTokenAnswer("teszt01", "t"));
  fake.setAnswer("/connect/revocation", 200, "");
  const printed: string[] = [];
  const files = new Map<string, string>();
  let loginUrl = "";
  const value: RealIo & { writeFile(name: string, text: string): void } = {
    dataset: ds,
    fetch: fake.fetch,
    now: () => DAY,
    sleep: async () => undefined,
    print: (line) => void printed.push(line),
    openBrowser: (url) => void (loginUrl = url),
    readLine: async () => `${RETURN}?code=KOD&state=${new URL(loginUrl).searchParams.get("state")}`,
    onExit: () => undefined,
    serve: () => {
      throw new Error("the check starts no server");
    },
    writeFile: (name, text) => void files.set(name, text),
  };
  return { value, fake, printed, files };
}

describe("the check list", () => {
  test("by default: multiple or verified GET reads with a field list, in mobile and eadmin", () => {
    const list = planned();
    expect(list.length).toBeGreaterThan(30);
    for (const p of list) {
      const e = byId.get(p.endpointId)!;
      expect(["mobile", "eadmin"]).toContain(e.group);
      expect(["multiple", "verified"]).toContain(confidenceOf(e, ds));
      const op = e.operations.find((o) => o.method === "GET")!;
      expect(op.effect).toBe("read");
      expect(op.response).toBeDefined();
    }
  });

  test("chained requests come after their source, and dates are the week of the day", () => {
    const list = planned();
    const at = (path: string) => list.findIndex((p) => pathOf(p.endpointId) === path);
    for (const [after, before] of [
      ["/ellenorzo/v3/sajat/fogadoorak/{}", "/ellenorzo/v3/sajat/fogadoorak"],
      ["/ellenorzo/v3/sajat/hazifeladatok/{}", "/ellenorzo/v3/sajat/hazifeladatok"],
      ["/ellenorzo/v3/sajat/orarendelem", "/ellenorzo/v3/sajat/orarendelemek"],
      ["/ellenorzo/v3/sajat/ertekelesek/atlagok/osztalyatlagok", "/ellenorzo/v3/sajat/ertekelesek/atlagok/tantargyiatlagok"],
    ] as const) {
      const normalized = (p: string) => p.replace(/\{[^}]*\}/g, "{}");
      const ia = list.findIndex((p) => normalized(pathOf(p.endpointId)) === after);
      expect(ia).toBeGreaterThan(at(before));
      expect(at(before)).toBeGreaterThanOrEqual(0);
    }
    const grades = list.find((p) => pathOf(p.endpointId) === "/ellenorzo/v3/sajat/ertekelesek")!;
    expect(grades.query).toEqual({ datumTol: "2026-11-09", datumIg: "2026-11-15" });
  });

  test("single endpoints only when named, old ones never", () => {
    const single = ds.endpoints.find((e) => e.group === "dkt-mobil" && e.operations.some((o) => o.method === "GET" && o.effect === "read" && o.response) && confidenceOf(e, ds) === "single");
    if (single) {
      expect(planned().some((p) => p.endpointId === single.id)).toBe(false);
      expect(planned([single.id]).some((p) => p.endpointId === single.id)).toBe(true);
    }
    const old = ds.endpoints.find((e) => confidenceOf(e, ds) === "old");
    if (old) expect(planned([old.id]).some((p) => p.endpointId === old.id)).toBe(false);
    const skipped = checkList(ds, [], DAY).filter((p) => "reason" in p);
    expect(skipped.some((p) => "reason" in p && p.reason === "egy forrás")).toBe(true);
  });
});

describe("the check run", () => {
  test("the report and the output hold no value, key, count, token or school code", async () => {
    const t = io();
    const item = (n: number) => ({ Uid: `SENTINEL-VALUE-${n}`, Nev: `SENTINEL-VALUE-${n + 1}`, Szam: 7777777, UjMezo: `SENTINEL-VALUE-${n + 2}` });
    const first: Record<string, unknown> = item(0);
    for (let k = 0; k < 8; k++) first[`SENTINEL-KEY-${k}`] = `SENTINEL-VALUE-${k}`;
    t.fake.setDefault(200, [first, ...Array.from({ length: 1012 }, (_, i) => item(i * 3 + 10))]);
    expect(await runCheck([], t.value)).toBe(0);
    const [name, report] = [...t.files][0]!;
    expect(name).toBe("kreta-ellenorzes-2026-11-11.json");
    const all = `${report}\n${t.printed.join("\n")}`;
    for (const secret of ["SENTINEL", "7777777", "1013", "1012", "teszt01", "KOD", "refresh-t", fakeTokenAnswer("teszt01", "t").access_token.slice(0, 30)])
      expect(all).not.toContain(secret);
    expect(report).toContain("UjMezo");
    expect(report).toContain("5+ ismeretlen kulcs");
    expect(report).not.toMatch(/\[\d/);
    const parsed = JSON.parse(report) as { tool: string; day: string; results: { outcome: string }[] };
    expect(parsed.tool).toBe("kreta-docs real:check");
    expect(parsed.day).toBe("2026-11-11");
    expect(parsed.results.some((r) => r.outcome === "differs")).toBe(true);
    expect(t.fake.requests.filter((r) => r.url.endsWith("/connect/revocation"))).toHaveLength(2);
  });

  test("an empty source skips its chained request, a 400 is not-checked, a 401 ends the run and still logs out", async () => {
    const t = io();
    t.fake.setDefault(200, []);
    const firstCalled = planned()[0]!;
    t.fake.setAnswer(byId.get(firstCalled.endpointId)!.path, 400, "");
    const second = planned()[2]!;
    t.fake.setAnswer(byId.get(second.endpointId)!.path, 401, "");
    expect(await runCheck([], t.value)).toBe(1);
    const report = JSON.parse([...t.files.values()][0]!) as { results: { endpoint: string; outcome: string; reason?: string }[] };
    expect(report.results.find((r) => r.endpoint === firstCalled.endpointId)).toMatchObject({ outcome: "not-checked", reason: "a Kréta elutasította (400)" });
    expect(report.results.filter((r) => r.reason === "a futás leállt").length).toBeGreaterThan(0);
    expect(report.results.find((r) => r.endpoint === second.endpointId)?.outcome).toBe("not-checked");
    expect(t.fake.requests.filter((r) => r.url.endsWith("/connect/revocation"))).toHaveLength(2);

    const e = io();
    e.fake.setDefault(200, []);
    expect(await runCheck([], e.value)).toBe(0);
    const results = (JSON.parse([...e.files.values()][0]!) as { results: { endpoint: string; outcome: string; reason?: string }[] }).results;
    const chained = results.find((r) => pathOf(r.endpoint).replace(/\{[^}]*\}/g, "{}") === "/ellenorzo/v3/sajat/hazifeladatok/{}");
    expect(chained).toMatchObject({ outcome: "skipped", reason: "üres a forrás válasza" });
    // an empty list matches any description, so it is never counted as a match
    expect(results.some((r) => r.outcome === "match")).toBe(false);
    expect(results.filter((r) => r.outcome === "empty").length).toBeGreaterThan(0);
    expect(e.printed.join("\n")).toMatch(/üres lista: [1-9]/);
  });

  test("--egy-forras takes in every endpoint known from one source", async () => {
    const t = io();
    t.fake.setDefault(200, []);
    expect(await runCheck(["--egy-forras"], t.value)).toBe(0);
    const results = (JSON.parse([...t.files.values()][0]!) as { results: { reason?: string }[] }).results;
    expect(results.some((r) => r.reason === "egy forrás")).toBe(false);
  });

  test("an unknown option prints the usage", async () => {
    const t = io();
    expect(await runCheck(["--x"], t.value)).toBe(1);
    expect(t.printed.join("\n")).toContain("Használat: bun run real:check");
  });
});
