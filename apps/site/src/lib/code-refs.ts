/**
 * An app of the data, a file in it, the line, and a piece of text that stands on that line.
 * `bun run collect evidence` compares the text with the version we read, so a wrong line does not go unseen.
 */
export type CodeRef = readonly [app: string, file: string, line: number, text: string];

const RADIR_DOCS = "web/public/kreta-api/index.html";
const STUDENT_LOGIN = "KretaStudent/App/Authentication/OIDCAuthenticator.swift";

/** Where the statements of the text pages come from, by the statement they stand under. */
export const CODE_REFS = {
  // /bejelentkezes
  officialPage: [
    ["radir", "RadirKit/Sources/RadirKit/Kreta/LoginRequest.swift", 14, "connect/authorize"],
    ["radir", RADIR_DOCS, 127, "code_verifier"],
    ["kreta-ora", "README.md", 56, "egyező `state`"],
  ],
  clientName: [
    ["kreta-ora", "README.md", 54, "/ellenorzo-student/prod/oauthredirect"],
    ["kreta-api", "README.md", 81, "diákkliens"],
  ],
  extraSteps: [
    ["folio", "folio_mobile_ui/lib/screens/login/login_screen.dart", 727, "_onTwoFactorRequired()"],
    ["pala", "lib/api/client.dart", 45, "asks for a step the user chose"],
    ["kreta-student-ios-app", STUDENT_LOGIN, 42, "Never attempts to bypass CAPTCHAs"],
    ["ekreta-caldav", "README.md", 86, "sign in manually"],
  ],
  storage: [["kreta-ora", "README.md", 58, "Keystore"]],
  tokenLife: [
    ["kreta-api", "README.md", 61, "30 percig"],
    ["radir", RADIR_DOCS, 226, "30 percig"],
  ],
  renewal: [
    ["kreta-tui", "src/api/auth.rs", 86, "seconds(30)"],
    ["pala", "extension/shared/kreta_api.js", 1016, "within 2 minutes"],
    ["radir", RADIR_DOCS, 212, "a régi refresh token ezután érvénytelen"],
    ["radir", RADIR_DOCS, 227, "csak egy frissítés fusson"],
    ["radir", RADIR_DOCS, 451, "%2B"],
  ],
  status401: [
    ["kreta-tui", "src/api/client.rs", 57, "retrying once with a fresh token on 401"],
    ["radir", "RadirKit/Sources/RadirKit/Kreta/KretaSession.swift", 48, "statusCode == 401"],
    ["uzenofuzet", "core/src/kreta/client.ts", 130, "status === 401"],
    ["sulihub", "kreta_api.py", 573, "status_code == 401"],
    ["grafit", "app/src/main/java/hu/grafit/data/KretaSync.kt", 106, "== 401"],
    ["firka", "firka/lib/api/client/kreta_client.dart", 423, "statusCode == 401"],
  ],
  status498: [
    ["webkreta", "src/http/transport.ts", 12, "[401, 498]"],
    ["webkreta", "src/http/retry-session.ts", 10, "isSessionExpiredError"],
  ],
  status403: [
    ["grafit", "app/src/main/java/hu/grafit/data/KretaApi.kt", 56, "status == 403"],
    ["micr0softstore-kreten", "api_diagnostics.py", 36, "status == 403"],
    ["kreten-desktop", "crates/kreten-core/src/sync.rs", 280, "Error::Http(403)"],
    ["okos-kreta", "custom_components/okos_kreta/api.py", 285, "(401, 403)"],
    ["kreta-homeassistant", "custom_components/kreta/api/client.py", 432, "{401, 403}"],
    ["kretasync", "src/kreta/client.ts", 153, "res.status === 403"],
    ["nexus-chat", "src/lib/kreta/server.ts", 140, "res.status === 403"],
    ["kreta-student-ios-app", "KretaStudent/App/Networking/KretaAPIClient.swift", 126, "statusCode == 403"],
    ["kreta-plusz", "kreta_plusz/kreta.py", 325, "(429, 403)"],
  ],
  refusedRenewal: [
    ["radir", RADIR_DOCS, 212, "invalid_grant"],
    ["radir", RADIR_DOCS, 451, "invalid_grant"],
    ["pala", "lib/api/client.dart", 944, "the refresh token is dead"],
  ],
  logout: [["pala", "app/lib/state/app_model.dart", 270, "revoked refresh token cannot be reused"]],
  ownForm: [
    ["radir", RADIR_DOCS, 147, "Mobilappban ne így csináld"],
    ["radir", RADIR_DOCS, 152, "g-recaptcha"],
    ["kreta-tui", "src/api/auth.rs", 213, "Headless login"],
  ],
  password: [
    ["radir", RADIR_DOCS, 440, "grant_type=password"],
    ["radir", RADIR_DOCS, 442, "/idp/api/v1/Token"],
  ],
  webPortal: [
    ["webkreta", "README.md", 572, "renews its service session"],
    ["kreta-student-ios-app", STUDENT_LOGIN, 30, "session cookies"],
  ],
  // /szabalyok
  answers: [["pala", "docs/DEV.md", 54, "A Kréta API sajátosságai"]],
  rules: [["pala", "docs/DEV.md", 62, "Számítási szabályok"]],
  lateness: [["pala", "lib/rules/absence_rules.dart", 51, "delayMinutes ?? 0) > 0"]],
} as const satisfies Record<string, readonly CodeRef[]>;
