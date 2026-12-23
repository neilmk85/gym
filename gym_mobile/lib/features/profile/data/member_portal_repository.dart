import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/api/api_client.dart';

// Paths and field names here are the member portal's, served by
// gym-backend/internal/handlers/member_portal_handler.go.

// The server sends moments in UTC; the screens show the phone's own time.
String _localTime(Object? text) =>
    text is String ? DateTime.parse(text).toLocal().toIso8601String() : '';

String? _filled(Object? text) =>
    text is String && text.trim().isNotEmpty ? text.trim() : null;

// ── Diet Plan ─────────────────────────────────────────────────────────────────
// The trainer writes the plan as free text.
class DietPlan {
  final int id;
  final String title;
  final String? trainerName;
  final int calories;
  final double proteinG;
  final double carbsG;
  final double fatG;
  final String details;
  final String? notes;
  const DietPlan({required this.id, required this.title, this.trainerName,
      this.calories = 0, this.proteinG = 0, this.carbsG = 0, this.fatG = 0,
      required this.details, this.notes});
  factory DietPlan.fromJson(Map<String, dynamic> j) {
    final t = j['template'] as Map<String, dynamic>? ?? const {};
    return DietPlan(
      id:          j['id'] as int,
      title:       _filled(j['title']) ?? 'My Diet Plan',
      trainerName: _filled(j['trainer_name']),
      calories:    (t['total_calories'] as num?)?.toInt() ?? 0,
      proteinG:    (t['protein_g'] as num?)?.toDouble() ?? 0,
      carbsG:      (t['carbs_g'] as num?)?.toDouble() ?? 0,
      fatG:        (t['fat_g'] as num?)?.toDouble() ?? 0,
      details: [_filled(j['description']), _filled(t['meal_plan'])]
          .whereType<String>()
          .join('\n\n'),
      notes:       _filled(j['notes']),
    );
  }
}

// ── PT Sessions ───────────────────────────────────────────────────────────────
class PTSession {
  final int id;
  final String sessionDate;
  final String? trainerName;
  final int? durationMinutes;
  final String status;
  final String? notes;
  const PTSession({required this.id, required this.sessionDate, this.trainerName,
      this.durationMinutes, required this.status, this.notes});
  factory PTSession.fromJson(Map<String, dynamic> j) => PTSession(
    id:              j['id'] as int,
    sessionDate:     _localTime(j['scheduled_at']),
    trainerName:     _filled(j['trainer_name']),
    durationMinutes: (j['duration_minutes'] as num?)?.toInt(),
    status:          j['status'] as String? ?? 'scheduled',
    notes:           j['notes'] as String?,
  );
}

// ── Body Measurements ─────────────────────────────────────────────────────────
class BodyMeasurement {
  final int id;
  final String measuredAt;
  final double? weightKg;
  final double? heightCm;
  final double? bodyFatPct;
  final double? muscleMassKg;
  final double? waistCm;
  final double? chestCm;
  final double? hipsCm;
  final double? bicepCm;
  final double? bmi;
  const BodyMeasurement({required this.id, required this.measuredAt,
      this.weightKg, this.heightCm, this.bodyFatPct, this.muscleMassKg,
      this.waistCm, this.chestCm, this.hipsCm, this.bicepCm, this.bmi});
  factory BodyMeasurement.fromJson(Map<String, dynamic> j) => BodyMeasurement(
    id: j['id'] as int? ?? 0,
    measuredAt: j['measured_at'] as String? ?? '',
    weightKg:     (j['weight_kg'] as num?)?.toDouble(),
    heightCm:     (j['height_cm'] as num?)?.toDouble(),
    bodyFatPct:   (j['body_fat_pct'] as num?)?.toDouble(),
    muscleMassKg: (j['muscle_mass_kg'] as num?)?.toDouble(),
    waistCm:      (j['waist_cm'] as num?)?.toDouble(),
    chestCm:      (j['chest_cm'] as num?)?.toDouble(),
    hipsCm:       (j['hips_cm'] as num?)?.toDouble(),
    bicepCm:      (j['bicep_cm'] as num?)?.toDouble(),
    bmi:          (j['bmi'] as num?)?.toDouble(),
  );
}

