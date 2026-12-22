import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../../../core/theme/app_theme.dart';
import '../../../workouts/data/workouts_repository.dart';
import '../../../workouts/presentation/screens/workouts_screen.dart';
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
      error: (_, __) => _EmptyState(
        icon: Icons.fitness_center_outlined,
        title: 'No workout plan assigned',
        message: 'Your trainer will assign a plan soon.',
      ),
      data: (plan) => plan == null
          ? _EmptyState(
              icon: Icons.fitness_center_outlined,
              title: 'No workout plan assigned',
              message: 'Your trainer will assign a plan soon.',
            )
          : _PlanView(plan: plan),
    );
  }
}

class _PlanView extends StatelessWidget {
  const _PlanView({required this.plan});
  final WorkoutPlan plan;

  static const _dayOrder = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];

  @override
  Widget build(BuildContext context) {
    final sortedDays = [...plan.days]..sort((a, b) {
      final ai = _dayOrder.indexOf(a.dayOfWeek);
      final bi = _dayOrder.indexOf(b.dayOfWeek);
      return ai.compareTo(bi);
    });
    final today = _dayOrder[DateTime.now().weekday - 1];

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: [
        if (plan.trainerName != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Row(
              children: [
                const Icon(Icons.person_outline, size: 14, color: AppColors.textMuted),
                const SizedBox(width: 4),
                Text('Assigned by ${plan.trainerName}',
                    style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
              ],
            ),
          ),
        ...sortedDays.map((d) => _DayCard(day: d, isToday: d.dayOfWeek == today)),
      ],
    );
  }
}

class _DayCard extends StatefulWidget {
  const _DayCard({required this.day, required this.isToday});
  final WorkoutDay day;
  final bool isToday;
  @override
  State<_DayCard> createState() => _DayCardState();
}

class _DayCardState extends State<_DayCard> {
  late bool _expanded;
  @override
  void initState() { super.initState(); _expanded = widget.isToday; }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: () => setState(() => _expanded = !_expanded),
      child: Container(
        margin: const EdgeInsets.only(bottom: 10),
        decoration: BoxDecoration(
          color: AppColors.card,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: widget.isToday ? AppColors.primary.withOpacity(0.4) : AppColors.divider,
          ),
        ),
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  Container(
                    width: 36, height: 36,
                    decoration: BoxDecoration(
                      color: widget.isToday ? AppColors.primary : AppColors.cardElevated,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Center(
                      child: Text(
                        widget.day.dayOfWeek.substring(0, 3).toUpperCase(),
                        style: TextStyle(
                          fontSize: 10, fontWeight: FontWeight.w700,
                          color: widget.isToday ? Colors.black : AppColors.textMuted,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(children: [
                          Text(widget.day.dayOfWeek,
                              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600,
                                  color: AppColors.textPrimary)),
                          if (widget.isToday) ...[
                            const SizedBox(width: 8),
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                  color: AppColors.primary, borderRadius: BorderRadius.circular(20)),
                              child: const Text('Today',
                                  style: TextStyle(color: Colors.black, fontSize: 10,
                                      fontWeight: FontWeight.w700)),
                            ),
                          ],
                        ]),
                        if (widget.day.focus != null)
                          Text(widget.day.focus!,
                              style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
                      ],
                    ),
                  ),
                  Row(children: [
                    Text('${widget.day.exercises.length} exercises',
                        style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
                    const SizedBox(width: 6),
                    Icon(
                      _expanded ? Icons.keyboard_arrow_up : Icons.keyboard_arrow_down,
                      color: AppColors.textMuted, size: 20,
                    ),
                  ]),
                ],
              ),
            ),
            if (_expanded && widget.day.exercises.isNotEmpty) ...[
              const Divider(color: AppColors.divider, height: 1),
              ...widget.day.exercises.map((ex) => _ExTile(ex: ex)),
              const SizedBox(height: 8),
            ],
          ],
        ),
      ),
    );
  }
}

