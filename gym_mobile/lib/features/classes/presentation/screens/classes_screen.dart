import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../../../core/api/api_client.dart';
import '../../../../core/theme/app_theme.dart';
import '../../data/classes_repository.dart';

class ClassesScreen extends ConsumerStatefulWidget {
  const ClassesScreen({super.key});
  @override
  ConsumerState<ClassesScreen> createState() => _ClassesScreenState();
}

class _ClassesScreenState extends ConsumerState<ClassesScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tabController;
  late DateTime _selectedDay;
  late List<DateTime> _weekDays;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 2, vsync: this);
    _selectedDay = DateTime.now();
    _buildWeek();
  }

  void _buildWeek() {
    final today = DateTime.now();
    _weekDays = List.generate(14, (i) => today.add(Duration(days: i)));
  }

  String get _selectedDateStr =>
      DateFormat('yyyy-MM-dd').format(_selectedDay);

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // ── Title ────────────────────────────────────────────────
            const Padding(
              padding: EdgeInsets.fromLTRB(24, 24, 24, 0),
              child: Text('Classes',
                  style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700, color: AppColors.textPrimary)),
            ),

            // ── Day strip ─────────────────────────────────────────────
            const SizedBox(height: 20),
            SizedBox(
              height: 72,
              child: ListView.builder(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 20),
                itemCount: _weekDays.length,
                itemBuilder: (context, i) {
                  final day = _weekDays[i];
                  final isSelected = DateFormat('yyyy-MM-dd').format(day) == _selectedDateStr;
                  final today = DateTime.now();
                  final isToday = day.year == today.year &&
                      day.month == today.month &&
                      day.day == today.day;

                  return GestureDetector(
                    onTap: () => setState(() => _selectedDay = day),
                    child: Container(
                      width: 52,
                      margin: const EdgeInsets.only(right: 8),
                      decoration: BoxDecoration(
                        color: isSelected ? AppColors.primary : AppColors.card,
                        borderRadius: BorderRadius.circular(14),
                        border: isSelected
                            ? null
                            : Border.all(color: AppColors.divider),
                      ),
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          Text(
                            DateFormat('EEE').format(day).toUpperCase(),
                            style: TextStyle(
                              fontSize: 10,
                              fontWeight: FontWeight.w600,
                              color: isSelected
                                  ? Colors.black
                                  : isToday
                                      ? AppColors.primary
                                      : AppColors.textMuted,
                            ),
                          ),
                          const SizedBox(height: 4),
                          Text(
                            '${day.day}',
                            style: TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w700,
                              color: isSelected
                                  ? Colors.black
                                  : AppColors.textPrimary,
                            ),
                          ),
                        ],
                      ),
                    ),
                  );
                },
              ),
            ),

            // ── Tabs ──────────────────────────────────────────────────
            const SizedBox(height: 16),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 24),
              child: Container(
                height: 38,
                decoration: BoxDecoration(
                  color: AppColors.card,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: TabBar(
                  controller: _tabController,
                  indicatorSize: TabBarIndicatorSize.tab,
                  indicator: BoxDecoration(
                    color: AppColors.primary,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  dividerColor: Colors.transparent,
                  labelColor: Colors.black,
                  unselectedLabelColor: AppColors.textMuted,
                  labelStyle: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                  tabs: const [
                    Tab(text: 'All Classes'),
                    Tab(text: 'My Bookings'),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 8),

            // ── Content ───────────────────────────────────────────────
            Expanded(
              child: TabBarView(
                controller: _tabController,
                children: [
                  _AllClassesTab(dateStr: _selectedDateStr),
                  const _MyBookingsTab(),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ── All Classes tab ───────────────────────────────────────────────────────────
class _AllClassesTab extends ConsumerWidget {
  const _AllClassesTab({required this.dateStr});
  final String dateStr;

  void _say(BuildContext context, String message) {
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  // Seats and bookings may have changed, whether or not the request worked.
  void _reload(BuildContext context, WidgetRef ref) {
    if (!context.mounted) return;
    ref.invalidate(classesProvider(dateStr));
    ref.invalidate(myBookingsProvider);
  }

  Future<void> _book(BuildContext context, WidgetRef ref, GymClass c) async {
    try {
      final status = await ref.read(classesRepoProvider).bookClass(c.id);
      if (status == 'waitlisted' && context.mounted) {
        _say(context, 'The class just filled up. You are on the waitlist.');
      }
    } catch (e) {
      if (context.mounted) {
        _say(context, refusalReason(e) ?? 'Could not book the class. Please try again.');
      }
    }
    if (context.mounted) _reload(context, ref);
  }

  Future<void> _cancel(BuildContext context, WidgetRef ref, GymClass c) async {
    final sure = await showDialog<bool>(
      context: context,
      builder: (dialog) => AlertDialog(
        backgroundColor: AppColors.card,
        title: Text(c.isWaitlisted ? 'Leave the waitlist?' : 'Cancel this booking?',
            style: const TextStyle(color: AppColors.textPrimary)),
        content: Text('${c.name}, ${DateFormat('EEE d MMM, h:mm a').format(c.start)}',
            style: const TextStyle(color: AppColors.textSecondary)),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dialog, false),
            child: const Text('Keep it', style: TextStyle(color: AppColors.textMuted)),
          ),
          TextButton(
            onPressed: () => Navigator.pop(dialog, true),
            child: Text(c.isWaitlisted ? 'Leave' : 'Cancel booking',
                style: const TextStyle(color: AppColors.error)),
          ),
        ],
      ),
    );
    if (sure != true || !context.mounted) return;
    try {
      await ref.read(classesRepoProvider).cancelBooking(c.myBookingId!);
    } catch (e) {
      if (context.mounted) {
        _say(context, refusalReason(e) ?? 'Could not cancel. Please try again.');
      }
    }
    if (context.mounted) _reload(context, ref);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final classesAsync = ref.watch(classesProvider(dateStr));

    return classesAsync.when(
      loading: () => const Center(child: CircularProgressIndicator(color: AppColors.primary)),
      error:   (_, __) => const Center(
          child: Text('Could not load classes', style: TextStyle(color: AppColors.textMuted))),
      data: (classes) {
        if (classes.isEmpty) {
          return Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.event_busy, color: AppColors.textMuted, size: 48),
                const SizedBox(height: 12),
                Text('No classes on ${DateFormat('EEEE').format(DateTime.parse(dateStr))}',
                    style: const TextStyle(color: AppColors.textSecondary, fontSize: 15)),
              ],
            ),
          );
        }

        return ListView.builder(
          padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
          itemCount: classes.length,
          itemBuilder: (context, i) => _ClassTile(
            key: ValueKey(classes[i].id),
            gymClass: classes[i],
            onBook:   () => _book(context, ref, classes[i]),
            onCancel: () => _cancel(context, ref, classes[i]),
          ),
        );
      },
    );
  }
}

// ── My Bookings tab ───────────────────────────────────────────────────────────
class _MyBookingsTab extends ConsumerWidget {
  const _MyBookingsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bookingsAsync = ref.watch(myBookingsProvider);

    return bookingsAsync.when(
      loading: () => const Center(child: CircularProgressIndicator(color: AppColors.primary)),
      error:   (_, __) => const Center(
          child: Text('Could not load bookings', style: TextStyle(color: AppColors.textMuted))),
      data: (bookings) {
        if (bookings.isEmpty) {
          return Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.bookmark_border, color: AppColors.textMuted, size: 48),
                const SizedBox(height: 12),
                const Text('No upcoming bookings',
                    style: TextStyle(color: AppColors.textSecondary, fontSize: 15)),
                const SizedBox(height: 4),
                const Text('Book a class from the All Classes tab',
                    style: TextStyle(color: AppColors.textMuted, fontSize: 13)),
              ],
            ),
          );
        }
        return ListView.builder(
          padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
          itemCount: bookings.length,
          itemBuilder: (context, i) => _BookingTile(booking: bookings[i]),
        );
      },
    );
  }
}

