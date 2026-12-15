using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using NUnit.Framework;

namespace Practice.Tests;

public class ClientTests
{
    private sealed class CountingHandler(HttpMessageHandler inner) : DelegatingHandler(inner)
    {
        public int Count { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Count++;
            return base.SendAsync(request, ct);
        }
    }

    private static string ExtractInput(string html, string name)
    {
        var match = Regex.Match(html, $"name=\"{Regex.Escape(name)}\"[^>]+value=\"([^\"]+)\"");
        Assert.That(match.Success, Is.True, $"Missing input {name}");
        return WebUtility.HtmlDecode(match.Groups[1].Value);
    }

    [Test]
    public async Task Login_Reads_Grades_Refreshes_And_Blocks_Unknown_Hosts()
    {
        var baseEnv = Environment.GetEnvironmentVariable("PRACTICE_BASE");
        Assert.That(baseEnv, Is.Not.Null.And.Not.Empty, "PRACTICE_BASE environment variable is required");
        var baseUri = new Uri(baseEnv);

        var cookieHandler = new HttpClientHandler
        {
            AllowAutoRedirect = false,
            CookieContainer = new CookieContainer(),
        };
        var counter = new CountingHandler(cookieHandler);
        using var client = new HttpClient(new PracticeHandler(baseUri, counter));

        var ex1 = Assert.ThrowsAsync<InvalidOperationException>(
            () => client.GetAsync("https://example.com/test"));
        Assert.That(ex1!.Message, Does.Contain("A gyakorló segéd nem enged ki kérést ide: example.com"));

        var ex2 = Assert.ThrowsAsync<InvalidOperationException>(
            () => client.GetAsync("https://e-kreta.hu.example.com/test"));
        Assert.That(ex2!.Message, Does.Contain("A gyakorló segéd nem enged ki kérést ide: e-kreta.hu.example.com"));

        foreach (var url in new[] { "https://xe-kreta.hu/x", "https://e-kreta.hu@example.com/x", "https://E-KRETA.HU.example.com/x" })
        {
            var exLook = Assert.ThrowsAsync<InvalidOperationException>(() => client.GetAsync(url));
            Assert.That(exLook!.Message, Does.Contain("A gyakorló segéd nem enged ki kérést ide"));
        }

        var following = new HttpClientHandler();
        using (new HttpClient(new PracticeHandler(baseUri, following)))
            Assert.That(following.AllowAutoRedirect, Is.False, "the inner handler must not follow redirects itself");

        // Verify 3xx redirect to external host throws
        using var listener = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var redirPort = ((IPEndPoint)listener.LocalEndpoint).Port;
        var acceptTask = Task.Run(async () =>
        {
            using var sock = await listener.AcceptTcpClientAsync();
            await using var stream = sock.GetStream();
            var buf = new byte[1024];
            _ = await stream.ReadAsync(buf);
            var resp = "HTTP/1.1 302 Found\r\nLocation: https://example.com/leak\r\nContent-Length: 0\r\n\r\n"u8.ToArray();
            await stream.WriteAsync(resp);
        });
        using (var redirClient = new HttpClient(new PracticeHandler(new Uri($"http://127.0.0.1:{redirPort}"))))
        {
            var exRedir = Assert.ThrowsAsync<InvalidOperationException>(
                () => redirClient.GetAsync("https://idp.e-kreta.hu/test"));
            Assert.That(exRedir!.Message, Does.Contain("A gyakorló segéd nem enged ki kérést ide: example.com"));
        }
        await acceptTask;

        const string verifier = "csharp-teszt-pkce-verifier-0123456789abcdef01";
        var hash = SHA256.HashData(Encoding.ASCII.GetBytes(verifier));
        var challenge = Convert.ToBase64String(hash).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        const string redirectUri = "https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect";
        const string clientId = "kreta-ellenorzo-student-mobile-ios";

        var authUrl =
            $"https://idp.e-kreta.hu/connect/authorize?prompt=login&nonce=n1&response_type=code" +
            $"&code_challenge_method=S256&scope={Uri.EscapeDataString("openid email offline_access kreta-ellenorzo-webapi.public")}" +
            $"&code_challenge={challenge}&redirect_uri={Uri.EscapeDataString(redirectUri)}&client_id={clientId}&state=st1";

        var step1 = await client.GetAsync(authUrl);
        Assert.That(step1.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        var html = await step1.Content.ReadAsStringAsync();
        var csrf = ExtractInput(html, "__RequestVerificationToken");
        var returnUrl = ExtractInput(html, "ReturnUrl");

        var loginForm = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["__RequestVerificationToken"] = csrf,
            ["ReturnUrl"] = returnUrl,
            ["ClientId"] = clientId,
            ["UserName"] = "minta.anna",
            ["Password"] = "gyakorlo",
            ["InstituteCode"] = "gyakorloiskola",
            ["loginType"] = "InstituteLogin",
        });
        var step2 = await client.PostAsync("https://idp.e-kreta.hu/Account/Login", loginForm);
        Assert.That(step2.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        var finalUri = step2.RequestMessage?.RequestUri;
        Assert.That(finalUri, Is.Not.Null);
        var codeMatch = Regex.Match(finalUri!.Query, @"[?&]code=([^&]+)");
        Assert.That(codeMatch.Success, Is.True, $"Missing code in {finalUri}");
        var code = Uri.UnescapeDataString(codeMatch.Groups[1].Value);

        var tokenRes = await client.PostAsync("https://idp.e-kreta.hu/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["client_id"] = clientId,
            ["redirect_uri"] = redirectUri,
            ["code"] = code,
            ["code_verifier"] = verifier,
        }));
        Assert.That(tokenRes.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        using var tokDoc = JsonDocument.Parse(await tokenRes.Content.ReadAsStringAsync());
        var accessToken = tokDoc.RootElement.GetProperty("access_token").GetString()!;
        var refreshToken = tokDoc.RootElement.GetProperty("refresh_token").GetString()!;

        var gradesReq = new HttpRequestMessage(HttpMethod.Get, "https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek");
        gradesReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        var gradesRes = await client.SendAsync(gradesReq);
        Assert.That(gradesRes.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        using var gradesDoc = JsonDocument.Parse(await gradesRes.Content.ReadAsStringAsync());
        Assert.That(gradesDoc.RootElement.GetArrayLength() > 0, Is.True);

        var refreshRes = await client.PostAsync("https://idp.e-kreta.hu/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["client_id"] = clientId,
            ["refresh_token"] = refreshToken,
        }));
        Assert.That(refreshRes.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        using var refDoc = JsonDocument.Parse(await refreshRes.Content.ReadAsStringAsync());
        var accessToken2 = refDoc.RootElement.GetProperty("access_token").GetString()!;

        var ttReq = new HttpRequestMessage(HttpMethod.Get, "https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/OrarendElemek");
        ttReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken2);
        var ttRes = await client.SendAsync(ttReq);
        Assert.That(ttRes.StatusCode, Is.EqualTo(HttpStatusCode.OK));
        using var ttDoc = JsonDocument.Parse(await ttRes.Content.ReadAsStringAsync());
        Assert.That(ttDoc.RootElement.GetArrayLength() > 0, Is.True);

        using var expiredClient = new HttpClient(new PracticeHandler(new Uri($"{baseUri.GetLeftPart(UriPartial.Authority)}/_helyzet/lejart-token"), counter));
        var expReq = new HttpRequestMessage(HttpMethod.Get, "https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek");
        expReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        var expRes = await expiredClient.SendAsync(expReq);
        Assert.That(expRes.StatusCode, Is.EqualTo(HttpStatusCode.Unauthorized));

        TestContext.Progress.WriteLine($"REQUESTS={counter.Count}");
    }
}
