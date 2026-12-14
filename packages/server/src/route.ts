import type { Dataset, Endpoint, Operation } from "@kreta-docs/schema";

type Segment = { kind: "fixed"; value: string } | { kind: "param"; name: string };

type CompiledRoute = {
  endpoint: Endpoint;
  segments: Segment[];
};

export type RouteMatch =
  | { endpoint: Endpoint; operation: Operation; params: Record<string, string> }
  | { status: 404 }
  | { status: 405; allow: string[] };

const PARAM_SEGMENT = /^\{([^}]*)\}$/;
const compiledCache = new WeakMap<Dataset, CompiledRoute[]>();

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function splitSegments(path: string): string[] {
  const clean = path.split("?")[0] ?? "";
  return clean.split("/").filter((s) => s.length > 0);
}

/** Resolves path placeholder names left-to-right, matching OpenAPI naming. */
function pathParamNames(e: Endpoint): string[] {
  const rawNames = e.operations.flatMap((o) => o.params.filter((p) => p.in === "path").map((p) => p.name));
  const uniqueNames = [...new Set(rawNames)];
  const rawSegments = splitSegments(e.path);
  const names: string[] = [];
  let blankIndex = 0;

  for (const seg of rawSegments) {
    const match = PARAM_SEGMENT.exec(seg);
    if (!match) continue;
    const wanted = match[1] || uniqueNames[blankIndex] || "id";
    let name = wanted;
    for (let n = 2; names.includes(name); n++) name = `${wanted}${n}`;
    names.push(name);
    blankIndex++;
  }

  return names.map((name, i) => (name === "id" && i > 0 ? `id${i + 1}` : name));
}

function compileRoute(endpoint: Endpoint): CompiledRoute {
  const paramNames = pathParamNames(endpoint);
  let paramIdx = 0;
  const segments: Segment[] = splitSegments(endpoint.path).map((raw) => {
    if (PARAM_SEGMENT.test(raw)) {
      return { kind: "param", name: paramNames[paramIdx++] ?? "id" };
    }
    return { kind: "fixed", value: raw.toLowerCase() };
  });
  return { endpoint, segments };
}

/** Fixed segments take precedence over parameter segments from left to right. */
function compareRoutes(a: CompiledRoute, b: CompiledRoute): number {
  const minLen = Math.min(a.segments.length, b.segments.length);
  for (let i = 0; i < minLen; i++) {
    const sa = a.segments[i]!;
    const sb = b.segments[i]!;
    if (sa.kind !== sb.kind) return sa.kind === "fixed" ? -1 : 1;
  }
  return a.segments.length - b.segments.length;
}

function routesOf(dataset: Dataset): CompiledRoute[] {
  let routes = compiledCache.get(dataset);
  if (!routes) {
    routes = dataset.endpoints.map(compileRoute).sort(compareRoutes);
    compiledCache.set(dataset, routes);
  }
  return routes;
}

/** Matches a method and path against the dataset endpoints, returning params or 404/405. */
export function findOperation(dataset: Dataset, method: string, path: string): RouteMatch {
  const incoming = splitSegments(path);
  const routes = routesOf(dataset);

  for (const route of routes) {
    if (route.segments.length !== incoming.length) continue;
    const params: Record<string, string> = {};
    let matched = true;

    for (let i = 0; i < route.segments.length; i++) {
      const seg = route.segments[i]!;
      const raw = incoming[i]!;
      const decoded = safeDecode(raw);
      if (seg.kind === "fixed") {
        if (decoded.toLowerCase() !== seg.value) {
          matched = false;
          break;
        }
      } else {
        params[seg.name] = decoded;
      }
    }

    if (!matched) continue;

    const upperMethod = method.toUpperCase();
    const operation = route.endpoint.operations.find((op) => op.method.toUpperCase() === upperMethod);
    if (operation) return { endpoint: route.endpoint, operation, params };

    const allow = route.endpoint.operations
      .map((op) => op.method.toUpperCase())
      .filter((m) => m !== "UNKNOWN");
    return { status: 405, allow };
  }

  return { status: 404 };
}
