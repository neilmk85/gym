package handlers

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"gorm.io/gorm"

	"gym-backend/internal/apperrors"
	"gym-backend/internal/middleware"
	"gym-backend/internal/models"
	"gym-backend/internal/repositories"
	"gym-backend/internal/response"
	"gym-backend/internal/services"
)

type MemberPortalHandler struct {
	db          *gorm.DB
	userRepo    repositories.UserRepository
	memberRepo  repositories.MemberRepository
	attendRepo  repositories.AttendanceRepository
	paymentRepo repositories.PaymentRepository
	otpRepo     repositories.OTPRepository
	waSvc       services.WhatsAppService
	jwtSecret   string
	logger      *slog.Logger
}

func NewMemberPortalHandler(
	db *gorm.DB,
	userRepo repositories.UserRepository,
	memberRepo repositories.MemberRepository,
	attendRepo repositories.AttendanceRepository,
	paymentRepo repositories.PaymentRepository,
	otpRepo repositories.OTPRepository,
	waSvc services.WhatsAppService,
	jwtSecret string,
	logger *slog.Logger,
) *MemberPortalHandler {
	return &MemberPortalHandler{
		db:          db,
		userRepo:    userRepo,
		memberRepo:  memberRepo,
		attendRepo:  attendRepo,
		paymentRepo: paymentRepo,
		otpRepo:     otpRepo,
		waSvc:       waSvc,
		jwtSecret:   jwtSecret,
		logger:      logger,
	}
}

// RequestOTP sends a login OTP to the given phone number via WhatsApp.
// POST /api/v1/member-portal/request-otp
func (h *MemberPortalHandler) RequestOTP(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Phone string `json:"phone"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid JSON body"))
		return
	}
	phone := strings.TrimSpace(req.Phone)
	if phone == "" {
		response.Error(w, r, apperrors.ErrValidation("phone is required"))
		return
	}

	user, err := h.userRepo.FindByPhone(phone)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	if user == nil || user.Role != "member" {
		// Return generic message so we don't reveal whether a number is registered
		response.JSON(w, r, http.StatusOK, map[string]string{"message": "If this number is registered, you will receive an OTP shortly."})
		return
	}

	// Rate-limit: max 5 OTPs per 10 minutes
	since := time.Now().Add(-10 * time.Minute)
	count, err := h.otpRepo.CountRecentByUserAndPurpose(user.ID, "phone_verification", since)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	if count >= 5 {
		response.Error(w, r, apperrors.ErrValidation("too many OTP requests, please wait"))
		return
	}

	otp := generateOTP()
	record := &models.OTPCode{
		UserID:    user.ID,
		Code:      otp,
		Purpose:   "phone_verification",
		ExpiresAt: time.Now().Add(10 * time.Minute),
	}
	if err := h.otpRepo.Create(record); err != nil {
		response.Error(w, r, err)
		return
	}

	name := user.FirstName
	go h.waSvc.SendLoginOTP(phone, name, otp)
	h.logger.Info("member portal OTP sent", "user_id", user.ID, "phone", phone)

	response.JSON(w, r, http.StatusOK, map[string]string{"message": "If this number is registered, you will receive an OTP shortly."})
}

// VerifyOTP validates the OTP and returns a JWT for the member portal.
// POST /api/v1/member-portal/verify-otp
func (h *MemberPortalHandler) VerifyOTP(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Phone string `json:"phone"`
		OTP   string `json:"otp"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid JSON body"))
		return
	}
	if strings.TrimSpace(req.Phone) == "" || strings.TrimSpace(req.OTP) == "" {
		response.Error(w, r, apperrors.ErrValidation("phone and otp are required"))
		return
	}

	user, err := h.userRepo.FindByPhone(req.Phone)
	if err != nil {
		response.Error(w, r, err)
		return
	}
	if user == nil || user.Role != "member" {
		response.Error(w, r, apperrors.ErrTokenInvalid)
		return
	}

	record, err := h.otpRepo.FindLatestByUserAndPurpose(user.ID, "phone_verification")
	if err != nil {
		response.Error(w, r, err)
		return
	}
	if record == nil {
		response.Error(w, r, apperrors.ErrValidation("invalid or expired OTP"))
		return
	}
	if record.Attempts >= 5 {
		response.Error(w, r, apperrors.ErrValidation("too many failed attempts, request a new OTP"))
		return
	}
	if !record.IsValid() || record.Code != req.OTP {
		_ = h.otpRepo.IncrementAttempts(record.ID)
		response.Error(w, r, apperrors.ErrValidation("invalid or expired OTP"))
		return
	}
	_ = h.otpRepo.MarkUsed(record.ID)

	token, err := h.issueMemberToken(user.ID, user.Email)
	if err != nil {
		response.Error(w, r, err)
		return
	}

	member, err := h.memberRepo.FindByUserID(user.ID)
	if err != nil {
		response.Error(w, r, err)
		return
	}

	response.JSON(w, r, http.StatusOK, map[string]any{
		"token": token,
		"member": map[string]any{
			"id":         member.ID,
			"memberCode": member.MemberCode,
			"name":       user.FirstName + " " + user.LastName,
			"phone":      user.Phone,
			"email":      user.Email,
			"photo":      user.ProfilePhotoURL,
		},
	})
}

