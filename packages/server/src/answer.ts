import type { Confidence } from "@kreta-docs/schema";

export type AnswerSource = "minta" | "szemelyek";

export type HeaderMeta = {
  source?: AnswerSource;
  confidence?: Confidence;
  assumed?: boolean;
  unknownBody?: boolean;
  noEffect?: boolean;
};

const CONFIDENCE_LABELS: Record<Confidence, string> = {
  verified: "ellenorzott",
  multiple: "tobb-forras",
  single: "egy-forras",
  old: "regi",
};

/** Formats the X-Gyakorlo metadata header in the documented field order. */
export function gyakorloHeader(meta: HeaderMeta): string {
  const parts: string[] = [];
  if (meta.source) parts.push(`forras=${meta.source}`);
  if (meta.confidence) parts.push(`bizonyossag=${CONFIDENCE_LABELS[meta.confidence]}`);
  if (meta.assumed) parts.push("cim=feltetelezett");
  if (meta.unknownBody) parts.push("torzs=ismeretlen");
  if (meta.noEffect) parts.push("hatas=nincs");
  return parts.join("; ");
}

export type HeaderInput = ConstructorParameters<typeof Headers>[0];

/** Builds a practice-server-specific error JSON payload that clients cannot confuse with Kréta's. */
export function practiceError(status: number, kod: string, uzenet: string, headers?: HeaderInput): Response {
  const merged = new Headers(headers);
  merged.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify({ gyakorlo: { kod, uzenet } }), { status, headers: merged });
}

/** Builds a JSON response with UTF-8 content type. */
export function jsonAnswer(body: unknown, status = 200, headers?: HeaderInput): Response {
  const merged = new Headers(headers);
  if (!merged.has("Content-Type")) merged.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status, headers: merged });
}
