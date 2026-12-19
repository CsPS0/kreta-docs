import { answerFindings, confidenceOf, dayInHungary, type Dataset } from "@kreta-docs/schema";
import { createGate } from "./gate.ts";
import { createRealHandler } from "./handler.ts";
import { createKey } from "./key.ts";
import { createPace } from "./pace.ts";
import { cleanFindings, summary, toReport, type Result } from "./report.ts";
import { logIn, type RealIo } from "./run.ts";

export type CheckIo = RealIo & { writeFile(name: string, text: string): void };
type Chain = { from: string; pick(answer: unknown): unknown; into: "path" | string };
export type Planned = { endpointId: string; query: Record<string, string>; chain?: Chain };
export type Skipped = { endpointId: string; reason: string };

const USAGE = "Használat: bun run real:check [--egy-forras] [--vegpont <azonosító>]...";
const GROUPS = new Set(["mobile", "eadmin", "dkt-mobil"]);
const DATE_PAIRS = [["datumTol", "datumIg"], ["orarendElemKezdoNapDatuma", "orarendElemVegNapDatuma"]] as const;
const first = (v: unknown): Record<string, unknown> | undefined => (Array.isArray(v) ? (v[0] as Record<string, unknown> | undefined) : undefined);

/** Requests that take a value from an earlier answer. Keys and sources are path templates in lower case, with "{}". */
const CHAINS: Record<string, { source: string; pick(answer: unknown): unknown; into: "path" | string }> = {
  "/ellenorzo/v3/sajat/fogadoorak/{}": { source: "/ellenorzo/v3/sajat/fogadoorak", pick: (a) => first((first(a)?.Fogadoorak))?.Uid, into: "path" },
  "/ellenorzo/v3/sajat/hazifeladatok/{}": { source: "/ellenorzo/v3/sajat/hazifeladatok", pick: (a) => first(a)?.Uid, into: "path" },
  "/ellenorzo/v3/sajat/orarendelem": { source: "/ellenorzo/v3/sajat/orarendelemek", pick: (a) => first(a)?.Uid, into: "orarendElemUid" },
  "/ellenorzo/v3/sajat/ertekelesek/atlagok/osztalyatlagok": {
    source: "/ellenorzo/v3/sajat/ertekelesek/atlagok/tantargyiatlagok",
    pick: (a) => (first(a)?.Tantargy as Record<string, unknown> | undefined)?.Uid,
    into: "tantargyUid",
  },
};
const template = (path: string) => path.toLowerCase().replace(/\{[^}]*\}/g, "{}");

/** Monday and Sunday of the week of `day` in Budapest, as yyyy-MM-dd. */
function week(day: Date): [string, string] {
  const [y, m, d] = dayInHungary(day).split("-").map(Number) as [number, number, number];
  const at = Date.UTC(y, m - 1, d);
  const monday = at - ((new Date(at).getUTCDay() + 6) % 7) * 86_400_000;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return [iso(monday), iso(monday + 6 * 86_400_000)];
}

/** What the check calls, in order: sources before the requests that take a value from them. */
export function checkList(ds: Dataset, named: string[], day: Date): (Planned | Skipped)[] {
  const [monday, sunday] = week(day);
  const byTemplate = new Map(ds.endpoints.map((e) => [template(e.path), e.id]));
  const plain: (Planned | Skipped)[] = [];
  const chained: Planned[] = [];
  for (const e of ds.endpoints) {
    if (!GROUPS.has(e.group) || e.address !== "confirmed") continue;
    const op = e.operations.find((o) => o.method === "GET" && o.effect === "read");
    if (!op) continue;
    const confidence = confidenceOf(e, ds);
    if (confidence === "old") { plain.push({ endpointId: e.id, reason: "régi" }); continue; }
    if (confidence === "single" && !named.includes(e.id)) { plain.push({ endpointId: e.id, reason: "egy forrás" }); continue; }
    if (!op.response) { plain.push({ endpointId: e.id, reason: "nincs leírt válasz" }); continue; }

    const query: Record<string, string> = {};
    const names = new Set(op.params.filter((p) => p.in === "query").map((p) => p.name));
    for (const [from, to] of DATE_PAIRS)
      if (names.has(from) || names.has(to)) Object.assign(query, { [from]: monday, [to]: sunday });
    const link = CHAINS[template(e.path)];
    const sourceId = link && byTemplate.get(link.source);
    const missing = op.params.some((p) => p.in === "query" && p.required === true && !(p.name in query) && p.name !== link?.into);
    if ((e.path.includes("{") && !link) || missing || (link && !sourceId)) {
      plain.push({ endpointId: e.id, reason: "nincs forrás az azonosítóhoz" });
      continue;
    }
    if (link && sourceId) chained.push({ endpointId: e.id, query, chain: { from: sourceId, pick: link.pick, into: link.into } });
    else plain.push({ endpointId: e.id, query });
  }
  return [...plain, ...chained];
}

