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

  factory AuthUser.fromJson(Map<String, dynamic> j) => AuthUser(
    id:         j['id'] as int,
    firstName:  j['first_name'] as String? ?? '',
    lastName:   j['last_name'] as String? ?? '',
    phone:      j['phone'] as String? ?? '',
    email:      j['email'] as String?,
    photoUrl:   j['profile_photo_url'] as String?,
    memberCode: j['member_code'] as String? ?? '',
    status:     j['membership_status'] as String? ?? j['status'] as String? ?? 'active',
  );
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
  final String? trainerName;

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
    this.trainerName,
  });

  factory MemberProfile.fromJson(Map<String, dynamic> j) {
    final sub  = j['current_subscription'] as Map<String, dynamic>?;
    final plan = sub?['plan'] as Map<String, dynamic>?;

    final endDateStr = sub?['end_date'] as String?;
    int? daysLeft;
    if (endDateStr != null) {
      final dt = DateTime.tryParse(endDateStr)?.toLocal();
      if (dt != null) {
        final todayMidnight = DateTime(DateTime.now().year, DateTime.now().month, DateTime.now().day);
        final endMidnight = DateTime(dt.year, dt.month, dt.day);
        daysLeft = endMidnight.difference(todayMidnight).inDays;
      }
    }

    // Trainer name from subscription or top-level
    final trainer = j['trainer'] as Map<String, dynamic>?;
    final trainerUser = trainer?['user'] as Map<String, dynamic>?;
    String? trainerName;
    if (trainerUser != null) {
      final fn = trainerUser['first_name'] as String? ?? '';
      final ln = trainerUser['last_name'] as String? ?? '';
      trainerName = '$fn $ln'.trim().isEmpty ? null : '$fn $ln'.trim();
    }

    return MemberProfile(
      id:          j['id'] as int,
      memberCode:  j['member_code'] as String? ?? '',
      status:      j['membership_status'] as String? ?? j['status'] as String? ?? 'active',
      user:        AuthUser.fromJson(j),
      planName:    plan?['name'] as String?,
      planType:    plan?['type'] as String?,
      startDate:   sub?['start_date'] as String?,
      endDate:     endDateStr,
      daysLeft:    daysLeft,
      photoUrl:    j['profile_photo_url'] as String?,
      trainerName: trainerName,
    );
  }
}