// ── Notifications ─────────────────────────────────────────────────────────────
class PortalNotification {
  final int id;
  final String type;
  final String title;
  final String body;
  final bool isRead;
  final String createdAt;
  const PortalNotification({required this.id, required this.type, required this.title,
      required this.body, required this.isRead, required this.createdAt});
  factory PortalNotification.fromJson(Map<String, dynamic> j) => PortalNotification(
    id:        j['id'] as int? ?? 0,
    type:      j['type'] as String? ?? '',
    title:     j['title'] as String? ?? j['type'] as String? ?? 'Notification',
    body:      j['body'] as String? ?? j['message'] as String? ?? '',
    isRead:    j['is_read'] as bool? ?? j['read'] as bool? ?? false,
    createdAt: j['created_at'] as String? ?? '',
  );
}

// ── Trainer Feedback ──────────────────────────────────────────────────────────
class TrainerFeedbackItem {
  final int id;
  final String? trainerName;
  final String feedback;
  final String? rating;
  final String? goals;
  final String? recommendations;
  final String feedbackDate;
  const TrainerFeedbackItem({required this.id, this.trainerName, required this.feedback,
      this.rating, this.goals, this.recommendations, required this.feedbackDate});
  factory TrainerFeedbackItem.fromJson(Map<String, dynamic> j) => TrainerFeedbackItem(
    id:              j['id'] as int,
    trainerName:     _filled(j['trainer_name']),
    feedback:        j['feedback'] as String? ?? '',
    rating:          j['rating'] as String?,
    goals:           j['goals'] as String?,
    recommendations: j['recommendations'] as String?,
    feedbackDate:    j['feedback_date'] as String? ?? '',
  );
}

// ── Attendance ────────────────────────────────────────────────────────────────
class PortalAttendance {
  final String date;
  final String checkInTime;

  const PortalAttendance({required this.date, required this.checkInTime});

  factory PortalAttendance.fromJson(Map<String, dynamic> j) {
    final checkIn = _localTime(j['check_in']);
    return PortalAttendance(date: checkIn.substring(0, 10), checkInTime: checkIn);
  }
}

// ── Payments ──────────────────────────────────────────────────────────────────
class PortalPayment {
  final int id;
  final double amount;
  final String paymentDate;
  final String planName;
  final String paymentMethod;
  final String status;

  const PortalPayment({
    required this.id,
    required this.amount,
    required this.paymentDate,
    required this.planName,
    required this.paymentMethod,
    required this.status,
  });

  static const _methods = {
    'cash': 'Cash', 'upi': 'UPI', 'card': 'Card',
    'bank_transfer': 'Bank transfer', 'razorpay': 'Razorpay', 'other': 'Other',
  };

  factory PortalPayment.fromJson(Map<String, dynamic> j) {
    final method = j['payment_method'] as String? ?? '';
    return PortalPayment(
      id:            j['id'] as int,
      amount:        (j['amount'] as num).toDouble(),
      paymentDate:   _localTime(j['paid_at']),
      planName:      '', // not sent; the screens say "Membership Payment"
      paymentMethod: _methods[method] ?? method,
      status:        j['status'] as String? ?? 'completed',
    );
  }
}

// ── Stats ─────────────────────────────────────────────────────────────────────
class MemberStats {
  final int totalVisits;
  final int thisMonthVisits;
  final int streak;
  final Set<String> visitDates;

  const MemberStats({
    required this.totalVisits,
    required this.thisMonthVisits,
    required this.streak,
    required this.visitDates,
  });
}

// ── Repository ────────────────────────────────────────────────────────────────
class MemberPortalRepository {
  MemberPortalRepository(this._dio);
  final Dio _dio;