// Me returns the member's profile and active subscription.
// GET /api/v1/member-portal/me
func (h *MemberPortalHandler) Me(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		response.Error(w, r, apperrors.ErrPermissionDenied)
		return
	}

	user, err := h.userRepo.FindByID(claims.UserID)
	if err != nil || user == nil {
		response.Error(w, r, apperrors.ErrMemberNotFound)
		return
	}

	member, err := h.memberRepo.FindByUserID(user.ID)
	if err != nil || member == nil {
		response.Error(w, r, apperrors.ErrMemberNotFound)
		return
	}

	var sub *models.Subscription
	if member.CurrentSubscriptionID != nil {
		h.db.Preload("Plan").Where("id = ?", *member.CurrentSubscriptionID).First(&sub)
	}

	resp := map[string]any{
		"id":               member.ID,
		"memberCode":       member.MemberCode,
		"name":             user.FirstName + " " + user.LastName,
		"phone":            user.Phone,
		"email":            user.Email,
		"photo":            user.ProfilePhotoURL,
		"membershipStatus": member.MembershipStatus,
		"joinedDate":       member.JoinedDate.Format("02 Jan 2006"),
		"batchTime":        member.BatchTime,
		"subscription":     nil,
	}
	if sub != nil {
		daysLeft := int(time.Until(sub.EndDate).Hours() / 24)
		if daysLeft < 0 {
			daysLeft = 0
		}
		resp["subscription"] = map[string]any{
			"planName":  sub.Plan.Name,
			"startDate": sub.StartDate.Format("02 Jan 2006"),
			"endDate":   sub.EndDate.Format("02 Jan 2006"),
			"status":    sub.Status,
			"daysLeft":  daysLeft,
		}
	}

	response.JSON(w, r, http.StatusOK, resp)
}

// Attendance returns the member's last 90 days of attendance.
// GET /api/v1/member-portal/attendance
func (h *MemberPortalHandler) Attendance(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		response.Error(w, r, apperrors.ErrPermissionDenied)
		return
	}

	member, err := h.memberRepo.FindByUserID(claims.UserID)
	if err != nil || member == nil {
		response.Error(w, r, apperrors.ErrMemberNotFound)
		return
	}

	since := time.Now().AddDate(0, 0, -90)
	var records []struct {
		CheckIn  time.Time  `json:"check_in"`
		CheckOut *time.Time `json:"check_out"`
	}
	h.db.Table("attendances").
		Select("check_in, check_out").
		Where("member_id = ? AND check_in >= ?", member.ID, since).
		Order("check_in DESC").
		Limit(200).
		Scan(&records)

	response.JSON(w, r, http.StatusOK, map[string]any{"records": records})
}

// Payments returns the member's last 20 payments.
// GET /api/v1/member-portal/payments
func (h *MemberPortalHandler) Payments(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		response.Error(w, r, apperrors.ErrPermissionDenied)
		return
	}

	member, err := h.memberRepo.FindByUserID(claims.UserID)
	if err != nil || member == nil {
		response.Error(w, r, apperrors.ErrMemberNotFound)
		return
	}

	var payments []struct {
		ID            uint      `json:"id"`
		Amount        float64   `json:"amount"`
		PaymentMethod string    `json:"payment_method"`
		Status        string    `json:"status"`
		PaidAt        time.Time `json:"paid_at"`
		Notes         string    `json:"notes"`
	}
	h.db.Table("payments").
		Select("id, amount, payment_method, status, paid_at, notes").
		Where("member_id = ? AND status = 'completed'", member.ID).
		Order("paid_at DESC").
		Limit(20).
		Scan(&payments)

	response.JSON(w, r, http.StatusOK, map[string]any{"payments": payments})
}

