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
