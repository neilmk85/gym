import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/api/api_client.dart';

// Paths and field names here are the member portal's, served by
// gym-backend/internal/handlers/member_portal_handler.go.

class GymClass {
  final int id;
  final String name;
  final String type;
  final DateTime start; // in the phone's own time
  final int durationMinutes;
  final String trainerName;
  final int capacity;
  final int bookedCount;
  final int? myBookingId; // set when this member has a seat or a waitlist place
  final String? myBookingStatus;

  const GymClass({
    required this.id,
    required this.name,
    required this.type,
    required this.start,
    required this.durationMinutes,
    required this.trainerName,
    required this.capacity,
    required this.bookedCount,
    this.myBookingId,
    this.myBookingStatus,
  });

  bool get isBooked => myBookingId != null;
  bool get isWaitlisted => myBookingStatus == 'waitlisted';
  bool get isFull => bookedCount >= capacity;

  static const _typeLabels = {
    'bollyfit_dance': 'Bollyfit Dance',
    'functional_batch': 'Functional Batch',
    'steam_bath': 'Steam Bath',
    'crossfit': 'CrossFit',
    'hiit': 'HIIT',
  };

  String get typeLabel =>
      _typeLabels[type] ?? '${type[0].toUpperCase()}${type.substring(1)}';

  factory GymClass.fromJson(Map<String, dynamic> j) {
    final trainer = j['trainer_name'] as String? ?? '';
    return GymClass(
      id:              j['id'] as int,
      name:            j['name'] as String,
      type:            j['class_type'] as String,
      start:           DateTime.parse(j['scheduled_at'] as String).toLocal(),
      durationMinutes: j['duration_minutes'] as int,
      trainerName:     trainer.isEmpty ? 'Staff' : trainer,
      capacity:        j['capacity'] as int,
      bookedCount:     j['booked_count'] as int,
      myBookingId:     j['booking_id'] as int?,
      myBookingStatus: j['booking_status'] as String?,
    );
  }
}

class MemberBooking {
  final int id;
  final String className;
  final String trainerName;
  final DateTime start; // in the phone's own time
  final String status;

  const MemberBooking({
    required this.id,
    required this.className,
    required this.trainerName,
    required this.start,
    required this.status,
  });

  bool get isWaitlisted => status == 'waitlisted';
  bool get isUpcoming =>
      (status == 'confirmed' || isWaitlisted) && start.isAfter(DateTime.now());

  factory MemberBooking.fromJson(Map<String, dynamic> j) => MemberBooking(
        id:          j['id'] as int,
        className:   j['class_name'] as String,
        trainerName: j['trainer_name'] as String? ?? '',
        start:       DateTime.parse(j['scheduled_at'] as String).toLocal(),
        status:      j['status'] as String,
      );
}

class ClassesRepository {
  ClassesRepository(this._dio);
  final Dio _dio;

  Future<List<GymClass>> getClasses(String date) async {
    final res = await _dio.get('/classes', queryParameters: {'date': date});
    return rowsOf(res).map(GymClass.fromJson).toList();
  }

  Future<List<MemberBooking>> getUpcomingBookings() async {
    final res = await _dio.get('/my-bookings');
    return rowsOf(res).map(MemberBooking.fromJson).where((b) => b.isUpcoming).toList()
      ..sort((a, b) => a.start.compareTo(b.start));
  }

  /// Returns "confirmed" or "waitlisted". Throws when the server refuses.
  Future<String> bookClass(int classId) async {
    final res = await _dio.post('/classes/$classId/book');
    return unwrap(res)['data']['status'] as String;
  }

  Future<void> cancelBooking(int bookingId) =>
      _dio.delete('/bookings/$bookingId');
}

final classesRepoProvider = Provider((ref) => ClassesRepository(ref.read(dioProvider)));

final classesProvider = FutureProvider.autoDispose
    .family<List<GymClass>, String>((ref, date) =>
        ref.read(classesRepoProvider).getClasses(date));

final myBookingsProvider = FutureProvider.autoDispose<List<MemberBooking>>(
    (ref) => ref.read(classesRepoProvider).getUpcomingBookings());
