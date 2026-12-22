import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../domain/auth_models.dart';
import '../../../core/api/api_client.dart';

class AuthRepository {
  AuthRepository(this._dio);
  final Dio _dio;

  Future<void> requestOtp(String phone) async {
    await _dio.post('/request-otp', data: {'phone': phone});
  }

  Future<MemberProfile> verifyOtp(String phone, String otp) async {
    final res = await _dio.post('/verify-otp', data: {'phone': phone, 'otp': otp});
    final data = res.data['data'] as Map<String, dynamic>? ?? res.data as Map<String, dynamic>;
    final token = data['token'] as String;
    await saveToken(token);
    // Fetch profile after getting token
    return await getProfile();
  }

  Future<MemberProfile?> restoreSession() async {
    final token = await readToken();
    if (token == null) return null;
    try {
      return await getProfile();
    } catch (_) {
      await clearToken();
      return null;
    }
  }

  Future<MemberProfile> getProfile() async {
    final res = await _dio.get('/me');
    final data = res.data['data'] as Map<String, dynamic>? ?? res.data as Map<String, dynamic>;
    return MemberProfile.fromJson(data);
  }

  Future<void> logout() async {
    await clearToken();
  }
}

final authRepositoryProvider = Provider<AuthRepository>((ref) =>
    AuthRepository(ref.read(dioProvider)));
