import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../auth/presentation/providers/auth_provider.dart';
import '../../../profile/data/member_portal_repository.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  String _greeting() {
    final hour = DateTime.now().hour;
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile   = ref.watch(memberProfileProvider).valueOrNull;
    final statsAsync = ref.watch(portalStatsProvider);
    final attendanceAsync = ref.watch(portalAttendanceProvider);

    final firstName  = profile?.user.firstName ?? 'there';
    final daysLeft   = profile?.daysLeft ?? 0;
    final isExpiring = daysLeft <= 7 && daysLeft >= 0 && profile != null;

    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: CustomScrollView(
          slivers: [
            // ── Header ──────────────────────────────────────────────────
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 24, 24, 0),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(_greeting(),
                              style: const TextStyle(fontSize: 15, color: AppColors.textSecondary)),
                          const SizedBox(height: 2),
                          Text(firstName,
                              style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w700,
                                  color: AppColors.textPrimary)),
                        ],
                      ),
                    ),
                    _AvatarButton(name: profile?.user.fullName ?? ''),
                  ],
                ),
              ),
            ),

            // ── Expiry warning ───────────────────────────────────────────
            if (isExpiring)
              SliverToBoxAdapter(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(24, 16, 24, 0),
                  child: Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: AppColors.warning.withOpacity(0.1),
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: AppColors.warning.withOpacity(0.4)),
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.warning_amber_outlined,
                            color: AppColors.warning, size: 20),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            daysLeft == 0
                                ? 'Your membership expires today! Contact gym to renew.'
                                : 'Your membership expires in $daysLeft days. Contact gym to renew.',
                            style: const TextStyle(color: AppColors.warning, fontSize: 13),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),

            // ── Membership Card ─────────────────────────────────────────
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 20, 24, 0),
                child: _MembershipCard(profile: profile),
              ),
            ),

            // ── Quick stats row ──────────────────────────────────────────
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 16, 24, 0),
                child: statsAsync.when(
                  loading: () => _StatsRowSkeleton(),
                  error: (_, __) => const SizedBox.shrink(),
                  data: (stats) => _StatsRow(stats: stats),
                ),
              ),
            ),

            // ── Quick actions ───────────────────────────────────────────
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 24, 24, 8),
                child: const Text('Quick Actions',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700,
                        color: AppColors.textPrimary)),
              ),
            ),
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 0, 24, 0),
                child: Row(
                  children: [
                    Expanded(child: _QuickAction(
                      icon: Icons.qr_code_2_rounded,
                      label: 'My QR Code',
                      onTap: () => context.push('/qr'),
                    )),
                    const SizedBox(width: 12),
                    Expanded(child: _QuickAction(
                      icon: Icons.calendar_today_outlined,
                      label: 'Book Class',
                      onTap: () => context.go('/classes'),
                    )),
                    const SizedBox(width: 12),
                    Expanded(child: _QuickAction(
                      icon: Icons.fitness_center_outlined,
                      label: 'My Plan',
                      onTap: () => context.go('/fitness'),
                    )),
                  ],
                ),
              ),
            ),

            // ── Recent check-ins ────────────────────────────────────────
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 28, 24, 8),
                child: const Text('Recent Check-ins',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700,
                        color: AppColors.textPrimary)),
              ),
            ),

            attendanceAsync.when(
              loading: () => SliverToBoxAdapter(child: _ShimmerList()),
              error: (_, __) => const SliverToBoxAdapter(child: SizedBox.shrink()),
              data: (records) {
                final recent = records.take(3).toList();
                if (recent.isEmpty) {
                  return SliverToBoxAdapter(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(24, 0, 24, 0),
                      child: Container(
                        padding: const EdgeInsets.all(20),
                        decoration: BoxDecoration(
                          color: AppColors.card,
                          borderRadius: BorderRadius.circular(14),
                          border: Border.all(color: AppColors.divider),
                        ),
                        child: const Center(
                          child: Text('No check-ins yet',
                              style: TextStyle(color: AppColors.textMuted, fontSize: 14)),
                        ),
                      ),
                    ),
                  );
                }
                return SliverList(
                  delegate: SliverChildBuilderDelegate(
                    (context, i) => Padding(
                      padding: const EdgeInsets.fromLTRB(24, 0, 24, 8),
                      child: _CheckInTile(record: recent[i]),
                    ),
                    childCount: recent.length,
                  ),
                );
              },
            ),

            const SliverToBoxAdapter(child: SizedBox(height: 40)),
          ],
        ),
      ),
    );
  }
}

