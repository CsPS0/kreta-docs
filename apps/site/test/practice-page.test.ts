import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createPracticeServer, fixedTokens, loadPractice, loadSituations } from "@kreta-docs/server";
import { getData } from "@/lib/data";
import { PAGES } from "@/lib/pages";
import { builtPage } from "./built";

const root = join(import.meta.dir, "..", "..", "..");
const ds = getData();
const practice = loadPractice(join(root, "data", "practice"));
const situations = loadSituations(join(root, "data", "practice", "situations.yaml"));
const annaToken = fixedTokens(practice)["minta.anna"]!;

function decodeEntities(raw: string): string {
  return raw
    .replaceAll("&quot;", '"')
    .replaceAll("&#x27;", "'")
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

function mainText(html: string): string {
  let out = "";
  new HTMLRewriter().on("main", { text: (t) => void (out += t.text) }).transform(html);
  return decodeEntities(out).replace(/\s+/g, " ").trim();
}

function h2Titles(html: string): string[] {
  const headings: string[] = [];
  new HTMLRewriter()
    .on("main h2", {
      element: () => void headings.push(""),
      text: (t) => {
        headings[headings.length - 1] += t.text;
      },
    })
    .transform(html);
  return headings.map((h) => decodeEntities(h).replace(/\s+/g, " ").trim());
}

function extractPracticeCurl(html: string): string | undefined {
  const idx = html.indexOf("Kipróbálás a gyakorlószerveren");
  if (idx < 0) return undefined;
  const match = /<pre[^>]*>([\s\S]*?)<\/pre>/i.exec(html.slice(idx));
  return match ? decodeEntities(match[1]!.replace(/<[^>]*>/g, "")).trim() : undefined;
}

function parseCurlCommand(cmd: string): Request {
  const normalized = cmd.replace(/\\\r?\n/g, " ").trim();
  const tokens: string[] = [];
  let current = "";
  let quote: "'" | '"' | null = null;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]!;
    if (quote) {
      if (ch === "\\" && quote === '"' && i + 1 < normalized.length) {
        current += normalized[++i];
      } else if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (current) {
        tokens.push(current);
        current = "";
      }
    } else {
      current += ch;
    }
  }
  if (current) tokens.push(current);

  let method = "GET";
  const headers = new Headers();
  let body: string | undefined;
  let url = "";
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t === "-X" && tokens[i + 1]) {
      method = tokens[++i]!.toUpperCase();
    } else if (t === "-H" && tokens[i + 1]) {
      const h = tokens[++i]!;
      const colon = h.indexOf(":");
      if (colon > 0) headers.set(h.slice(0, colon).trim(), h.slice(colon + 1).trim());
    } else if ((t === "-d" || t === "--data" || t === "--data-raw") && tokens[i + 1] !== undefined) {
      body = tokens[++i]!;
      if (method === "GET") method = "POST";
    } else if (!t.startsWith("-") && /^https?:\/\//.test(t)) {
      url = t;
    }
  }
  return new Request(url, { method, headers, ...(body !== undefined ? { body } : {}) });
}