  Future<List<PortalAttendance>> getAttendance() async {
    final res = await _dio.get('/attendance');
    final records = unwrap(res)['records'] as List? ?? [];
    return records
        .map((r) => PortalAttendance.fromJson(r as Map<String, dynamic>))
        .toList();
  }

  Future<List<PortalPayment>> getPayments() async {
    final res = await _dio.get('/payments');
    final payments = unwrap(res)['payments'] as List? ?? [];
    return payments
        .map((p) => PortalPayment.fromJson(p as Map<String, dynamic>))
        .toList();
  }

  Future<MemberStats> getStats() async {
    final records = await getAttendance();
    final now   = DateTime.now();
    final visitDates = records.map((r) => r.date).toSet();
    final thisMonth = records.where((r) {
      final d = DateTime.tryParse(r.date);
      return d != null && d.month == now.month && d.year == now.year;
    }).length;

    int streak = 0;
    var checkDay = DateTime(now.year, now.month, now.day);
    while (true) {
      final ds = '${checkDay.year}-${checkDay.month.toString().padLeft(2,'0')}-${checkDay.day.toString().padLeft(2,'0')}';
      if (visitDates.contains(ds)) {
        streak++;
        checkDay = checkDay.subtract(const Duration(days: 1));
      } else {
        break;
      }
    }

    return MemberStats(
      totalVisits:     records.length,
      thisMonthVisits: thisMonth,
      streak:          streak,
      visitDates:      visitDates,
    );
  }

  Future<DietPlan?> getDietPlan() async {
    final res = await _dio.get('/diet-plan');
    final plan = unwrap(res)['data'] as Map<String, dynamic>?;
    return plan == null ? null : DietPlan.fromJson(plan);
  }

  Future<List<PTSession>> getPTSessions() async {
    final res = await _dio.get('/pt-sessions');
    return rowsOf(res).map(PTSession.fromJson).toList();
  }

  Future<List<BodyMeasurement>> getMeasurements() async {
    final res = await _dio.get('/measurements');
    return rowsOf(res).map(BodyMeasurement.fromJson).toList();
  }

  Future<List<PortalNotification>> getNotifications() async {
    final res = await _dio.get('/notifications');
    return rowsOf(res).map(PortalNotification.fromJson).toList();
  }

  Future<bool> markNotificationRead(int id) async {
    try {
      await _dio.post('/notifications/$id/read');
      return true;
    } catch (_) {
      return false;
    }
  }

  Future<List<TrainerFeedbackItem>> getTrainerFeedback() async {
    final res = await _dio.get('/trainer-feedback');
    return rowsOf(res).map(TrainerFeedbackItem.fromJson).toList();
  }
}

final memberPortalRepoProvider = Provider(
    (ref) => MemberPortalRepository(ref.read(dioProvider)));

final portalAttendanceProvider = FutureProvider.autoDispose<List<PortalAttendance>>(
    (ref) => ref.read(memberPortalRepoProvider).getAttendance());

final portalPaymentsProvider = FutureProvider.autoDispose<List<PortalPayment>>(
    (ref) => ref.read(memberPortalRepoProvider).getPayments());

final portalStatsProvider = FutureProvider.autoDispose<MemberStats>(
    (ref) => ref.read(memberPortalRepoProvider).getStats());

final dietPlanProvider = FutureProvider.autoDispose<DietPlan?>(
    (ref) => ref.read(memberPortalRepoProvider).getDietPlan());

final ptSessionsProvider = FutureProvider.autoDispose<List<PTSession>>(
    (ref) => ref.read(memberPortalRepoProvider).getPTSessions());

final measurementsProvider = FutureProvider.autoDispose<List<BodyMeasurement>>(
    (ref) => ref.read(memberPortalRepoProvider).getMeasurements());

final notificationsProvider = FutureProvider.autoDispose<List<PortalNotification>>(
    (ref) => ref.read(memberPortalRepoProvider).getNotifications());

final trainerFeedbackProvider = FutureProvider.autoDispose<List<TrainerFeedbackItem>>(
    (ref) => ref.read(memberPortalRepoProvider).getTrainerFeedback());