// ── Class tile ────────────────────────────────────────────────────────────────
class _ClassTile extends StatefulWidget {
  const _ClassTile({super.key, required this.gymClass, required this.onBook, required this.onCancel});
  final GymClass gymClass;
  final Future<void> Function() onBook;
  final Future<void> Function() onCancel;

  @override
  State<_ClassTile> createState() => _ClassTileState();
}

class _ClassTileState extends State<_ClassTile> {
  bool _loading = false;

  @override
  Widget build(BuildContext context) {
    final c = widget.gymClass;
    final isBooked = c.isBooked;
    final isFull   = c.isFull && !isBooked;

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(
          color: isBooked ? AppColors.primary.withOpacity(0.4) : AppColors.divider,
        ),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Time column
          SizedBox(
            width: 64,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(DateFormat('h:mm a').format(c.start),
                    style: const TextStyle(color: AppColors.textSecondary, fontSize: 12, fontWeight: FontWeight.w600)),
                Text('${c.durationMinutes}m',
                    style: const TextStyle(color: AppColors.textMuted, fontSize: 11)),
              ],
            ),
          ),
          const SizedBox(width: 12),

          // Info
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(
                        color: AppColors.primary.withOpacity(0.12),
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: Text(c.typeLabel,
                          style: const TextStyle(color: AppColors.primary, fontSize: 10, fontWeight: FontWeight.w600)),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(c.name,
                    style: const TextStyle(color: AppColors.textPrimary, fontSize: 15, fontWeight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(c.trainerName,
                    style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
                const SizedBox(height: 2),
                Text('${c.bookedCount}/${c.capacity} spots',
                    style: const TextStyle(color: AppColors.textMuted, fontSize: 11)),
              ],
            ),
          ),

          // Book button
          _loading
              ? const SizedBox(width: 24, height: 24,
                    child: CircularProgressIndicator(strokeWidth: 2, color: AppColors.primary))
              : GestureDetector(
                  onTap: isFull ? null : () async {
                    setState(() => _loading = true);
                    if (isBooked) await widget.onCancel();
                    else          await widget.onBook();
                    if (mounted) setState(() => _loading = false);
                  },
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    decoration: BoxDecoration(
                      color: isBooked
                          ? AppColors.primary.withOpacity(0.12)
                          : isFull
                              ? AppColors.card
                              : AppColors.primary,
                      borderRadius: BorderRadius.circular(20),
                      border: isBooked
                          ? Border.all(color: AppColors.primary)
                          : null,
                    ),
                    child: Text(
                      isBooked
                          ? (c.isWaitlisted ? 'Waitlisted' : '✓ Booked')
                          : isFull ? 'Full' : 'Book',
                      style: TextStyle(
                        color: isBooked
                            ? AppColors.primary
                            : isFull
                                ? AppColors.textMuted
                                : Colors.black,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
        ],
      ),
    );
  }
}

// ── Booking tile (My Bookings tab) ────────────────────────────────────────────
class _BookingTile extends StatelessWidget {
  const _BookingTile({required this.booking});
  final MemberBooking booking;

  @override
  Widget build(BuildContext context) {
    final colour = booking.isWaitlisted ? AppColors.warning : AppColors.success;
    final when = DateFormat('EEE d MMM · h:mm a').format(booking.start);

    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.divider),
      ),
      child: Row(
        children: [
          Icon(booking.isWaitlisted ? Icons.hourglass_top : Icons.check_circle,
              color: colour, size: 20),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(booking.className,
                    style: const TextStyle(color: AppColors.textPrimary, fontSize: 15, fontWeight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(when,
                    style: const TextStyle(color: AppColors.textSecondary, fontSize: 12)),
                if (booking.trainerName.isNotEmpty)
                  Text(booking.trainerName,
                      style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
            decoration: BoxDecoration(
              color: colour.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(20),
            ),
            child: Text(booking.isWaitlisted ? 'WAITLISTED' : 'CONFIRMED',
                style: TextStyle(color: colour, fontSize: 10, fontWeight: FontWeight.w700)),
          ),
        ],
      ),
    );
  }
}
