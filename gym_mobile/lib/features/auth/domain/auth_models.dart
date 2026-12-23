import 'package:intl/intl.dart';

// What GET /me sends: see Me() in gym-backend/internal/handlers/member_portal_handler.go.

class AuthUser {
  final int id;
  final String firstName;
  final String lastName;
  final String phone;
  final String? email;
  final String? photoUrl;
  final String memberCode;
  final String status;

  const AuthUser({
    required this.id,
    required this.firstName,
    required this.lastName,
    required this.phone,
    this.email,
    this.photoUrl,
    required this.memberCode,
    required this.status,
  });

  String get fullName => '$firstName $lastName'.trim();

  factory AuthUser.fromJson(Map<String, dynamic> j) {
    // One "name" field. Some stored names have stray spaces, which would break
    // the initials on the avatar.
    final words = (j['name'] as String? ?? '')
        .split(RegExp(r'\s+'))
        .where((w) => w.isNotEmpty)
        .toList();
    return AuthUser(
      id:         j['id'] as int,
      firstName:  words.isEmpty ? '' : words.first,
      lastName:   words.skip(1).join(' '),
      phone:      j['phone'] as String? ?? '',
      email:      j['email'] as String?,
      photoUrl:   j['photo'] as String?,
      memberCode: j['memberCode'] as String? ?? '',
      status:     j['membershipStatus'] as String? ?? 'unknown',
    );
  }
}

class MemberProfile {
  final int id;
  final String memberCode;
  final String status;
  final String? planName;
  final String? planType;
  final String? startDate;
  final String? endDate;
  final int? daysLeft;
  final String? photoUrl;
  final AuthUser user;

  const MemberProfile({
    required this.id,
    required this.memberCode,
    required this.status,
    required this.user,
    this.planName,
    this.planType,
    this.startDate,
    this.endDate,
    this.daysLeft,
    this.photoUrl,
  });

  bool get hasLapsed => status == 'expired' || (daysLeft ?? 0) < 0;

  String get timeLeftLabel {
    if (hasLapsed) return 'Expired';
    final d = daysLeft;
    if (d == null) return 'No active plan';
    if (d == 0) return 'Expires today';
    return d == 1 ? '1 day left' : '$d days left';
  }

  /// Set when the member should be told to renew.
  String? get renewalWarning {
    if (hasLapsed) return 'Your membership has expired. Contact gym to renew.';
    final d = daysLeft;
    if (d == null || d > 7) return null;
    final when = d == 0 ? 'today' : d == 1 ? 'tomorrow' : 'in $d days';
    return 'Your membership expires $when. Contact gym to renew.';
  }

  factory MemberProfile.fromJson(Map<String, dynamic> j) {
    final sub  = j['subscription'] as Map<String, dynamic>?;
    final end  = _day(sub?['endDate']);
    final plan = sub?['planName'] as String? ?? '';

    // Counted here from the end date: the server's daysLeft rounds down and
    // never goes below zero, so a lapsed member would read "expires today".
    final now = DateTime.now();
    final daysLeft = end == null
        ? null
        : DateTime.utc(end.year, end.month, end.day)
            .difference(DateTime.utc(now.year, now.month, now.day))
            .inDays;

    return MemberProfile(
      id:         j['id'] as int,
      memberCode: j['memberCode'] as String? ?? '',
      status:     j['membershipStatus'] as String? ?? 'unknown',
      user:       AuthUser.fromJson(j),
      planName:   plan.isEmpty ? null : plan,
      startDate:  _day(sub?['startDate'])?.toIso8601String(),
      endDate:    end?.toIso8601String(),
      daysLeft:   daysLeft,
      photoUrl:   j['photo'] as String?,
    );
  }

  // Dates arrive written out, as "02 Jan 2006".
  static DateTime? _day(Object? text) {
    if (text is! String) return null;
    try {
      return DateFormat('dd MMM yyyy').parse(text);
    } on FormatException {
      return null;
    }
  }
}
