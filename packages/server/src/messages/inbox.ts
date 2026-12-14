import { randomUUID } from "node:crypto";
import type { Dataset } from "@kreta-docs/schema";
import { jsonAnswer, practiceError } from "../answer.ts";
import { readJsonBody, type Changes } from "../changes.ts";
import type { Answerer, Call } from "../handler.ts";
import { peopleHeader, personOf } from "../mobile/common.ts";
import { pdfResponse } from "../mobile/files.ts";
import type { Person, Practice } from "../practice.ts";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

type MailboxRow = {
  azonosito: number;
  uzenetAzonosito: number;
  uzenetKuldesDatum: string;
  uzenetFeladoNev: string;
  uzenetFeladoTitulus: string;
  uzenetTargy: string;
  hasCsatolmany: boolean;
  isElolvasva: boolean;
  isToroltElem: boolean;
  folder: "inbox" | "sent" | "deleted";
  szoveg: string;
  recipients: Array<{ azonosito: number; kretaAzonosito: number; nev: string }>;
  csatolmanyok: Array<{ azonosito: number; fajlNev: string }>;
};

function statusElkuldve() {
  return { azonosito: 2, kod: "ELKULDVE", rovidNev: "Elküldve", nev: "Elküldve", leiras: "Elküldve" };
}

function tipusBeerkezett() {
  return { azonosito: 1, kod: "BEERKEZETT", rovidNev: "Beérkezett", nev: "Beérkezett", leiras: "Beérkezett" };
}

function tipusElkuldott() {
  return { azonosito: 2, kod: "ELKULDOTT", rovidNev: "Elküldött", nev: "Elküldött", leiras: "Elküldött" };
}

function tipusTanulo() {
  return { azonosito: 3, kod: "TANULO", rovidNev: "Tanuló", nev: "Tanuló", leiras: "Tanuló" };
}

function tipusTanar() {
  return { azonosito: 9, kod: "TANAR", rovidNev: "Tanár", nev: "Tanár", leiras: "Tanár" };
}

function buildMailboxRows(person: Person, changes: Changes): MailboxRow[] {
  const rows: MailboxRow[] = [];

  for (const m of person.messages) {
    if (changes.deletedIds.has(m.id)) continue;
    const trashedOverride = changes.trashed.get(m.id);
    const folder: "inbox" | "sent" | "deleted" =
      trashedOverride === true
        ? "deleted"
        : trashedOverride === false && m.folder === "deleted"
          ? "inbox"
          : m.folder;
    const isElolvasva = changes.readState.get(m.id) ?? m.read;
    const recipients = (m.recipients ?? []).map((name, i) => ({
      azonosito: 5000 + i + 1,
      kretaAzonosito: 1000 + i + 1,
      nev: name,
    }));
    const csatolmanyok = m.attachmentName ? [{ azonosito: 9000 + (m.id % 1000), fajlNev: m.attachmentName }] : [];

    rows.push({
      azonosito: m.id,
      uzenetAzonosito: m.id,
      uzenetKuldesDatum: `${m.date}T${m.time ?? "08:00"}:00`,
      uzenetFeladoNev: m.sender,
      uzenetFeladoTitulus: m.senderTitle,
      uzenetTargy: m.subject,
      hasCsatolmany: csatolmanyok.length > 0,
      isElolvasva,
      isToroltElem: folder === "deleted",
      folder,
      szoveg: `<p>${m.body}</p>`,
      recipients,
      csatolmanyok,
    });
  }

  for (const s of changes.sentMessages) {
    if (changes.deletedIds.has(s.id)) continue;
    const trashedOverride = changes.trashed.get(s.id);
    const folder: "sent" | "deleted" = trashedOverride === true ? "deleted" : "sent";
    const isElolvasva = changes.readState.get(s.id) ?? true;
    const csatolmanyok = s.attachments.map((a) => ({ azonosito: a.id, fajlNev: a.name }));

    rows.push({
      azonosito: s.id,
      uzenetAzonosito: s.id,
      uzenetKuldesDatum: `${s.date}T${s.time}:00`,
      uzenetFeladoNev: s.sender,
      uzenetFeladoTitulus: s.senderTitle,
      uzenetTargy: s.subject,
      hasCsatolmany: csatolmanyok.length > 0,
      isElolvasva,
      isToroltElem: folder === "deleted",
      folder,
      szoveg: s.body,
      recipients: s.recipients,
      csatolmanyok,
    });
  }

  rows.sort((a, b) => b.uzenetKuldesDatum.localeCompare(a.uzenetKuldesDatum) || b.azonosito - a.azonosito);
  return rows;
}