// WorkoutPlan returns the member's active workout assignment + template.
// GET /api/v1/member-portal/workout-plan
func (h *MemberPortalHandler) WorkoutPlan(w http.ResponseWriter, r *http.Request) {
	member, err := h.portalMember(r)
	if err != nil {
		response.Error(w, r, err)
		return
	}

	var assignment models.WorkoutAssignment
	res := h.db.Where("member_id = ? AND status = ?", member.ID, models.AssignmentStatusActive).
		Order("created_at DESC").First(&assignment)
	if res.Error != nil {
		response.JSON(w, r, http.StatusOK, map[string]any{"data": nil})
		return
	}

	trainerName := h.trainerName(assignment.TrainerID)

	result := map[string]any{
		"id":           assignment.ID,
		"title":        assignment.Title,
		"description":  assignment.Description,
		"start_date":   assignment.StartDate.Format("2006-01-02"),
		"trainer_name": trainerName,
		"notes":        assignment.Notes,
	}

	if assignment.TrainingTemplateID != nil {
		var tmpl models.TrainingTemplate
		if h.db.First(&tmpl, *assignment.TrainingTemplateID).Error == nil {
			result["template"] = map[string]any{
				"name":              tmpl.Name,
				"category":          tmpl.Category,
				"difficulty":        tmpl.Difficulty,
				"duration_weeks":    tmpl.DurationWeeks,
				"sessions_per_week": tmpl.SessionsPerWeek,
				"workout_plan":      tmpl.WorkoutPlan,
			}
		}
	}

	response.JSON(w, r, http.StatusOK, map[string]any{"data": result})
}

// DietPlan returns the member's active diet assignment + template.
// GET /api/v1/member-portal/diet-plan
func (h *MemberPortalHandler) DietPlan(w http.ResponseWriter, r *http.Request) {
	member, err := h.portalMember(r)
	if err != nil {
		response.Error(w, r, err)
		return
	}

	var assignment models.DietAssignment
	res := h.db.Where("member_id = ? AND status = ?", member.ID, models.AssignmentStatusActive).
		Order("created_at DESC").First(&assignment)
	if res.Error != nil {
		response.JSON(w, r, http.StatusOK, map[string]any{"data": nil})
		return
	}

	trainerName := h.trainerName(assignment.TrainerID)

	result := map[string]any{
		"id":           assignment.ID,
		"title":        assignment.Title,
		"description":  assignment.Description,
		"start_date":   assignment.StartDate.Format("2006-01-02"),
		"trainer_name": trainerName,
		"notes":        assignment.Notes,
	}

	if assignment.DietTemplateID != nil {
		var tmpl models.DietTemplate
		if h.db.First(&tmpl, *assignment.DietTemplateID).Error == nil {
			result["template"] = map[string]any{
				"name":           tmpl.Name,
				"category":       tmpl.Category,
				"total_calories": tmpl.TotalCalories,
				"protein_g":      tmpl.ProteinG,
				"carbs_g":        tmpl.CarbsG,
				"fat_g":          tmpl.FatG,
				"meal_plan":      tmpl.MealPlan,
				"meal_sections":  tmpl.MealSections,
			}
		}
	}

	response.JSON(w, r, http.StatusOK, map[string]any{"data": result})
}

// PTSessions returns the member's PT sessions (most recent 20).
// GET /api/v1/member-portal/pt-sessions
func (h *MemberPortalHandler) PTSessions(w http.ResponseWriter, r *http.Request) {
	member, err := h.portalMember(r)
	if err != nil {
		response.Error(w, r, err)
		return
	}

	var sessions []models.PTSession
	h.db.Where("member_id = ?", member.ID).
		Order("scheduled_at DESC").
		Limit(20).
		Find(&sessions)

	type row struct {
		ID              uint      `json:"id"`
		SessionDate     string    `json:"session_date"`
		TrainerName     string    `json:"trainer_name"`
		DurationMinutes int       `json:"duration_minutes"`
		Status          string    `json:"status"`
		Notes           string    `json:"notes"`
	}

	out := make([]row, 0, len(sessions))
	for _, s := range sessions {
		out = append(out, row{
			ID:              s.ID,
			SessionDate:     s.ScheduledAt.Format("2006-01-02"),
			TrainerName:     h.trainerName(s.TrainerID),
			DurationMinutes: s.DurationMinutes,
			Status:          s.Status,
			Notes:           s.Notes,
		})
	}
	response.JSON(w, r, http.StatusOK, map[string]any{"data": out})
}

