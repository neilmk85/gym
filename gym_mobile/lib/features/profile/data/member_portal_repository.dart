import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/api/api_client.dart';

// ── Diet Plan ─────────────────────────────────────────────────────────────────
class DietItem {
  final String foodName;
  final String? quantity;
  final int? calories;
  const DietItem({required this.foodName, this.quantity, this.calories});
  factory DietItem.fromJson(Map<String, dynamic> j) {
    final food = j['food'] as Map? ?? {};
    return DietItem(
      foodName: food['name'] as String? ?? j['name'] as String? ?? j['food_name'] as String? ?? '',
      quantity: j['quantity']?.toString(),
      calories: (j['calories'] as num?)?.toInt() ?? (food['calories_per_100g'] as num?)?.toInt(),
    );
  }
}

class DietMeal {
  final String mealName;
  final String? timeSuggestion;
  final List<DietItem> items;
  const DietMeal({required this.mealName, this.timeSuggestion, required this.items});
  factory DietMeal.fromJson(Map<String, dynamic> j) {
    final foodList = j['foods'] as List? ?? j['items'] as List? ?? [];
    return DietMeal(
      mealName: j['meal_type'] as String? ?? j['meal_name'] as String? ?? 'Meal',
      timeSuggestion: j['time_suggestion'] as String?,
      items: foodList.map((f) => DietItem.fromJson(f as Map<String, dynamic>)).toList(),
    );
  }
}

