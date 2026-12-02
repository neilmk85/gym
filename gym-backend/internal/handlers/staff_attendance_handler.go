package handlers

import (
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"gym-backend/internal/apperrors"
	"gym-backend/internal/middleware"
	"gym-backend/internal/response"
	"gym-backend/internal/services"
	"gorm.io/gorm"
)

func facilityIDFromContext(r *http.Request) uint {
	_ = middleware.ClaimsFromContext(r.Context()) // ensure import used
	return 1 // single-facility app
}

func actorIDFromContext(r *http.Request) uint {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims != nil {
		return claims.UserID
	}
	return 0
}

type StaffAttendanceHandler struct {
	svc services.StaffAttendanceService
	db  *gorm.DB
}

func NewStaffAttendanceHandler(svc services.StaffAttendanceService, db *gorm.DB) *StaffAttendanceHandler {
	return &StaffAttendanceHandler{svc: svc, db: db}
}

type AttendanceSummaryRow struct {
	StaffID          uint    `json:"staff_id"`
	TrainerID        *uint   `json:"trainer_id,omitempty"`
	EmployeeID       string  `json:"employee_id"`
	FirstName        string  `json:"first_name"`
	LastName         string  `json:"last_name"`
	Role             string  `json:"role"`
	ExpectedDays     int     `json:"expected_days"`
	ExpectedHours    float64 `json:"expected_hours"`
	PresentDays      float64 `json:"present_days"` // 0.5 for half-day
	AbsentDays       int     `json:"absent_days"`
	HoursWorked      float64 `json:"hours_worked"`
	AttendancePct    float64 `json:"attendance_pct"`
	ScheduleFallback bool    `json:"schedule_fallback"` // true when no shift schedule is set
}

// countMonSat returns the number of Mon–Sat days in [from, to] inclusive.
func countMonSat(from, to time.Time) int {
	count := 0
	for d := from; !d.After(to); d = d.AddDate(0, 0, 1) {
		if d.Weekday() != time.Sunday {
			count++
		}
	}
	return count
}

// calcShiftAwareHours sums time worked across separate shift sessions in a day.
// Consecutive punches more than 2 hours apart are treated as different sessions
// (e.g. morning shift 6-10 AM and evening shift 5-9:30 PM), so each session
// contributes independently rather than counting the idle gap between shifts.
func calcShiftAwareHours(times []time.Time) float64 {
	if len(times) < 2 {
		return 0
	}
	// Sort ascending.
	sorted := make([]time.Time, len(times))
	copy(sorted, times)
	for i := 1; i < len(sorted); i++ {
		for j := i; j > 0 && sorted[j].Before(sorted[j-1]); j-- {
			sorted[j], sorted[j-1] = sorted[j-1], sorted[j]
		}
	}
	const sessionGap = 2.0 // hours — gap larger than this starts a new session
	total := 0.0
	sessionStart := sorted[0]
	sessionLast := sorted[0]
	for i := 1; i < len(sorted); i++ {
		gap := sorted[i].Sub(sessionLast).Hours()
		if gap > sessionGap {
			total += sessionLast.Sub(sessionStart).Hours()
			sessionStart = sorted[i]
		}
		sessionLast = sorted[i]
	}
	total += sessionLast.Sub(sessionStart).Hours()
	return total
}

// parseShiftHours returns the duration in hours between two "HH:MM" strings.
// Handles overnight shifts (end < start) by adding 24h.
func parseShiftHours(start, end string) float64 {
	parseHM := func(t string) int {
		parts := strings.SplitN(t, ":", 2)
		if len(parts) != 2 {
			return 0
		}
		h, _ := strconv.Atoi(parts[0])
		m, _ := strconv.Atoi(parts[1])
		return h*60 + m
	}
	startMin := parseHM(start)
	endMin := parseHM(end)
	if endMin <= startMin {
		endMin += 24 * 60
	}
	return float64(endMin-startMin) / 60.0
}