// Classes returns upcoming group classes with booking status for this member.
// GET /api/v1/member-portal/classes
func (h *MemberPortalHandler) Classes(w http.ResponseWriter, r *http.Request) {
	member, err := h.portalMember(r)
	if err != nil {
		response.Error(w, r, err)
		return
	}

	var classes []models.Class
	h.db.Where("start_time >= ? AND status IN ('scheduled','ongoing') AND is_active = true", time.Now()).
		Order("start_time ASC").
		Limit(20).
		Find(&classes)

	// Collect class IDs this member has confirmed/waitlisted bookings for
	classIDs := make([]uint, 0, len(classes))
	for _, c := range classes {
		classIDs = append(classIDs, c.ID)
	}
	bookedSet := map[uint]bool{}
	if len(classIDs) > 0 {
		var bookings []models.ClassBooking
		h.db.Where("member_id = ? AND class_id IN ? AND status IN ('confirmed','waitlisted')", member.ID, classIDs).
			Find(&bookings)
		for _, b := range bookings {
			bookedSet[b.ClassID] = true
		}
	}

	type row struct {
		ID              uint      `json:"id"`
		Name            string    `json:"name"`
		ClassType       string    `json:"class_type"`
		TrainerName     string    `json:"trainer_name"`
		ScheduledAt     time.Time `json:"scheduled_at"`
		DurationMinutes int       `json:"duration_minutes"`
		Capacity        int       `json:"capacity"`
		BookedCount     int       `json:"booked_count"`
		SlotsLeft       int       `json:"slots_left"`
		IsBooked        bool      `json:"is_booked"`
	}

	out := make([]row, 0, len(classes))
	for _, c := range classes {
		trainerName := ""
		if c.TrainerID != nil {
			trainerName = h.trainerName(*c.TrainerID)
		}
		slots := c.MaxCapacity - c.CurrentEnrollment
		if slots < 0 {
			slots = 0
		}
		out = append(out, row{
			ID:              c.ID,
			Name:            c.Name,
			ClassType:       c.ClassType,
			TrainerName:     trainerName,
			ScheduledAt:     c.StartTime,
			DurationMinutes: c.DurationMins,
			Capacity:        c.MaxCapacity,
			BookedCount:     c.CurrentEnrollment,
			SlotsLeft:       slots,
			IsBooked:        bookedSet[c.ID],
		})
	}
	response.JSON(w, r, http.StatusOK, map[string]any{"data": out})
}

// BookClass books (or waitlists) a class for this member.
// POST /api/v1/member-portal/classes/{id}/book
func (h *MemberPortalHandler) BookClass(w http.ResponseWriter, r *http.Request) {
	member, err := h.portalMember(r)
	if err != nil {
		response.Error(w, r, err)
		return
	}

	classID, parseErr := strconv.ParseUint(r.PathValue("id"), 10, 64)
	if parseErr != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid class id"))
		return
	}

	var class models.Class
	if h.db.First(&class, classID).Error != nil {
		response.Error(w, r, apperrors.ErrValidation("class not found"))
		return
	}
	if class.Status == models.ClassStatusCancelled || class.Status == models.ClassStatusCompleted {
		response.Error(w, r, apperrors.ErrValidation("class is not available for booking"))
		return
	}

	// Check already booked
	var existing models.ClassBooking
	res := h.db.Where("class_id = ? AND member_id = ? AND status IN ('confirmed','waitlisted')", classID, member.ID).First(&existing)
	if res.Error == nil {
		response.Error(w, r, apperrors.ErrValidation("already booked for this class"))
		return
	}

	status := models.BookingStatusConfirmed
	var waitlistPos *int
	if class.CurrentEnrollment >= class.MaxCapacity {
		status = models.BookingStatusWaitlisted
		pos := class.WaitlistCount + 1
		waitlistPos = &pos
	}

	now := time.Now()
	booking := models.ClassBooking{
		ClassID:          uint(classID),
		MemberID:         &member.ID,
		Status:           status,
		WaitlistPosition: waitlistPos,
		BookedAt:         now,
	}
	if err := h.db.Create(&booking).Error; err != nil {
		response.Error(w, r, err)
		return
	}

	// Update class counters
	if status == models.BookingStatusConfirmed {
		h.db.Model(&class).UpdateColumn("current_enrollment", gorm.Expr("current_enrollment + 1"))
	} else {
		h.db.Model(&class).UpdateColumn("waitlist_count", gorm.Expr("waitlist_count + 1"))
	}

	response.JSON(w, r, http.StatusCreated, map[string]any{
		"data": map[string]any{
			"booking_id": booking.ID,
			"status":     status,
		},
	})
}

