import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../data/auth_repository.dart';
import '../../domain/auth_models.dart';

// Logged-in member profile (null = not logged in)
final memberProfileProvider = StateNotifierProvider<AuthNotifier, AsyncValue<MemberProfile?>>((ref) {
  return AuthNotifier(ref.read(authRepositoryProvider));
});

class AuthNotifier extends StateNotifier<AsyncValue<MemberProfile?>> {
  AuthNotifier(this._repo) : super(const AsyncValue.loading()) {
    _init();
  }
  final AuthRepository _repo;

  Future<void> _init() async {
    try {
      final profile = await _repo.restoreSession();
      state = AsyncValue.data(profile);
    } catch (_) {
      state = const AsyncValue.data(null);
    }
  }

  Future<void> requestOtp(String phone) async {
    await _repo.requestOtp(phone);
  }

  Future<void> verifyOtp(String phone, String otp) async {
    state = const AsyncValue.loading();
    try {
      final profile = await _repo.verifyOtp(phone, otp);
      state = AsyncValue.data(profile);
    } catch (e, s) {
      state = AsyncValue.error(e, s);
    }
  }

  Future<void> logout() async {
    await _repo.logout();
    state = const AsyncValue.data(null);
  }

  Future<void> refresh() async {
    try {
      final profile = await _repo.getProfile();
      state = AsyncValue.data(profile);
    } catch (_) {}
  }

  // Dev bypass — skips OTP, sets a mock profile so the router redirects to Home
  void bypassLogin() {
    state = AsyncValue.data(MemberProfile(
      id: 1,
      memberCode: 'SF0001',
      status: 'active',
      user: AuthUser(
        id: 1,
        firstName: 'Test',
        lastName: 'Member',
        phone: '9999999999',
        memberCode: 'SF0001',
        status: 'active',
      ),
      planName: 'Monthly Plan',
      daysLeft: 15,
      startDate: DateTime.now().subtract(const Duration(days: 15)).toIso8601String(),
      endDate: DateTime.now().add(const Duration(days: 15)).toIso8601String(),
    ));
  }
}

// Convenience provider for the logged-in check (true = logged in)
final isLoggedInProvider = Provider<bool>((ref) {
  final s = ref.watch(memberProfileProvider);
  return s.valueOrNull != null;
});