class DietPlan {
  final int id;
  final String title;
  final String? trainerName;
  final List<DietMeal> meals;
  const DietPlan({required this.id, required this.title, this.trainerName, required this.meals});
  factory DietPlan.fromJson(Map<String, dynamic> j) {
    final trainer = j['trainer'] as Map? ?? {};
    final trainerUser = trainer['user'] as Map? ?? {};
    final trainerName = '${trainerUser['first_name'] ?? ''} ${trainerUser['last_name'] ?? ''}'.trim();
    final mealList = j['meals'] as List? ?? j['diet_meals'] as List? ?? [];
    return DietPlan(
      id: j['id'] as int? ?? 0,
      title: j['title'] as String? ?? j['name'] as String? ?? 'My Diet Plan',
      trainerName: trainerName.isEmpty ? null : trainerName,
      meals: mealList.map((m) => DietMeal.fromJson(m as Map<String, dynamic>)).toList(),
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
  factory PTSession.fromJson(Map<String, dynamic> j) {
    final trainer = j['trainer'] as Map? ?? {};
    final trainerUser = trainer['user'] as Map? ?? {};
    final tn = '${trainerUser['first_name'] ?? ''} ${trainerUser['last_name'] ?? ''}'.trim();
    return PTSession(
      id: j['id'] as int? ?? 0,
      sessionDate: j['session_date'] as String? ?? j['scheduled_at'] as String? ?? '',
      trainerName: tn.isEmpty ? null : tn,
      durationMinutes: (j['duration_minutes'] as num?)?.toInt(),
      status: j['status'] as String? ?? 'scheduled',
      notes: j['notes'] as String?,
    );
  }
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
  factory TrainerFeedbackItem.fromJson(Map<String, dynamic> j) {
    final trainer = j['trainer'] as Map? ?? {};
    final trainerUser = trainer['user'] as Map? ?? {};
    final tn = '${trainerUser['first_name'] ?? ''} ${trainerUser['last_name'] ?? ''}'.trim();
    return TrainerFeedbackItem(
      id:              j['id'] as int? ?? 0,
      trainerName:     tn.isEmpty ? null : tn,
      feedback:        j['feedback'] as String? ?? '',
      rating:          j['rating'] as String?,
      goals:           j['goals'] as String?,
      recommendations: j['recommendations'] as String?,
      feedbackDate:    j['feedback_date'] as String? ?? j['created_at'] as String? ?? '',
    );
  }
}

// ── Attendance ────────────────────────────────────────────────────────────────
class PortalAttendance {
  final String date;
  final String checkInTime;

  const PortalAttendance({required this.date, required this.checkInTime});

  factory PortalAttendance.fromJson(Map<String, dynamic> j) {
    final checkIn = j['check_in_time'] as String? ?? j['created_at'] as String? ?? '';
    String date = j['date'] as String? ?? '';
    if (date.isEmpty && checkIn.length >= 10) date = checkIn.substring(0, 10);
    return PortalAttendance(date: date, checkInTime: checkIn);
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

  factory PortalPayment.fromJson(Map<String, dynamic> j) => PortalPayment(
    id:            j['id'] as int? ?? 0,
    amount:        (j['amount'] as num? ?? 0).toDouble(),
    paymentDate:   j['payment_date'] as String? ?? j['created_at'] as String? ?? '',
    planName:      j['plan_name'] as String? ?? '',
    paymentMethod: j['payment_method'] as String? ?? '',
    status:        j['status'] as String? ?? 'completed',
  );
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
    try {
      final res = await _dio.get('/attendance');
      final body = res.data as Map? ?? {};
      final data = body['data'] as Map? ?? body;
      final list = data['attendance'] as List? ??
          data['records'] as List? ??
          (body['data'] is List ? body['data'] as List : []);
      return list.map((r) => PortalAttendance.fromJson(r as Map<String, dynamic>)).toList();
    } catch (_) {
      return [];
    }
  }

  Future<List<PortalPayment>> getPayments() async {
    try {
      final res = await _dio.get('/payments');
      final body = res.data as Map? ?? {};
      final data = body['data'] as Map? ?? body;
      final list = data['payments'] as List? ??
          data['records'] as List? ??
          (body['data'] is List ? body['data'] as List : []);
      return list.map((p) => PortalPayment.fromJson(p as Map<String, dynamic>)).toList();
    } catch (_) {
      return [];
    }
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
    try {
      final res = await _dio.get('/diet-plan');
      final body = res.data as Map? ?? {};
      final data = body['data'] as Map? ?? body;
      final plan = data['plan'] as Map? ?? data['diet_plan'] as Map? ??
          data['assignment'] as Map? ?? (data.containsKey('id') ? data : null);
      if (plan == null || plan.isEmpty) return null;
      return DietPlan.fromJson(Map<String, dynamic>.from(plan));
    } catch (_) {
      return null;
    }
  }

  Future<List<PTSession>> getPTSessions() async {
    try {
      final res = await _dio.get('/pt-sessions');
      final body = res.data as Map? ?? {};
      final data = body['data'] as Map? ?? body;
      final list = data['sessions'] as List? ?? data['pt_sessions'] as List? ??
          (body['data'] is List ? body['data'] as List : []);
      return list.map((s) => PTSession.fromJson(s as Map<String, dynamic>)).toList();
    } catch (_) {
      return [];
    }
  }

  Future<List<BodyMeasurement>> getMeasurements() async {
    try {
      final res = await _dio.get('/measurements');
      final body = res.data as Map? ?? {};
      final data = body['data'] as Map? ?? body;
      final list = data['measurements'] as List? ?? data['records'] as List? ??
          (body['data'] is List ? body['data'] as List : []);
      return list.map((m) => BodyMeasurement.fromJson(m as Map<String, dynamic>)).toList();
    } catch (_) {
      return [];
    }
  }

  Future<List<PortalNotification>> getNotifications() async {
    try {
      final res = await _dio.get('/notifications');
      final body = res.data as Map? ?? {};
      final data = body['data'] as Map? ?? body;
      final list = data['notifications'] as List? ?? data['items'] as List? ??
          (body['data'] is List ? body['data'] as List : []);
      return list.map((n) => PortalNotification.fromJson(n as Map<String, dynamic>)).toList();
    } catch (_) {
      return [];
    }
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
    try {
      final res = await _dio.get('/trainer-feedback');
      final body = res.data as Map? ?? {};
      final data = body['data'] as Map? ?? body;
      final list = data['feedback'] as List? ?? data['items'] as List? ??
          (body['data'] is List ? body['data'] as List : []);
      return list.map((f) => TrainerFeedbackItem.fromJson(f as Map<String, dynamic>)).toList();
    } catch (_) {
      return [];
    }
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
