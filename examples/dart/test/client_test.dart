import 'dart:convert';
import 'dart:io';
import 'package:http/http.dart' as http;
import 'package:test/test.dart';
import 'package:practice_example/practice_client.dart';

class _CountingClient extends http.BaseClient {
  final http.Client _inner;
  int count = 0;
  _CountingClient(this._inner);

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) {
    count += 1;
    return _inner.send(request);
  }

  @override
  void close() => _inner.close();
}

String _extractInput(String html, String name) {
  final match = RegExp('name="$name"[^>]+value="([^"]+)"').firstMatch(html);
  expect(match, isNotNull, reason: 'Missing hidden input $name');
  return match!.group(1)!.replaceAll('&amp;', '&');
}

void main() {
  final baseEnv = Platform.environment['PRACTICE_BASE'];
  if (baseEnv == null || baseEnv.isEmpty) {
    throw StateError('PRACTICE_BASE environment variable is required');
  }
  final base = Uri.parse(baseEnv);

  test('redirect helper logs in, reads data, handles lejart-token and blocks other hosts', () async {
    final counter = _CountingClient(http.Client());
    final client = PracticeClient(base, inner: counter);

    try {
      await expectLater(
        () => client.get(Uri.parse('https://example.com/test')),
        throwsA(predicate((e) => e.toString().contains('A gyakorló segéd nem enged ki kérést ide: example.com'))),
      );
      await expectLater(
        () => client.get(Uri.parse('https://e-kreta.hu.example.com/test')),
        throwsA(predicate((e) => e.toString().contains('A gyakorló segéd nem enged ki kérést ide: e-kreta.hu.example.com'))),
      );

      for (final url in ['https://xe-kreta.hu/x', 'https://e-kreta.hu@example.com/x', 'https://E-KRETA.HU.example.com/x']) {
        await expectLater(
          () => client.get(Uri.parse(url)),
          throwsA(predicate((e) => e.toString().contains('A gyakorló segéd nem enged ki kérést ide'))),
        );
      }

      // Verify 3xx redirect to an external host is also blocked.
      final redirServer = await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
      try {
        redirServer.listen((req) {
          req.response
            ..statusCode = 302
            ..headers.set('location', 'https://example.com/leak')
            ..close();
        });
        final redirClient = PracticeClient(Uri.parse('http://127.0.0.1:${redirServer.port}'));
        try {
          await expectLater(
            () => redirClient.get(Uri.parse('https://idp.e-kreta.hu/test')),
            throwsA(predicate((e) => e.toString().contains('A gyakorló segéd nem enged ki kérést ide: example.com'))),
          );
        } finally {
          redirClient.close();
        }
      } finally {
        await redirServer.close(force: true);
      }

      const verifier = 'dart-teszt-pkce-verifier-0123456789abcdef0123';
      const challenge = 'vBM1sNADJm_mcB-mkIsyGLrdtAaY2DjMUNtu8rZuXMI';
      const redirectUri = 'https://mobil.e-kreta.hu/ellenorzo-student/prod/oauthredirect';
      const clientId = 'kreta-ellenorzo-student-mobile-ios';

      final authUri = Uri.parse(
        'https://idp.e-kreta.hu/connect/authorize?prompt=login&nonce=n1&response_type=code'
        '&code_challenge_method=S256&scope=${Uri.encodeComponent('openid email offline_access kreta-ellenorzo-webapi.public')}'
        '&code_challenge=$challenge&redirect_uri=${Uri.encodeComponent(redirectUri)}&client_id=$clientId&state=st1',
      );

      // Step 1: auto-follows 302 to Account/Login
      final step1 = await client.get(authUri);
      expect(step1.statusCode, 200);
      final csrf = _extractInput(step1.body, '__RequestVerificationToken');
      final returnUrl = _extractInput(step1.body, 'ReturnUrl');

      // Step 2: submit form without following callback redirect so we capture session cookie
      final loginReq = http.Request('POST', Uri.parse('https://idp.e-kreta.hu/Account/Login'))
        ..followRedirects = false
        ..headers['content-type'] = 'application/x-www-form-urlencoded'
        ..bodyFields = {
          '__RequestVerificationToken': csrf,
          'ReturnUrl': returnUrl,
          'ClientId': clientId,
          'UserName': 'minta.anna',
          'Password': 'gyakorlo',
          'InstituteCode': 'gyakorloiskola',
          'loginType': 'InstituteLogin',
        };
      final step2 = await http.Response.fromStream(await client.send(loginReq));
      expect(step2.statusCode, 302);
      final sessionCookie = RegExp(r'gyakorlo_session=[^;]+').firstMatch(step2.headers['set-cookie'] ?? '')?.group(0);
      expect(sessionCookie, isNotNull);

      final callbackUri = base.resolve(step2.headers['location']!);
      final cbReq = http.Request('GET', callbackUri)
        ..followRedirects = false
        ..headers['cookie'] = sessionCookie!;
      final step3 = await http.Response.fromStream(await client.send(cbReq));
      expect(step3.statusCode, 302);
      final code = Uri.parse(step3.headers['location']!).queryParameters['code'];
      expect(code, isNotEmpty);

      // Step 3: exchange code
      final tokenRes = await client.post(
        Uri.parse('https://idp.e-kreta.hu/connect/token'),
        body: {
          'grant_type': 'authorization_code',
          'client_id': clientId,
          'redirect_uri': redirectUri,
          'code': code!,
          'code_verifier': verifier,
        },
      );
      expect(tokenRes.statusCode, 200);
      final tokens = jsonDecode(tokenRes.body) as Map<String, dynamic>;
      final accessToken = tokens['access_token'] as String;
      final refreshToken = tokens['refresh_token'] as String;

      // Step 4: grades
      final gradesRes = await client.get(
        Uri.parse('https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek'),
        headers: {'authorization': 'Bearer $accessToken'},
      );
      expect(gradesRes.statusCode, 200);
      expect((jsonDecode(gradesRes.body) as List).isNotEmpty, isTrue);

      // Step 5: refresh
      final refreshRes = await client.post(
        Uri.parse('https://idp.e-kreta.hu/connect/token'),
        body: {
          'grant_type': 'refresh_token',
          'client_id': clientId,
          'refresh_token': refreshToken,
        },
      );
      expect(refreshRes.statusCode, 200);
      final accessToken2 = (jsonDecode(refreshRes.body) as Map<String, dynamic>)['access_token'] as String;

      // Step 6: timetable
      final timetableRes = await client.get(
        Uri.parse('https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/OrarendElemek'),
        headers: {'authorization': 'Bearer $accessToken2'},
      );
      expect(timetableRes.statusCode, 200);
      expect((jsonDecode(timetableRes.body) as List).isNotEmpty, isTrue);

      // Step 7: lejart-token -> 401 for the initial token
      final expiredClient = PracticeClient(Uri.parse('${base.origin}/_helyzet/lejart-token'), inner: counter);
      final expiredRes = await expiredClient.get(
        Uri.parse('https://gyakorloiskola.e-kreta.hu/ellenorzo/V3/Sajat/Ertekelesek'),
        headers: {'authorization': 'Bearer $accessToken'},
      );
      expect(expiredRes.statusCode, 401);

      stdout.writeln('REQUESTS=${counter.count}');
    } finally {
      client.close();
    }
  });
}
