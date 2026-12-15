import type { Account } from "../practice.ts";

/** Escapes HTML special characters so untrusted strings cannot break out of text or attributes. */
export function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function pageShell(title: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="hu">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 42rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; color: #1f2937; background: #f9fafb; }
  .notice { border-left: 4px solid #b45309; background: #fef3c7; padding: 0.75rem 1rem; margin-bottom: 1.25rem; }
  .validation-summary-errors { border-left: 4px solid #b91c1c; background: #fee2e2; color: #7f1d1d; padding: 0.75rem 1rem; margin-bottom: 1rem; }
  form { margin-bottom: 0.75rem; }
  button, a.btn { display: block; width: 100%; text-align: left; padding: 0.75rem 1rem; border: 1px solid #d1d5db; border-radius: 0.375rem; background: #ffffff; color: #111827; cursor: pointer; font-size: 1rem; text-decoration: none; box-sizing: border-box; }
  button:hover, a.btn:hover { background: #f3f4f6; }
  .meta { display: block; font-size: 0.875rem; color: #4b5563; }
  code { display: block; word-break: break-all; padding: 0.75rem; background: #e5e7eb; border-radius: 0.375rem; margin: 1rem 0; }
</style>
</head>
<body>
${body}
</body>
</html>`;
}

/** Renders the practice login page with account buttons and no visible username/password inputs. */
export function renderLoginPage(opts: {
  accounts: Account[];
  returnUrl: string;
  clientId: string;
  csrfToken: string;
  action: string;
  error?: string;
}): string {
  const errorBlock = opts.error
    ? `<div class="validation-summary-errors"><ul><li>${escapeHtml(opts.error)}</li></ul></div>`
    : "";

  const forms = opts.accounts
    .map(
      (acc) => `<form method="post" action="${escapeHtml(opts.action)}">
  <input type="hidden" name="__RequestVerificationToken" value="${escapeHtml(opts.csrfToken)}">
  <input type="hidden" name="ReturnUrl" value="${escapeHtml(opts.returnUrl)}">
  <input type="hidden" name="IsTemporaryLogin" value="False">
  <input type="hidden" name="ClientId" value="${escapeHtml(opts.clientId)}">
  <input type="hidden" name="UserName" value="${escapeHtml(acc.user)}">
  <input type="hidden" name="Password" value="${escapeHtml(acc.password)}">
  <input type="hidden" name="InstituteCode" value="gyakorloiskola">
  <input type="hidden" name="loginType" value="InstituteLogin">
  <button type="submit">
    <strong>${escapeHtml(acc.user)}</strong> (${escapeHtml(acc.role)})
    <span class="meta">${escapeHtml(acc.note)}</span>
  </button>
</form>`,
    )
    .join("\n");

  const body = `<h1>Gyakorló belépés</h1>
<p class="notice">Gyakorlószerver. Ide soha ne írj be valódi Kréta-adatot.</p>
${errorBlock}
<p>Válassz egy kitalált fiókot a belépéshez:</p>
${forms}`;

  return pageShell("Gyakorlószerver - Belépés", body);
}

/** Renders the landing page for Kréta's fixed mobile OAuth redirect URLs. */
export function renderOauthRedirectPage(kretaUrl: string): string {
  const escaped = escapeHtml(kretaUrl);
  const body = `<h1>Sikeres gyakorló belépés</h1>
<p>Ez a gyakorlószerver saját visszatérési oldala. Másold ki az alábbi kész Kréta-címet, vagy nyisd meg a gombbal:</p>
<code>${escaped}</code>
<p><a class="btn" href="${escaped}">Visszatérési cím megnyitása</a></p>`;

  return pageShell("Gyakorlószerver - Visszatérés", body);
}

/** Renders the practice logout confirmation page. */
export function renderLogoutPage(): string {
  const body = `<h1>Kijelentkezés</h1>
<p>Kijelentkeztél a gyakorlószerverből.</p>`;
  return pageShell("Gyakorlószerver - Kijelentkezés", body);
}

/** Renders the two-factor verification page for the ketfaktor situation. */
export function renderTwoFactorPage(opts: {
  returnUrl: string;
  clientId: string;
  csrfToken: string;
  action: string;
  error?: string;
}): string {
  const errorBlock = opts.error
    ? `<div class="validation-summary-errors"><ul><li>${escapeHtml(opts.error)}</li></ul></div>`
    : "";
  const body = `<h1>Kétfaktoros hitelesítés</h1>
<p class="notice">Gyakorlószerver. A kétfaktoros helyzet tesztkódja: <strong>123456</strong>.</p>
${errorBlock}
<form method="post" action="${escapeHtml(opts.action)}">
  <input type="hidden" name="__RequestVerificationToken" value="${escapeHtml(opts.csrfToken)}">
  <input type="hidden" name="ReturnUrl" value="${escapeHtml(opts.returnUrl)}">
  <input type="hidden" name="ClientId" value="${escapeHtml(opts.clientId)}">
  <input type="hidden" name="VerificationType" value="Totp">
  <input type="hidden" name="IsRecoveryCode" value="False">
  <input type="hidden" name="PredefinedVerificationValue" value="">
  <input type="hidden" name="VerificationValue" value="1">
  <input type="hidden" name="VerificationValue" value="2">
  <input type="hidden" name="VerificationValue" value="3">
  <input type="hidden" name="VerificationValue" value="4">
  <input type="hidden" name="VerificationValue" value="5">
  <input type="hidden" name="VerificationValue" value="6">
  <button type="submit">Folytatás a 123456 kóddal</button>
</form>`;
  return pageShell("Gyakorlószerver - Kétfaktoros belépés", body);
}

/** Renders a 200 HTML page with a link to the authorize callback for the belepes-200 situation. */
export function renderLogin200Page(callbackUrl: string): string {
  const escaped = escapeHtml(callbackUrl);
  const body = `<h1>Belépés megerősítése</h1>
<p>A belépés sikeres. Folytasd az alábbi hivatkozáson:</p>
<p><a class="btn" href="${escaped}">Tovább a visszahíváshoz</a></p>`;
  return pageShell("Gyakorlószerver - Folytatás", body);
}
