import type { Dataset } from "@kreta-docs/schema";
import type { Answerer, Call } from "../handler.ts";
import { peopleHeader } from "./common.ts";

/** Generates a minimal valid single-page PDF in memory with the given title text. */
export function buildSmallPdf(title: string): Uint8Array {
  const safe = title.replace(/[^\x20-\x7e]/g, "_").replace(/[()\\]/g, "\\$&");
  const stream = `BT /F1 12 Tf 72 720 Td (${safe}) Tj ET\n`;
  const objects = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n",
    `4 0 obj << /Length ${stream.length} >> stream\n${stream}endstream endobj\n`,
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

export function pdfResponse(title: string, extraHeaders: Record<string, string>): Response {
  const bytes = buildSmallPdf(title);
  return new Response(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Length": String(bytes.byteLength),
      ...extraHeaders,
    },
  });
}

export function registerFileAnswerers(map: Map<string, Answerer>, dataset: Dataset): void {
  const endpoints = [
    "GET mobile/sajat-csatolmany-id",
    "GET mobile/sajat-hazifeladatok-csatolmanyok-id",
    "GET mobile/documents-digitalisbizonyitvanyok-id-file",
    "GET eadmin/dokumentumok-hatarozatok-id",
    "GET eadmin/dokumentumok-kerelmek-id",
    "GET eadmin/dokumentumok-uzenetek-id",
  ];
  for (const key of endpoints) {
    map.set(key, (call: Call) => {
      const id = call.params.id ?? "1";
      return pdfResponse(`Gyakorlo dokumentum #${id}`, peopleHeader(call, dataset));
    });
  }
}
