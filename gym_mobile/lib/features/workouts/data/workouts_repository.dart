import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/api/api_client.dart';

/// The plan a trainer assigned, from GET /workout-plan. The trainer writes it
/// as free text.
class WorkoutPlan {
  final int id;
  final String title;
  final String? trainerName;
  final String? difficulty;
  final int durationWeeks;
  final int sessionsPerWeek;
  final String details;
  final String? notes;

  const WorkoutPlan({
    required this.id,
    required this.title,
    this.trainerName,
    this.difficulty,
    this.durationWeeks = 0,
    this.sessionsPerWeek = 0,
    required this.details,
    this.notes,
  });

  factory WorkoutPlan.fromJson(Map<String, dynamic> j) {
    final t = j['template'] as Map<String, dynamic>? ?? const {};
    String? filled(Object? text) =>
        text is String && text.trim().isNotEmpty ? text.trim() : null;

    return WorkoutPlan(
      id:              j['id'] as int,
      title:           filled(j['title']) ?? 'My Workout Plan',
      trainerName:     filled(j['trainer_name']),
      difficulty:      filled(t['difficulty']),
      durationWeeks:   (t['duration_weeks'] as num?)?.toInt() ?? 0,
      sessionsPerWeek: (t['sessions_per_week'] as num?)?.toInt() ?? 0,
      details: [filled(j['description']), filled(t['workout_plan'])]
          .whereType<String>()
          .join('\n\n'),
      notes:           filled(j['notes']),
    );
  }
}

class WorkoutsRepository {
  WorkoutsRepository(this._dio);
  final Dio _dio;

  Future<WorkoutPlan?> getWorkoutPlan() async {
    final res = await _dio.get('/workout-plan');
    final plan = unwrap(res)['data'] as Map<String, dynamic>?;
    return plan == null ? null : WorkoutPlan.fromJson(plan);
  }
}

final workoutsRepoProvider = Provider((ref) => WorkoutsRepository(ref.read(dioProvider)));

// No longer needs memberId — member portal resolves to the logged-in member automatically
final workoutPlanProvider = FutureProvider.autoDispose<WorkoutPlan?>(
    (ref) => ref.read(workoutsRepoProvider).getWorkoutPlan());
