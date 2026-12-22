import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../../core/api/api_client.dart';

class AttendanceRecord {
  final int id;
  final String checkInTime;
  final String? checkOutTime;
  final String date;

  const AttendanceRecord({
    required this.id,
    required this.checkInTime,
    this.checkOutTime,
    required this.date,
  });

  factory AttendanceRecord.fromJson(Map<String, dynamic> j) {
    final checkIn  = j['check_in_time']  as String? ?? j['created_at'] as String? ?? '';
    final checkOut = j['check_out_time'] as String?;
    String date = '';
    try {
      date = checkIn.substring(0, 10);
    } catch (_) {}
    return AttendanceRecord(
      id:           j['id'] as int,
      checkInTime:  checkIn,
      checkOutTime: checkOut,
      date:         date,
    );
  }
}

class PaymentRecord {
  final int id;
  final double amount;
  final String status;
  final String date;
  final String? planName;
  final String? method;

  const PaymentRecord({
    required this.id,
    required this.amount,
    required this.status,
    required this.date,
    this.planName,
    this.method,
  });

  factory PaymentRecord.fromJson(Map<String, dynamic> j) {
    final sub  = j['subscription'] as Map? ?? {};
    final plan = sub['plan']       as Map? ?? {};
    return PaymentRecord(
      id:       j['id'] as int,
      amount:   (j['amount'] as num? ?? 0).toDouble(),
      status:   j['status'] as String? ?? 'paid',
      date:     j['payment_date'] as String? ?? j['created_at'] as String? ?? '',
      planName: plan['name'] as String?,
      method:   j['payment_method'] as String?,
    );
  }
}

class ProfileRepository {
  ProfileRepository(this._dio);
  final Dio _dio;

  Future<List<AttendanceRecord>> getAttendance(int memberId, {int perPage = 100}) async {
    try {
      final res = await _dio.get('/members/$memberId/attendance',
          queryParameters: {'per_page': perPage, 'sort': 'desc'});
      final body = res.data as Map? ?? {};
      final data = body['data'] as Map? ?? body;
      final list = data['attendance'] as List? ??
          data['records']    as List? ??
          (body['data'] is List ? body['data'] as List : []);
      return list.map((r) => AttendanceRecord.fromJson(r as Map<String, dynamic>)).toList();
    } catch (_) {
      return [];
    }
  }

  Future<List<PaymentRecord>> getPayments(int memberId) async {
    try {
      final res = await _dio.get('/members/$memberId/payments',
          queryParameters: {'per_page': 50, 'sort': 'desc'});
      final body = res.data as Map? ?? {};
      final data = body['data'] as Map? ?? body;
      final list = data['payments'] as List? ??
          (body['data'] is List ? body['data'] as List : []);
      return list.map((p) => PaymentRecord.fromJson(p as Map<String, dynamic>)).toList();
    } catch (_) {
      return [];
    }
  }

}

final profileRepoProvider = Provider((ref) => ProfileRepository(ref.read(dioProvider)));
