package services

import (
	"fmt"
	"log/slog"
	"net/smtp"

	"gym-backend/internal/config"
)

// EmailService sends transactional emails.
type EmailService interface {
	SendEmailVerification(to, firstName, otp string) error
	SendPasswordReset(to, firstName, otp string) error
	SendPasswordChanged(to, firstName string) error
	SendPaymentReceipt(to, firstName, memberCode, planName string, amount float64, invoiceURL string) error
	SendExpiryReminder(to, firstName, memberCode, planName string, daysLeft int, expiryDate string) error
	SendBirthdayWish(to, firstName string) error
}

// ─── Factory ──────────────────────────────────────────────────────────────────

// NewEmailService returns a real SMTP implementation when SMTP_HOST is
// configured, otherwise falls back to the console logger (development).
func NewEmailService(cfg config.SMTPConfig, logger *slog.Logger) EmailService {
	if cfg.Host == "" {
		logger.Warn("SMTP_HOST not set — emails will be logged to console only")
		return NewConsoleEmailService(logger)
	}
	return &smtpEmailService{
		host:     cfg.Host,
		port:     cfg.Port,
		user:     cfg.User,
		password: cfg.Password,
		from:     cfg.From,
		logger:   logger,
	}
}

// ─── SMTP implementation ──────────────────────────────────────────────────────

type smtpEmailService struct {
	host     string
	port     int
	user     string
	password string
	from     string
	logger   *slog.Logger
}

func (s *smtpEmailService) send(to, subject, htmlBody string) error {
	addr := fmt.Sprintf("%s:%d", s.host, s.port)
	auth := smtp.PlainAuth("", s.user, s.password, s.host)
	msg := []byte(
		"From: " + s.from + "\r\n" +
			"To: " + to + "\r\n" +
			"Subject: " + subject + "\r\n" +
			"MIME-Version: 1.0\r\n" +
			"Content-Type: text/html; charset=UTF-8\r\n" +
			"\r\n" +
			htmlBody,
	)
	if err := smtp.SendMail(addr, auth, s.from, []string{to}, msg); err != nil {
		s.logger.Error("smtp send failed", "to", to, "subject", subject, "err", err)
		return err
	}
	return nil
}

func (s *smtpEmailService) SendEmailVerification(to, firstName, otp string) error {
	subject := "Verify your email — Gym App"
	body := fmt.Sprintf(`<!DOCTYPE html><html><body style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
<h2>Hi %s 👋</h2>
<p>Welcome! Please verify your email address using the code below.</p>
<div style="background:#f4f4f4;border-radius:8px;padding:24px;text-align:center;margin:24px 0">
  <span style="font-size:36px;font-weight:bold;letter-spacing:8px;color:#1a1a1a">%s</span>
</div>
<p>This code expires in <strong>10 minutes</strong>.</p>
<p>If you didn't create an account, you can safely ignore this email.</p>
</body></html>`, firstName, otp)
	return s.send(to, subject, body)
}

func (s *smtpEmailService) SendPasswordReset(to, firstName, otp string) error {
	subject := "Reset your password — Gym App"
	body := fmt.Sprintf(`<!DOCTYPE html><html><body style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
<h2>Hi %s,</h2>
<p>We received a request to reset your password. Use the code below to proceed.</p>
<div style="background:#f4f4f4;border-radius:8px;padding:24px;text-align:center;margin:24px 0">
  <span style="font-size:36px;font-weight:bold;letter-spacing:8px;color:#1a1a1a">%s</span>
</div>
<p>This code expires in <strong>10 minutes</strong>.</p>
<p>If you didn't request a password reset, please ignore this email or contact support.</p>
</body></html>`, firstName, otp)
	return s.send(to, subject, body)
}

func (s *smtpEmailService) SendPasswordChanged(to, firstName string) error {
	subject := "Your password was changed — Gym App"
	body := fmt.Sprintf(`<!DOCTYPE html><html><body style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
<h2>Hi %s,</h2>
<p>Your Gym App password was successfully changed.</p>
<p>If you made this change, no action is needed.</p>
<p>If you did <strong>not</strong> make this change, please contact support immediately.</p>
</body></html>`, firstName)
	// Non-critical — log error but don't surface it to the caller.
	if err := s.send(to, subject, body); err != nil {
		s.logger.Error("password-changed email failed", "to", to, "err", err)
	}
	return nil
}

