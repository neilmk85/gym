package services

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"
)

const (
	waTplNewMembership      = "new_membership_welcome"
	waTplRenewal            = "membership_renewed"
	waTplRenewalReminder    = "membership_renewal_reminder"
	waTplBalanceReminder    = "payment_balance_reminder"
	waTplBirthdayWish       = "member_birthday_wishes"
	waAPIURL                = "https://graph.facebook.com/v21.0/%s/messages"
)

type WhatsAppService interface {
	SendNewMembership(phone, memberName, planName string, amount float64, expiryDate time.Time, invoiceURL string)
	SendRenewal(phone, memberName, planName string, amount float64, expiryDate time.Time, invoiceURL string)
	// SendRenewalReminder sends a 7-day expiry warning to a member.
	SendRenewalReminder(phone, memberName, planName string, renewalAmount float64, expiryDate time.Time)
	// SendBalanceReminder sends a balance-due reminder when a payment is partial.
	SendBalanceReminder(phone, memberName, planName string, balanceDue float64, dueDate time.Time)
	// SendBirthdayWish sends a birthday greeting to a member.
	SendBirthdayWish(phone, memberName string)
	// SendLoginOTP sends a one-time password for member portal login via WhatsApp text message.
	SendLoginOTP(phone, memberName, otp string)
}

type whatsAppService struct {
	phoneNumberID string
	accessToken   string
	baseURL       string
	logger        *slog.Logger
}

func NewWhatsAppService(phoneNumberID, accessToken, baseURL string, logger *slog.Logger) WhatsAppService {
	return &whatsAppService{
		phoneNumberID: phoneNumberID,
		accessToken:   accessToken,
		baseURL:       baseURL,
		logger:        logger,
	}
}

func (s *whatsAppService) SendNewMembership(phone, memberName, planName string, amount float64, expiryDate time.Time, invoiceURL string) {
	if s.phoneNumberID == "" || s.accessToken == "" {
		return
	}
	s.send(phone, waTplNewMembership, memberName, planName, amount, expiryDate, invoiceURL)
}

func (s *whatsAppService) SendRenewal(phone, memberName, planName string, amount float64, expiryDate time.Time, invoiceURL string) {
	if s.phoneNumberID == "" || s.accessToken == "" {
		return
	}
	s.send(phone, waTplRenewal, memberName, planName, amount, expiryDate, invoiceURL)
}

func (s *whatsAppService) SendRenewalReminder(phone, memberName, planName string, renewalAmount float64, expiryDate time.Time) {
	if s.phoneNumberID == "" || s.accessToken == "" {
		return
	}
	// Template body: Hello {{1}}! Your {{2}} membership at StayFit Health Club is expiring on {{3}}.
	// Renew now to avoid interruption. Amount due: ₹{{4}}. We look forward to seeing you!
	// Variables: name, plan, expiry date, amount
	s.sendWithVars(phone, waTplRenewalReminder, []string{
		memberName,
		planName,
		expiryDate.Format("02 Jan 2006"),
		fmt.Sprintf("%.0f", renewalAmount),
	})
}

func (s *whatsAppService) SendLoginOTP(phone, memberName, otp string) {
	if s.phoneNumberID == "" || s.accessToken == "" {
		return
	}
	normalized := normalizePhone(phone)
	if normalized == "" {
		s.logger.Warn("whatsapp: skipping OTP, invalid phone", "phone", phone)
		return
	}
	payload := map[string]any{
		"messaging_product": "whatsapp",
		"to":                normalized,
		"type":              "text",
		"text": map[string]string{
			"body": fmt.Sprintf("Hello %s! Your StayFit member portal login OTP is: *%s*. Valid for 10 minutes. Do not share this code with anyone.", memberName, otp),
		},
	}
	body, _ := json.Marshal(payload)
	url := fmt.Sprintf(waAPIURL, s.phoneNumberID)
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		s.logger.Error("whatsapp: failed to build OTP request", "err", err)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.accessToken)
	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		s.logger.Error("whatsapp: OTP send failed", "err", err)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		var errBody map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&errBody)
		s.logger.Error("whatsapp: OTP API error", "status", resp.StatusCode, "body", errBody)
		return
	}
	s.logger.Info("whatsapp: OTP sent", "to", normalized)
}