function toListItem(row: MailboxRow) {
  return {
    azonosito: row.azonosito,
    uzenetAzonosito: row.uzenetAzonosito,
    uzenetKuldesDatum: row.uzenetKuldesDatum,
    uzenetFeladoNev: row.uzenetFeladoNev,
    uzenetFeladoTitulus: row.uzenetFeladoTitulus,
    uzenetTargy: row.uzenetTargy,
    hasCsatolmany: row.hasCsatolmany,
    isElolvasva: row.isElolvasva,
    uzenetCimzettLista: row.recipients.map((r) => ({
      ...r,
      tipus: row.folder === "sent" ? tipusTanar() : tipusTanulo(),
    })),
    uzenetStatusz: statusElkuldve(),
  };
}

function toFullItem(row: MailboxRow) {
  return {
    azonosito: row.azonosito,
    isElolvasva: row.isElolvasva,
    isToroltElem: row.isToroltElem,
    tipus: row.folder === "sent" ? tipusElkuldott() : tipusBeerkezett(),
    uzenet: {
      azonosito: row.uzenetAzonosito,
      kuldesDatum: row.uzenetKuldesDatum,
      feladoNev: row.uzenetFeladoNev,
      feladoTitulus: row.uzenetFeladoTitulus,
      szoveg: row.szoveg,
      targy: row.uzenetTargy,
      statusz: statusElkuldve(),
      cimzettLista: row.recipients.map((r) => ({
        ...r,
        tipus: row.folder === "sent" ? tipusTanar() : tipusTanulo(),
      })),
      csatolmanyok: row.csatolmanyok,
    },
  };
}