class _ExTile extends StatelessWidget {
  const _ExTile({required this.ex});
  final WorkoutExercise ex;
  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 28, height: 28,
            decoration: BoxDecoration(
              color: AppColors.primary.withOpacity(0.1),
              borderRadius: BorderRadius.circular(6),
            ),
            child: const Icon(Icons.fitness_center, size: 14, color: AppColors.primary),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(ex.name,
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500,
                      color: AppColors.textPrimary)),
              const SizedBox(height: 2),
              Text('${ex.sets} sets × ${ex.reps} reps',
                  style: const TextStyle(fontSize: 12, color: AppColors.textSecondary)),
              if (ex.notes != null && ex.notes!.isNotEmpty)
                Text(ex.notes!,
                    style: const TextStyle(fontSize: 11, color: AppColors.textMuted,
                        fontStyle: FontStyle.italic)),
            ]),
          ),
        ],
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
      error: (_, __) => _EmptyState(
        icon: Icons.restaurant_menu_outlined,
        title: 'No diet plan assigned',
        message: 'Your trainer will assign a diet plan soon.',
      ),
      data: (plan) => plan == null
          ? _EmptyState(
              icon: Icons.restaurant_menu_outlined,
              title: 'No diet plan assigned',
              message: 'Your trainer will assign a diet plan soon.',
            )
          : _DietPlanView(plan: plan),
    );
  }
}

class _DietPlanView extends StatelessWidget {
  const _DietPlanView({required this.plan});
  final DietPlan plan;
  @override
  Widget build(BuildContext context) {
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
      children: [
        if (plan.trainerName != null)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Row(children: [
              const Icon(Icons.person_outline, size: 14, color: AppColors.textMuted),
              const SizedBox(width: 4),
              Text('Assigned by ${plan.trainerName}',
                  style: const TextStyle(fontSize: 12, color: AppColors.textMuted)),
            ]),
          ),
        ...plan.meals.map((m) => _MealCard(meal: m)),
      ],
    );
  }
}

class _MealCard extends StatelessWidget {
  const _MealCard({required this.meal});
  final DietMeal meal;
  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 10),
      decoration: BoxDecoration(
        color: AppColors.card,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: AppColors.divider),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 10),
            child: Row(children: [
              Container(
                width: 36, height: 36,
                decoration: BoxDecoration(
                  color: AppColors.primary.withOpacity(0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: const Icon(Icons.restaurant_menu_outlined, size: 18, color: AppColors.primary),
              ),
              const SizedBox(width: 12),
              Expanded(child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(meal.mealName, style: const TextStyle(fontSize: 15,
                      fontWeight: FontWeight.w600, color: AppColors.textPrimary)),
                  if (meal.timeSuggestion != null)
                    Text(meal.timeSuggestion!, style: const TextStyle(fontSize: 12,
                        color: AppColors.textMuted)),
                ],
              )),
              Text('${meal.items.length} items', style: const TextStyle(
                  fontSize: 12, color: AppColors.textMuted)),
            ]),
          ),
          if (meal.items.isNotEmpty) ...[
            const Divider(color: AppColors.divider, height: 1),
            ...meal.items.map((item) => Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 0),
              child: Row(children: [
                const Icon(Icons.circle, size: 5, color: AppColors.textMuted),
                const SizedBox(width: 10),
                Expanded(child: Text(item.foodName, style: const TextStyle(
                    fontSize: 13, color: AppColors.textPrimary))),
                if (item.quantity != null)
                  Text(item.quantity!, style: const TextStyle(
                      fontSize: 12, color: AppColors.textMuted)),
                if (item.calories != null) ...[
                  const SizedBox(width: 8),
                  Text('${item.calories} kcal', style: const TextStyle(
                      fontSize: 11, color: AppColors.primary)),
                ],
              ]),
            )),
            const SizedBox(height: 10),
          ],
        ],
      ),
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
      error: (_, __) => _EmptyState(
        icon: Icons.sports_martial_arts_outlined,
        title: 'No PT sessions',
        message: 'Book personal training sessions at the gym.',
      ),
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
      error: (_, __) => _EmptyState(
        icon: Icons.show_chart_outlined,
        title: 'No progress data yet',
        message: 'Your trainer will log your body measurements.',
      ),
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
