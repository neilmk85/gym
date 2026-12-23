import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../workouts/data/workouts_repository.dart';
import '../../../profile/data/member_portal_repository.dart';

class FitnessScreen extends ConsumerStatefulWidget {
  const FitnessScreen({super.key});
  @override
  ConsumerState<FitnessScreen> createState() => _FitnessScreenState();
}

class _FitnessScreenState extends ConsumerState<FitnessScreen>
    with SingleTickerProviderStateMixin {
  late TabController _tab;

  @override
  void initState() {
    super.initState();
    _tab = TabController(length: 4, vsync: this);
  }

  @override
  void dispose() {
    _tab.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.background,
      body: SafeArea(
        child: Column(
          children: [
            // Header
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 20, 24, 0),
              child: Row(
                children: const [
                  Text('Fitness',
                      style: TextStyle(fontSize: 28, fontWeight: FontWeight.w700,
                          color: AppColors.textPrimary)),
                ],
              ),
            ),
            const SizedBox(height: 16),

            // Tab bar
            Container(
              margin: const EdgeInsets.symmetric(horizontal: 16),
              decoration: BoxDecoration(
                color: AppColors.card,
                borderRadius: BorderRadius.circular(12),
              ),
              child: TabBar(
                controller: _tab,
                indicator: BoxDecoration(
                  color: AppColors.primary,
                  borderRadius: BorderRadius.circular(10),
                ),
                indicatorSize: TabBarIndicatorSize.tab,
                labelColor: Colors.black,
                unselectedLabelColor: AppColors.textMuted,
                labelStyle: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700),
                unselectedLabelStyle: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500),
                padding: const EdgeInsets.all(4),
                tabs: const [
                  Tab(text: 'Workouts'),
                  Tab(text: 'Diet'),
                  Tab(text: 'PT'),
                  Tab(text: 'Progress'),
                ],
              ),
            ),
            const SizedBox(height: 8),

            // Tab content
            Expanded(
              child: TabBarView(
                controller: _tab,
                children: const [
                  _WorkoutsTab(),
                  _DietTab(),
                  _PTSessionsTab(),
                  _ProgressTab(),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ── Workouts tab ──────────────────────────────────────────────────────────────
class _WorkoutsTab extends ConsumerWidget {
  const _WorkoutsTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final planAsync = ref.watch(workoutPlanProvider);

    return planAsync.when(
      loading: () => const Center(child: CircularProgressIndicator(color: AppColors.primary)),
      error: (_, __) => const _LoadFailed(Icons.fitness_center_outlined),
      data: (plan) => plan == null
          ? _EmptyState(
              icon: Icons.fitness_center_outlined,
              title: 'No workout plan assigned',
              message: 'Your trainer will assign a plan soon.',
            )
          : _AssignedPlan(
              title: plan.title,
              trainerName: plan.trainerName,
              facts: [
                if (plan.difficulty != null)
                  '${plan.difficulty![0].toUpperCase()}${plan.difficulty!.substring(1)}',
                if (plan.durationWeeks > 0) '${plan.durationWeeks} weeks',
                if (plan.sessionsPerWeek > 0) '${plan.sessionsPerWeek} sessions a week',
              ],
              details: plan.details,
              notes: plan.notes,
            ),
    );
  }
}

// ── Diet tab ──────────────────────────────────────────────────────────────────
class _DietTab extends ConsumerWidget {
  const _DietTab();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final planAsync = ref.watch(dietPlanProvider);
    return planAsync.when(
      loading: () => const Center(child: CircularProgressIndicator(color: AppColors.primary)),
      error: (_, __) => const _LoadFailed(Icons.restaurant_menu_outlined),
      data: (plan) => plan == null
          ? _EmptyState(
              icon: Icons.restaurant_menu_outlined,
              title: 'No diet plan assigned',
              message: 'Your trainer will assign a diet plan soon.',
            )
          : _AssignedPlan(
              title: plan.title,
              trainerName: plan.trainerName,
              facts: [
                if (plan.calories > 0) '${plan.calories} kcal',
                if (plan.proteinG > 0) 'Protein ${plan.proteinG.round()} g',
                if (plan.carbsG > 0) 'Carbs ${plan.carbsG.round()} g',
                if (plan.fatG > 0) 'Fat ${plan.fatG.round()} g',
              ],
              details: plan.details,
              notes: plan.notes,
            ),
    );
  }
}

// ── Assigned plan (workout or diet) ──────────────────────────────────────────
class _AssignedPlan extends StatelessWidget {
  const _AssignedPlan({
    required this.title,
    required this.trainerName,
    required this.facts,
    required this.details,
    required this.notes,
  });
  final String title;
  final String? trainerName;
  final List<String> facts;
  final String details;
  final String? notes;

  Widget _card(Widget child) => Container(
        width: double.infinity,
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: AppColors.card,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: AppColors.divider),
        ),
        child: child,
      );

  @override
  Widget build(BuildContext context) {
    const body = TextStyle(fontSize: 14, height: 1.5, color: AppColors.textPrimary);

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: [
        Text(title,
            style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700,
                color: AppColors.textPrimary)),
        if (trainerName != null) ...[
          const SizedBox(height: 4),
          Row(children: [
            const Icon(Icons.person_outline, size: 14, color: AppColors.textMuted),
            const SizedBox(width: 4),
            Text('Assigned by $trainerName',
                style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
          ]),
        ],
        if (facts.isNotEmpty) ...[
          const SizedBox(height: 12),
          Wrap(
            spacing: 8, runSpacing: 8,
            children: [
              for (final fact in facts)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    color: AppColors.primary.withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(fact,
                      style: const TextStyle(fontSize: 12, color: AppColors.primary,
                          fontWeight: FontWeight.w600)),
                ),
            ],
          ),
        ],
        const SizedBox(height: 14),
        if (details.isNotEmpty) _card(Text(details, style: body)),
        if (notes != null)
          _card(Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Notes',
                  style: TextStyle(fontSize: 12, color: AppColors.textMuted)),
              const SizedBox(height: 4),
              Text(notes!, style: body),
            ],
          )),
      ],
    );
  }
}