// CancelBooking cancels a class booking.
// DELETE /api/v1/member-portal/bookings/{id}
func (h *MemberPortalHandler) CancelBooking(w http.ResponseWriter, r *http.Request) {
	member, err := h.portalMember(r)
	if err != nil {
		response.Error(w, r, err)
		return
	}

	bookingID, parseErr := strconv.ParseUint(r.PathValue("id"), 10, 64)
	if parseErr != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid booking id"))
		return
	}

	var booking models.ClassBooking
	if h.db.Where("id = ? AND member_id = ?", bookingID, member.ID).First(&booking).Error != nil {
		response.Error(w, r, apperrors.ErrValidation("booking not found"))
		return
	}
	if booking.Status == models.BookingStatusCancelled {
		response.Error(w, r, apperrors.ErrValidation("booking already cancelled"))
		return
	}

	now := time.Now()
	h.db.Model(&booking).Updates(map[string]any{
		"status":       models.BookingStatusCancelled,
		"cancelled_at": now,
	})

	// Decrement class counter
	if booking.Status == models.BookingStatusConfirmed {
		h.db.Model(&models.Class{}).Where("id = ?", booking.ClassID).
			UpdateColumn("current_enrollment", gorm.Expr("current_enrollment - 1"))
	} else if booking.Status == models.BookingStatusWaitlisted {
		h.db.Model(&models.Class{}).Where("id = ?", booking.ClassID).
			UpdateColumn("waitlist_count", gorm.Expr("waitlist_count - 1"))
	}

	response.JSON(w, r, http.StatusOK, map[string]any{"message": "booking cancelled"})
}

// MyBookings returns the member's class bookings.
// GET /api/v1/member-portal/my-bookings
func (h *MemberPortalHandler) MyBookings(w http.ResponseWriter, r *http.Request) {
	member, err := h.portalMember(r)
	if err != nil {
		response.Error(w, r, err)
		return
	}

	var bookings []models.ClassBooking
	h.db.Preload("Class").
		Where("member_id = ?", member.ID).
		Order("created_at DESC").
		Limit(30).
		Find(&bookings)

	type row struct {
		ID          uint      `json:"id"`
		ClassName   string    `json:"class_name"`
		ClassType   string    `json:"class_type"`
		TrainerName string    `json:"trainer_name"`
		ScheduledAt time.Time `json:"scheduled_at"`
		Status      string    `json:"status"`
	}

	out := make([]row, 0, len(bookings))
	for _, b := range bookings {
		trainerName := ""
		if b.Class.TrainerID != nil {
			trainerName = h.trainerName(*b.Class.TrainerID)
		}
		out = append(out, row{
			ID:          b.ID,
			ClassName:   b.Class.Name,
			ClassType:   b.Class.ClassType,
			TrainerName: trainerName,
			ScheduledAt: b.Class.StartTime,
			Status:      b.Status,
		})
	}
	response.JSON(w, r, http.StatusOK, map[string]any{"data": out})
}

// Measurements returns the member's body measurement history.
// GET /api/v1/member-portal/measurements
func (h *MemberPortalHandler) Measurements(w http.ResponseWriter, r *http.Request) {
	member, err := h.portalMember(r)
	if err != nil {
		response.Error(w, r, err)
		return
	}

	var records []models.MemberBodyMeasurement
	h.db.Where("member_id = ?", member.ID).
		Order("measured_at DESC").
		Limit(20).
		Find(&records)

	response.JSON(w, r, http.StatusOK, map[string]any{"data": records})
}

