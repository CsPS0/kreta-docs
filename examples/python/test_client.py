import base64
import hashlib
import html as html_lib
import http.cookiejar
import http.server
import json
import os
import re
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request

from practice_adapter import PracticeAdapter, practice_opener


class CountingHandler(urllib.request.HTTPHandler):
    def __init__(self):
        super().__init__()
        self.count = 0

    def http_open(self, req):
        self.count += 1
        return super().http_open(req)


class NoHttps(urllib.request.HTTPSHandler):
    """Takes the place of urllib's https handler: an https request that was not rewritten fails here."""

    def https_open(self, req):
        raise AssertionError(f"https request left the helper: {req.host}")


class RedirectLeakServer(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(302)
        self.send_header("Location", "https://example.com/leak")
        self.end_headers()

    def log_message(self, format, *args):
        pass


class PracticePythonClientTest(unittest.TestCase):
    def test_login_and_api_flow(self):
        base = os.environ.get("PRACTICE_BASE")
        self.assertTrue(base, "PRACTICE_BASE environment variable is required")

        jar = http.cookiejar.CookieJar()
        counter = CountingHandler()
        opener = practice_opener(base, urllib.request.HTTPCookieProcessor(jar), counter, NoHttps())

        with self.assertRaisesRegex(ValueError, "A gyakorló segéd nem enged ki kérést ide: example.com"):
            opener.open("https://example.com/test")
        with self.assertRaisesRegex(ValueError, "A gyakorló segéd nem enged ki kérést ide: e-kreta.hu.example.com"):
            opener.open("https://e-kreta.hu.example.com/test")
        for url in ("https://xe-kreta.hu/x", "https://e-kreta.hu@example.com/x", "https://E-KRETA.HU.example.com/x"):
            with self.assertRaisesRegex(ValueError, "A gyakorló segéd nem enged ki kérést ide"):
                opener.open(url)
        with self.assertRaisesRegex(ValueError, "A gyakorló segéd nem enged ki kérést ide"):
            opener.open("ftp://127.0.0.1:1/x")
        with self.assertRaisesRegex(ValueError, "A gyakorló segéd nem enged ki kérést ide"):
            opener.open("file:///C:/Windows/win.ini")
        with self.assertRaisesRegex(ValueError, "A gyakorló segéd nem enged ki kérést ide"):
            opener.open("data:,x")

        # Also check PracticeAdapter host rewriting/blocking
        adapter = PracticeAdapter(base)
        self.assertTrue(adapter.rewrite("https://idp.e-kreta.hu/connect/token").startswith(base))
        with self.assertRaisesRegex(ValueError, "A gyakorló segéd nem enged ki kérést ide: example.com"):
            adapter.rewrite("https://example.com/x")
        try:
            import requests
        except ImportError:
            print("requests is not installed: PracticeAdapter.send is not run", flush=True)
        else:
            session = requests.Session()
            session.mount("http://", adapter)
            session.mount("https://", adapter)
            self.assertEqual(session.get("https://idp.e-kreta.hu/nonce").status_code, 200)
            counter.count += 1  # the server counted it, urllib did not
            with self.assertRaisesRegex(ValueError, "A gyakorló segéd nem enged ki kérést ide: example.com"):
                session.get("https://example.com/x")

        # Check 3xx redirect blocking
        srv = http.server.HTTPServer(("127.0.0.1", 0), RedirectLeakServer)
        thread = threading.Thread(target=srv.handle_request, daemon=True)
        thread.start()
        try:
            redir_opener = practice_opener(f"http://127.0.0.1:{srv.server_port}")
            with self.assertRaisesRegex(ValueError, "A gyakorló segéd nem enged ki kérést ide: example.com"):
                redir_opener.open("https://idp.e-kreta.hu/redir")
        finally:
            srv.server_close()

        verifier = "py-teszt-pkce-verifier-0123456789abcdef0123456"
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
        redirect_uri = "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect"
        client_id = "kreta-ellenorzo-student-mobile-ios"

        auth_query = urllib.parse.urlencode(
            {
                "prompt": "login",
                "nonce": "n1",
                "response_type": "code",
                "code_challenge_method": "S256",
                "scope": "openid email offline_access kreta-ellenorzo-webapi.public",
                "code_challenge": challenge,
                "redirect_uri": redirect_uri,
                "client_id": client_id,
                "state": "st1",
            }
        )
        with opener.open(f"https://idp.e-kreta.hu/connect/authorize?{auth_query}") as step1:
            self.assertEqual(step1.status, 200)
            body = step1.read().decode("utf-8")

        csrf = re.search(r'name="__RequestVerificationToken"[^>]+value="([^"]+)"', body).group(1)
        return_url = html_lib.unescape(re.search(r'name="ReturnUrl"[^>]+value="([^"]+)"', body).group(1))

        form = urllib.parse.urlencode(
            {
                "__RequestVerificationToken": csrf,
                "ReturnUrl": return_url,
                "ClientId": client_id,
                "UserName": "minta.anna",
                "Password": "gyakorlo",
                "InstituteCode": "gyakorloiskola",
                "loginType": "InstituteLogin",
            }
        ).encode("utf-8")
        with opener.open(urllib.request.Request("https://idp.e-kreta.hu/Account/Login", data=form)) as step2:
            self.assertEqual(step2.status, 200)
            final_url = step2.geturl()

        code = urllib.parse.parse_qs(urllib.parse.urlparse(final_url).query)["code"][0]
        self.assertTrue(code)

        token_body = urllib.parse.urlencode(
            {
                "grant_type": "authorization_code",
                "client_id": client_id,
                "redirect_uri": redirect_uri,
                "code": code,
                "code_verifier": verifier,
            }
        ).encode("utf-8")
        with opener.open(urllib.request.Request("https://idp.e-kreta.hu/connect/token", data=token_body)) as tok_res:
            tokens = json.loads(tok_res.read().decode("utf-8"))

        grades_req = urllib.request.Request(
            "https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek",
            headers={"Authorization": f"Bearer {tokens['access_token']}"},
        )
        with opener.open(grades_req) as grades_res:
            grades = json.loads(grades_res.read().decode("utf-8"))
        self.assertGreater(len(grades), 0)

        refresh_body = urllib.parse.urlencode(
            {
                "grant_type": "refresh_token",
                "client_id": client_id,
                "refresh_token": tokens["refresh_token"],
            }
        ).encode("utf-8")
        with opener.open(urllib.request.Request("https://idp.e-kreta.hu/connect/token", data=refresh_body)) as ref_res:
            refreshed = json.loads(ref_res.read().decode("utf-8"))

        tt_req = urllib.request.Request(
            "https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/OrarendElemek",
            headers={"Authorization": f"Bearer {refreshed['access_token']}"},
        )
        with opener.open(tt_req) as tt_res:
            lessons = json.loads(tt_res.read().decode("utf-8"))
        self.assertGreater(len(lessons), 0)

        parsed_base = urllib.parse.urlparse(base)
        expired_opener = practice_opener(
            f"{parsed_base.scheme}://{parsed_base.netloc}/_helyzet/lejart-token",
            counter,
        )
        expired_req = urllib.request.Request(
            "https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek",
            headers={"Authorization": f"Bearer {tokens['access_token']}"},
        )
        with self.assertRaises(urllib.error.HTTPError) as ctx:
            expired_opener.open(expired_req)
        self.assertEqual(ctx.exception.code, 401)
        ctx.exception.close()

        print(f"REQUESTS={counter.count}", flush=True)


if __name__ == "__main__":
    unittest.main()
