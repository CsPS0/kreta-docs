from urllib.parse import urlparse, urlunparse
from urllib.request import BaseHandler, HTTPRedirectHandler, ProxyHandler, build_opener

ALLOWED = ("e-kreta.hu", "ekreta.hu", "kretamobile.blob.core.windows.net")
def _rewrite(base: str, raw: str) -> str:
    b, u = urlparse(base), urlparse(raw)
    h = (u.hostname or "").lower()
    if u.scheme in ("http", "https") and u.netloc.lower() == b.netloc.lower():
        return raw
    if not (h in ALLOWED or h.endswith((".e-kreta.hu", ".ekreta.hu"))):
        raise ValueError(f"A gyakorló segéd nem enged ki kérést ide: {h or raw}")
    prefix = b.path.rstrip("/") + (u.path if u.path.startswith("/") else f"/{u.path}")
    return urlunparse((b.scheme, b.netloc, prefix, u.params, u.query, u.fragment))

def practice_opener(base: str, *handlers):
    class _Processor(BaseHandler):
        handler_order = 100
        def http_request(self, req):
            req.full_url = _rewrite(base, req.full_url)
            return req
        # every scheme urllib can open goes through the same rule, so none leaves the computer
        https_request = ftp_request = file_request = data_request = http_request
    class _Redirect(HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, hdrs, newurl):
            return super().redirect_request(req, fp, code, msg, hdrs, _rewrite(base, newurl))
    return build_opener(ProxyHandler({}), _Processor(), _Redirect(), *handlers)  # the empty ProxyHandler ignores system settings: the base is local

try:
    from requests.adapters import HTTPAdapter as _Base
except ImportError:
    _Base = object
# requests: mount it on both "http://" and "https://", or a redirect to another host passes the default adapter
class PracticeAdapter(_Base):
    def __init__(self, base: str, *a, **kw):
        self.base = base
        if _Base is not object: super().__init__(*a, **kw)
    def rewrite(self, url: str) -> str: return _rewrite(self.base, url)
    def send(self, request, **kwargs):
        request.url = _rewrite(self.base, request.url)
        return super().send(request, **kwargs)
