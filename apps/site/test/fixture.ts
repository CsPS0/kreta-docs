import type { App, Dataset, Endpoint, Operation } from "@kreta-docs/schema";

const app = (slug: string, name: string): App => ({
  slug, repo: `a/${slug}`, url: "", commit: "", name, kind: "app", family: slug, familyReason: "",
  status: "unknown", statusReason: "", license: null, lastActive: "",
});

export const operation = (method: Operation["method"], effect: Operation["effect"]): Operation =>
  ({ method, effect, params: [], errors: [] });

/** An endpoint of the group its id names, used by `apps`. */
export const endpoint = (id: string, path: string, apps: string[] = [], over: Partial<Endpoint> = {}): Endpoint => ({
  id, group: id.split("/")[0] as Endpoint["group"], host: "school", path, address: "confirmed", quirks: [],
  reviewed: false, verified: null, operations: [operation("GET", "read")], sources: [],
  usage: apps.map((slug) => ({ app: slug, method: "unknown", state: "unchecked", evidence: [] })),
  ...over,
});

/** Small data that has what the real data has too little of: titles, effects and equal paths on two hosts. */
export const fixture: Dataset = {
  endpoints: [
    endpoint("idp/connect-token", "/connect/token", ["ora", "kek"], {
      host: "idp.e-kreta.hu", title: "Belépő token", operations: [operation("POST", "read")],
    }),
    endpoint("mobile/lista", "/ellenorzo/v3/sajat/Lista", ["ora"]),
    endpoint("mobile/lista-id", "/ellenorzo/v3/sajat/Lista/{}", ["ora", "kek", "szurke-ora"], {
      operations: [operation("GET", "read"), operation("DELETE", "write")],
    }),
    endpoint("mobile/lista-osszes", "/ellenorzo/v3/sajat/Lista/Osszes", [], {
      title: "Őszi lista", operations: [operation("unknown", "unknown")],
    }),
    endpoint("teacher/api-v1-lista", "/api/v1/Lista", ["kek"], { host: "a.e-kreta.hu" }),
    endpoint("teacher/b-api-v1-lista", "/api/v1/Lista", [], { host: "b.ekreta.hu" }),
  ],
  apps: [app("ora", "Kréta Óra"), app("kek", "Kék <b>Napló</b>"), app("szurke-ora", "Szürke"), app("never-used", "Senkié")],
  sources: [], fields: [], leftOut: [], excluded: [], manualFiles: [],
};
