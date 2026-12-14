import { randomBytes } from "node:crypto";
import { jsonAnswer, practiceError } from "../answer.ts";
import type { Answerer, Call } from "../handler.ts";
import type { Practice } from "../practice.ts";
import { escapeHtml } from "./page.ts";

function matchesSchool(query: string, practice: Practice): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  const { code, name, omId } = practice.calendar.school;
  return (
    code.toLowerCase().includes(q) ||
    name.toLowerCase().includes(q) ||
    omId.toLowerCase().includes(q)
  );
}

function schoolDropdownHtml(practice: Practice): string {
  const { code, name, omId } = practice.calendar.school;
  return `<li><a class="dropdown-item" data-val="${escapeHtml(code)}">${escapeHtml(name)} (${escapeHtml(code)} - ${escapeHtml(omId)})</a></li>`;
}

export function registerDiscoveryAndSearchAnswerers(map: Map<string, Answerer>, practice: Practice): void {
  map.set("GET idp/well-known-openid-configuration", (call: Call) => {
    const issuer = `${call.origin}${call.base}`;
    return jsonAnswer({
      issuer,
      authorization_endpoint: `${issuer}/connect/authorize`,
      token_endpoint: `${issuer}/connect/token`,
    });
  });

  map.set("GET idp/nonce", () => {
    return new Response(randomBytes(16).toString("hex"), {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  });

  map.set("GET global/instituteselector-id", (call: Call) => {
    const search = call.params["keresés"] ?? call.params.id ?? Object.values(call.params)[0] ?? "";
    const html = matchesSchool(search, practice) ? schoolDropdownHtml(practice) : "";
    return new Response(html, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  });

  map.set("GET idp/logininstituteselector", (call: Call) => {
    const search = call.query.get("searchValue") ?? "";
    const html = matchesSchool(search, practice) ? schoolDropdownHtml(practice) : "";
    return new Response(html, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  });

  for (const key of [
    "GET idp/account-loginwithtwofactor",
    "POST idp/account-loginwithtwofactor",
    "POST idp/account-loginwithrecoverycode",
    "POST idp/account-loginwithtwofactorrecoverycode",
  ]) {
    map.set(key, () => practiceError(501, "nem-ismert", "A kétfaktoros belépés csak a megfelelő helyzetben érhető el."));
  }
}