// PortalNotifications returns the member's in-app notifications.
// GET /api/v1/member-portal/notifications
func (h *MemberPortalHandler) PortalNotifications(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		response.Error(w, r, apperrors.ErrPermissionDenied)
		return
	}

	var notifs []models.Notification
	h.db.Where("user_id = ? AND channel = ?", claims.UserID, models.ChannelInApp).
		Order("created_at DESC").
		Limit(30).
		Find(&notifs)

	response.JSON(w, r, http.StatusOK, map[string]any{"data": notifs})
}

// MarkNotificationRead marks a notification as read.
// POST /api/v1/member-portal/notifications/{id}/read
func (h *MemberPortalHandler) MarkNotificationRead(w http.ResponseWriter, r *http.Request) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		response.Error(w, r, apperrors.ErrPermissionDenied)
		return
	}

	notifID, parseErr := strconv.ParseUint(r.PathValue("id"), 10, 64)
	if parseErr != nil {
		response.Error(w, r, apperrors.ErrValidation("invalid notification id"))
		return
	}

	now := time.Now()
	h.db.Model(&models.Notification{}).
		Where("id = ? AND user_id = ?", notifID, claims.UserID).
		Updates(map[string]any{"is_read": true, "read_at": now})

	response.JSON(w, r, http.StatusOK, map[string]any{"message": "notification marked as read"})
}

// TrainerFeedback returns trainer feedback entries for this member.
// GET /api/v1/member-portal/trainer-feedback
func (h *MemberPortalHandler) TrainerFeedback(w http.ResponseWriter, r *http.Request) {
	member, err := h.portalMember(r)
	if err != nil {
		response.Error(w, r, err)
		return
	}

	var feedbacks []models.TrainerFeedback
	h.db.Where("member_id = ?", member.ID).
		Order("feedback_date DESC").
		Limit(10).
		Find(&feedbacks)

	type row struct {
		ID              uint   `json:"id"`
		TrainerName     string `json:"trainer_name"`
		Feedback        string `json:"feedback"`
		Rating          string `json:"rating"`
		Goals           string `json:"goals"`
		Recommendations string `json:"recommendations"`
		FeedbackDate    string `json:"feedback_date"`
	}

	out := make([]row, 0, len(feedbacks))
	for _, f := range feedbacks {
		out = append(out, row{
			ID:              f.ID,
			TrainerName:     h.trainerName(f.TrainerID),
			Feedback:        f.Feedback,
			Rating:          f.Rating,
			Goals:           f.Goals,
			Recommendations: f.Recommendations,
			FeedbackDate:    f.FeedbackDate.Format("2006-01-02"),
		})
	}
	response.JSON(w, r, http.StatusOK, map[string]any{"data": out})
}

// ─── internal helpers ─────────────────────────────────────────────────────────

// portalMember extracts member from JWT claims.
func (h *MemberPortalHandler) portalMember(r *http.Request) (*models.Member, error) {
	claims := middleware.ClaimsFromContext(r.Context())
	if claims == nil {
		return nil, apperrors.ErrPermissionDenied
	}
	member, err := h.memberRepo.FindByUserID(claims.UserID)
	if err != nil || member == nil {
		return nil, apperrors.ErrMemberNotFound
	}
	return member, nil
}

// trainerName looks up a trainer's full name from their TrainerProfile ID.
func (h *MemberPortalHandler) trainerName(trainerID uint) string {
	var name struct {
		FirstName string
		LastName  string
	}
	h.db.Raw(`SELECT u.first_name, u.last_name FROM trainer_profiles tp
		JOIN users u ON tp.user_id = u.id WHERE tp.id = ? LIMIT 1`, trainerID).Scan(&name)
	full := strings.TrimSpace(name.FirstName + " " + name.LastName)
	return full
}

func (h *MemberPortalHandler) issueMemberToken(userID uint, email string) (string, error) {
	now := time.Now()
	// Use the same Claims struct shape as the main auth service so the existing
	// Authenticate middleware can validate member portal tokens without changes.
	claims := services.Claims{
		UserID:        userID,
		Email:         email,
		Role:          "member",
		EmailVerified: true,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   fmt.Sprintf("%d", userID),
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(30 * 24 * time.Hour)),
		},
	}
	return jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(h.jwtSecret))
}

func generateOTP() string {
	n, _ := rand.Int(rand.Reader, big.NewInt(900000))
	return fmt.Sprintf("%06d", n.Int64()+100000)
}
