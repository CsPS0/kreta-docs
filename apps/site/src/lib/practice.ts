import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Dataset, Endpoint, Group, Operation } from "@kreta-docs/schema";
import {
  createLoginModule,
  createMessageAnswerers,
  createMobileAnswerers,
  fixedTokens,
  loadPractice,
  loadSituations,
  type Practice,
  type Situation,
} from "@kreta-docs/server";
import { dataRoot, getData } from "./data";
import { PRACTICE_GROUPS } from "./groups";

export type LanguageExample = {
  id: string;
  label: string;
  file: string;
  code: string;
};

export type PracticeInfo = {
  practice: Practice;
  situations: Situation[];
  tokens: Record<string, string>;
  annaToken: string;
  examples: LanguageExample[];
};


let cachedInfo: PracticeInfo | undefined;
export function getPracticeInfo(): PracticeInfo {
  if (!cachedInfo) {
    const dataDir = dataRoot(process.env, process.cwd());
    const repoRoot = dirname(dataDir);
    const practiceDir = join(dataDir, "practice");
    const practice = loadPractice(practiceDir);
    const situations = loadSituations(join(practiceDir, "situations.yaml"));
    const tokens = fixedTokens(practice);
    const readExample = (file: string) => readFileSync(join(repoRoot, file), "utf8").trim();

    cachedInfo = {
      practice,
      situations,
      tokens,
      annaToken: tokens["minta.anna"] ?? "",
      examples: [
        { id: "js", label: "JavaScript (fetch)", file: "examples/js/practice-fetch.mjs", code: readExample("examples/js/practice-fetch.mjs") },
        { id: "dart", label: "Dart (package:http)", file: "examples/dart/lib/practice_client.dart", code: readExample("examples/dart/lib/practice_client.dart") },
        { id: "python", label: "Python (urllib / requests)", file: "examples/python/practice_adapter.py", code: readExample("examples/python/practice_adapter.py") },
        { id: "csharp", label: "C# (DelegatingHandler)", file: "examples/csharp/PracticeHandler.cs", code: readExample("examples/csharp/PracticeHandler.cs") },
      ],
    };
  }
  return cachedInfo;
}

let cachedAnswererKeys: Set<string> | undefined;
function customAnswererKeys(dataset: Dataset): Set<string> {
  if (dataset === getData() && cachedAnswererKeys) return cachedAnswererKeys;
  const { practice } = getPracticeInfo();
  const keys = new Set<string>([
    ...createLoginModule(practice, () => new Date()).answerers.keys(),
    ...createMobileAnswerers(practice, dataset).keys(),
    ...createMessageAnswerers(practice, dataset).keys(),
  ]);
  if (dataset === getData()) cachedAnswererKeys = keys;
  return keys;
}

function hasResolvableResponse(operation: Operation, dataset: Dataset): boolean {
  if (!operation.response) return false;
  const name = operation.response.endsWith("[]") ? operation.response.slice(0, -2) : operation.response;
  return dataset.fields.some((f) => f.name === name);
}

function isCalledWrite(endpoint: Endpoint, operation: Operation): boolean {
  return (
    operation.effect === "write" &&
    endpoint.usage.some((u) => u.state === "called" && (u.method === operation.method || u.method === "unknown"))
  );
}

function isAnsweredOperation(endpoint: Endpoint, operation: Operation, dataset: Dataset, customKeys: Set<string>): boolean {
  if (!PRACTICE_GROUPS.has(endpoint.group) || operation.method === "unknown") return false;
  if (customKeys.has(`${operation.method.toUpperCase()} ${endpoint.id}`)) return true;
  if (hasResolvableResponse(operation, dataset)) return true;
  return isCalledWrite(endpoint, operation);
}

export type CoverageSummary = {
  total: number;
  answered: number;
  peopleOrBehavior: number;
  sampleOnly: number;
  unanswered: number;
  coveredGroupNames: Group[];
  uncoveredGroupNames: Group[];
};

