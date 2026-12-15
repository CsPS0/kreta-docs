import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type Key = { key: string; matches(header: string | null): boolean };

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The run's key: shaped like a Kréta token so clients that read it still work, with placeholder claims only. */
export function createKey(now: Date): Key {
  const iat = Math.floor(now.getTime() / 1000);
  const body = `${part({ alg: "HS256", typ: "JWT" })}.${part({
    iss: "kreta-docs-real",
    "kreta:institute_code": "gyakorloiskola",
    "kreta:user_name": "valodi-fiok",
    role: "Tanulo",
    iat,
    exp: iat + 12 * 3600,
  })}`;
  const key = `${body}.${createHmac("sha256", randomBytes(32)).update(body).digest("base64url")}`;
  const wanted = Buffer.from(`Bearer ${key}`);
  return {
    key,
    matches(header) {
      const given = Buffer.from(header ?? "");
      return given.length === wanted.length && timingSafeEqual(given, wanted);
    },
  };
}