export function registerInboxAnswerers(
  map: Map<string, Answerer>,
  practice: Practice,
  dataset: Dataset,
): void {
  const listFolder = (folder: "inbox" | "sent" | "deleted") => (call: Call) => {
    const person = personOf(call, practice);
    const rows = buildMailboxRows(person, call.changes).filter((r) => r.folder === folder);
    return jsonAnswer(rows.map(toListItem), 200, peopleHeader(call, dataset));
  };

  map.set("GET eadmin/kommunikacio-postaladaelemek-beerkezett", listFolder("inbox"));
  map.set("GET eadmin/kommunikacio-postaladaelemek-elkuldott", listFolder("sent"));
  map.set("GET eadmin/kommunikacio-postaladaelemek-torolt", listFolder("deleted"));

  map.set("GET eadmin/kommunikacio-postaladaelemek-sajat", (call: Call) => {
    const person = personOf(call, practice);
    const rows = buildMailboxRows(person, call.changes);
    return jsonAnswer(rows.map(toFullItem), 200, peopleHeader(call, dataset));
  });

  map.set("GET eadmin/kommunikacio-postaladaelemek-id", (call: Call) => {
    const person = personOf(call, practice);
    const id = Number(call.params.id);
    const found = buildMailboxRows(person, call.changes).find((r) => r.azonosito === id);
    if (!found) {
      return practiceError(404, "nem-talalhato", "A postaládaelem nem található.", peopleHeader(call, dataset));
    }
    return jsonAnswer(toFullItem(found), 200, peopleHeader(call, dataset));
  });

  map.set("GET eadmin/kommunikacio-postaladaelemek-olvasatlanokszama", (call: Call) => {
    const person = personOf(call, practice);
    const unread = buildMailboxRows(person, call.changes).filter((r) => r.folder === "inbox" && !r.isElolvasva).length;
    return jsonAnswer(unread, 200, peopleHeader(call, dataset));
  });

  map.set("GET eadmin/dokumentumok-uzenetek-id", (call: Call) => {
    const id = Number(call.params.id);
    const uploaded = Number.isFinite(id) ? call.changes.attachmentFiles.get(id) : undefined;
    if (uploaded) {
      return new Response(Buffer.from(uploaded.bytes), {
        status: 200,
        headers: {
          "Content-Type": uploaded.contentType,
          "Content-Length": String(uploaded.bytes.byteLength),
          ...peopleHeader(call, dataset),
        },
      });
    }
    return pdfResponse(`Gyakorlo uzenet csatolmany #${call.params.id ?? "1"}`, peopleHeader(call, dataset));
  });

  // Remembered writes
  map.set("POST eadmin/kommunikacio-postaladaelemek-olvasott", async (call: Call) => {
    const body = await readJsonBody(call.request);
    if ("error" in body) return body.error;
    const { isOlvasott, postaladaElemAzonositoLista } = body.data;
    if (typeof isOlvasott !== "boolean") {
      return practiceError(400, "hianyzo-mezo", "Hiányzik vagy hibás a(z) isOlvasott mező.");
    }
    if (!Array.isArray(postaladaElemAzonositoLista)) {
      return practiceError(400, "hianyzo-mezo", "Hiányzik vagy hibás a(z) postaladaElemAzonositoLista mező.");
    }
    for (const rawId of postaladaElemAzonositoLista) {
      const id = Number(rawId);
      if (Number.isFinite(id)) call.changes.readState.set(id, isOlvasott);
    }
    return new Response(null, { status: 200, headers: peopleHeader(call, dataset) });
  });

  map.set("POST eadmin/kommunikacio-postaladaelemek-kuka", async (call: Call) => {
    const body = await readJsonBody(call.request);
    if ("error" in body) return body.error;
    const { isKuka, postaladaElemAzonositoLista } = body.data;
    if (typeof isKuka !== "boolean") {
      return practiceError(400, "hianyzo-mezo", "Hiányzik vagy hibás a(z) isKuka mező.");
    }
    if (!Array.isArray(postaladaElemAzonositoLista)) {
      return practiceError(400, "hianyzo-mezo", "Hiányzik vagy hibás a(z) postaladaElemAzonositoLista mező.");
    }
    for (const rawId of postaladaElemAzonositoLista) {
      const id = Number(rawId);
      if (Number.isFinite(id)) call.changes.trashed.set(id, isKuka);
    }
    return new Response(null, { status: 200, headers: peopleHeader(call, dataset) });
  });

  map.set("DELETE eadmin/kommunikacio-postaladaelemek-torles", (call: Call) => {
    const rawValues = call.query.getAll("postaladaElemAzonositok");
    const ids = rawValues
      .flatMap((v) => v.split(","))
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (ids.length === 0) {
      return practiceError(400, "hianyzo-mezo", "Hiányzik a(z) postaladaElemAzonositok paraméter.");
    }
    for (const id of ids) call.changes.deletedIds.add(id);
    return new Response(null, { status: 200, headers: peopleHeader(call, dataset) });
  });

  map.set("POST eadmin/kommunikacio-uzenetek", async (call: Call) => {
    const body = await readJsonBody(call.request);
    if ("error" in body) return body.error;
    const { targy, szoveg, cimzettLista, csatolmanyok } = body.data;
    if (typeof targy !== "string" || targy.trim() === "") {
      return practiceError(400, "hianyzo-mezo", "Hiányzik a(z) targy mező.");
    }
    if (typeof szoveg !== "string") {
      return practiceError(400, "hianyzo-mezo", "Hiányzik a(z) szoveg mező.");
    }
    if (!Array.isArray(cimzettLista)) {
      return practiceError(400, "hianyzo-mezo", "Hiányzik a(z) cimzettLista mező.");
    }

    const person = personOf(call, practice);
    const recipients = cimzettLista
      .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
      .map((r, i) => ({
        azonosito: Number(r.azonosito ?? 5100 + i),
        kretaAzonosito: Number(r.kretaAzonosito ?? r.azonosito ?? 3001),
        nev: typeof r.nev === "string" ? r.nev : "Címzett",
      }));

    const attachments: Array<{ id: number; name: string }> = [];
    if (Array.isArray(csatolmanyok)) {
      for (const att of csatolmanyok) {
        if (!att || typeof att !== "object") continue;
        const rec = att as Record<string, unknown>;
        const fajl = rec.fajl && typeof rec.fajl === "object" ? (rec.fajl as Record<string, unknown>) : undefined;
        const tempId =
          typeof fajl?.ideiglenesFajlAzonosito === "string"
            ? fajl.ideiglenesFajlAzonosito
            : typeof rec.ideiglenesFajlAzonosito === "string"
              ? rec.ideiglenesFajlAzonosito
              : undefined;
        const attId = call.changes.nextAttachmentId++;
        const uploaded = tempId ? call.changes.tempFiles.get(tempId) : undefined;
        if (uploaded) {
          call.changes.attachmentFiles.set(attId, uploaded);
          call.changes.tempFiles.delete(tempId!);
        }
        attachments.push({
          id: attId,
          name: typeof rec.fajlNev === "string" ? rec.fajlNev : uploaded?.name ?? "csatolmany.pdf",
        });
      }
    }

    const id = call.changes.nextMessageId++;
    call.changes.sentMessages.push({
      id,
      date: call.clock.today,
      time: call.clock.now.toISOString().slice(11, 16),
      sender: call.account?.role === "Gondviselo" ? (person.guardians?.[0]?.name ?? person.name) : person.name,
      senderTitle: call.account?.role === "Gondviselo" ? "Gondviselő" : "Tanuló",
      recipients,
      subject: targy,
      body: szoveg,
      attachments,
    });

    return jsonAnswer({ azonosito: id }, 200, peopleHeader(call, dataset));
  });

  map.set("POST eadmin/ideiglenesfajlok", async (call: Call) => {
    let form: Awaited<ReturnType<Request["formData"]>>;
    try {
      form = await call.request.formData();
    } catch {
      return practiceError(400, "ervenytelen-torzs", "A multipart törzs nem olvasható.");
    }
    const entry = form.get("fajl") ?? form.get("file");
    if (!entry || typeof entry === "string") {
      return practiceError(400, "hianyzo-mezo", "Hiányzik a(z) fajl mező.");
    }
    const bytes = new Uint8Array(await entry.arrayBuffer());
    if (bytes.byteLength > MAX_UPLOAD_BYTES) {
      return practiceError(413, "tul-nagy-fajl", "A feltöltött fájl mérete legfeljebb 5 MB lehet.");
    }
    const id = randomUUID();
    call.changes.tempFiles.set(id, {
      id,
      name: entry.name || "feltoltott.bin",
      bytes,
      contentType: entry.type || "application/octet-stream",
    });
    return jsonAnswer(
      {
        fajlAzonosito: id,
        fajlMeretByteLength: bytes.byteLength,
        utvonal: "",
      },
      200,
      peopleHeader(call, dataset),
    );
  });

  map.set("DELETE eadmin/ideiglenesfajlok", (call: Call) => {
    const id = call.query.get("fajlAzonosito");
    if (!id) {
      return practiceError(400, "hianyzo-mezo", "Hiányzik a(z) fajlAzonosito paraméter.");
    }
    call.changes.tempFiles.delete(id);
    return new Response(null, { status: 200, headers: peopleHeader(call, dataset) });
  });
}