export function practiceCoverage(dataset: Dataset): CoverageSummary {
  const customKeys = customAnswererKeys(dataset);
  let peopleOrBehavior = 0;
  let sampleOnly = 0;
  let unanswered = 0;
  const coveredGroups = new Set<Group>();
  const uncoveredGroups = new Set<Group>();

  for (const ep of dataset.endpoints) {
    if (PRACTICE_GROUPS.has(ep.group)) coveredGroups.add(ep.group);
    else uncoveredGroups.add(ep.group);

    const hasCustom = ep.operations.some(
      (op) => op.method !== "unknown" && customKeys.has(`${op.method.toUpperCase()} ${ep.id}`),
    );
    if (hasCustom) {
      peopleOrBehavior += 1;
    } else if (ep.operations.some((op) => isAnsweredOperation(ep, op, dataset, customKeys))) {
      sampleOnly += 1;
    } else {
      unanswered += 1;
    }
  }

  return {
    total: dataset.endpoints.length,
    answered: peopleOrBehavior + sampleOnly,
    peopleOrBehavior,
    sampleOnly,
    unanswered,
    coveredGroupNames: [...coveredGroups],
    uncoveredGroupNames: [...uncoveredGroups],
  };
}

function fillPathBlanks(endpoint: Endpoint): string {
  const anna = getPracticeInfo().practice.people.find((p) => p.id === "anna");
  const fallbackByEndpoint: Record<string, string> = {
    "eadmin/kommunikacio-postaladaelemek-id": String(anna?.messages[0]?.id ?? 101),
    "eadmin/kommunikacio-postaladaelemek-egyedi-id": String(anna?.messages[0]?.id ?? 101),
    "eadmin/dokumentumok-uzenetek-id": String(anna?.messages.find((m) => m.attachmentName)?.id ?? 1),
  };
  let filled = endpoint.path;
  const explicit = fallbackByEndpoint[endpoint.id];
  if (explicit) {
    filled = filled.replace("{}", explicit);
  }
  return filled.replace(/\{\}/g, "101");
}

const QUERY_DEFAULTS: Record<string, string> = {
  datumTol: "2026-09-01",
  datumIg: "2026-11-15",
  orarendElemKezdoNapDatuma: "2026-11-09",
  orarendElemVegNapDatuma: "2026-11-15",
};

function queryForEndpoint(endpoint: Endpoint, op: Operation): string {
  const params = new URLSearchParams();
  if (endpoint.id === "mobile/sajat-hazifeladatok") {
    params.set("datumTol", "2026-09-01");
  }
  for (const p of op.params) {
    if (p.in === "query" && p.required === true && !params.has(p.name)) {
      params.set(p.name, QUERY_DEFAULTS[p.name] ?? "101");
    }
  }
  const str = params.toString();
  return str ? `?${str}` : "";
}

function preferredOperation(endpoint: Endpoint, dataset: Dataset, customKeys: Set<string>): Operation | undefined {
  const answered = endpoint.operations.filter((op) => isAnsweredOperation(endpoint, op, dataset, customKeys));
  return answered.find((op) => op.method.toUpperCase() === "GET") ?? answered[0];
}

/** Called without the student's token: the shared services and the setting files. */
const WITHOUT_TOKEN: ReadonlySet<Group> = new Set<Group>(["global", "config"]);

/**
 * Builds a runnable curl command for an answered endpoint, or undefined if not answered.
 * The login (idp) gets none: its requests are forms and browser pages that one curl line cannot stand for.
 */
export function practiceCurl(endpoint: Endpoint, dataset: Dataset): string | undefined {
  if (endpoint.group === "idp") return undefined;
  const customKeys = customAnswererKeys(dataset);
  const op = preferredOperation(endpoint, dataset, customKeys);
  if (!op) return undefined;

  const { annaToken } = getPracticeInfo();
  const method = op.method.toUpperCase();
  const url = `http://127.0.0.1:4010${fillPathBlanks(endpoint)}${queryForEndpoint(endpoint, op)}`;
  const parts = ["curl -sS"];
  if (method !== "GET") parts.push(`-X ${method}`);
  if (!WITHOUT_TOKEN.has(endpoint.group)) parts.push(`-H "Authorization: Bearer ${annaToken}"`);
  if (method !== "GET" && method !== "DELETE") {
    parts.push('-H "Content-Type: application/json"', "-d '{}'");
  }
  parts.push(`"${url}"`);
  return parts.join(" ");
}
