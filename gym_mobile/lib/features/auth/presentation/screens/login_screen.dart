import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';
import '../../../../core/api/api_client.dart';
import '../../../../core/theme/app_theme.dart';
import '../providers/auth_provider.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});
  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _phoneCtrl = TextEditingController();
  final _otpCtrl   = TextEditingController();
  bool _otpSent    = false;
  bool _loading    = false;
  String? _error;
  String? _phone;

  // Resend countdown
  int _resendSeconds = 0;
  Timer? _timer;

  @override
  void dispose() {
    _phoneCtrl.dispose();
    _otpCtrl.dispose();
    _timer?.cancel();
    super.dispose();
  }

  void _startResendTimer() {
    _resendSeconds = 30;
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (_resendSeconds <= 0) { t.cancel(); return; }
      setState(() => _resendSeconds--);
    });
  }

  Future<void> _sendOtp() async {
    final phone = _phoneCtrl.text.trim().replaceAll(RegExp(r'\D'), '');
    if (phone.length < 10) {
      setState(() => _error = 'Enter a valid 10-digit phone number');
      return;
    }
    setState(() { _loading = true; _error = null; });
    try {
      await ref.read(memberProfileProvider.notifier).requestOtp(phone);
      setState(() { _otpSent = true; _phone = phone; _loading = false; });
      _startResendTimer();
    } catch (e) {
      setState(() { _error = _parseError(e); _loading = false; });
    }
  }

  Future<void> _signInWithGoogle() async {
    setState(() { _loading = true; _error = null; });
    try {
      final googleSignIn = GoogleSignIn(scopes: ['email', 'profile']);
      final account = await googleSignIn.signIn();
      if (account == null) { setState(() => _loading = false); return; }
      // TODO: send account.idToken to backend /member-portal/google-login
      // For now, bypass login for UI testing
      ref.read(memberProfileProvider.notifier).bypassLogin();
    } catch (e) {
      setState(() { _error = 'Google sign-in failed. Try phone login.'; _loading = false; });
    }
  }

  Future<void> _signInWithApple() async {
    setState(() { _loading = true; _error = null; });
    try {
      final credential = await SignInWithApple.getAppleIDCredential(
        scopes: [AppleIDAuthorizationScopes.email, AppleIDAuthorizationScopes.fullName],
      );
      // TODO: send credential.identityToken to backend /member-portal/apple-login
      // For now, bypass login for UI testing
      ref.read(memberProfileProvider.notifier).bypassLogin();
    } catch (e) {
      setState(() { _error = 'Apple sign-in failed. Try phone login.'; _loading = false; });
    }
  }

  Future<void> _verifyOtp() async {
    final otp = _otpCtrl.text.trim();
    if (otp.length != 6) {
      setState(() => _error = 'Enter the 6-digit OTP');
      return;
    }
    setState(() { _loading = true; _error = null; });
    await ref.read(memberProfileProvider.notifier).verifyOtp(_phone!, otp);
    final authState = ref.read(memberProfileProvider);
    if (authState.hasError) {
      setState(() { _error = _parseError(authState.error); _loading = false; });
    }
    // On success, router redirect handles navigation
  }

  String _parseError(dynamic e) {
    if (e is DioException) {
      if (e.response == null) return 'No internet connection';
      // 401 means the number isn't a member's: say the same as for a wrong code.
      if (e.response?.statusCode == 401) return 'Invalid or expired OTP';
      final reason = refusalReason(e);
      if (reason != null) return '${reason[0].toUpperCase()}${reason.substring(1)}';
    }
    return 'Something went wrong. Please try again.';
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(height: 48),

              // Logo
              Container(
                width: 60, height: 60,
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [AppColors.gradientStart, AppColors.gradientEnd],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(16),
                ),
                child: const Icon(Icons.fitness_center, color: Colors.white, size: 30),
              ),
              const SizedBox(height: 24),
              const Text('Welcome back',
                  style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700, color: AppColors.textPrimary)),
              const SizedBox(height: 6),
              Text(
                _otpSent
                    ? 'Enter the OTP sent to +91 ${_phone ?? ''} via WhatsApp'
                    : 'Sign in with your WhatsApp number',
                style: const TextStyle(fontSize: 15, color: AppColors.textSecondary),
              ),
              const SizedBox(height: 40),

              if (!_otpSent) ...[
                // Phone field
                TextFormField(
                  controller: _phoneCtrl,
                  keyboardType: TextInputType.phone,
                  textInputAction: TextInputAction.done,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
                  onFieldSubmitted: (_) => _sendOtp(),
                  decoration: const InputDecoration(
                    labelText: 'Phone number',
                    prefixIcon: Icon(Icons.phone_outlined),
                    prefixText: '+91  ',
                    prefixStyle: TextStyle(color: AppColors.textSecondary, fontSize: 15),
                  ),
                ),
                const SizedBox(height: 28),
                ElevatedButton.icon(
                  onPressed: _loading ? null : _sendOtp,
                  icon: _loading
                      ? const SizedBox(height: 18, width: 18,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.black))
                      : const Icon(Icons.send, size: 18),
                  label: const Text('Send OTP via WhatsApp'),
                ),
                const SizedBox(height: 24),
                Row(children: [
                  const Expanded(child: Divider(color: AppColors.divider)),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    child: Text('or continue with',
                        style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
                  ),
                  const Expanded(child: Divider(color: AppColors.divider)),
                ]),
                const SizedBox(height: 20),
                Row(children: [
                  Expanded(child: _OAuthButton(
                    onTap: _loading ? null : _signInWithGoogle,
                    icon: Image.network(
                      'https://www.google.com/favicon.ico',
                      width: 20, height: 20,
                      errorBuilder: (_, __, ___) => const Icon(Icons.g_mobiledata, color: Colors.white, size: 22),
                    ),
                    label: 'Google',
                  )),
                  const SizedBox(width: 12),
                  Expanded(child: _OAuthButton(
                    onTap: _loading ? null : _signInWithApple,
                    icon: const Icon(Icons.apple, color: Colors.white, size: 22),
                    label: 'Apple',
                  )),
                ]),
              ] else ...[
                // OTP field
                TextFormField(
                  controller: _otpCtrl,
                  keyboardType: TextInputType.number,
                  textInputAction: TextInputAction.done,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
                  autofocus: true,
                  onFieldSubmitted: (_) => _verifyOtp(),
                  textAlign: TextAlign.center,
                  style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: 8),
                  decoration: const InputDecoration(
                    labelText: 'Enter OTP',
                    hintText: '------',
                    hintStyle: TextStyle(fontSize: 24, letterSpacing: 8, color: AppColors.textMuted),
                  ),
                ),
                const SizedBox(height: 16),

                // Resend row
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text("Didn't receive? ",
                        style: TextStyle(fontSize: 13, color: AppColors.textMuted)),
                    _resendSeconds > 0
                        ? Text('Resend in ${_resendSeconds}s',
                            style: const TextStyle(fontSize: 13, color: AppColors.textMuted))
                        : GestureDetector(
                            onTap: _loading ? null : () {
                              _otpCtrl.clear();
                              _sendOtp();
                            },
                            child: const Text('Resend OTP',
                                style: TextStyle(fontSize: 13, color: AppColors.primary,
                                    fontWeight: FontWeight.w600)),
                          ),
                  ],
                ),
                const SizedBox(height: 28),
                ElevatedButton(
                  onPressed: _loading ? null : _verifyOtp,
                  child: _loading
                      ? const SizedBox(height: 20, width: 20,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.black))
                      : const Text('Verify OTP'),
                ),
                const SizedBox(height: 12),
                // Back to phone
                TextButton(
                  onPressed: () => setState(() { _otpSent = false; _error = null; _otpCtrl.clear(); }),
                  child: const Text('Change phone number',
                      style: TextStyle(color: AppColors.textSecondary)),
                ),
              ],

              // Error banner
              if (_error != null) ...[
                const SizedBox(height: 16),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(
                    color: AppColors.error.withOpacity(0.08),
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: AppColors.error.withOpacity(0.3)),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.error_outline, color: AppColors.error, size: 16),
                      const SizedBox(width: 8),
                      Expanded(child: Text(_error!,
                          style: const TextStyle(color: AppColors.error, fontSize: 13))),
                    ],
                  ),
                ),
              ],

              const SizedBox(height: 48),
              Center(
                child: Text('StayFit Member App',
                    style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _OAuthButton extends StatelessWidget {
  const _OAuthButton({required this.onTap, required this.icon, required this.label});
  final VoidCallback? onTap;
  final Widget icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        height: 50,
        decoration: BoxDecoration(
          color: AppColors.card,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: AppColors.divider),
        ),
        child: Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            icon,
            const SizedBox(width: 8),
            Text(label, style: const TextStyle(
              fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.textPrimary)),
          ],
        ),
      ),
    );
  }
}