// ── PT Sessions tab ───────────────────────────────────────────────────────────
class _PTSessionsTab extends ConsumerWidget {
  const _PTSessionsTab();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final sessionsAsync = ref.watch(ptSessionsProvider);
    return sessionsAsync.when(
      loading: () => const Center(child: CircularProgressIndicator(color: AppColors.primary)),
      error: (_, __) => const _LoadFailed(Icons.sports_martial_arts_outlined),
      data: (sessions) => sessions.isEmpty
          ? _EmptyState(
              icon: Icons.sports_martial_arts_outlined,
              title: 'No PT sessions',
              message: 'Book personal training sessions at the gym.',
            )
          : _PTSessionsList(sessions: sessions),
    );
  }
}

class _PTSessionsList extends StatelessWidget {
  const _PTSessionsList({required this.sessions});
  final List<PTSession> sessions;
  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: sessions.map((s) => _PTSessionTile(session: s)).toList(),
    );
  }
}

class _PTSessionTile extends StatelessWidget {
  const _PTSessionTile({required this.session});
  final PTSession session;
  @override
  Widget build(BuildContext context) {
    String dateLabel = session.sessionDate;
    try {
      final dt = DateTime.parse(session.sessionDate);
      dateLabel = DateFormat('EEE, MMM d · h:mm a').format(dt);
    } catch (_) {}

    final isUpcoming = session.status == 'scheduled';
    final statusColor = isUpcoming ? AppColors.primary
        : session.status == 'completed' ? AppColors.success : AppColors.warning;

    return Container(
      margin: const EdgeInsets.only(bottom: 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.divider),
      ),
      child: Row(children: [
        Container(
          width: 44, height: 44,
          decoration: BoxDecoration(
            color: statusColor.withOpacity(0.1),
            borderRadius: BorderRadius.circular(12),
          ),
          child: Icon(Icons.sports_martial_arts_outlined, color: statusColor, size: 22),
        ),
        const SizedBox(width: 12),
        Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(session.trainerName ?? 'Personal Training',
              style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600,
                  color: AppColors.textPrimary)),
          Text(dateLabel, style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
          if (session.durationMinutes != null)
            Text('${session.durationMinutes} min',
                style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
        ])),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(
            color: statusColor.withOpacity(0.1),
            borderRadius: BorderRadius.circular(20),
          ),
          child: Text(session.status.toUpperCase(),
              style: TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: statusColor)),
        ),
      ]),
    );
  }
}

