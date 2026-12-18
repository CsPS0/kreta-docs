import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { Validator } from "@seriousme/openapi-schema-validator";
import { loadDataset, toOpenApi, type Dataset, type Operation } from "../src/index.ts";
import { app, dataset, endpoint, fieldList, source, usage } from "./helpers.ts";

type Json = Record<string, any>;

const op = (over: Partial<Operation> = {}): Operation => ({ method: "GET", effect: "read", params: [], errors: [], ...over });
const output = (over: Partial<Dataset>): Json => JSON.parse(JSON.stringify(toOpenApi(dataset(over))));
const METHODS = ["get", "post", "put", "patch", "delete"];
const operationsOf = (doc: Json): { path: string; item: Json; method: string; op: Json }[] =>
  Object.entries<Json>(doc.paths).flatMap(([path, item]) =>
    METHODS.filter((m) => item[m]).map((method) => ({ path, item, method, op: item[method] })));

async function problemsOf(doc: Json): Promise<string[]> {
  const { valid, errors } = await new Validator().validate(structuredClone(doc));
  const problems = valid ? [] : [JSON.stringify(errors)];
  // What the official schema cannot say: blanks and their parameters belong together, and ids are unique.
  const ids = new Set<string>();
  const templates = new Set<string>();
  for (const path of Object.keys(doc.paths)) {
    const template = path.replace(/\{[^}]*\}/g, "{}");
    if (templates.has(template)) problems.push(`${path}: same template twice`);
    templates.add(template);
  }
  for (const { path, op } of operationsOf(doc)) {
    const blanks = (path.match(/(?<=\{)[^}]*(?=\})/g) ?? []).sort();
    const declared = (op.parameters ?? []).filter((p: Json) => p.in === "path").map((p: Json) => p.name).sort();
    if (blanks.join() !== declared.join()) problems.push(`${path}: blanks ${blanks} but parameters ${declared}`);
    if (ids.has(op.operationId)) problems.push(`${op.operationId}: used twice`);
    ids.add(op.operationId);
  }
  return problems;
}

describe("the real data", () => {
  const ds = loadDataset(join(import.meta.dir, "..", "..", "..", "data"));
  const doc = JSON.parse(JSON.stringify(toOpenApi(ds))) as Json;

  test("gives valid OpenAPI 3.1", async () => {
    expect(doc.openapi).toStartWith("3.1.");
    expect(await problemsOf(doc)).toEqual([]);
  });

  test("the validator used here refuses a broken document", async () => {
    expect(await problemsOf({ ...doc, info: {} })).not.toEqual([]);
    expect(await problemsOf({ ...doc, paths: { "/a/{id}": { get: { operationId: "a" } } } })).not.toEqual([]);
  });

  test("holds every operation with a known method, and no other", () => {
    const known = ds.endpoints.flatMap((e) => e.operations.filter((o) => o.method !== "unknown"));
    expect(operationsOf(doc)).toHaveLength(known.length);
  });

  test("no operation has a parameter that OpenAPI ignores", () => {
    const names = operationsOf(doc).flatMap(({ op }) => (op.parameters ?? []).filter((p: Json) => p.in === "header").map((p: Json) => p.name.toLowerCase()));
    for (const name of ["accept", "authorization", "content-type"]) expect(names).not.toContain(name);
  });

  test("no parameter is the name of a field list", () => {
    const lists = new Set(ds.fields.map((list) => list.name));
    const params = operationsOf(doc).flatMap(({ op }) => (op.parameters ?? []) as Json[]);
    expect(params.filter((p) => lists.has(p.name))).toEqual([]);
    expect(params.filter((p) => p.name === "pageSize").length).toBeGreaterThanOrEqual(28);
  });

  test("the token request is a form", () => {
    expect(Object.keys(doc.paths["/connect/token"].post.requestBody.content)).toEqual(["application/x-www-form-urlencoded"]);
  });

  test("each operation says how sure it is, what it does and who has it", () => {
    for (const { op } of operationsOf(doc)) {
      expect(["verified", "multiple", "single", "old"]).toContain(op["x-confidence"]);
      expect(["read", "write", "unknown"]).toContain(op["x-effect"]);
      expect(op["x-sources"].apps.length + op["x-sources"].docs.length).toBeGreaterThan(0);
    }
  });
});

test("an unknown method is left out, and the description says how many and why", () => {
  const doc = output({ endpoints: [
    endpoint({ id: "mobile/a", path: "/a", operations: [op({ method: "unknown" })] }),
    endpoint({ id: "mobile/b", path: "/b", operations: [op(), op({ method: "unknown" })] }),
  ] });
  expect(Object.keys(doc.paths)).toEqual(["/b"]);
  expect(operationsOf(doc).map((o) => o.method)).toEqual(["get"]);
  expect(doc.info.description).toContain("2 művelet");
  expect(doc.info.description).toContain("nem ismert a módszere");
  expect(output({}).info.description).not.toContain("0 művelet");
});

