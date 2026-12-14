using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Xunit;
using Xunit.Abstractions;

namespace Practice.Tests;

public class ClientTests
{
    private readonly ITestOutputHelper _output;

    public ClientTests(ITestOutputHelper output) => _output = output;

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
        Assert.True(match.Success, $"Missing input {name}");
        return WebUtility.HtmlDecode(match.Groups[1].Value);
    }

    [Fact]
    public async Task Login_Reads_Grades_Refreshes_And_Blocks_Unknown_Hosts()
    {
        var baseEnv = Environment.GetEnvironmentVariable("PRACTICE_BASE");
        Assert.False(string.IsNullOrEmpty(baseEnv), "PRACTICE_BASE environment variable is required");
        var baseUri = new Uri(baseEnv);

        var cookieHandler = new HttpClientHandler
        {
            AllowAutoRedirect = false,
            CookieContainer = new CookieContainer(),
        };
        var counter = new CountingHandler(cookieHandler);
        using var client = new HttpClient(new PracticeHandler(baseUri, counter));

        var ex1 = await Assert.ThrowsAsync<InvalidOperationException>(
            () => client.GetAsync("https://example.com/test"));
        Assert.Contains("A gyakorló segéd nem enged ki kérést ide: example.com", ex1.Message);

        var ex2 = await Assert.ThrowsAsync<InvalidOperationException>(
            () => client.GetAsync("https://e-kreta.hu.example.com/test"));
        Assert.Contains("A gyakorló segéd nem enged ki kérést ide: e-kreta.hu.example.com", ex2.Message);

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
            var exRedir = await Assert.ThrowsAsync<InvalidOperationException>(
                () => redirClient.GetAsync("https://idp.e-kreta.hu/test"));
            Assert.Contains("A gyakorló segéd nem enged ki kérést ide: example.com", exRedir.Message);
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
        Assert.Equal(HttpStatusCode.OK, step1.StatusCode);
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
        Assert.Equal(HttpStatusCode.OK, step2.StatusCode);
        var finalUri = step2.RequestMessage?.RequestUri;
        Assert.NotNull(finalUri);
        var codeMatch = Regex.Match(finalUri!.Query, @"[?&]code=([^&]+)");
        Assert.True(codeMatch.Success, $"Missing code in {finalUri}");
        var code = Uri.UnescapeDataString(codeMatch.Groups[1].Value);

        var tokenRes = await client.PostAsync("https://idp.e-kreta.hu/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["client_id"] = clientId,
            ["redirect_uri"] = redirectUri,
            ["code"] = code,
            ["code_verifier"] = verifier,
        }));
        Assert.Equal(HttpStatusCode.OK, tokenRes.StatusCode);
        using var tokDoc = JsonDocument.Parse(await tokenRes.Content.ReadAsStringAsync());
        var accessToken = tokDoc.RootElement.GetProperty("access_token").GetString()!;
        var refreshToken = tokDoc.RootElement.GetProperty("refresh_token").GetString()!;

        var gradesReq = new HttpRequestMessage(HttpMethod.Get, "https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek");
        gradesReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        var gradesRes = await client.SendAsync(gradesReq);
        Assert.Equal(HttpStatusCode.OK, gradesRes.StatusCode);
        using var gradesDoc = JsonDocument.Parse(await gradesRes.Content.ReadAsStringAsync());
        Assert.True(gradesDoc.RootElement.GetArrayLength() > 0);

        var refreshRes = await client.PostAsync("https://idp.e-kreta.hu/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "refresh_token",
            ["client_id"] = clientId,
            ["refresh_token"] = refreshToken,
        }));
        Assert.Equal(HttpStatusCode.OK, refreshRes.StatusCode);
        using var refDoc = JsonDocument.Parse(await refreshRes.Content.ReadAsStringAsync());
        var accessToken2 = refDoc.RootElement.GetProperty("access_token").GetString()!;

        var ttReq = new HttpRequestMessage(HttpMethod.Get, "https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/OrarendElemek");
        ttReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken2);
        var ttRes = await client.SendAsync(ttReq);
        Assert.Equal(HttpStatusCode.OK, ttRes.StatusCode);
        using var ttDoc = JsonDocument.Parse(await ttRes.Content.ReadAsStringAsync());
        Assert.True(ttDoc.RootElement.GetArrayLength() > 0);

        using var expiredClient = new HttpClient(new PracticeHandler(new Uri($"{baseUri.GetLeftPart(UriPartial.Authority)}/_helyzet/lejart-token"), counter));
        var expReq = new HttpRequestMessage(HttpMethod.Get, "https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek");
        expReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        var expRes = await expiredClient.SendAsync(expReq);
        Assert.Equal(HttpStatusCode.Unauthorized, expRes.StatusCode);

        _output.WriteLine($"REQUESTS={counter.Count}");
    }
}