func (s *whatsAppService) SendBirthdayWish(phone, memberName string) {
	if s.phoneNumberID == "" || s.accessToken == "" {
		return
	}
	// Template body: Hello {{1}}! Wishing you a very Happy Birthday from all of us
	// at StayFit Health Club. Keep crushing your fitness goals and have a wonderful day!
	s.sendWithVars(phone, waTplBirthdayWish, []string{memberName})
}

func (s *whatsAppService) SendBalanceReminder(phone, memberName, planName string, balanceDue float64, dueDate time.Time) {
	if s.phoneNumberID == "" || s.accessToken == "" {
		return
	}
	// Template body: Hello {{1}}! You have an outstanding balance of ₹{{2}} for your {{3}} membership
	// at StayFit Health Club. Kindly clear the dues before {{4}} to avoid any interruption. Thank you!
	// Variables: name, balance amount, plan, due date
	s.sendWithVars(phone, waTplBalanceReminder, []string{
		memberName,
		fmt.Sprintf("%.0f", balanceDue),
		planName,
		dueDate.Format("02 Jan 2006"),
	})
}

func (s *whatsAppService) send(phone, templateName, memberName, planName string, amount float64, expiryDate time.Time, invoiceURL string) {
	amountStr := fmt.Sprintf("%.0f", amount)
	expiryStr := expiryDate.Format("02 Jan 2006")
	vars := []string{memberName, planName, amountStr, expiryStr}

	components := buildBodyComponents(vars)
	if invoiceURL != "" {
		components = append(components, map[string]any{
			"type":     "button",
			"sub_type": "url",
			"index":    "0",
			"parameters": []any{
				map[string]string{"type": "text", "text": invoiceURL},
			},
		})
	}
	s.dispatch(phone, templateName, components)
}

func (s *whatsAppService) sendWithVars(phone, templateName string, vars []string) {
	s.dispatch(phone, templateName, buildBodyComponents(vars))
}

func (s *whatsAppService) dispatch(phone, templateName string, components []any) {
	normalized := normalizePhone(phone)
	if normalized == "" {
		s.logger.Warn("whatsapp: skipping send, invalid phone", "phone", phone)
		return
	}

	payload := map[string]any{
		"messaging_product": "whatsapp",
		"to":                normalized,
		"type":              "template",
		"template": map[string]any{
			"name":       templateName,
			"language":   map[string]string{"code": "en_US"},
			"components": components,
		},
	}

	body, _ := json.Marshal(payload)
	url := fmt.Sprintf(waAPIURL, s.phoneNumberID)

	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		s.logger.Error("whatsapp: failed to build request", "err", err)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.accessToken)

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		s.logger.Error("whatsapp: request failed", "template", templateName, "err", err)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		var errBody map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&errBody)
		s.logger.Error("whatsapp: API error", "template", templateName, "status", resp.StatusCode, "body", errBody)
		return
	}

	s.logger.Info("whatsapp: message sent", "template", templateName, "to", normalized)
}

func buildBodyComponents(vars []string) []any {
	params := make([]any, len(vars))
	for i, v := range vars {
		params[i] = map[string]string{"type": "text", "text": v}
	}
	return []any{
		map[string]any{
			"type":       "body",
			"parameters": params,
		},
	}
}

func normalizePhone(phone string) string {
	digits := make([]byte, 0, len(phone))
	for i := 0; i < len(phone); i++ {
		if phone[i] >= '0' && phone[i] <= '9' {
			digits = append(digits, phone[i])
		}
	}
	if len(digits) == 10 {
		// Indian number without country code
		return "91" + string(digits)
	}
	if len(digits) >= 11 {
		return string(digits)
	}
	return ""
}