export async function runCheck(argv: string[], io: CheckIo): Promise<number> {
  const named: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const id = argv[i + 1];
    if (argv[i] === "--vegpont" && id !== undefined && io.dataset.endpoints.some((e) => e.id === id)) named.push(argv[++i]!);
    else if (argv[i] === "--egy-forras") named.push(...io.dataset.endpoints.filter((e) => confidenceOf(e, io.dataset) === "single").map((e) => e.id));
    else {
      io.print(`Ismeretlen vagy hibás kapcsoló: ${argv[i] ?? ""}\n${USAGE}`);
      return 1;
    }
  }
  const session = await logIn(io);
  if (!session) return 1;
  io.onExit(() => session.revoke());

  const now = io.now();
  const key = createKey(now);
  const handler = createRealHandler({
    dataset: io.dataset,
    fetch: io.fetch,
    session,
    gate: createGate({ port: 1, key }),
    pace: createPace({ sleep: io.sleep }),
    log: io.print,
  });
  const byId = new Map(io.dataset.endpoints.map((e) => [e.id, e]));
  const answers = new Map<string, unknown>();
  const results: Result[] = [];
  let stopped = false;
  const skip = (endpoint: string, reason: string) => results.push({ endpoint, method: "GET", status: null, outcome: "skipped", reason, findings: [] });
  const notChecked = (endpoint: string, status: number, reason: string) =>
    results.push({ endpoint, method: "GET", status, outcome: "not-checked", reason, findings: [] });

  try {
    for (const item of checkList(io.dataset, named, now)) {
      if ("reason" in item) { skip(item.endpointId, item.reason); continue; }
      if (stopped) { skip(item.endpointId, "a futás leállt"); continue; }
      const e = byId.get(item.endpointId)!;
      const query = { ...item.query };
      let path = e.path;
      if (item.chain) {
        if (!answers.has(item.chain.from)) { skip(e.id, "a forrás nem volt ellenőrizhető"); continue; }
        const value = item.chain.pick(answers.get(item.chain.from));
        if (typeof value !== "string" || value === "") { skip(e.id, "üres a forrás válasza"); continue; }
        if (item.chain.into === "path") path = path.replace(/\{[^}]*\}/, encodeURIComponent(value));
        else query[item.chain.into] = value;
      }
      const qs = new URLSearchParams(query).toString();
      const res = await handler(new Request(`http://127.0.0.1:1${path}${qs ? `?${qs}` : ""}`, { headers: { Authorization: `Bearer ${key.key}`, Accept: "application/json" } }));
      const text = await res.text();
      if (res.status === 401) { stopped = true; notChecked(e.id, 401, "a Kréta nem fogadta el a belépést (401)"); continue; }
      if (res.status === 503 && text.includes('"leallt"')) { stopped = true; notChecked(e.id, 503, "a valódi fiók módja leállt"); continue; }
      if (res.status >= 500) { notChecked(e.id, res.status, `a Kréta hibát adott (${res.status})`); continue; }
      if (res.status >= 400) { notChecked(e.id, res.status, `a Kréta elutasította (${res.status})`); continue; }
      let value: unknown;
      try {
        value = JSON.parse(text);
      } catch {
        notChecked(e.id, res.status, "a válasz nem JSON");
        continue;
      }
      answers.set(e.id, value);
      if (Array.isArray(value) && value.length === 0) {
        results.push({ endpoint: e.id, method: "GET", status: res.status, outcome: "empty", reason: "üres lista, nincs mit összevetni", findings: [] });
        continue;
      }
      const op = e.operations.find((o) => o.method === "GET")!;
      const findings = cleanFindings(answerFindings(value, op.response!, io.dataset));
      results.push({ endpoint: e.id, method: "GET", status: res.status, outcome: findings.length ? "differs" : "match", findings });
    }
  } finally {
    await session.revoke();
  }

  const day = dayInHungary(now);
  const name = `kreta-ellenorzes-${day}.json`;
  io.writeFile(name, `${JSON.stringify(toReport(results, day), null, 2)}\n`);
  io.print(summary(results));
  io.print(`A jelentés: ${name}. Nincs benne érték, név, azonosító vagy iskolakód; te döntöd el, megosztod-e.`);
  return stopped ? 1 : 0;
}