// goWeekdayToScheduleDow converts Go's time.Weekday (0=Sun) to the app's
// trainer_schedules day_of_week convention (0=Mon … 5=Sat, 6=Sun).
func goWeekdayToScheduleDow(w time.Weekday) int {
	return (int(w) + 6) % 7
}

// GET /api/v1/staff/attendance/summary?from=2026-11-01&to=2026-11-30&type=trainer&standard_hours=9
func (h *StaffAttendanceHandler) Summary(w http.ResponseWriter, r *http.Request) {
	fromStr := r.URL.Query().Get("from")
	toStr := r.URL.Query().Get("to")
	attendanceType := r.URL.Query().Get("type") // "trainer" or "staff"
	standardHours, _ := strconv.ParseFloat(r.URL.Query().Get("standard_hours"), 64)
	if standardHours <= 0 {
		standardHours = 9
	}

	fromDate, err := time.Parse("2006-01-02", fromStr)
	if err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid from date (use yyyy-MM-dd)"))
		return
	}
	toDate, err := time.Parse("2006-01-02", toStr)
	if err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid to date (use yyyy-MM-dd)"))
		return
	}
	if toDate.Before(fromDate) {
		response.Error(w, r, apperrors.ErrValidation("to must be on or after from"))
		return
	}

	// Fallback expected values (Mon-Sat, standard hours) used when no schedule is set.
	fallbackDays := countMonSat(fromDate, toDate)
	fallbackHours := float64(fallbackDays) * standardHours

	var rows []AttendanceSummaryRow

	if attendanceType == "trainer" {
		// Load all active trainer schedules: trainerID -> dayOfWeek -> totalHours
		type scheduleEntry struct {
			TrainerID uint   `gorm:"column:trainer_id"`
			DayOfWeek int    `gorm:"column:day_of_week"`
			StartTime string `gorm:"column:start_time"`
			EndTime   string `gorm:"column:end_time"`
		}
		var allSchedules []scheduleEntry
		h.db.Raw(`SELECT trainer_id, day_of_week, start_time, end_time FROM trainer_schedules WHERE is_active = 1`).Scan(&allSchedules)

		// trainerDayHours[trainerID][dow] = total scheduled hours for that day
		trainerDayHours := map[uint]map[int]float64{}
		for _, s := range allSchedules {
			if _, ok := trainerDayHours[s.TrainerID]; !ok {
				trainerDayHours[s.TrainerID] = map[int]float64{}
			}
			trainerDayHours[s.TrainerID][s.DayOfWeek] += parseShiftHours(s.StartTime, s.EndTime)
		}

		// Compute expected days/hours for a trainer using their schedule,
		// falling back to Mon-Sat + standardHours when no schedule is set.
		computeExpected := func(trainerID uint) (int, float64, bool) {
			dayHours, hasSchedule := trainerDayHours[trainerID]
			if !hasSchedule || len(dayHours) == 0 {
				return fallbackDays, fallbackHours, false
			}
			expDays := 0
			expHours := 0.0
			for d := fromDate; !d.After(toDate); d = d.AddDate(0, 0, 1) {
				dow := goWeekdayToScheduleDow(d.Weekday())
				if h, ok := dayHours[dow]; ok {
					expDays++
					expHours += h
				}
			}
			return expDays, expHours, true
		}

		// Load trainer info.
		type trainerInfo struct {
			StaffID    uint   `gorm:"column:staff_id"`
			TrainerID  uint   `gorm:"column:trainer_id"`
			EmployeeID string `gorm:"column:employee_id"`
			FirstName  string `gorm:"column:first_name"`
			LastName   string `gorm:"column:last_name"`
		}
		var trainers []trainerInfo
		h.db.Raw(`
			SELECT s.id AS staff_id, tp.id AS trainer_id,
			       s.employee_id, s.first_name, s.last_name
			FROM staffs s
			JOIN trainer_profiles tp ON tp.staff_id = s.id
			WHERE s.status = 'active'
			ORDER BY s.first_name
		`).Scan(&trainers)

		// Load raw punches in range; compute hours per trainer per day in Go
		// using session-aware logic so multi-shift trainers are handled correctly.
		type punchRow struct {
			TrainerID uint      `gorm:"column:trainer_id"`
			PunchedAt time.Time `gorm:"column:punched_at"`
		}
		toEnd := toDate.Add(24*time.Hour - time.Second)
		ist, _ := time.LoadLocation("Asia/Kolkata")
		var allPunches []punchRow
		h.db.Raw(`SELECT trainer_id, COALESCE(server_received_at, punched_at) AS punched_at
			FROM trainer_punches WHERE punched_at >= ? AND punched_at <= ?`,
			fromDate, toEnd).Scan(&allPunches)

		// trainerDayPunches[trainerID][date] = []time.Time
		trainerDayPunches := map[uint]map[string][]time.Time{}
		for _, p := range allPunches {
			d := p.PunchedAt.In(ist).Format("2006-01-02")
			if trainerDayPunches[p.TrainerID] == nil {
				trainerDayPunches[p.TrainerID] = map[string][]time.Time{}
			}
			trainerDayPunches[p.TrainerID][d] = append(trainerDayPunches[p.TrainerID][d], p.PunchedAt)
		}

		type trainerRow struct {
			StaffID     uint
			TrainerID   uint
			EmployeeID  string
			FirstName   string
			LastName    string
			PresentDays int
			HoursWorked float64
		}
		var raw []trainerRow
		for _, t := range trainers {
			dayPunches := trainerDayPunches[t.TrainerID]
			presentDays := 0
			hoursWorked := 0.0
			for _, times := range dayPunches {
				presentDays++
				hoursWorked += calcShiftAwareHours(times)
			}
			raw = append(raw, trainerRow{
				StaffID:     t.StaffID,
				TrainerID:   t.TrainerID,
				EmployeeID:  t.EmployeeID,
				FirstName:   t.FirstName,
				LastName:    t.LastName,
				PresentDays: presentDays,
				HoursWorked: hoursWorked,
			})
		}

		for _, r := range raw {
			tid := r.TrainerID
			expDays, expHours, hasSchedule := computeExpected(tid)
			pct := 0.0
			if expDays > 0 {
				pct = float64(r.PresentDays) / float64(expDays) * 100
			}
			absentDays := expDays - r.PresentDays
			if absentDays < 0 {
				absentDays = 0
			}
			row := AttendanceSummaryRow{
				StaffID:       r.StaffID,
				TrainerID:     &tid,
				EmployeeID:    r.EmployeeID,
				FirstName:     r.FirstName,
				LastName:      r.LastName,
				Role:          "trainer",
				ExpectedDays:  expDays,
				ExpectedHours: expHours,
				PresentDays:   float64(r.PresentDays),
				AbsentDays:    absentDays,
				HoursWorked:   r.HoursWorked,
				AttendancePct: pct,
			}
			if !hasSchedule {
				row.ScheduleFallback = true
			}
			rows = append(rows, row)
		}
	} else {
		// Non-trainer staff: aggregate manual attendance records with Mon-Sat fallback.
		type staffRow struct {
			StaffID     uint   `gorm:"column:staff_id"`
			EmployeeID  string `gorm:"column:employee_id"`
			FirstName   string `gorm:"column:first_name"`
			LastName    string `gorm:"column:last_name"`
			Role        string `gorm:"column:role"`
			PresentDays int    `gorm:"column:present_days"`
			HalfDays    int    `gorm:"column:half_days"`
			AbsentDays  int    `gorm:"column:absent_days"`
		}
		var raw []staffRow
		h.db.Raw(`
			SELECT s.id AS staff_id, s.employee_id, s.first_name, s.last_name, s.role,
			       COALESCE(SUM(CASE WHEN sa.status = 'present'  THEN 1 ELSE 0 END), 0) AS present_days,
			       COALESCE(SUM(CASE WHEN sa.status = 'half_day' THEN 1 ELSE 0 END), 0) AS half_days,
			       COALESCE(SUM(CASE WHEN sa.status = 'absent'   THEN 1 ELSE 0 END), 0) AS absent_days
			FROM staffs s
			LEFT JOIN staff_attendances sa ON sa.staff_id = s.id
			    AND sa.date >= ? AND sa.date <= ?
			WHERE s.status = 'active' AND s.role != 'trainer'
			GROUP BY s.id
			ORDER BY s.first_name
		`, fromDate, toDate).Scan(&raw)

		for _, r := range raw {
			effectiveDays := float64(r.PresentDays) + float64(r.HalfDays)*0.5
			hoursWorked := effectiveDays * standardHours
			pct := 0.0
			if fallbackDays > 0 {
				pct = effectiveDays / float64(fallbackDays) * 100
			}
			absentDays := fallbackDays - r.PresentDays - r.HalfDays
			if absentDays < 0 {
				absentDays = 0
			}
			rows = append(rows, AttendanceSummaryRow{
				StaffID:          r.StaffID,
				EmployeeID:       r.EmployeeID,
				FirstName:        r.FirstName,
				LastName:         r.LastName,
				Role:             r.Role,
				ExpectedDays:     fallbackDays,
				ExpectedHours:    fallbackHours,
				PresentDays:      effectiveDays,
				AbsentDays:       absentDays,
				HoursWorked:      hoursWorked,
				AttendancePct:    pct,
				ScheduleFallback: true,
			})
		}
	}

	if rows == nil {
		rows = []AttendanceSummaryRow{}
	}
	response.JSON(w, r, http.StatusOK, map[string]interface{}{
		"rows":           rows,
		"expected_days":  fallbackDays,
		"expected_hours": fallbackHours,
		"standard_hours": standardHours,
		"from":           fromStr,
		"to":             toStr,
	})
}

