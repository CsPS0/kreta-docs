import 'dart:async';
import 'package:http/http.dart' as http;
class PracticeClient extends http.BaseClient {
  final Uri base;
  final http.Client _inner;
  PracticeClient(this.base, {http.Client? inner}) : _inner = inner ?? http.Client();

  Uri _rewrite(Uri uri) {
    final h = uri.host.toLowerCase();
    if ((uri.scheme == 'http' || uri.scheme == 'https') && uri.authority.toLowerCase() == base.authority.toLowerCase()) return uri;
    final ok = h == 'e-kreta.hu' || h.endsWith('.e-kreta.hu') || h == 'ekreta.hu' || h.endsWith('.ekreta.hu') || h == 'kretamobile.blob.core.windows.net';
    if (!ok) throw ArgumentError('A gyakorló segéd nem enged ki kérést ide: $h');
    final prefix = base.path.replaceFirst(RegExp(r'/+$'), '');
    return base.replace(path: '$prefix${uri.path}', query: uri.hasQuery ? uri.query : null);
  }

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    var uri = _rewrite(request.url);
    var method = request.method;
    var body = await request.finalize().toBytes();
    for (var hop = 0; hop <= request.maxRedirects; hop++) {
      final copy = http.Request(method, uri)..followRedirects = false..headers.addAll(request.headers);
      if (body.isNotEmpty && method != 'GET' && method != 'HEAD') copy.bodyBytes = body;
      final res = await _inner.send(copy);
      final loc = res.headers['location'];
      if (!request.followRedirects || loc == null || ![301, 302, 303, 307, 308].contains(res.statusCode)) return res;
      await res.stream.drain<void>();
      uri = _rewrite(uri.resolve(loc));
      if (res.statusCode == 303 || ((res.statusCode == 301 || res.statusCode == 302) && method != 'GET' && method != 'HEAD')) {
        method = 'GET';
        body = body.sublist(0, 0);
      }
    }
    throw http.ClientException('Túl sok átirányítás', uri);
  }
  @override
  void close() => _inner.close();
}