// ── Avatar button ─────────────────────────────────────────────────────────────
class _AvatarButton extends StatelessWidget {
  const _AvatarButton({required this.name});
  final String name;

  String get _initials {
    final parts = name.trim().split(' ');
    if (parts.length >= 2) return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
    if (parts.isNotEmpty && parts[0].isNotEmpty) return parts[0][0].toUpperCase();
    return 'U';
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: () => context.go('/profile'),
      child: Container(
        width: 42, height: 42,
        decoration: BoxDecoration(
          gradient: const LinearGradient(
            colors: [AppColors.gradientStart, AppColors.gradientEnd],
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
          ),
          borderRadius: BorderRadius.circular(21),
        ),
        child: Center(
          child: Text(_initials,
              style: const TextStyle(color: Colors.white, fontSize: 15,
                  fontWeight: FontWeight.w700)),
        ),
      ),
    );
  }
}

// ── Membership card ───────────────────────────────────────────────────────────
class _MembershipCard extends StatelessWidget {
  const _MembershipCard({required this.profile});
  final dynamic profile;

  @override
  Widget build(BuildContext context) {
    final planName  = profile?.planName  ?? 'Standard Plan';
    final daysLeft  = profile?.daysLeft  ?? 0;
    final status    = profile?.status    ?? 'active';
    final memberCode = profile?.memberCode ?? '—';
    final endDate   = profile?.endDate;

    String expiry = '';
    if (endDate != null) {
      try {
        final dt = DateTime.parse(endDate);
        expiry = 'Expires ${DateFormat('MMM d, y').format(dt)}';
      } catch (_) {}
    }

    final isExpiring = daysLeft <= 7 && daysLeft >= 0;

    return Container(
      padding: const EdgeInsets.all(24),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          colors: isExpiring
              ? [const Color(0xFF7C3AED), const Color(0xFF4F46E5)]
              : [AppColors.gradientStart, AppColors.gradientEnd],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
        boxShadow: [
          BoxShadow(
            color: AppColors.primary.withOpacity(0.3),
            blurRadius: 24,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(planName,
                  style: const TextStyle(color: Colors.white70, fontSize: 13,
                      fontWeight: FontWeight.w500)),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: status.toLowerCase() == 'active'
                      ? Colors.white.withOpacity(0.2)
                      : Colors.red.withOpacity(0.3),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(
                  status.toLowerCase() == 'active' ? 'Active' : status.toUpperCase(),
                  style: const TextStyle(color: Colors.white, fontSize: 11,
                      fontWeight: FontWeight.w700),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          Text(
            daysLeft > 0 ? '$daysLeft days left' : 'Expired',
            style: const TextStyle(color: Colors.white, fontSize: 36,
                fontWeight: FontWeight.w800),
          ),
          if (expiry.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(expiry, style: const TextStyle(color: Colors.white60, fontSize: 12)),
          ],
          const SizedBox(height: 20),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(memberCode,
                  style: const TextStyle(color: Colors.white, fontSize: 14,
                      fontWeight: FontWeight.w600, letterSpacing: 1.5,
                      fontFamily: 'monospace')),
              GestureDetector(
                onTap: () => context.push('/qr'),
                child: Container(
                  padding: const EdgeInsets.all(8),
                  decoration: BoxDecoration(
                    color: Colors.white.withOpacity(0.2),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Icon(Icons.qr_code_2_rounded, color: Colors.white, size: 20),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

// ── Stats row ─────────────────────────────────────────────────────────────────
class _StatsRow extends StatelessWidget {
  const _StatsRow({required this.stats});
  final MemberStats stats;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: AppColors.card,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: AppColors.divider),
      ),
      child: Row(
        children: [
          Expanded(child: _StatCell(label: 'Total Visits', value: '${stats.totalVisits}')),
          Container(width: 1, height: 48, color: AppColors.divider),
          Expanded(child: _StatCell(label: 'This Month', value: '${stats.thisMonthVisits}')),
          Container(width: 1, height: 48, color: AppColors.divider),
          Expanded(child: _StatCell(label: 'Streak', value: '${stats.streak} days')),
        ],
      ),
    );
  }
}

class _StatCell extends StatelessWidget {
  const _StatCell({required this.label, required this.value});
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 16),
      child: Column(
        children: [
          Text(value,
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700,
                  color: AppColors.textPrimary)),
          const SizedBox(height: 2),
          Text(label,
              style: const TextStyle(fontSize: 11, color: AppColors.textMuted)),
        ],
      ),
    );
  }
}

class _StatsRowSkeleton extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Container(
      height: 72,
      decoration: BoxDecoration(
        color: AppColors.card, borderRadius: BorderRadius.circular(16),
      ),
    );
  }
}