// POST /api/v1/staff/{id}/attendance
func (h *StaffAttendanceHandler) MarkAttendance(w http.ResponseWriter, r *http.Request) {
	staffID, err := pathUint(r, "id")
	if err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid staff id"))
		return
	}

	facilityID := facilityIDFromContext(r)
	actorID := actorIDFromContext(r)

	var req services.MarkAttendanceRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid JSON body"))
		return
	}

	a, err := h.svc.MarkAttendance(facilityID, staffID, actorID, req)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	response.JSON(w, r, http.StatusOK, a)
}

// DELETE /api/v1/staff/{id}/attendance?date=2026-11-25
func (h *StaffAttendanceHandler) ClearAttendance(w http.ResponseWriter, r *http.Request) {
	staffID, err := pathUint(r, "id")
	if err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid staff id"))
		return
	}
	date := r.URL.Query().Get("date")
	if err := h.svc.ClearAttendance(staffID, date); err != nil {
		response.Error(w, r, err)
		return
	}
	response.JSON(w, r, http.StatusOK, map[string]string{"status": "cleared"})
}

// GET /api/v1/staff/{id}/attendance?month=11&year=2026
func (h *StaffAttendanceHandler) ListByStaff(w http.ResponseWriter, r *http.Request) {
	staffID, err := pathUint(r, "id")
	if err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid staff id"))
		return
	}
	month, _ := strconv.Atoi(r.URL.Query().Get("month"))
	year, _ := strconv.Atoi(r.URL.Query().Get("year"))

	list, err := h.svc.ListByStaff(staffID, month, year)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	response.JSON(w, r, http.StatusOK, list)
}

