import 'package:dio/dio.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

const _baseUrl = 'https://system.stayfithealthclub.in/api/v1/member-portal';
const _tokenKey = 'member_token';

const _storage = FlutterSecureStorage();

String? _memToken;

Future<void> saveToken(String token) async {
  _memToken = token;
  try { await _storage.write(key: _tokenKey, value: token); } catch (_) {}
}

Future<String?> readToken() async {
  if (_memToken != null) return _memToken;
  try { _memToken = await _storage.read(key: _tokenKey); } catch (_) {}
  return _memToken;
}

Future<void> clearToken() async {
  _memToken = null;
  try { await _storage.delete(key: _tokenKey); } catch (_) {}
}

/// What a member route sent, out of its {"success": …, "data": …} envelope.
Map<String, dynamic> unwrap(Response<dynamic> res) =>
    res.data['data'] as Map<String, dynamic>;

/// The rows of a list sent as {"data": [...]} inside that envelope.
List<Map<String, dynamic>> rowsOf(Response<dynamic> res) =>
    ((unwrap(res)['data'] as List?) ?? []).cast<Map<String, dynamic>>();

/// The server's own words for why it refused a request, if it gave any.
String? refusalReason(Object error) {
  if (error is! DioException) return null;
  final body = error.response?.data;
  if (body is! Map || body['error'] is! Map) return null;
  final refusal = body['error'] as Map;
  // A validation error keeps the useful sentence in "details".
  final key = refusal['code'] == 'VAL_004' ? 'details' : 'message';
  return refusal[key] as String?;
}

Dio buildDio() {
  final dio = Dio(BaseOptions(
    baseUrl: _baseUrl,
    connectTimeout: const Duration(seconds: 10),
    receiveTimeout: const Duration(seconds: 15),
    headers: {'Content-Type': 'application/json'},
  ));
  dio.interceptors.add(_AuthInterceptor());
  return dio;
}

class _AuthInterceptor extends InterceptorsWrapper {
  @override
  Future<void> onRequest(RequestOptions options, RequestInterceptorHandler handler) async {
    final token = await readToken();
    if (token != null) {
      options.headers['Authorization'] = 'Bearer $token';
    }
    handler.next(options);
  }

  @override
  Future<void> onError(DioException err, ErrorInterceptorHandler handler) async {
    if (err.response?.statusCode == 401) {
      await clearToken();
    }
    handler.next(err);
  }
}

final dioProvider = Provider<Dio>((ref) => buildDio());
final storageProvider = Provider<FlutterSecureStorage>((_) => _storage);
