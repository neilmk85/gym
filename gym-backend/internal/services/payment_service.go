package services

import (
	"log/slog"
	"net/http"
	"time"

	"gym-backend/internal/apperrors"
	"gym-backend/internal/models"
	"gym-backend/internal/repositories"
	"gym-backend/internal/utils"
)

// ─── DTOs ────────────────────────────────────────────────────────────────────

type RecordPaymentRequest struct {
	MemberID        uint    `json:"member_id"`
	SubscriptionID  *uint   `json:"subscription_id"`
	Amount          float64 `json:"amount"`
	Currency        string  `json:"currency"`
	PaymentMethod   string  `json:"payment_method"`
	TransactionID   string  `json:"transaction_id"`
	ReferenceNumber string  `json:"reference_number"`
	Notes           string  `json:"notes"`
	PaidAt          string  `json:"paid_at"` // RFC3339 or YYYY-MM-DD; defaults to now
}

type RefundPaymentRequest struct {
	Amount float64 `json:"amount"` // 0 = full refund
	Reason string  `json:"reason"`
}

// ─── Service ─────────────────────────────────────────────────────────────────

type PaymentService interface {
	Record(req RecordPaymentRequest, actorID uint, ipAddress string) (*models.Payment, error)
	GetByID(id uint) (*models.Payment, error)
	ListByMember(memberID uint, req utils.PageRequest) ([]*models.Payment, int64, error)
	List(req utils.PageRequest) ([]*models.Payment, int64, error)
	Refund(paymentID uint, req RefundPaymentRequest, actorID uint, ipAddress string) (*models.Payment, error)
}

type paymentService struct {
	paymentRepo repositories.PaymentRepository
	memberRepo  repositories.MemberRepository
	subRepo     repositories.SubscriptionRepository
	invoiceRepo repositories.InvoiceRepository
	auditRepo   repositories.AuditLogRepository
	notifSvc    NotificationService
	whatsappSvc WhatsAppService
	emailSvc    EmailService
	logger      *slog.Logger
}

func NewPaymentService(
	paymentRepo repositories.PaymentRepository,
	memberRepo repositories.MemberRepository,
	subRepo repositories.SubscriptionRepository,
	invoiceRepo repositories.InvoiceRepository,
	auditRepo repositories.AuditLogRepository,
	notifSvc NotificationService,
	whatsappSvc WhatsAppService,
	emailSvc EmailService,
	logger *slog.Logger,
) PaymentService {
	return &paymentService{
		paymentRepo: paymentRepo,
		memberRepo:  memberRepo,
		subRepo:     subRepo,
		invoiceRepo: invoiceRepo,
		auditRepo:   auditRepo,
		notifSvc:    notifSvc,
		whatsappSvc: whatsappSvc,
		emailSvc:    emailSvc,
		logger:      logger,
	}
}