// GET /api/v1/staff/attendance?date=2026-11-12
func (h *StaffAttendanceHandler) ListByDate(w http.ResponseWriter, r *http.Request) {
	facilityID := facilityIDFromContext(r)
	date := r.URL.Query().Get("date")
	list, err := h.svc.ListByDate(facilityID, date)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	response.JSON(w, r, http.StatusOK, list)
}

// GET /api/v1/staff/attendance/monthly?month=11&year=2026
func (h *StaffAttendanceHandler) ListByMonth(w http.ResponseWriter, r *http.Request) {
	facilityID := facilityIDFromContext(r)
	month, _ := strconv.Atoi(r.URL.Query().Get("month"))
	year, _ := strconv.Atoi(r.URL.Query().Get("year"))

	list, err := h.svc.ListByMonth(facilityID, month, year)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	response.JSON(w, r, http.StatusOK, list)
}

// POST /api/v1/staff/{id}/salary-slip?month=11&year=2026
func (h *StaffAttendanceHandler) GenerateSalarySlip(w http.ResponseWriter, r *http.Request) {
	staffID, err := pathUint(r, "id")
	if err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid staff id"))
		return
	}
	facilityID := facilityIDFromContext(r)
	actorID := actorIDFromContext(r)

	month, _ := strconv.Atoi(r.URL.Query().Get("month"))
	year, _ := strconv.Atoi(r.URL.Query().Get("year"))
	if month == 0 {
		month = int(time.Now().Month())
	}
	if year == 0 {
		year = time.Now().Year()
	}

	var req services.GenerateSlipRequest
	if r.ContentLength > 0 {
		json.NewDecoder(r.Body).Decode(&req)
	}

	slip, err := h.svc.GenerateSalarySlip(facilityID, staffID, actorID, month, year, req)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	response.JSON(w, r, http.StatusOK, slip)
}

