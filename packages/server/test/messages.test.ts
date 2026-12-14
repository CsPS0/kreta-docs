import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { checkAnswer, loadDataset } from "@kreta-docs/schema";
import { createPracticeServer } from "../src/handler.ts";
import { fixedTokens } from "../src/login/tokens.ts";
import { loadPractice } from "../src/practice.ts";

const dataDir = join(import.meta.dir, "..", "..", "..", "data");
const ds = loadDataset(dataDir);
const practice = loadPractice(join(dataDir, "practice"));
const tokens = fixedTokens(practice);
const auth = (user: string) => ({ Authorization: `Bearer ${tokens[user]}` });

describe("eadmin messages and recipients", () => {
  test("Anna has 12 received, 3 sent, and 2 deleted messages, newest first, and unread count matches", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    const inboxRes = await server(
      new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/beerkezett", {
        headers: auth("minta.anna"),
      }),
    );
    expect(inboxRes.status).toBe(200);
    expect(inboxRes.headers.get("X-Gyakorlo")).toContain("forras=szemelyek");
    const inbox = (await inboxRes.json()) as Array<{
      azonosito: number;
      uzenetKuldesDatum: string;
      uzenetTargy: string;
      uzenetFeladoNev: string;
      isElolvasva: boolean;
      hasCsatolmany: boolean;
    }>;
    expect(checkAnswer(inbox, "EadminPostaladaelemLista[]", ds)).toEqual([]);
    expect(inbox).toHaveLength(12);
    for (let i = 1; i < inbox.length; i++) {
      expect(inbox[i - 1]!.uzenetKuldesDatum >= inbox[i]!.uzenetKuldesDatum).toBe(true);
    }

    const sentRes = await server(
      new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/elkuldott", {
        headers: auth("minta.anna"),
      }),
    );
    expect(sentRes.status).toBe(200);
    const sent = (await sentRes.json()) as unknown[];
    expect(checkAnswer(sent, "EadminPostaladaelemLista[]", ds)).toEqual([]);
    expect(sent).toHaveLength(3);

    const deletedRes = await server(
      new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/torolt", {
        headers: auth("minta.anna"),
      }),
    );
    expect(deletedRes.status).toBe(200);
    const deleted = (await deletedRes.json()) as unknown[];
    expect(checkAnswer(deleted, "EadminPostaladaelemLista[]", ds)).toEqual([]);
    expect(deleted).toHaveLength(2);

    const unreadRes = await server(
      new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/olvasatlanokszama", {
        headers: auth("minta.anna"),
      }),
    );
    expect(unreadRes.status).toBe(200);
    const unread = await unreadRes.json();
    expect(unread).toBe(inbox.filter((m) => !m.isElolvasva).length);
  });

  test("single message matches list row and its attachment downloads as PDF", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const inbox = (await (
      await server(
        new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/beerkezett", {
          headers: auth("minta.anna"),
        }),
      )
    ).json()) as Array<{ azonosito: number; uzenetTargy: string; uzenetFeladoNev: string; hasCsatolmany: boolean }>;

    const withAttachment = inbox.find((m) => m.hasCsatolmany)!;
    expect(withAttachment).toBeDefined();

    const itemRes = await server(
      new Request(`http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/${withAttachment.azonosito}`, {
        headers: auth("minta.anna"),
      }),
    );
    expect(itemRes.status).toBe(200);
    const item = (await itemRes.json()) as {
      azonosito: number;
      uzenet: { targy: string; feladoNev: string; csatolmanyok: Array<{ azonosito: number; fajlNev: string }> };
    };
    expect(checkAnswer(item, "EadminPostaladaelem", ds)).toEqual([]);
    expect(item.uzenet.targy).toBe(withAttachment.uzenetTargy);
    expect(item.uzenet.feladoNev).toBe(withAttachment.uzenetFeladoNev);
    expect(item.uzenet.csatolmanyok.length).toBeGreaterThan(0);

    const attId = item.uzenet.csatolmanyok[0]!.azonosito;
    const pdfRes = await server(
      new Request(`http://127.0.0.1:4010/api/v1/dokumentumok/uzenetek/${attId}`, {
        headers: auth("minta.anna"),
      }),
    );
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get("Content-Type")).toBe("application/pdf");
  });

  test("addressee types, teachers, sending limit, and guardian child data answer from practice", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    for (const [path, type] of [
      ["/api/v1/kommunikacio/cimezhetotipusok", "EadminCimezhetoTipus[]"],
      ["/api/v1/adatszotarak/cimzetttipusok", "EadminTipus[]"],
      ["/api/v1/kreta/alkalmazottak/tanar", "EadminAlkalmazott[]"],
      ["/api/v1/kommunikacio/uzenetek/kuldhetok/korlat", "EadminKuldesiKorlat"],
      ["/api/v1/kreta/gyerekemadatok", "EadminGyerekAdat"],
    ] as const) {
      const res = await server(new Request(`http://127.0.0.1:4010${path}`, { headers: auth("szulo.minta.anna") }));
      expect(res.status).toBe(200);
      expect(res.headers.get("X-Gyakorlo")).toContain("forras=szemelyek");
      const body = await res.json();
      expect(checkAnswer(body, type, ds)).toEqual([]);
    }

    const teachers = (await (
      await server(
        new Request("http://127.0.0.1:4010/api/v1/kreta/alkalmazottak/tanar", { headers: auth("minta.anna") }),
      )
    ).json()) as Array<{ nev: string }>;
    expect(teachers.map((t) => t.nev)).toContain("Dr. Számoló Szilárd");
  });
});
