using System.Net;

public class PracticeHandler(Uri baseAddress, HttpMessageHandler? inner = null)
    : DelegatingHandler(NoAutoRedirect(inner ?? new HttpClientHandler { CookieContainer = new CookieContainer() }))
{
    // A handler that follows redirects itself would pass them by the host rule.
    private static HttpMessageHandler NoAutoRedirect(HttpMessageHandler handler)
    {
        var h = handler;
        while (h is DelegatingHandler d && d.InnerHandler is not null) h = d.InnerHandler;
        if (h is HttpClientHandler { AllowAutoRedirect: true } c) c.AllowAutoRedirect = false;
        else if (h is SocketsHttpHandler { AllowAutoRedirect: true } s) s.AllowAutoRedirect = false;
        return handler;
    }

    private Uri Rewrite(Uri uri)
    {
        var h = uri.Host.ToLowerInvariant();
        if ((uri.Scheme == "http" || uri.Scheme == "https") && uri.Authority.Equals(baseAddress.Authority, StringComparison.OrdinalIgnoreCase))
            return uri;
        var ok = h is "e-kreta.hu" or "ekreta.hu" or "kretamobile.blob.core.windows.net" || h.EndsWith(".e-kreta.hu") || h.EndsWith(".ekreta.hu");
        if (!ok) throw new InvalidOperationException($"A gyakorló segéd nem enged ki kérést ide: {h}");
        var prefix = baseAddress.AbsolutePath.TrimEnd('/');
        return new UriBuilder(baseAddress) { Path = $"{prefix}{uri.AbsolutePath}", Query = uri.Query.TrimStart('?') }.Uri;
    }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
    {
        request.RequestUri = Rewrite(request.RequestUri!);
        for (var hop = 0; hop < 10; hop++)
        {
            var res = await base.SendAsync(request, ct);
            var code = (int)res.StatusCode;
            if (code is < 301 or > 308 || code is 304 or 305 or 306 || res.Headers.Location is null) return res;
            var next = Rewrite(new Uri(request.RequestUri!, res.Headers.Location));
            if (code == 303 || (code is 301 or 302 && request.Method != HttpMethod.Get && request.Method != HttpMethod.Head))
            {
                request.Method = HttpMethod.Get;
                request.Content = null;
            }
            request.RequestUri = next;
            res.Dispose();
        }
        throw new HttpRequestException("Túl sok átirányítás.");
    }
}