// ── Quick action tile ─────────────────────────────────────────────────────────
class _QuickAction extends StatelessWidget {
  const _QuickAction({required this.icon, required this.label, required this.onTap});
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 16),
        decoration: BoxDecoration(
          color: AppColors.card,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppColors.divider),
        ),
        child: Column(
          children: [
            Icon(icon, color: AppColors.primary, size: 24),
            const SizedBox(height: 8),
            Text(label,
                textAlign: TextAlign.center,
                style: const TextStyle(color: AppColors.textSecondary, fontSize: 11,
                    fontWeight: FontWeight.w500)),
          ],
        ),
      ),
    );
  }
}

// ── Check-in tile ─────────────────────────────────────────────────────────────
class _CheckInTile extends StatelessWidget {
  const _CheckInTile({required this.record});
  final PortalAttendance record;

  @override
  Widget build(BuildContext context) {
    String timeLabel = '';
    String dayLabel = record.date;
    try {
      if (record.checkInTime.isNotEmpty) {
        final dt = DateTime.parse(record.checkInTime);
        timeLabel = DateFormat('h:mm a').format(dt);
        final today = DateTime.now();
        final yesterday = today.subtract(const Duration(days: 1));
        if (dt.year == today.year && dt.month == today.month && dt.day == today.day) {
          dayLabel = 'Today';
        } else if (dt.year == yesterday.year && dt.month == yesterday.month && dt.day == yesterday.day) {
          dayLabel = 'Yesterday';
        } else {
          dayLabel = DateFormat('EEE, MMM d').format(dt);
        }
      }
    } catch (_) {}

    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: AppColors.card,
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: AppColors.divider),
      ),
      child: Row(
        children: [
          Container(
            width: 36, height: 36,
            decoration: BoxDecoration(
              color: AppColors.primary.withOpacity(0.1),
              borderRadius: BorderRadius.circular(10),
            ),
            child: const Icon(Icons.login, color: AppColors.primary, size: 16),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Text(dayLabel,
                style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500,
                    color: AppColors.textPrimary)),
          ),
          if (timeLabel.isNotEmpty)
            Text(timeLabel,
                style: const TextStyle(fontSize: 13, color: AppColors.textMuted)),
        ],
      ),
    );
  }
}

// ── Shimmer placeholder ───────────────────────────────────────────────────────
class _ShimmerList extends StatelessWidget {
  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 24),
      child: Column(
        children: List.generate(3, (i) => Container(
          margin: const EdgeInsets.only(bottom: 8),
          height: 60,
          decoration: BoxDecoration(
            color: AppColors.card, borderRadius: BorderRadius.circular(12),
          ),
        )),
      ),
    );
  }
}
