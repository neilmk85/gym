package handlers

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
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