// ── Progress tab ──────────────────────────────────────────────────────────────
class _ProgressTab extends ConsumerWidget {
  const _ProgressTab();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final measAsync = ref.watch(measurementsProvider);
    return measAsync.when(
      loading: () => const Center(child: CircularProgressIndicator(color: AppColors.primary)),
      error: (_, __) => const _LoadFailed(Icons.show_chart_outlined),
      data: (measurements) => measurements.isEmpty
          ? _EmptyState(
              icon: Icons.show_chart_outlined,
              title: 'No progress data yet',
              message: 'Your trainer will log your body measurements.',
            )
          : _MeasurementsList(measurements: measurements),
    );
  }
}

class _MeasurementsList extends StatelessWidget {
  const _MeasurementsList({required this.measurements});
  final List<BodyMeasurement> measurements;
  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: measurements.map((m) => _MeasurementCard(measurement: m)).toList(),
    );
  }
}

class _MeasurementCard extends StatelessWidget {
  const _MeasurementCard({required this.measurement});
  final BodyMeasurement measurement;
  @override
  Widget build(BuildContext context) {
    String dateLabel = measurement.measuredAt;
    try {
      final dt = DateTime.parse(measurement.measuredAt);
      dateLabel = DateFormat('MMM d, y').format(dt);
    } catch (_) {}

    final metrics = <String, String>{};
    if (measurement.weightKg != null) metrics['Weight'] = '${measurement.weightKg!.toStringAsFixed(1)} kg';
    if (measurement.heightCm != null) metrics['Height'] = '${measurement.heightCm!.toStringAsFixed(0)} cm';
    if (measurement.bmi != null)      metrics['BMI']    = measurement.bmi!.toStringAsFixed(1);
    if (measurement.bodyFatPct != null)   metrics['Body Fat'] = '${measurement.bodyFatPct!.toStringAsFixed(1)}%';
    if (measurement.muscleMassKg != null) metrics['Muscle']   = '${measurement.muscleMassKg!.toStringAsFixed(1)} kg';
    if (measurement.waistCm != null)  metrics['Waist']  = '${measurement.waistCm!.toStringAsFixed(0)} cm';
    if (measurement.chestCm != null)  metrics['Chest']  = '${measurement.chestCm!.toStringAsFixed(0)} cm';
    if (measurement.hipsCm != null)   metrics['Hips']   = '${measurement.hipsCm!.toStringAsFixed(0)} cm';
    if (measurement.bicepCm != null)  metrics['Bicep']  = '${measurement.bicepCm!.toStringAsFixed(0)} cm';

    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      decoration: BoxDecoration(
        color: AppColors.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.divider),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
            child: Row(children: [
              const Icon(Icons.calendar_today_outlined, size: 14, color: AppColors.textMuted),
              const SizedBox(width: 6),
              Text(dateLabel, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600,
                  color: AppColors.textPrimary)),
            ]),
          ),
          if (metrics.isNotEmpty) ...[
            const Divider(color: AppColors.divider, height: 1),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Wrap(
                spacing: 12, runSpacing: 12,
                children: metrics.entries.map((e) => SizedBox(
                  width: 90,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(e.key, style: const TextStyle(fontSize: 11, color: AppColors.textMuted)),
                      const SizedBox(height: 2),
                      Text(e.value, style: const TextStyle(fontSize: 15,
                          fontWeight: FontWeight.w700, color: AppColors.textPrimary)),
                    ],
                  ),
                )).toList(),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _LoadFailed extends StatelessWidget {
  const _LoadFailed(this.icon);
  final IconData icon;

  @override
  Widget build(BuildContext context) => _EmptyState(
        icon: icon,
        title: 'Could not load this',
        message: 'Check your connection and try again.',
      );
}

// ── Shared empty state ────────────────────────────────────────────────────────
class _EmptyState extends StatelessWidget {
  const _EmptyState({
    required this.icon,
    required this.title,
    required this.message,
    this.comingSoon = false,
  });
  final IconData icon;
  final String title;
  final String message;
  final bool comingSoon;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 80, height: 80,
              decoration: BoxDecoration(
                color: AppColors.card, borderRadius: BorderRadius.circular(20),
              ),
              child: Icon(icon, color: AppColors.textMuted, size: 36),
            ),
            const SizedBox(height: 20),
            if (comingSoon)
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                  color: AppColors.primary.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(20),
                  border: Border.all(color: AppColors.primary.withOpacity(0.3)),
                ),
                child: const Text('COMING SOON',
                    style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700,
                        color: AppColors.primary, letterSpacing: 1)),
              ),
            Text(title,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600,
                    color: AppColors.textPrimary)),
            const SizedBox(height: 8),
            Text(message,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 14, color: AppColors.textSecondary)),
          ],
        ),
      ),
    );
  }
}
