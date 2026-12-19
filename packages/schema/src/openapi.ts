import { confidenceOf } from "./confidence.ts";
import type { Dataset, Endpoint, FieldList, Operation, Param } from "./types.ts";

type Json = Record<string, unknown>;

const SCHOOL_SERVER = {
  url: "https://{iskola}.e-kreta.hu",
  description: "Az iskola saját címe",
  variables: { iskola: { default: "iskola", description: "Az intézmény kódja, a cím első része." } },
};

const BLANK = /\{[^}]*\}/g;
/** A media type anywhere in a sentence, without the full stop after it. */
const CONTENT_TYPE = /\b(?:application|audio|image|multipart|text|video)\/[a-z0-9.+-]*[a-z0-9]/i;
/** OpenAPI has its own places for these headers and ignores them as parameters. */
const OWN_PLACE = ["content-type", "accept", "authorization"];
const isHeader = (p: Param, name: string) => p.in === "header" && p.name.toLowerCase() === name;
/** A name in brackets, such as "(törzs)", describes the whole body and is not a field. */
const isWholeBody = (p: Param) => /^\(.*\)$/.test(p.name);

/** Drops the keys without a value, so the result is plain JSON. */
const compact = (o: Json): Json => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const paragraphs = (...parts: (string | undefined)[]) => parts.filter(Boolean).join("\n\n") || undefined;

function schemaOf(type: string): Json {
  const optional = type.endsWith("?");
  const required = optional ? type.slice(0, -1) : type;
  if (required.endsWith("[]")) return { type: optional ? ["array", "null"] : "array", items: schemaOf(required.slice(0, -2)) };
  switch (required) {
    case "unknown": return {};
    case "datetime": return { type: optional ? ["string", "null"] : "string", description: "Időpont, ISO 8601 szerint." };
    case "string": case "integer": case "number": case "boolean":
      return { type: optional ? [required, "null"] : required };
  }
  const ref = { $ref: `#/components/schemas/${required}` };
  return optional ? { anyOf: [ref, { type: "null" }] } : ref;
}

/** Nobody has seen enough answers to say which fields are always there, so no field is called required. */
const fieldListSchema = ({ fields, sample }: FieldList): Json => ({
  type: "object",
  properties: Object.fromEntries(fields.map(({ name, type, note }) =>
    [name, note === undefined ? schemaOf(type) : { ...schemaOf(type), description: note }])),
  examples: [sample],
});

/** The names of the blanks in a path, in order. A blank without a name takes it from the parameters. */
function blankNames(e: Endpoint): string[] {
  const params = e.operations.flatMap((o) => o.params.filter((p) => p.in === "path").map((p) => p.name));
  const names: string[] = [];
  for (const [i, blank] of (e.path.match(BLANK) ?? []).entries()) {
    const wanted = blank.slice(1, -1) || [...new Set(params)][i] || "id";
    let name = wanted;
    for (let n = 2; names.includes(name); n++) name = `${wanted}${n}`;
    names.push(name);
  }
  // "id" after "ora" is the second blank, and the data calls that one "id2".
  return names.map((name, i) => (name === "id" && i > 0 ? `id${i + 1}` : name));
}

/** `type` is known only of a parameter that comes from a field list. */
type ShownParam = Param & { type?: string };

/**
 * A parameter that has the name of a field list, such as WebRacsKerdes, is no parameter itself: the fields of that
 * list stand in its place. One that the operation describes itself wins over the field of the same name.
 */
function withoutLists(op: Operation, { fields }: Dataset): ShownParam[] {
  const listOf = (p: Param) => fields.find((list) => list.name === p.name);
  const own = new Set(op.params.map((p) => `${p.in} ${p.name}`));
  return op.params.flatMap((p): ShownParam[] =>
    listOf(p)?.fields
      .filter(({ name }) => !own.has(`${p.in} ${name}`))
      .map(({ name, type, note }) => ({ name, in: p.in, required: p.required, note, type: type.replace(/\?$/, "") })) ?? [p]);
}

const parameter = (p: ShownParam): Json => compact({
  name: p.name,
  in: p.in,
  required: p.required === "unknown" ? undefined : p.required,
  description: [p.note, p.required === "unknown" && "Nem ismert, hogy kötelező-e."].filter(Boolean).join(" ") || undefined,
  schema: p.type === undefined ? {} : schemaOf(p.type),
});

function parametersOf(op: Operation, blanks: string[]): Json[] | undefined {
  const inPath = op.params.filter((p) => p.in === "path");
  const path = blanks.map((name, i) =>
    compact({ name, in: "path", required: true, description: inPath[i]?.note, schema: {} }));
  const rest = op.params.filter((p) =>
    (p.in === "query" || p.in === "header") && !OWN_PLACE.some((name) => isHeader(p, name)));
  const all = [...path, ...rest.map(parameter)];
  return all.length > 0 ? all : undefined;
}

function requestBodyOf(op: Operation): Json | undefined {
  const body = op.params.filter((p) => p.in === "body");
  const type = op.params.find((p) => isHeader(p, "content-type"))?.note;
  if (body.length === 0 && type === undefined) return undefined;
  const fields = body.filter((p) => !isWholeBody(p));
  const needed = fields.filter((p) => p.required === true).map((p) => p.name);
  const schema = compact({
    type: "object",
    properties: fields.length > 0
      ? Object.fromEntries(fields.map((p) => [p.name, compact({ description: parameter(p).description })]))
      : undefined,
    required: needed.length > 0 ? needed : undefined,
  });
  return compact({
    description: paragraphs(
      ...body.filter(isWholeBody).map((p) => p.note),
      type === undefined ? "A törzs formátuma nincs az adatok között." : `Content-Type: ${type}`,
    ),
    content: { [CONTENT_TYPE.exec(type ?? "")?.[0] ?? "*/*"]: { schema } },
  });
}

