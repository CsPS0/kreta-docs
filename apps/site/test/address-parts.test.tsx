import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AddressParts } from "@/components/AddressParts";

const plain = (html: string) => html.replace(/<\/(dt|dd)>/g, "|").replace(/<[^>]*>/g, "");

test("names the school's host, the group and the endpoint", () =>
  expect(plain(renderToStaticMarkup(
    <AddressParts host="school" path="/ellenorzo/v3/sajat/Ertekelesek" group="mobile" title="Értékelések" />,
  ))).toBe("iskola.e-kreta.hu|az iskola saját címe|/ellenorzo/v3/sajat|Mobil API|/Ertekelesek|Értékelések|"));

test("without a title the last part is called the endpoint itself", () =>
  expect(plain(renderToStaticMarkup(<AddressParts host="idp.e-kreta.hu" path="/connect/token" group="idp" />)))
    .toBe("idp.e-kreta.hu|közös szerver|/connect|Bejelentkezés|/token|maga a végpont|"));

test("a path without a known beginning has two parts", () =>
  expect(plain(renderToStaticMarkup(<AddressParts host="idp.e-kreta.hu" path="/nonce" group="idp" />)))
    .toBe("idp.e-kreta.hu|közös szerver|/nonce|maga a végpont|"));

test("an address from the data is text, never markup", () =>
  expect(renderToStaticMarkup(<AddressParts host="school" path="/<script>alert(1)</script>" group="web" />))
    .not.toContain("<script"));
