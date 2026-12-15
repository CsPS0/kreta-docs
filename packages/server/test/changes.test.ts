import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { checkAnswer, loadDataset } from "@kreta-docs/schema";
import { changesOf, createChangesStore, resetChanges } from "../src/changes.ts";
import { createPracticeServer } from "../src/handler.ts";
import { fixedTokens } from "../src/login/tokens.ts";
import { loadPractice } from "../src/practice.ts";

const dataDir = join(import.meta.dir, "..", "..", "..", "data");
const ds = loadDataset(dataDir);
const practice = loadPractice(join(dataDir, "practice"));
const tokens = fixedTokens(practice);
const auth = (user: string, extra?: Record<string, string>) => ({
  Authorization: `Bearer ${tokens[user]}`,
  ...extra,
});

describe("remembered writes and rooms", () => {
  test("read/unread, trash/restore, and permanent delete update mailbox reads", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    const unreadBefore = await (
      await server(
        new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/olvasatlanokszama", {
          headers: auth("minta.anna"),
        }),
      )
    ).json();
    expect(unreadBefore).toBe(3);

    // Mark 8012 as read
    const markRes = await server(
      new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/olvasott", {
        method: "POST",
        headers: auth("minta.anna", { "Content-Type": "application/json" }),
        body: JSON.stringify({ isOlvasott: true, postaladaElemAzonositoLista: [8012] }),
      }),
    );
    expect(markRes.status).toBe(200);
    expect(markRes.headers.get("X-Gyakorlo")).not.toContain("hatas=nincs");

    const unreadAfter = await (
      await server(
        new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/olvasatlanokszama", {
          headers: auth("minta.anna"),
        }),
      )
    ).json();
    expect(unreadAfter).toBe(2);

    // Move 8012 to trash
    const trashRes = await server(
      new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/kuka", {
        method: "POST",
        headers: auth("minta.anna", { "Content-Type": "application/json" }),
        body: JSON.stringify({ isKuka: true, postaladaElemAzonositoLista: [8012] }),
      }),
    );
    expect(trashRes.status).toBe(200);

    const inbox = (await (
      await server(
        new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/beerkezett", {
          headers: auth("minta.anna"),
        }),
      )
    ).json()) as Array<{ azonosito: number }>;
    expect(inbox.some((m) => m.azonosito === 8012)).toBe(false);

    const deleted = (await (
      await server(
        new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/torolt", {
          headers: auth("minta.anna"),
        }),
      )
    ).json()) as Array<{ azonosito: number }>;
    expect(deleted.some((m) => m.azonosito === 8012)).toBe(true);

    // Permanently delete 8012
    const delRes = await server(
      new Request(
        "http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/torles?postaladaElemAzonositok=8012",
        { method: "DELETE", headers: auth("minta.anna") },
      ),
    );
    expect(delRes.status).toBe(200);

    const deletedAfter = (await (
      await server(
        new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/torolt", {
          headers: auth("minta.anna"),
        }),
      )
    ).json()) as Array<{ azonosito: number }>;
    expect(deletedAfter.some((m) => m.azonosito === 8012)).toBe(false);

    const goneItem = await server(
      new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/8012", {
        headers: auth("minta.anna"),
      }),
    );
    expect(goneItem.status).toBe(404);
  });

  test("upload temp file (<=5MB), attach to sent message, download attachment, and delete temp file", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    // Too large (> 5 MB)
    const bigForm = new FormData();
    bigForm.append("fajl", new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.bin"));
    const bigRes = await server(
      new Request("http://127.0.0.1:4010/api/v1/ideiglenesfajlok", {
        method: "POST",
        headers: auth("minta.anna"),
        body: bigForm,
      }),
    );
    expect(bigRes.status).toBe(413);

    // Valid upload
    const form = new FormData();
    const contentBytes = new TextEncoder().encode("%PDF-1.4\n%teszt-csatolmany\n");
    form.append("fajl", new File([contentBytes], "dolgozat.pdf", { type: "application/pdf" }));
    const upRes = await server(
      new Request("http://127.0.0.1:4010/api/v1/ideiglenesfajlok", {
        method: "POST",
        headers: auth("minta.anna"),
        body: form,
      }),
    );
    expect(upRes.status).toBe(200);
    const upBody = (await upRes.json()) as { fajlAzonosito: string; fajlMeretByteLength: number };
    expect(checkAnswer(upBody, "EadminIdeiglenesFajl", ds)).toEqual([]);
    expect(upBody.fajlMeretByteLength).toBe(contentBytes.byteLength);

    // Send message with attachment
    const sendRes = await server(
      new Request("http://127.0.0.1:4010/api/v1/kommunikacio/uzenetek", {
        method: "POST",
        headers: auth("minta.anna", { "Content-Type": "application/json" }),
        body: JSON.stringify({
          targy: "Beküldött fájl",
          szoveg: "<p>Csatolva küldöm.</p>",
          cimzettLista: [{ azonosito: 3001, kretaAzonosito: 3001, nev: "Dr. Számoló Szilárd" }],
          csatolmanyok: [{ fajlNev: "dolgozat.pdf", fajl: { ideiglenesFajlAzonosito: upBody.fajlAzonosito } }],
        }),
      }),
    );
    expect(sendRes.status).toBe(200);

    const sentList = (await (
      await server(
        new Request("http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/elkuldott", {
          headers: auth("minta.anna"),
        }),
      )
    ).json()) as Array<{ azonosito: number; uzenetTargy: string; hasCsatolmany: boolean }>;
    const newest = sentList.find((m) => m.uzenetTargy === "Beküldött fájl");
    expect(newest?.hasCsatolmany).toBe(true);

    const detail = (await (
      await server(
        new Request(`http://127.0.0.1:4010/api/v1/kommunikacio/postaladaelemek/${newest!.azonosito}`, {
          headers: auth("minta.anna"),
        }),
      )
    ).json()) as { uzenet: { csatolmanyok: Array<{ azonosito: number }> } };
    const attId = detail.uzenet.csatolmanyok[0]!.azonosito;
    const dlRes = await server(
      new Request(`http://127.0.0.1:4010/api/v1/dokumentumok/uzenetek/${attId}`, {
        headers: auth("minta.anna"),
      }),
    );
    expect(dlRes.status).toBe(200);
    expect(new Uint8Array(await dlRes.arrayBuffer())).toEqual(contentBytes);

    // Delete another temporary file
    const form2 = new FormData();
    form2.append("fajl", new File(["hello"], "tmp.txt"));
    const up2 = (await (
      await server(
        new Request("http://127.0.0.1:4010/api/v1/ideiglenesfajlok", {
          method: "POST",
          headers: auth("minta.anna"),
          body: form2,
        }),
      )
    ).json()) as { fajlAzonosito: string };
    const delTemp = await server(
      new Request(`http://127.0.0.1:4010/api/v1/ideiglenesfajlok?fajlAzonosito=${encodeURIComponent(up2.fajlAzonosito)}`, {
        method: "DELETE",
        headers: auth("minta.anna"),
      }),
    );
    expect(delTemp.status).toBe(200);
  });

  test("homework solved, contact data, bank account, and reception booking persist in memory", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    // Homework solved (even though uncalled in dataset)
    const hwRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/V3/Sajat/HaziFeladatok/Megoldva", {
        method: "POST",
        headers: auth("minta.anna", { "Content-Type": "application/json" }),
        body: JSON.stringify({ IsMegoldva: true, TanarHaziFeladatUid: "600101" }),
      }),
    );
    expect(hwRes.status).toBe(200);
    expect(hwRes.headers.get("X-Gyakorlo")).not.toContain("hatas=nincs");
    const hwItem = (await (
      await server(new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/HaziFeladatok/600101", { headers: auth("minta.anna") }))
    ).json()) as { IsMegoldva: boolean };
    expect(hwItem.IsMegoldva).toBe(true);

    // Contact data
    const contactWrite = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Elerhetoseg", {
        method: "POST",
        headers: auth("minta.anna", { "Content-Type": "application/json" }),
        body: JSON.stringify({ email: "uj.anna@gyakorlo.example", telefonszam: "+36 30 999 0000" }),
      }),
    );
    expect(contactWrite.status).toBe(200);
    const contactRead = (await (
      await server(new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Elerhetoseg", { headers: auth("minta.anna") }))
    ).json()) as { Email?: string; Telefonszam?: string };
    expect(contactRead.Email).toBe("uj.anna@gyakorlo.example");
    expect(contactRead.Telefonszam).toBe("+36 30 999 0000");

    // Bank account POST & DELETE
    const bankPost = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Bankszamla", {
        method: "POST",
        headers: auth("minta.anna", { "Content-Type": "application/json" }),
        body: JSON.stringify({ BankszamlaSzam: "11700000-11112222-33334444" }),
      }),
    );
    expect(bankPost.status).toBe(200);
    const studentAfterPost = (await (
      await server(new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/TanuloAdatlap", { headers: auth("minta.anna") }))
    ).json()) as { Bankszamla: { BankszamlaSzam: string } };
    expect(studentAfterPost.Bankszamla.BankszamlaSzam).toBe("11700000-11112222-33334444");

    const bankDel = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Bankszamla", {
        method: "DELETE",
        headers: auth("minta.anna"),
      }),
    );
    expect(bankDel.status).toBe(200);
    const studentAfterDel = (await (
      await server(new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/TanuloAdatlap", { headers: auth("minta.anna") }))
    ).json()) as { Bankszamla: { BankszamlaSzam: string } };
    expect(studentAfterDel.Bankszamla.BankszamlaSzam).toBe("");

    // Reception slot booking & unbooking
    const bookRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Fogadoorak/Idopontok/Jelentkezesek/950101-1", {
        method: "POST",
        headers: auth("minta.anna"),
      }),
    );
    expect(bookRes.status).toBe(200);
    const recAfterBook = (await (
      await server(new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Fogadoorak/950101", { headers: auth("minta.anna") }))
    ).json()) as { Idopontok: Array<{ IsJelentkeztem: boolean }> };
    expect(recAfterBook.Idopontok[0]!.IsJelentkeztem).toBe(true);

    const unbookRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Fogadoorak/Idopontok/Jelentkezesek/950101-1", {
        method: "DELETE",
        headers: auth("minta.anna"),
      }),
    );
    expect(unbookRes.status).toBe(200);
    const recAfterUnbook = (await (
      await server(new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Fogadoorak/950101", { headers: auth("minta.anna") }))
    ).json()) as { Idopontok: Array<{ IsJelentkeztem: boolean }> };
    expect(recAfterUnbook.Idopontok[0]!.IsJelentkeztem).toBe(false);
  });

  test("missing fields or invalid JSON return 400 naming field without value, other writes have hatas=nincs", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    const badJson = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/Elerhetoseg", {
        method: "POST",
        headers: auth("minta.anna", { "Content-Type": "application/json" }),
        body: "{titkos-ertek",
      }),
    );
    expect(badJson.status).toBe(400);
    const badText = await badJson.text();
    expect(JSON.parse(badText).gyakorlo.kod).toBe("ervenytelen-torzs");
    expect(badText).not.toContain("titkos-ertek");

    const missingField = await server(
      new Request("http://127.0.0.1:4010/api/v1/kommunikacio/uzenetek", {
        method: "POST",
        headers: auth("minta.anna", { "Content-Type": "application/json" }),
        body: JSON.stringify({ targy: "SajatErtekTitok", szoveg: "x" }),
      }),
    );
    expect(missingField.status).toBe(400);
    const missingBody = await missingField.text();
    expect(missingBody).toContain("cimzettLista");
    expect(missingBody).not.toContain("SajatErtekTitok");

    // Other answered write has hatas=nincs
    const otherWrite = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/v3/profil/aktiv", {
        method: "POST",
        headers: auth("minta.anna"),
      }),
    );
    expect(otherWrite.status).toBe(200);
    expect(otherWrite.headers.get("X-Gyakorlo")).toContain("hatas=nincs");
  });

  test("rooms isolate changes, reset restores state, and max 200 rooms are kept", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });

    // Write in room A, verify room B does not see it
    await server(
      new Request("http://127.0.0.1:4010/_terem/szoba-a/ellenorzo/V3/Sajat/HaziFeladatok/Megoldva", {
        method: "POST",
        headers: auth("minta.anna", { "Content-Type": "application/json" }),
        body: JSON.stringify({ IsMegoldva: true, TanarHaziFeladatUid: "600101" }),
      }),
    );

    const inA = (await (
      await server(
        new Request("http://127.0.0.1:4010/_terem/szoba-a/ellenorzo/v3/sajat/HaziFeladatok/600101", {
          headers: auth("minta.anna"),
        }),
      )
    ).json()) as { IsMegoldva: boolean };
    const inB = (await (
      await server(
        new Request("http://127.0.0.1:4010/_terem/szoba-b/ellenorzo/v3/sajat/HaziFeladatok/600101", {
          headers: auth("minta.anna"),
        }),
      )
    ).json()) as { IsMegoldva: boolean };
    expect(inA.IsMegoldva).toBe(true);
    expect(inB.IsMegoldva).toBe(false);

    // Reset room A only
    const resetA = await server(
      new Request("http://127.0.0.1:4010/_terem/szoba-a/_gyakorlo/reset", { method: "POST" }),
    );
    expect(resetA.status).toBe(204);
    const inAAfter = (await (
      await server(
        new Request("http://127.0.0.1:4010/_terem/szoba-a/ellenorzo/v3/sajat/HaziFeladatok/600101", {
          headers: auth("minta.anna"),
        }),
      )
    ).json()) as { IsMegoldva: boolean };
    expect(inAAfter.IsMegoldva).toBe(false);

    // Reset all rooms
    await server(
      new Request("http://127.0.0.1:4010/_terem/szoba-b/ellenorzo/V3/Sajat/HaziFeladatok/Megoldva", {
        method: "POST",
        headers: auth("minta.anna", { "Content-Type": "application/json" }),
        body: JSON.stringify({ IsMegoldva: true, TanarHaziFeladatUid: "600101" }),
      }),
    );
    const resetAll = await server(new Request("http://127.0.0.1:4010/_gyakorlo/reset", { method: "POST" }));
    expect(resetAll.status).toBe(204);
    const inBAfter = (await (
      await server(
        new Request("http://127.0.0.1:4010/_terem/szoba-b/ellenorzo/v3/sajat/HaziFeladatok/600101", {
          headers: auth("minta.anna"),
        }),
      )
    ).json()) as { IsMegoldva: boolean };
    expect(inBAfter.IsMegoldva).toBe(false);

    // Store caps at 200 rooms, evicting oldest
    resetChanges();
    for (let i = 1; i <= 205; i++) {
      changesOf(`room-${i}`, "minta.anna").solvedHomework.set("600101", true);
    }
    expect(changesOf("room-1", "minta.anna").solvedHomework.get("600101")).toBeUndefined();
    expect(changesOf("room-205", "minta.anna").solvedHomework.get("600101")).toBe(true);
    const store = createChangesStore();
    expect(store.roomCount()).toBe(0);
  });

  test("hosted mode discards changes after each request", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "hosted" });
    const writeRes = await server(
      new Request("http://127.0.0.1:4010/ellenorzo/V3/Sajat/HaziFeladatok/Megoldva", {
        method: "POST",
        headers: auth("minta.anna", { "Content-Type": "application/json" }),
        body: JSON.stringify({ IsMegoldva: true, TanarHaziFeladatUid: "600101" }),
      }),
    );
    expect(writeRes.status).toBe(200);

    const readRes = (await (
      await server(new Request("http://127.0.0.1:4010/ellenorzo/v3/sajat/HaziFeladatok/600101", { headers: auth("minta.anna") }))
    ).json()) as { IsMegoldva: boolean };
    expect(readRes.IsMegoldva).toBe(false);
  });
});
