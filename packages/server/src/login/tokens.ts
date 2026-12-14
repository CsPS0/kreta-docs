import { createHmac, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { loadPractice, type Account, type Practice } from "../practice.ts";

const SIGNING_SECRET = "gyakorlo-nem-titkos-alairas-2026";
const TOKEN_TTL_SECONDS = 1800;
const FIXED_IAT = 1767225600; // 2026-01-01T00:00:00Z
const FIXED_EXP = 4070908800; // 2099-01-01T00:00:00Z

type AccountIds = {
  studentId: string;
  instituteUserId: string;
  tutelaryId?: string;
};

const KNOWN_IDS: Record<string, AccountIds> = {
  "minta.anna": { studentId: "1001", instituteUserId: "1001" },
  "szulo.minta.anna": { studentId: "1001", instituteUserId: "2001", tutelaryId: "3001" },
  "minta.mate": { studentId: "1002", instituteUserId: "1002" },
  "szulo.minta.mate": { studentId: "1002", instituteUserId: "2002", tutelaryId: "3001" },
  "proba.bence": { studentId: "1003", instituteUserId: "1003" },
  "pelda.lili": { studentId: "1004", instituteUserId: "1004" },
  "ures.ede": { studentId: "1005", instituteUserId: "1005" },
};

let defaultPractice: Practice | undefined;
function getDefaultPractice(): Practice {
  if (!defaultPractice) {
    defaultPractice = loadPractice(join(import.meta.dir, "..", "..", "..", "data", "practice"));
  }
  return defaultPractice;
}

function idsFor(account: Account): AccountIds {
  const known = KNOWN_IDS[account.user];
  if (known) return known;
  return {
    studentId: `9${account.person}`,
    instituteUserId: `9${account.user}`,
    ...(account.role === "Gondviselo" ? { tutelaryId: `8${account.person}` } : {}),
  };
}

function b64urlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function signHs256(headerAndPayload: string): string {
  return createHmac("sha256", SIGNING_SECRET).update(headerAndPayload).digest("base64url");
}

function buildJwt(payload: Record<string, unknown>): string {
  const head = b64urlJson({ alg: "HS256", typ: "JWT" });
  const body = b64urlJson(payload);
  const signingInput = `${head}.${body}`;
  return `${signingInput}.${signHs256(signingInput)}`;
}

function buildClaims(account: Account, iat: number, exp: number): Record<string, unknown> {
  const ids = idsFor(account);
  const claims: Record<string, unknown> = {
    "kreta:institute_code": "gyakorloiskola",
    "kreta:user_name": account.user,
    "kreta:institute_user_id": ids.instituteUserId,
    "kreta:school_year_id": "20262027",
    "kreta:institute_user_unique_id": `gyakorlo-iu-${ids.instituteUserId}`,
    "kreta:user_type": account.role,
    "kreta:student_id": ids.studentId,
    "kreta:institute_user_idp_unique_id": `gyakorlo-idp-${account.user}`,
    "kreta:school_year_unique_id": "gyakorlo-sy-20262027",
    role: account.role,
    sub: account.user,
    iat,
    exp,
  };
  if (account.role === "Gondviselo") {
    claims["kreta:tutelary_id"] = ids.tutelaryId ?? `8${account.person}`;
  }
  return claims;
}

/** Signs a short-lived (1800s) HS256 practice access token using the real clock. */
export function signToken(account: Account, realNow: Date): string {
  const iat = Math.floor(realNow.getTime() / 1000);
  return buildJwt(buildClaims(account, iat, iat + TOKEN_TTL_SECONDS));
}

/** Signs a minimal OIDC id_token for IdpToken responses. */
export function signIdToken(account: Account, realNow: Date, nonce?: string): string {
  const iat = Math.floor(realNow.getTime() / 1000);
  const payload: Record<string, unknown> = {
    sub: account.user,
    name: account.user,
    role: account.role,
    iat,
    exp: iat + TOKEN_TTL_SECONDS,
  };
  if (nonce) payload.nonce = nonce;
  return buildJwt(payload);
}

/** Verifies a Bearer Authorization header and resolves the matching practice account. */
export function readToken(
  header: string | null,
  realNow: Date,
  practice: Practice = getDefaultPractice(),
): Account | "missing" | "expired" | "foreign" {
  if (!header || !header.trim()) return "missing";
  const bearer = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!bearer) return "foreign";

  const parts = bearer[1]!.split(".");
  if (parts.length !== 3) return "foreign";

  const [head, body, sig] = parts;
  if (!head || !body || !sig) return "foreign";

  const expectedSig = signHs256(`${head}.${body}`);
  const actualBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return "foreign";
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Record<string, unknown>;
  } catch {
    return "foreign";
  }

  if (payload["kreta:institute_code"] !== "gyakorloiskola") return "foreign";
  const userName = payload["kreta:user_name"];
  if (typeof userName !== "string") return "foreign";

  const account = practice.accounts.find((a) => a.user === userName);
  if (!account) return "foreign";

  const exp = payload.exp;
  if (typeof exp !== "number" || !Number.isFinite(exp)) return "foreign";
  if (Math.floor(realNow.getTime() / 1000) >= exp) return "expired";

  return account;
}

/** Builds deterministic non-expiring (2099) tokens keyed by practice username. */
export function fixedTokens(practice: Practice): Record<string, string> {
  const out: Record<string, string> = {};
  for (const account of practice.accounts) {
    out[account.user] = buildJwt(buildClaims(account, FIXED_IAT, FIXED_EXP));
  }
  return out;
}