func (s *smtpEmailService) SendPaymentReceipt(to, firstName, memberCode, planName string, amount float64, invoiceURL string) error {
	subject := "Payment Receipt — StayFit Health Club"
	invoiceLink := ""
	if invoiceURL != "" {
		invoiceLink = fmt.Sprintf(`<p style="margin-top:16px"><a href="%s" style="display:inline-block;background:#16a34a;color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-weight:bold">View Invoice</a></p>`, invoiceURL)
	}
	body := fmt.Sprintf(`<!DOCTYPE html><html><body style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
<h2 style="color:#16a34a">Payment Received ✓</h2>
<p>Hi %s,</p>
<p>Thank you! We have received your payment for <strong>StayFit Health Club</strong>.</p>
<table style="width:100%%;border-collapse:collapse;margin:16px 0">
  <tr style="background:#f4f4f4"><td style="padding:8px 12px;font-size:13px;color:#555">Member Code</td><td style="padding:8px 12px;font-weight:bold">%s</td></tr>
  <tr><td style="padding:8px 12px;font-size:13px;color:#555">Plan</td><td style="padding:8px 12px;font-weight:bold">%s</td></tr>
  <tr style="background:#f4f4f4"><td style="padding:8px 12px;font-size:13px;color:#555">Amount Paid</td><td style="padding:8px 12px;font-weight:bold">₹%.0f</td></tr>
</table>
%s
<p style="font-size:12px;color:#888;margin-top:24px">StayFit Health Club — Thank you for your membership!</p>
</body></html>`, firstName, memberCode, planName, amount, invoiceLink)
	return s.send(to, subject, body)
}

func (s *smtpEmailService) SendExpiryReminder(to, firstName, memberCode, planName string, daysLeft int, expiryDate string) error {
	subject := fmt.Sprintf("Membership Expiring in %d Day(s) — StayFit Health Club", daysLeft)
	urgency := "is expiring soon"
	if daysLeft <= 1 {
		urgency = "expires tomorrow"
	}
	body := fmt.Sprintf(`<!DOCTYPE html><html><body style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
<h2 style="color:#d97706">Membership Reminder</h2>
<p>Hi %s,</p>
<p>Your <strong>StayFit Health Club</strong> membership %s.</p>
<table style="width:100%%;border-collapse:collapse;margin:16px 0">
  <tr style="background:#f4f4f4"><td style="padding:8px 12px;font-size:13px;color:#555">Member Code</td><td style="padding:8px 12px;font-weight:bold">%s</td></tr>
  <tr><td style="padding:8px 12px;font-size:13px;color:#555">Plan</td><td style="padding:8px 12px;font-weight:bold">%s</td></tr>
  <tr style="background:#f4f4f4"><td style="padding:8px 12px;font-size:13px;color:#555">Expiry Date</td><td style="padding:8px 12px;font-weight:bold;color:#dc2626">%s</td></tr>
  <tr><td style="padding:8px 12px;font-size:13px;color:#555">Days Left</td><td style="padding:8px 12px;font-weight:bold">%d</td></tr>
</table>
<p>Please visit the gym to renew your membership and continue enjoying your fitness journey.</p>
<p style="font-size:12px;color:#888;margin-top:24px">StayFit Health Club</p>
</body></html>`, firstName, urgency, memberCode, planName, expiryDate, daysLeft)
	return s.send(to, subject, body)
}

func (s *smtpEmailService) SendBirthdayWish(to, firstName string) error {
	subject := "Happy Birthday from StayFit Health Club! 🎂"
	body := fmt.Sprintf(`<!DOCTYPE html><html><body style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;text-align:center">
<h1 style="font-size:48px;margin:0">🎂</h1>
<h2 style="color:#7c3aed">Happy Birthday, %s!</h2>
<p style="font-size:16px">Wishing you a wonderful birthday filled with joy and good health.</p>
<p>Thank you for being a valued member of <strong>StayFit Health Club</strong>. Keep up the great work on your fitness journey!</p>
<p style="font-size:12px;color:#888;margin-top:32px">With love,<br>The StayFit Team</p>
</body></html>`, firstName)
	return s.send(to, subject, body)
}

// ─── Console implementation (development fallback) ────────────────────────────

type consoleEmailService struct {
	logger *slog.Logger
}

func NewConsoleEmailService(logger *slog.Logger) EmailService {
	return &consoleEmailService{logger: logger}
}

func (s *consoleEmailService) SendEmailVerification(to, firstName, otp string) error {
	s.logger.Info("📧 email_verification",
		"to", to, "name", firstName, "otp", otp,
		"note", "set SMTP_HOST to send real emails",
	)
	return nil
}

func (s *consoleEmailService) SendPasswordReset(to, firstName, otp string) error {
	s.logger.Info("📧 password_reset",
		"to", to, "name", firstName, "otp", otp,
		"note", "set SMTP_HOST to send real emails",
	)
	return nil
}

func (s *consoleEmailService) SendPasswordChanged(to, firstName string) error {
	s.logger.Info("📧 password_changed", "to", to, "name", firstName)
	return nil
}

func (s *consoleEmailService) SendPaymentReceipt(to, firstName, memberCode, planName string, amount float64, invoiceURL string) error {
	s.logger.Info("📧 payment_receipt", "to", to, "name", firstName, "member_code", memberCode, "plan", planName, "amount", amount)
	return nil
}

func (s *consoleEmailService) SendExpiryReminder(to, firstName, memberCode, planName string, daysLeft int, expiryDate string) error {
	s.logger.Info("📧 expiry_reminder", "to", to, "name", firstName, "days_left", daysLeft, "expiry", expiryDate)
	return nil
}

func (s *consoleEmailService) SendBirthdayWish(to, firstName string) error {
	s.logger.Info("📧 birthday_wish", "to", to, "name", firstName)
	return nil
}
