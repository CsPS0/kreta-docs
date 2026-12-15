import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { loadDataset } from "@kreta-docs/schema";
import { createPracticeServer } from "../src/handler.ts";
import { loadPractice } from "../src/practice.ts";

const root = join(import.meta.dir, "..", "..", "..");
const ds = loadDataset(join(root, "data"));
const practice = loadPractice(join(root, "data", "practice"));

describe("login page and safety", () => {
  test("login page has the 8 hidden fields, one button per account, no visible text/password input, and no external resources", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const res = await server(
      new Request("http://127.0.0.1:4010/Account/Login?ReturnUrl=%2Fconnect%2Fauthorize%2Fcallback%3Fclient_id%3Dc"),
    );
    expect(res.status).toBe(200);
    const html = await res.text();

    expect(html).toContain("Gyakorlószerver. Ide soha ne írj be valódi Kréta-adatot.");
    expect(html).not.toMatch(/<input[^>]*type="(text|password|email)"/i);
    expect(html).not.toMatch(/(src|href)=["']?(https?:)?\/\//i);

    for (const field of [
      "__RequestVerificationToken",
      "ReturnUrl",
      "IsTemporaryLogin",
      "ClientId",
      "UserName",
      "Password",
      "InstituteCode",
      "loginType",
    ]) {
      expect(html).toContain(`name="${field}"`);
    }

    for (const acc of practice.accounts) {
      expect(html).toContain(acc.user);
    }
    const buttonCount = (html.match(/<button\b/gi) ?? []).length;
    expect(buttonCount).toBe(practice.accounts.length);
  });

  test("refuses non-practice credentials in form and password login without logging or echoing them", async () => {
    const logs: string[] = [];
    const server = createPracticeServer({
      dataset: ds,
      practice,
      mode: "local",
      log: (line) => logs.push(line),
    });

    const formRes = await server(
      new Request("http://127.0.0.1:4010/Account/Login", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          UserName: "kovacs.valaki",
          Password: "titok123",
          InstituteCode: "gyakorloiskola",
          ReturnUrl: "/connect/authorize/callback",
        }).toString(),
      }),
    );
    expect(formRes.status).toBe(200);
    const formHtml = await formRes.text();
    expect(formHtml).toContain("validation-summary-errors");
    expect(formHtml).not.toContain("kovacs.valaki");
    expect(formHtml).not.toContain("titok123");

    const pwRes = await server(
      new Request("http://127.0.0.1:4010/connect/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "password",
          client_id: "kreta-ellenorzo-mobile",
          userName: "kovacs.valaki",
          password: "titok123",
        }).toString(),
      }),
    );
    expect(pwRes.status).toBe(400);
    const pwText = await pwRes.text();
    expect(JSON.parse(pwText)).toEqual({ error: "invalid_grant" });
    expect(pwText).not.toContain("kovacs.valaki");
    expect(pwText).not.toContain("titok123");

    for (const line of logs) {
      expect(line).not.toContain("kovacs.valaki");
      expect(line).not.toContain("titok123");
    }
  });

  test("escapes HTML injection in ReturnUrl and state", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    const payload = '"><script>alert(1)</script>';

    const loginRes = await server(
      new Request(`http://127.0.0.1:4010/Account/Login?ReturnUrl=${encodeURIComponent(payload)}`),
    );
    expect(loginRes.status).toBe(200);
    const loginHtml = await loginRes.text();
    expect(loginHtml).not.toContain("<script>");
    expect(loginHtml).toContain("&quot;&gt;&lt;script&gt;");

    const authParams = new URLSearchParams({
      client_id: "kreta-ellenorzo-student-mobile-android",
      redirect_uri: "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect",
      response_type: "code",
      state: payload,
    });
    const authRes = await server(new Request(`http://127.0.0.1:4010/connect/authorize?${authParams}`));
    expect(authRes.status).toBe(302);
    const login2 = await server(new Request(new URL(authRes.headers.get("Location")!, "http://127.0.0.1:4010").toString()));
    expect(login2.status).toBe(200);
    const html2 = await login2.text();
    expect(html2).not.toContain("<script>");

    const oauthRes = await server(
      new Request(
        `http://127.0.0.1:4010/ellenorzo-student/prod/oauthredirect?code=abc&state=${encodeURIComponent(payload)}`,
      ),
    );
    expect(oauthRes.status).toBe(200);
    const oauthHtml = await oauthRes.text();
    expect(oauthHtml).not.toContain("<script>");
    expect(oauthHtml).toContain("&amp;state=%22%3E%3Cscript%3E");
  });
});