test("an assumed address stays in, is marked, and brings its note", () => {
  const doc = output({ endpoints: [
    endpoint({ path: "/a", address: "assumed", addressNote: "A gép neve nem biztos.", summary: "Lista.", operations: [op()] }),
    endpoint({ id: "mobile/b", path: "/b", operations: [op()] }),
  ] });
  expect(doc.paths["/a"].get["x-address"]).toBe("assumed");
  expect(doc.paths["/a"].get.description).toContain("Lista.");
  expect(doc.paths["/a"].get.description).toContain("A gép neve nem biztos.");
  expect(doc.paths["/b"].get).not.toHaveProperty("x-address");
});

test("x-confidence is the confidence of the endpoint, x-sources are its apps and docs", () => {
  const doc = output({
    apps: [app("folio", "folio"), app("radir", "radir")], sources: [source("nzx", "nzx")],
    endpoints: [
      endpoint({ operations: [op({ effect: "write" })], usage: [usage("folio"), usage("radir")], sources: ["nzx"] }),
      endpoint({ id: "mobile/b", path: "/b", operations: [op()], usage: [usage("folio")] }),
    ],
  });
  expect(doc.paths["/a"].get).toMatchObject({
    "x-confidence": "multiple", "x-effect": "write", "x-sources": { apps: ["folio", "radir"], docs: ["nzx"] },
  });
  expect(doc.paths["/b"].get["x-confidence"]).toBe("single");
});

test("the school is a variable of the server, other hosts stand with their path", () => {
  const doc = output({ endpoints: [
    endpoint({ path: "/a", host: "school", operations: [op()] }),
    endpoint({ id: "idp/b", path: "/b", host: "idp.e-kreta.hu", operations: [op()] }),
  ] });
  expect(doc.servers).toEqual([expect.objectContaining({ url: "https://{iskola}.e-kreta.hu" })]);
  expect(doc.servers[0].variables.iskola.default).toBeString();
  expect(doc.paths["/a"].get).not.toHaveProperty("servers");
  expect(doc.paths["/b"].get.servers).toEqual([{ url: "https://idp.e-kreta.hu" }]);
});

test("equal paths on two hosts never overwrite each other", async () => {
  const doc = output({ endpoints: [
    endpoint({ id: "mobile/a", path: "/x/{}", host: "a.test", operations: [op()] }),
    endpoint({ id: "mobile/b", path: "/x/{id}", host: "b.test", operations: [op({ method: "POST" })] }),
  ], });
  expect(Object.keys(doc.paths)).toHaveLength(1);
  expect(operationsOf(doc).map((o) => o.op.servers[0].url)).toEqual(["https://a.test", "https://b.test"]);
  expect(await problemsOf({ ...doc })).toEqual([]);

  const clash = { endpoints: ["a", "b"].map((h) => endpoint({ id: `mobile/${h}`, path: "/x", host: `${h}.test`, operations: [op()] })) };
  expect(() => output(clash)).toThrow("mobile/b");
});

test("a parameter that has the name of a field list stands for the fields of that list", () => {
  const param = (name: string, note: string) => ({ name, in: "query" as const, required: "unknown" as const, note });
  const doc = output({
    fields: [fieldList("Racs", [{ name: "page", type: "integer?", note: "A lap sorszáma." }, { name: "data", type: "string?" }], {})],
    endpoints: [endpoint({ operations: [op({ params: [param("Racs", "Lásd a listát."), param("data", "A tanuló azonosítója.")] })] })],
  });
  const unsure = "Nem ismert, hogy kötelező-e.";
  expect(doc.paths["/a"].get.parameters).toEqual([
    { name: "page", in: "query", description: `A lap sorszáma. ${unsure}`, schema: { type: "integer" } },
    { name: "data", in: "query", description: `A tanuló azonosítója. ${unsure}`, schema: {} },
  ]);
});

test("nameless blanks get names, and every blank is a required path parameter", async () => {
  const param = (name: string) => ({ name, in: "path" as const, required: "unknown" as const, note: "Az óra." });
  const doc = output({ endpoints: [
    endpoint({ path: "/a/{}/b/{}", operations: [op({ params: [param("ora")] })] }),
  ] });
  expect(Object.keys(doc.paths)).toEqual(["/a/{ora}/b/{id2}"]);
  expect(doc.paths["/a/{ora}/b/{id2}"].get.parameters).toEqual([
    { name: "ora", in: "path", required: true, description: "Az óra.", schema: {} },
    { name: "id2", in: "path", required: true, schema: {} },
  ]);
  expect(await problemsOf(doc)).toEqual([]);
});

test("whether a parameter is required is said only where it is known", () => {
  const doc = output({ endpoints: [endpoint({ operations: [op({ params: [
    { name: "kell", in: "query", required: true },
    { name: "nem-kell", in: "query", required: false },
    { name: "ki-tudja", in: "header", required: "unknown", note: "Dátum." },
  ] })] })] });
  const [needed, optional, unknown] = doc.paths["/a"].get.parameters;
  expect(needed.required).toBe(true);
  expect(optional.required).toBe(false);
  expect(unknown).not.toHaveProperty("required");
  expect(unknown.description).toBe("Dátum. Nem ismert, hogy kötelező-e.");
});