func (s *paymentService) Record(req RecordPaymentRequest, actorID uint, ipAddress string) (*models.Payment, error) {
	if req.MemberID == 0 {
		return nil, apperrors.ErrValidation("member_id is required")
	}
	if req.Amount <= 0 {
		return nil, apperrors.ErrValidation("amount must be greater than zero")
	}
	if !isValidPaymentMethod(req.PaymentMethod) {
		return nil, apperrors.ErrValidation("invalid payment_method; accepted: cash, upi, card, bank_transfer, razorpay, other")
	}

	// Validate member exists.
	member, err := s.memberRepo.FindByID(req.MemberID)
	if err != nil || member == nil {
		return nil, apperrors.ErrMemberNotFound
	}

	// Optionally validate subscription.
	if req.SubscriptionID != nil {
		sub, err := s.subRepo.FindByID(*req.SubscriptionID)
		if err != nil || sub == nil {
			return nil, apperrors.New(http.StatusNotFound, "SUB_002", "Subscription not found", "")
		}
		if sub.MemberID != req.MemberID {
			return nil, apperrors.ErrValidation("subscription does not belong to this member")
		}
	}

	paidAt := time.Now()
	if req.PaidAt != "" {
		// Try RFC3339 first, then date-only.
		if t, err := time.Parse(time.RFC3339, req.PaidAt); err == nil {
			paidAt = t
		} else if t, err := time.Parse("2006-01-02", req.PaidAt); err == nil {
			paidAt = t
		} else {
			return nil, apperrors.ErrValidation("invalid paid_at format; use RFC3339 or YYYY-MM-DD")
		}
	}

	currency := req.Currency
	if currency == "" {
		currency = "INR"
	}

	payment := &models.Payment{
		MemberID:        req.MemberID,
		SubscriptionID:  req.SubscriptionID,
		Amount:          req.Amount,
		Currency:        currency,
		PaymentMethod:   req.PaymentMethod,
		Status:          models.PaymentStatusCompleted,
		TransactionID:   req.TransactionID,
		ReferenceNumber: req.ReferenceNumber,
		Notes:           req.Notes,
		PaidAt:          paidAt,
		RecordedByID:    actorID,
	}

	if err := s.paymentRepo.Create(payment); err != nil {
		s.logger.Error("record payment failed", "err", err)
		return nil, apperrors.ErrInternal
	}

	// Update last_payment_id on the subscription.
	if req.SubscriptionID != nil {
		sub, _ := s.subRepo.FindByID(*req.SubscriptionID)
		if sub != nil {
			sub.LastPaymentID = &payment.ID
			_ = s.subRepo.Update(sub)
		}
	}

	s.auditPayment(actorID, "payment.record", payment.ID, nil,
		models.JSONMap{"amount": req.Amount, "method": req.PaymentMethod}, ipAddress)

	// Notify member of payment received.
	go s.notifSvc.Dispatch(PaymentReceivedEvent(member.User.ID, payment.ID, payment.Amount, payment.Currency))

	// Send WhatsApp message if payment is linked to a subscription.
	if req.SubscriptionID != nil {
		go s.sendWhatsAppPaymentNotification(member, *req.SubscriptionID, payment.Amount)
		go s.sendEmailPaymentReceipt(member, *req.SubscriptionID, payment.Amount)
	}

	// Reload with associations.
	created, err := s.paymentRepo.FindByID(payment.ID)
	if err != nil || created == nil {
		return payment, nil
	}
	return created, nil
}

func (s *paymentService) GetByID(id uint) (*models.Payment, error) {
	p, err := s.paymentRepo.FindByID(id)
	if err != nil {
		return nil, apperrors.ErrInternal
	}
	if p == nil {
		return nil, apperrors.New(http.StatusNotFound, "PAY_001", "Payment not found", "")
	}
	return p, nil
}

func (s *paymentService) ListByMember(memberID uint, req utils.PageRequest) ([]*models.Payment, int64, error) {
	return s.paymentRepo.ListByMember(memberID, req)
}

func (s *paymentService) List(req utils.PageRequest) ([]*models.Payment, int64, error) {
	return s.paymentRepo.List(req)
}