describe("practice server documentation page", () => {
  test("appears in the menu directly after Bejelentkezés", () => {
    const hrefs = PAGES.map((p) => p.href);
    const loginIdx = hrefs.indexOf("/bejelentkezes");
    expect(loginIdx).toBeGreaterThanOrEqual(0);
    expect(PAGES[loginIdx + 1]).toEqual({ href: "/gyakorloszerver", label: "Gyakorlószerver" });
  });

  test("/gyakorloszerver contains every required section in order and exact examples", () => {
    const html = builtPage("/gyakorloszerver");
    const text = mainText(html);
    const headings = h2Titles(html);

    expect(headings).toEqual([
      "Mi ez?",
      "Indítás",
      "A saját fiókoddal",
      "Fiókok",
      "Címek és előtagok",
      "A gyakorlónap",
      "Helyzetek",
      "Mit válaszol és mit nem",
      "Példák négy nyelven",
      "Miben tér el vagy nem ismert",
    ]);

    expect(text).toContain("bun run practice");
    expect(text).toContain("Bun");

    for (const acc of practice.accounts) {
      expect(text).toContain(acc.user);
      expect(text).toContain(acc.password);
    }

    for (const prefix of ["/_ido/", "/_helyzet/", "/_szoba/", "/_gyakorlo/reset"]) {
      expect(text).toContain(prefix);
    }

    expect(text).toContain("2026/27");
    expect(text).toContain("/_ido/most");

    for (const s of situations) {
      expect(text).toContain(s.id);
      expect(text).toContain(s.title);
      if (s.source.note?.includes("Nem forrásból való")) {
        expect(text).toContain("Nem forrásból való");
      }
    }

    // Coverage total must match the dataset endpoint count
    expect(text).toContain(`${ds.endpoints.length}`);

    // Example snippets match files in examples/ verbatim
    for (const rel of [
      "examples/js/practice-fetch.mjs",
      "examples/dart/lib/practice_client.dart",
      "examples/python/practice_adapter.py",
      "examples/csharp/PracticeHandler.cs",
    ]) {
      const code = readFileSync(join(root, rel), "utf8").trim().replace(/\s+/g, " ");
      expect(text).toContain(code);
    }
  });
});

describe("endpoint pages practice curl blocks", () => {
  const ANSWERED_SAMPLE_IDS = [
    "mobile/sajat-ertekelesek",
    "mobile/sajat-ertekelesek-bizonyitvany",
    "mobile/sajat-ertekelesek-nembizonyitvany",
    "mobile/sajat-ertekelesek-atlagok-tantargyiatlagok",
    "mobile/sajat-ertekelesek-atlagok-osztalyatlagok",
    "mobile/sajat-orarendelemek",
    "mobile/sajat-mulasztasok",
    "mobile/sajat-igazolasok",
    "mobile/sajat-hazifeladatok",
    "mobile/sajat-bejelentettszamonkeresek",
    "mobile/sajat-feljegyzesek",
    "mobile/sajat-faliujsagelemek",
    "mobile/sajat-tanuloadatlap",
    "mobile/sajat-osztalycsoportok",
    "mobile/sajat-fogadoorak",
    "mobile/intezmenyek-tanevrendjeelemek",
    "eadmin/kommunikacio-postaladaelemek-sajat",
    "eadmin/kommunikacio-uzenetek-kuldhetok-korlat",
    "global/intezmenyek-kreta-publikus",
    "config/configuration-configurationdescriptor-json",
  ];

  test("answered endpoints have Kipróbálás a gyakorlószerveren with anna token, unanswered do not", () => {
    for (const id of ANSWERED_SAMPLE_IDS) {
      const curl = extractPracticeCurl(builtPage(`/vegpontok/${id}`));
      expect(curl, `Missing curl block on ${id}`).toBeDefined();
      if (id.startsWith("global/") || id.startsWith("config/")) expect(curl!).not.toContain("Authorization");
      else expect(curl!).toContain(annaToken);
    }
    for (const login of ["idp/connect-token", "idp/connect-revocation", "idp/connect-authorize"])
      expect(extractPracticeCurl(builtPage(`/vegpontok/${login}`))).toBeUndefined();

    for (const uncovered of [
      "web/adminisztracio-belepeskezelo",
      "dkt-mobil/intezmenyek-gondviselok-jogositvany-kepzesjelentkezes",
      "mobile/sajat-rendszeruzenetek",
    ]) {
      expect(extractPracticeCurl(builtPage(`/vegpontok/${uncovered}`))).toBeUndefined();
    }
  });

  test("20 endpoint curl commands succeed (2xx) against the practice server", async () => {
    const server = createPracticeServer({ dataset: ds, practice, mode: "local" });
    for (const id of ANSWERED_SAMPLE_IDS) {
      const cmd = extractPracticeCurl(builtPage(`/vegpontok/${id}`));
      expect(cmd, `Missing curl command for ${id}`).toBeDefined();
      const req = parseCurlCommand(cmd!);
      const res = await server(req);
      expect({ id, status: res.status }).toEqual({ id, status: 200 });
    }
  });
});
