import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../profile/data/member_portal_repository.dart';

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final notifAsync = ref.watch(notificationsProvider);

    return Scaffold(
      backgroundColor: AppColors.background,
      appBar: AppBar(
        title: const Text('Notifications'),
        leading: IconButton(
          icon: const Icon(Icons.arrow_back_ios_new, size: 18),
          onPressed: () => context.pop(),
        ),
        actions: [
          notifAsync.maybeWhen(
            data: (notifs) => notifs.any((n) => !n.isRead)
                ? TextButton(
                    onPressed: () => _markAllRead(ref, notifs),
                    child: const Text('Mark all read',
                        style: TextStyle(color: AppColors.primary, fontSize: 13)),
                  )
                : const SizedBox.shrink(),
            orElse: () => const SizedBox.shrink(),
          ),
        ],
      ),
      body: notifAsync.when(
        loading: () => const Center(child: CircularProgressIndicator(color: AppColors.primary)),
        error: (_, __) => const _ErrorState(),
        data: (notifs) => notifs.isEmpty
            ? const _EmptyState()
            : _NotificationsList(notifications: notifs),
      ),
    );
  }

  Future<void> _markAllRead(WidgetRef ref, List<PortalNotification> notifs) async {
    final repo = ref.read(memberPortalRepoProvider);
    final unread = notifs.where((n) => !n.isRead);
    await Future.wait(unread.map((n) => repo.markNotificationRead(n.id)));
    ref.invalidate(notificationsProvider);
  }
}

class _NotificationsList extends StatelessWidget {
  const _NotificationsList({required this.notifications});
  final List<PortalNotification> notifications;

  @override
  Widget build(BuildContext context) {
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      itemCount: notifications.length,
      itemBuilder: (ctx, i) => _NotificationTile(notif: notifications[i]),
    );
  }
}

class _NotificationTile extends ConsumerWidget {
  const _NotificationTile({required this.notif});
  final PortalNotification notif;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    String timeLabel = notif.createdAt;
    try {
      final dt = DateTime.parse(notif.createdAt).toLocal();
      final now = DateTime.now();
      final diff = now.difference(dt);
      if (diff.inMinutes < 60) {
        timeLabel = '${diff.inMinutes}m ago';
      } else if (diff.inHours < 24) {
        timeLabel = '${diff.inHours}h ago';
      } else if (diff.inDays < 7) {
        timeLabel = '${diff.inDays}d ago';
      } else {
        timeLabel = DateFormat('MMM d').format(dt);
      }
    } catch (_) {}

    final icon = _iconForType(notif.type);
    final color = _colorForType(notif.type);

    return GestureDetector(
      onTap: () async {
        if (!notif.isRead) {
          await ref.read(memberPortalRepoProvider).markNotificationRead(notif.id);
          ref.invalidate(notificationsProvider);
        }
      },
      child: Container(
        margin: const EdgeInsets.only(bottom: 8),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: notif.isRead ? AppColors.card : AppColors.card.withOpacity(0.95),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: notif.isRead ? AppColors.divider : color.withOpacity(0.3),
          ),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Container(
              width: 42, height: 42,
              decoration: BoxDecoration(
                color: color.withOpacity(0.1),
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(icon, color: color, size: 20),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(children: [
                    Expanded(
                      child: Text(notif.title,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: notif.isRead ? FontWeight.w500 : FontWeight.w700,
                            color: AppColors.textPrimary,
                          )),
                    ),
                    Text(timeLabel,
                        style: const TextStyle(fontSize: 11, color: AppColors.textMuted)),
                  ]),
                  if (notif.body.isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(notif.body,
                        style: const TextStyle(fontSize: 13, color: AppColors.textSecondary),
                        maxLines: 2, overflow: TextOverflow.ellipsis),
                  ],
                ],
              ),
            ),
            if (!notif.isRead) ...[
              const SizedBox(width: 8),
              Container(
                width: 8, height: 8,
                decoration: const BoxDecoration(
                  color: AppColors.primary, shape: BoxShape.circle),
              ),
            ],
          ],
        ),
      ),
    );
  }

  IconData _iconForType(String type) {
    if (type.contains('payment') || type.contains('invoice')) return Icons.receipt_outlined;
    if (type.contains('expir') || type.contains('renewal')) return Icons.access_time_outlined;
    if (type.contains('birthday')) return Icons.cake_outlined;
    if (type.contains('checkin') || type.contains('attendance')) return Icons.qr_code_outlined;
    if (type.contains('class') || type.contains('booking')) return Icons.event_outlined;
    if (type.contains('balance') || type.contains('due')) return Icons.warning_amber_outlined;
    return Icons.notifications_outlined;
  }

  Color _colorForType(String type) {
    if (type.contains('payment') || type.contains('invoice')) return AppColors.success;
    if (type.contains('expir') || type.contains('renewal')) return AppColors.warning;
    if (type.contains('birthday')) return const Color(0xFFE040FB);
    if (type.contains('balance') || type.contains('due')) return AppColors.error;
    return AppColors.primary;
  }
}

class _EmptyState extends StatelessWidget {
  const _EmptyState();
  @override
  Widget build(BuildContext context) {
    return const Center(
      child: Padding(
        padding: EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.notifications_none_outlined, color: AppColors.textMuted, size: 64),
            SizedBox(height: 20),
            Text('No notifications',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600,
                    color: AppColors.textPrimary)),
            SizedBox(height: 8),
            Text(
              'Renewal reminders, payment receipts, and birthday wishes will appear here.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 14, color: AppColors.textSecondary),
            ),
          ],
        ),
      ),
    );
  }
}

class _ErrorState extends StatelessWidget {
  const _ErrorState();
  @override
  Widget build(BuildContext context) {
    return const Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.error_outline, color: AppColors.textMuted, size: 48),
          SizedBox(height: 12),
          Text('Could not load notifications',
              style: TextStyle(color: AppColors.textSecondary, fontSize: 15)),
        ],
      ),
    );
  }
}