func (s *paymentService) Refund(paymentID uint, req RefundPaymentRequest, actorID uint, ipAddress string) (*models.Payment, error) {
	payment, err := s.paymentRepo.FindByID(paymentID)
	if err != nil || payment == nil {
		return nil, apperrors.New(http.StatusNotFound, "PAY_001", "Payment not found", "")
	}
	if payment.Status != models.PaymentStatusCompleted {
		return nil, apperrors.New(http.StatusConflict, "PAY_002", "Cannot refund", "Only completed payments can be refunded")
	}

	refundAmount := req.Amount
	if refundAmount <= 0 || refundAmount > payment.Amount {
		refundAmount = payment.Amount // full refund
	}

	now := time.Now()
	payment.Status = models.PaymentStatusRefunded
	payment.RefundedAt = &now
	payment.RefundAmount = refundAmount
	payment.RefundReason = req.Reason

	if err := s.paymentRepo.Update(payment); err != nil {
		return nil, apperrors.ErrInternal
	}

	s.auditPayment(actorID, "payment.refund", paymentID,
		models.JSONMap{"status": "completed"},
		models.JSONMap{"status": "refunded", "refund_amount": refundAmount}, ipAddress)

	// Notify member of refund.
	if member, err := s.memberRepo.FindByID(payment.MemberID); err == nil && member != nil {
		go s.notifSvc.Dispatch(PaymentRefundedEvent(member.User.ID, paymentID, refundAmount, payment.Currency))
	}

	return payment, nil
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

func (s *paymentService) sendWhatsAppPaymentNotification(member *models.Member, subID uint, amount float64) {
	phone := member.User.Phone
	if phone == "" {
		return
	}

	sub, err := s.subRepo.FindByID(subID)
	if err != nil || sub == nil {
		return
	}

	planName := sub.Plan.Name
	if planName == "" {
		planName = "Membership"
	}
	memberName := member.User.FirstName
	if member.User.LastName != "" {
		memberName += " " + member.User.LastName
	}

	// Check for outstanding balance (partial payment).
	totalPaid, _ := s.paymentRepo.SumBySubscription(subID)
	planPrice := sub.Plan.PriceAmount
	if planPrice > 0 && totalPaid < planPrice-0.01 {
		// Partial payment — send balance reminder instead of welcome/renewal.
		balanceDue := planPrice - totalPaid
		s.whatsappSvc.SendBalanceReminder(phone, memberName, planName, balanceDue, sub.EndDate)
		return
	}

	// Look up the latest invoice for this subscription to include the link.
	invoiceURL := ""
	if s.invoiceRepo != nil {
		if inv, err := s.invoiceRepo.FindLatestBySubscription(subID); err == nil && inv != nil {
			invoiceURL = InvoiceLinkRef(inv.ID) // the button adds this to its address
		}
	}

	// Count member's total subscriptions to distinguish new vs renewal.
	_, total, _ := s.subRepo.ListByMember(member.ID, utils.PageRequest{Page: 1, PerPage: 1})
	isNew := total <= 1

	if isNew {
		s.whatsappSvc.SendNewMembership(phone, memberName, planName, amount, sub.EndDate, invoiceURL)
	} else {
		s.whatsappSvc.SendRenewal(phone, memberName, planName, amount, sub.EndDate, invoiceURL)
	}
}

func (s *paymentService) sendEmailPaymentReceipt(member *models.Member, subID uint, amount float64) {
	email := member.User.Email
	if email == "" {
		return
	}
	sub, err := s.subRepo.FindByID(subID)
	if err != nil || sub == nil {
		return
	}
	planName := sub.Plan.Name
	if planName == "" {
		planName = "Membership"
	}
	invoiceURL := ""
	if s.invoiceRepo != nil {
		if inv, err := s.invoiceRepo.FindLatestBySubscription(subID); err == nil && inv != nil {
			invoiceURL = InvoiceLinkURL(inv.ID)
		}
	}
	if err := s.emailSvc.SendPaymentReceipt(email, member.User.FirstName, member.MemberCode, planName, amount, invoiceURL); err != nil {
		s.logger.Error("send email receipt failed", "member_id", member.ID, "err", err)
	}
}

func isValidPaymentMethod(m string) bool {
	switch m {
	case models.PaymentMethodCash, models.PaymentMethodUPI, models.PaymentMethodCard,
		models.PaymentMethodBankTransfer, models.PaymentMethodRazorpay, models.PaymentMethodOther:
		return true
	}
	return false
}

func (s *paymentService) auditPayment(userID uint, action string, resourceID uint, old, new models.JSONMap, ip string) {
	rid := resourceID
	_ = s.auditRepo.Create(&models.AuditLog{
		UserID:       userID,
		Action:       action,
		ResourceType: "payment",
		ResourceID:   &rid,
		OldValues:    old,
		NewValues:    new,
		IPAddress:    ip,
	})
}