test("body parameters become a request body, with the content type where it is known", () => {
  const body = { name: "nev", in: "body" as const, required: true, note: "Név." };
  const header = (note: string) => ({ name: "Content-Type", in: "header" as const, required: "unknown" as const, note });
  const of = (...params: Operation["params"]) =>
    output({ endpoints: [endpoint({ operations: [op({ method: "POST", params })] })] }).paths["/a"].post;

  expect(of(body)).not.toHaveProperty("parameters");
  expect(of(body).requestBody.content).toEqual({
    "*/*": { schema: { type: "object", properties: { nev: { description: "Név." } }, required: ["nev"] } },
  });
  expect(Object.keys(of(body, header("application/json; charset=UTF-8, űrlap is lehet")).requestBody.content)).toEqual(["application/json"]);
  expect(of(body, header("application/json"))).not.toHaveProperty("parameters");
  expect(Object.keys(of(body, header("application/json.")).requestBody.content)).toEqual(["application/json"]);
  expect(Object.keys(of(header("Üres törzzsel és/vagy anélkül (application/x-www-form-urlencoded).")).requestBody.content))
    .toEqual(["application/x-www-form-urlencoded"]);
  // A name in brackets describes the whole body, it is not a field.
  const whole = of({ name: "(törzs)", in: "body", required: "unknown", note: "Üres űrlap." }).requestBody;
  expect(whole.description).toContain("Üres űrlap.");
  expect(whole.content["*/*"].schema).not.toHaveProperty("properties");
});

test("the token and the apiKey header are security schemes, offered everywhere and demanded nowhere", () => {
  const header = { name: "Authorization", in: "header" as const, required: "unknown" as const, note: "Csak az egyik módban küldik." };
  const doc = output({ endpoints: [endpoint({ summary: "Lista.", operations: [op({ params: [header] })] })] });
  expect(doc.components.securitySchemes.token).toMatchObject({ type: "http", scheme: "bearer" });
  expect(doc.components.securitySchemes.apiKey).toMatchObject({ type: "apiKey", in: "header", name: "apiKey" });
  expect(doc.security).toEqual([{}, { token: [] }, { token: [], apiKey: [] }]);
  expect(doc.info.description).toContain("Authorization: Bearer");
  // OpenAPI ignores a parameter of this name, so what the data says about it stands in the description.
  expect(doc.paths["/a"].get).not.toHaveProperty("parameters");
  expect(doc.paths["/a"].get.description).toBe("Lista.\n\nAuthorization: Csak az egyik módban küldik.");
});

test("field lists become schemas, and answers point to them", async () => {
  const doc = output({
    fields: [
      fieldList("Jegy", [
        { name: "Ertek", type: "integer?", note: "A jegy." }, { name: "Datum", type: "datetime" },
        { name: "Tanar", type: "Tanar" }, { name: "Mas", type: "unknown" }, { name: "Cimkek", type: "string[]?" },
      ], { Ertek: 5, Datum: "2026-11-09", Tanar: { Nev: "Minta Márta" }, Mas: 1 }),
      fieldList("Tanar", [{ name: "Nev", type: "string" }], { Nev: "Minta Márta" }),
    ],
    endpoints: [
      endpoint({ operations: [op({ response: "Jegy[]", responseNote: "A lista lehet üres.", errors: ["500: hiányzó dátum"] })] }),
      endpoint({ id: "mobile/b", path: "/b", operations: [op({ response: "Tanar" })] }),
      endpoint({ id: "mobile/c", path: "/c", operations: [op()] }),
    ],
  });
  // Which fields an answer always has is not known, so none is said to be required.
  expect(doc.components.schemas.Jegy).toEqual({
    type: "object",
    properties: {
      Ertek: { type: ["integer", "null"], description: "A jegy." },
      Datum: { type: "string", description: "Időpont, ISO 8601 szerint." },
      Tanar: { $ref: "#/components/schemas/Tanar" },
      Mas: {},
      Cimkek: { type: ["array", "null"], items: { type: "string" } },
    },
    examples: [{ Ertek: 5, Datum: "2026-11-09", Tanar: { Nev: "Minta Márta" }, Mas: 1 }],
  });
  const answer = doc.paths["/a"].get.responses.default;
  expect(answer.content["application/json"].schema).toEqual({ type: "array", items: { $ref: "#/components/schemas/Jegy" } });
  expect(answer.description).toContain("A lista lehet üres.");
  expect(answer.description).toContain("500: hiányzó dátum");
  expect(doc.paths["/b"].get.responses.default.content["application/json"].schema).toEqual({ $ref: "#/components/schemas/Tanar" });
  expect(doc.paths["/c"].get.responses.default).toEqual({ description: "A válasz nem ismert." });
  expect(await problemsOf(doc)).toEqual([]);
});