function answerOf(op: Operation): Json {
  const description = paragraphs(
    op.responseNote ?? (op.response === undefined ? "A válasz nem ismert." : "A válasz mezői a forrásokból gyűjtve."),
    op.errors.length > 0 ? `Hibák:\n${op.errors.map((e) => `- ${e}`).join("\n")}` : undefined,
  );
  return compact({
    description,
    content: op.response === undefined ? undefined : { "application/json": { schema: schemaOf(op.response) } },
  });
}

function operationOf(e: Endpoint, op: Operation, blanks: string[], ds: Dataset): Json {
  const confidence = confidenceOf(e, ds);
  const token = op.params.find((p) => isHeader(p, "authorization"))?.note;
  return compact({
    operationId: `${op.method.toLowerCase()}-${e.id.replaceAll("/", "-")}`,
    tags: [e.group],
    summary: e.title,
    description: paragraphs(
      e.summary,
      e.address === "assumed" ? `A cím nincs megerősítve. ${e.addressNote ?? ""}`.trim() : undefined,
      ...e.quirks,
      token && `Authorization: ${token}`,
    ),
    deprecated: confidence === "old" ? true : undefined,
    servers: e.host === "school" ? undefined : [{ url: `https://${e.host}` }],
    parameters: parametersOf(op, blanks),
    requestBody: requestBodyOf(op),
    // The status code is rarely known, so the one answer stands under "default".
    responses: { default: answerOf(op) },
    "x-confidence": confidence,
    "x-effect": op.effect,
    "x-address": e.address === "assumed" ? "assumed" : undefined,
    "x-sources": { apps: [...new Set(e.usage.map((u) => u.app))], docs: e.sources },
  });
}

const infoText = (leftOut: number) => paragraphs(
  "Nem hivatalos leírás, nyilvános projektek kódjából és leírásokból összegyűjtve. Nincs kapcsolatban a KRÉTA üzemeltetőivel.",
  "A Mobile API hívásaihoz hozzáférési token kell (Authorization: Bearer). Hogy egy adott művelet kéri-e, azt az adatok nem mindig mondják meg.",
  leftOut > 0 ? `Kimaradt ${leftOut} művelet, mert nem ismert a módszere, OpenAPI-fájlban pedig módszer nélkül nem írható le művelet.` : undefined,
  [
    "Saját mezők minden műveletnél:",
    "- x-confidence: mennyire megbízható a cím (verified: valódi fiókkal ellenőrzött, multiple: legalább két független forrás, single: egyetlen független forrás, old: csak régi leírás vagy már nem működő alkalmazás, illetve a régi API olyan címe, amelyet ma működő projekt nem hív).",
    "- x-effect: read, ha a kérés csak olvas, write, ha változtat is valamit, unknown, ha nem ismert.",
    "- x-address: assumed, ha a cím nincs megerősítve.",
    "- x-sources: a projektek (apps) és leírások (docs), amelyekben a cím szerepel, bármelyik módszerrel.",
  ].join("\n"),
  "A minták kitalált adatok.",
);

/** The whole dataset as one OpenAPI 3.1 document. Operations without a known method cannot be written down in it. */
export function toOpenApi(ds: Dataset): object {
  const paths: Record<string, Json> = {};
  const known = new Map<string, { path: string; blanks: string[] }>();
  let leftOut = 0;

  for (const e of ds.endpoints) {
    for (const op of e.operations) {
      if (op.method === "unknown") {
        leftOut++;
        continue;
      }
      // Two paths that differ only in the names of their blanks are the same path in OpenAPI.
      const template = e.path.replace(BLANK, "{}");
      let shown = known.get(template);
      if (!shown) {
        const blanks = blankNames(e);
        let i = 0;
        shown = { path: e.path.replace(BLANK, () => `{${blanks[i++]}}`), blanks };
        known.set(template, shown);
      }
      const item = (paths[shown.path] ??= {});
      const method = op.method.toLowerCase();
      if (item[method]) throw new Error(`${e.id}: ${op.method} ${shown.path} is already in the OpenAPI file, from another host`);
      item[method] = operationOf(e, { ...op, params: withoutLists(op, ds) }, shown.blanks, ds);
    }
  }

  return {
    openapi: "3.1.1",
    info: {
      title: "kreta-docs",
      description: infoText(leftOut),
      license: { name: "MIT", identifier: "MIT" },
      // The day the newest source was read: the content has no version of its own.
      version: ds.sources.map((s) => s.readOn).sort().at(-1) ?? "0",
    },
    servers: [SCHOOL_SERVER],
    // With or without the token: which operation needs it is not in the data.
    security: [{}, { token: [] }, { token: [], apiKey: [] }],
    paths,
    components: {
      schemas: Object.fromEntries(ds.fields.map((f) => [f.name, fieldListSchema(f)])),
      securitySchemes: {
        token: { type: "http", scheme: "bearer", description: "Hozzáférési token. A /connect/token címen lehet kérni." },
        apiKey: {
          type: "apiKey",
          in: "header",
          name: "apiKey",
          description: "A Mobile API kliensei a token mellett küldik. Minden kliensben ugyanaz a kulcs; az értéke itt nem szerepel. Hogy a Kréta megköveteli-e, nem biztos: a Tinta kódja szerint egy 2026. október 31-i próbán nélküle is válaszolt.",
        },
      },
    },
  };
}