// GET /api/v1/staff/{id}/salary-slip?month=11&year=2026
func (h *StaffAttendanceHandler) GetSalarySlip(w http.ResponseWriter, r *http.Request) {
	staffID, err := pathUint(r, "id")
	if err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid staff id"))
		return
	}
	month, _ := strconv.Atoi(r.URL.Query().Get("month"))
	year, _ := strconv.Atoi(r.URL.Query().Get("year"))
	if month == 0 {
		month = int(time.Now().Month())
	}
	if year == 0 {
		year = time.Now().Year()
	}

	slip, err := h.svc.GetSalarySlipByStaff(staffID, month, year)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	if slip == nil {
		response.JSON(w, r, http.StatusOK, nil)
		return
	}
	response.JSON(w, r, http.StatusOK, slip)
}

// GET /api/v1/staff/salary-slips?month=11&year=2026
func (h *StaffAttendanceHandler) ListSalarySlips(w http.ResponseWriter, r *http.Request) {
	facilityID := facilityIDFromContext(r)
	month, _ := strconv.Atoi(r.URL.Query().Get("month"))
	year, _ := strconv.Atoi(r.URL.Query().Get("year"))

	list, err := h.svc.ListSalarySlips(facilityID, month, year)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	response.JSON(w, r, http.StatusOK, list)
}

// PATCH /api/v1/staff/salary-slips/{id}/status
func (h *StaffAttendanceHandler) UpdateSlipStatus(w http.ResponseWriter, r *http.Request) {
	idStr := r.PathValue("id")
	id64, err := strconv.ParseUint(idStr, 10, 64)
	if err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid slip id"))
		return
	}

	var body struct {
		Status string     `json:"status"`
		PaidAt *time.Time `json:"paid_at,omitempty"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid JSON body"))
		return
	}
	if body.Status == "" {
		response.Error(w, r, apperrors.ErrValidation("status is required"))
		return
	}

	slip, err := h.svc.UpdateSlipStatus(uint(id64), body.Status, body.PaidAt)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	response.JSON(w, r, http.StatusOK, slip)
}

// GET /api/v1/staff/{id}/salary-slips/history
func (h *StaffAttendanceHandler) ListSlipsByStaff(w http.ResponseWriter, r *http.Request) {
	staffID, err := pathUint(r, "id")
	if err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid staff id"))
		return
	}
	facilityID := facilityIDFromContext(r)

	list, err := h.svc.ListSlipsByStaff(facilityID, staffID)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	response.JSON(w, r, http.StatusOK, list)
}
